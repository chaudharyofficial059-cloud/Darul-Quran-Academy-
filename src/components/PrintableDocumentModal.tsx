import { useEffect, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import { Award, CheckCircle2, Download, FileText, Printer, X } from 'lucide-react';
import {
  AcademyBrandingSettings,
  AdmissionApplication,
  CertificateRecord,
  DEFAULT_ACADEMY_BRANDING,
  ExamResult,
  FeeRecord,
  OfficialAward,
  OfficialMarksheet,
} from '../types/madrasa';
import { subscribeAcademyBranding } from '../services/madrasaService';
import { useLanguage } from '../i18n/LanguageContext';

export interface AwardMilestoneItem {
  title: string;
  metric: string;
  detail: string;
  earned: boolean;
}

export type PrintableDocPayload =
  | { type: 'receipt'; fee: FeeRecord }
  | { type: 'admission'; admission: AdmissionApplication }
  | { type: 'certificate'; cert: CertificateRecord }
  | { type: 'report_card'; studentName: string; results: ExamResult[] }
  | {
      type: 'award_summary';
      studentName: string;
      studentCode?: string;
      courseTitle?: string;
      milestones: AwardMilestoneItem[];
    }
  | { type: 'official_marksheet'; marksheet: OfficialMarksheet }
  | { type: 'official_award'; award: OfficialAward };

interface PrintableDocumentModalProps {
  doc: PrintableDocPayload;
  branding?: AcademyBrandingSettings;
  onClose: () => void;
}

const ROYAL_BLUE = '#0B4AA2';
const DEEP_BLUE = '#082B6B';
const EMERALD = '#059669';
const GOLD = '#C59B27';
const DEFAULT_PRINCIPAL_SIGNATURE =
  '/assets/aistudio/file_0000000074f08207b58f45f10e5684c9_ef3042ff.png';

const FEE_TYPE_LABELS: Record<string, string> = {
  admission: 'Admission',
  monthly: 'Monthly Tuition',
  books: 'Books & Study Material',
  additional: 'Additional Fee',
  exam: 'Exam',
  other: 'Other',
};

function formatFeeTypeLabel(raw: string): string {
  const clean = String(raw || '').trim().toLowerCase();
  if (FEE_TYPE_LABELS[clean]) return FEE_TYPE_LABELS[clean];
  return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : 'Fee';
}

function resolveDocFileName(doc: PrintableDocPayload): string {
  if (doc.type === 'receipt') {
    const rawNum = doc.fee.receiptNumber || doc.fee.id;
    return `Receipt-${rawNum.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  }
  if (doc.type === 'admission') {
    return `Admission-${doc.admission.applicationNumber.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  }
  if (doc.type === 'certificate') {
    return `Certificate-${doc.cert.certificateNumber.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  }
  if (doc.type === 'official_marksheet') {
    return `Marksheet-${doc.marksheet.marksheetNumber.replace(/[^a-zA-Z0-9_-]/g, '-')}-${doc.marksheet.studentName.replace(/[^a-zA-Z0-9_-]+/g, '-')}`;
  }
  if (doc.type === 'official_award') {
    return `Award-${doc.award.awardNumber.replace(/[^a-zA-Z0-9_-]/g, '-')}-${doc.award.studentName.replace(/[^a-zA-Z0-9_-]+/g, '-')}`;
  }
  if (doc.type === 'award_summary') {
    return `Award-${doc.studentName.replace(/[^a-zA-Z0-9_-]+/g, '-')}`;
  }
  return `Marksheet-${doc.studentName.replace(/[^a-zA-Z0-9_-]+/g, '-')}`;
}

function resolveDocBadgeTitle(doc: PrintableDocPayload): string {
  if (doc.type === 'receipt') return 'FEE RECEIPT';
  if (doc.type === 'admission') return 'ADMISSION FORM';
  if (doc.type === 'certificate') return 'COMPLETION CERTIFICATE';
  if (doc.type === 'official_award' || doc.type === 'award_summary') return 'OFFICIAL ACADEMY AWARD';
  if (doc.type === 'official_marksheet') return 'OFFICIAL MARKSHEET';
  return 'MARKSHEET';
}

async function loadImage(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return null;
  try {
    const resp = await fetch(src, { cache: 'force-cache' });
    if (resp.ok) {
      const blob = await resp.blob();
      const dataUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
      if (dataUrl) {
        return await new Promise((resolve) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = dataUrl;
        });
      }
    }
  } catch {
    // Fall through to direct Image
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function prepareTransparentSignatureCanvas(img: HTMLImageElement): HTMLCanvasElement | null {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) return null;

  const work = document.createElement('canvas');
  work.width = srcW;
  work.height = srcH;
  const wCtx = work.getContext('2d');
  if (!wCtx) return null;

  wCtx.drawImage(img, 0, 0, srcW, srcH);

  let minX = srcW;
  let minY = srcH;
  let maxX = -1;
  let maxY = -1;

  try {
    const imgData = wCtx.getImageData(0, 0, srcW, srcH);
    const data = imgData.data;
    let alreadyHasTransparency = false;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 240) {
        alreadyHasTransparency = true;
        break;
      }
    }

    for (let y = 0; y < srcH; y++) {
      for (let x = 0; x < srcW; x++) {
        const i = (y * srcW + x) * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const a = data[i + 3];
        if (a < 16) {
          data[i + 3] = 0;
          continue;
        }
        if (!alreadyHasTransparency) {
          const luma = (r + g + b) / 3;
          if (luma >= 242) {
            data[i + 3] = 0;
            continue;
          }
          if (luma > 180) {
            const fade = Math.max(0, Math.min(1, (242 - luma) / 62));
            data[i + 3] = Math.round(a * fade);
          }
          data[i] = Math.min(r, 24);
          data[i + 1] = Math.min(g, 32);
          data[i + 2] = Math.min(b, 48);
        }

        if (data[i + 3] > 20) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    wCtx.putImageData(imgData, 0, 0);
  } catch {
    return work;
  }

  if (maxX < minX || maxY < minY) {
    return work;
  }

  const pad = 8;
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const sw = Math.min(srcW - sx, maxX - minX + 1 + pad * 2);
  const sh = Math.min(srcH - sy, maxY - minY + 1 + pad * 2);

  const cropped = document.createElement('canvas');
  cropped.width = sw;
  cropped.height = sh;
  const cCtx = cropped.getContext('2d');
  if (!cCtx) return work;
  cCtx.drawImage(work, sx, sy, sw, sh, 0, 0, sw, sh);
  return cropped;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient,
  stroke?: string,
  lineWidth = 2
) {
  drawRoundedRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const clean = String(text || '—').trim() || '—';
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width > maxWidth) {
        let slice = '';
        for (const ch of word) {
          if (ctx.measureText(slice + ch).width > maxWidth) {
            if (slice) lines.push(slice);
            slice = ch;
          } else {
            slice += ch;
          }
        }
        current = slice;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['—'];
}

function drawInfoBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  value: string,
  highlightColor?: string
) {
  fillRoundedRect(ctx, x, y, w, h, 14, '#F8FAFC', '#CBD5E1', 1.8);
  // Crisp top navy/gold hairline bar inside card
  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, 14);
  ctx.clip();
  ctx.fillStyle = highlightColor === EMERALD ? EMERALD : ROYAL_BLUE;
  ctx.fillRect(x, y, w, 4);
  ctx.restore();

  ctx.fillStyle = '#64748B';
  ctx.font = '700 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label.toUpperCase(), x + 20, y + 32);

  ctx.fillStyle = highlightColor || '#0F172A';
  ctx.font = '700 21px "Plus Jakarta Sans", system-ui, sans-serif';
  const lines = wrapLines(ctx, value, w - 40).slice(0, 2);
  lines.forEach((ln, idx) => {
    ctx.fillText(ln, x + 20, y + 63 + idx * 25);
  });
}

function drawSectionHeadingWithRule(
  ctx: CanvasRenderingContext2D,
  left: number,
  W: number,
  y: number,
  title: string,
  refLabel?: string
) {
  ctx.textAlign = 'left';
  ctx.fillStyle = DEEP_BLUE;
  ctx.font = '800 30px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(title, left, y + 8);

  if (refLabel) {
    ctx.textAlign = 'right';
    ctx.fillStyle = ROYAL_BLUE;
    ctx.font = '700 20px "IBM Plex Mono", monospace';
    ctx.fillText(refLabel, W - left, y + 6);
  }

  const ruleGrad = ctx.createLinearGradient(left, y + 22, W - left, y + 22);
  ruleGrad.addColorStop(0, ROYAL_BLUE);
  ruleGrad.addColorStop(0.45, GOLD);
  ruleGrad.addColorStop(1, 'rgba(5, 150, 105, 0.25)');
  ctx.fillStyle = ruleGrad;
  ctx.fillRect(left, y + 20, W - left * 2, 2.5);
}

function drawIslamicGeometricPattern(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.save();
  const step = 64;
  for (let y = 272; y < H - 70; y += step) {
    for (let x = 64; x < W - 64; x += step) {
      ctx.strokeStyle = 'rgba(11, 74, 162, 0.042)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y - 14);
      ctx.lineTo(x + 14, y);
      ctx.lineTo(x, y + 14);
      ctx.lineTo(x - 14, y);
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = 'rgba(197, 155, 39, 0.055)';
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawAcademySeal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  customSealImg?: HTMLImageElement | null
) {
  if (customSealImg) {
    const maxR = 148;
    const scale = Math.min(maxR / (customSealImg.width || 1), maxR / (customSealImg.height || 1));
    const dw = customSealImg.width * scale;
    const dh = customSealImg.height * scale;
    ctx.drawImage(customSealImg, cx - dw / 2, cy - dh / 2, dw, dh);
    return;
  }

  ctx.save();
  ctx.translate(cx, cy);

  ctx.beginPath();
  ctx.arc(0, 0, 76, 0, Math.PI * 2);
  ctx.fillStyle = '#EFF6FF';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = ROYAL_BLUE;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 65, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 3]);
  ctx.strokeStyle = GOLD;
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = EMERALD;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = DEEP_BLUE;
  ctx.font = '800 10.5px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('DARUL QURAN ACADEMY', 0, -27);

  ctx.fillStyle = EMERALD;
  ctx.font = '700 15px "Amiri", serif';
  ctx.fillText('دار القرآن أكاديمي', 0, -5);

  ctx.fillStyle = GOLD;
  ctx.font = '800 10.5px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('ONLINE ISLAMIC', 0, 14);
  ctx.fillText('MADRASA', 0, 27);

  ctx.fillStyle = DEEP_BLUE;
  ctx.font = '700 8.5px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('OFFICIAL ACADEMY SEAL', 0, 43);

  ctx.restore();
}

export function DefaultRoundAcademySealSvg({ sealUrl }: { sealUrl?: string }) {
  if (sealUrl) {
    return (
      <img
        src={sealUrl}
        alt="Official Darul Quran Academy Seal"
        className="w-24 h-24 sm:w-28 sm:h-28 object-contain mx-auto select-none pointer-events-none"
      />
    );
  }
  return (
    <svg
      viewBox="0 0 180 180"
      className="w-24 h-24 sm:w-28 sm:h-28 mx-auto select-none pointer-events-none"
      aria-label="Official Darul Quran Academy Seal"
    >
      <circle cx="90" cy="90" r="84" fill="#EFF6FF" stroke="#0B4AA2" strokeWidth="4.5" />
      <circle
        cx="90"
        cy="90"
        r="74"
        fill="none"
        stroke="#C59B27"
        strokeWidth="2"
        strokeDasharray="5 3"
      />
      <circle cx="90" cy="90" r="65" fill="#FFFFFF" stroke="#059669" strokeWidth="1.5" />
      <text
        x="90"
        y="56"
        textAnchor="middle"
        fill="#082B6B"
        fontSize="10"
        fontWeight="800"
        fontFamily="Plus Jakarta Sans, sans-serif"
      >
        DARUL QURAN ACADEMY
      </text>
      <text
        x="90"
        y="83"
        textAnchor="middle"
        fill="#059669"
        fontSize="15"
        fontWeight="700"
        fontFamily="Amiri, serif"
      >
        دار القرآن أكاديمي
      </text>
      <text
        x="90"
        y="105"
        textAnchor="middle"
        fill="#C59B27"
        fontSize="10"
        fontWeight="800"
        fontFamily="Plus Jakarta Sans, sans-serif"
      >
        ONLINE ISLAMIC MADRASA
      </text>
      <text
        x="90"
        y="126"
        textAnchor="middle"
        fill="#082B6B"
        fontSize="8.5"
        fontWeight="700"
        fontFamily="Plus Jakarta Sans, sans-serif"
      >
        OFFICIAL SEAL
      </text>
    </svg>
  );
}

function resolveSignaturesAndSealForDoc(
  doc: PrintableDocPayload,
  branding: AcademyBrandingSettings
): {
  teacherSignatureSrc: string;
  teacherLabel: string;
  principalSignatureSrc: string;
  principalLabel: string;
  sealSrc: string;
} {
  let teacherSignatureSrc = '';
  let teacherLabel = '';
  let principalSignatureSrc = branding.principalSignatureUrl || DEFAULT_PRINCIPAL_SIGNATURE;
  const principalLabel = branding.principalNameTitle || 'Principal / Academy Registrar';
  let sealSrc = branding.academySealUrl || '';

  if (doc.type === 'official_marksheet') {
    teacherSignatureSrc = doc.marksheet.teacherSignatureUrl || '';
    teacherLabel = doc.marksheet.teacherName ? `Ustadh / Teacher (${doc.marksheet.teacherName})` : 'Class Teacher';
    if (doc.marksheet.principalSignatureUrl) principalSignatureSrc = doc.marksheet.principalSignatureUrl;
    if (doc.marksheet.academySealUrl) sealSrc = doc.marksheet.academySealUrl;
  } else if (doc.type === 'official_award') {
    teacherSignatureSrc = doc.award.teacherSignatureUrl || '';
    teacherLabel = doc.award.teacherName ? `Ustadh / Teacher (${doc.award.teacherName})` : 'Authorized Teacher';
    if (doc.award.principalSignatureUrl) principalSignatureSrc = doc.award.principalSignatureUrl;
    if (doc.award.academySealUrl) sealSrc = doc.award.academySealUrl;
  } else if (doc.type === 'certificate') {
    teacherSignatureSrc = doc.cert.teacherSignatureUrl || '';
    teacherLabel = doc.cert.teacherName ? `Ustadh / Teacher (${doc.cert.teacherName})` : 'Instructor';
    if (doc.cert.principalSignatureUrl) principalSignatureSrc = doc.cert.principalSignatureUrl;
    if (doc.cert.academySealUrl) sealSrc = doc.cert.academySealUrl;
  }

  return {
    teacherSignatureSrc,
    teacherLabel,
    principalSignatureSrc,
    principalLabel,
    sealSrc,
  };
}

async function renderDesignedDocumentCanvas(
  doc: PrintableDocPayload,
  branding: AcademyBrandingSettings
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore font loading timeout
    }
  }

  const W = 1240;
  const H = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  const sigInfo = resolveSignaturesAndSealForDoc(doc, branding);
  const [logoImg, rawPrincipalSig, rawTeacherSig, customSealImg] = await Promise.all([
    loadImage('/darul-quran-logo.png'),
    loadImage(sigInfo.principalSignatureSrc),
    sigInfo.teacherSignatureSrc ? loadImage(sigInfo.teacherSignatureSrc) : Promise.resolve(null),
    sigInfo.sealSrc ? loadImage(sigInfo.sealSrc) : Promise.resolve(null),
  ]);

  const principalSigCanvas = rawPrincipalSig ? prepareTransparentSignatureCanvas(rawPrincipalSig) : null;
  const teacherSigCanvas = rawTeacherSig ? prepareTransparentSignatureCanvas(rawTeacherSig) : null;

  // 1. Crisp White A4 Background + Subtle Islamic Geometric Pattern
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  drawIslamicGeometricPattern(ctx, W, H);

  // 2. Royal Blue Outer Frame + Emerald Inner Frame
  ctx.strokeStyle = ROYAL_BLUE;
  ctx.lineWidth = 6;
  ctx.strokeRect(28, 28, W - 56, H - 56);

  ctx.strokeStyle = EMERALD;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(42, 42, W - 84, H - 84);

  // Corner Gold Brackets
  const cornerLen = 40;
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 4.5;
  const corners = [
    [42, 42, 1, 1],
    [W - 42, 42, -1, 1],
    [42, H - 42, 1, -1],
    [W - 42, H - 42, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * cornerLen);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * cornerLen, cy);
    ctx.stroke();
  }

  // 3. Royal Navy -> Royal Blue -> Emerald Green Top Header Banner
  const headerGrad = ctx.createLinearGradient(42, 42, W - 42, 248);
  headerGrad.addColorStop(0, DEEP_BLUE);
  headerGrad.addColorStop(0.55, ROYAL_BLUE);
  headerGrad.addColorStop(1, EMERALD);
  ctx.fillStyle = headerGrad;
  ctx.fillRect(42, 42, W - 84, 214);

  // Subtle gold dot lattice overlay inside header
  ctx.save();
  ctx.beginPath();
  ctx.rect(42, 42, W - 84, 214);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.065)';
  for (let hy = 58; hy < 252; hy += 28) {
    for (let hx = 58; hx < W - 48; hx += 28) {
      ctx.beginPath();
      ctx.arc(hx + ((hy / 28) % 2) * 14, hy, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Double Gold accent rule below header
  ctx.fillStyle = GOLD;
  ctx.fillRect(42, 252, W - 84, 5);
  ctx.fillStyle = 'rgba(197, 155, 39, 0.35)';
  ctx.fillRect(42, 260, W - 84, 1.5);

  // White Crest Card for Darul Quran Academy Logo
  fillRoundedRect(ctx, 76, 68, 184, 160, 18, '#FFFFFF', '#A7F3D0', 3);
  if (logoImg) {
    const pad = 12;
    const boxW = 184 - pad * 2;
    const boxH = 160 - pad * 2;
    const scale = Math.min(boxW / logoImg.width, boxH / logoImg.height);
    const dw = logoImg.width * scale;
    const dh = logoImg.height * scale;
    ctx.drawImage(logoImg, 76 + (184 - dw) / 2, 68 + (160 - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = ROYAL_BLUE;
    ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DARUL QURAN', 168, 154);
  }

  // Academy Header Typography
  ctx.textAlign = 'left';
  ctx.fillStyle = '#A7F3D0';
  ctx.font = '700 17px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('OFFICIAL ACADEMY DOCUMENT', 288, 108);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 42px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('DARUL QURAN ACADEMY', 288, 158);

  ctx.fillStyle = '#E0F2FE';
  ctx.font = '600 26px "Amiri", "Plus Jakarta Sans", serif';
  ctx.fillText('دار القرآن أكاديمي  ·  Online Islamic Madrasa', 288, 200);

  // Document Type Badge on right
  const badgeTitle = resolveDocBadgeTitle(doc);
  ctx.font = '800 16px "Plus Jakarta Sans", system-ui, sans-serif';
  const badgeW = Math.max(226, ctx.measureText(badgeTitle).width + 48);
  const badgeX = W - 76 - badgeW;
  fillRoundedRect(ctx, badgeX, 82, badgeW, 48, 24, '#FFFFFF', GOLD, 2.5);
  ctx.fillStyle = DEEP_BLUE;
  ctx.textAlign = 'center';
  ctx.fillText(badgeTitle, badgeX + badgeW / 2, 112);

  // 4. Subtle Watermark Logo in Center of Sheet
  if (logoImg) {
    ctx.save();
    ctx.globalAlpha = 0.045;
    const wmW = 510;
    const wmH = (logoImg.height / logoImg.width) * wmW;
    ctx.drawImage(logoImg, (W - wmW) / 2, 870 - wmH / 2, wmW, wmH);
    ctx.restore();
  }

  // 5. Render Document-Specific Body
  const left = 78;
  const contentW = W - 156;
  let y = 302;

  if (doc.type === 'official_marksheet') {
    const ms = doc.marksheet;
    drawSectionHeadingWithRule(
      ctx,
      left,
      W,
      y,
      'OFFICIAL STUDENT MARKSHEET',
      `${ms.marksheetNumber}${ms.status === 'draft' ? ' (DRAFT)' : ''}`
    );
    y += 46;

    const halfW = (contentW - 22) / 2;
    const thirdW = (contentW - 32) / 3;

    drawInfoBox(
      ctx,
      left,
      y,
      halfW,
      90,
      'Student Name & Code',
      `${ms.studentName}${ms.studentCode ? ` (${ms.studentCode})` : ''}`,
      DEEP_BLUE
    );
    drawInfoBox(ctx, left + halfW + 22, y, halfW, 90, 'Course / Program', ms.courseTitle, ROYAL_BLUE);
    y += 106;

    drawInfoBox(ctx, left, y, thirdW, 88, 'Examination Name', ms.examinationName || 'Assessment');
    drawInfoBox(
      ctx,
      left + thirdW + 16,
      y,
      thirdW,
      88,
      'Session & Batch',
      `${ms.academicSession || 'Current Term'}${ms.batchName ? ` · ${ms.batchName}` : ''}`
    );
    drawInfoBox(ctx, left + (thirdW + 16) * 2, y, thirdW, 88, 'Issue Date', ms.issueDate);
    y += 112;

    // Subject Marks Table Header
    const tblHeaderGrad = ctx.createLinearGradient(left, y, left + contentW, y);
    tblHeaderGrad.addColorStop(0, DEEP_BLUE);
    tblHeaderGrad.addColorStop(1, ROYAL_BLUE);
    fillRoundedRect(ctx, left, y, contentW, 54, 10, tblHeaderGrad);
    ctx.fillStyle = GOLD;
    ctx.fillRect(left, y + 51, contentW, 3);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('#', left + 16, y + 34);
    ctx.fillText('SUBJECT & BOOK', left + 52, y + 34);
    ctx.textAlign = 'center';
    ctx.fillText('TOTAL', left + 520, y + 34);
    ctx.fillText('PASS', left + 605, y + 34);
    ctx.fillText('OBTAINED', left + 700, y + 34);
    ctx.fillText('% / GRADE', left + 820, y + 34);
    ctx.textAlign = 'left';
    ctx.fillText('REMARKS', left + 915, y + 34);
    y += 54;

    const visibleSubjects = (ms.subjects || []).slice(0, 10);
    if (visibleSubjects.length === 0) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(left, y, contentW, 120);
      ctx.strokeStyle = '#CBD5E1';
      ctx.strokeRect(left, y, contentW, 120);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#64748B';
      ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('Blank Official Marksheet Template — No subjects or marks entered yet.', W / 2, y + 66);
      y += 120;
    } else {
      const rowH = Math.min(66, Math.floor(620 / visibleSubjects.length));
      visibleSubjects.forEach((s, idx) => {
        ctx.fillStyle = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
        ctx.fillRect(left, y, contentW, rowH);
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(left, y, contentW, rowH);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#64748B';
        ctx.font = '700 16px "IBM Plex Mono", monospace';
        ctx.fillText(String(idx + 1), left + 16, y + rowH / 2 + 5);

        ctx.fillStyle = '#0F172A';
        ctx.font = '700 17px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(s.subjectName.slice(0, 32), left + 52, y + 27);
        ctx.fillStyle = '#475569';
        ctx.font = '500 14px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(
          `${s.bookName || '—'}${s.examinationName ? ` · ${s.examinationName}` : ''}`.slice(0, 38),
          left + 52,
          y + 49
        );

        ctx.textAlign = 'center';
        ctx.fillStyle = '#334155';
        ctx.font = '600 17px "IBM Plex Mono", monospace';
        ctx.fillText(String(s.totalMarks), left + 520, y + rowH / 2 + 5);
        ctx.fillText(String(s.passingMarks), left + 605, y + rowH / 2 + 5);
        ctx.fillStyle = ROYAL_BLUE;
        ctx.font = '800 18px "IBM Plex Mono", monospace';
        ctx.fillText(String(s.obtainedMarks), left + 700, y + rowH / 2 + 5);

        ctx.fillStyle = s.passed ? '#065F46' : '#B91C1C';
        ctx.font = '800 16px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(`${s.percentage}% · ${s.grade}`, left + 820, y + 28);
        ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(s.passed ? 'PASS' : 'FAIL', left + 820, y + 48);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#475569';
        ctx.font = '500 14px "Plus Jakarta Sans", system-ui, sans-serif';
        const rem = wrapLines(ctx, s.teacherRemarks || '—', 155).slice(0, 2);
        rem.forEach((ln, li) => ctx.fillText(ln, left + 915, y + 25 + li * 18));

        y += rowH;
      });
    }

    y += 22;
    const summaryFill = ms.overallPassed ? '#ECFDF5' : '#FEF2F2';
    const summaryStroke = ms.overallPassed ? EMERALD : '#EF4444';
    fillRoundedRect(ctx, left, y, contentW, 88, 14, summaryFill, summaryStroke, 2.5);

    ctx.textAlign = 'left';
    ctx.fillStyle = DEEP_BLUE;
    ctx.font = '800 19px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      `OVERALL: ${ms.overallObtainedMarks} / ${ms.overallTotalMarks}   (${ms.overallPercentage}%)`,
      left + 24,
      y + 38
    );
    ctx.fillStyle = '#475569';
    ctx.font = '600 16px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      (ms.overallRemarks || 'Evaluated under Darul Quran Academy Official Grading System.').slice(0, 62),
      left + 24,
      y + 66
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = ms.overallPassed ? '#065F46' : '#991B1B';
    ctx.font = '800 23px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      `GRADE ${ms.overallGrade} · ${ms.subjects.length === 0 ? 'DRAFT' : ms.overallPassed ? 'PASSED' : 'NEEDS IMPROVEMENT'}`,
      W - left - 24,
      y + 52
    );
  } else if (doc.type === 'official_award') {
    const a = doc.award;
    const cardGrad = ctx.createLinearGradient(left, y, left, y + 1110);
    cardGrad.addColorStop(0, '#F4F8FF');
    cardGrad.addColorStop(0.5, '#FFFFFF');
    cardGrad.addColorStop(1, '#F2FBF7');
    fillRoundedRect(ctx, left, y, contentW, 1110, 22, cardGrad, ROYAL_BLUE, 4);
    fillRoundedRect(ctx, left + 16, y + 16, contentW - 32, 1078, 16, 'rgba(255,255,255,0.9)', GOLD, 2.2);

    ctx.textAlign = 'center';
    const cx = W / 2;

    ctx.fillStyle = EMERALD;
    ctx.font = '700 42px "Amiri", serif';
    ctx.fillText('بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ', cx, y + 102);

    fillRoundedRect(ctx, cx - 285, y + 136, 570, 48, 24, '#EFF6FF', '#93C5FD', 2);
    ctx.fillStyle = ROYAL_BLUE;
    ctx.font = '800 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('ACADEMIC REWARDS & ACHIEVEMENT AWARD', cx, y + 167);

    ctx.fillStyle = '#475569';
    ctx.font = '600 23px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Presented with honor to', cx, y + 238);

    ctx.fillStyle = DEEP_BLUE;
    ctx.font = '800 50px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(a.studentName, cx, y + 312);

    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 240, y + 334);
    ctx.lineTo(cx + 240, y + 334);
    ctx.stroke();

    ctx.fillStyle = ROYAL_BLUE;
    ctx.font = '800 34px "Plus Jakarta Sans", system-ui, sans-serif';
    const titleLines = wrapLines(ctx, a.awardTitle, contentW - 140).slice(0, 2);
    titleLines.forEach((ln, idx) => ctx.fillText(ln, cx, y + 404 + idx * 44));

    fillRoundedRect(ctx, cx - 270, y + 482, 540, 94, 18, '#ECFDF5', EMERALD, 2.5);
    ctx.fillStyle = '#065F46';
    ctx.font = '800 28px "IBM Plex Mono", monospace';
    ctx.fillText(a.verifiedMetricValue, cx, y + 528);
    ctx.fillStyle = '#047857';
    ctx.font = '600 17px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`Verified Record: ${a.verifiedMetricSource}`, cx, y + 558);

    ctx.fillStyle = '#334155';
    ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
    const descLines = wrapLines(
      ctx,
      a.description || 'Awarded for verified excellence at Darul Quran Academy.',
      contentW - 160
    ).slice(0, 4);
    descLines.forEach((ln, idx) => ctx.fillText(ln, cx, y + 634 + idx * 34));

    if (a.achievementCriteria) {
      fillRoundedRect(ctx, left + 48, y + 790, contentW - 96, 92, 14, '#F8FAFC', '#CBD5E1', 2);
      ctx.fillStyle = '#64748B';
      ctx.font = '700 15px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('ACHIEVEMENT CRITERIA', cx, y + 820);
      ctx.fillStyle = DEEP_BLUE;
      ctx.font = '600 19px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(a.achievementCriteria.slice(0, 82), cx, y + 855);
    }

    const cardW = (contentW - 120) / 2;
    drawInfoBox(ctx, left + 48, y + 920, cardW, 98, 'Award Date', a.awardDate);
    drawInfoBox(ctx, left + 72 + cardW, y + 920, cardW, 98, 'Award Reference', a.awardNumber, ROYAL_BLUE);
  } else if (doc.type === 'admission') {
    const a = doc.admission;
    drawSectionHeadingWithRule(ctx, left, W, y, 'STUDENT ADMISSION RECORD', `App No: ${a.applicationNumber}`);
    y += 46;

    const statusUpper = String(a.status || 'pending').replace(/_/g, ' ').toUpperCase();
    const isApproved = a.status === 'approved';
    fillRoundedRect(
      ctx,
      left,
      y,
      contentW,
      68,
      14,
      isApproved ? '#ECFDF5' : '#EFF6FF',
      isApproved ? '#10B981' : '#93C5FD',
      2
    );
    ctx.textAlign = 'left';
    ctx.fillStyle = isApproved ? '#065F46' : DEEP_BLUE;
    ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`Admission Status: ${statusUpper}`, left + 24, y + 42);

    if (a.assignedStudentCode) {
      ctx.textAlign = 'right';
      ctx.fillStyle = ROYAL_BLUE;
      ctx.font = '700 22px "IBM Plex Mono", monospace';
      ctx.fillText(`Student ID: ${a.assignedStudentCode}`, W - left - 24, y + 42);
    }
    y += 94;

    const halfW = (contentW - 22) / 2;
    const boxH = 104;
    const gap = 20;

    drawInfoBox(ctx, left, y, halfW, boxH, 'Student Full Name', a.studentName, DEEP_BLUE);
    drawInfoBox(ctx, left + halfW + 22, y, halfW, boxH, 'Arabic Name', a.arabicName || '—');
    y += boxH + gap;

    drawInfoBox(
      ctx,
      left,
      y,
      halfW,
      boxH,
      'Gender',
      a.gender ? a.gender.charAt(0).toUpperCase() + a.gender.slice(1) : '—'
    );
    drawInfoBox(ctx, left + halfW + 22, y, halfW, boxH, 'Date of Birth', a.dateOfBirth || '—');
    y += boxH + gap;

    drawInfoBox(ctx, left, y, halfW, boxH, 'Parent / Guardian', a.parentName);
    drawInfoBox(
      ctx,
      left + halfW + 22,
      y,
      halfW,
      boxH,
      'Mobile / WhatsApp',
      a.whatsapp ? `${a.mobile} / ${a.whatsapp}` : a.mobile
    );
    y += boxH + gap;

    drawInfoBox(ctx, left, y, contentW, 112, 'Enrolled Program / Course', a.courseTitle, ROYAL_BLUE);
    y += 112 + gap;

    if (a.email || a.address) {
      drawInfoBox(ctx, left, y, halfW, boxH, 'Registered Email', a.email || '—');
      drawInfoBox(ctx, left + halfW + 22, y, halfW, boxH, 'City / Address', a.address || '—');
      y += boxH + gap;
    }

    if (a.previousEducation) {
      drawInfoBox(ctx, left, y, contentW, 108, 'Previous Islamic Education', a.previousEducation);
    }
  } else if (doc.type === 'receipt') {
    const f = doc.fee;
    drawSectionHeadingWithRule(ctx, left, W, y, 'OFFICIAL FEE PAYMENT RECEIPT', `#${f.receiptNumber || f.id}`);
    y += 46;

    const halfW = (contentW - 22) / 2;
    drawInfoBox(ctx, left, y, halfW, 96, 'Student Name', f.studentName, DEEP_BLUE);
    drawInfoBox(ctx, left + halfW + 22, y, halfW, 96, 'Course', f.courseTitle, ROYAL_BLUE);
    y += 116;
    drawInfoBox(ctx, left, y, halfW, 96, 'Billing Period', f.billingMonth);
    drawInfoBox(
      ctx,
      left + halfW + 22,
      y,
      halfW,
      96,
      'Payment Method & Status',
      `${(f.paymentMethod || 'Pending').toUpperCase()} · ${String(f.status || 'paid').toUpperCase()}`,
      EMERALD
    );
    y += 128;

    const rows: [string, string, boolean?][] = [
      [`Base Fee (${formatFeeTypeLabel(f.feeType)})`, `INR ${f.baseAmountInr.toLocaleString('en-IN')}`],
    ];
    if ((f.booksFeeInr || 0) > 0) {
      rows.push(['Books & Study Material', `INR ${(f.booksFeeInr || 0).toLocaleString('en-IN')}`]);
    }
    if ((f.additionalFeeInr || 0) > 0) {
      rows.push([
        f.additionalFeeLabel || 'Additional Fee',
        `INR ${(f.additionalFeeInr || 0).toLocaleString('en-IN')}`,
      ]);
    }
    rows.push(['Scholarship / Discount', `-INR ${f.discountInr.toLocaleString('en-IN')}`]);
    rows.push(['Late Fee', `INR ${f.lateFeeInr.toLocaleString('en-IN')}`]);
    rows.push(['TOTAL AMOUNT PAID', `INR ${f.paidAmountInr.toLocaleString('en-IN')}`, true]);

    const tblGrad = ctx.createLinearGradient(left, y, left + contentW, y);
    tblGrad.addColorStop(0, DEEP_BLUE);
    tblGrad.addColorStop(1, ROYAL_BLUE);
    fillRoundedRect(ctx, left, y, contentW, 56, 10, tblGrad);
    ctx.fillStyle = GOLD;
    ctx.fillRect(left, y + 53, contentW, 3);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('FEE DESCRIPTION', left + 24, y + 36);
    ctx.textAlign = 'right';
    ctx.fillText('AMOUNT (INR)', W - left - 24, y + 36);
    y += 56;

    rows.forEach(([desc, amt, isTotal], idx) => {
      const rowH = isTotal ? 68 : 56;
      ctx.fillStyle = isTotal ? '#ECFDF5' : idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
      ctx.fillRect(left, y, contentW, rowH);
      ctx.strokeStyle = isTotal ? '#10B981' : '#E2E8F0';
      ctx.lineWidth = isTotal ? 2.5 : 1.5;
      ctx.strokeRect(left, y, contentW, rowH);

      ctx.textAlign = 'left';
      ctx.fillStyle = isTotal ? '#065F46' : '#0F172A';
      ctx.font = isTotal
        ? '800 24px "Plus Jakarta Sans", system-ui, sans-serif'
        : '600 21px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(desc, left + 24, y + (isTotal ? 42 : 36));

      ctx.textAlign = 'right';
      ctx.font = isTotal
        ? '800 26px "IBM Plex Mono", monospace'
        : '700 21px "IBM Plex Mono", monospace';
      ctx.fillText(amt, W - left - 24, y + (isTotal ? 42 : 36));
      y += rowH;
    });

    const tx = f.transactionId || f.upiTransactionRef || f.razorpayPaymentId;
    if (tx) {
      y += 28;
      drawInfoBox(ctx, left, y, contentW, 96, 'Transaction / Reference ID', tx, ROYAL_BLUE);
    }
  } else if (doc.type === 'certificate') {
    const c = doc.cert;
    const certGrad = ctx.createLinearGradient(left, y, left, y + 1090);
    certGrad.addColorStop(0, '#F4F8FF');
    certGrad.addColorStop(0.5, '#FFFFFF');
    certGrad.addColorStop(1, '#F2FBF7');
    fillRoundedRect(ctx, left, y, contentW, 1090, 22, certGrad, ROYAL_BLUE, 4);
    fillRoundedRect(ctx, left + 16, y + 16, contentW - 32, 1058, 16, 'rgba(255,255,255,0.9)', GOLD, 2.2);

    ctx.textAlign = 'center';
    const cx = W / 2;

    ctx.fillStyle = EMERALD;
    ctx.font = '700 42px "Amiri", serif';
    ctx.fillText('بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ', cx, y + 108);

    fillRoundedRect(ctx, cx - 260, y + 146, 520, 48, 24, '#EFF6FF', '#93C5FD', 2);
    ctx.fillStyle = ROYAL_BLUE;
    ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('CERTIFICATE OF COMPLETION', cx, y + 178);

    ctx.fillStyle = '#475569';
    ctx.font = '500 26px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('This official Academy certificate proudly certifies that', cx, y + 266);

    ctx.fillStyle = DEEP_BLUE;
    ctx.font = '800 54px "Plus Jakarta Sans", system-ui, sans-serif';
    const nameLines = wrapLines(ctx, c.studentName, contentW - 140).slice(0, 2);
    nameLines.forEach((ln, idx) => {
      ctx.fillText(ln, cx, y + 350 + idx * 62);
    });

    const afterNameY = y + 365 + (nameLines.length - 1) * 62;
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 240, afterNameY + 14);
    ctx.lineTo(cx + 240, afterNameY + 14);
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.font = '500 26px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('has successfully completed the Islamic Madrasa curriculum in', cx, afterNameY + 76);

    ctx.fillStyle = ROYAL_BLUE;
    ctx.font = '800 34px "Plus Jakarta Sans", system-ui, sans-serif';
    const courseLines = wrapLines(ctx, c.courseTitle, contentW - 160).slice(0, 2);
    courseLines.forEach((ln, idx) => {
      ctx.fillText(ln, cx, afterNameY + 132 + idx * 44);
    });

    const afterCourseY = afterNameY + 146 + (courseLines.length - 1) * 44;
    fillRoundedRect(ctx, cx - 185, afterCourseY + 26, 370, 62, 31, '#ECFDF5', EMERALD, 2.5);
    ctx.fillStyle = '#065F46';
    ctx.font = '800 26px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`FINAL GRADE: ${c.grade}`, cx, afterCourseY + 66);

    const cardW = (contentW - 110) / 2;
    drawInfoBox(ctx, left + 42, y + 895, cardW, 108, 'Completion Date', c.completionDate);
    drawInfoBox(ctx, left + 68 + cardW, y + 895, cardW, 108, 'Verification Code', c.certificateNumber, ROYAL_BLUE);
  } else if (doc.type === 'award_summary') {
    drawSectionHeadingWithRule(ctx, left, W, y, 'ACADEMIC REWARDS & ACHIEVEMENT AWARD');
    y += 46;

    const halfW = (contentW - 22) / 2;
    drawInfoBox(ctx, left, y, halfW, 96, 'Student Name', doc.studentName, DEEP_BLUE);
    drawInfoBox(
      ctx,
      left + halfW + 22,
      y,
      halfW,
      96,
      'Program / Student ID',
      `${doc.courseTitle || 'Islamic Madrasa'}${doc.studentCode ? ` · ${doc.studentCode}` : ''}`,
      ROYAL_BLUE
    );
    y += 126;

    doc.milestones.slice(0, 6).forEach((m, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cardX = left + col * (halfW + 22);
      const cardY = y + row * 210;
      fillRoundedRect(
        ctx,
        cardX,
        cardY,
        halfW,
        188,
        16,
        m.earned ? '#ECFDF5' : '#F8FAFC',
        m.earned ? EMERALD : '#CBD5E1',
        2.5
      );
      ctx.textAlign = 'left';
      ctx.fillStyle = DEEP_BLUE;
      ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(m.title, cardX + 22, cardY + 38);

      ctx.textAlign = 'right';
      ctx.fillStyle = m.earned ? EMERALD : '#64748B';
      ctx.font = '800 16px "IBM Plex Mono", monospace';
      ctx.fillText(m.earned ? 'ACHIEVED' : 'IN PROGRESS', cardX + halfW - 22, cardY + 38);

      ctx.textAlign = 'left';
      ctx.fillStyle = ROYAL_BLUE;
      ctx.font = '800 44px "IBM Plex Mono", monospace';
      ctx.fillText(m.metric, cardX + 22, cardY + 100);

      ctx.fillStyle = '#334155';
      ctx.font = '500 18px "Plus Jakarta Sans", system-ui, sans-serif';
      const detailLines = wrapLines(ctx, m.detail, halfW - 44).slice(0, 2);
      detailLines.forEach((ln, li) => {
        ctx.fillText(ln, cardX + 22, cardY + 138 + li * 24);
      });
    });
  } else {
    drawSectionHeadingWithRule(ctx, left, W, y, 'OFFICIAL STUDENT MARKSHEET / REPORT CARD');
    y += 46;

    const totalObtained = doc.results.reduce((s, r) => s + Number(r.marksObtained || 0), 0);
    const totalMax = doc.results.reduce((s, r) => s + Number(r.maxMarks || 0), 0);
    const pct = totalMax > 0 ? Math.round((totalObtained / maxSafe(totalMax)) * 100) : 0;

    const thirdW = (contentW - 32) / 3;
    drawInfoBox(ctx, left, y, thirdW, 96, 'Student Name', doc.studentName, DEEP_BLUE);
    drawInfoBox(ctx, left + thirdW + 16, y, thirdW, 96, 'Total Marks', `${totalObtained} / ${totalMax}`, ROYAL_BLUE);
    drawInfoBox(
      ctx,
      left + (thirdW + 16) * 2,
      y,
      thirdW,
      96,
      'Overall Result',
      `${pct}% · ${pct >= 40 ? 'PASS' : 'NEEDS REVIEW'}`,
      EMERALD
    );
    y += 126;

    const tblGrad = ctx.createLinearGradient(left, y, left + contentW, y);
    tblGrad.addColorStop(0, DEEP_BLUE);
    tblGrad.addColorStop(1, ROYAL_BLUE);
    fillRoundedRect(ctx, left, y, contentW, 56, 10, tblGrad);
    ctx.fillStyle = GOLD;
    ctx.fillRect(left, y + 53, contentW, 3);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('EXAM & SUBJECT', left + 20, y + 35);
    ctx.textAlign = 'right';
    ctx.fillText('MARKS', left + 650, y + 35);
    ctx.textAlign = 'center';
    ctx.fillText('GRADE', left + 770, y + 35);
    ctx.textAlign = 'left';
    ctx.fillText('TEACHER REMARKS', left + 860, y + 35);
    y += 56;

    doc.results.slice(0, 12).forEach((r, idx) => {
      const rowH = 74;
      ctx.fillStyle = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
      ctx.fillRect(left, y, contentW, rowH);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(left, y, contentW, rowH);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#0F172A';
      ctx.font = '700 19px "Plus Jakarta Sans", system-ui, sans-serif';
      const titleLines = wrapLines(ctx, `${r.examTitle} · ${r.subjectName}`, 470).slice(0, 2);
      titleLines.forEach((ln, li) => ctx.fillText(ln, left + 20, y + 30 + li * 23));

      ctx.textAlign = 'right';
      ctx.fillStyle = ROYAL_BLUE;
      ctx.font = '700 20px "IBM Plex Mono", monospace';
      ctx.fillText(`${r.marksObtained} / ${r.maxMarks}`, left + 650, y + 43);

      fillRoundedRect(ctx, left + 725, y + 18, 90, 38, 10, '#ECFDF5', '#6EE7B7', 1.5);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#065F46';
      ctx.font = '800 20px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(r.grade || '—', left + 770, y + 44);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#475569';
      ctx.font = '500 17px "Plus Jakarta Sans", system-ui, sans-serif';
      const remLines = wrapLines(ctx, r.remarks || 'Good effort', 210).slice(0, 2);
      remLines.forEach((ln, li) => ctx.fillText(ln, left + 860, y + 30 + li * 22));

      y += rowH;
    });
  }

  // 6. Official Footer: Selected Teacher Signature + Round Academy Seal + Principal Signature
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left, 1468);
  ctx.lineTo(W - left, 1468);
  ctx.stroke();

  const sigLineY = 1592;

  // Left: Selected Teacher Signature OR Issued Record note
  if (sigInfo.teacherLabel || teacherSigCanvas) {
    const tCenterX = left + 150;
    if (teacherSigCanvas) {
      const maxSigW = 240;
      const maxSigH = 90;
      const scale = Math.min(maxSigW / teacherSigCanvas.width, maxSigH / teacherSigCanvas.height);
      const drawW = teacherSigCanvas.width * scale;
      const drawH = teacherSigCanvas.height * scale;
      ctx.drawImage(teacherSigCanvas, tCenterX - drawW / 2, sigLineY - drawH - 4, drawW, drawH);
    }
    ctx.textAlign = 'center';
    ctx.strokeStyle = ROYAL_BLUE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left + 10, sigLineY);
    ctx.lineTo(left + 290, sigLineY);
    ctx.stroke();
    ctx.fillStyle = DEEP_BLUE;
    ctx.font = '700 17px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(sigInfo.teacherLabel || 'Class Teacher', tCenterX, 1622);
    ctx.fillStyle = EMERALD;
    ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Authorized Instructor', tCenterX, 1645);
  } else {
    ctx.textAlign = 'left';
    ctx.fillStyle = DEEP_BLUE;
    ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('DARUL QURAN ACADEMY — OFFICIAL RECORD', left, 1528);
    ctx.fillStyle = '#64748B';
    ctx.font = '500 16px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`Issued On: ${new Date().toLocaleDateString('en-IN', { dateStyle: 'medium' })}`, left, 1560);
    ctx.fillText('Online Islamic Madrasa · Verified Portal Document', left, 1588);
  }

  // Center: Round Official Academy Seal
  drawAcademySeal(ctx, W / 2, 1574, customSealImg);

  // Right: Principal / Academy Registrar Signature
  const pCenterX = W - left - 150;
  if (principalSigCanvas) {
    const maxSigW = 250;
    const maxSigH = 96;
    const scale = Math.min(maxSigW / principalSigCanvas.width, maxSigH / principalSigCanvas.height);
    const drawW = principalSigCanvas.width * scale;
    const drawH = principalSigCanvas.height * scale;
    ctx.drawImage(principalSigCanvas, pCenterX - drawW / 2, sigLineY - drawH - 4, drawW, drawH);
  }
  ctx.textAlign = 'center';
  ctx.strokeStyle = ROYAL_BLUE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W - left - 290, sigLineY);
  ctx.lineTo(W - left - 10, sigLineY);
  ctx.stroke();
  ctx.fillStyle = DEEP_BLUE;
  ctx.font = '700 17px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(sigInfo.principalLabel, pCenterX, 1622);
  ctx.fillStyle = EMERALD;
  ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Darul Quran Academy', pCenterX, 1645);

  // Slim Institutional Bottom Bar
  const footGrad = ctx.createLinearGradient(42, 1672, W - 42, 1672);
  footGrad.addColorStop(0, DEEP_BLUE);
  footGrad.addColorStop(0.55, ROYAL_BLUE);
  footGrad.addColorStop(1, EMERALD);
  ctx.fillStyle = footGrad;
  ctx.fillRect(42, 1672, W - 84, 40);
  ctx.fillStyle = GOLD;
  ctx.fillRect(42, 1672, W - 84, 3);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#E0F2FE';
  ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    'DARUL QURAN ACADEMY  ·  ONLINE ISLAMIC MADRASA  ·  VERIFIED OFFICIAL DOCUMENT',
    W / 2,
    1697
  );

  return canvas;
}

