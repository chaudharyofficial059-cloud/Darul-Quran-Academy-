import * as crypto from 'node:crypto';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';

const app = getApps().length > 0 ? getApp() : initializeApp();
const databaseId = process.env.FIRESTORE_DATABASE_ID || 'ai-studio-f1ea9a3f-6f25-45ce-b8f2-d1eb44a02664';
const db = getFirestore(app, databaseId);

const REGION = 'asia-south1';
const BOOTSTRAP_ADMIN_EMAIL = 'chaudharyofficial059@gmail.com';

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function isCallerAdmin(uid: string, email?: string, emailVerified?: boolean): Promise<boolean> {
  if (emailVerified && email === BOOTSTRAP_ADMIN_EMAIL) {
    return true;
  }
  const adminDoc = await db.doc(`admins/${uid}`).get();
  return adminDoc.exists;
}

/**
 * Callable Function: generateZoomSignature (region: asia-south1)
 * Generates a short-lived Zoom Meeting SDK JWT on the server without exposing ZOOM_CLIENT_SECRET.
 */
export const generateZoomSignature = onCall({ region: REGION, cors: true }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required to join a live Zoom class.');
  }

  const zoomClientKey = process.env.ZOOM_CLIENT_KEY?.trim();
  const zoomClientSecret = process.env.ZOOM_CLIENT_SECRET?.trim();

  if (!zoomClientKey || !zoomClientSecret) {
    throw new HttpsError(
      'failed-precondition',
      'INTEGRATION_NOT_CONFIGURED: ZOOM_CLIENT_KEY and ZOOM_CLIENT_SECRET must be set in Firebase Cloud Functions (asia-south1).'
    );
  }

  const { meetingNumber, batchId, sessionId, role = 0 } = (request.data || {}) as {
    meetingNumber?: string;
    batchId?: string;
    sessionId?: string;
    role?: number;
  };

  if (!meetingNumber || !/^[0-9]{9,15}$/.test(String(meetingNumber))) {
    throw new HttpsError('invalid-argument', 'A valid numeric Zoom meeting number (9-15 digits) is required.');
  }

  if (!batchId || !/^[a-zA-Z0-9_-]{1,128}$/.test(String(batchId))) {
    throw new HttpsError('invalid-argument', 'A valid batchId is required.');
  }

  const callerIsAdmin = await isCallerAdmin(
    request.auth.uid,
    request.auth.token.email,
    request.auth.token.email_verified
  );

  const batchSnap = await db.doc(`batches/${batchId}`).get();
  if (!batchSnap.exists && !callerIsAdmin) {
    throw new HttpsError('not-found', 'Authorized class batch not found.');
  }

  const batchData = batchSnap.data() as
    | {
        teacherUid?: string;
        studentUids?: string[];
        linkedParentUids?: string[];
        zoomMeetingNumber?: string;
      }
    | undefined;

  const isBatchTeacher =
    Boolean(batchData?.teacherUid) && batchData?.teacherUid === request.auth.uid;
  const isBatchStudent =
    Array.isArray(batchData?.studentUids) && batchData.studentUids.includes(request.auth.uid);
  const isAuthorizedParent =
    Array.isArray(batchData?.linkedParentUids) && batchData.linkedParentUids.includes(request.auth.uid);

  if (!callerIsAdmin && !isBatchTeacher && !isBatchStudent && !isAuthorizedParent) {
    throw new HttpsError(
      'permission-denied',
      'You are not authorized to join this Darul Quran Academy live class.'
    );
  }

  if (sessionId && /^[a-zA-Z0-9_-]{1,128}$/.test(sessionId)) {
    const sessSnap = await db.doc(`live_sessions/${sessionId}`).get();
    if (sessSnap.exists) {
      const sessData = sessSnap.data() as {
        status?: string;
        batchId?: string;
        targetStudentUids?: string[];
        linkedParentUids?: string[];
      };
      if (sessData.status === 'cancelled' || sessData.status === 'completed') {
        throw new HttpsError('permission-denied', `This live class has been ${sessData.status}.`);
      }
      if (sessData.batchId && sessData.batchId !== batchId) {
        throw new HttpsError('permission-denied', 'Session does not belong to this batch.');
      }
      const targetStudents = Array.isArray(sessData.targetStudentUids)
        ? sessData.targetStudentUids.filter(Boolean)
        : [];
      const targetParents = Array.isArray(sessData.linkedParentUids)
        ? sessData.linkedParentUids.filter(Boolean)
        : [];
      if (
        targetStudents.length > 0 &&
        !callerIsAdmin &&
        !isBatchTeacher &&
        !targetStudents.includes(request.auth.uid) &&
        !targetParents.includes(request.auth.uid)
      ) {
        throw new HttpsError(
          'permission-denied',
          'This live session is scheduled for specific selected students only.'
        );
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

  const signatureHmac = crypto
    .createHmac('sha256', zoomClientSecret)
    .update(`${header}.${payload}`)
    .digest();

  const signature = `${header}.${payload}.${base64UrlEncode(signatureHmac)}`;

  if (sessionId && /^[a-zA-Z0-9_-]{1,128}$/.test(sessionId) && !isBatchTeacher && !callerIsAdmin) {
    await db
      .doc(`live_sessions/${sessionId}`)
      .update({
        attendeeUids: FieldValue.arrayUnion(request.auth.uid),
        updatedAt: FieldValue.serverTimestamp(),
      })
      .catch(() => {});
  }

  return {
    signature,
    sdkKey: zoomClientKey,
    meetingNumber: String(meetingNumber),
    role: resolvedRole,
  };
});

async function isAuthorizedFeePayer(
  uid: string,
  email: string | undefined,
  emailVerified: boolean | undefined,
  fee: { studentUid: string; parentUid?: string; linkedParentUids?: string[] }
): Promise<boolean> {
  if (await isCallerAdmin(uid, email, emailVerified)) return true;
  if (fee.studentUid === uid || fee.parentUid === uid) return true;
  if (Array.isArray(fee.linkedParentUids) && fee.linkedParentUids.includes(uid)) return true;

  const studentSnap = await db.doc(`users/${fee.studentUid}`).get();
  if (studentSnap.exists) {
    const stuData = studentSnap.data() as { linkedParentUids?: string[] } | undefined;
    if (Array.isArray(stuData?.linkedParentUids) && stuData.linkedParentUids.includes(uid)) {
      return true;
    }
  }

  const callerSnap = await db.doc(`users/${uid}`).get();
  if (callerSnap.exists) {
    const callerData = callerSnap.data() as { linkedStudentIds?: string[] } | undefined;
    if (Array.isArray(callerData?.linkedStudentIds) && callerData.linkedStudentIds.includes(fee.studentUid)) {
      return true;
    }
  }

  return false;
}

/**
 * Callable Function: createRazorpayFeeOrder (region: asia-south1)
 * Creates a Razorpay order server-side using the authoritative fee invoice in Firestore.
 */
export const createRazorpayFeeOrder = onCall({ region: REGION, cors: true }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required to initiate payment.');
  }

  const razorpayKeyId = process.env.RAZORPAY_KEY_ID?.trim();
  const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

  if (!razorpayKeyId || !razorpayKeySecret) {
    throw new HttpsError(
      'failed-precondition',
      'INTEGRATION_NOT_CONFIGURED: RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set in Firebase Cloud Functions (asia-south1).'
    );
  }

  const { feeId } = (request.data || {}) as { feeId?: string };
  if (!feeId || !/^[a-zA-Z0-9_-]{1,128}$/.test(String(feeId))) {
    throw new HttpsError('invalid-argument', 'A valid feeId is required.');
  }

  const feeRef = db.doc(`fee_records/${feeId}`);
  const feeSnap = await feeRef.get();
  if (!feeSnap.exists) {
    throw new HttpsError('not-found', 'Fee invoice record not found.');
  }

  const fee = feeSnap.data() as {
    studentUid: string;
    parentUid?: string;
    linkedParentUids?: string[];
    studentName: string;
    courseTitle: string;
    billingMonth: string;
    totalAmountInr: number;
    paidAmountInr: number;
    status: string;
  };

  const authorized = await isAuthorizedFeePayer(
    request.auth.uid,
    request.auth.token.email,
    request.auth.token.email_verified,
    fee
  );
  if (!authorized) {
    throw new HttpsError('permission-denied', 'You are not authorized to pay this fee invoice.');
  }

  if (fee.status === 'paid' || fee.status === 'verified' || fee.status === 'refunded') {
    throw new HttpsError('failed-precondition', `This fee invoice is already ${fee.status}.`);
  }

  const dueAmountInr = Math.max(0, Number(fee.totalAmountInr) - Number(fee.paidAmountInr || 0));
  if (dueAmountInr <= 0) {
    throw new HttpsError('failed-precondition', 'No payable balance remains on this invoice.');
  }

  const amountPaise = Math.round(dueAmountInr * 100);
  const authHeader = Buffer.from(`${razorpayKeyId}:${razorpayKeySecret}`).toString('base64');

  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt: `DQA_${feeId.slice(0, 32)}`,
      notes: {
        feeId,
        studentUid: fee.studentUid,
        payerUid: request.auth.uid,
      },
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new HttpsError('internal', `Razorpay order creation failed: ${errText}`);
  }

  const order = (await response.json()) as { id: string; amount: number; currency: string };

  await feeRef.update({
    razorpayOrderId: order.id,
    updatedAt: FieldValue.serverTimestamp(),
  });

  return {
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId: razorpayKeyId,
    description: `${fee.courseTitle} — ${fee.billingMonth} (${fee.studentName})`,
  };
});

