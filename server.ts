import 'dotenv/config';
import { Buffer } from 'node:buffer';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import process from 'node:process';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { type DecodedIdToken, getAuth } from 'firebase-admin/auth';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;

if (!firebaseConfig.projectId || firebaseConfig.projectId === 'remixed-project-id') {
  throw new Error('Firebase projectId is missing in firebase-applet-config.json.');
}

const adminApp =
  getApps().length > 0
    ? getApp()
    : initializeApp({
        projectId: firebaseConfig.projectId,
      });

const adminAuth = getAuth(adminApp);
const FIRESTORE_DB_ID = firebaseConfig.firestoreDatabaseId || '(default)';
const BOOTSTRAP_ADMIN_EMAIL = 'chaudharyofficial059@gmail.com';
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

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

async function isCallerAdmin(user: DecodedIdToken, idToken: string): Promise<boolean> {
  if (user.email_verified && user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) {
    return true;
  }
  const adminSnap = await firestoreGetDoc(`admins/${encodeURIComponent(user.uid)}`, idToken);
  return adminSnap.exists;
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
  recordingStatus?: 'none' | 'processing' | 'completed';
  recordingUrl?: string;
  recordingFiles?: CachedRecordingFile[];
  updatedAtIso: string;
}

const zoomWebhookCache = new Map<string, ZoomWebhookState>();
let cachedZoomS2SToken: { token: string; expiresAt: number } | null = null;

function isZoomS2SConfigured(): boolean {
  return Boolean(
    process.env.ZOOM_ACCOUNT_ID?.trim() &&
      process.env.ZOOM_S2S_CLIENT_ID?.trim() &&
      process.env.ZOOM_S2S_CLIENT_SECRET?.trim()
  );
}

