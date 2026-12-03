import { useRef, useState } from 'react';
import { ExternalLink, Headphones, Maximize2, Video, X } from 'lucide-react';
import { formatSessionDateTime, isSafeAcademyUrl } from '../services/madrasaService';
import { MadrasaLiveSession } from '../types/madrasa';

interface RecordedLecturePlayerProps {
  session: MadrasaLiveSession;
  initialMode?: 'video' | 'audio';
  onClose?: () => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5] as const;

export function isDirectPlayableMediaUrl(url?: string | null): boolean {
  if (!url || !isSafeAcademyUrl(url)) return false;
  const lower = url.trim().toLowerCase();
  if (lower.startsWith('/api/uploads/')) return true;
  if (lower.includes('firebasestorage.googleapis.com')) return true;
  return /\.(mp4|webm|m4a|mp3|wav|ogg|mov)(\?|$)/i.test(lower);
}

export function RecordedLecturePlayer({
  session,
  initialMode = 'video',
  onClose,
}: RecordedLecturePlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const mp4File = session.recordingFiles?.find(
    (f) => f.fileType?.toUpperCase() === 'MP4' && isSafeAcademyUrl(f.playUrl || f.downloadUrl)
  );
  const m4aFile = session.recordingFiles?.find(
    (f) => f.fileType?.toUpperCase() === 'M4A' && isSafeAcademyUrl(f.playUrl || f.downloadUrl)
  );

  const primaryVideoUrl =
    (isDirectPlayableMediaUrl(session.recordingUrl) ? session.recordingUrl : '') ||
    (isDirectPlayableMediaUrl(mp4File?.downloadUrl) ? mp4File?.downloadUrl : '') ||
    (isDirectPlayableMediaUrl(mp4File?.playUrl) ? mp4File?.playUrl : '') ||
    session.recordingUrl ||
    mp4File?.playUrl ||
    '';

  const primaryAudioUrl =
    session.recordingAudioUrl ||
    m4aFile?.downloadUrl ||
    m4aFile?.playUrl ||
    (isDirectPlayableMediaUrl(primaryVideoUrl) ? primaryVideoUrl : '');

  const hasDirectVideo = isDirectPlayableMediaUrl(primaryVideoUrl);
  const hasDirectAudio = isDirectPlayableMediaUrl(primaryAudioUrl);

  const [mode, setMode] = useState<'video' | 'audio'>(
    initialMode === 'audio' && hasDirectAudio ? 'audio' : 'video'
  );
  const [speed, setSpeed] = useState<number>(1);

  const handleSpeedChange = (nextSpeed: number) => {
    setSpeed(nextSpeed);
    if (videoRef.current) videoRef.current.playbackRate = nextSpeed;
    if (audioRef.current) audioRef.current.playbackRate = nextSpeed;
  };

  const handleFullscreen = () => {
    const el = videoRef.current;
    if (el && typeof el.requestFullscreen === 'function') {
      void el.requestFullscreen().catch(() => {});
    }
  };

  const durationLabel = session.recordingDurationSeconds
    ? `${Math.max(1, Math.round(session.recordingDurationSeconds / 60))} min`
    : `${session.completedDurationMinutes || session.durationMinutes} min`;

  const sizeLabel = session.recordingSizeBytes
    ? `${(session.recordingSizeBytes / (1024 * 1024)).toFixed(1)} MB`
    : null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
            <span className="font-semibold text-slate-800">{session.batchName}</span>
            {session.subjectName && <span>· {session.subjectName}</span>}
            <span>· {session.teacherName}</span>
            <span className="font-mono tabular-nums">
              · {formatSessionDateTime(session.scheduledDate, session.scheduledTime)}
            </span>
            <span className="font-mono tabular-nums">· {durationLabel}</span>
            {sizeLabel && <span className="font-mono tabular-nums">· {sizeLabel}</span>}
          </div>
          <h3 className="text-sm sm:text-base font-bold text-slate-900">{session.title}</h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasDirectAudio && (
            <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-xs">
              <button
                type="button"
                onClick={() => setMode('video')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 font-medium cursor-pointer ${
                  mode === 'video' ? 'bg-[#0F2547] text-white' : 'bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Video className="w-3.5 h-3.5" />
                <span>Video</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('audio')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 font-medium cursor-pointer border-l border-slate-200 ${
                  mode === 'audio' ? 'bg-[#0F2547] text-white' : 'bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Headphones className="w-3.5 h-3.5" />
                <span>Audio Only</span>
              </button>
            </div>
          )}

          {(hasDirectVideo || hasDirectAudio) && (
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 overflow-hidden text-[11px] font-mono tabular-nums">
              {SPEED_OPTIONS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => handleSpeedChange(sp)}
                  className={`px-2 py-1.5 cursor-pointer ${
                    speed === sp ? 'bg-slate-900 text-white font-bold' : 'text-slate-700 hover:bg-slate-200/70'
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>
          )}

          {mode === 'video' && hasDirectVideo && (
            <button
              type="button"
              onClick={handleFullscreen}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              title="Fullscreen"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Fullscreen</span>
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
              aria-label="Close lecture player"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="p-4 bg-slate-950">
        {mode === 'audio' && hasDirectAudio ? (
          <div className="bg-slate-900 border border-slate-800 rounded-lg p-5 space-y-3 text-white">
            <div className="flex items-center gap-2 text-xs text-amber-300 font-semibold">
              <Headphones className="w-4 h-4" />
              <span>Audio-Only Revision Mode (Low Bandwidth)</span>
            </div>
            <audio
              ref={audioRef}
              src={primaryAudioUrl}
              controls
              controlsList="nodownload"
              onLoadedMetadata={(e) => {
                (e.target as HTMLAudioElement).playbackRate = speed;
              }}
              className="w-full"
            />
          </div>
        ) : hasDirectVideo ? (
          <video
            ref={videoRef}
            src={primaryVideoUrl}
            controls
            playsInline
            onLoadedMetadata={(e) => {
              (e.target as HTMLVideoElement).playbackRate = speed;
            }}
            className="w-full max-h-[460px] rounded-lg bg-black"
          />
        ) : primaryVideoUrl && isSafeAcademyUrl(primaryVideoUrl) ? (
          <div className="p-6 bg-slate-900 rounded-lg text-center space-y-3 text-white">
            <p className="text-xs text-slate-300">
              This lecture is hosted on Zoom Cloud Recording. Click below to open the stream safely.
            </p>
            <a
              href={primaryVideoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-amber-400 text-slate-950 rounded-lg hover:bg-amber-300"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Zoom Cloud Recording</span>
            </a>
          </div>
        ) : (
          <div className="p-6 text-center text-xs text-slate-400">
            No playable video or audio file attached to this session yet.
          </div>
        )}
      </div>
    </div>
  );
}
