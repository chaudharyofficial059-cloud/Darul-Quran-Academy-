import 'dotenv/config';
import { Buffer } from 'node:buffer';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import process from 'node:process';
import express, { type NextFunction, type Request, type Response } from 'express';
import { cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { type DecodedIdToken, getAuth } from 'firebase-admin/auth';
import { FieldValue, type Firestore, getFirestore } from 'firebase-admin/firestore';
import QRCode from 'qrcode';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

const appRootDir = fs.existsSync(path.resolve(process.cwd(), 'firebase-applet-config.json'))
  ? process.cwd()
  : path.resolve(import.meta.dirname || process.cwd());
const configPath = path.resolve(appRootDir, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;

if (!firebaseConfig.projectId || firebaseConfig.projectId === 'remixed-project-id') {
  throw new Error('Firebase projectId is missing in firebase-applet-config.json.');
}

function resolveServiceAccountCredential() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return undefined;
  try {
    return cert(JSON.parse(raw));
  } catch {
    return undefined;
  }
}

const adminApp =
  getApps().length > 0
    ? getApp()
    : initializeApp(
        resolveServiceAccountCredential()
          ? {
              projectId: firebaseConfig.projectId,
              credential: resolveServiceAccountCredential(),
            }
          : {
              projectId: firebaseConfig.projectId,
            }
      );

const adminAuth = getAuth(adminApp);
const FIRESTORE_DB_ID = firebaseConfig.firestoreDatabaseId || '(default)';
const BOOTSTRAP_ADMIN_EMAIL = 'chaudharyofficial059@gmail.com';
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

let cachedAdminDb: Firestore | null = null;
function getAdminDb(): Firestore {
  if (!cachedAdminDb) {
    cachedAdminDb =
      FIRESTORE_DB_ID && FIRESTORE_DB_ID !== '(default)'
        ? getFirestore(adminApp, FIRESTORE_DB_ID)
        : getFirestore(adminApp);
  }
  return cachedAdminDb;
}

function getRazorpayConfig(): {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  configured: boolean;
  mode: 'live' | 'test' | 'none';
} {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '';
  const mode: 'live' | 'test' | 'none' = keyId.startsWith('rzp_live_')
    ? 'live'
    : keyId.startsWith('rzp_test_')
      ? 'test'
      : 'none';
  return {
    keyId,
    keySecret,
    webhookSecret,
    configured: Boolean(keyId && keySecret),
    mode,
  };
}

interface AuthenticatedRequest extends Request {
  authUser?: DecodedIdToken;
  idToken?: string;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function parseFirestoreValue(val: Record<string, unknown> | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = val.arrayValue as { values?: Record<string, unknown>[] };
    return Array.isArray(arr?.values) ? arr.values.map(parseFirestoreValue) : [];
  }
  if ('mapValue' in val) {
    const map = val.mapValue as { fields?: Record<string, Record<string, unknown>> };
    const out: Record<string, unknown> = {};
    if (map?.fields) {
      for (const [k, v] of Object.entries(map.fields)) {
        out[k] = parseFirestoreValue(v);
      }
    }
    return out;
  }
  return undefined;
}

async function firestoreGetDoc(
  docPath: string,
  idToken: string
): Promise<{ exists: boolean; data: Record<string, unknown> | null; status: number }> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(FIRESTORE_DB_ID)}/documents/${docPath}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
    signal: AbortSignal.timeout(10000),
  });

  if (res.status === 404) {
    return { exists: false, data: null, status: 404 };
  }
  if (!res.ok) {
    return { exists: false, data: null, status: res.status };
  }
  const raw = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
  const parsed: Record<string, unknown> = {};
  if (raw.fields) {
    for (const [k, v] of Object.entries(raw.fields)) {
      parsed[k] = parseFirestoreValue(v);
    }
  }
  return { exists: true, data: parsed, status: 200 };
}

async function firestorePatchDoc(
  docPath: string,
  idToken: string,
  fields: Record<string, unknown>,
  fieldPaths: string[]
): Promise<{ ok: boolean; status: number }> {
  const maskParams = fieldPaths.map((fp) => `updateMask.fieldPaths=${encodeURIComponent(fp)}`).join('&');
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(FIRESTORE_DB_ID)}/documents/${docPath}?${maskParams}`;

  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields }),
    signal: AbortSignal.timeout(10000),
  });
  return { ok: res.ok, status: res.status };
}

async function firestoreCommitUpdateWithServerTime(
  docPath: string,
  idToken: string,
  fields: Record<string, unknown>,
  fieldPaths: string[],
  serverTimeFields: string[]
): Promise<{ ok: boolean; status: number }> {
  const fullDocName = `projects/${firebaseConfig.projectId}/databases/${FIRESTORE_DB_ID}/documents/${docPath}`;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(FIRESTORE_DB_ID)}/documents:commit`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: fullDocName,
            fields,
          },
          updateMask: {
            fieldPaths,
          },
          updateTransforms: serverTimeFields.map((fp) => ({
            fieldPath: fp,
            setToServerValue: 'REQUEST_TIME',
          })),
        },
      ],
    }),
    signal: AbortSignal.timeout(10000),
  });
  return { ok: res.ok, status: res.status };
}

interface RazorpayWebhookCaptureEntry {
  feeId: string;
  paymentId: string;
  orderId?: string;
  qrId?: string;
  amountPaise: number;
  status: string;
  capturedAtIso: string;
}

const razorpayWebhookCache = new Map<string, RazorpayWebhookCaptureEntry>();

