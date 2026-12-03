import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play, RotateCcw, Square, Upload, Volume2 } from 'lucide-react';

function formatTime(secs: number): string {
  if (!Number.isFinite(secs) || secs < 0) return '00:00';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface AudioPlayerProps {
  src: string;
  title?: string;
  knownDuration?: number;
}

export function AudioPlayer({ src, title, knownDuration }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const probingInfinityRef = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(
    knownDuration && Number.isFinite(knownDuration) && knownDuration > 0 ? knownDuration : 0
  );
  const [volume, setVolume] = useState(1);
  const [speed, setSpeed] = useState(1);

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    probingInfinityRef.current = false;
    setDuration(
      knownDuration && Number.isFinite(knownDuration) && knownDuration > 0 ? knownDuration : 0
    );
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.load();
    }

    let cancelled = false;
    const decodeFallbackDuration = async () => {
      if (!src || (knownDuration && knownDuration > 0)) return;
      try {
        const resp = await fetch(src);
        if (!resp.ok) return;
        const buf = await resp.arrayBuffer();
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        try {
          const decoded = await ctx.decodeAudioData(buf.slice(0));
          if (!cancelled && Number.isFinite(decoded.duration) && decoded.duration > 0) {
            setDuration((prev) => (prev > 0 ? prev : decoded.duration));
          }
        } finally {
          await ctx.close().catch(() => {});
        }
      } catch {
        // Ignore cross-origin or decode failures; HTMLMediaElement handlers still apply
      }
    };
    void decodeFallbackDuration();
    return () => {
      cancelled = true;
    };
  }, [src, knownDuration]);

  const syncElementDuration = () => {
    const el = audioRef.current;
    if (!el) return;
    if (Number.isFinite(el.duration) && el.duration > 0) {
      setDuration(el.duration);
      if (probingInfinityRef.current) {
        probingInfinityRef.current = false;
        el.currentTime = 0;
        setCurrentTime(0);
      }
    } else if (el.duration === Infinity && !probingInfinityRef.current) {
      probingInfinityRef.current = true;
      try {
        el.currentTime = 1e101;
      } catch {
        probingInfinityRef.current = false;
      }
    }
  };

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      await el.play();
      setPlaying(true);
    }
  };

  const handleSeek = (e: ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    if (audioRef.current) {
      audioRef.current.currentTime = val;
      setCurrentTime(val);
    }
  };

  const handleVolume = (e: ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    setVolume(val);
    if (audioRef.current) {
      audioRef.current.volume = val;
    }
  };

  const handleSpeed = (nextSpeed: number) => {
    setSpeed(nextSpeed);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextSpeed;
    }
  };

  const handleReplay = async () => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = 0;
    setCurrentTime(0);
    await audioRef.current.play();
    setPlaying(true);
  };

  const effectiveDuration =
    Number.isFinite(duration) && duration > 0
      ? duration
      : knownDuration && Number.isFinite(knownDuration) && knownDuration > 0
        ? knownDuration
        : 0;

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onTimeUpdate={() => {
          const el = audioRef.current;
          if (!el) return;
          if (probingInfinityRef.current && Number.isFinite(el.duration) && el.duration > 0) {
            probingInfinityRef.current = false;
            setDuration(el.duration);
            el.currentTime = 0;
            setCurrentTime(0);
            return;
          }
          if (!probingInfinityRef.current) {
            setCurrentTime(el.currentTime || 0);
          }
        }}
        onLoadedMetadata={syncElementDuration}
        onDurationChange={syncElementDuration}
        onEnded={() => setPlaying(false)}
      />
      {title && <div className="text-xs font-semibold text-slate-800 truncate">{title}</div>}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void togglePlay()}
          className="w-9 h-9 rounded-lg bg-[#0F2547] text-white flex items-center justify-center hover:bg-[#193b70] transition-colors shrink-0 cursor-pointer"
          aria-label={playing ? 'Pause audio' : 'Play audio'}
        >
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>

        <button
          type="button"
          onClick={() => void handleReplay()}
          className="w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-700 flex items-center justify-center hover:bg-slate-100 shrink-0 cursor-pointer"
          aria-label="Replay"
          title="Replay from start"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <div className="flex-1 min-w-0">
          <input
            type="range"
            min={0}
            max={effectiveDuration || 1}
            step={0.1}
            value={Math.min(currentTime, effectiveDuration || 1)}
            onChange={handleSeek}
            className="w-full accent-amber-600 cursor-pointer"
            aria-label="Audio progress"
          />
          <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
            <span>{formatTime(currentTime)}</span>
            <span>{formatTime(effectiveDuration)}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-200/80">
        <div className="flex items-center gap-2">
          <Volume2 className="w-3.5 h-3.5 text-slate-500" />
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={handleVolume}
            className="w-20 accent-slate-700 cursor-pointer"
            aria-label="Volume"
          />
        </div>

        <div className="flex items-center gap-1">
          {[0.75, 1, 1.25, 1.5].map((rate) => (
            <button
              key={rate}
              type="button"
              onClick={() => handleSpeed(rate)}
              className={`px-2 py-1 text-[11px] font-mono rounded transition-colors cursor-pointer ${
                speed === rate
                  ? 'bg-amber-600 text-white font-semibold'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {rate}x
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

interface AudioRecorderProps {
  onAudioReady: (blob: Blob, durationSeconds: number, previewUrl: string) => void;
  label?: string;
}

export function AudioRecorder({ onAudioReady, label = 'Record Quran Recitation' }: AudioRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [previewUrl, setPreviewUrl] = useState('');
  const [recordedDuration, setRecordedDuration] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const secondsRef = useRef(0);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const startRecording = async () => {
    setErrorMsg('');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Microphone recording is not supported in this browser. Please upload an MP3/WAV/M4A file below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMimes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const supportedMime =
        typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
          ? preferredMimes.find((m) => MediaRecorder.isTypeSupported(m))
          : undefined;
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];
      secondsRef.current = 0;
      setSeconds(0);

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const resolvedType = recorder.mimeType || supportedMime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: resolvedType });
        if (blob.size === 0) {
          setErrorMsg('No audio was captured. Please check microphone permission and record again.');
          return;
        }
        const dur = Math.max(1, secondsRef.current);
        const url = URL.createObjectURL(blob);
        setRecordedDuration(dur);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
        onAudioReady(blob, dur, url);
      };

      recorder.start(250);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        secondsRef.current += 1;
        setSeconds(secondsRef.current);
      }, 1000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Microphone access unavailable: ${err.message}. You may upload an audio file below.`
          : 'Microphone permission denied. Please upload an audio file instead.'
      );
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    const url = URL.createObjectURL(file);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });

    let resolvedDuration = 0;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        try {
          const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
          if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
            resolvedDuration = Math.max(1, Math.round(decoded.duration));
          }
        } finally {
          await ctx.close().catch(() => {});
        }
      }
    } catch {
      // Fall back to HTMLAudioElement probe below
    }

    if (resolvedDuration > 0) {
      setRecordedDuration(resolvedDuration);
      onAudioReady(file, resolvedDuration, url);
      return;
    }

    const probe = new Audio(url);
    probe.onloadedmetadata = () => {
      const secs = Number.isFinite(probe.duration) && probe.duration > 0 ? Math.round(probe.duration) : 30;
      const finalDur = Math.max(1, secs);
      setRecordedDuration(finalDur);
      onAudioReady(file, finalDur, url);
    };
    probe.onerror = () => {
      setRecordedDuration(30);
      onAudioReady(file, 30, url);
    };
  };

  return (
    <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-semibold text-slate-900">{label}</div>
          <div className="text-[11px] text-slate-500">
            Record directly via microphone or upload an MP3/WAV/M4A recitation
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!recording ? (
            <button
              type="button"
              onClick={() => void startRecording()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Start Recording</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums">Stop ({formatTime(seconds)})</span>
            </button>
          )}

          <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors">
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Audio</span>
            <input type="file" accept="audio/*" onChange={(e) => void handleFileUpload(e)} className="hidden" />
          </label>
        </div>
      </div>

      {errorMsg && (
        <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
          {errorMsg}
        </div>
      )}

      {previewUrl && (
        <AudioPlayer
          src={previewUrl}
          knownDuration={recordedDuration}
          title="Preview Recording"
        />
      )}
    </div>
  );
}
