import { FormEvent, useState } from 'react';
import { User } from 'firebase/auth';
import { Bell, CheckCircle2, KeyRound, Mail, MessageSquare, ShieldCheck } from 'lucide-react';
import {
  changeCurrentUserPassword,
  markAllNotificationsRead,
  markNotificationRead,
  resendVerificationEmail,
  updateOwnUserProfile,
  uploadAcademyFile,
} from '../services/madrasaService';
import {
  LoginActivityEntry,
  MadrasaNotification,
  MadrasaUser,
  ROLE_LABELS,
  SupportMessage,
} from '../types/madrasa';

export function ProfileSettingsPanel({
  userProfile,
  firebaseUser,
  loginActivity,
  mode,
}: {
  userProfile: MadrasaUser;
  firebaseUser: User;
  loginActivity: LoginActivityEntry[];
  mode: 'profile' | 'settings';
}) {
  const [displayName, setDisplayName] = useState(userProfile.displayName);
  const [arabicName, setArabicName] = useState(userProfile.arabicName || '');
  const [phone, setPhone] = useState(userProfile.phone || '');
  const [whatsapp, setWhatsapp] = useState(userProfile.whatsapp || '');
  const [address, setAddress] = useState(userProfile.address || '');
  const [preferredLanguage, setPreferredLanguage] = useState(userProfile.preferredLanguage || 'English');
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState('');

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg('');
    try {
      await updateOwnUserProfile(userProfile.uid, {
        displayName,
        arabicName,
        phone,
        whatsapp,
        address,
        preferredLanguage,
      });
      setStatusMsg('Profile saved to Cloud Firestore.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = async (file?: File) => {
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadAcademyFile(`avatars/${userProfile.uid}`, file);
      await updateOwnUserProfile(userProfile.uid, { photoURL: uploaded.downloadUrl });
      setStatusMsg('Profile photo updated.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setPwMsg('');
    try {
      await changeCurrentUserPassword(firebaseUser, currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg('Password updated securely.');
    } catch (err) {
      setPwMsg(err instanceof Error ? err.message : 'Unable to update password.');
    }
  };

  const handleResendVerification = async () => {
    try {
      await resendVerificationEmail(firebaseUser);
      setPwMsg('Verification email sent to ' + firebaseUser.email);
    } catch (err) {
      setPwMsg(err instanceof Error ? err.message : 'Unable to send verification email.');
    }
  };

  if (mode === 'settings') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Account Security &amp; Verification</h2>
              <p className="text-xs text-slate-500">
                Email verification status and password management
              </p>
            </div>
            <span className="text-xs font-medium text-slate-700">
              {firebaseUser.emailVerified ? 'Email Verified' : 'Pending Verification'}
            </span>
          </div>

          {!firebaseUser.emailVerified && (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-amber-900">
                Verify your email address ({firebaseUser.email}) to unlock full academic permissions.
              </div>
              <button
                type="button"
                onClick={() => void handleResendVerification()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-amber-700 text-white rounded-lg hover:bg-amber-800 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Send Verification Email</span>
              </button>
            </div>
          )}

          <form onSubmit={(e) => void handlePasswordChange(e)} className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Current Password</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">New Password</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                minLength={6}
                required
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0F2547] text-white rounded-lg hover:bg-[#163668] cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Change Password</span>
              </button>
            </div>
          </form>
          {pwMsg && <div className="text-xs text-slate-700 font-medium">{pwMsg}</div>}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">Recent Login Activity</h3>
          </div>
          {loginActivity.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">No recent login entries recorded yet.</div>
          ) : (
            <div className="divide-y divide-slate-200">
              {loginActivity.slice(0, 10).map((entry) => (
                <div key={entry.id} className="px-6 py-3 flex items-center justify-between gap-4 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 truncate">{entry.email}</div>
                    <div className="text-slate-500 truncate">{entry.deviceSummary}</div>
                  </div>
                  <span className="font-mono text-slate-600 shrink-0">{entry.role}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0 p-1">
            {userProfile.photoURL ? (
              <img
                src={userProfile.photoURL}
                alt={userProfile.displayName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover rounded-lg"
              />
            ) : (
              <img
                src="/darul-quran-logo.png"
                alt="Darul Quran Academy"
                className="w-full h-full object-contain"
              />
            )}
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">{userProfile.displayName}</h2>
            <div className="text-xs text-slate-500">
              {ROLE_LABELS[userProfile.role]} · <span className="capitalize">{userProfile.gender}</span>
              {userProfile.studentCode ? ` · ID: ${userProfile.studentCode}` : ''}
            </div>
          </div>
        </div>

        <label className="px-3.5 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg cursor-pointer">
          {uploadingPhoto ? 'Uploading...' : 'Update Photo'}
          <input
            type="file"
            accept="image/*"
            onChange={(e) => void handleAvatarUpload(e.target.files?.[0])}
            className="hidden"
          />
        </label>
      </div>

      <form onSubmit={(e) => void handleSaveProfile(e)} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            required
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Arabic Name (الاسم بالعربية)</label>
          <input
            type="text"
            value={arabicName}
            onChange={(e) => setArabicName(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-arabic"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Mobile Number</label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">WhatsApp Number</label>
          <input
            type="tel"
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Preferred Language</label>
          <select
            value={preferredLanguage}
            onChange={(e) => setPreferredLanguage(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="English">English</option>
            <option value="Urdu">Urdu</option>
            <option value="Arabic">Arabic</option>
            <option value="Hindi">Hindi</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
          <input
            type="email"
            value={userProfile.email}
            disabled
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-500"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>
        <div className="sm:col-span-2 flex items-center justify-between gap-4 pt-2">
          {statusMsg ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
              <CheckCircle2 className="w-4 h-4" />
              <span>{statusMsg}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4" />
              <span>Profile data is protected by Islamic Privacy Rules</span>
            </span>
          )}
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-medium bg-[#0F2547] hover:bg-[#163668] text-white rounded-lg cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function NotificationsPanel({
  notifications,
  onOpenLinkTab,
}: {
  notifications: MadrasaNotification[];
  onOpenLinkTab?: (tabId: string) => void;
}) {
  const [markingAll, setMarkingAll] = useState(false);
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Notifications Center</h2>
          <p className="text-xs text-slate-500">
            Real-time academic, attendance, fee, and assessment alerts
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {unreadCount} unread
          </span>
          {unreadCount > 0 && (
            <button
              type="button"
              disabled={markingAll}
              onClick={async () => {
                setMarkingAll(true);
                try {
                  await markAllNotificationsRead(notifications);
                } catch {
                  // surfaced via console in service if needed
                } finally {
                  setMarkingAll(false);
                }
              }}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {markingAll ? 'Marking...' : 'Mark all as read'}
            </button>
          )}
        </div>
      </div>

      {notifications.length === 0 ? (
        <div className="p-10 text-center space-y-2">
          <Bell className="w-7 h-7 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-700">No notifications yet</p>
          <p className="text-xs text-slate-500">
            Updates on classes, homework, audio sabak, attendance, and fees appear here.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`px-6 py-4 flex items-start justify-between gap-4 ${
                n.isRead ? 'bg-white' : 'bg-amber-50/40'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs text-slate-500 uppercase mb-0.5">
                  {n.category} · {n.isRead ? 'Read' : 'Unread'}
                </div>
                <div className="text-sm font-semibold text-slate-900">{n.title}</div>
                <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {n.linkTab && onOpenLinkTab && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.isRead) {
                        void markNotificationRead(n.id).catch(() => {});
                      }
                      onOpenLinkTab(n.linkTab!);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 rounded-lg cursor-pointer"
                  >
                    Open
                  </button>
                )}
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => void markNotificationRead(n.id).catch(() => {})}
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SupportDeskPanel({
  tickets,
  onSubmitTicket,
  title = 'Academy Support & Inquiries',
  defaultCategory = 'support',
  recipientOptions,
}: {
  tickets: SupportMessage[];
  onSubmitTicket: (input: {
    subject: string;
    message: string;
    category: 'support' | 'parent_teacher_message';
    recipientUid?: string;
    recipientName?: string;
  }) => Promise<void>;
  title?: string;
  defaultCategory?: 'support' | 'parent_teacher_message';
  recipientOptions?: Array<{ uid: string; name: string }>;
}) {
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [recipientUid, setRecipientUid] = useState(recipientOptions?.[0]?.uid || '');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const rec = recipientOptions?.find((r) => r.uid === recipientUid);
      await onSubmitTicket({
        subject,
        message,
        category: defaultCategory,
        ...(rec ? { recipientUid: rec.uid, recipientName: rec.name } : {}),
      });
      setSubject('');
      setMessage('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-bold text-slate-900 mb-4">{title}</h2>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {recipientOptions && recipientOptions.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Recipient</label>
              <select
                value={recipientUid}
                onChange={(e) => setRecipientUid(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {recipientOptions.map((r) => (
                  <option key={r.uid} value={r.uid}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
              placeholder="e.g., Schedule change or Tajweed guidance"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Message</label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              required
              rows={3}
              placeholder="Write your inquiry or message..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0F2547] text-white rounded-lg hover:bg-[#163668] cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{submitting ? 'Sending...' : 'Send Message'}</span>
          </button>
        </form>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Message History</h3>
        </div>
        {tickets.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">No messages submitted yet.</div>
        ) : (
          <div className="divide-y divide-slate-200">
            {tickets.map((t) => (
              <div key={t.id} className="p-5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-bold text-slate-900">{t.subject}</span>
                  <span className="uppercase font-mono text-slate-600">{t.status}</span>
                </div>
                <p className="text-slate-700">{t.message}</p>
                {t.replyText && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-emerald-900">
                    <strong>Response:</strong> {t.replyText}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