function maxSafe(n: number): number {
  return n > 0 ? n : 1;
}

async function buildStyledVectorFallbackPdf(
  docPayload: PrintableDocPayload,
  branding: AcademyBrandingSettings
): Promise<jsPDF> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  pdf.setDrawColor(11, 74, 162);
  pdf.setLineWidth(1.2);
  pdf.rect(6, 6, 198, 285);
  pdf.setDrawColor(5, 150, 105);
  pdf.setLineWidth(0.5);
  pdf.rect(9, 9, 192, 279);

  pdf.setFillColor(11, 74, 162);
  pdf.rect(9, 9, 192, 30, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.text('DARUL QURAN ACADEMY', 16, 22);
  pdf.setFontSize(9);
  pdf.setTextColor(167, 243, 208);
  pdf.text('OFFICIAL ACADEMY DOCUMENT · ONLINE ISLAMIC MADRASA', 16, 30);

  pdf.setTextColor(15, 23, 42);
  let y = 52;
  const line = (label: string, val: string) => {
    pdf.setFontSize(10);
    pdf.setFont('helvetica', 'bold');
    pdf.text(`${label}:`, 16, y);
    pdf.setFont('helvetica', 'normal');
    pdf.text(val, 68, y);
    y += 8;
  };

  if (docPayload.type === 'official_marksheet') {
    const ms = docPayload.marksheet;
    pdf.setFontSize(14);
    pdf.text(`OFFICIAL MARKSHEET (${ms.marksheetNumber})`, 16, y);
    y += 10;
    line('Student Name', ms.studentName);
    line('Course', ms.courseTitle);
    line('Examination', ms.examinationName);
    line(
      'Overall Score',
      `${ms.overallObtainedMarks}/${ms.overallTotalMarks} (${ms.overallPercentage}% · Grade ${ms.overallGrade})`
    );
    for (const s of ms.subjects) {
      line(`${s.subjectName} (${s.bookName || '—'})`, `${s.obtainedMarks}/${s.totalMarks} (${s.percentage}% · ${s.grade})`);
    }
  } else if (docPayload.type === 'official_award') {
    const a = docPayload.award;
    pdf.setFontSize(14);
    pdf.text('ACADEMIC REWARDS & ACHIEVEMENT AWARD', 16, y);
    y += 10;
    line('Student Name', a.studentName);
    line('Award Title', a.awardTitle);
    line('Verified Achievement', `${a.verifiedMetricValue} (${a.verifiedMetricSource})`);
    line('Award Date', a.awardDate);
    line('Reference', a.awardNumber);
  } else if (docPayload.type === 'receipt') {
    const f = docPayload.fee;
    pdf.setFontSize(14);
    pdf.text(`FEE PAYMENT RECEIPT #${f.receiptNumber || f.id}`, 16, y);
    y += 12;
    line('Student Name', f.studentName);
    line('Course', f.courseTitle);
    line('Fee Type', formatFeeTypeLabel(f.feeType));
    line('Billing Period', f.billingMonth);
    line('Total Paid', `INR ${f.paidAmountInr.toLocaleString('en-IN')}`);
  } else if (docPayload.type === 'admission') {
    const a = docPayload.admission;
    pdf.setFontSize(14);
    pdf.text(`ADMISSION RECORD (${a.applicationNumber})`, 16, y);
    y += 12;
    line('Student Name', a.studentName);
    line('Parent Name', a.parentName);
    line('Course', a.courseTitle);
    line('Status', a.status.toUpperCase());
  } else if (docPayload.type === 'certificate') {
    const c = docPayload.cert;
    pdf.setFontSize(14);
    pdf.text('CERTIFICATE OF COMPLETION', 16, y);
    y += 12;
    line('Student Name', c.studentName);
    line('Course', c.courseTitle);
    line('Final Grade', c.grade);
    line('Completion Date', c.completionDate);
    line('Verify Code', c.certificateNumber);
  } else if (docPayload.type === 'award_summary') {
    pdf.setFontSize(14);
    pdf.text(`ACADEMIC AWARD SUMMARY — ${docPayload.studentName}`, 16, y);
    y += 12;
    for (const m of docPayload.milestones) {
      line(m.title, `${m.metric} (${m.earned ? 'ACHIEVED' : 'IN PROGRESS'})`);
    }
  } else {
    pdf.setFontSize(14);
    pdf.text(`MARKSHEET — ${docPayload.studentName}`, 16, y);
    y += 12;
    for (const r of docPayload.results) {
      line(`${r.examTitle} (${r.subjectName})`, `${r.marksObtained}/${r.maxMarks} · Grade ${r.grade}`);
    }
  }

  const sigInfo = resolveSignaturesAndSealForDoc(docPayload, branding);
  pdf.setDrawColor(203, 213, 225);
  pdf.setLineWidth(0.4);
  pdf.line(16, 246, 194, 246);

  try {
    const rawSig = await loadImage(sigInfo.principalSignatureSrc);
    const sigCanvas = rawSig ? prepareTransparentSignatureCanvas(rawSig) : null;
    if (sigCanvas) {
      const sigPng = sigCanvas.toDataURL('image/png');
      const maxW = 46;
      const maxH = 19;
      const ratio = sigCanvas.width / sigCanvas.height || 2;
      let drawW = maxW;
      let drawH = drawW / ratio;
      if (drawH > maxH) {
        drawH = maxH;
        drawW = drawH * ratio;
      }
      pdf.addImage(sigPng, 'PNG', 165 - drawW / 2, 267 - drawH, drawW, drawH);
    }
  } catch {
    // ignore fallback signature error
  }

  pdf.setDrawColor(11, 74, 162);
  pdf.setLineWidth(0.5);
  pdf.line(138, 268, 192, 268);
  pdf.setTextColor(8, 43, 107);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.text(sigInfo.principalLabel, 165, 274, { align: 'center' });
  pdf.setTextColor(5, 150, 105);
  pdf.setFontSize(8);
  pdf.text('Darul Quran Academy', 165, 279, { align: 'center' });

  return pdf;
}

