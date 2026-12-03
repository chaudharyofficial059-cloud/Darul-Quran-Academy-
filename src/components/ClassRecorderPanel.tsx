import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  Monitor,
  Pause,
  Play,
  Square,
  Upload,
  Video,
} from 'lucide-react';
import { attachSessionRecording, uploadSessionRecordingBlob } from '../services/madrasaService';
import { MadrasaLiveSession } from '../types/madrasa';

interface ClassRecorderPanelProps {
  session: MadrasaLiveSession;
  onRecordingSaved?: (updated: Partial<MadrasaLiveSession>) => void;
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ClassRecorderPanel({ session, onRecordingSaved }: ClassRecorderPanelProps) {
  const [captureMode, setCaptureMode] = useState<'screen' | 'camera'>('screen');
  const [recordState, setRecordState] = useState<'idle' | 'recording' | 'paused' | 'uploading' | 'saved'>('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [uploadPct, setUploadPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [lastBlobInfo, setLastBlobInfo] = useState<{ url: string; fileName: string; sizeBytes: number } | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamsRef = useRef<MediaStream[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const sessionIdRef = useRef(session.id);
  sessionIdRef.current = session.id;

  const stopTracksAndTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    for (const st of streamsRef.current) {
      for (const track of st.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
    }
    streamsRef.current = [];
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopTracksAndTimer();
      if (lastBlobInfo?.url) {
        URL.revokeObjectURL(lastBlobInfo.url);
      }
    };
  }, [lastBlobInfo?.url]);

