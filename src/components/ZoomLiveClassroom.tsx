import { useEffect, useMemo, useRef, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import {
  AlertCircle,
  Download,
  Eraser,
  ExternalLink,
  KeyRound,
  LogOut,
  Monitor,
  PenTool,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  Video,
} from 'lucide-react';
import { auth, functions } from '../firebase';
import {
  formatSessionDateTime,
  isPlaceholderZoomMeetingId,
  repairLiveSessionRoom,
} from '../services/madrasaService';
import { MadrasaLiveSession, MadrasaUser } from '../types/madrasa';
import { ClassRecorderPanel } from './ClassRecorderPanel';

interface ZoomSignatureResponse {
  signature: string;
  sdkKey?: string;
  meetingNumber: string;
  role: number;
}

interface ZoomJoinPayload {
  signature: string;
  meetingNumber: string;
  password: string;
  userName: string;
  userEmail: string;
  viewWidth: number;
  viewHeight: number;
}

interface ZoomLiveClassroomProps {
  session: MadrasaLiveSession;
  currentUser: MadrasaUser;
  canHost: boolean;
  theme?: 'navy' | 'emerald';
  onJoined?: (session: MadrasaLiveSession) => void;
  onSessionUpdated?: (session: MadrasaLiveSession) => void;
}

const ARABIC_TEACHING_STAMPS = [
  'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ',
  'أ ب ت ث ج ح خ',
  'د ذ ر ز س ش ص ض',
  'ط ظ ع غ ف ق ك ل',
  'م ن و هـ ي',
  'غُنَّة · إخفاء · إظهار · إدغام · إقلاب',
];

export function ZoomLiveClassroom({
  session,
  currentUser,
  canHost,
  theme = 'navy',
  onJoined,
  onSessionUpdated,
}: ZoomLiveClassroomProps) {
  const zoomContainerRef = useRef<HTMLDivElement | null>(null);
  const zoomIframeRef = useRef<HTMLIFrameElement | null>(null);
  const whiteboardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  const stageReadyRef = useRef(false);
  const pendingJoinRef = useRef<ZoomJoinPayload | null>(null);
  const joinTimeoutRef = useRef<number | null>(null);
  const sessionRef = useRef(session);
  const onJoinedRef = useRef(onJoined);
  sessionRef.current = session;
  onJoinedRef.current = onJoined;

  const [stageState, setStageState] = useState<
    'idle' | 'connecting' | 'connected' | 'integration_notice' | 'error'
  >('idle');
  const [iframeActive, setIframeActive] = useState(false);
  const [passcode, setPasscode] = useState(session.zoomPasscode || '');
  const [joinAsHost, setJoinAsHost] = useState(canHost);
  const [noticeDetail, setNoticeDetail] = useState<{ code: string; message: string } | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [repairingRoom, setRepairingRoom] = useState(false);
  const [zoomServerReady, setZoomServerReady] = useState<boolean | null>(null);

  // Interactive Teaching Whiteboard state
  const [showWhiteboard, setShowWhiteboard] = useState(false);
  const [wbColor, setWbColor] = useState<string>('#0F172A');
  const [wbTool, setWbTool] = useState<'pen' | 'eraser'>('pen');
  const [wbBrushSize, setWbBrushSize] = useState<number>(3);
  const [wbArabicNote, setWbArabicNote] = useState('');

  const primaryBtnClass =
    theme === 'emerald'
      ? 'bg-[#064E3B] hover:bg-[#065F46]'
      : 'bg-[#0F2547] hover:bg-[#163668]';

  const hasPlaceholderRoom = isPlaceholderZoomMeetingId(session.zoomMeetingNumber);

  const externalLaunchUrl = useMemo(() => {
    if (canHost && session.startUrl && /^https:\/\//i.test(session.startUrl)) {
      return session.startUrl;
    }
    if (session.joinUrl && /^https:\/\/.*zoom\.us\//i.test(session.joinUrl)) {
      return session.joinUrl;
    }
    if (session.meetingUrl && /^https:\/\/.*zoom\.us\//i.test(session.meetingUrl)) {
      return session.meetingUrl;
    }
    if (session.zoomMeetingNumber && !hasPlaceholderRoom) {
      return `https://zoom.us/j/${session.zoomMeetingNumber}${
        passcode.trim() ? `?pwd=${encodeURIComponent(passcode.trim())}` : ''
      }`;
    }
    return '';
  }, [
    canHost,
    session.startUrl,
    session.joinUrl,
    session.meetingUrl,
    session.zoomMeetingNumber,
    hasPlaceholderRoom,
    passcode,
  ]);

  const clearJoinTimeout = () => {
    if (joinTimeoutRef.current !== null) {
      window.clearTimeout(joinTimeoutRef.current);
      joinTimeoutRef.current = null;
    }
  };

  useEffect(() => {
    setStageState('idle');
    setIframeActive(false);
    stageReadyRef.current = false;
    pendingJoinRef.current = null;
    clearJoinTimeout();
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
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (zoomIframeRef.current && event.source !== zoomIframeRef.current.contentWindow) return;
      const data = event.data as { type?: string; code?: string; message?: string } | null;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'ZOOM_STAGE_READY') {
        stageReadyRef.current = true;
        if (pendingJoinRef.current && zoomIframeRef.current?.contentWindow) {
          zoomIframeRef.current.contentWindow.postMessage(
            { type: 'ZOOM_JOIN', payload: pendingJoinRef.current },
            window.location.origin
          );
          pendingJoinRef.current = null;
        }
      } else if (data.type === 'ZOOM_JOINED') {
        clearJoinTimeout();
        setStageState('connected');
        onJoinedRef.current?.(sessionRef.current);
      } else if (data.type === 'ZOOM_ERROR') {
        clearJoinTimeout();
        pendingJoinRef.current = null;
        setIframeActive(false);
        const code = String(data.code || 'unknown');
        const msg = String(data.message || 'Unable to connect to Zoom Meeting SDK.');
        const isConfigIssue =
          code.includes('failed-precondition') ||
          code.includes('SDK_LOAD_FAILED') ||
          msg.includes('INTEGRATION_NOT_CONFIGURED');
        if (isConfigIssue) {
          setNoticeDetail({ code, message: msg });
          setStageState('integration_notice');
        } else {
          setErrorMessage(`${msg}${code !== 'unknown' ? ` (${code})` : ''}`);
          setStageState('error');
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
    };
  }, []);

  useEffect(() => {
    return () => {
      clearJoinTimeout();
      if (zoomIframeRef.current?.contentWindow) {
        try {
          zoomIframeRef.current.contentWindow.postMessage(
            { type: 'ZOOM_LEAVE' },
            window.location.origin
          );
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Initialize crisp white teaching canvas background when opened
  useEffect(() => {
    if (!showWhiteboard) return;
    const canvas = whiteboardCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (!canvas.dataset.initialized) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      for (let y = 60; y < canvas.height; y += 60) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
      }
      canvas.dataset.initialized = 'true';
    }
  }, [showWhiteboard]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = whiteboardCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  };

  const handleBoardPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = whiteboardCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    lastPointRef.current = getCanvasPoint(e);
  };

  const handleBoardPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = whiteboardCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !lastPointRef.current) return;
    const next = getCanvasPoint(e);
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(next.x, next.y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (wbTool === 'eraser') {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(18, wbBrushSize * 4);
    } else {
      ctx.strokeStyle = wbColor;
      ctx.lineWidth = wbBrushSize;
    }
    ctx.stroke();
    lastPointRef.current = next;
  };

  const handleBoardPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
    try {
      whiteboardCanvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const clearWhiteboardCanvas = () => {
    const canvas = whiteboardCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    for (let y = 60; y < canvas.height; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }
  };

  const stampTextOnWhiteboard = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const canvas = whiteboardCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.save();
    ctx.fillStyle = wbColor === '#FFFFFF' ? '#0F172A' : wbColor;
    ctx.font = 'bold 28px "Amiri", "Traditional Arabic", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(clean, canvas.width / 2, 110 + Math.floor(Math.random() * 140));
    ctx.restore();
  };

  const downloadWhiteboardSnapshot = () => {
    const canvas = whiteboardCanvasRef.current;
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `whiteboard-${session.batchName.replace(/[^a-z0-9]/gi, '_')}.png`;
    a.click();
  };

  const handleLeave = async () => {
    clearJoinTimeout();
    pendingJoinRef.current = null;
    if (zoomIframeRef.current?.contentWindow) {
      try {
        zoomIframeRef.current.contentWindow.postMessage(
          { type: 'ZOOM_LEAVE' },
          window.location.origin
        );
      } catch {
        // ignore
      }
    }
    setIframeActive(false);
    stageReadyRef.current = false;
    setStageState('idle');
  };

  const fetchSignatureFromServerOrFunction = async (
    targetSession: MadrasaLiveSession
  ): Promise<ZoomSignatureResponse> => {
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
            meetingNumber: targetSession.zoomMeetingNumber,
            batchId: targetSession.batchId,
            sessionId: targetSession.id,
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
            meetingNumber: json.meetingNumber || targetSession.zoomMeetingNumber,
            role: typeof json.role === 'number' ? json.role : requestedRole,
          };
        }
        if (apiRes.status === 412 || json.code === 'failed-precondition') {
          throw new Error(
            json.error || 'INTEGRATION_NOT_CONFIGURED: Zoom SDK credentials missing on server.'
          );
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
      meetingNumber: targetSession.zoomMeetingNumber,
      batchId: targetSession.batchId,
      sessionId: targetSession.id,
      role: requestedRole,
    });
    return result.data;
  };

  const handleRepairAndJoin = async () => {
    if (!canHost) return;
    setRepairingRoom(true);
    setErrorMessage('');
    setNoticeDetail(null);
    try {
      const repaired = await repairLiveSessionRoom(sessionRef.current, true);
      onSessionUpdated?.(repaired);
      await handleJoinWithSession(repaired);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to create Zoom meeting room.');
      setStageState('error');
    } finally {
      setRepairingRoom(false);
    }
  };

  const handleJoinWithSession = async (activeSess: MadrasaLiveSession) => {
    if (isPlaceholderZoomMeetingId(activeSess.zoomMeetingNumber)) {
      if (canHost) {
        setStageState('connecting');
        try {
          const repaired = await repairLiveSessionRoom(activeSess, true);
          onSessionUpdated?.(repaired);
          activeSess = repaired;
        } catch (err) {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : `Room #${activeSess.zoomMeetingNumber} is an invalid placeholder ID. Please configure Zoom API credentials or enter a valid Zoom Meeting ID.`
          );
          setStageState('error');
          return;
        }
      } else {
        setErrorMessage(
          `Room #${activeSess.zoomMeetingNumber} is not a valid active Zoom meeting. Please ask your Ustadh / Admin to regenerate the Zoom class room.`
        );
        setStageState('error');
        return;
      }
    }

    setStageState('connecting');
    setNoticeDetail(null);
    setErrorMessage('');
    clearJoinTimeout();

    try {
      const { signature, meetingNumber } = await fetchSignatureFromServerOrFunction(activeSess);
      if (!signature) {
        throw new Error('INTEGRATION_NOT_CONFIGURED: Zoom SDK signature payload was empty.');
      }

      const measuredWidth = zoomContainerRef.current?.clientWidth || 760;
      const payload: ZoomJoinPayload = {
        signature,
        meetingNumber: meetingNumber || activeSess.zoomMeetingNumber,
        password: (activeSess.zoomPasscode || passcode).trim(),
        userName: currentUser.displayName,
        userEmail: currentUser.email,
        viewWidth: measuredWidth,
        viewHeight: measuredWidth < 520 ? 400 : 540,
      };

      pendingJoinRef.current = payload;
      setIframeActive(true);

      joinTimeoutRef.current = window.setTimeout(() => {
        if (pendingJoinRef.current) {
          pendingJoinRef.current = null;
          setIframeActive(false);
          setNoticeDetail({
            code: 'ZOOM_STAGE_TIMEOUT',
            message:
              'Embedded Zoom classroom timed out while connecting. Retry or use Open in Zoom App.',
          });
          setStageState('integration_notice');
        }
      }, 45000);

      if (stageReadyRef.current && zoomIframeRef.current?.contentWindow) {
        zoomIframeRef.current.contentWindow.postMessage(
          { type: 'ZOOM_JOIN', payload },
          window.location.origin
        );
        pendingJoinRef.current = null;
      }
    } catch (error) {
      clearJoinTimeout();
      pendingJoinRef.current = null;
      setIframeActive(false);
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

  const handleJoin = async () => {
    await handleJoinWithSession(sessionRef.current);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs text-slate-500 mb-0.5 flex flex-wrap items-center gap-2">
            <span>
              {session.batchName} · {formatSessionDateTime(session.scheduledDate, session.scheduledTime)} ·{' '}
              <span className="font-mono tabular-nums">{session.durationMinutes} min</span>
            </span>
            {session.status === 'live' && (
              <span className="px-2 py-0.5 text-[10px] font-bold uppercase bg-red-600 text-white rounded">
                LIVE NOW
              </span>
            )}
            <span className="px-2 py-0.5 text-[10px] font-bold uppercase bg-blue-50 text-[#0F2547] border border-blue-200 rounded">
              ZOOM LIVE CLASSROOM
            </span>
          </div>
          <h3 className="text-base font-bold text-slate-900 truncate">
            {session.title}
            {session.subjectName ? ` · ${session.subjectName}` : ''}
          </h3>
          {session.instructions && (
            <p className="text-xs text-slate-500 mt-0.5 truncate">{session.instructions}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end">
          <span className="text-xs font-mono tabular-nums text-slate-500">
            Zoom #{session.zoomMeetingNumber}
          </span>
          {canHost && (
            <button
              type="button"
              onClick={() => setShowWhiteboard((prev) => !prev)}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border cursor-pointer w-full sm:w-auto ${
                showWhiteboard
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>{showWhiteboard ? 'Hide Whiteboard' : 'Teaching Whiteboard'}</span>
            </button>
          )}
          {stageState === 'connected' ? (
            <button
              type="button"
              onClick={() => void handleLeave()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer w-full sm:w-auto"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Leave Zoom</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={stageState === 'connecting'}
              onClick={() => void handleJoin()}
              className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white disabled:opacity-60 rounded-lg cursor-pointer w-full sm:w-auto ${primaryBtnClass}`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>
                {stageState === 'connecting'
                  ? 'Connecting...'
                  : canHost
                    ? 'Start / Host Live Zoom'
                    : 'Join Live Zoom Class'}
              </span>
            </button>
          )}
        </div>
      </div>

      {canHost && (
        <div className="p-4 bg-slate-50/70 border-b border-slate-200">
          <ClassRecorderPanel
            session={session}
            onRecordingSaved={(updated) => onSessionUpdated?.({ ...session, ...updated })}
          />
        </div>
      )}

      {stageState !== 'connected' && (
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="text-slate-600">
            Ustadh / Ustadha: <strong className="text-slate-900">{session.teacherName}</strong>
          </div>
          <div className="flex flex-wrap items-center gap-3">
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
                <span>Start as Host (Role 1)</span>
              </label>
            )}
            {externalLaunchUrl && (
              <a
                href={externalLaunchUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onJoined?.(session)}
                className="inline-flex items-center gap-1 px-3 py-1 bg-white border border-slate-300 rounded-md font-medium text-slate-700 hover:bg-slate-100"
              >
                <ExternalLink className="w-3 h-3" />
                <span>{canHost && session.startUrl ? 'Open in Zoom App (Host)' : 'Open in Zoom App'}</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* Interactive Arabic & Tajweed Teaching Whiteboard (shareable via Zoom Share Screen) */}
      {showWhiteboard && canHost && (
        <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-900 flex items-center gap-1.5">
                <PenTool className="w-3.5 h-3.5 text-[#064E3B]" />
                Arabic &amp; Tajweed Teaching Whiteboard
              </span>
              <span className="text-[11px] text-slate-500">
                Use Zoom toolbar <strong>Share Screen</strong> (or Zoom Whiteboard) below to display live writing to all students.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {['#0F172A', '#064E3B', '#1D4ED8', '#B91C1C', '#B45309'].map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => {
                    setWbTool('pen');
                    setWbColor(col);
                  }}
                  style={{ backgroundColor: col }}
                  className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                    wbTool === 'pen' && wbColor === col ? 'border-slate-900 scale-110' : 'border-white'
                  }`}
                  aria-label={`Ink color ${col}`}
                />
              ))}
              <select
                value={wbBrushSize}
                onChange={(e) => setWbBrushSize(Number(e.target.value))}
                className="px-2 py-1 border border-slate-200 rounded bg-white text-[11px]"
              >
                <option value={2}>Fine</option>
                <option value={4}>Medium</option>
                <option value={7}>Bold Qalam</option>
              </select>
              <button
                type="button"
                onClick={() => setWbTool('eraser')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] cursor-pointer ${
                  wbTool === 'eraser' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white border-slate-300'
                }`}
              >
                <Eraser className="w-3 h-3" />
                <span>Eraser</span>
              </button>
              <button
                type="button"
                onClick={clearWhiteboardCanvas}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear</span>
              </button>
              <button
                type="button"
                onClick={downloadWhiteboardSnapshot}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>Save PNG</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              dir="auto"
              value={wbArabicNote}
              onChange={(e) => setWbArabicNote(e.target.value)}
              placeholder="Type Arabic Ayah, Tajweed rule, or Urdu note to stamp on board..."
              className="w-full sm:flex-1 sm:min-w-[220px] px-3 py-1.5 bg-white border border-slate-200 rounded-lg"
            />
            <button
              type="button"
              onClick={() => {
                stampTextOnWhiteboard(wbArabicNote);
                setWbArabicNote('');
              }}
              className="px-3 py-1.5 font-semibold bg-[#064E3B] text-white rounded-lg cursor-pointer"
            >
              Place Text on Board
            </button>
            <div className="flex flex-wrap gap-1">
              {ARABIC_TEACHING_STAMPS.map((stamp) => (
                <button
                  key={stamp}
                  type="button"
                  onClick={() => stampTextOnWhiteboard(stamp)}
                  className="px-2 py-1 text-[11px] bg-white border border-slate-200 rounded hover:bg-emerald-50 cursor-pointer"
                >
                  {stamp.slice(0, 22)}
                </button>
              ))}
            </div>
          </div>

          <div className="border border-slate-300 rounded-lg overflow-hidden bg-white">
            <canvas
              ref={whiteboardCanvasRef}
              width={960}
              height={360}
              onPointerDown={handleBoardPointerDown}
              onPointerMove={handleBoardPointerMove}
              onPointerUp={handleBoardPointerUp}
              onPointerCancel={handleBoardPointerUp}
              className="w-full h-[280px] sm:h-[340px] touch-none cursor-crosshair block"
            />
          </div>
        </div>
      )}

      <div
        ref={zoomContainerRef}
        className={
          stageState === 'connected' || stageState === 'connecting'
            ? 'p-3 bg-slate-950 min-h-[540px] flex flex-col justify-center relative'
            : 'hidden'
        }
      >
        {iframeActive && (
          <iframe
            ref={zoomIframeRef}
            src="/zoom-stage.html"
            allow="camera; microphone; fullscreen; display-capture; autoplay"
            title={`Zoom Live Classroom — ${session.title}`}
            className="w-full h-[540px] rounded-lg border-0 bg-slate-950"
          />
        )}
        {stageState === 'connected' && canHost && (
          <div className="mt-2 px-3 py-2 bg-slate-900 text-slate-200 rounded-lg text-[11px] flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <Monitor className="w-3.5 h-3.5 text-amber-400" />
              Use Zoom&apos;s toolbar <strong>Share Screen / Whiteboard</strong>, <strong>Chat</strong>, and{' '}
              <strong>Participants</strong> controls inside the frame above.
            </span>
            <button
              type="button"
              onClick={() => setShowWhiteboard((prev) => !prev)}
              className="text-amber-300 hover:text-amber-200 font-semibold underline cursor-pointer"
            >
              {showWhiteboard ? 'Hide Academy Whiteboard' : 'Open Academy Arabic Whiteboard'}
            </button>
          </div>
        )}
        {stageState === 'connecting' && (
          <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center p-10 text-center space-y-3 z-10">
            <div className="w-7 h-7 border-2 border-slate-600 border-t-amber-400 rounded-full animate-spin mx-auto" />
            <p className="text-xs font-medium text-white">
              Verifying batch authorization &amp; starting Zoom Meeting SDK...
            </p>
            {externalLaunchUrl && (
              <a
                href={externalLaunchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-white text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{canHost && session.startUrl ? 'Open in Zoom App (Host)' : 'Open in Zoom App'}</span>
              </a>
            )}
          </div>
        )}
      </div>

      {stageState === 'idle' && (
        <div className="p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="max-w-xl">
            <h4 className="text-sm font-semibold text-slate-900 mb-1">
              Real Zoom Meeting SDK Classroom (Audio, Video, Whiteboard &amp; Screen Share)
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              Click <strong>{canHost ? 'Start / Host Live Zoom' : 'Join Live Zoom Class'}</strong> above to enter the encrypted Zoom classroom directly inside your portal, or launch using the Zoom App button.
            </p>
          </div>
          <div className="flex flex-col items-end gap-2 text-xs font-medium shrink-0">
            <div className="flex items-center gap-2">
              <ShieldCheck
                className={`w-4 h-4 ${zoomServerReady === false ? 'text-amber-600' : 'text-emerald-700'}`}
              />
              <span className={zoomServerReady === false ? 'text-amber-800' : 'text-emerald-700'}>
                {zoomServerReady === true
                  ? 'Zoom Meeting SDK Ready'
                  : zoomServerReady === false
                    ? 'Zoom SDK Keys Needed for Embedded Join'
                    : 'Authorized Batch Check Active'}
              </span>
            </div>
          </div>
        </div>
      )}

      {stageState === 'integration_notice' && noticeDetail && (
        <div className="p-6 bg-amber-50/70 space-y-3">
          <div className="flex items-center gap-2 text-amber-900 font-semibold text-sm">
            <KeyRound className="w-4 h-4" />
            <span>Embedded Zoom SDK Notice</span>
          </div>
          <p className="text-xs text-slate-700 leading-relaxed">
            Ensure{' '}
            <code className="font-mono bg-white px-1 py-0.5 rounded border border-amber-200">
              ZOOM_SDK_KEY
            </code>{' '}
            and{' '}
            <code className="font-mono bg-white px-1 py-0.5 rounded border border-amber-200">
              ZOOM_SDK_SECRET
            </code>{' '}
            are configured in your server environment Secrets. You can also launch directly in the Zoom App:
          </p>
          <div className="bg-white border border-amber-200 rounded-lg p-3 text-[11px] font-mono text-slate-700 flex items-start gap-2">
            <Terminal className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            <span className="break-all">
              [{noticeDetail.code}] {noticeDetail.message}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {externalLaunchUrl && (
              <a
                href={externalLaunchUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onJoined?.(session)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F2547] text-white rounded-lg hover:bg-[#163668]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{canHost && session.startUrl ? 'Open in Zoom App (Host)' : 'Open in Zoom App'}</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => void handleJoin()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Zoom SDK</span>
            </button>
          </div>
        </div>
      )}

      {stageState === 'error' && (
        <div className="p-6 bg-red-50 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          <div className="space-y-3">
            <div>
              <div className="text-sm font-semibold text-red-900 mb-1">Unable to Join Embedded Zoom</div>
              <p className="text-xs text-red-800">{errorMessage}</p>
              {(hasPlaceholderRoom || errorMessage.includes('3707') || errorMessage.toLowerCase().includes('not found')) && (
                <p className="text-xs text-red-700 mt-1">
                  {canHost
                    ? 'Click "Create Real Zoom Room & Join" below to provision an active Zoom meeting via Server-to-Server OAuth.'
                    : 'Please ask your Ustadh or Admin to create/refresh the active Zoom meeting room.'}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {canHost && (
                <button
                  type="button"
                  disabled={repairingRoom}
                  onClick={() => void handleRepairAndJoin()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0F2547] text-white rounded-lg hover:bg-[#163668] cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{repairingRoom ? 'Creating Zoom Room...' : 'Create Real Zoom Room & Join'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleJoin()}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
              >
                Try Again
              </button>
              {externalLaunchUrl && (
                <a
                  href={externalLaunchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onJoined?.(session)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-slate-800 text-white rounded-lg"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{canHost && session.startUrl ? 'Open in Zoom App (Host)' : 'Open in Zoom App'}</span>
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