async function getZoomS2SAccessToken(): Promise<string> {
  const accountId = process.env.ZOOM_ACCOUNT_ID?.trim();
  const clientId = process.env.ZOOM_S2S_CLIENT_ID?.trim();
  const clientSecret = process.env.ZOOM_S2S_CLIENT_SECRET?.trim();
  if (!accountId || !clientId || !clientSecret) {
    throw new Error(
      'INTEGRATION_NOT_CONFIGURED: ZOOM_ACCOUNT_ID, ZOOM_S2S_CLIENT_ID, and ZOOM_S2S_CLIENT_SECRET must be configured in server Secrets to manage Zoom meetings & cloud recordings via API.'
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
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = buf.toString('utf8');
      },
    })
  );

  // 1. Integration Configuration Status (returns booleans only, never secret values)
  app.get('/api/integrations/status', requireFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const zoomKey = Boolean(process.env.ZOOM_CLIENT_KEY?.trim());
    const zoomSecret = Boolean(process.env.ZOOM_CLIENT_SECRET?.trim());
    const zoomAccountId = Boolean(process.env.ZOOM_ACCOUNT_ID?.trim());
    const zoomS2SId = Boolean(process.env.ZOOM_S2S_CLIENT_ID?.trim());
    const zoomS2SSecret = Boolean(process.env.ZOOM_S2S_CLIENT_SECRET?.trim());
    const zoomWebhook = Boolean(process.env.ZOOM_WEBHOOK_SECRET_TOKEN?.trim());
    const razorpayKey = Boolean(process.env.RAZORPAY_KEY_ID?.trim());
    const razorpaySecret = Boolean(process.env.RAZORPAY_KEY_SECRET?.trim());
    res.json({
      zoomConfigured: zoomKey && zoomSecret,
      zoomKeyPresent: zoomKey,
      zoomSecretPresent: zoomSecret,
      zoomApiConfigured: zoomAccountId && zoomS2SId && zoomS2SSecret,
      zoomS2SAccountPresent: zoomAccountId,
      zoomS2SClientIdPresent: zoomS2SId,
      zoomS2SClientSecretPresent: zoomS2SSecret,
      zoomWebhookConfigured: zoomWebhook,
      razorpayConfigured: razorpayKey && razorpaySecret,
      razorpayKeyPresent: razorpayKey,
      razorpaySecretPresent: razorpaySecret,
      uid: req.authUser?.uid || null,
    });
  });

  // 2a. Zoom Server-to-Server OAuth Meeting Creation (with Cloud Recording enabled)
  app.post('/api/zoom/meetings', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (!isZoomS2SConfigured()) {
      res.status(412).json({
        code: 'failed-precondition',
        error:
          'INTEGRATION_NOT_CONFIGURED: ZOOM_ACCOUNT_ID, ZOOM_S2S_CLIENT_ID, and ZOOM_S2S_CLIENT_SECRET must be configured in server Secrets to create Zoom API meetings.',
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

      const zoomRes = await fetch('https://api.zoom.us/v2/users/me/meetings', {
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
          settings: {
            host_video: true,
            participant_video: true,
            join_before_host: true,
            mute_upon_entry: true,
            waiting_room: false,
            auto_recording: 'cloud',
          },
        }),
        signal: AbortSignal.timeout(15000),
      });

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
        meetingNumber: String(meeting.id),
        zoomUuid: String(meeting.uuid || ''),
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
      if (cached && cached.recordingStatus === 'completed' && cached.recordingFiles?.length) {
        res.json({
          meetingId,
          recordingStatus: 'completed',
          recordingUrl: cached.recordingUrl || cached.recordingFiles[0]?.playUrl || '',
          recordingFiles: cached.recordingFiles,
          participants: cached.participants,
        });
        return;
      }

      if (!isZoomS2SConfigured()) {
        res.json({
          meetingId,
          recordingStatus: cached?.recordingStatus || 'none',
          recordingUrl: cached?.recordingUrl || '',
          recordingFiles: cached?.recordingFiles || [],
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
            recordingStatus: cached?.ended ? 'processing' : 'none',
            recordingUrl: '',
            recordingFiles: [],
            apiConfigured: true,
          });
          return;
        }
        if (!recRes.ok) {
          res.json({
            meetingId,
            recordingStatus: 'processing',
            recordingUrl: '',
            recordingFiles: [],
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
            fileType: String(f.file_type || 'MP4'),
            playUrl: f.play_url ? String(f.play_url) : undefined,
            downloadUrl: f.download_url ? String(f.download_url) : undefined,
            recordingStart: f.recording_start ? String(f.recording_start) : undefined,
            recordingEnd: f.recording_end ? String(f.recording_end) : undefined,
          }))
          .filter((f) => Boolean(f.playUrl || f.downloadUrl));

        const primaryUrl = String(
          recJson.share_url ||
            completedFiles.find((f) => f.fileType === 'MP4')?.playUrl ||
            completedFiles[0]?.playUrl ||
            ''
        );

        res.json({
          meetingId,
          recordingStatus: completedFiles.length > 0 || primaryUrl ? 'completed' : 'processing',
          recordingUrl: primaryUrl,
          recordingFiles: completedFiles,
          apiConfigured: true,
        });
      } catch {
        res.json({
          meetingId,
          recordingStatus: cached?.recordingStatus || 'none',
          recordingUrl: cached?.recordingUrl || '',
          recordingFiles: cached?.recordingFiles || [],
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
            fileType: String(f.file_type || 'MP4'),
            playUrl: f.play_url ? String(f.play_url) : undefined,
            downloadUrl: f.download_url ? String(f.download_url) : undefined,
            recordingStart: f.recording_start ? String(f.recording_start) : undefined,
            recordingEnd: f.recording_end ? String(f.recording_end) : undefined,
          }))
          .filter((f) => Boolean(f.playUrl || f.downloadUrl));
        const primaryUrl = String(
          obj?.share_url || files.find((f) => f.fileType === 'MP4')?.playUrl || files[0]?.playUrl || ''
        );
        if (primaryUrl || files.length > 0) {
          prev.recordingStatus = 'completed';
          prev.recordingUrl = primaryUrl;
          prev.recordingFiles = files;
        }
      }
      prev.updatedAtIso = new Date().toISOString();
      zoomWebhookCache.set(meetingId, prev);
    }

    res.json({ received: true });
  });

  // 2e. Zoom Meeting SDK Signature Generator (Strict Batch, TargetStudent, Parent & Session-Status Enforcement)
  app.post('/api/zoom/signature', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const zoomClientKey = process.env.ZOOM_CLIENT_KEY?.trim();
    const zoomClientSecret = process.env.ZOOM_CLIENT_SECRET?.trim();
    if (!zoomClientKey || !zoomClientSecret) {
      res.status(412).json({
        code: 'failed-precondition',
        error:
          'INTEGRATION_NOT_CONFIGURED: ZOOM_CLIENT_KEY and ZOOM_CLIENT_SECRET must be set in server environment secrets.',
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

    const batchSnap = await firestoreGetDoc(`batches/${encodeURIComponent(batchId)}`, idToken);
    if (!batchSnap.exists && !callerIsAdmin) {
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

    const isBatchTeacher = batchTeacherUid === user.uid;
    let isBatchStudent = batchStudents.includes(user.uid);
    let isAuthorizedParent = batchParents.includes(user.uid);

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
        if (String(userSnap.data.role || '') === 'parent' && linkedKids.some((kid) => batchStudents.includes(kid))) {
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

    if (sessionId) {
      const sessSnap = await firestoreGetDoc(`live_sessions/${encodeURIComponent(sessionId)}`, idToken);
      if (sessSnap.exists && sessSnap.data) {
        const sessStatus = String(sessSnap.data.status || '');
        if (sessStatus === 'cancelled' || sessStatus === 'completed') {
          res.status(403).json({
            error: `This live class has been ${sessStatus} and cannot be joined.`,
          });
          return;
        }
        const sessBatchId = String(sessSnap.data.batchId || '');
        if (sessBatchId && sessBatchId !== batchId) {
          res.status(403).json({ error: 'Session does not belong to the requested batch.' });
          return;
        }
        const targetStudents = Array.isArray(sessSnap.data.targetStudentUids)
          ? (sessSnap.data.targetStudentUids as unknown[]).map(String).filter(Boolean)
          : [];
        const sessParents = Array.isArray(sessSnap.data.linkedParentUids)
          ? (sessSnap.data.linkedParentUids as unknown[]).map(String).filter(Boolean)
          : [];

        if (targetStudents.length > 0 && !callerIsAdmin && !isBatchTeacher) {
          const isTargetedStudent = targetStudents.includes(user.uid);
          let isTargetedParent = sessParents.includes(user.uid);
          if (!isTargetedParent && isAuthorizedParent) {
            const parentSnap = await firestoreGetDoc(`users/${encodeURIComponent(user.uid)}`, idToken);
            const kids = Array.isArray(parentSnap.data?.linkedStudentIds)
              ? (parentSnap.data?.linkedStudentIds as unknown[]).map(String)
              : [];
            isTargetedParent = kids.some((k) => targetStudents.includes(k));
          }
          if (!isTargetedStudent && !isTargetedParent) {
            res.status(403).json({ error: 'This live session is scheduled for specific selected students only.' });
            return;
          }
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

  // 3. Razorpay Fee Order Creation
  app.post('/api/razorpay/order', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const razorpayKeyId = process.env.RAZORPAY_KEY_ID?.trim();
    const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
    if (!razorpayKeyId || !razorpayKeySecret) {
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
    if (dueInr <= 0) {
      res.status(400).json({ error: 'No payable balance remains on this invoice.' });
      return;
    }

    const authHeader = Buffer.from(`${razorpayKeyId}:${razorpayKeySecret}`).toString('base64');
    const orderRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: Math.round(dueInr * 100),
        currency: 'INR',
        receipt: `DQA_${feeId.slice(0, 32)}`,
        notes: {
          feeId,
          studentUid: String(fee.studentUid || ''),
          payerUid: user.uid,
        },
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!orderRes.ok) {
      const errText = await orderRes.text();
      res.status(502).json({ error: `Razorpay order creation failed: ${errText}` });
      return;
    }

    const order = (await orderRes.json()) as { id: string; amount: number; currency: string };
    res.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: razorpayKeyId,
      description: `${String(fee.courseTitle || 'Quran Course')} — ${String(fee.billingMonth || '')} (${String(
        fee.studentName || 'Student'
      )})`,
    });
  });

  // 4. Razorpay Signature & Payment Status Verification
  app.post('/api/razorpay/verify', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const razorpayKeyId = process.env.RAZORPAY_KEY_ID?.trim();
    const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
    if (!razorpayKeyId || !razorpayKeySecret) {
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

    const expectedSig = crypto
      .createHmac('sha256', razorpayKeySecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    const sigBuf = Buffer.from(razorpaySignature.toLowerCase(), 'utf8');
    const expBuf = Buffer.from(expectedSig.toLowerCase(), 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(403).json({ error: 'Invalid Razorpay payment signature.' });
      return;
    }

    const user = req.authUser!;
    const idToken = req.idToken!;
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

    const authHeader = Buffer.from(`${razorpayKeyId}:${razorpayKeySecret}`).toString('base64');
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
    };

    const expectedDuePaise = Math.round(
      Math.max(0, Number(fee.totalAmountInr || 0) - Number(fee.paidAmountInr || 0)) * 100
    );

    if (
      payObj.order_id !== razorpayOrderId ||
      !['captured', 'authorized'].includes(String(payObj.status || '')) ||
      (payObj.currency && payObj.currency !== 'INR') ||
      (payObj.notes?.feeId && payObj.notes.feeId !== feeId) ||
      Number(payObj.amount || 0) < expectedDuePaise
    ) {
      res.status(400).json({ error: 'Razorpay payment is not captured or amount does not match invoice.' });
      return;
    }

    const receiptNumber = `DQA-RCPT-${Date.now().toString().slice(-6)}`;

    // Attempt Firestore settlement if caller is Admin (non-admin requires deployed Cloud Function verifyRazorpayFeePayment)
    let serverSettled = false;
    if (await isCallerAdmin(user, idToken)) {
      const nowIso = new Date().toISOString();
      const patchUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        firebaseConfig.projectId
      )}/databases/${encodeURIComponent(FIRESTORE_DB_ID)}/documents/fee_records/${encodeURIComponent(
        feeId
      )}?updateMask.fieldPaths=paidAmountInr&updateMask.fieldPaths=status&updateMask.fieldPaths=paymentMethod&updateMask.fieldPaths=razorpayOrderId&updateMask.fieldPaths=razorpayPaymentId&updateMask.fieldPaths=receiptNumber&updateMask.fieldPaths=paidAt&updateMask.fieldPaths=updatedAt`;

      const patchRes = await fetch(patchUrl, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: {
            paidAmountInr: { doubleValue: Number(fee.totalAmountInr || 0) },
            status: { stringValue: 'paid' },
            paymentMethod: { stringValue: 'razorpay' },
            razorpayOrderId: { stringValue: razorpayOrderId },
            razorpayPaymentId: { stringValue: razorpayPaymentId },
            receiptNumber: { stringValue: receiptNumber },
            paidAt: { timestampValue: nowIso },
            updatedAt: { timestampValue: nowIso },
          },
        }),
        signal: AbortSignal.timeout(10000),
      });
      serverSettled = patchRes.ok;
    }

    res.json({
      verified: true,
      feeId,
      receiptNumber,
      serverSettled,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`DARUL QURAN ACADEMY server running on http://0.0.0.0:${port}`);
  });
}

void startServer();