export function PrintableDocumentModal({ doc, branding: propBranding, onClose }: PrintableDocumentModalProps) {
  const { t } = useLanguage();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [liveBranding, setLiveBranding] = useState<AcademyBrandingSettings>(
    propBranding || DEFAULT_ACADEMY_BRANDING
  );
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [savingImage, setSavingImage] = useState(false);
  const [downloadMsg, setDownloadMsg] = useState('');

  useEffect(() => {
    if (propBranding) {
      setLiveBranding(propBranding);
      return;
    }
    return subscribeAcademyBranding(setLiveBranding);
  }, [propBranding]);

  const branding = propBranding || liveBranding;
  const sigInfo = resolveSignaturesAndSealForDoc(doc, branding);
  const fileBase = resolveDocFileName(doc);

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    setDownloadMsg('');
    try {
      try {
        const canvas = await renderDesignedDocumentCanvas(doc, branding);
        const imgData = canvas.toDataURL('image/png');
        const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        pdf.addImage(imgData, 'PNG', 0, 0, 210, 297);
        pdf.save(`${fileBase}.pdf`);
        setDownloadMsg(`Saved ${fileBase}.pdf`);
        return;
      } catch {
        // Fallback to styled vector jsPDF
      }
      const fallbackPdf = await buildStyledVectorFallbackPdf(doc, branding);
      fallbackPdf.save(`${fileBase}.pdf`);
      setDownloadMsg(`Saved ${fileBase}.pdf`);
    } catch (err) {
      setDownloadMsg(err instanceof Error ? err.message : 'Unable to generate PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleSaveCopyPng = async () => {
    setSavingImage(true);
    setDownloadMsg('');
    try {
      const canvas = await renderDesignedDocumentCanvas(doc, branding);
      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = `${fileBase}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setDownloadMsg(`Saved ${fileBase}.png`);
    } catch {
      const htmlBody = containerRef.current?.innerHTML || '';
      const fullHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>${fileBase} — DARUL QURAN ACADEMY</title></head><body>${htmlBody}</body></html>`;
      const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${fileBase}.html`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setDownloadMsg(`Saved ${fileBase}.html`);
    } finally {
      setSavingImage(false);
    }
  };

  const reportTotals =
    doc.type === 'report_card'
      ? (() => {
          const obtained = doc.results.reduce((s, r) => s + Number(r.marksObtained || 0), 0);
          const max = doc.results.reduce((s, r) => s + Number(r.maxMarks || 0), 0);
          const pct = max > 0 ? Math.round((obtained / max) * 100) : 0;
          return { obtained, max, pct };
        })()
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-start sm:items-center justify-center p-2 sm:p-4 print-modal-backdrop"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden my-auto">
        <div className="shrink-0 bg-white px-3 sm:px-6 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 no-print">
          <div className="min-w-0">
            <span className="text-xs sm:text-sm font-semibold text-slate-900 block truncate">
              {t('officialPreviewTitle')}
            </span>
            {downloadMsg && (
              <span className="text-[11px] font-medium text-emerald-700 block truncate">
                {downloadMsg}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 select-none">
            <button
              type="button"
              disabled={savingImage}
              onClick={() => void handleSaveCopyPng()}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-medium text-[#0B4AA2] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{savingImage ? t('saving') : t('saveImageBtn')}</span>
            </button>
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 sm:py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#0B4AA2] to-[#059669] hover:opacity-95 rounded-lg cursor-pointer disabled:opacity-60 shadow-xs"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{downloadingPdf ? t('generatingPdf') : t('downloadPdf')}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
              title={t('printDocument')}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t('printDocument')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
              aria-label={t('close')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-slate-50/75">
          <div ref={containerRef} className="p-3 sm:p-6 print-only-container bg-white">
            <div className="relative border-2 border-[#0B4AA2] rounded-xl overflow-hidden bg-white shadow-sm">
              <div className="m-1.5 border border-[#059669]/65 rounded-lg overflow-hidden dqa-doc-geometric-bg relative">
                {/* Gold Corner Accents */}
                <span className="pointer-events-none absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-[#C59B27] z-20" />
                <span className="pointer-events-none absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-[#C59B27] z-20" />
                <span className="pointer-events-none absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-[#C59B27] z-20" />
                <span className="pointer-events-none absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 border-[#C59B27] z-20" />

                {/* Official Royal Navy -> Emerald Green Header */}
                <div className="islamic-lattice-bg text-white p-4 sm:p-5 border-b-[3px] border-[#C59B27] flex flex-wrap items-center justify-between gap-4 relative">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-16 h-14 rounded-xl bg-white p-1 border border-emerald-300 shadow-sm flex items-center justify-center shrink-0">
                      <img
                        src="/darul-quran-logo.png"
                        alt="Darul Quran Academy Logo"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold tracking-widest text-emerald-200 uppercase">
                        Official Academy Document
                      </div>
                      <h2 className="text-lg sm:text-xl font-extrabold text-white tracking-tight truncate">
                        DARUL QURAN ACADEMY
                      </h2>
                      <div className="font-arabic text-sm text-blue-100">
                        دار القرآن أكاديمي · Online Islamic Madrasa
                      </div>
                    </div>
                  </div>
                  <span className="px-3.5 py-1.5 rounded-full bg-white text-[#082B6B] border border-[#C59B27] text-[10px] font-extrabold tracking-wider shrink-0 shadow-xs">
                    {resolveDocBadgeTitle(doc)}
                  </span>
                </div>

                {/* Subtle Gold Hairline */}
                <div className="h-px bg-gradient-to-r from-[#0B4AA2]/20 via-[#C59B27]/60 to-[#059669]/20" />

                <div className="p-5 sm:p-6 space-y-5 relative">
                  {doc.type === 'official_marksheet' && (
                    <div className="space-y-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#C59B27]/40">
                        <div>
                          <h3 className="text-base font-extrabold text-[#082B6B]">
                            OFFICIAL STUDENT MARKSHEET
                          </h3>
                          <p className="text-[11px] text-slate-600">
                            {doc.marksheet.examinationName}
                            {doc.marksheet.academicSession ? ` · ${doc.marksheet.academicSession}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase ${
                              doc.marksheet.status === 'published'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {doc.marksheet.status}
                          </span>
                          <span className="font-mono font-bold text-[#0B4AA2] bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-md">
                            {doc.marksheet.marksheetNumber}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="bg-slate-50/90 border border-slate-200 border-t-2 border-t-[#0B4AA2] rounded-lg p-3">
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            Student Name &amp; ID
                          </div>
                          <div className="font-bold text-slate-900 mt-0.5">
                            {doc.marksheet.studentName}
                            {doc.marksheet.studentCode ? ` (${doc.marksheet.studentCode})` : ''}
                          </div>
                        </div>
                        <div className="bg-slate-50/90 border border-slate-200 border-t-2 border-t-[#0B4AA2] rounded-lg p-3">
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            Course &amp; Batch
                          </div>
                          <div className="font-bold text-[#0B4AA2] mt-0.5">
                            {doc.marksheet.courseTitle}
                            {doc.marksheet.batchName ? ` · ${doc.marksheet.batchName}` : ''}
                          </div>
                        </div>
                        <div className="bg-slate-50/90 border border-slate-200 border-t-2 border-t-[#059669] rounded-lg p-3">
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            Issue Date
                          </div>
                          <div className="font-bold text-slate-900 mt-0.5">{doc.marksheet.issueDate}</div>
                        </div>
                      </div>

                      <div className="overflow-x-auto border border-slate-200 rounded-lg shadow-2xs">
                        <table className="w-full border-collapse text-xs">
                          <thead className="bg-gradient-to-r from-[#082B6B] to-[#0B4AA2] text-white border-b-2 border-[#C59B27]">
                            <tr>
                              <th className="p-2.5 text-start">#</th>
                              <th className="p-2.5 text-start">Subject</th>
                              <th className="p-2.5 text-start">Book</th>
                              <th className="p-2.5 text-center">Total</th>
                              <th className="p-2.5 text-center">Passing</th>
                              <th className="p-2.5 text-center">Obtained</th>
                              <th className="p-2.5 text-center">% / Grade</th>
                              <th className="p-2.5 text-center">Status</th>
                              <th className="p-2.5 text-start">Remarks</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 bg-white">
                            {doc.marksheet.subjects.length === 0 ? (
                              <tr>
                                <td colSpan={9} className="p-6 text-center text-slate-500">
                                  Blank Official Marksheet Template — Subjects &amp; marks not entered yet.
                                </td>
                              </tr>
                            ) : (
                              doc.marksheet.subjects.map((s, idx) => (
                                <tr key={s.id} className={idx % 2 === 1 ? 'bg-slate-50/60' : ''}>
                                  <td className="p-2.5 font-mono text-slate-500">{idx + 1}</td>
                                  <td className="p-2.5 font-semibold text-slate-900">
                                    {s.subjectName}
                                    {s.examinationName && (
                                      <span className="block text-[10px] font-normal text-slate-500">
                                        {s.examinationName}
                                      </span>
                                    )}
                                  </td>
                                  <td className="p-2.5 text-slate-700">{s.bookName || '—'}</td>
                                  <td className="p-2.5 text-center font-mono tabular-nums">{s.totalMarks}</td>
                                  <td className="p-2.5 text-center font-mono tabular-nums">{s.passingMarks}</td>
                                  <td className="p-2.5 text-center font-mono tabular-nums font-bold text-[#0B4AA2]">
                                    {s.obtainedMarks}
                                  </td>
                                  <td className="p-2.5 text-center font-semibold">
                                    {s.percentage}% · <span className="text-[#059669]">{s.grade}</span>
                                  </td>
                                  <td className="p-2.5 text-center">
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                        s.passed
                                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                          : 'bg-red-50 text-red-700 border border-red-200'
                                      }`}
                                    >
                                      {s.passed ? 'PASS' : 'FAIL'}
                                    </span>
                                  </td>
                                  <td className="p-2.5 text-slate-600">{s.teacherRemarks || '—'}</td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      <div
                        className={`rounded-xl border-2 p-3.5 flex flex-wrap items-center justify-between gap-2 ${
                          doc.marksheet.overallPassed
                            ? 'bg-emerald-50/75 border-emerald-400'
                            : 'bg-red-50/75 border-red-300'
                        }`}
                      >
                        <div>
                          <div className="font-extrabold text-sm text-[#082B6B]">
                            Total: {doc.marksheet.overallObtainedMarks} / {doc.marksheet.overallTotalMarks} (
                            {doc.marksheet.overallPercentage}%)
                          </div>
                          {doc.marksheet.overallRemarks && (
                            <div className="text-xs text-slate-600 mt-0.5">{doc.marksheet.overallRemarks}</div>
                          )}
                        </div>
                        <div className="text-end">
                          <span className="inline-block px-3.5 py-1.5 rounded-lg bg-white border border-[#C59B27] font-extrabold text-sm text-[#082B6B] shadow-2xs">
                            Grade: {doc.marksheet.overallGrade} ·{' '}
                            {doc.marksheet.subjects.length === 0
                              ? 'DRAFT'
                              : doc.marksheet.overallPassed
                                ? 'PASS'
                                : 'FAIL'}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {doc.type === 'official_award' && (
                    <div className="border-4 border-double border-[#0B4AA2] rounded-xl p-2 bg-gradient-to-b from-blue-50/45 via-white to-emerald-50/45">
                      <div className="border border-[#C59B27]/80 rounded-lg p-5 sm:p-7 text-center space-y-4">
                        <div className="font-arabic text-2xl sm:text-3xl text-[#059669] font-bold">
                          بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
                        </div>
                        <div className="inline-block px-4 py-1 rounded-full bg-blue-50 border border-blue-200 text-xs font-extrabold tracking-widest text-[#0B4AA2]">
                          ACADEMIC REWARDS &amp; ACHIEVEMENT AWARD
                        </div>
                        <div>
                          <h3 className="text-2xl sm:text-3xl font-extrabold text-[#082B6B] border-b-2 border-[#C59B27] inline-block pb-1 px-5">
                            {doc.award.studentName}
                          </h3>
                        </div>
                        <div className="text-lg font-extrabold text-[#0B4AA2]">{doc.award.awardTitle}</div>
                        <div className="max-w-md mx-auto bg-emerald-50/90 border border-emerald-300 rounded-xl p-3.5 shadow-2xs">
                          <div className="font-mono font-extrabold text-xl text-emerald-800">
                            {doc.award.verifiedMetricValue}
                          </div>
                          <div className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                            Verified Record: {doc.award.verifiedMetricSource}
                          </div>
                        </div>
                        {doc.award.description && (
                          <p className="text-sm text-slate-700 max-w-lg mx-auto">{doc.award.description}</p>
                        )}
                        {doc.award.achievementCriteria && (
                          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 max-w-lg mx-auto">
                            <strong>Criteria:</strong> {doc.award.achievementCriteria}
                          </p>
                        )}
                        <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                          <span>Award Date: {doc.award.awardDate}</span>
                          <span className="font-mono font-semibold text-[#0B4AA2]">
                            Award Ref: {doc.award.awardNumber}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {doc.type === 'receipt' && (
                    <div className="space-y-4 text-sm">
                      <div className="flex justify-between items-center gap-2 flex-wrap pb-2.5 border-b border-[#C59B27]/40">
                        <h3 className="text-base font-extrabold text-[#082B6B]">FEE PAYMENT RECEIPT</h3>
                        <span className="font-mono text-xs font-semibold text-[#0B4AA2] bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-md">
                          #{doc.fee.receiptNumber || doc.fee.id}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="bg-slate-50/90 border border-slate-200 border-t-2 border-t-[#0B4AA2] rounded-lg p-3">
                          <div className="text-slate-500 text-[10px] font-semibold uppercase">Student Name</div>
                          <div className="font-bold text-slate-900 mt-0.5">{doc.fee.studentName}</div>
                        </div>
                        <div className="bg-slate-50/90 border border-slate-200 border-t-2 border-t-[#0B4AA2] rounded-lg p-3">
                          <div className="text-slate-500 text-[10px] font-semibold uppercase">Course</div>
                          <div className="font-bold text-slate-900 mt-0.5">{doc.fee.courseTitle}</div>
                        </div>
                        <div className="bg-slate-50/90 border border-slate-200 border-t-2 border-t-[#0B4AA2] rounded-lg p-3">
                          <div className="text-slate-500 text-[10px] font-semibold uppercase">Billing Period</div>
                          <div className="font-bold text-slate-900 mt-0.5">{doc.fee.billingMonth}</div>
                        </div>
                        <div className="bg-slate-50/90 border border-slate-200 border-t-2 border-t-[#059669] rounded-lg p-3">
                          <div className="text-slate-500 text-[10px] font-semibold uppercase">Payment Method</div>
                          <div className="font-bold text-emerald-700 uppercase mt-0.5">
                            {doc.fee.paymentMethod || 'Pending'} · {doc.fee.status}
                          </div>
                        </div>
                      </div>
                      <div className="overflow-x-auto border border-slate-200 rounded-lg shadow-2xs">
                        <table className="w-full text-xs border-collapse">
                          <thead className="bg-gradient-to-r from-[#082B6B] to-[#0B4AA2] text-white border-b-2 border-[#C59B27]">
                            <tr>
                              <th className="p-2.5 text-start">Description</th>
                              <th className="p-2.5 text-end whitespace-nowrap">Amount (INR)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 bg-white">
                            <tr>
                              <td className="p-2.5">Base Fee ({formatFeeTypeLabel(doc.fee.feeType)})</td>
                              <td className="p-2.5 text-end font-mono tabular-nums whitespace-nowrap">
                                ₹{doc.fee.baseAmountInr.toLocaleString('en-IN')}
                              </td>
                            </tr>
                            {(doc.fee.booksFeeInr || 0) > 0 && (
                              <tr className="bg-slate-50/60">
                                <td className="p-2.5">Books &amp; Study Material</td>
                                <td className="p-2.5 text-end font-mono tabular-nums whitespace-nowrap">
                                  ₹{(doc.fee.booksFeeInr || 0).toLocaleString('en-IN')}
                                </td>
                              </tr>
                            )}
                            {(doc.fee.additionalFeeInr || 0) > 0 && (
                              <tr>
                                <td className="p-2.5">{doc.fee.additionalFeeLabel || 'Additional Fee'}</td>
                                <td className="p-2.5 text-end font-mono tabular-nums whitespace-nowrap">
                                  ₹{(doc.fee.additionalFeeInr || 0).toLocaleString('en-IN')}
                                </td>
                              </tr>
                            )}
                            <tr>
                              <td className="p-2.5">Scholarship / Discount</td>
                              <td className="p-2.5 text-end font-mono tabular-nums whitespace-nowrap">
                                -₹{doc.fee.discountInr.toLocaleString('en-IN')}
                              </td>
                            </tr>
                            <tr className="bg-slate-50/60">
                              <td className="p-2.5">Late Fee</td>
                              <td className="p-2.5 text-end font-mono tabular-nums whitespace-nowrap">
                                ₹{doc.fee.lateFeeInr.toLocaleString('en-IN')}
                              </td>
                            </tr>
                            <tr className="bg-emerald-50 font-bold text-emerald-900">
                              <td className="p-2.5">Total Paid</td>
                              <td className="p-2.5 text-end font-mono tabular-nums whitespace-nowrap">
                                ₹{doc.fee.paidAmountInr.toLocaleString('en-IN')}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                      {(doc.fee.transactionId || doc.fee.upiTransactionRef || doc.fee.razorpayPaymentId) && (
                        <div className="text-[11px] font-mono text-slate-600 break-all bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                          Transaction / Reference ID:{' '}
                          {doc.fee.transactionId || doc.fee.upiTransactionRef || doc.fee.razorpayPaymentId}
                        </div>
                      )}
                    </div>
                  )}

                  {doc.type === 'admission' && (
                    <div className="space-y-4 text-xs">
                      <div className="flex flex-wrap justify-between items-center gap-2 pb-2.5 border-b border-[#C59B27]/40">
                        <h3 className="text-base font-extrabold text-[#082B6B]">STUDENT ADMISSION RECORD</h3>
                        <span className="font-mono font-semibold text-[#0B4AA2] bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-md">
                          {doc.admission.applicationNumber}
                        </span>
                      </div>

                      <div
                        className={`rounded-lg px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-2 ${
                          doc.admission.status === 'approved'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                            : 'bg-blue-50 border-blue-200 text-[#082B6B]'
                        }`}
                      >
                        <span className="font-bold uppercase">
                          Status: {doc.admission.status.replace(/_/g, ' ')}
                        </span>
                        {doc.admission.assignedStudentCode && (
                          <span className="font-mono font-bold text-[#0B4AA2]">
                            Student ID: {doc.admission.assignedStudentCode}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="bg-slate-50/90 border border-slate-200 border-t-2 border-t-[#0B4AA2] rounded-lg p-3">
                          <div className="text-[10px] font-semibold uppercase text-slate-500">Student Full Name</div>
                          <div className="font-bold text-slate-900 mt-0.5">{doc.admission.studentName}</div>
                        </div>
                        <div className="bg-slate-50/90 border border-slate-200 border-t-2 border-t-[#0B4AA2] rounded-lg p-3">
                          <div className="text-[10px] font-semibold uppercase text-slate-500">Arabic Name</div>
                          <div className="font-bold font-arabic text-sm text-slate-900 mt-0.5">
                            {doc.admission.arabicName || '—'}
                          </div>
                        </div>
                        <div className="bg-slate-50/90 border border-slate-200 border-t-2 border-t-[#0B4AA2] rounded-lg p-3">
                          <div className="text-[10px] font-semibold uppercase text-slate-500">Gender</div>
                          <div className="font-bold capitalize text-slate-900 mt-0.5">{doc.admission.gender}</div>
                        </div>
                        <div className="bg-slate-50/90 border border-slate-200 border-t-2 border-t-[#0B4AA2] rounded-lg p-3">
                          <div className="text-[10px] font-semibold uppercase text-slate-500">Date of Birth</div>
                          <div className="font-bold text-slate-900 mt-0.5">{doc.admission.dateOfBirth || '—'}</div>
                        </div>
                        <div className="bg-slate-50/90 border border-slate-200 border-t-2 border-t-[#0B4AA2] rounded-lg p-3">
                          <div className="text-[10px] font-semibold uppercase text-slate-500">Parent / Guardian</div>
                          <div className="font-bold text-slate-900 mt-0.5">{doc.admission.parentName}</div>
                        </div>
                        <div className="bg-slate-50/90 border border-slate-200 border-t-2 border-t-[#0B4AA2] rounded-lg p-3">
                          <div className="text-[10px] font-semibold uppercase text-slate-500">Mobile / WhatsApp</div>
                          <div className="font-bold font-mono text-slate-900 mt-0.5">
                            {doc.admission.whatsapp
                              ? `${doc.admission.mobile} / ${doc.admission.whatsapp}`
                              : doc.admission.mobile}
                          </div>
                        </div>
                        <div className="sm:col-span-2 bg-slate-50/90 border border-slate-200 border-t-2 border-t-[#059669] rounded-lg p-3">
                          <div className="text-[10px] font-semibold uppercase text-slate-500">
                            Enrolled Course / Program
                          </div>
                          <div className="font-bold text-[#0B4AA2] mt-0.5">{doc.admission.courseTitle}</div>
                        </div>
                      </div>
                    </div>
                  )}

                  {doc.type === 'certificate' && (
                    <div className="border-4 border-double border-[#0B4AA2] rounded-xl p-2 bg-gradient-to-b from-blue-50/45 via-white to-emerald-50/45">
                      <div className="border border-[#C59B27]/80 rounded-lg p-5 sm:p-7 text-center space-y-5">
                        <div className="font-arabic text-2xl sm:text-3xl text-[#059669] font-bold">
                          بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
                        </div>
                        <div className="inline-block px-4 py-1 rounded-full bg-blue-50 border border-blue-200 text-xs font-extrabold tracking-widest text-[#0B4AA2]">
                          CERTIFICATE OF COMPLETION
                        </div>
                        <p className="text-sm text-slate-600">
                          This official Academy certificate proudly certifies that
                        </p>
                        <div>
                          <h3 className="text-2xl sm:text-3xl font-extrabold text-[#082B6B] border-b-2 border-[#C59B27] inline-block pb-1 px-5">
                            {doc.cert.studentName}
                          </h3>
                        </div>
                        <p className="text-sm text-slate-700 max-w-md mx-auto leading-relaxed">
                          has successfully completed the prescribed Islamic Madrasa studies in{' '}
                          <strong className="text-[#0B4AA2]">{doc.cert.courseTitle}</strong> with Final Grade{' '}
                          <strong className="text-[#059669]">{doc.cert.grade}</strong>.
                        </p>
                        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                          <span>Completion Date: {doc.cert.completionDate}</span>
                          <span className="font-mono font-semibold text-[#0B4AA2]">
                            Verify Code: {doc.cert.certificateNumber}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {doc.type === 'award_summary' && (
                    <div className="space-y-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#C59B27]/40">
                        <div>
                          <h3 className="text-base font-extrabold text-[#082B6B]">
                            ACADEMIC REWARDS &amp; ACHIEVEMENT AWARD
                          </h3>
                          <p className="text-slate-600 mt-0.5">
                            Student: <strong>{doc.studentName}</strong>
                            {doc.studentCode ? ` · ${doc.studentCode}` : ''}
                            {doc.courseTitle ? ` · ${doc.courseTitle}` : ''}
                          </p>
                        </div>
                        <Award className="w-6 h-6 text-[#059669]" />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {doc.milestones.map((m) => (
                          <div
                            key={m.title}
                            className={`border rounded-xl p-3.5 space-y-1.5 ${
                              m.earned ? 'bg-emerald-50/75 border-emerald-300' : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900">{m.title}</span>
                              <span
                                className={`text-[10px] font-mono font-bold uppercase ${
                                  m.earned ? 'text-emerald-700' : 'text-slate-500'
                                }`}
                              >
                                {m.earned ? 'Achieved' : 'In Progress'}
                              </span>
                            </div>
                            <div className="text-xl font-extrabold font-mono text-[#0B4AA2]">{m.metric}</div>
                            <div className="text-[11px] text-slate-600">{m.detail}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {doc.type === 'report_card' && (
                    <div className="space-y-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#C59B27]/40">
                        <h3 className="text-base font-extrabold text-[#082B6B]">
                          OFFICIAL STUDENT MARKSHEET — {doc.studentName}
                        </h3>
                        {reportTotals && (
                          <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                            Overall: {reportTotals.obtained}/{reportTotals.max} ({reportTotals.pct}%)
                          </span>
                        )}
                      </div>
                      <div className="overflow-x-auto border border-slate-200 rounded-lg shadow-2xs">
                        <table className="w-full border-collapse">
                          <thead className="bg-gradient-to-r from-[#082B6B] to-[#0B4AA2] text-white border-b-2 border-[#C59B27]">
                            <tr>
                              <th className="p-2.5 text-start">Exam / Subject</th>
                              <th className="p-2.5 text-end whitespace-nowrap">Marks</th>
                              <th className="p-2.5 text-center">Grade</th>
                              <th className="p-2.5 text-start">Teacher Remarks</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 bg-white">
                            {doc.results.map((r, idx) => (
                              <tr key={r.id} className={idx % 2 === 1 ? 'bg-slate-50/60' : ''}>
                                <td className="p-2.5 font-medium">
                                  {r.examTitle} · {r.subjectName}
                                </td>
                                <td className="p-2.5 text-end font-mono tabular-nums font-semibold text-[#0B4AA2] whitespace-nowrap">
                                  {r.marksObtained} / {r.maxMarks}
                                </td>
                                <td className="p-2.5 text-center font-bold text-[#059669]">{r.grade}</td>
                                <td className="p-2.5 text-slate-600">{r.remarks}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Official Round Academy Seal + Teacher & Principal Signatures Footer */}
                  <div className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 items-end gap-4 text-[11px] text-slate-600">
                    <div className="text-center">
                      {sigInfo.teacherLabel || sigInfo.teacherSignatureSrc ? (
                        <div>
                          <div className="h-12 flex items-end justify-center mb-1">
                            {sigInfo.teacherSignatureSrc ? (
                              <img
                                src={sigInfo.teacherSignatureSrc}
                                alt={sigInfo.teacherLabel}
                                className="max-h-12 w-auto object-contain select-none pointer-events-none"
                              />
                            ) : (
                              <span className="text-[10px] italic text-slate-400">No Teacher Signature Selected</span>
                            )}
                          </div>
                          <div className="border-t border-[#0B4AA2]/75 pt-1">
                            <div className="font-bold text-[#082B6B]">{sigInfo.teacherLabel}</div>
                            <div className="text-[10px] font-medium text-[#059669]">Authorized Instructor</div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-center sm:justify-start gap-1.5 text-[#059669] font-semibold pb-2">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>Verified Official Document</span>
                        </div>
                      )}
                    </div>

                    <div className="text-center">
                      <DefaultRoundAcademySealSvg sealUrl={sigInfo.sealSrc} />
                    </div>

                    <div className="text-center">
                      <div className="h-12 flex items-end justify-center mb-1">
                        <img
                          src={sigInfo.principalSignatureSrc}
                          alt={sigInfo.principalLabel}
                          className="academy-signature max-h-12 w-auto object-contain mix-blend-multiply select-none pointer-events-none"
                        />
                      </div>
                      <div className="border-t border-[#0B4AA2]/75 pt-1">
                        <div className="font-bold text-[#082B6B]">{sigInfo.principalLabel}</div>
                        <div className="text-[10px] font-medium text-[#059669]">Darul Quran Academy</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Slim Institutional Footer Strip */}
                <div className="bg-gradient-to-r from-[#082B6B] via-[#0B4AA2] to-[#059669] border-t-2 border-[#C59B27] py-1.5 px-4 text-center">
                  <span className="text-[10px] font-semibold tracking-wider text-blue-100 uppercase">
                    Darul Quran Academy · Online Islamic Madrasa · Verified Official Record
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