async function settleVerifiedFeeInFirestore(params: {
  feeId: string;
  razorpayPaymentId: string;
  razorpayOrderId?: string;
  paymentMethod: 'razorpay' | 'razorpay_qr' | 'upi_qr';
  receiptNumberHint?: string;
  paidAmountInrOverride?: number;
  callerUser?: DecodedIdToken;
  idToken?: string;
  feeHint?: Record<string, unknown>;
}): Promise<{
  serverSettled: boolean;
  alreadySettled: boolean;
  receiptNumber: string;
  errorDetail?: string;
}> {
  const {
    feeId,
    razorpayPaymentId,
    razorpayOrderId,
    paymentMethod,
    receiptNumberHint,
    paidAmountInrOverride,
    callerUser,
    idToken,
    feeHint,
  } = params;

  const fallbackReceipt =
    (typeof feeHint?.receiptNumber === 'string' && feeHint.receiptNumber) ||
    receiptNumberHint ||
    `DQA-RCPT-${Date.now().toString().slice(-6)}`;

  try {
    const adminDb = getAdminDb();
    const result = await adminDb.runTransaction(async (tx) => {
      const feeRef = adminDb.doc(`fee_records/${feeId}`);
      const feeSnap = await tx.get(feeRef);
      if (!feeSnap.exists) {
        throw new Error('FEE_NOT_FOUND');
      }
      const fee = (feeSnap.data() || {}) as Record<string, unknown>;
      const status = String(fee.status || '');
      if (status === 'refunded') {
        throw new Error('FEE_REFUNDED');
      }
      if (status === 'paid' || status === 'verified') {
        return {
          serverSettled: true,
          alreadySettled: true,
          receiptNumber: String(fee.receiptNumber || fallbackReceipt),
        };
      }
      if (
        typeof fee.razorpayPaymentId === 'string' &&
        fee.razorpayPaymentId &&
        fee.razorpayPaymentId === razorpayPaymentId
      ) {
        return {
          serverSettled: true,
          alreadySettled: true,
          receiptNumber: String(fee.receiptNumber || fallbackReceipt),
        };
      }

      const admissionId =
        fee.feeType === 'admission' && typeof fee.admissionId === 'string' && SAFE_ID_REGEX.test(fee.admissionId)
          ? fee.admissionId
          : '';
      const admRef = admissionId ? adminDb.doc(`admissions/${admissionId}`) : null;
      const admSnap = admRef ? await tx.get(admRef) : null;

      const receiptNumber = String(fee.receiptNumber || fallbackReceipt);
      const totalAmountInr = Number(fee.totalAmountInr || 0);
      const finalPaidInr =
        typeof paidAmountInrOverride === 'number' && paidAmountInrOverride > 0
          ? Math.max(totalAmountInr, paidAmountInrOverride)
          : totalAmountInr;

      const feePatch: Record<string, unknown> = {
        paidAmountInr: finalPaidInr,
        status: 'paid',
        paymentMethod,
        razorpayPaymentId,
        transactionId: razorpayPaymentId,
        receiptNumber,
        rejectionReason: '',
        notes: `Verified one-time Razorpay payment (${razorpayPaymentId})`,
        paidAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (razorpayOrderId) {
        feePatch.razorpayOrderId = razorpayOrderId;
      }
      tx.update(feeRef, feePatch);

      if (admRef && admSnap?.exists) {
        tx.update(admRef, {
          admissionFeeStatus: 'paid',
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      const auditId = `audit_rzp_${Date.now()}_${feeId.slice(0, 16)}`.replace(/[^a-zA-Z0-9_-]/g, '_');
      tx.set(adminDb.doc(`audit_logs/${auditId}`), {
        id: auditId,
        actorUid: callerUser?.uid || 'razorpay_server',
        actorEmail: callerUser?.email || 'razorpay-webhook@darulquran.local',
        actorRole: callerUser ? 'payer' : 'system',
        action: 'RAZORPAY_PAYMENT_VERIFIED',
        targetType: 'fee_records',
        targetId: feeId,
        summary: `Verified Razorpay payment ${razorpayPaymentId} -> Receipt #${receiptNumber} (₹${finalPaidInr})`,
        createdAt: FieldValue.serverTimestamp(),
      });

      const recipientUids = Array.from(
        new Set(
          [
            typeof fee.studentUid === 'string' ? fee.studentUid : '',
            typeof fee.parentUid === 'string' ? fee.parentUid : '',
            ...(Array.isArray(fee.linkedParentUids) ? fee.linkedParentUids.map(String) : []),
            'admin-fees',
          ].filter((uid) => Boolean(uid) && SAFE_ID_REGEX.test(uid))
        )
      );
      for (const uid of recipientUids) {
        const notifId = `notif_pay_${Date.now()}_${uid.slice(0, 12)}`.replace(/[^a-zA-Z0-9_-]/g, '_');
        tx.set(adminDb.doc(`notifications/${notifId}`), {
          id: notifId,
          targetUid: uid,
          title: `Fee Payment Confirmed: ${String(fee.studentName || 'Student')}`,
          message: `Receipt #${receiptNumber} · ₹${finalPaidInr.toLocaleString('en-IN')} (${String(fee.billingMonth || fee.feeType || 'Fee')}) verified via Razorpay (${razorpayPaymentId}).`,
          category: 'fee',
          isRead: false,
          linkTab: uid === 'admin-fees' ? 'fee-management' : 'fees',
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      return {
        serverSettled: true,
        alreadySettled: false,
        receiptNumber,
      };
    });

    return result;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    if (errMsg === 'FEE_NOT_FOUND' || errMsg === 'FEE_REFUNDED') {
      throw err;
    }

    // Fallback when caller is an Admin (allowed by Firestore rules REST :commit)
    if (callerUser && idToken && (await isCallerAdmin(callerUser, idToken))) {
      const feeFields: Record<string, unknown> = {
        paidAmountInr: { doubleValue: Number(feeHint?.totalAmountInr || 0) },
        status: { stringValue: 'paid' },
        paymentMethod: { stringValue: paymentMethod },
        razorpayPaymentId: { stringValue: razorpayPaymentId },
        transactionId: { stringValue: razorpayPaymentId },
        receiptNumber: { stringValue: fallbackReceipt },
        rejectionReason: { stringValue: '' },
        notes: { stringValue: `Verified one-time Razorpay payment (${razorpayPaymentId})` },
      };
      const maskPaths = [
        'paidAmountInr',
        'status',
        'paymentMethod',
        'razorpayPaymentId',
        'transactionId',
        'receiptNumber',
        'rejectionReason',
        'notes',
        'paidAt',
        'updatedAt',
      ];
      if (razorpayOrderId) {
        feeFields.razorpayOrderId = { stringValue: razorpayOrderId };
        maskPaths.push('razorpayOrderId');
      }
      const commitRes = await firestoreCommitUpdateWithServerTime(
        `fee_records/${encodeURIComponent(feeId)}`,
        idToken,
        feeFields,
        maskPaths,
        ['paidAt', 'updatedAt']
      );
      if (
        commitRes.ok &&
        feeHint?.feeType === 'admission' &&
        typeof feeHint?.admissionId === 'string' &&
        SAFE_ID_REGEX.test(feeHint.admissionId)
      ) {
        await firestoreCommitUpdateWithServerTime(
          `admissions/${encodeURIComponent(feeHint.admissionId)}`,
          idToken,
          { admissionFeeStatus: { stringValue: 'paid' } },
          ['admissionFeeStatus', 'updatedAt'],
          ['updatedAt']
        ).catch(() => {});
      }
      return {
        serverSettled: commitRes.ok,
        alreadySettled: false,
        receiptNumber: fallbackReceipt,
        errorDetail: commitRes.ok ? undefined : `REST commit status ${commitRes.status}`,
      };
    }

    return {
      serverSettled: false,
      alreadySettled: false,
      receiptNumber: fallbackReceipt,
      errorDetail: errMsg,
    };
  }
}

async function recordRazorpayFailureInFirestore(params: {
  feeId?: string;
  orderId?: string;
  paymentId?: string;
  reason: string;
  code?: string;
  callerUser?: DecodedIdToken;
  idToken?: string;
}): Promise<void> {
  const { feeId, orderId, paymentId, reason, code, callerUser, idToken } = params;
  const cleanSummary = `Razorpay payment failed${feeId ? ` (fee: ${feeId})` : ''}${orderId ? ` order=${orderId}` : ''}${paymentId ? ` payment=${paymentId}` : ''}${code ? ` [${code}]` : ''}: ${reason}`.slice(
    0,
    450
  );
  console.error('[Razorpay Failure]', cleanSummary);

  try {
    const adminDb = getAdminDb();
    const auditId = `audit_rzp_fail_${Date.now()}`.replace(/[^a-zA-Z0-9_-]/g, '_');
    await adminDb.doc(`audit_logs/${auditId}`).set({
      id: auditId,
      actorUid: callerUser?.uid || 'razorpay_server',
      actorEmail: callerUser?.email || 'razorpay-webhook@darulquran.local',
      actorRole: callerUser ? 'payer' : 'system',
      action: 'RAZORPAY_PAYMENT_FAILED',
      targetType: 'fee_records',
      targetId: feeId || orderId || 'unknown',
      summary: cleanSummary,
      createdAt: FieldValue.serverTimestamp(),
    });

    if (feeId && SAFE_ID_REGEX.test(feeId)) {
      const feeSnap = await adminDb.doc(`fee_records/${feeId}`).get();
      if (feeSnap.exists) {
        const feeData = feeSnap.data() || {};
        if (!['paid', 'verified', 'refunded'].includes(String(feeData.status || ''))) {
          await adminDb.doc(`fee_records/${feeId}`).update({
            notes: `Last payment attempt failed: ${reason}`.slice(0, 300),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }
    }
    return;
  } catch {
    // Fallback to REST update if caller has idToken and valid unpaid invoice
    if (feeId && SAFE_ID_REGEX.test(feeId) && idToken) {
      await firestoreCommitUpdateWithServerTime(
        `fee_records/${encodeURIComponent(feeId)}`,
        idToken,
        {
          status: { stringValue: 'payment_initiated' },
          notes: { stringValue: `Last payment attempt failed: ${reason}`.slice(0, 300) },
        },
        ['status', 'notes', 'updatedAt'],
        ['updatedAt']
      ).catch(() => {});
    }
  }
}

async function isCallerAdmin(user: DecodedIdToken, idToken: string): Promise<boolean> {
  if (user.email_verified && user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) {
    return true;
  }
  const adminSnap = await firestoreGetDoc(`admins/${encodeURIComponent(user.uid)}`, idToken);
  if (adminSnap.exists) return true;
  const userSnap = await firestoreGetDoc(`users/${encodeURIComponent(user.uid)}`, idToken);
  const role = String(userSnap.data?.role || '');
  return Boolean(
    userSnap.exists &&
      userSnap.data?.isActive === true &&
      (role === 'admin' || role === 'super_admin')
  );
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    return;
  }
  const token = header.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Empty authentication token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.authUser = decoded;
    req.idToken = token;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase authentication token.' });
  }
}

interface RawBodyRequest extends AuthenticatedRequest {
  rawBody?: string;
}

interface CachedRecordingFile {
  id: string;
  fileType: string;
  playUrl?: string;
  downloadUrl?: string;
  recordingStart?: string;
  recordingEnd?: string;
}

interface ZoomWebhookState {
  meetingId: string;
  uuid?: string;
  ended?: boolean;
  participants: string[];
  recordingStatus?: 'none' | 'processing' | 'completed' | 'no_cloud_recording';
  recordingUrl?: string;
  recordingAudioUrl?: string;
  recordingFiles?: CachedRecordingFile[];
  statusNote?: string;
  updatedAtIso: string;
}

const zoomWebhookCache = new Map<string, ZoomWebhookState>();
let cachedZoomS2SToken: { token: string; expiresAt: number } | null = null;

function getZoomSdkCredentials(): { key: string; secret: string } {
  const key =
    process.env.ZOOM_SDK_KEY?.trim() ||
    process.env.ZOOM_SDK_CLIENT_ID?.trim() ||
    process.env.ZOOM_CLIENT_ID?.trim() ||
    process.env.ZOOM_CLIENT_KEY?.trim() ||
    '';
  const secret =
    process.env.ZOOM_SDK_SECRET?.trim() ||
    process.env.ZOOM_SDK_CLIENT_SECRET?.trim() ||
    process.env.ZOOM_CLIENT_SECRET?.trim() ||
    '';
  return { key, secret };
}

function getZoomS2SCredentials(): { accountId: string; clientId: string; clientSecret: string } {
  const accountId = process.env.ZOOM_ACCOUNT_ID?.trim() || '';
  const clientId = process.env.ZOOM_S2S_CLIENT_ID?.trim() || process.env.ZOOM_CLIENT_ID?.trim() || '';
  const clientSecret =
    process.env.ZOOM_S2S_CLIENT_SECRET?.trim() || process.env.ZOOM_CLIENT_SECRET?.trim() || '';
  return { accountId, clientId, clientSecret };
}

function isZoomS2SConfigured(): boolean {
  const { accountId, clientId, clientSecret } = getZoomS2SCredentials();
  return Boolean(accountId && clientId && clientSecret);
}

async function getZoomS2SAccessToken(): Promise<string> {
  const { accountId, clientId, clientSecret } = getZoomS2SCredentials();
  if (!accountId || !clientId || !clientSecret) {
    throw new Error(
      'INTEGRATION_NOT_CONFIGURED: ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID (or ZOOM_S2S_CLIENT_ID), and ZOOM_CLIENT_SECRET (or ZOOM_S2S_CLIENT_SECRET) must be configured in server Secrets to create and manage Zoom meetings.'
    );
  }
  if (cachedZoomS2SToken && Date.now() < cachedZoomS2SToken.expiresAt - 60_000) {
    return cachedZoomS2SToken.token;
  }

  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const tokenRes = await fetch(
    `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(accountId)}`,
    {
      method: 'POST',
      headers: { Authorization: `Basic ${basicAuth}` },
      signal: AbortSignal.timeout(12000),
    }
  );
  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Zoom S2S OAuth token failed (${tokenRes.status}): ${errText}`);
  }
  const tokenJson = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
  if (!tokenJson.access_token) {
    throw new Error('Zoom S2S OAuth response did not include access_token.');
  }
  cachedZoomS2SToken = {
    token: tokenJson.access_token,
    expiresAt: Date.now() + Math.max(300, Number(tokenJson.expires_in || 3600)) * 1000,
  };
  return cachedZoomS2SToken.token;
}

// --- SMS Gateway & Automated 30-Minute Class Reminder Scheduler ---
interface SmsRecipient {
  uid: string;
  name: string;
  role: 'student' | 'parent';
  phone: string;
}

interface ScheduledSmsSessionRecord {
  sessionId: string;
  batchId: string;
  batchName: string;
  title: string;
  teacherUid: string;
  teacherName: string;
  scheduledDate: string;
  scheduledTime: string;
  zoomMeetingNumber: string;
  zoomPasscode?: string;
  joinUrl?: string;
  status: string;
  recipients: SmsRecipient[];
  reminderSent30Min: boolean;
  reminderSentAt?: string;
  reminderSentUids: string[];
  reminderRecipientsCount?: number;
  reminderLastError?: string;
  updatedAtIso: string;
}

type SmsProviderName = 'twilio' | 'fast2sms' | 'msg91' | 'none';

function getSmsGatewayStatus(): { configured: boolean; provider: SmsProviderName } {
  if (
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
    process.env.TWILIO_AUTH_TOKEN?.trim() &&
    process.env.TWILIO_PHONE_NUMBER?.trim()
  ) {
    return { configured: true, provider: 'twilio' };
  }
  if (process.env.FAST2SMS_API_KEY?.trim()) {
    return { configured: true, provider: 'fast2sms' };
  }
  if (process.env.MSG91_AUTH_KEY?.trim() && process.env.MSG91_SENDER_ID?.trim()) {
    return { configured: true, provider: 'msg91' };
  }
  return { configured: false, provider: 'none' };
}

function normalizeSmsPhone(raw?: string): string {
  const input = String(raw || '').trim();
  if (!input) return '';
  const cleaned = input.replace(/[^\d+]/g, '');
  const digitsOnly = cleaned.replace(/\D/g, '');
  if (digitsOnly.length < 10 || digitsOnly.length > 15) return '';
  if (cleaned.startsWith('+')) {
    return `+${digitsOnly}`;
  }
  if (digitsOnly.length === 10) {
    return `+91${digitsOnly}`;
  }
  return `+${digitsOnly}`;
}

function formatScheduledTime12h(time24: string): string {
  const [hStr = '0', mStr = '0'] = String(time24 || '').split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return time24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function buildClassReminderSmsText(sess: {
  batchName: string;
  title: string;
  teacherName: string;
  scheduledDate: string;
  scheduledTime: string;
  joinUrl?: string;
  zoomMeetingNumber: string;
  zoomPasscode?: string;
}): string {
  const link =
    sess.joinUrl && /^https:\/\//i.test(sess.joinUrl)
      ? sess.joinUrl
      : `https://zoom.us/j/${sess.zoomMeetingNumber}`;
  const timeLabel = formatScheduledTime12h(sess.scheduledTime);
  const lines = [
    `Assalamu Alaikum - DARUL QURAN ACADEMY`,
    `Class Reminder: ${sess.batchName} (${sess.title})`,
    `Teacher: ${sess.teacherName}`,
    `Starts at: ${sess.scheduledDate} ${timeLabel} IST`,
    `Zoom Join Link: ${link}`,
    `Meeting ID: ${sess.zoomMeetingNumber}${sess.zoomPasscode ? ` | Passcode: ${sess.zoomPasscode}` : ''}`,
  ];
  return lines.join('\n');
}

async function sendRealSmsMessage(
  toPhoneE164: string,
  messageBody: string
): Promise<{ ok: boolean; provider: SmsProviderName; sid?: string; error?: string }> {
  const gw = getSmsGatewayStatus();
  if (!gw.configured) {
    return {
      ok: false,
      provider: 'none',
      error:
        'SMS_NOT_CONFIGURED: Configure TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_PHONE_NUMBER, FAST2SMS_API_KEY, or MSG91_AUTH_KEY/MSG91_SENDER_ID in Secrets.',
    };
  }

  try {
    if (gw.provider === 'twilio') {
      const sid = process.env.TWILIO_ACCOUNT_SID!.trim();
      const token = process.env.TWILIO_AUTH_TOKEN!.trim();
      const from = process.env.TWILIO_PHONE_NUMBER!.trim();
      const auth = Buffer.from(`${sid}:${token}`).toString('base64');
      const form = new URLSearchParams({
        To: toPhoneE164,
        From: from,
        Body: messageBody,
      });
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
        signal: AbortSignal.timeout(12000),
      });
      const json = (await res.json().catch(() => ({}))) as { sid?: string; message?: string };
      if (!res.ok) {
        return { ok: false, provider: 'twilio', error: json.message || `Twilio error (${res.status})` };
      }
      return { ok: true, provider: 'twilio', sid: json.sid };
    }

    if (gw.provider === 'fast2sms') {
      const apiKey = process.env.FAST2SMS_API_KEY!.trim();
      const local10 = toPhoneE164.replace(/^\+91/, '').replace(/\D/g, '').slice(-10);
      const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          route: 'q',
          message: messageBody,
          language: 'english',
          flash: 0,
          numbers: local10,
        }),
        signal: AbortSignal.timeout(12000),
      });
      const json = (await res.json().catch(() => ({}))) as { return?: boolean; message?: string | string[] };
      if (!res.ok || json.return === false) {
        const errMsg = Array.isArray(json.message) ? json.message.join(', ') : json.message;
        return { ok: false, provider: 'fast2sms', error: errMsg || `Fast2SMS error (${res.status})` };
      }
      return { ok: true, provider: 'fast2sms' };
    }

    // MSG91
    const authKey = process.env.MSG91_AUTH_KEY!.trim();
    const sender = process.env.MSG91_SENDER_ID!.trim();
    const templateId = process.env.MSG91_TEMPLATE_ID?.trim();
    const mobileNo = toPhoneE164.replace(/^\+/, '');
    if (templateId) {
      const res = await fetch('https://control.msg91.com/api/v5/flow/', {
        method: 'POST',
        headers: {
          authkey: authKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          template_id: templateId,
          sender,
          short_url: '0',
          mobiles: mobileNo,
          message: messageBody,
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        const txt = await res.text();
        return { ok: false, provider: 'msg91', error: `MSG91 flow failed (${res.status}): ${txt}` };
      }
      return { ok: true, provider: 'msg91' };
    }

    const params = new URLSearchParams({
      authkey: authKey,
      mobiles: mobileNo,
      message: messageBody,
      sender,
      route: '4',
      country: '91',
    });
    const res = await fetch(`https://api.msg91.com/api/sendhttp.php?${params.toString()}`, {
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      const txt = await res.text();
      return { ok: false, provider: 'msg91', error: `MSG91 error (${res.status}): ${txt}` };
    }
    return { ok: true, provider: 'msg91' };
  } catch (err) {
    return {
      ok: false,
      provider: gw.provider,
      error: err instanceof Error ? err.message : 'SMS API request failed.',
    };
  }
}

const smsScheduleStorePath = path.resolve(process.cwd(), '.academy-sms-schedule.json');
const scheduledSmsSessions = new Map<string, ScheduledSmsSessionRecord>();

function loadSmsScheduleStore(): void {
  try {
    if (!fs.existsSync(smsScheduleStorePath)) return;
    const raw = JSON.parse(fs.readFileSync(smsScheduleStorePath, 'utf8')) as ScheduledSmsSessionRecord[];
    if (Array.isArray(raw)) {
      for (const rec of raw) {
        if (rec && rec.sessionId) {
          scheduledSmsSessions.set(rec.sessionId, rec);
        }
      }
    }
  } catch {
    // Ignore corrupt store file
  }
}

function saveSmsScheduleStore(): void {
  try {
    const arr = Array.from(scheduledSmsSessions.values()).slice(-500);
    fs.writeFileSync(smsScheduleStorePath, JSON.stringify(arr, null, 2), 'utf8');
  } catch {
    // Ignore write failure in read-only env
  }
}

loadSmsScheduleStore();

async function dispatchSmsForSessionRecord(
  record: ScheduledSmsSessionRecord,
  forceResend = false
): Promise<{
  sentCount: number;
  failedCount: number;
  skippedNoPhoneCount: number;
  provider: SmsProviderName;
  configured: boolean;
  error?: string;
}> {
  const gw = getSmsGatewayStatus();
  if (!gw.configured) {
    const msg =
      'SMS Gateway not configured. Set TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_PHONE_NUMBER, FAST2SMS_API_KEY, or MSG91_AUTH_KEY/MSG91_SENDER_ID in Secrets.';
    record.reminderLastError = msg.slice(0, 290);
    record.updatedAtIso = new Date().toISOString();
    saveSmsScheduleStore();
    return {
      sentCount: 0,
      failedCount: 0,
      skippedNoPhoneCount: record.recipients.length,
      provider: 'none',
      configured: false,
      error: msg,
    };
  }

  const smsText = buildClassReminderSmsText(record);
  const alreadySentSet = new Set(forceResend ? [] : record.reminderSentUids || []);
  const seenPhones = new Set<string>();
  let sentCount = 0;
  let failedCount = 0;
  let skippedNoPhoneCount = 0;
  let lastErr = '';

  for (const r of record.recipients) {
    if (!forceResend && alreadySentSet.has(r.uid)) continue;
    const phone = normalizeSmsPhone(r.phone);
    if (!phone) {
      skippedNoPhoneCount++;
      continue;
    }
    if (seenPhones.has(phone)) {
      alreadySentSet.add(r.uid);
      continue;
    }
    seenPhones.add(phone);
    const result = await sendRealSmsMessage(phone, smsText);
    if (result.ok) {
      sentCount++;
      alreadySentSet.add(r.uid);
    } else {
      failedCount++;
      if (result.error) lastErr = result.error;
    }
  }

  record.reminderSentUids = Array.from(alreadySentSet);
  if (sentCount > 0 || (record.recipients.length > 0 && failedCount === 0)) {
    record.reminderSent30Min = true;
    record.reminderSentAt = new Date().toISOString();
    record.reminderRecipientsCount = (record.reminderRecipientsCount || 0) + sentCount;
    record.reminderLastError = lastErr ? lastErr.slice(0, 290) : undefined;
  } else if (lastErr) {
    record.reminderLastError = lastErr.slice(0, 290);
  }
  record.updatedAtIso = new Date().toISOString();
  saveSmsScheduleStore();

  return {
    sentCount,
    failedCount,
    skippedNoPhoneCount,
    provider: gw.provider,
    configured: true,
    ...(lastErr ? { error: lastErr } : {}),
  };
}

function parseSessionStartMs(scheduledDate: string, scheduledTime: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate) || !/^\d{2}:\d{2}/.test(scheduledTime)) {
    return null;
  }
  const iso = `${scheduledDate}T${scheduledTime.slice(0, 5)}:00+05:30`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

async function runScheduledSmsReminderSweep(): Promise<void> {
  const gw = getSmsGatewayStatus();
  const nowMs = Date.now();
  for (const rec of scheduledSmsSessions.values()) {
    if (rec.status !== 'scheduled' || rec.reminderSent30Min) continue;
    const startMs = parseSessionStartMs(rec.scheduledDate, rec.scheduledTime);
    if (!startMs) continue;
    const minsUntilStart = (startMs - nowMs) / 60_000;
    if (minsUntilStart <= 31 && minsUntilStart >= -2) {
      if (!gw.configured) {
        rec.reminderLastError =
          '30-min auto SMS skipped: SMS Gateway credentials not set in server Secrets.';
        rec.reminderSent30Min = false;
        rec.updatedAtIso = new Date().toISOString();
        saveSmsScheduleStore();
        continue;
      }
      await dispatchSmsForSessionRecord(rec, false);
    }
  }
}

async function authorizeBatchHost(
  user: DecodedIdToken,
  idToken: string,
  batchId: string
): Promise<{ ok: boolean; batchData: Record<string, unknown> | null; callerIsAdmin: boolean }> {
  const callerIsAdmin = await isCallerAdmin(user, idToken);
  const batchSnap = await firestoreGetDoc(`batches/${encodeURIComponent(batchId)}`, idToken);
  if (!batchSnap.exists || !batchSnap.data) {
    return { ok: callerIsAdmin, batchData: null, callerIsAdmin };
  }
  const isBatchTeacher = String(batchSnap.data.teacherUid || '') === user.uid;
  return {
    ok: callerIsAdmin || isBatchTeacher,
    batchData: batchSnap.data,
    callerIsAdmin,
  };
}

async function startServer() {
  const app = express();
  let uploadsRootDir = path.resolve(appRootDir, '.academy-uploads');
  try {
    fs.mkdirSync(uploadsRootDir, { recursive: true });
    fs.accessSync(uploadsRootDir, fs.constants.W_OK);
  } catch {
    uploadsRootDir = path.join(os.tmpdir(), 'academy-uploads');
    fs.mkdirSync(uploadsRootDir, { recursive: true });
  }

  const ALLOWED_UPLOAD_EXT_MIME: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.pdf': 'application/pdf',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.txt': 'text/plain; charset=utf-8',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.ogg': 'audio/ogg',
    '.webm': 'audio/webm',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
  };

  const MIME_TO_EXT: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'application/pdf': '.pdf',
    'application/msword': '.doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
    'text/plain': '.txt',
    'audio/mpeg': '.mp3',
    'audio/mp3': '.mp3',
    'audio/wav': '.wav',
    'audio/x-wav': '.wav',
    'audio/mp4': '.m4a',
    'audio/x-m4a': '.m4a',
    'audio/aac': '.aac',
    'audio/ogg': '.ogg',
    'audio/webm': '.webm',
    'video/webm': '.webm',
    'video/mp4': '.mp4',
    'video/quicktime': '.mov',
  };

  // Serve & receive secure academy media/admission uploads when Firebase Storage bucket is not yet provisioned
  app.get('/api/uploads/:fileId', (req: Request, res: Response) => {
    const fileId = String(req.params.fileId || '');
    if (!/^[a-zA-Z0-9_-]{8,96}\.[a-z0-9]{2,5}$/.test(fileId)) {
      res.status(400).json({ error: 'Invalid upload file identifier.' });
      return;
    }
    const ext = path.extname(fileId).toLowerCase();
    const mime = ALLOWED_UPLOAD_EXT_MIME[ext];
    if (!mime) {
      res.status(400).json({ error: 'Unsupported file extension.' });
      return;
    }
    const targetPath = path.resolve(uploadsRootDir, fileId);
    if (!targetPath.startsWith(uploadsRootDir + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Uploaded file not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(targetPath);
  });

  app.post(
    '/api/uploads/academy',
    express.raw({ type: '*/*', limit: '105mb' }),
    async (req: Request, res: Response) => {
      try {
        const folder = String(req.query.folder || '').replace(/^\/+|\/+$/g, '');
        const rawFilename = String(req.query.filename || 'file').slice(0, 160);
        if (!folder || folder.includes('..') || !/^[a-zA-Z0-9/_-]{2,140}$/.test(folder)) {
          res.status(400).json({ error: 'Invalid upload folder parameter.' });
          return;
        }

        const topScope = folder.split('/')[0];
        if (!['admissions', 'academy', 'submissions', 'avatars'].includes(topScope)) {
          res.status(400).json({ error: 'Unsupported upload scope.' });
          return;
        }

        const authHeader = req.headers.authorization || '';
        let decodedUser: DecodedIdToken | null = null;
        let idToken = '';
        if (authHeader.startsWith('Bearer ')) {
          idToken = authHeader.slice(7).trim();
          if (idToken) {
            try {
              decodedUser = await adminAuth.verifyIdToken(idToken);
            } catch {
              decodedUser = null;
            }
          }
        }

        if (topScope !== 'admissions' && !decodedUser) {
          res.status(401).json({ error: 'Authentication is required to upload academy files.' });
          return;
        }

        if ((topScope === 'submissions' || topScope === 'avatars') && decodedUser) {
          const scopeUid = folder.split('/')[1] || '';
          if (scopeUid && scopeUid !== decodedUser.uid && !(await isCallerAdmin(decodedUser, idToken))) {
            res.status(403).json({ error: 'Not authorized to upload files into another user folder.' });
            return;
          }
        }

        const bodyBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const maxBytes =
          topScope === 'admissions'
            ? 10 * 1024 * 1024
            : topScope === 'avatars'
              ? 5 * 1024 * 1024
              : topScope === 'academy'
                ? 100 * 1024 * 1024
                : 25 * 1024 * 1024;
        if (bodyBuf.length <= 0 || bodyBuf.length > maxBytes) {
          res.status(400).json({
            error: `File must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB.`,
          });
          return;
        }

        const contentTypeHeader = String(req.headers['content-type'] || '')
          .split(';')[0]
          .trim()
          .toLowerCase();
        const rawExt = path.extname(rawFilename).toLowerCase();
        const resolvedExt =
          (rawExt && ALLOWED_UPLOAD_EXT_MIME[rawExt] ? rawExt : '') ||
          MIME_TO_EXT[contentTypeHeader] ||
          '';

        if (!resolvedExt || !ALLOWED_UPLOAD_EXT_MIME[resolvedExt]) {
          res.status(400).json({
            error: 'Unsupported file type. Allowed formats: JPG, PNG, WEBP, PDF, DOC/DOCX, MP3, WAV, M4A, WEBM, OGG, MP4, MOV.',
          });
          return;
        }

        if (topScope === 'admissions' && !['.jpg', '.jpeg', '.png', '.webp', '.pdf', '.doc', '.docx'].includes(resolvedExt)) {
          res.status(400).json({ error: 'Admission uploads accept images (JPG/PNG/WEBP) or PDF/DOC documents only.' });
          return;
        }

        const storedFileId = `${topScope}_${Date.now()}_${crypto.randomUUID().slice(0, 12)}${resolvedExt}`;
        const diskPath = path.resolve(uploadsRootDir, storedFileId);
        fs.writeFileSync(diskPath, bodyBuf);

        const downloadUrl = `/api/uploads/${storedFileId}`;
        res.json({
          downloadUrl,
          storagePath: `${folder}/${storedFileId}`,
          fileName: rawFilename.replace(/[^a-zA-Z0-9._-]/g, '_'),
          sizeBytes: bodyBuf.length,
        });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Upload storage fallback failed.' });
      }
    }
  );

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = buf.toString('utf8');
      },
    })
  );

  // 1. Integration Configuration Status (returns booleans & missing env var names only, never secret values)
  app.get('/api/integrations/status', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const sdk = getZoomSdkCredentials();
    const s2s = getZoomS2SCredentials();
    const sms = getSmsGatewayStatus();
    const rzp = getRazorpayConfig();
    const zoomKey = Boolean(sdk.key);
    const zoomSecret = Boolean(sdk.secret);
    const zoomAccountId = Boolean(s2s.accountId);
    const zoomS2SId = Boolean(s2s.clientId);
    const zoomS2SSecret = Boolean(s2s.clientSecret);
    const zoomWebhook = Boolean(process.env.ZOOM_WEBHOOK_SECRET_TOKEN?.trim());
    const razorpayKey = Boolean(rzp.keyId);
    const razorpaySecret = Boolean(rzp.keySecret);
    const razorpayWebhook = Boolean(rzp.webhookSecret);

    let adminFirestoreConfigured = false;
    try {
      await getAdminDb().doc('system_settings/fee_settings').get();
      adminFirestoreConfigured = true;
    } catch {
      adminFirestoreConfigured = false;
    }

    const missingZoomSdkVars: string[] = [];
    if (!zoomKey) missingZoomSdkVars.push('ZOOM_SDK_KEY');
    if (!zoomSecret) missingZoomSdkVars.push('ZOOM_SDK_SECRET');

    const missingZoomApiVars: string[] = [];
    if (!zoomAccountId) missingZoomApiVars.push('ZOOM_ACCOUNT_ID');
    if (!zoomS2SId) missingZoomApiVars.push('ZOOM_CLIENT_ID');
    if (!zoomS2SSecret) missingZoomApiVars.push('ZOOM_CLIENT_SECRET');

    const missingRazorpayVars: string[] = [];
    if (!razorpayKey) missingRazorpayVars.push('RAZORPAY_KEY_ID');
    if (!razorpaySecret) missingRazorpayVars.push('RAZORPAY_KEY_SECRET');

    res.json({
      zoomConfigured: zoomKey && zoomSecret,
      zoomKeyPresent: zoomKey,
      zoomSecretPresent: zoomSecret,
      missingZoomSdkVars,
      zoomApiConfigured: zoomAccountId && zoomS2SId && zoomS2SSecret,
      zoomS2SAccountPresent: zoomAccountId,
      zoomS2SClientIdPresent: zoomS2SId,
      zoomS2SClientSecretPresent: zoomS2SSecret,
      missingZoomApiVars,
      zoomWebhookConfigured: zoomWebhook,
      smsConfigured: sms.configured,
      smsProvider: sms.provider,
      razorpayConfigured: rzp.configured,
      razorpayKeyPresent: razorpayKey,
      razorpaySecretPresent: razorpaySecret,
      razorpayMode: rzp.mode,
      missingRazorpayVars,
      razorpayWebhookConfigured: razorpayWebhook,
      adminFirestoreConfigured,
      runtimeMode: process.env.K_SERVICE ? 'cloud-run' : 'express',
      uid: req.authUser?.uid || null,
    });
  });

  // 2a. Zoom Server-to-Server OAuth Meeting Creation (Whiteboard, Screen Share, Chat & Cloud Recording enabled)
  app.post('/api/zoom/meetings', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (!isZoomS2SConfigured()) {
      res.status(412).json({
        code: 'failed-precondition',
        error:
          'INTEGRATION_NOT_CONFIGURED: ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID (or ZOOM_S2S_CLIENT_ID), and ZOOM_CLIENT_SECRET (or ZOOM_S2S_CLIENT_SECRET) must be configured in server Secrets to create Zoom meetings.',
      });
      return;
    }

    const { batchId, topic, startTimeIso, durationMinutes = 40, password } = (req.body || {}) as {
      batchId?: string;
      topic?: string;
      startTimeIso?: string;
      durationMinutes?: number;
      password?: string;
    };

    if (!batchId || !SAFE_ID_REGEX.test(String(batchId))) {
      res.status(400).json({ error: 'A valid batchId is required.' });
      return;
    }
    const cleanTopic = String(topic || '').trim().slice(0, 160);
    if (cleanTopic.length < 2) {
      res.status(400).json({ error: 'A session title/topic (min 2 chars) is required.' });
      return;
    }

    const user = req.authUser!;
    const idToken = req.idToken!;
    const authCheck = await authorizeBatchHost(user, idToken, batchId);
    if (!authCheck.ok) {
      res.status(403).json({ error: 'Only Admin or the assigned Batch Teacher can create Zoom meetings.' });
      return;
    }

    try {
      const accessToken = await getZoomS2SAccessToken();
      const safeDuration = Math.max(15, Math.min(240, Math.round(Number(durationMinutes) || 40)));
      const passcodeClean = password ? String(password).replace(/[^a-zA-Z0-9@_-]/g, '').slice(0, 10) : '';

      const coreSettings = {
        host_video: true,
        participant_video: true,
        join_before_host: true,
        mute_upon_entry: true,
        waiting_room: false,
        auto_recording: 'cloud',
        allow_multiple_devices: true,
      };

      const callZoomCreate = async (settingsObj: Record<string, unknown>) =>
        fetch('https://api.zoom.us/v2/users/me/meetings', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            topic: cleanTopic,
            type: startTimeIso ? 2 : 1,
            ...(startTimeIso ? { start_time: startTimeIso } : {}),
            duration: safeDuration,
            timezone: 'Asia/Kolkata',
            ...(passcodeClean ? { password: passcodeClean } : {}),
            settings: settingsObj,
          }),
          signal: AbortSignal.timeout(15000),
        });

      let zoomRes = await callZoomCreate({
        ...coreSettings,
        meeting_authentication: false,
        allow_participants_chat_with: 2,
      });

      if (zoomRes.status === 400) {
        zoomRes = await callZoomCreate(coreSettings);
      }

      if (!zoomRes.ok) {
        const errText = await zoomRes.text();
        res.status(502).json({ error: `Zoom meeting API failed (${zoomRes.status}): ${errText}` });
        return;
      }

      const meeting = (await zoomRes.json()) as {
        id: number | string;
        uuid?: string;
        password?: string;
        join_url?: string;
        start_url?: string;
      };

      res.json({
        meetingId: String(meeting.id),
        meetingNumber: String(meeting.id),
        zoomUuid: String(meeting.uuid || ''),
        password: String(meeting.password || passcodeClean || ''),
        passcode: String(meeting.password || passcodeClean || ''),
        joinUrl: String(meeting.join_url || ''),
        startUrl: String(meeting.start_url || ''),
        autoRecording: 'cloud',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to create Zoom meeting.';
      res.status(msg.includes('INTEGRATION_NOT_CONFIGURED') ? 412 : 502).json({ error: msg });
    }
  });

  // 2b. End Live Zoom Meeting via API
  app.post(
    '/api/zoom/meetings/:meetingId/end',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const meetingId = String(req.params.meetingId || '');
      if (!/^[0-9]{9,15}$/.test(meetingId)) {
        res.status(400).json({ error: 'Valid numeric Zoom meetingId is required.' });
        return;
      }
      const { batchId } = (req.body || {}) as { batchId?: string };
      if (!batchId || !SAFE_ID_REGEX.test(String(batchId))) {
        res.status(400).json({ error: 'Valid batchId is required.' });
        return;
      }
      const authCheck = await authorizeBatchHost(req.authUser!, req.idToken!, batchId);
      if (!authCheck.ok) {
        res.status(403).json({ error: 'Only Admin or the assigned Batch Teacher can end this Zoom meeting.' });
        return;
      }

      if (!isZoomS2SConfigured()) {
        res.json({ endedOnZoomApi: false, reason: 'Zoom S2S OAuth not configured; ended in Academy portal.' });
        return;
      }

      try {
        const accessToken = await getZoomS2SAccessToken();
        const zoomRes = await fetch(`https://api.zoom.us/v2/meetings/${encodeURIComponent(meetingId)}/status`, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ action: 'end' }),
          signal: AbortSignal.timeout(10000),
        });
        res.json({ endedOnZoomApi: zoomRes.ok, status: zoomRes.status });
      } catch {
        res.json({ endedOnZoomApi: false });
      }
    }
  );

  // 2c. Retrieve Real Zoom Cloud Recordings (checks webhook cache + Zoom Cloud Recording API)
  app.get(
    '/api/zoom/meetings/:meetingId/recordings',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const meetingId = String(req.params.meetingId || '');
      if (!/^[0-9]{9,15}$/.test(meetingId)) {
        res.status(400).json({ error: 'Valid numeric Zoom meetingId is required.' });
        return;
      }
      const batchId = typeof req.query.batchId === 'string' ? req.query.batchId : '';
      const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : '';
      if (!batchId || !SAFE_ID_REGEX.test(batchId)) {
        res.status(400).json({ error: 'Valid batchId query parameter is required.' });
        return;
      }

      const user = req.authUser!;
      const idToken = req.idToken!;
      const callerIsAdmin = await isCallerAdmin(user, idToken);
      const batchSnap = await firestoreGetDoc(`batches/${encodeURIComponent(batchId)}`, idToken);
      if (!batchSnap.exists && !callerIsAdmin) {
        res.status(403).json({ error: 'Not authorized to access recordings for this batch.' });
        return;
      }

      const batchTeacherUid = String(batchSnap.data?.teacherUid || '');
      const batchStudents = Array.isArray(batchSnap.data?.studentUids)
        ? (batchSnap.data?.studentUids as unknown[]).map(String)
        : [];
      const batchParents = Array.isArray(batchSnap.data?.linkedParentUids)
        ? (batchSnap.data?.linkedParentUids as unknown[]).map(String)
        : [];
      let allowed =
        callerIsAdmin ||
        batchTeacherUid === user.uid ||
        batchStudents.includes(user.uid) ||
        batchParents.includes(user.uid);

      if (!allowed && sessionId && SAFE_ID_REGEX.test(sessionId)) {
        const sessSnap = await firestoreGetDoc(`live_sessions/${encodeURIComponent(sessionId)}`, idToken);
        if (sessSnap.exists && sessSnap.data) {
          const targets = Array.isArray(sessSnap.data.targetStudentUids)
            ? (sessSnap.data.targetStudentUids as unknown[]).map(String)
            : [];
          const parents = Array.isArray(sessSnap.data.linkedParentUids)
            ? (sessSnap.data.linkedParentUids as unknown[]).map(String)
            : [];
          if (targets.includes(user.uid) || parents.includes(user.uid)) {
            allowed = true;
          }
        }
      }

      if (!allowed) {
        res.status(403).json({ error: 'You are not authorized to access recordings for this class.' });
        return;
      }

      const cached = zoomWebhookCache.get(meetingId);
      if (cached && cached.recordingStatus === 'completed' && (cached.recordingFiles?.length || cached.recordingUrl)) {
        res.json({
          meetingId,
          recordingStatus: 'completed',
          recordingUrl: cached.recordingUrl || cached.recordingFiles?.[0]?.playUrl || '',
          recordingAudioUrl: cached.recordingAudioUrl || '',
          recordingFiles: cached.recordingFiles || [],
          participants: cached.participants,
          statusNote: cached.statusNote || 'Synced from Zoom Cloud webhook.',
        });
        return;
      }

      if (!isZoomS2SConfigured()) {
        res.json({
          meetingId,
          recordingStatus: cached?.recordingStatus === 'processing' ? 'no_cloud_recording' : (cached?.recordingStatus || 'no_cloud_recording'),
          recordingUrl: cached?.recordingUrl || '',
          recordingAudioUrl: cached?.recordingAudioUrl || '',
          recordingFiles: cached?.recordingFiles || [],
          statusNote:
            'Zoom Server-to-Server API is not configured for cloud sync. Use In-App Recorder or Manual Recording Upload.',
          apiConfigured: false,
        });
        return;
      }

      try {
        const accessToken = await getZoomS2SAccessToken();
        const recRes = await fetch(
          `https://api.zoom.us/v2/meetings/${encodeURIComponent(meetingId)}/recordings`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            signal: AbortSignal.timeout(12000),
          }
        );

        if (recRes.status === 404) {
          res.json({
            meetingId,
            recordingStatus: 'no_cloud_recording',
            recordingUrl: '',
            recordingAudioUrl: '',
            recordingFiles: [],
            statusNote:
              'No Zoom cloud recording found. (Zoom Free plans do not support cloud recording, or the meeting had no recorded media.) Use In-App Recorder or Manual Upload.',
            apiConfigured: true,
          });
          return;
        }
        if (!recRes.ok) {
          const errBody = await recRes.text().catch(() => '');
          res.json({
            meetingId,
            recordingStatus: 'no_cloud_recording',
            recordingUrl: '',
            recordingAudioUrl: '',
            recordingFiles: [],
            statusNote:
              recRes.status === 400 || recRes.status === 403
                ? 'Zoom Cloud Recording unavailable on this Zoom account/plan. Use In-App Recorder or Manual Upload.'
                : `Zoom Cloud Recording check returned HTTP ${recRes.status}${errBody ? `: ${errBody.slice(0, 120)}` : ''}.`,
            apiConfigured: true,
          });
          return;
        }

        const recJson = (await recRes.json()) as {
          share_url?: string;
          recording_files?: Array<{
            id?: string;
            file_type?: string;
            status?: string;
            play_url?: string;
            download_url?: string;
            recording_start?: string;
            recording_end?: string;
          }>;
        };

        const completedFiles: CachedRecordingFile[] = (recJson.recording_files || [])
          .filter((f) => !f.status || f.status === 'completed')
          .map((f) => ({
            id: String(f.id || `rec-${Date.now()}`),
            fileType: String(f.file_type || 'MP4').toUpperCase(),
            playUrl: f.play_url ? String(f.play_url) : undefined,
            downloadUrl: f.download_url ? String(f.download_url) : undefined,
            recordingStart: f.recording_start ? String(f.recording_start) : undefined,
            recordingEnd: f.recording_end ? String(f.recording_end) : undefined,
          }))
          .filter((f) => Boolean(f.playUrl || f.downloadUrl));

        const videoFile = completedFiles.find((f) => f.fileType === 'MP4');
        const audioFile = completedFiles.find((f) => f.fileType === 'M4A');
        const primaryUrl = String(
          videoFile?.playUrl ||
            recJson.share_url ||
            completedFiles[0]?.playUrl ||
            completedFiles[0]?.downloadUrl ||
            ''
        );
        const primaryAudioUrl = String(audioFile?.playUrl || audioFile?.downloadUrl || '');

        if (!primaryUrl && !primaryAudioUrl && completedFiles.length === 0) {
          res.json({
            meetingId,
            recordingStatus: 'no_cloud_recording',
            recordingUrl: '',
            recordingAudioUrl: '',
            recordingFiles: [],
            statusNote: 'Zoom returned no completed video/audio files for this session.',
            apiConfigured: true,
          });
          return;
        }

        res.json({
          meetingId,
          recordingStatus: 'completed',
          recordingUrl: primaryUrl,
          recordingAudioUrl: primaryAudioUrl,
          recordingFiles: completedFiles,
          statusNote: 'Zoom Cloud MP4/M4A recording synced successfully.',
          apiConfigured: true,
        });
      } catch (err) {
        res.json({
          meetingId,
          recordingStatus: cached?.recordingStatus === 'completed' ? 'completed' : 'no_cloud_recording',
          recordingUrl: cached?.recordingUrl || '',
          recordingAudioUrl: cached?.recordingAudioUrl || '',
          recordingFiles: cached?.recordingFiles || [],
          statusNote:
            err instanceof Error
              ? `Cloud check skipped (${err.message}). Use In-App Recorder or Manual Upload.`
              : 'Unable to reach Zoom recording API.',
          apiConfigured: true,
        });
      }
    }
  );

  // 2d. Zoom Webhook Receiver (HMAC-SHA256 Verified — endpoint.url_validation, meeting.ended, recording.completed)
  app.post('/api/zoom/webhook', (req: RawBodyRequest, res: Response) => {
    const secretToken = process.env.ZOOM_WEBHOOK_SECRET_TOKEN?.trim();
    const body = (req.body || {}) as {
      event?: string;
      payload?: {
        plainToken?: string;
        object?: {
          id?: number | string;
          uuid?: string;
          share_url?: string;
          participant?: { user_name?: string; email?: string };
          recording_files?: Array<{
            id?: string;
            file_type?: string;
            status?: string;
            play_url?: string;
            download_url?: string;
            recording_start?: string;
            recording_end?: string;
          }>;
        };
      };
    };

    if (!secretToken) {
      res.status(412).json({ error: 'ZOOM_WEBHOOK_SECRET_TOKEN not configured on server.' });
      return;
    }

    if (body.event === 'endpoint.url_validation' && body.payload?.plainToken) {
      const encryptedToken = crypto
        .createHmac('sha256', secretToken)
        .update(body.payload.plainToken)
        .digest('hex');
      res.json({
        plainToken: body.payload.plainToken,
        encryptedToken,
      });
      return;
    }

    const timestamp = String(req.headers['x-zm-request-timestamp'] || '');
    const signature = String(req.headers['x-zm-signature'] || '');
    const rawBody = req.rawBody ?? JSON.stringify(body);
    if (!timestamp || !signature) {
      res.status(401).json({ error: 'Missing Zoom webhook signature headers.' });
      return;
    }

    const expectedSig = `v0=${crypto
      .createHmac('sha256', secretToken)
      .update(`v0:${timestamp}:${rawBody}`)
      .digest('hex')}`;
    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(403).json({ error: 'Invalid Zoom webhook signature.' });
      return;
    }

    const obj = body.payload?.object;
    const meetingId = obj?.id ? String(obj.id) : '';
    if (meetingId) {
      const prev: ZoomWebhookState = zoomWebhookCache.get(meetingId) || {
        meetingId,
        participants: [],
        updatedAtIso: new Date().toISOString(),
      };
      if (obj?.uuid) prev.uuid = String(obj.uuid);

      if (body.event === 'meeting.ended') {
        prev.ended = true;
        if (!prev.recordingStatus) prev.recordingStatus = 'processing';
      } else if (body.event === 'meeting.participant_joined') {
        const who = obj?.participant?.email || obj?.participant?.user_name || '';
        if (who && !prev.participants.includes(who)) {
          prev.participants.push(who);
        }
      } else if (body.event === 'recording.completed') {
        const files: CachedRecordingFile[] = (obj?.recording_files || [])
          .filter((f) => !f.status || f.status === 'completed')
          .map((f) => ({
            id: String(f.id || `rec-${Date.now()}`),
            fileType: String(f.file_type || 'MP4').toUpperCase(),
            playUrl: f.play_url ? String(f.play_url) : undefined,
            downloadUrl: f.download_url ? String(f.download_url) : undefined,
            recordingStart: f.recording_start ? String(f.recording_start) : undefined,
            recordingEnd: f.recording_end ? String(f.recording_end) : undefined,
          }))
          .filter((f) => Boolean(f.playUrl || f.downloadUrl));
        const videoFile = files.find((f) => f.fileType === 'MP4');
        const audioFile = files.find((f) => f.fileType === 'M4A');
        const primaryUrl = String(
          videoFile?.playUrl || obj?.share_url || files[0]?.playUrl || files[0]?.downloadUrl || ''
        );
        const primaryAudioUrl = String(audioFile?.playUrl || audioFile?.downloadUrl || '');
        if (primaryUrl || primaryAudioUrl || files.length > 0) {
          prev.recordingStatus = 'completed';
          prev.recordingUrl = primaryUrl;
          prev.recordingAudioUrl = primaryAudioUrl;
          prev.recordingFiles = files;
          prev.statusNote = 'Zoom Cloud recording webhook completed.';
        }
      }
      prev.updatedAtIso = new Date().toISOString();
      zoomWebhookCache.set(meetingId, prev);
    }

    res.json({ received: true });
  });

  // 2e. Zoom Meeting SDK Signature Generator (Strict Batch, TargetStudent, Parent & Session-Status Enforcement)
  app.post('/api/zoom/signature', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const { key: zoomClientKey, secret: zoomClientSecret } = getZoomSdkCredentials();
    if (!zoomClientKey || !zoomClientSecret) {
      res.status(412).json({
        code: 'failed-precondition',
        error:
          'INTEGRATION_NOT_CONFIGURED: ZOOM_SDK_KEY and ZOOM_SDK_SECRET (or ZOOM_CLIENT_KEY and ZOOM_CLIENT_SECRET) must be set in server environment secrets.',
      });
      return;
    }

    const { meetingNumber, batchId, sessionId, role = 0 } = (req.body || {}) as {
      meetingNumber?: string;
      batchId?: string;
      sessionId?: string;
      role?: number;
    };

    if (!meetingNumber || !/^[0-9]{9,15}$/.test(String(meetingNumber))) {
      res.status(400).json({ error: 'A valid numeric Zoom meeting number (9-15 digits) is required.' });
      return;
    }
    if (!batchId || !SAFE_ID_REGEX.test(String(batchId))) {
      res.status(400).json({ error: 'A valid batchId is required.' });
      return;
    }
    if (sessionId && !SAFE_ID_REGEX.test(String(sessionId))) {
      res.status(400).json({ error: 'Malformed sessionId parameter.' });
      return;
    }

    const user = req.authUser!;
    const idToken = req.idToken!;
    const callerIsAdmin = await isCallerAdmin(user, idToken);

    const [batchSnap, sessSnap] = await Promise.all([
      firestoreGetDoc(`batches/${encodeURIComponent(batchId)}`, idToken),
      sessionId ? firestoreGetDoc(`live_sessions/${encodeURIComponent(sessionId)}`, idToken) : Promise.resolve(null),
    ]);

    if (!batchSnap.exists && (!sessSnap || !sessSnap.exists) && !callerIsAdmin) {
      res.status(403).json({ error: 'You are not authorized to join this live class batch.' });
      return;
    }

    const batchTeacherUid = String(batchSnap.data?.teacherUid || '');
    const batchStudents = Array.isArray(batchSnap.data?.studentUids)
      ? (batchSnap.data?.studentUids as unknown[]).map(String)
      : [];
    const batchParents = Array.isArray(batchSnap.data?.linkedParentUids)
      ? (batchSnap.data?.linkedParentUids as unknown[]).map(String)
      : [];

    const sessData = sessSnap?.exists ? sessSnap.data : null;
    const sessTeacherUid = String(sessData?.teacherUid || '');
    const sessAllowedStudents = Array.isArray(sessData?.allowedStudentUids)
      ? (sessData?.allowedStudentUids as unknown[]).map(String).filter(Boolean)
      : [];
    const sessTargetStudents = Array.isArray(sessData?.targetStudentUids)
      ? (sessData?.targetStudentUids as unknown[]).map(String).filter(Boolean)
      : [];
    const sessParents = Array.isArray(sessData?.linkedParentUids)
      ? (sessData?.linkedParentUids as unknown[]).map(String).filter(Boolean)
      : [];

    const isBatchTeacher = batchTeacherUid === user.uid || sessTeacherUid === user.uid;
    let isBatchStudent = batchStudents.includes(user.uid) || sessAllowedStudents.includes(user.uid);
    let isAuthorizedParent = batchParents.includes(user.uid) || sessParents.includes(user.uid);

    if (!callerIsAdmin && !isBatchTeacher && !isBatchStudent) {
      const userSnap = await firestoreGetDoc(`users/${encodeURIComponent(user.uid)}`, idToken);
      if (userSnap.exists && userSnap.data) {
        const assignedBatches = Array.isArray(userSnap.data.assignedBatchIds)
          ? (userSnap.data.assignedBatchIds as unknown[]).map(String)
          : [];
        if (assignedBatches.includes(batchId)) {
          isBatchStudent = true;
        }
        const linkedKids = Array.isArray(userSnap.data.linkedStudentIds)
          ? (userSnap.data.linkedStudentIds as unknown[]).map(String)
          : [];
        if (
          String(userSnap.data.role || '') === 'parent' &&
          linkedKids.some((kid) => batchStudents.includes(kid) || sessAllowedStudents.includes(kid))
        ) {
          isAuthorizedParent = true;
        }
      }
    }

    if (!callerIsAdmin && !isBatchTeacher && !isBatchStudent && !isAuthorizedParent) {
      res.status(403).json({
        error: 'You are not enrolled in this batch yet. Please ask Admin to assign your batch or teacher.',
      });
      return;
    }

    if (sessData) {
      const sessStatus = String(sessData.status || '');
      if (sessStatus === 'cancelled' || sessStatus === 'completed') {
        res.status(403).json({
          error: `This live class has been ${sessStatus} and cannot be joined.`,
        });
        return;
      }
      const sessBatchId = String(sessData.batchId || '');
      if (sessBatchId && sessBatchId !== batchId) {
        res.status(403).json({ error: 'Session does not belong to the requested batch.' });
        return;
      }

      if (sessTargetStudents.length > 0 && !callerIsAdmin && !isBatchTeacher) {
        const isTargetedStudent = sessTargetStudents.includes(user.uid);
        let isTargetedParent = sessParents.includes(user.uid);
        if (!isTargetedParent && isAuthorizedParent) {
          const parentSnap = await firestoreGetDoc(`users/${encodeURIComponent(user.uid)}`, idToken);
          const kids = Array.isArray(parentSnap.data?.linkedStudentIds)
            ? (parentSnap.data?.linkedStudentIds as unknown[]).map(String)
            : [];
          isTargetedParent = kids.some((k) => sessTargetStudents.includes(k));
        }
        if (!isTargetedStudent && !isTargetedParent) {
          res.status(403).json({ error: 'This live session is scheduled for specific selected students only.' });
          return;
        }
      }
    }

    const resolvedRole = role === 1 && (callerIsAdmin || isBatchTeacher) ? 1 : 0;
    const iat = Math.floor(Date.now() / 1000) - 30;
    const exp = iat + 60 * 60 * 2;
    const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = base64UrlEncode(
      JSON.stringify({
        sdkKey: zoomClientKey,
        appKey: zoomClientKey,
        mn: String(meetingNumber),
        role: resolvedRole,
        iat,
        exp,
        tokenExp: exp,
      })
    );
    const sigHmac = crypto
      .createHmac('sha256', zoomClientSecret)
      .update(`${header}.${payload}`)
      .digest();
    const signature = `${header}.${payload}.${base64UrlEncode(sigHmac)}`;

    res.json({
      signature,
      sdkKey: zoomClientKey,
      meetingNumber: String(meetingNumber),
      role: resolvedRole,
    });
  });

  // 2f. Register / Sync Scheduled Session with Backend Automated 30-Minute SMS Reminder Scheduler
  app.post('/api/sms/register-session', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as {
      sessionId?: string;
      batchId?: string;
      batchName?: string;
      title?: string;
      teacherUid?: string;
      teacherName?: string;
      scheduledDate?: string;
      scheduledTime?: string;
      zoomMeetingNumber?: string;
      zoomPasscode?: string;
      joinUrl?: string;
      status?: string;
      reminderSent30Min?: boolean;
      recipients?: Array<{ uid?: string; name?: string; role?: 'student' | 'parent'; phone?: string }>;
    };

    const sessionId = String(body.sessionId || '');
    const batchId = String(body.batchId || '');
    if (!SAFE_ID_REGEX.test(sessionId) || !SAFE_ID_REGEX.test(batchId)) {
      res.status(400).json({ error: 'Valid sessionId and batchId are required.' });
      return;
    }

    const authCheck = await authorizeBatchHost(req.authUser!, req.idToken!, batchId);
    if (!authCheck.ok) {
      res.status(403).json({ error: 'Only Admin or the assigned Batch Teacher can register SMS reminders.' });
      return;
    }

    const existing = scheduledSmsSessions.get(sessionId);
    const scheduleChanged =
      existing &&
      (existing.scheduledDate !== String(body.scheduledDate || existing.scheduledDate) ||
        existing.scheduledTime !== String(body.scheduledTime || existing.scheduledTime));

    const cleanRecipients: SmsRecipient[] = Array.isArray(body.recipients)
      ? body.recipients
          .filter((r) => r && r.uid && SAFE_ID_REGEX.test(String(r.uid)))
          .slice(0, 200)
          .map((r) => ({
            uid: String(r.uid),
            name: String(r.name || 'Student').slice(0, 120),
            role: r.role === 'parent' ? 'parent' : 'student',
            phone: String(r.phone || '').slice(0, 32),
          }))
      : existing?.recipients || [];

    const record: ScheduledSmsSessionRecord = {
      sessionId,
      batchId,
      batchName: String(body.batchName || existing?.batchName || 'Academy Batch').slice(0, 160),
      title: String(body.title || existing?.title || 'Live Sabak').slice(0, 160),
      teacherUid: String(body.teacherUid || existing?.teacherUid || req.authUser!.uid).slice(0, 128),
      teacherName: String(body.teacherName || existing?.teacherName || 'Teacher').slice(0, 120),
      scheduledDate: String(body.scheduledDate || existing?.scheduledDate || '').slice(0, 20),
      scheduledTime: String(body.scheduledTime || existing?.scheduledTime || '').slice(0, 20),
      zoomMeetingNumber: String(body.zoomMeetingNumber || existing?.zoomMeetingNumber || '').slice(0, 20),
      ...(body.zoomPasscode ? { zoomPasscode: String(body.zoomPasscode).slice(0, 32) } : {}),
      ...(body.joinUrl ? { joinUrl: String(body.joinUrl).slice(0, 1200) } : {}),
      status: String(body.status || existing?.status || 'scheduled').slice(0, 30),
      recipients: cleanRecipients,
      reminderSent30Min: scheduleChanged
        ? false
        : Boolean(existing?.reminderSent30Min || body.reminderSent30Min),
      reminderSentAt: scheduleChanged ? undefined : existing?.reminderSentAt,
      reminderSentUids: scheduleChanged ? [] : existing?.reminderSentUids || [],
      reminderRecipientsCount: scheduleChanged ? 0 : existing?.reminderRecipientsCount || 0,
      reminderLastError: existing?.reminderLastError,
      updatedAtIso: new Date().toISOString(),
    };

    scheduledSmsSessions.set(sessionId, record);
    saveSmsScheduleStore();

    const gw = getSmsGatewayStatus();
    res.json({
      registered: true,
      sessionId,
      smsConfigured: gw.configured,
      smsProvider: gw.provider,
      reminderSent30Min: record.reminderSent30Min,
      reminderSentAt: record.reminderSentAt || null,
      reminderRecipientsCount: record.reminderRecipientsCount || 0,
      reminderLastError: record.reminderLastError || null,
    });
  });

  // 2g. Query Backend SMS Reminder Status for Scheduled Sessions
  app.post('/api/sms/sessions-status', requireFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const ids = Array.isArray(req.body?.sessionIds)
      ? (req.body.sessionIds as unknown[]).map(String).filter((id) => SAFE_ID_REGEX.test(id)).slice(0, 100)
      : [];
    const gw = getSmsGatewayStatus();
    const statuses: Record<
      string,
      {
        reminderSent30Min: boolean;
        reminderSentAt?: string;
        reminderRecipientsCount?: number;
        reminderSentUids?: string[];
        reminderLastError?: string;
      }
    > = {};
    for (const id of ids) {
      const rec = scheduledSmsSessions.get(id);
      if (rec) {
        statuses[id] = {
          reminderSent30Min: rec.reminderSent30Min,
          ...(rec.reminderSentAt ? { reminderSentAt: rec.reminderSentAt } : {}),
          ...(typeof rec.reminderRecipientsCount === 'number'
            ? { reminderRecipientsCount: rec.reminderRecipientsCount }
            : {}),
          ...(rec.reminderSentUids?.length ? { reminderSentUids: rec.reminderSentUids } : {}),
          ...(rec.reminderLastError ? { reminderLastError: rec.reminderLastError } : {}),
        };
      }
    }
    res.json({
      smsConfigured: gw.configured,
      smsProvider: gw.provider,
      statuses,
    });
  });

  // 2h. Manual "Send SMS Reminder Now" Endpoint for Teachers & Admins
  app.post(
    '/api/zoom/sessions/:sessionId/send-reminder',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const sessionId = String(req.params.sessionId || '');
      if (!SAFE_ID_REGEX.test(sessionId)) {
        res.status(400).json({ error: 'Valid sessionId is required.' });
        return;
      }

      const body = (req.body || {}) as {
        batchId?: string;
        batchName?: string;
        title?: string;
        teacherName?: string;
        scheduledDate?: string;
        scheduledTime?: string;
        zoomMeetingNumber?: string;
        zoomPasscode?: string;
        joinUrl?: string;
        recipients?: Array<{ uid?: string; name?: string; role?: 'student' | 'parent'; phone?: string }>;
      };

      const idToken = req.idToken!;
      const sessSnap = await firestoreGetDoc(`live_sessions/${encodeURIComponent(sessionId)}`, idToken);
      const batchId = String(body.batchId || sessSnap.data?.batchId || scheduledSmsSessions.get(sessionId)?.batchId || '');
      if (!batchId || !SAFE_ID_REGEX.test(batchId)) {
        res.status(400).json({ error: 'Valid batchId is required.' });
        return;
      }

      const authCheck = await authorizeBatchHost(req.authUser!, idToken, batchId);
      if (!authCheck.ok) {
        res.status(403).json({ error: 'Only Admin or the assigned Batch Teacher can send SMS reminders.' });
        return;
      }

      const existing = scheduledSmsSessions.get(sessionId);
      const cleanRecipients: SmsRecipient[] =
        Array.isArray(body.recipients) && body.recipients.length > 0
          ? body.recipients
              .filter((r) => r && r.uid && SAFE_ID_REGEX.test(String(r.uid)))
              .slice(0, 200)
              .map((r) => ({
                uid: String(r.uid),
                name: String(r.name || 'Student').slice(0, 120),
                role: r.role === 'parent' ? 'parent' : 'student',
                phone: String(r.phone || '').slice(0, 32),
              }))
          : existing?.recipients || [];

      const record: ScheduledSmsSessionRecord = {
        sessionId,
        batchId,
        batchName: String(body.batchName || sessSnap.data?.batchName || existing?.batchName || 'Academy Batch').slice(0, 160),
        title: String(body.title || sessSnap.data?.title || existing?.title || 'Live Sabak').slice(0, 160),
        teacherUid: String(sessSnap.data?.teacherUid || existing?.teacherUid || req.authUser!.uid),
        teacherName: String(body.teacherName || sessSnap.data?.teacherName || existing?.teacherName || 'Teacher').slice(0, 120),
        scheduledDate: String(body.scheduledDate || sessSnap.data?.scheduledDate || existing?.scheduledDate || ''),
        scheduledTime: String(body.scheduledTime || sessSnap.data?.scheduledTime || existing?.scheduledTime || ''),
        zoomMeetingNumber: String(body.zoomMeetingNumber || sessSnap.data?.zoomMeetingNumber || existing?.zoomMeetingNumber || ''),
        zoomPasscode: String(body.zoomPasscode || sessSnap.data?.zoomPasscode || existing?.zoomPasscode || ''),
        joinUrl: String(body.joinUrl || sessSnap.data?.joinUrl || sessSnap.data?.meetingUrl || existing?.joinUrl || ''),
        status: String(sessSnap.data?.status || existing?.status || 'scheduled'),
        recipients: cleanRecipients,
        reminderSent30Min: existing?.reminderSent30Min || false,
        reminderSentAt: existing?.reminderSentAt,
        reminderSentUids: existing?.reminderSentUids || [],
        reminderRecipientsCount: existing?.reminderRecipientsCount || 0,
        updatedAtIso: new Date().toISOString(),
      };

      scheduledSmsSessions.set(sessionId, record);

      const dispatchResult = await dispatchSmsForSessionRecord(record, true);
      if (!dispatchResult.configured) {
        res.status(412).json({
          code: 'failed-precondition',
          error: dispatchResult.error,
          smsConfigured: false,
          smsProvider: 'none',
          previewMessage: buildClassReminderSmsText(record),
        });
        return;
      }

      if (dispatchResult.sentCount === 0 && cleanRecipients.length > 0) {
        const msg =
          dispatchResult.error ||
          (dispatchResult.skippedNoPhoneCount > 0
            ? 'No valid mobile numbers found on enrolled student or parent profiles.'
            : 'SMS dispatch did not send any messages.');
        res.status(dispatchResult.failedCount > 0 ? 502 : 400).json({
          error: msg,
          ...dispatchResult,
        });
        return;
      }

      // Persist reminderSent30Min back to Firestore using caller's verified Firebase token
      if (sessSnap.exists) {
        const nowIso = new Date().toISOString();
        const patchUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          firebaseConfig.projectId
        )}/databases/${encodeURIComponent(FIRESTORE_DB_ID)}/documents/live_sessions/${encodeURIComponent(
          sessionId
        )}?updateMask.fieldPaths=reminderSent30Min&updateMask.fieldPaths=reminderSentAt&updateMask.fieldPaths=reminderRecipientUids&updateMask.fieldPaths=updatedAt`;
        await fetch(patchUrl, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            fields: {
              reminderSent30Min: { booleanValue: true },
              reminderSentAt: { stringValue: record.reminderSentAt || nowIso },
              reminderRecipientUids: {
                arrayValue: {
                  values: record.reminderSentUids.slice(0, 200).map((u) => ({ stringValue: u })),
                },
              },
              updatedAt: { timestampValue: nowIso },
            },
          }),
          signal: AbortSignal.timeout(10000),
        }).catch(() => {});
      }

      res.json({
        success: true,
        sessionId,
        reminderSent30Min: record.reminderSent30Min,
        reminderSentAt: record.reminderSentAt,
        ...dispatchResult,
      });
    }
  );

  // 3. Razorpay One-Time Fee Order Creation (No AutoPay / Subscriptions)
  app.post('/api/razorpay/order', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const rzp = getRazorpayConfig();
    if (!rzp.configured) {
      res.status(412).json({
        code: 'failed-precondition',
        error:
          'INTEGRATION_NOT_CONFIGURED: RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set in server environment secrets.',
      });
      return;
    }

    const { feeId } = (req.body || {}) as { feeId?: string };
    if (!feeId || !SAFE_ID_REGEX.test(String(feeId))) {
      res.status(400).json({ error: 'A valid feeId is required.' });
      return;
    }

    const user = req.authUser!;
    const idToken = req.idToken!;
    const feeSnap = await firestoreGetDoc(`fee_records/${encodeURIComponent(feeId)}`, idToken);
    if (!feeSnap.exists || !feeSnap.data) {
      res.status(feeSnap.status === 403 ? 403 : 404).json({
        error: 'Fee invoice not found or not accessible for this account.',
      });
      return;
    }

    const fee = feeSnap.data;
    const callerIsAdmin = await isCallerAdmin(user, idToken);
    const linkedParents = Array.isArray(fee.linkedParentUids) ? fee.linkedParentUids.map(String) : [];
    const authorized =
      callerIsAdmin ||
      fee.studentUid === user.uid ||
      fee.parentUid === user.uid ||
      linkedParents.includes(user.uid);

    if (!authorized) {
      res.status(403).json({ error: 'You are not authorized to pay this fee invoice.' });
      return;
    }
    if (fee.status === 'paid' || fee.status === 'verified' || fee.status === 'refunded') {
      res.status(409).json({ error: `This fee invoice is already ${String(fee.status)}.` });
      return;
    }

    const total = Number(fee.totalAmountInr || 0);
    const paid = Number(fee.paidAmountInr || 0);
    const dueInr = Math.max(0, total - paid);
    const duePaise = Math.round(dueInr * 100);
    if (duePaise < 100) {
      res.status(400).json({ error: 'Payable balance must be at least ₹1.00 for Razorpay Checkout.' });
      return;
    }

    const authHeader = Buffer.from(`${rzp.keyId}:${rzp.keySecret}`).toString('base64');
    const description = `${String(fee.courseTitle || 'Quran Course')} — ${String(fee.billingMonth || '')} (${String(
      fee.studentName || 'Student'
    )})`;

    // Duplicate Payment Prevention: inspect existing order before creating a new order
    const existingOrderId = typeof fee.razorpayOrderId === 'string' ? fee.razorpayOrderId.trim() : '';
    if (existingOrderId && SAFE_ID_REGEX.test(existingOrderId)) {
      try {
        const orderPaysRes = await fetch(
          `https://api.razorpay.com/v1/orders/${encodeURIComponent(existingOrderId)}/payments`,
          {
            headers: { Authorization: `Basic ${authHeader}` },
            signal: AbortSignal.timeout(10000),
          }
        );
        if (orderPaysRes.ok) {
          const orderPaysJson = (await orderPaysRes.json()) as {
            items?: Array<{ id?: string; status?: string; amount?: number; currency?: string }>;
          };
          const completedPayment = (orderPaysJson.items || []).find(
            (p) =>
              ['captured', 'authorized'].includes(String(p.status || '')) &&
              (!p.currency || p.currency === 'INR') &&
              Number(p.amount || 0) >= duePaise
          );
          if (completedPayment?.id) {
            await settleVerifiedFeeInFirestore({
              feeId,
              razorpayOrderId: existingOrderId,
              razorpayPaymentId: completedPayment.id,
              paymentMethod: 'razorpay',
              callerUser: user,
              idToken,
              feeHint: fee,
            }).catch(() => {});
            res.status(409).json({
              alreadyPaid: true,
              paymentId: completedPayment.id,
              error:
                'A completed Razorpay payment already exists for this invoice. Please click "Check Status" or refresh the page.',
            });
            return;
          }
        }

        const existingOrderRes = await fetch(
          `https://api.razorpay.com/v1/orders/${encodeURIComponent(existingOrderId)}`,
          {
            headers: { Authorization: `Basic ${authHeader}` },
            signal: AbortSignal.timeout(10000),
          }
        );
        if (existingOrderRes.ok) {
          const existingOrder = (await existingOrderRes.json()) as {
            id?: string;
            amount?: number;
            currency?: string;
            status?: string;
          };
          if (existingOrder.status === 'paid') {
            res.status(409).json({
              alreadyPaid: true,
              error: 'This Razorpay order is already paid. Refreshing status.',
            });
            return;
          }
          if (
            existingOrder.id &&
            ['created', 'attempted'].includes(String(existingOrder.status || '')) &&
            Number(existingOrder.amount || 0) === duePaise &&
            existingOrder.currency === 'INR'
          ) {
            res.json({
              orderId: existingOrder.id,
              amount: existingOrder.amount,
              currency: existingOrder.currency,
              keyId: rzp.keyId,
              mode: rzp.mode,
              description,
            });
            return;
          }
        }
      } catch {
        // Proceed cleanly to create a fresh order if inspection timed out
      }
    }

    const orderRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: duePaise,
        currency: 'INR',
        receipt: `DQA_${feeId.slice(0, 32)}`,
        notes: {
          feeId,
          studentUid: String(fee.studentUid || ''),
          payerUid: user.uid,
          paymentType: 'one_time',
        },
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!orderRes.ok) {
      const errText = await orderRes.text();
      await recordRazorpayFailureInFirestore({
        feeId,
        reason: `Order creation failed (${orderRes.status}): ${errText}`,
        callerUser: user,
        idToken,
      });
      res.status(502).json({ error: `Razorpay order creation failed: ${errText}` });
      return;
    }

    const order = (await orderRes.json()) as { id: string; amount: number; currency: string };

    // Persist razorpayOrderId to Firestore immediately (Admin SDK or REST ServerTime commit for Parent/Student)
    let orderSaved = false;
    try {
      await getAdminDb().doc(`fee_records/${feeId}`).update({
        razorpayOrderId: order.id,
        status: 'payment_initiated',
        paymentMethod: 'razorpay',
        updatedAt: FieldValue.serverTimestamp(),
      });
      orderSaved = true;
    } catch {
      const commitRes = await firestoreCommitUpdateWithServerTime(
        `fee_records/${encodeURIComponent(feeId)}`,
        idToken,
        {
          razorpayOrderId: { stringValue: order.id },
          status: { stringValue: 'payment_initiated' },
          paymentMethod: { stringValue: 'razorpay' },
        },
        ['razorpayOrderId', 'status', 'paymentMethod', 'updatedAt'],
        ['updatedAt']
      );
      orderSaved = commitRes.ok;
    }

    if (!orderSaved) {
      console.warn(`[Razorpay] Order ${order.id} created for ${feeId}, but Firestore orderId persistence was skipped.`);
    }

    res.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: rzp.keyId,
      mode: rzp.mode,
      description,
    });
  });

  // 4. Razorpay Signature, Capture & Payment Status Verification
  app.post('/api/razorpay/verify', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const rzp = getRazorpayConfig();
    if (!rzp.configured) {
      res.status(412).json({
        code: 'failed-precondition',
        error:
          'INTEGRATION_NOT_CONFIGURED: RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set in server environment secrets.',
      });
      return;
    }

    const { feeId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = (req.body || {}) as {
      feeId?: string;
      razorpayOrderId?: string;
      razorpayPaymentId?: string;
      razorpaySignature?: string;
    };

    if (
      !feeId ||
      !SAFE_ID_REGEX.test(String(feeId)) ||
      !razorpayOrderId ||
      !SAFE_ID_REGEX.test(String(razorpayOrderId)) ||
      !razorpayPaymentId ||
      !SAFE_ID_REGEX.test(String(razorpayPaymentId)) ||
      !razorpaySignature ||
      !/^[a-fA-F0-9]{32,256}$/.test(String(razorpaySignature))
    ) {
      res.status(400).json({ error: 'Missing or malformed payment verification parameters.' });
      return;
    }

    const user = req.authUser!;
    const idToken = req.idToken!;

    const expectedSig = crypto
      .createHmac('sha256', rzp.keySecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    const sigBuf = Buffer.from(razorpaySignature.toLowerCase(), 'utf8');
    const expBuf = Buffer.from(expectedSig.toLowerCase(), 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      await recordRazorpayFailureInFirestore({
        feeId,
        orderId: razorpayOrderId,
        paymentId: razorpayPaymentId,
        code: 'INVALID_SIGNATURE',
        reason: 'Razorpay payment HMAC-SHA256 signature verification failed.',
        callerUser: user,
        idToken,
      });
      res.status(403).json({ error: 'Invalid Razorpay payment signature.' });
      return;
    }

    const feeSnap = await firestoreGetDoc(`fee_records/${encodeURIComponent(feeId)}`, idToken);
    if (!feeSnap.exists || !feeSnap.data) {
      res.status(403).json({ error: 'Fee invoice not accessible for verification.' });
      return;
    }

    const fee = feeSnap.data;
    const callerIsAdmin = await isCallerAdmin(user, idToken);
    const linkedParents = Array.isArray(fee.linkedParentUids) ? fee.linkedParentUids.map(String) : [];
    const authorized =
      callerIsAdmin ||
      fee.studentUid === user.uid ||
      fee.parentUid === user.uid ||
      linkedParents.includes(user.uid);
    if (!authorized) {
      res.status(403).json({ error: 'You are not authorized to verify payment for this fee invoice.' });
      return;
    }

    if (fee.status === 'refunded') {
      res.status(409).json({ error: 'This invoice has already been refunded and cannot be paid.' });
      return;
    }

    if (
      (fee.status === 'paid' || fee.status === 'verified') &&
      typeof fee.razorpayPaymentId === 'string' &&
      fee.razorpayPaymentId
    ) {
      res.json({
        verified: true,
        alreadySettled: true,
        feeId,
        receiptNumber: String(fee.receiptNumber || ''),
        transactionId: String(fee.razorpayPaymentId),
        razorpayOrderId: String(fee.razorpayOrderId || razorpayOrderId),
        serverSettled: true,
        mode: rzp.mode,
      });
      return;
    }

    if (typeof fee.razorpayOrderId === 'string' && fee.razorpayOrderId && fee.razorpayOrderId !== razorpayOrderId) {
      await recordRazorpayFailureInFirestore({
        feeId,
        orderId: razorpayOrderId,
        paymentId: razorpayPaymentId,
        code: 'ORDER_MISMATCH',
        reason: `Order mismatch: expected ${fee.razorpayOrderId}, received ${razorpayOrderId}.`,
        callerUser: user,
        idToken,
      });
      res.status(403).json({ error: 'Razorpay order ID does not match the active invoice order.' });
      return;
    }

    const authHeader = Buffer.from(`${rzp.keyId}:${rzp.keySecret}`).toString('base64');
    const payRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`, {
      headers: { Authorization: `Basic ${authHeader}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!payRes.ok) {
      res.status(502).json({ error: 'Unable to verify payment status with Razorpay.' });
      return;
    }

    const payObj = (await payRes.json()) as {
      status?: string;
      order_id?: string;
      amount?: number;
      currency?: string;
      notes?: { feeId?: string };
      error_code?: string;
      error_description?: string;
    };

    const expectedDuePaise = Math.round(
      Math.max(0, Number(fee.totalAmountInr || 0) - Number(fee.paidAmountInr || 0)) * 100
    );

    if (payObj.status === 'authorized' && payObj.order_id === razorpayOrderId && Number(payObj.amount || 0) >= expectedDuePaise) {
      try {
        const capRes = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}/capture`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${authHeader}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              amount: Number(payObj.amount || expectedDuePaise),
              currency: 'INR',
            }),
            signal: AbortSignal.timeout(12000),
          }
        );
        if (capRes.ok) {
          const capJson = (await capRes.json()) as { status?: string };
          if (capJson.status) {
            payObj.status = capJson.status;
          }
        }
      } catch {
        // Capture verification below rejects uncaptured funds safely
      }
    }

    if (
      payObj.order_id !== razorpayOrderId ||
      payObj.status !== 'captured' ||
      (payObj.currency && payObj.currency !== 'INR') ||
      (payObj.notes?.feeId && payObj.notes.feeId !== feeId) ||
      Number(payObj.amount || 0) < expectedDuePaise
    ) {
      await recordRazorpayFailureInFirestore({
        feeId,
        orderId: razorpayOrderId,
        paymentId: razorpayPaymentId,
        code: payObj.error_code || 'NOT_CAPTURED',
        reason:
          payObj.error_description ||
          `Payment status=${String(payObj.status || 'unknown')}, amount=${Number(payObj.amount || 0)}p vs expected=${expectedDuePaise}p.`,
        callerUser: user,
        idToken,
      });
      res.status(400).json({ error: 'Razorpay payment is not captured or amount does not match invoice.' });
      return;
    }

    const receiptNumber = String(fee.receiptNumber || `DQA-RCPT-${Date.now().toString().slice(-6)}`);
    const settlement = await settleVerifiedFeeInFirestore({
      feeId,
      razorpayOrderId,
      razorpayPaymentId,
      paymentMethod: 'razorpay',
      receiptNumberHint: receiptNumber,
      callerUser: user,
      idToken,
      feeHint: fee,
    });

    res.json({
      verified: true,
      feeId,
      receiptNumber: settlement.receiptNumber,
      transactionId: razorpayPaymentId,
      razorpayOrderId,
      serverSettled: settlement.serverSettled,
      alreadySettled: settlement.alreadySettled,
      mode: rzp.mode,
      settlementWarning: settlement.serverSettled
        ? undefined
        : 'Payment was verified with Razorpay, but server Firestore settlement requires Firebase Admin IAM or deployed Cloud Function verifyRazorpayFeePayment.',
    });
  });

  // 4a. Record Razorpay Checkout Client Payment Failure Log
  app.post('/api/razorpay/failure', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const { feeId, razorpayOrderId, razorpayPaymentId, code, description, reason } = (req.body || {}) as {
      feeId?: string;
      razorpayOrderId?: string;
      razorpayPaymentId?: string;
      code?: string;
      description?: string;
      reason?: string;
    };

    if (feeId && !SAFE_ID_REGEX.test(String(feeId))) {
      res.status(400).json({ error: 'Invalid feeId.' });
      return;
    }

    const user = req.authUser!;
    const idToken = req.idToken!;
    if (feeId) {
      const feeSnap = await firestoreGetDoc(`fee_records/${encodeURIComponent(feeId)}`, idToken);
      if (!feeSnap.exists || !feeSnap.data) {
        res.status(404).json({ error: 'Fee invoice not found.' });
        return;
      }
      const fee = feeSnap.data;
      const callerIsAdmin = await isCallerAdmin(user, idToken);
      const linkedParents = Array.isArray(fee.linkedParentUids) ? fee.linkedParentUids.map(String) : [];
      if (
        !callerIsAdmin &&
        fee.studentUid !== user.uid &&
        fee.parentUid !== user.uid &&
        !linkedParents.includes(user.uid)
      ) {
        res.status(403).json({ error: 'Not authorized for this invoice.' });
        return;
      }
    }

    await recordRazorpayFailureInFirestore({
      feeId: feeId || undefined,
      orderId: razorpayOrderId && SAFE_ID_REGEX.test(razorpayOrderId) ? razorpayOrderId : undefined,
      paymentId: razorpayPaymentId && SAFE_ID_REGEX.test(razorpayPaymentId) ? razorpayPaymentId : undefined,
      code: typeof code === 'string' ? code.slice(0, 64) : undefined,
      reason: String(description || reason || 'Payment failed in Razorpay Checkout').slice(0, 260),
      callerUser: user,
      idToken,
    });

    res.json({ recorded: true });
  });

  // 4b. Dynamic Amount-Locked UPI QR & Optional Razorpay Single-Use QR Generation
  app.post('/api/payments/upi-qr', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const { feeId } = (req.body || {}) as { feeId?: string };
    if (!feeId || !SAFE_ID_REGEX.test(String(feeId))) {
      res.status(400).json({ error: 'A valid feeId is required.' });
      return;
    }

    const user = req.authUser!;
    const idToken = req.idToken!;
    const feeSnap = await firestoreGetDoc(`fee_records/${encodeURIComponent(feeId)}`, idToken);
    if (!feeSnap.exists || !feeSnap.data) {
      res.status(feeSnap.status === 403 ? 403 : 404).json({
        error: 'Fee invoice not found or not accessible for this account.',
      });
      return;
    }

    const fee = feeSnap.data;
    const callerIsAdmin = await isCallerAdmin(user, idToken);
    const linkedParents = Array.isArray(fee.linkedParentUids) ? fee.linkedParentUids.map(String) : [];
    const authorized =
      callerIsAdmin ||
      fee.studentUid === user.uid ||
      fee.parentUid === user.uid ||
      linkedParents.includes(user.uid);
    if (!authorized) {
      res.status(403).json({ error: 'You are not authorized to generate a payment QR for this invoice.' });
      return;
    }

    if (fee.status === 'paid' || fee.status === 'verified' || fee.status === 'refunded') {
      res.status(409).json({ error: `This fee invoice is already ${String(fee.status)}.` });
      return;
    }

    const dueInr = Math.max(0, Number(fee.totalAmountInr || 0) - Number(fee.paidAmountInr || 0));
    if (dueInr <= 0) {
      res.status(400).json({ error: 'No payable balance remains on this invoice.' });
      return;
    }

    const settingsSnap = await firestoreGetDoc('system_settings/fee_settings', idToken);
    const upiId = String(settingsSnap.data?.upiId || 'darulquranacademy@okaxis').trim();
    const payeeName = String(settingsSnap.data?.upiPayeeName || 'Darul Quran Academy').trim() || 'Darul Quran Academy';
    if (!upiId || !upiId.includes('@')) {
      res.status(412).json({ error: 'Academy UPI ID is not configured in Fee Settings.' });
      return;
    }

    const amountFixed = dueInr.toFixed(2);
    const txnRef = `DQA_${feeId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)}`;
    const note = `DQA ${String(fee.feeType || 'fee')} - ${String(fee.studentName || 'Student')}`.slice(0, 60);
    const upiParams = new URLSearchParams({
      pa: upiId,
      pn: payeeName,
      am: amountFixed,
      cu: 'INR',
      tr: txnRef,
      tn: note,
    });
    const upiUri = `upi://pay?${upiParams.toString()}`;
    const qrDataUrl = await QRCode.toDataURL(upiUri, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
    });

    let razorpayQrId = typeof fee.razorpayQrId === 'string' ? fee.razorpayQrId : '';
    let razorpayQrImageUrl = '';
    const rzp = getRazorpayConfig();
    if (rzp.configured && !razorpayQrId) {
      try {
        const authHeader = Buffer.from(`${rzp.keyId}:${rzp.keySecret}`).toString('base64');
        const closeBy = Math.floor(Date.now() / 1000) + 24 * 60 * 60;
        const qrRes = await fetch('https://api.razorpay.com/v1/payments/qr_codes', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authHeader}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            type: 'upi_qr',
            name: payeeName.slice(0, 80),
            usage: 'single_use',
            fixed_amount: true,
            payment_amount: Math.round(dueInr * 100),
            description: note,
            close_by: closeBy,
            notes: {
              feeId,
              studentUid: String(fee.studentUid || ''),
            },
          }),
          signal: AbortSignal.timeout(12000),
        });
        if (qrRes.ok) {
          const qrBody = (await qrRes.json()) as { id?: string; image_url?: string };
          if (qrBody.id) razorpayQrId = qrBody.id;
          if (qrBody.image_url) razorpayQrImageUrl = qrBody.image_url;
        }
      } catch {
        // Non-blocking: standard UPI QR data URL remains available
      }
    }

    try {
      await getAdminDb().doc(`fee_records/${feeId}`).update({
        status: 'payment_initiated',
        paymentMethod: razorpayQrId ? 'razorpay_qr' : 'upi_qr',
        paymentQrPayload: upiUri.slice(0, 1200),
        ...(razorpayQrId ? { razorpayQrId } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } catch {
      const commitFields: Record<string, unknown> = {
        status: { stringValue: 'payment_initiated' },
        paymentMethod: { stringValue: razorpayQrId ? 'razorpay_qr' : 'upi_qr' },
        paymentQrPayload: { stringValue: upiUri.slice(0, 1200) },
      };
      const maskPaths = ['status', 'paymentMethod', 'paymentQrPayload', 'updatedAt'];
      if (razorpayQrId) {
        commitFields.razorpayQrId = { stringValue: razorpayQrId };
        maskPaths.push('razorpayQrId');
      }
      await firestoreCommitUpdateWithServerTime(
        `fee_records/${encodeURIComponent(feeId)}`,
        idToken,
        commitFields,
        maskPaths,
        ['updatedAt']
      ).catch(() => {});
    }

    res.json({
      feeId,
      amountInr: dueInr,
      upiId,
      payeeName,
      upiUri,
      qrDataUrl,
      razorpayQrId: razorpayQrId || undefined,
      razorpayQrImageUrl: razorpayQrImageUrl || undefined,
    });
  });

  // 4c. Razorpay Webhook Verification & Server Firestore Settlement (HMAC-SHA256 using rawBody)
  app.post('/api/razorpay/webhook', async (req: Request, res: Response) => {
    const rzp = getRazorpayConfig();
    if (!rzp.webhookSecret) {
      res.status(412).json({
        code: 'failed-precondition',
        error: 'INTEGRATION_NOT_CONFIGURED: RAZORPAY_WEBHOOK_SECRET must be set.',
      });
      return;
    }

    const signature = String(req.headers['x-razorpay-signature'] || '').trim();
    const rawBody = (req as RawBodyRequest).rawBody || JSON.stringify(req.body || {});
    if (!signature) {
      res.status(401).json({ error: 'Missing X-Razorpay-Signature header.' });
      return;
    }

    const expectedSig = crypto
      .createHmac('sha256', rzp.webhookSecret)
      .update(rawBody)
      .digest('hex');
    const sigBuf = Buffer.from(signature.toLowerCase(), 'utf8');
    const expBuf = Buffer.from(expectedSig.toLowerCase(), 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(403).json({ error: 'Invalid Razorpay webhook signature.' });
      return;
    }

    const body = (req.body || {}) as {
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            amount?: number;
            status?: string;
            error_code?: string;
            error_description?: string;
            notes?: { feeId?: string };
          };
        };
        order?: {
          entity?: {
            id?: string;
            amount_paid?: number;
            notes?: { feeId?: string };
          };
        };
        qr_code?: {
          entity?: {
            id?: string;
            notes?: { feeId?: string };
          };
        };
      };
    };

    const paymentEntity = body.payload?.payment?.entity;
    const orderEntity = body.payload?.order?.entity;
    const qrEntity = body.payload?.qr_code?.entity;
    const feeId = String(
      paymentEntity?.notes?.feeId || orderEntity?.notes?.feeId || qrEntity?.notes?.feeId || ''
    ).trim();

    if (
      (body.event === 'payment.captured' || body.event === 'order.paid' || body.event === 'qr_code.credited') &&
      feeId &&
      SAFE_ID_REGEX.test(feeId) &&
      paymentEntity?.id
    ) {
      razorpayWebhookCache.set(feeId, {
        feeId,
        paymentId: String(paymentEntity.id),
        orderId: paymentEntity.order_id
          ? String(paymentEntity.order_id)
          : orderEntity?.id
            ? String(orderEntity.id)
            : undefined,
        qrId: qrEntity?.id ? String(qrEntity.id) : undefined,
        amountPaise: Number(paymentEntity.amount || orderEntity?.amount_paid || 0),
        status: String(paymentEntity.status || 'captured'),
        capturedAtIso: new Date().toISOString(),
      });

      const method = body.event === 'qr_code.credited' || qrEntity?.id ? 'razorpay_qr' : 'razorpay';
      await settleVerifiedFeeInFirestore({
        feeId,
        razorpayPaymentId: String(paymentEntity.id),
        razorpayOrderId: paymentEntity.order_id
          ? String(paymentEntity.order_id)
          : orderEntity?.id
            ? String(orderEntity.id)
            : undefined,
        paymentMethod: method,
      }).catch((err) => {
        console.error('[Razorpay Webhook Settlement Error]', err);
      });
    } else if (body.event === 'payment.failed') {
      await recordRazorpayFailureInFirestore({
        feeId: feeId && SAFE_ID_REGEX.test(feeId) ? feeId : undefined,
        orderId: paymentEntity?.order_id ? String(paymentEntity.order_id) : undefined,
        paymentId: paymentEntity?.id ? String(paymentEntity.id) : undefined,
        code: paymentEntity?.error_code,
        reason: paymentEntity?.error_description || 'Razorpay webhook reported payment.failed',
      });
    }

    res.json({ received: true, event: body.event || 'unknown' });
  });

  // 4d. Payment Verification & Status Check (polls Firestore + Webhook Cache + Razorpay Orders/QR API)
  app.get('/api/payments/status/:feeId', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const feeId = String(req.params.feeId || '').trim();
    if (!feeId || !SAFE_ID_REGEX.test(feeId)) {
      res.status(400).json({ error: 'Valid feeId is required.' });
      return;
    }

    const user = req.authUser!;
    const idToken = req.idToken!;
    const feeSnap = await firestoreGetDoc(`fee_records/${encodeURIComponent(feeId)}`, idToken);
    if (!feeSnap.exists || !feeSnap.data) {
      res.status(feeSnap.status === 403 ? 403 : 404).json({ error: 'Fee invoice not found or inaccessible.' });
      return;
    }

    const fee = feeSnap.data;
    const callerIsAdmin = await isCallerAdmin(user, idToken);
    const linkedParents = Array.isArray(fee.linkedParentUids) ? fee.linkedParentUids.map(String) : [];
    const authorized =
      callerIsAdmin ||
      fee.studentUid === user.uid ||
      fee.parentUid === user.uid ||
      linkedParents.includes(user.uid);
    if (!authorized) {
      res.status(403).json({ error: 'Not authorized to check status for this invoice.' });
      return;
    }

    if (fee.status === 'paid' || fee.status === 'verified') {
      res.json({
        feeId,
        paid: true,
        serverSettled: true,
        status: fee.status,
        receiptNumber: fee.receiptNumber || '',
        transactionId: fee.transactionId || fee.razorpayPaymentId || fee.upiTransactionRef || '',
      });
      return;
    }

    const expectedDuePaise = Math.round(
      Math.max(0, Number(fee.totalAmountInr || 0) - Number(fee.paidAmountInr || 0)) * 100
    );
    let verifiedPaymentId = '';
    let verifiedOrderId = typeof fee.razorpayOrderId === 'string' ? fee.razorpayOrderId : '';
    let usedQr = false;

    const cached = razorpayWebhookCache.get(feeId);
    if (cached && cached.amountPaise >= expectedDuePaise) {
      verifiedPaymentId = cached.paymentId;
      if (cached.orderId) verifiedOrderId = cached.orderId;
      if (cached.qrId) usedQr = true;
    }

    const rzp = getRazorpayConfig();
    const qrId = typeof fee.razorpayQrId === 'string' ? fee.razorpayQrId : '';
    if (!verifiedPaymentId && rzp.configured && verifiedOrderId) {
      try {
        const authHeader = Buffer.from(`${rzp.keyId}:${rzp.keySecret}`).toString('base64');
        const orderPayRes = await fetch(
          `https://api.razorpay.com/v1/orders/${encodeURIComponent(verifiedOrderId)}/payments`,
          {
            headers: { Authorization: `Basic ${authHeader}` },
            signal: AbortSignal.timeout(12000),
          }
        );
        if (orderPayRes.ok) {
          const orderPayJson = (await orderPayRes.json()) as {
            items?: Array<{ id?: string; amount?: number; status?: string; currency?: string }>;
          };
          const captured = (orderPayJson.items || []).find(
            (p) =>
              p.status === 'captured' &&
              (!p.currency || p.currency === 'INR') &&
              Number(p.amount || 0) >= expectedDuePaise
          );
          if (captured?.id) {
            verifiedPaymentId = captured.id;
          }
        }
      } catch {
        // Ignore transient Razorpay fetch issues
      }
    }

    if (!verifiedPaymentId && qrId && rzp.configured) {
      try {
        const authHeader = Buffer.from(`${rzp.keyId}:${rzp.keySecret}`).toString('base64');
        const qrPayRes = await fetch(
          `https://api.razorpay.com/v1/payments/qr_codes/${encodeURIComponent(qrId)}/payments`,
          {
            headers: { Authorization: `Basic ${authHeader}` },
            signal: AbortSignal.timeout(12000),
          }
        );
        if (qrPayRes.ok) {
          const qrPayJson = (await qrPayRes.json()) as {
            items?: Array<{ id?: string; amount?: number; status?: string; currency?: string }>;
          };
          const captured = (qrPayJson.items || []).find(
            (p) =>
              p.status === 'captured' &&
              (!p.currency || p.currency === 'INR') &&
              Number(p.amount || 0) >= expectedDuePaise
          );
          if (captured?.id) {
            verifiedPaymentId = captured.id;
            usedQr = true;
          }
        }
      } catch {
        // Ignore transient Razorpay fetch issues
      }
    }

    if (verifiedPaymentId) {
      const settlement = await settleVerifiedFeeInFirestore({
        feeId,
        razorpayOrderId: verifiedOrderId || undefined,
        razorpayPaymentId: verifiedPaymentId,
        paymentMethod: usedQr || qrId ? 'razorpay_qr' : 'razorpay',
        callerUser: user,
        idToken,
        feeHint: fee,
      });
      res.json({
        feeId,
        paid: settlement.serverSettled,
        verifiedViaRazorpay: true,
        status: settlement.serverSettled ? 'paid' : String(fee.status || 'payment_initiated'),
        paymentId: verifiedPaymentId,
        receiptNumber: settlement.receiptNumber,
        transactionId: verifiedPaymentId,
        serverSettled: settlement.serverSettled,
      });
      return;
    }

    res.json({
      feeId,
      paid: false,
      serverSettled: false,
      status: String(fee.status || 'pending'),
    });
  });

  // 4e. Server-Checked Child Student Account Activation (Requires Approved Admission + Verified Fee)
  app.post('/api/admissions/activate', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const { admissionId, studentUid } = (req.body || {}) as { admissionId?: string; studentUid?: string };
    if (!admissionId || !SAFE_ID_REGEX.test(String(admissionId))) {
      res.status(400).json({ error: 'Valid admissionId is required.' });
      return;
    }

    const user = req.authUser!;
    const idToken = req.idToken!;
    const admSnap = await firestoreGetDoc(`admissions/${encodeURIComponent(admissionId)}`, idToken);
    if (!admSnap.exists || !admSnap.data) {
      res.status(admSnap.status === 403 ? 403 : 404).json({ error: 'Admission record not found or inaccessible.' });
      return;
    }

    const adm = admSnap.data;
    const callerIsAdmin = await isCallerAdmin(user, idToken);
    if (!callerIsAdmin && adm.submittedByUid !== user.uid) {
      res.status(403).json({ error: 'Only the submitting parent or Admin can activate this student account.' });
      return;
    }

    if (adm.status !== 'approved') {
      res.status(409).json({ error: 'Admission must be approved by Admin before activating the student portal.' });
      return;
    }

    const admissionFeeInr = Number(adm.admissionFeeInr || 0);
    const admissionFeeId = typeof adm.admissionFeeId === 'string' ? adm.admissionFeeId : '';
    if (admissionFeeInr > 0) {
      if (!admissionFeeId || !SAFE_ID_REGEX.test(admissionFeeId)) {
        res.status(402).json({ error: 'Admission fee invoice is missing or unpaid.' });
        return;
      }
      const feeSnap = await firestoreGetDoc(`fee_records/${encodeURIComponent(admissionFeeId)}`, idToken);
      const feeStatus = String(feeSnap.data?.status || '');
      if (!feeSnap.exists || !['paid', 'verified'].includes(feeStatus)) {
        res.status(402).json({
          error: 'Admission fee must be verified as paid before generating the Student Portal activation link.',
        });
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const studentEmail = typeof adm.email === 'string' ? adm.email.trim().toLowerCase() : '';
    let activatedViaAdmin = false;

    try {
      const adminDb = getAdminDb();
      await adminDb.doc(`admissions/${admissionId}`).update({
        studentActivated: true,
        activatedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      let placeholderUid = '';
      if (studentEmail) {
        const provRef = adminDb.doc(`provisioned_accounts/${studentEmail}`);
        const provSnap = await provRef.get();
        if (provSnap.exists) {
          const pData = provSnap.data() || {};
          if (typeof pData.placeholderStudentUid === 'string') {
            placeholderUid = pData.placeholderStudentUid;
          }
          await provRef.update({
            studentActivated: true,
            activatedAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          }).catch(() => {});
        }
      }
      const targetUid =
        (studentUid && SAFE_ID_REGEX.test(studentUid) ? studentUid : '') ||
        (placeholderUid && SAFE_ID_REGEX.test(placeholderUid) ? placeholderUid : '');
      if (targetUid) {
        await adminDb.doc(`users/${targetUid}`).update({
          studentActivated: true,
          activatedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        }).catch(() => {});
      }
      activatedViaAdmin = true;
    } catch {
      activatedViaAdmin = false;
    }

    if (!activatedViaAdmin) {
      const admCommit = await firestoreCommitUpdateWithServerTime(
        `admissions/${encodeURIComponent(admissionId)}`,
        idToken,
        { studentActivated: { booleanValue: true } },
        ['studentActivated', 'activatedAt', 'updatedAt'],
        ['activatedAt', 'updatedAt']
      );
      if (!admCommit.ok) {
        res.status(403).json({ error: 'Admission activation was rejected by security rules.' });
        return;
      }

      let placeholderUid = '';
      if (studentEmail) {
        const provPath = `provisioned_accounts/${encodeURIComponent(studentEmail)}`;
        const provSnap = await firestoreGetDoc(provPath, idToken);
        if (provSnap.exists) {
          if (typeof provSnap.data?.placeholderStudentUid === 'string') {
            placeholderUid = provSnap.data.placeholderStudentUid;
          }
          await firestoreCommitUpdateWithServerTime(
            provPath,
            idToken,
            { studentActivated: { booleanValue: true } },
            ['studentActivated', 'activatedAt', 'updatedAt'],
            ['activatedAt', 'updatedAt']
          ).catch(() => {});
        }
      }

      const targetUid =
        (studentUid && SAFE_ID_REGEX.test(studentUid) ? studentUid : '') ||
        (placeholderUid && SAFE_ID_REGEX.test(placeholderUid) ? placeholderUid : '');
      if (targetUid) {
        await firestoreCommitUpdateWithServerTime(
          `users/${encodeURIComponent(targetUid)}`,
          idToken,
          { studentActivated: { booleanValue: true } },
          ['studentActivated', 'activatedAt', 'updatedAt'],
          ['activatedAt', 'updatedAt']
        ).catch(() => {});
      }
    }

    res.json({
      activated: true,
      admissionId,
      studentActivated: true,
      activatedAt: nowIso,
    });
  });

  app.get('/healthz', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true });
  });

  app.get('/.well-known/assetlinks.json', (_req: Request, res: Response) => {
    const assetLinksPath = path.resolve(appRootDir, 'public/.well-known/assetlinks.json');
    let fingerprints = [
      '5E:99:CF:29:00:98:DC:E7:57:90:97:B2:C7:43:6F:32:D0:AF:D7:20:20:F0:BA:BC:B5:00:C8:A9:AB:24:6B:D3',
    ];
    try {
      if (fs.existsSync(assetLinksPath)) {
        const parsed = JSON.parse(fs.readFileSync(assetLinksPath, 'utf8')) as Array<{
          target?: { sha256_cert_fingerprints?: string[] };
        }>;
        const fromFile = parsed?.[0]?.target?.sha256_cert_fingerprints;
        if (Array.isArray(fromFile) && fromFile.length > 0) {
          fingerprints = fromFile;
        }
      }
    } catch {
      // keep default fingerprint
    }
    const extraFingerprints = (process.env.DQA_ASSETLINKS_SHA256 || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^[0-9A-Fa-f:]{95}$/.test(s));
    const mergedFingerprints = Array.from(new Set([...fingerprints, ...extraFingerprints]));
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'com.darulquranacademy.parent',
          sha256_cert_fingerprints: mergedFingerprints,
        },
      },
    ]);
  });

  app.get('/downloads/:file', (req: Request, res: Response) => {
    const fileName = String(req.params.file || '');
    if (!/^[a-zA-Z0-9._-]{4,80}\.(apk|aab)$/.test(fileName)) {
      res.status(404).json({ error: 'Download artifact not found.' });
      return;
    }
    const downloadsDir = path.resolve(appRootDir, 'public/downloads');
    const distDownloadsDir = path.resolve(appRootDir, 'dist/downloads');
    const candidate = fs.existsSync(path.resolve(downloadsDir, fileName))
      ? path.resolve(downloadsDir, fileName)
      : path.resolve(distDownloadsDir, fileName);
    if (
      (!candidate.startsWith(downloadsDir + path.sep) && !candidate.startsWith(distDownloadsDir + path.sep)) ||
      !fs.existsSync(candidate)
    ) {
      res.status(404).json({ error: 'Android package has not been generated yet.' });
      return;
    }
    res.setHeader(
      'Content-Type',
      fileName.endsWith('.apk') ? 'application/vnd.android.package-archive' : 'application/octet-stream'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.sendFile(candidate);
  });

  const zoomDistDir = path.resolve(appRootDir, 'node_modules/@zoom/meetingsdk/dist');
  if (fs.existsSync(zoomDistDir)) {
    app.use('/vendor/zoom', express.static(zoomDistDir, { maxAge: '1d' }));
  }

  const distDir = path.resolve(appRootDir, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const isAiStudioDevKService = Boolean(process.env.K_SERVICE?.startsWith('ais-dev-'));
  const isDevProcess =
    process.env.npm_lifecycle_event === 'dev' ||
    process.argv.includes('--port') ||
    (isAiStudioDevKService && process.env.NODE_ENV !== 'production');
  const isProdRuntime =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event === 'start' && fs.existsSync(distIndex)) ||
    (!isDevProcess && fs.existsSync(distIndex));

  if (!isProdRuntime) {
    if (process.env.DISABLE_HMR === undefined) {
      process.env.DISABLE_HMR = 'true';
    }
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !disableHmr,
        ws: disableHmr ? false : undefined,
      },
      appType: 'spa',
    });

    if (disableHmr) {
      app.get('/@vite/client', async (_req: Request, res: Response, next: NextFunction) => {
        try {
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed?.code) {
            next();
            return;
          }
          const patchedCode = transformed.code.replace(
            /transport\.connect\s*\(\s*createHMRHandler\s*\(\s*handleMessage\s*\)\s*\)\s*;?/,
            'transport.connect = async () => {}; transport.disconnect = async () => {}; transport.send = async () => {}; transport.invoke = async () => ({});'
          );
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.send(patchedCode);
        } catch {
          next();
        }
      });
    }

    app.use(vite.middlewares);
  } else {
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
    }
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      if (!fs.existsSync(distIndex)) {
        res.status(503).send('Application build artifacts (dist/index.html) are not available yet.');
        return;
      }
      res.sendFile(distIndex);
    });
  }

  const resolveListenPort = (): number => {
    const portArgIndex = process.argv.indexOf('--port');
    if (portArgIndex !== -1 && process.argv[portArgIndex + 1]) {
      const cliPort = Number(process.argv[portArgIndex + 1]);
      if (Number.isInteger(cliPort) && cliPort > 0) return cliPort;
    }
    if (process.env.npm_lifecycle_event !== 'dev') {
      const envPort = Number(process.env.PORT);
      if (Number.isInteger(envPort) && envPort > 0) return envPort;
    }
    return 3000;
  };

  const port = resolveListenPort();
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(
      `DARUL QURAN ACADEMY server running on http://0.0.0.0:${port} (mode=${isProdRuntime ? 'production' : 'dev'})`
    );
    setTimeout(() => {
      void runScheduledSmsReminderSweep().catch(() => {});
    }, 5000);
    setInterval(() => {
      void runScheduledSmsReminderSweep().catch(() => {});
    }, 60_000);
  });
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
}

startServer().catch((err) => {
  console.error('Fatal error starting DARUL QURAN ACADEMY server:', err);
  process.exit(1);
});