/**
 * Callable Function: verifyRazorpayFeePayment (region: asia-south1)
 * Verifies Razorpay HMAC signature, caller authorization, order binding, and payment status before updating fee_records.
 */
export const verifyRazorpayFeePayment = onCall({ region: REGION, cors: true }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required to verify payment.');
  }

  const razorpayKeyId = process.env.RAZORPAY_KEY_ID?.trim();
  const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

  if (!razorpayKeyId || !razorpayKeySecret) {
    throw new HttpsError(
      'failed-precondition',
      'INTEGRATION_NOT_CONFIGURED: RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set in Firebase Cloud Functions (asia-south1).'
    );
  }

  const { feeId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = (request.data || {}) as {
    feeId?: string;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    razorpaySignature?: string;
  };

  if (
    !feeId ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(String(feeId)) ||
    !razorpayOrderId ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(String(razorpayOrderId)) ||
    !razorpayPaymentId ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(String(razorpayPaymentId)) ||
    !razorpaySignature ||
    !/^[a-fA-F0-9]{32,256}$/.test(String(razorpaySignature))
  ) {
    throw new HttpsError('invalid-argument', 'Missing or malformed payment verification parameters.');
  }

  const expectedSignature = crypto
    .createHmac('sha256', razorpayKeySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const sigBuf = Buffer.from(razorpaySignature.toLowerCase(), 'utf8');
  const expBuf = Buffer.from(expectedSignature.toLowerCase(), 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    const failedAuditId = `audit_fee_fail_${Date.now()}`;
    await db
      .doc(`audit_logs/${failedAuditId}`)
      .set({
        id: failedAuditId,
        actorUid: request.auth.uid,
        actorEmail: request.auth.token.email || '',
        actorRole: 'payer',
        action: 'RAZORPAY_SIGNATURE_VERIFICATION_FAILED',
        targetType: 'fee_records',
        targetId: feeId,
        summary: `Rejected invalid Razorpay signature for order ${razorpayOrderId} / payment ${razorpayPaymentId}`,
        createdAt: FieldValue.serverTimestamp(),
      })
      .catch(() => {});
    throw new HttpsError('permission-denied', 'Invalid Razorpay payment signature.');
  }

  const feeRef = db.doc(`fee_records/${feeId}`);
  const preSnap = await feeRef.get();
  if (!preSnap.exists) {
    throw new HttpsError('not-found', 'Fee invoice not found.');
  }
  const preFee = preSnap.data() as {
    studentUid: string;
    parentUid?: string;
    linkedParentUids?: string[];
    razorpayOrderId?: string;
    totalAmountInr: number;
    paidAmountInr?: number;
  };

  const authorized = await isAuthorizedFeePayer(
    request.auth.uid,
    request.auth.token.email,
    request.auth.token.email_verified,
    preFee
  );
  if (!authorized) {
    throw new HttpsError('permission-denied', 'You are not authorized to settle this fee invoice.');
  }

  if (!preFee.razorpayOrderId || preFee.razorpayOrderId !== razorpayOrderId) {
    throw new HttpsError('permission-denied', 'Razorpay order ID does not match the active invoice order.');
  }

  // Verify live payment status directly with Razorpay API
  const authHeader = Buffer.from(`${razorpayKeyId}:${razorpayKeySecret}`).toString('base64');
  const paymentRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`, {
    headers: { Authorization: `Basic ${authHeader}` },
    signal: AbortSignal.timeout(15000),
  });
  if (!paymentRes.ok) {
    throw new HttpsError('failed-precondition', 'Unable to verify payment status with Razorpay.');
  }
  const paymentObj = (await paymentRes.json()) as {
    status?: string;
    order_id?: string;
    amount?: number;
    currency?: string;
    notes?: { feeId?: string };
  };
  if (
    paymentObj.order_id !== razorpayOrderId ||
    !['captured', 'authorized'].includes(String(paymentObj.status || '')) ||
    (paymentObj.currency && paymentObj.currency !== 'INR') ||
    (paymentObj.notes?.feeId && paymentObj.notes.feeId !== feeId)
  ) {
    throw new HttpsError('failed-precondition', 'Razorpay payment is not captured or authorized for this invoice.');
  }

  const result = await db.runTransaction(async (tx) => {
    const feeSnap = await tx.get(feeRef);
    if (!feeSnap.exists) {
      throw new HttpsError('not-found', 'Fee invoice not found.');
    }
    const fee = feeSnap.data() as {
      studentUid: string;
      parentUid?: string;
      linkedParentUids?: string[];
      studentName: string;
      courseTitle: string;
      billingMonth: string;
      totalAmountInr: number;
      paidAmountInr?: number;
      status: string;
      razorpayOrderId?: string;
      razorpayPaymentId?: string;
      receiptNumber?: string;
    };

    if ((fee.status === 'paid' || fee.status === 'verified') && fee.razorpayPaymentId === razorpayPaymentId) {
      return { alreadyProcessed: true, receiptNumber: fee.receiptNumber || '' };
    }
    if (fee.status === 'paid' || fee.status === 'verified' || fee.status === 'refunded') {
      throw new HttpsError('already-exists', `Duplicate payment blocked: invoice is already ${fee.status}.`);
    }
    if (!fee.razorpayOrderId || fee.razorpayOrderId !== razorpayOrderId) {
      throw new HttpsError('permission-denied', 'Razorpay order ID mismatch detected during settlement.');
    }

    const expectedDuePaise = Math.round(
      Math.max(0, Number(fee.totalAmountInr) - Number(fee.paidAmountInr || 0)) * 100
    );
    if (Number(paymentObj.amount || 0) < expectedDuePaise) {
      throw new HttpsError(
        'failed-precondition',
        'Verified Razorpay payment amount is less than the invoice balance due.'
      );
    }

    const receiptNumber = `DQA-RCPT-${Date.now().toString().slice(-6)}`;
    tx.update(feeRef, {
      paidAmountInr: fee.totalAmountInr,
      status: 'paid',
      paymentMethod: 'razorpay',
      razorpayOrderId,
      razorpayPaymentId,
      receiptNumber,
      paidAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const recipientSet = new Set<string>([fee.studentUid]);
    if (fee.parentUid) recipientSet.add(fee.parentUid);
    if (Array.isArray(fee.linkedParentUids)) {
      fee.linkedParentUids.forEach((pUid) => {
        if (pUid) recipientSet.add(pUid);
      });
    }
    if (request.auth?.uid) recipientSet.add(request.auth.uid);

    const nowTs = Date.now();
    Array.from(recipientSet).forEach((targetUid, idx) => {
      const notifId = `notif_fee_${nowTs}_${idx}`;
      tx.set(db.doc(`notifications/${notifId}`), {
        id: notifId,
        targetUid,
        title: 'Fee Payment Verified',
        message: `Payment of INR ${fee.totalAmountInr} for ${fee.studentName} — ${fee.billingMonth} (${fee.courseTitle}) confirmed. Receipt #${receiptNumber}.`,
        category: 'fee',
        isRead: false,
        linkTab: 'fees',
        createdAt: FieldValue.serverTimestamp(),
      });
    });

    const auditId = `audit_fee_${nowTs}`;
    tx.set(db.doc(`audit_logs/${auditId}`), {
      id: auditId,
      actorUid: request.auth!.uid,
      actorEmail: request.auth!.token.email || '',
      actorRole: request.auth!.uid === fee.studentUid ? 'student' : 'parent',
      action: 'RAZORPAY_PAYMENT_VERIFIED',
      targetType: 'fee_records',
      targetId: feeId,
      summary: `Verified Razorpay payment ${razorpayPaymentId} for ${fee.studentName} (${receiptNumber})`,
      createdAt: FieldValue.serverTimestamp(),
    });

    return { alreadyProcessed: false, receiptNumber };
  });

  return { verified: true, feeId, receiptNumber: result.receiptNumber };
});

