import { useMemo, useState } from 'react';
import { HardDrive, Headphones, Search, Trash2, Video } from 'lucide-react';
import {
  AudioLesson,
  AudioSubmission,
  LibraryResource,
  MadrasaBatch,
  MadrasaLiveSession,
  MadrasaUser,
  RecordedLesson,
} from '../../types/madrasa';
import {
  deleteAudioLessonPermanently,
  deleteAudioSubmissionPermanently,
  deleteLibraryResourcePermanently,
  deleteRecordedLessonPermanently,
  deleteSessionRecordingPermanently,
} from '../../services/madrasaService';

interface MediaManagerProps {
  mode: 'videos' | 'audio' | 'recordings' | 'storage';
  actor: MadrasaUser;
  batches: MadrasaBatch[];
  recordedLessons: RecordedLesson[];
  audioLessons: AudioLesson[];
  audioSubmissions: AudioSubmission[];
  liveSessions: MadrasaLiveSession[];
  libraryResources: LibraryResource[];
  onMessage: (msg: string, isError?: boolean) => void;
}

interface UnifiedMediaRow {
  key: string;
  kind: 'video_lesson' | 'audio_lesson' | 'audio_sabak' | 'live_recording' | 'library_file';
  title: string;
  ownerName: string;
  batchId: string;
  dateLabel: string;
  mediaUrl: string;
  storageInfo: string;
  sizeBytes?: number;
  deleteFn: () => Promise<void>;
}

