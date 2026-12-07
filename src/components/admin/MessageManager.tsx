import { useMemo, useState } from 'react';
import { MessageSquare, Paperclip, Search, Send, ShieldCheck, Trash2 } from 'lucide-react';
import { MadrasaUser, SupportMessage } from '../../types/madrasa';
import {
  bulkDeleteSupportMessages,
  deleteSupportAttachmentPermanently,
  deleteSupportMessagePermanently,
  replySupportThread,
} from '../../services/madrasaService';

interface MessageManagerProps {
  admin: MadrasaUser;
  tickets: SupportMessage[];
  onMessage: (msg: string, isError?: boolean) => void;
}

export function MessageManager({ admin, tickets, onMessage }: MessageManagerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      if (roleFilter && t.senderRole !== roleFilter) return false;
      if (!q) return true;
      return (
        t.subject.toLowerCase().includes(q) ||
        t.message.toLowerCase().includes(q) ||
        t.senderName.toLowerCase().includes(q) ||
        (t.recipientName || '').toLowerCase().includes(q) ||
        (t.studentName || '').toLowerCase().includes(q)
      );
    });
  }, [tickets, searchQuery, roleFilter]);

  const toggleId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkDelete = async () => {
    const targets = filtered.filter((t) => selectedIds.has(t.id));
    if (targets.length === 0) return;
    if (
      !window.confirm(
        `Delete ${targets.length} selected message(s)? Parent and Student portal accounts will NOT be deleted or locked. This action cannot be undone.`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const count = await bulkDeleteSupportMessages({ actor: admin, tickets: targets });
      setSelectedIds(new Set());
      onMessage(`Deleted ${count} message(s). All user accounts remain completely active.`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Unable to delete selected messages.', true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-[#082B6B] flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#0B4AA2]" />
              <span>Complete Message &amp; Attachment Management ({filtered.length})</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>
                Deleting messages or attachments only clears communication entries — Parent &amp; Student accounts remain completely active.
              </span>
            </p>
          </div>

          {selectedIds.size > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBulkDelete()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Selected ({selectedIds.size})</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-2.5" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search sender, receiver, student, subject, text..."
              className="w-full ps-8 pe-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Sender Roles</option>
            <option value="parent">Parent</option>
            <option value="male_teacher">Male Teacher (Ustadh)</option>
            <option value="female_teacher">Female Teacher (Ustadha)</option>
            <option value="male_student">Male Student</option>
            <option value="female_student">Female Student</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
            No messages match your search.
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((t) => (
              <div
                key={t.id}
                className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(t.id)}
                      onChange={() => toggleId(t.id)}
                      className="mt-1 w-4 h-4 accent-[#0B4AA2]"
                    />
                    <div>
                      <div className="font-bold text-sm text-slate-900">{t.subject}</div>
                      <div className="text-xs text-slate-600">
                        From: <strong>{t.senderName}</strong> ({t.senderRole.replace('_', ' ')})
                        {t.recipientName ? ` → To: ${t.recipientName}` : ' → Academy Office'}
                        {t.studentName ? ` · Student: ${t.studentName}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        t.status === 'replied'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {t.status}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Delete message "${t.subject}"? Parent and Student accounts remain untouched. This action cannot be undone.`
                          )
                        ) {
                          void deleteSupportMessagePermanently({ actor: admin, ticket: t }).then(() =>
                            onMessage('Message deleted cleanly without affecting any user accounts.')
                          );
                        }
                      }}
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                      aria-label="Delete message"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <p className="text-xs text-slate-800 bg-white border border-slate-200 rounded-lg p-3 whitespace-pre-wrap">
                  {t.message}
                </p>

                {t.attachmentUrl && (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 text-xs">
                    <a
                      href={t.attachmentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-[#0B4AA2] hover:underline"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>{t.attachmentName || 'View Attachment'}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm('Permanently delete this message attachment? This action cannot be undone.')) {
                          void deleteSupportAttachmentPermanently({ actor: admin, ticket: t }).then(() =>
                            onMessage('Deleted message attachment.')
                          );
                        }
                      }}
                      className="text-red-600 hover:underline font-semibold cursor-pointer"
                    >
                      Delete Attachment
                    </button>
                  </div>
                )}

                {t.replyText && (
                  <div className="text-xs bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 text-emerald-900">
                    <strong>Reply:</strong> {t.replyText}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={replyDrafts[t.id] || ''}
                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))}
                    placeholder="Write official Admin reply..."
                    className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const txt = (replyDrafts[t.id] || '').trim();
                      if (!txt) return;
                      void replySupportThread({ ticket: t, replier: admin, replyText: txt }).then(() => {
                        setReplyDrafts((prev) => ({ ...prev, [t.id]: '' }));
                        onMessage('Reply sent.');
                      });
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B4AA2] text-white text-xs font-semibold hover:opacity-95 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Reply</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
