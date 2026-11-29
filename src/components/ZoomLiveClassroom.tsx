import { useEffect, useRef, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import type ZoomMtgEmbedded from '@zoom/meetingsdk/embedded';
import { AlertCircle, KeyRound, LogOut, RefreshCw, ShieldCheck, Terminal, Video } from 'lucide-react';
import { FUNCTIONS_REGION, auth, functions } from '../firebase';
import { MadrasaLiveSession, MadrasaUser } from '../types/madrasa';

interface ZoomSignatureResponse {
  signature: string;
  sdkKey?: string;
  meetingNumber: string;
  role: number;
}

interface ZoomLiveClassroomProps {
  session: MadrasaLiveSession;
  currentUser: MadrasaUser;
  canHost: boolean;
  theme?: 'navy' | 'emerald';
  onJoined?: (session: MadrasaLiveSession) => void;
}

export function ZoomLiveClassroom({
  session,
  currentUser,
  canHost,
  theme = 'navy',
  onJoined,
}: ZoomLiveClassroomProps) {
  const zoomRootRef = useRef<HTMLDivElement | null>(null);
  const clientRef = useRef<ReturnType<typeof ZoomMtgEmbedded.createClient> | null>(null);

  const [stageState, setStageState] = useState<
    'idle' | 'connecting' | 'connected' | 'integration_notice' | 'error'
  >('idle');
  const [passcode, setPasscode] = useState(session.zoomPasscode || '');
  const [joinAsHost, setJoinAsHost] = useState(canHost);
  const [noticeDetail, setNoticeDetail] = useState<{ code: string; message: string } | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [zoomServerReady, setZoomServerReady] = useState<boolean | null>(null);

  const primaryBtnClass =
    theme === 'emerald'
      ? 'bg-[#064E3B] hover:bg-[#065F46]'
      : 'bg-[#0F2547] hover:bg-[#163668]';

  useEffect(() => {
    setStageState('idle');
    setNoticeDetail(null);
    setErrorMessage('');
    setPasscode(session.zoomPasscode || '');
  }, [session.id, session.zoomPasscode]);

  useEffect(() => {
    let active = true;
    const checkStatus = async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) return;
        const res = await fetch('/api/integrations/status', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = (await res.json()) as { zoomConfigured?: boolean };
          if (active) setZoomServerReady(Boolean(data.zoomConfigured));
        }
      } catch {
        // Ignore if running without Express backend
      }
    };
    void checkStatus();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (clientRef.current) {
        try {
          void clientRef.current.leaveMeeting();
        } catch {
          // ignore
        }
        clientRef.current = null;
      }
    };
  }, []);

  const handleLeave = async () => {
    if (clientRef.current) {
      try {
        await clientRef.current.leaveMeeting();
      } catch {
        // ignore
      }
      clientRef.current = null;
    }
    setStageState('idle');
  };

  const fetchSignatureFromServerOrFunction = async (): Promise<ZoomSignatureResponse> => {
    const requestedRole = canHost && joinAsHost ? 1 : 0;
    const token = await auth.currentUser?.getIdToken();

    if (token) {
      try {
        const apiRes = await fetch('/api/zoom/signature', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            meetingNumber: session.zoomMeetingNumber,
            batchId: session.batchId,
            sessionId: session.id,
            role: requestedRole,
          }),
        });
        const json = (await apiRes.json().catch(() => ({}))) as {
          signature?: string;
          sdkKey?: string;
          meetingNumber?: string;
          role?: number;
          code?: string;
          error?: string;
        };

        if (apiRes.ok && json.signature) {
          return {
            signature: json.signature,
            sdkKey: json.sdkKey,
            meetingNumber: json.meetingNumber || session.zoomMeetingNumber,
            role: typeof json.role === 'number' ? json.role : requestedRole,
          };
        }
        if (apiRes.status === 412 || json.code === 'failed-precondition') {
          throw new Error(json.error || 'INTEGRATION_NOT_CONFIGURED: Zoom SDK credentials missing on server.');
        }
        if (apiRes.status === 403 || apiRes.status === 400 || apiRes.status === 401) {
          throw new Error(json.error || 'Not authorized to join this live class.');
        }
      } catch (apiErr) {
        const msg = apiErr instanceof Error ? apiErr.message : '';
        if (
          msg.includes('INTEGRATION_NOT_CONFIGURED') ||
          msg.includes('Not authorized') ||
          msg.includes('not enrolled') ||
          msg.includes('authorized') ||
          msg.includes('meeting number')
        ) {
          throw apiErr;
        }
      }
    }

    const generateZoomSignature = httpsCallable<
      { meetingNumber: string; batchId: string; sessionId: string; role: number },
      ZoomSignatureResponse
    >(functions, 'generateZoomSignature');

    const result = await generateZoomSignature({
      meetingNumber: session.zoomMeetingNumber,
      batchId: session.batchId,
      sessionId: session.id,
      role: requestedRole,
    });
    return result.data;
  };

  const handleJoin = async () => {
    setStageState('connecting');
    setNoticeDetail(null);
    setErrorMessage('');

    try {
      // Allow React to paint the visible Zoom root container before initializing the embedded SDK
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

      const { signature, meetingNumber } = await fetchSignatureFromServerOrFunction();
      if (!signature) {
        throw new Error('INTEGRATION_NOT_CONFIGURED: Signature payload was empty.');
      }
      if (!zoomRootRef.current) {
        throw new Error('Zoom classroom container not mounted.');
      }

      if (clientRef.current) {
        try {
          await clientRef.current.leaveMeeting();
        } catch {
          // ignore previous session cleanup
        }
        clientRef.current = null;
      }

      const { default: ZoomMtgEmbeddedSdk } = await import('@zoom/meetingsdk/embedded');
      const client = ZoomMtgEmbeddedSdk.createClient();
      clientRef.current = client;

      const measuredWidth = zoomRootRef.current.clientWidth || 720;
      const viewWidth = Math.max(280, Math.min(820, measuredWidth - 16));

      await client.init({
        zoomAppRoot: zoomRootRef.current,
        language: 'en-US',
        patchJsMedia: true,
        leaveOnPageUnload: true,
        customize: {
          video: {
            isResizable: false,
            popper: {
              disableDraggable: true,
            },
            viewSizes: {
              default: {
                width: viewWidth,
                height: measuredWidth < 520 ? 320 : 440,
              },
            },
          },
        },
      });

      await client.join({
        signature,
        meetingNumber: meetingNumber || session.zoomMeetingNumber,
        password: passcode.trim(),
        userName: currentUser.displayName,
        userEmail: currentUser.email,
      });

      setStageState('connected');
      onJoined?.(session);
    } catch (error) {
      const errObj = error as {
        code?: string | number;
        errorCode?: string | number;
        type?: string;
        reason?: string;
        message?: string;
      };
      const code = String(errObj?.code || errObj?.errorCode || errObj?.type || 'unknown');
      const rawMsg =
        errObj?.reason ||
        errObj?.message ||
        (typeof error === 'string' ? error : 'Unable to connect to Zoom Meeting SDK.');
      const msg = String(rawMsg);
      const isConfigIssue =
        code.includes('failed-precondition') ||
        code.includes('not-found') ||
        code.includes('unavailable') ||
        code.includes('internal') ||
        msg.includes('INTEGRATION_NOT_CONFIGURED') ||
        msg.toLowerCase().includes('cors') ||
        msg.toLowerCase().includes('failed to fetch');

      if (isConfigIssue) {
        setNoticeDetail({ code, message: msg });
        setStageState('integration_notice');
      } else {
        setErrorMessage(`${msg}${code !== 'unknown' ? ` (${code})` : ''}`);
        setStageState('error');
      }
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs text-slate-500 mb-0.5 flex flex-wrap items-center gap-2">
            <span>
              {session.batchName} · {session.scheduledDate} at {session.scheduledTime} ·{' '}
              <span className="font-mono tabular-nums">{session.durationMinutes} min</span>
            </span>
            {session.status === 'live' && (
              <span className="px-2 py-0.5 text-[10px] font-bold uppercase bg-red-600 text-white rounded">
                LIVE NOW
              </span>
            )}
          </div>
          <h3 className="text-base font-bold text-slate-900 truncate">
            {session.title}
            {session.subjectName ? ` · ${session.subjectName}` : ''}
          </h3>
          {session.instructions && (
            <p className="text-xs text-slate-500 mt-0.5 truncate">{session.instructions}</p>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-mono tabular-nums text-slate-500">
            Meeting #{session.zoomMeetingNumber}
          </span>
          {stageState === 'connected' ? (
            <button
              type="button"
              onClick={() => void handleLeave()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Leave Class</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={stageState === 'connecting'}
              onClick={() => void handleJoin()}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white disabled:opacity-60 rounded-lg cursor-pointer ${primaryBtnClass}`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>
                {stageState === 'connecting'
                  ? 'Connecting...'
                  : canHost
                    ? 'Start / Join Live Zoom'
                    : 'Join Live Zoom Class'}
              </span>
            </button>
          )}
        </div>
      </div>

      {stageState !== 'connected' && (
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="text-slate-600">
            Ustadh / Ustadha: <strong className="text-slate-900">{session.teacherName}</strong>
          </div>
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 text-slate-600">
              <span>Passcode</span>
              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Optional"
                className="w-28 px-2.5 py-1 bg-white border border-slate-200 rounded-md text-xs"
              />
            </label>
            {canHost && (
              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={joinAsHost}
                  onChange={(e) => setJoinAsHost(e.target.checked)}
                />
                <span>Start as Host</span>
              </label>
            )}
          </div>
        </div>
      )}

      <div
        className={
          stageState === 'connected' || stageState === 'connecting'
            ? 'p-4 bg-slate-950 min-h-[500px] flex items-center justify-center relative'
            : 'hidden'
        }
      >
        <div ref={zoomRootRef} className="w-full min-h-[480px]" />
        {stageState === 'connecting' && (
          <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center p-10 text-center space-y-2 z-10">
            <div className="w-7 h-7 border-2 border-slate-600 border-t-amber-400 rounded-full animate-spin mx-auto" />
            <p className="text-xs font-medium text-white">
              Verifying batch authorization &amp; signing Zoom Meeting SDK JWT...
            </p>
          </div>
        )}
      </div>

      {stageState === 'idle' && (
        <div className="p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="max-w-xl">
            <h4 className="text-sm font-semibold text-slate-900 mb-1">
              Official Zoom Meeting SDK Stage
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              Signatures are generated securely on the server after verifying your batch enrollment.
              Zoom SDK secrets never leave the server.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium shrink-0">
            <ShieldCheck
              className={`w-4 h-4 ${
                zoomServerReady === false ? 'text-amber-600' : 'text-emerald-700'
              }`}
            />
            <span className={zoomServerReady === false ? 'text-amber-800' : 'text-emerald-700'}>
              {zoomServerReady === true
                ? 'Zoom Server SDK Configured'
                : zoomServerReady === false
                  ? 'Awaiting Server Zoom SDK Keys'
                  : 'Authorized Batch Check Active'}
            </span>
          </div>
        </div>
      )}

      {stageState === 'integration_notice' && noticeDetail && (
        <div className="p-6 bg-amber-50/70 space-y-3">
          <div className="flex items-center gap-2 text-amber-900 font-semibold text-sm">
            <KeyRound className="w-4 h-4" />
            <span>Zoom Meeting SDK Credentials Not Configured</span>
          </div>
          <p className="text-xs text-slate-700 leading-relaxed">
            Live classes are never faked. Configure{' '}
            <code className="font-mono bg-white px-1 py-0.5 rounded border border-amber-200">
              ZOOM_CLIENT_KEY
            </code>{' '}
            and{' '}
            <code className="font-mono bg-white px-1 py-0.5 rounded border border-amber-200">
              ZOOM_CLIENT_SECRET
            </code>{' '}
            in your server environment Secrets (or Firebase Cloud Functions{' '}
            <code className="font-mono">{FUNCTIONS_REGION}</code>).
          </p>
          <div className="bg-white border border-amber-200 rounded-lg p-3 text-[11px] font-mono text-slate-700 flex items-start gap-2">
            <Terminal className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            <span className="break-all">
              [{noticeDetail.code}] {noticeDetail.message}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleJoin()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Connection</span>
          </button>
        </div>
      )}

      {stageState === 'error' && (
        <div className="p-6 bg-red-50 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-700 shrink-0" />
          <div>
            <div className="text-sm font-semibold text-red-900 mb-1">Unable to Join Session</div>
            <p className="text-xs text-red-800 mb-3">{errorMessage}</p>
            <button
              type="button"
              onClick={() => void handleJoin()}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
            >
              Try Again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