export function MediaManager({
  mode,
  actor,
  batches,
  recordedLessons,
  audioLessons,
  audioSubmissions,
  liveSessions,
  libraryResources,
  onMessage,
}: MediaManagerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [batchFilter, setBatchFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);

  const items = useMemo<UnifiedMediaRow[]>(() => {
    const out: UnifiedMediaRow[] = [];

    if (mode === 'videos' || mode === 'storage') {
      for (const v of recordedLessons) {
        out.push({
          key: `video:${v.id}`,
          kind: 'video_lesson',
          title: v.title,
          ownerName: v.teacherName || v.teacherUid,
          batchId: v.batchId || '',
          dateLabel: v.durationLabel || `${v.durationMinutes} min`,
          mediaUrl: v.videoUrl,
          storageInfo: v.storagePath || v.videoUrl,
          deleteFn: () => deleteRecordedLessonPermanently({ actor, lesson: v }),
        });
      }
    }

    if (mode === 'audio' || mode === 'storage') {
      for (const a of audioLessons) {
        out.push({
          key: `audio_lesson:${a.id}`,
          kind: 'audio_lesson',
          title: a.title,
          ownerName: a.teacherName || a.teacherUid,
          batchId: a.batchId,
          dateLabel: a.durationLabel || `${a.durationSeconds}s`,
          mediaUrl: a.audioUrl,
          storageInfo: a.storagePath || a.audioUrl,
          deleteFn: () => deleteAudioLessonPermanently({ actor, lesson: a }),
        });
      }
      for (const s of audioSubmissions) {
        out.push({
          key: `audio_sabak:${s.id}`,
          kind: 'audio_sabak',
          title: `${s.title} (${s.surahOrAyah})`,
          ownerName: `Student: ${s.studentName}`,
          batchId: s.batchId,
          dateLabel: `Status: ${s.status}`,
          mediaUrl: s.studentAudioUrl,
          storageInfo: s.studentStoragePath || s.studentAudioUrl,
          deleteFn: () => deleteAudioSubmissionPermanently({ actor, submission: s }),
        });
      }
    }

    if (mode === 'recordings' || mode === 'storage') {
      for (const sess of liveSessions) {
        if (!sess.recordingUrl && !sess.recordingAudioUrl && !sess.recordingStoragePath) continue;
        out.push({
          key: `live_rec:${sess.id}`,
          kind: 'live_recording',
          title: `Live Recording: ${sess.title}`,
          ownerName: `Teacher: ${sess.teacherName}`,
          batchId: sess.batchId,
          dateLabel: sess.scheduledDate || 'Live Class Recording',
          mediaUrl: sess.recordingUrl || sess.recordingAudioUrl || '',
          storageInfo: sess.recordingStoragePath || sess.recordingUrl || '',
          deleteFn: () => deleteSessionRecordingPermanently({ actor, session: sess }),
        });
      }
    }

    if (mode === 'storage') {
      for (const lib of libraryResources) {
        if (!lib.fileUrl && !lib.storagePath) continue;
        out.push({
          key: `lib:${lib.id}`,
          kind: 'library_file',
          title: `Library File: ${lib.title}`,
          ownerName: lib.author || lib.uploadedByUid,
          batchId: '',
          dateLabel: lib.category,
          mediaUrl: lib.fileUrl,
          storageInfo: lib.storagePath || lib.fileUrl,
          sizeBytes: lib.sizeBytes,
          deleteFn: () => deleteLibraryResourcePermanently({ actor, resource: lib }),
        });
      }
    }

    return out;
  }, [mode, actor, recordedLessons, audioLessons, audioSubmissions, liveSessions, libraryResources]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (batchFilter && item.batchId !== batchFilter) return false;
      if (dateFilter && !item.dateLabel.includes(dateFilter)) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.ownerName.toLowerCase().includes(q) ||
        item.storageInfo.toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, batchFilter, dateFilter]);

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSingleDelete = async (item: UnifiedMediaRow) => {
    if (
      !window.confirm(
        `Permanently delete "${item.title}" from storage and database? This action cannot be undone.`
      )
    ) {
      return;
    }
    setDeleting(true);
    try {
      await item.deleteFn();
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        next.delete(item.key);
        return next;
      });
      onMessage(`Permanently deleted "${item.title}" and cleaned associated storage files.`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Unable to delete media item.', true);
    } finally {
      setDeleting(false);
    }
  };

  const handleBulkDelete = async () => {
    const targets = filtered.filter((it) => selectedKeys.has(it.key));
    if (targets.length === 0) return;
    if (
      !window.confirm(
        `Permanently delete ${targets.length} selected media file(s) from Storage and Database? This action cannot be undone.`
      )
    ) {
      return;
    }
    setDeleting(true);
    try {
      for (const t of targets) {
        await t.deleteFn();
      }
      setSelectedKeys(new Set());
      onMessage(`Permanently deleted ${targets.length} media item(s) and cleaned storage.`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Bulk deletion encountered an error.', true);
    } finally {
      setDeleting(false);
    }
  };

  const heading =
    mode === 'videos'
      ? 'Permanent Video Lesson Management'
      : mode === 'audio'
        ? 'Permanent Audio Lessons & Student Sabaks'
        : mode === 'recordings'
          ? 'Live Class Recordings Management'
          : 'Academy Storage & Uploaded Media Management';

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-[#082B6B] flex items-center gap-2">
              {mode === 'videos' ? (
                <Video className="w-4 h-4 text-[#0B4AA2]" />
              ) : mode === 'audio' ? (
                <Headphones className="w-4 h-4 text-[#059669]" />
              ) : (
                <HardDrive className="w-4 h-4 text-[#0B4AA2]" />
              )}
              <span>
                {heading} ({filtered.length})
              </span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Permanent delete removes the actual file from Firebase Storage, server cache, Firestore chunks, and referencing documents.
            </p>
          </div>

          {selectedKeys.size > 0 && (
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleBulkDelete()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Selected ({selectedKeys.size})</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-2.5" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, student, teacher, file..."
              className="w-full ps-8 pe-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
            No matching media items found.
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => {
              const isVideo = item.kind === 'video_lesson' || item.kind === 'live_recording';
              const isAudio = item.kind === 'audio_lesson' || item.kind === 'audio_sabak';
              return (
                <div
                  key={item.key}
                  className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={selectedKeys.has(item.key)}
                        onChange={() => toggleKey(item.key)}
                        className="mt-1 w-4 h-4 accent-[#0B4AA2]"
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 truncate">{item.title}</div>
                        <div className="text-xs text-slate-600">
                          {item.ownerName} · {item.dateLabel}
                          {item.sizeBytes ? ` · ${(item.sizeBytes / 1024 / 1024).toFixed(2)} MB` : ''}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 break-all mt-0.5">
                          {item.storageInfo}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => void handleSingleDelete(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-100 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Permanently</span>
                    </button>
                  </div>

                  {item.mediaUrl && isAudio && (
                    <audio controls preload="none" src={item.mediaUrl} className="w-full h-9" />
                  )}
                  {item.mediaUrl && isVideo && (
                    <video
                      controls
                      preload="metadata"
                      src={item.mediaUrl}
                      className="w-full max-h-60 rounded-lg bg-black"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