/**
 * HTTP Function: zoomWebhook (region: asia-south1)
 * Verifies Zoom HMAC-SHA256 webhook signatures and updates matching live_sessions documents directly in Firestore.
 */
export const zoomWebhook = onRequest({ region: REGION, cors: false }, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const secretToken = process.env.ZOOM_WEBHOOK_SECRET_TOKEN?.trim();
  if (!secretToken) {
    res.status(412).json({ error: 'ZOOM_WEBHOOK_SECRET_TOKEN is not configured.' });
    return;
  }

  const body = (req.body || {}) as {
    event?: string;
    payload?: {
      plainToken?: string;
      object?: {
        id?: number | string;
        uuid?: string;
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
    };
  };

  if (body.event === 'endpoint.url_validation' && body.payload?.plainToken) {
    const encryptedToken = crypto
      .createHmac('sha256', secretToken)
      .update(body.payload.plainToken)
      .digest('hex');
    res.json({ plainToken: body.payload.plainToken, encryptedToken });
    return;
  }

  const timestamp = String(req.headers['x-zm-request-timestamp'] || '');
  const signature = String(req.headers['x-zm-signature'] || '');
  const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(body);
  if (!timestamp || !signature) {
    res.status(401).json({ error: 'Missing Zoom signature headers.' });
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

  const meetingObj = body.payload?.object;
  const meetingId = meetingObj?.id ? String(meetingObj.id) : '';
  if (meetingId) {
    const sessSnap = await db
      .collection('live_sessions')
      .where('zoomMeetingNumber', '==', meetingId)
      .get();

    for (const docSnap of sessSnap.docs) {
      if (body.event === 'meeting.ended') {
        await docSnap.ref.update({
          status: 'completed',
          recordingStatus: docSnap.get('recordingStatus') || 'processing',
          endedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else if (body.event === 'recording.completed') {
        const files = (meetingObj?.recording_files || [])
          .filter((f) => !f.status || f.status === 'completed')
          .map((f) => ({
            id: String(f.id || `rec-${Date.now()}`),
            fileType: String(f.file_type || 'MP4'),
            ...(f.play_url ? { playUrl: String(f.play_url) } : {}),
            ...(f.download_url ? { downloadUrl: String(f.download_url) } : {}),
            ...(f.recording_start ? { recordingStart: String(f.recording_start) } : {}),
            ...(f.recording_end ? { recordingEnd: String(f.recording_end) } : {}),
          }))
          .filter((f) => Boolean(f.playUrl || f.downloadUrl));
        const primaryUrl = String(
          meetingObj?.share_url || files.find((f) => f.fileType === 'MP4')?.playUrl || files[0]?.playUrl || ''
        );
        if (primaryUrl || files.length > 0) {
          await docSnap.ref.update({
            recordingStatus: 'completed',
            recordingUrl: primaryUrl,
            recordingFiles: files,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }
    }
  }

  res.json({ received: true });
});
