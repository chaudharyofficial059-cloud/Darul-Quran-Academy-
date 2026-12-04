import { useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { Download, FileText, Printer, X } from 'lucide-react';
import {
  AdmissionApplication,
  CertificateRecord,
  ExamResult,
  FeeRecord,
} from '../types/madrasa';

export type PrintableDocPayload =
  | { type: 'receipt'; fee: FeeRecord }
  | { type: 'admission'; admission: AdmissionApplication }
  | { type: 'certificate'; cert: CertificateRecord }
  | { type: 'report_card'; studentName: string; results: ExamResult[] };

interface PrintableDocumentModalProps {
  doc: PrintableDocPayload;
  onClose: () => void;
}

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
    const clean = rawNum.replace(/[^a-zA-Z0-9_-]/g, '-');
    return `Receipt-${clean}`;
  }
  if (doc.type === 'admission') {
    return `Admission-${doc.admission.applicationNumber.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  }
  if (doc.type === 'certificate') {
    return `Certificate-${doc.cert.certificateNumber.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  }
  return `Report-Card-${doc.studentName.replace(/[^a-zA-Z0-9_-]+/g, '-')}`;
}

function buildFallbackTextPdf(docPayload: PrintableDocPayload): jsPDF {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  pdf.setFillColor(15, 37, 71);
  pdf.rect(0, 0, 210, 28, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFontSize(16);
  pdf.text('DARUL QURAN ACADEMY', 16, 14);
  pdf.setFontSize(9);
  pdf.text('OFFICIAL ACADEMY DOCUMENT', 16, 21);

  pdf.setTextColor(15, 23, 42);
  let y = 42;
  const line = (label: string, val: string) => {
    pdf.setFontSize(10);
    pdf.setFont('helvetica', 'bold');
    pdf.text(`${label}:`, 16, y);
    pdf.setFont('helvetica', 'normal');
    pdf.text(val, 68, y);
    y += 8;
  };

  if (docPayload.type === 'receipt') {
    const f = docPayload.fee;
    pdf.setFontSize(14);
    pdf.setFont('helvetica', 'bold');
    pdf.text(`FEE PAYMENT RECEIPT  #${f.receiptNumber || f.id}`, 16, y);
    y += 12;
    line('Student Name', f.studentName);
    line('Course', f.courseTitle);
    line('Fee Type', formatFeeTypeLabel(f.feeType));
    line('Billing Period', f.billingMonth);
    line('Payment Method', (f.paymentMethod || 'Pending').toUpperCase());
    line('Base Fee', `INR ${f.baseAmountInr.toLocaleString('en-IN')}`);
    if ((f.booksFeeInr || 0) > 0) line('Books Fee', `INR ${(f.booksFeeInr || 0).toLocaleString('en-IN')}`);
    if ((f.additionalFeeInr || 0) > 0) {
      line(f.additionalFeeLabel || 'Additional Fee', `INR ${(f.additionalFeeInr || 0).toLocaleString('en-IN')}`);
    }
    if (f.discountInr > 0) line('Discount', `-INR ${f.discountInr.toLocaleString('en-IN')}`);
    if (f.lateFeeInr > 0) line('Late Fee', `INR ${f.lateFeeInr.toLocaleString('en-IN')}`);
    y += 2;
    pdf.setFontSize(12);
    line('Total Paid', `INR ${f.paidAmountInr.toLocaleString('en-IN')}`);
    const tx = f.transactionId || f.upiTransactionRef || f.razorpayPaymentId;
    if (tx) line('Reference ID', tx);
  } else if (docPayload.type === 'admission') {
    const a = docPayload.admission;
    pdf.setFontSize(14);
    pdf.text(`ADMISSION RECORD (${a.applicationNumber})`, 16, y);
    y += 12;
    line('Student Name', a.studentName);
    line('Parent Name', a.parentName);
    line('Mobile', a.mobile);
    line('Course', a.courseTitle);
    line('Status', a.status.toUpperCase());
    if (a.assignedStudentCode) line('Student ID', a.assignedStudentCode);
  } else if (docPayload.type === 'certificate') {
    const c = docPayload.cert;
    pdf.setFontSize(14);
    pdf.text('CERTIFICATE OF COMPLETION', 16, y);
    y += 12;
    line('Student Name', c.studentName);
    line('Course', c.courseTitle);
    line('Grade', c.grade);
    line('Completion Date', c.completionDate);
    line('Verify Code', c.certificateNumber);
  } else {
    pdf.setFontSize(14);
    pdf.text(`REPORT CARD — ${docPayload.studentName}`, 16, y);
    y += 12;
    for (const r of docPayload.results) {
      line(`${r.examTitle} (${r.subjectName})`, `${r.marksObtained}/${r.maxMarks} · Grade ${r.grade}`);
    }
  }
  return pdf;
}

export function PrintableDocumentModal({ doc, onClose }: PrintableDocumentModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [savingImage, setSavingImage] = useState(false);
  const [downloadMsg, setDownloadMsg] = useState('');

  const fileBase = resolveDocFileName(doc);

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    setDownloadMsg('');
    try {
      const target = containerRef.current;
      if (target) {
        try {
          const canvas = await html2canvas(target, {
            scale: 2,
            backgroundColor: '#FFFFFF',
            useCORS: true,
            logging: false,
          });
          const imgData = canvas.toDataURL('image/png');
          const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
          const pageWidth = pdf.internal.pageSize.getWidth();
          const pageHeight = pdf.internal.pageSize.getHeight();
          const margin = 10;
          const imgWidth = pageWidth - margin * 2;
          const imgHeight = (canvas.height * imgWidth) / canvas.width;
          const finalHeight = Math.min(imgHeight, pageHeight - margin * 2);
          const finalWidth =
            imgHeight > pageHeight - margin * 2
              ? (canvas.width * finalHeight) / canvas.height
              : imgWidth;
          pdf.addImage(imgData, 'PNG', margin, margin, finalWidth, finalHeight);
          pdf.save(`${fileBase}.pdf`);
          setDownloadMsg(`Saved ${fileBase}.pdf`);
          return;
        } catch {
          // Fall back to structured vector jsPDF generation (works reliably on restricted WebViews)
        }
      }
      const fallbackPdf = buildFallbackTextPdf(doc);
      fallbackPdf.save(`${fileBase}.pdf`);
      setDownloadMsg(`Saved ${fileBase}.pdf`);
    } catch (err) {
      setDownloadMsg(err instanceof Error ? err.message : 'Unable to generate PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleSaveCopyPngOrHtml = async () => {
    setSavingImage(true);
    setDownloadMsg('');
    try {
      const target = containerRef.current;
      if (target) {
        try {
          const canvas = await html2canvas(target, {
            scale: 2,
            backgroundColor: '#FFFFFF',
            useCORS: true,
            logging: false,
          });
          const pngUrl = canvas.toDataURL('image/png');
          const a = document.createElement('a');
          a.href = pngUrl;
          a.download = `${fileBase}.png`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setDownloadMsg(`Saved ${fileBase}.png`);
          return;
        } catch {
          // Fallback to clean HTML download
        }
      }
      const htmlBody = containerRef.current?.innerHTML || '';
      const fullHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>${fileBase} — DARUL QURAN ACADEMY</title><style>body{font-family:system-ui,-apple-system,sans-serif;color:#0f172a;max-width:760px;margin:24px auto;padding:20px;background:#fff}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #cbd5e1;padding:8px 10px;font-size:13px;text-align:left}.text-right{text-align:right}.font-bold{font-weight:700}.font-mono{font-family:ui-monospace,monospace}</style></head><body>${htmlBody}</body></html>`;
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto print-modal-backdrop"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full shadow-2xl overflow-hidden my-6">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 no-print">
          <div>
            <span className="text-sm font-semibold text-slate-900 block">
              Receipt &amp; Official Document
            </span>
            {downloadMsg && (
              <span className="text-[11px] font-medium text-emerald-700">{downloadMsg}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 select-none">
            <button
              type="button"
              disabled={savingImage}
              onClick={() => void handleSaveCopyPngOrHtml()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{savingImage ? 'Saving...' : 'Save Copy'}</span>
            </button>
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F2547] hover:bg-[#163668] rounded-lg cursor-pointer disabled:opacity-60"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{downloadingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
              title="Browser Print"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
              aria-label="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div ref={containerRef} className="p-6 sm:p-8 print-only-container space-y-6 bg-white">
          {/* Academy Official Header */}
          <div className="border-b-2 border-[#0B4AA2] pb-4 flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold tracking-wider text-[#059669]">
                OFFICIAL ACADEMY DOCUMENT
              </div>
              <h2 className="text-xl font-bold text-[#0B4AA2]">DARUL QURAN ACADEMY</h2>
              <div className="font-arabic text-base text-slate-700">دار القرآن أكاديمي</div>
            </div>
            <img
              src="/darul-quran-logo.png"
              alt="Darul Quran Academy Logo"
              className="w-16 h-14 object-contain rounded-lg bg-white border border-slate-200 p-1 shrink-0"
            />
          </div>

          {doc.type === 'receipt' && (
            <div className="space-y-4 text-sm">
              <div className="flex justify-between items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-900">FEE PAYMENT RECEIPT</h3>
                <span className="font-mono text-xs font-semibold text-slate-700">
                  #{doc.fee.receiptNumber || doc.fee.id}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs">
                <div>
                  <div className="text-slate-500">Student Name</div>
                  <div className="font-semibold text-slate-900">{doc.fee.studentName}</div>
                </div>
                <div>
                  <div className="text-slate-500">Course</div>
                  <div className="font-semibold text-slate-900">{doc.fee.courseTitle}</div>
                </div>
                <div>
                  <div className="text-slate-500">Billing Period</div>
                  <div className="font-semibold text-slate-900">{doc.fee.billingMonth}</div>
                </div>
                <div>
                  <div className="text-slate-500">Payment Method</div>
                  <div className="font-semibold text-slate-900 uppercase">
                    {doc.fee.paymentMethod || 'Pending'}
                  </div>
                </div>
              </div>
              <table className="w-full text-xs border-collapse border border-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="p-2.5 text-left border-b border-slate-200">Description</th>
                    <th className="p-2.5 text-right border-b border-slate-200">Amount (INR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="p-2.5">Base Fee ({formatFeeTypeLabel(doc.fee.feeType)})</td>
                    <td className="p-2.5 text-right font-mono tabular-nums">
                      ₹{doc.fee.baseAmountInr.toLocaleString('en-IN')}
                    </td>
                  </tr>
                  {(doc.fee.booksFeeInr || 0) > 0 && (
                    <tr>
                      <td className="p-2.5">Books &amp; Study Material</td>
                      <td className="p-2.5 text-right font-mono tabular-nums">
                        ₹{(doc.fee.booksFeeInr || 0).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  )}
                  {(doc.fee.additionalFeeInr || 0) > 0 && (
                    <tr>
                      <td className="p-2.5">{doc.fee.additionalFeeLabel || 'Additional Fee'}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums">
                        ₹{(doc.fee.additionalFeeInr || 0).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  )}
                  <tr>
                    <td className="p-2.5">Scholarship / Discount</td>
                    <td className="p-2.5 text-right font-mono tabular-nums">
                      -₹{doc.fee.discountInr.toLocaleString('en-IN')}
                    </td>
                  </tr>
                  <tr>
                    <td className="p-2.5">Late Fee</td>
                    <td className="p-2.5 text-right font-mono tabular-nums">
                      ₹{doc.fee.lateFeeInr.toLocaleString('en-IN')}
                    </td>
                  </tr>
                  <tr className="bg-slate-50 font-bold">
                    <td className="p-2.5">Total Paid</td>
                    <td className="p-2.5 text-right font-mono tabular-nums">
                      ₹{doc.fee.paidAmountInr.toLocaleString('en-IN')}
                    </td>
                  </tr>
                </tbody>
              </table>
              {(doc.fee.transactionId || doc.fee.upiTransactionRef || doc.fee.razorpayPaymentId) && (
                <div className="text-[11px] font-mono text-slate-600 break-all">
                  Transaction / Reference ID:{' '}
                  {doc.fee.transactionId || doc.fee.upiTransactionRef || doc.fee.razorpayPaymentId}
                </div>
              )}
            </div>
          )}

          {doc.type === 'admission' && (
            <div className="space-y-4 text-xs">
              <div className="flex justify-between items-center">
                <h3 className="text-base font-bold text-slate-900">ADMISSION RECORD</h3>
                <span className="font-mono font-semibold text-slate-700">
                  {doc.admission.applicationNumber}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border border-slate-200 rounded-lg p-4">
                <div>
                  <span className="text-slate-500">Student Full Name:</span>{' '}
                  <strong>{doc.admission.studentName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Arabic Name:</span>{' '}
                  <strong className="font-arabic">{doc.admission.arabicName || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Gender:</span>{' '}
                  <strong className="capitalize">{doc.admission.gender}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Date of Birth:</span>{' '}
                  <strong>{doc.admission.dateOfBirth || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Parent / Guardian:</span>{' '}
                  <strong>{doc.admission.parentName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Mobile / WhatsApp:</span>{' '}
                  <strong className="font-mono">{doc.admission.mobile}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Course:</span>{' '}
                  <strong>{doc.admission.courseTitle}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Status:</span>{' '}
                  <strong className="uppercase">{doc.admission.status}</strong>
                </div>
                {doc.admission.assignedStudentCode && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-500">Assigned Student ID:</span>{' '}
                    <strong className="font-mono">{doc.admission.assignedStudentCode}</strong>
                  </div>
                )}
              </div>
            </div>
          )}

          {doc.type === 'certificate' && (
            <div className="border-4 border-double border-amber-500 rounded-xl p-8 text-center space-y-5 bg-amber-50/20">
              <div className="font-arabic text-2xl text-amber-800">
                بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
              </div>
              <div className="text-xs font-semibold tracking-widest text-amber-700">
                CERTIFICATE OF COMPLETION
              </div>
              <p className="text-sm text-slate-600">This certifies that</p>
              <h3 className="text-2xl font-bold text-[#0F2547]">{doc.cert.studentName}</h3>
              <p className="text-sm text-slate-700 max-w-md mx-auto leading-relaxed">
                has successfully completed the prescribed Islamic Madrasa studies in{' '}
                <strong>{doc.cert.courseTitle}</strong> with Grade <strong>{doc.cert.grade}</strong>.
              </p>
              <div className="pt-4 border-t border-amber-200 flex items-center justify-between text-xs text-slate-600">
                <span>Completion Date: {doc.cert.completionDate}</span>
                <span className="font-mono font-semibold">
                  Verify Code: {doc.cert.certificateNumber}
                </span>
              </div>
            </div>
          )}

          {doc.type === 'report_card' && (
            <div className="space-y-4 text-xs">
              <h3 className="text-base font-bold text-slate-900">
                STUDENT EXAM REPORT CARD — {doc.studentName}
              </h3>
              <table className="w-full border-collapse border border-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="p-2.5 text-left border-b border-slate-200">Exam / Subject</th>
                    <th className="p-2.5 text-right border-b border-slate-200">Marks</th>
                    <th className="p-2.5 text-center border-b border-slate-200">Grade</th>
                    <th className="p-2.5 text-left border-b border-slate-200">Teacher Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {doc.results.map((r) => (
                    <tr key={r.id}>
                      <td className="p-2.5 font-medium">
                        {r.examTitle} · {r.subjectName}
                      </td>
                      <td className="p-2.5 text-right font-mono tabular-nums">
                        {r.marksObtained} / {r.maxMarks}
                      </td>
                      <td className="p-2.5 text-center font-bold">{r.grade}</td>
                      <td className="p-2.5 text-slate-600">{r.remarks}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