  const startTimer = () => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      elapsedRef.current += 1;
      setElapsedSeconds(elapsedRef.current);
    }, 1000);
  };

  const pauseTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const handleStart = async () => {
    setErrorMsg('');
    setStatusMsg('');
    setUploadPct(0);
    elapsedRef.current = 0;
    setElapsedSeconds(0);
    chunksRef.current = [];

    if (typeof navigator === 'undefined' || !navigator.mediaDevices || typeof MediaRecorder === 'undefined') {
      setErrorMsg('In-browser MediaRecorder is unavailable on this browser. Use Upload Recording below instead.');
      return;
    }

    try {
      let primaryStream: MediaStream;
      let micStream: MediaStream | null = null;

      if (captureMode === 'screen' && typeof navigator.mediaDevices.getDisplayMedia === 'function') {
        primaryStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 24, max: 30 } },
          audio: true,
        });
        micStream = await navigator.mediaDevices
          .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false })
          .catch(() => null);
      } else {
        primaryStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: { echoCancellation: true, noiseSuppression: true },
        });
      }

      streamsRef.current = micStream ? [primaryStream, micStream] : [primaryStream];

      const composedStream = new MediaStream();
      for (const vTrack of primaryStream.getVideoTracks()) {
        composedStream.addTrack(vTrack);
      }

      const audioTracks = [
        ...primaryStream.getAudioTracks(),
        ...(micStream ? micStream.getAudioTracks() : []),
      ];

      if (audioTracks.length > 1 && typeof AudioContext !== 'undefined') {
        const ctx = new AudioContext();
        audioCtxRef.current = ctx;
        const dest = ctx.createMediaStreamDestination();
        for (const aTrack of audioTracks) {
          const src = ctx.createMediaStreamSource(new MediaStream([aTrack]));
          src.connect(dest);
        }
        for (const mixedTrack of dest.stream.getAudioTracks()) {
          composedStream.addTrack(mixedTrack);
        }
      } else if (audioTracks.length > 0) {
        for (const aTrack of audioTracks) {
          composedStream.addTrack(aTrack);
        }
      }

      const preferredTypes = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
        'video/mp4',
      ];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = mimeType
        ? new MediaRecorder(composedStream, { mimeType, videoBitsPerSecond: 1_200_000 })
        : new MediaRecorder(composedStream);

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          chunksRef.current.push(evt.data);
        }
      };

      recorder.onstop = () => {
        void finalizeAndUpload(recorder.mimeType || 'video/webm');
      };

      // If user clicks browser's "Stop Sharing" bar, finalize recording gracefully
      const videoTrack = primaryStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          if (recorderRef.current && recorderRef.current.state !== 'inactive') {
            recorderRef.current.stop();
          }
        };
      }

      recorderRef.current = recorder;
      recorder.start(1000);
      setRecordState('recording');
      startTimer();
    } catch (err) {
      stopTracksAndTimer();
      setRecordState('idle');
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Camera, microphone, or screen sharing permission was denied.'
      );
    }
  };

  const handlePauseToggle = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      pauseTimer();
      setRecordState('paused');
    } else if (rec.state === 'paused') {
      rec.resume();
      startTimer();
      setRecordState('recording');
    }
  };

  const handleStopAndSave = () => {
    const rec = recorderRef.current;
    if (!rec || rec.state === 'inactive') return;
    pauseTimer();
    setRecordState('uploading');
    rec.stop();
  };

  const finalizeAndUpload = async (mimeType: string) => {
    stopTracksAndTimer();
    const durationSec = Math.max(1, elapsedRef.current);
    try {
      const cleanMime = mimeType.split(';')[0].trim() || 'video/webm';
      const blob = new Blob(chunksRef.current, { type: cleanMime });
      chunksRef.current = [];
      if (blob.size <= 0) {
        throw new Error('Recorded video was empty. Please record for at least 2 seconds.');
      }

      const ext = cleanMime.includes('mp4') ? 'mp4' : 'webm';
      const fileName = `class-${sessionIdRef.current}-${Date.now()}.${ext}`;
      const localPreviewUrl = URL.createObjectURL(blob);
      setLastBlobInfo({ url: localPreviewUrl, fileName, sizeBytes: blob.size });
      setRecordState('uploading');
      setUploadPct(5);

      const uploaded = await uploadSessionRecordingBlob(
        sessionIdRef.current,
        blob,
        fileName,
        (pct) => setUploadPct(pct)
      );

      await attachSessionRecording({
        sessionId: sessionIdRef.current,
        recordingUrl: uploaded.downloadUrl,
        recordingSource: 'browser_recorder',
        recordingSizeBytes: uploaded.sizeBytes,
        recordingDurationSeconds: durationSec,
        recordingPublished: true,
        statusNote: `Recorded in-app (${formatTimer(durationSec)})`,
      });

      onRecordingSaved?.({
        recordingStatus: 'completed',
        recordingUrl: uploaded.downloadUrl,
        recordingSource: 'browser_recorder',
        recordingSizeBytes: uploaded.sizeBytes,
        recordingDurationSeconds: durationSec,
        recordingPublished: true,
      });

      setUploadPct(100);
      setRecordState('saved');
      setStatusMsg(
        `Class recording saved (${formatTimer(durationSec)} · ${(uploaded.sizeBytes / (1024 * 1024)).toFixed(1)} MB) and published to students.`
      );
    } catch (err) {
      setRecordState('idle');
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to upload class recording. You can still download the local backup below.'
      );
    }
  };

  return (
    <div className="px-4 sm:px-6 py-3 bg-emerald-50/70 border-b border-emerald-200 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <Video className="w-4 h-4 text-[#064E3B] shrink-0" />
          <span className="font-bold text-slate-900">Record Class (Video + Audio)</span>
          {(recordState === 'recording' || recordState === 'paused') && (
            <span
              className={`px-2 py-0.5 rounded font-mono tabular-nums font-bold ${
                recordState === 'recording'
                  ? 'bg-red-600 text-white'
                  : 'bg-amber-200 text-amber-950'
              }`}
            >
              {recordState === 'recording' ? 'REC' : 'PAUSED'} {formatTimer(elapsedSeconds)}
            </span>
          )}
          {recordState === 'saved' && (
            <span className="inline-flex items-center gap-1 text-emerald-800 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Recording Published</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {recordState === 'idle' || recordState === 'saved' ? (
            <>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() => setCaptureMode('screen')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 font-medium cursor-pointer ${
                    captureMode === 'screen' ? 'bg-[#064E3B] text-white' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Screen + Mic</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCaptureMode('camera')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 font-medium cursor-pointer border-l border-slate-200 ${
                    captureMode === 'camera' ? 'bg-[#064E3B] text-white' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Camera + Mic</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => void handleStart()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 min-h-[36px] bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg cursor-pointer w-full sm:w-auto"
              >
                <Video className="w-3.5 h-3.5" />
                <span>{recordState === 'saved' ? 'Record Another Clip' : 'Start Recording'}</span>
              </button>
            </>
          ) : recordState === 'recording' || recordState === 'paused' ? (
            <>
              <button
                type="button"
                onClick={handlePauseToggle}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[36px] bg-white border border-slate-300 text-slate-800 font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                {recordState === 'recording' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{recordState === 'recording' ? 'Pause' : 'Resume'}</span>
              </button>
              <button
                type="button"
                onClick={handleStopAndSave}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 min-h-[36px] bg-[#064E3B] hover:bg-[#047857] text-white font-semibold rounded-lg cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Stop &amp; Save Recording</span>
              </button>
            </>
          ) : (
            <div className="inline-flex items-center gap-2 text-emerald-900 font-semibold">
              <Upload className="w-3.5 h-3.5 animate-bounce" />
              <span className="font-mono tabular-nums">Uploading recording... {uploadPct}%</span>
            </div>
          )}
        </div>
      </div>

      {recordState === 'uploading' && (
        <div className="w-full h-2 bg-emerald-200 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#064E3B] transition-all duration-200"
            style={{ width: `${Math.max(8, uploadPct)}%` }}
          />
        </div>
      )}

      {statusMsg && (
        <div className="text-emerald-900 font-medium">{statusMsg}</div>
      )}

      {errorMsg && (
        <div className="p-2.5 bg-red-50 border border-red-200 text-red-800 rounded-lg flex flex-wrap items-center justify-between gap-2">
          <span>{errorMsg}</span>
          {lastBlobInfo && (
            <a
              href={lastBlobInfo.url}
              download={lastBlobInfo.fileName}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-red-300 text-red-900 rounded font-semibold"
            >
              <Download className="w-3 h-3" />
              <span>Save Local File</span>
            </a>
          )}
        </div>
      )}
    </div>
  );
}
