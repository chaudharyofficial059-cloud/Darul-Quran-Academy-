import { FormEvent, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { Bell, CheckCircle2, Globe, KeyRound, Mail, MessageSquare, ShieldCheck } from 'lucide-react';
import { LanguageSwitcherCompact, useLanguage } from '../i18n/LanguageContext';
import {
  changeCurrentUserPassword,
  markAllNotificationsRead,
  markNotificationRead,
  resendVerificationEmail,
  updateOwnUserProfile,
  uploadAcademyFile,
} from '../services/madrasaService';
import {
  APP_LANGUAGE_OPTIONS,
  LoginActivityEntry,
  MadrasaNotification,
  MadrasaUser,
  ROLE_LABELS,
  SupportMessage,
  normalizeAppLanguageCode,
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
  const { language, setLanguage, t } = useLanguage();
  const [displayName, setDisplayName] = useState(userProfile.displayName);
  const [arabicName, setArabicName] = useState(userProfile.arabicName || '');
  const [phone, setPhone] = useState(userProfile.phone || '');
  const [whatsapp, setWhatsapp] = useState(userProfile.whatsapp || '');
  const [address, setAddress] = useState(userProfile.address || '');
  const [preferredLanguage, setPreferredLanguage] = useState(
    userProfile.preferredLanguage || APP_LANGUAGE_OPTIONS.find((o) => o.code === language)?.englishLabel || 'English'
  );
  const [langSavedToast, setLangSavedToast] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState('');

  useEffect(() => {
    const matched = APP_LANGUAGE_OPTIONS.find((o) => o.code === language);
    if (matched) {
      setPreferredLanguage(matched.englishLabel);
    }
  }, [language]);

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
      const langCode = normalizeAppLanguageCode(preferredLanguage);
      await setLanguage(langCode);
      setStatusMsg(t('profileSavedMsg'));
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
      setStatusMsg(t('profilePhotoUpdatedMsg'));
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
      setPwMsg(t('passwordUpdatedMsg'));
    } catch (err) {
      setPwMsg(err instanceof Error ? err.message : 'Unable to update password.');
    }
  };

  const handleResendVerification = async () => {
    try {
      await resendVerificationEmail(firebaseUser);
      setPwMsg(`${t('verificationSentMsg')} ${firebaseUser.email || ''}`);
    } catch (err) {
      setPwMsg(err instanceof Error ? err.message : 'Unable to send verification email.');
    }
  };

  if (mode === 'settings') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200/90 academy-card rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 text-[#0B4AA2] flex items-center justify-center shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">{t('portalLanguageHeading')}</h2>
                <p className="text-xs text-slate-500 mt-0.5">{t('portalLanguageDesc')}</p>
              </div>
            </div>
            <LanguageSwitcherCompact variant="light" />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            {APP_LANGUAGE_OPTIONS.map((opt) => {
              const active = language === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => {
                    void setLanguage(opt.code).then(() => {
                      setLangSavedToast(t('languageSavedMsg'));
                      setTimeout(() => setLangSavedToast(''), 2500);
                    });
                  }}
                  className={`p-3 rounded-xl border text-start transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0B4AA2] text-white border-[#082B6B] shadow-xs'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                  }`}
                >
                  <div className="text-sm font-bold">{opt.nativeLabel}</div>
                  <div className={`text-[11px] ${active ? 'text-blue-100' : 'text-slate-500'}`}>
                    {opt.englishLabel} · {opt.dir.toUpperCase()}
                  </div>
                </button>
              );
            })}
          </div>
          {langSavedToast && (
            <div className="inline-flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
              <CheckCircle2 className="w-4 h-4" />
              <span>{langSavedToast}</span>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200/90 academy-card rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">{t('accountSecurityHeading')}</h2>
              <p className="text-xs text-slate-500">{t('accountSecuritySubheading')}</p>
            </div>
            <span className="text-xs font-medium text-slate-700">
              {firebaseUser.emailVerified ? t('emailVerified') : t('pendingVerification')}
            </span>
          </div>

          {!firebaseUser.emailVerified && (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-amber-900">
                {t('verifyEmailBanner')} ({firebaseUser.email})
              </div>
              <button
                type="button"
                onClick={() => void handleResendVerification()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-amber-700 text-white rounded-lg hover:bg-amber-800 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>{t('sendVerificationEmail')}</span>
              </button>
            </div>
          )}

          <form onSubmit={(e) => void handlePasswordChange(e)} className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t('currentPassword')}</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t('newPassword')}</label>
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
                <span>{t('changePassword')}</span>
              </button>
            </div>
          </form>
          {pwMsg && <div className="text-xs text-slate-700 font-medium">{pwMsg}</div>}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">{t('recentLoginActivity')}</h3>
          </div>
          {loginActivity.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">{t('noLoginActivityYet')}</div>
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
    <div className="bg-white border border-slate-200/90 academy-card rounded-xl p-6 space-y-6">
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
          {uploadingPhoto ? t('uploading') : t('updatePhoto')}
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
          <label className="block text-xs font-medium text-slate-700 mb-1">{t('fullNameLabel')}</label>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            required
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">{t('arabicProfileNameLabel')}</label>
          <input
            type="text"
            value={arabicName}
            onChange={(e) => setArabicName(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-arabic"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">{t('mobileLabel')}</label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">{t('whatsappLabel')}</label>
          <input
            type="tel"
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">{t('preferredLanguageLabel')}</label>
          <select
            value={preferredLanguage}
            onChange={(e) => {
              const val = e.target.value;
              setPreferredLanguage(val);
              void setLanguage(normalizeAppLanguageCode(val));
            }}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            {APP_LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.englishLabel}>
                {opt.nativeLabel} ({opt.englishLabel})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">{t('emailAddressLabel')}</label>
          <input
            type="email"
            value={userProfile.email}
            disabled
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-500"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-700 mb-1">{t('addressLabel')}</label>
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
              <span>{t('privacyProtectedNotice')}</span>
            </span>
          )}
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-medium bg-[#0F2547] hover:bg-[#163668] text-white rounded-lg cursor-pointer"
          >
            {saving ? t('saving') : t('saveProfile')}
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
  const { t } = useLanguage();
  const [markingAll, setMarkingAll] = useState(false);
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="bg-white border border-slate-200/90 academy-card rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">{t('notificationsCenterTitle')}</h2>
          <p className="text-xs text-slate-500">{t('notificationsCenterDesc')}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {unreadCount} {t('unreadCountLabel')}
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
              {markingAll ? t('marking') : t('markAllRead')}
            </button>
          )}
        </div>
      </div>

      {notifications.length === 0 ? (
        <div className="p-10 text-center space-y-2">
          <Bell className="w-7 h-7 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-700">{t('noNotificationsYet')}</p>
          <p className="text-xs text-slate-500">{t('noNotificationsDesc')}</p>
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
                  {n.category} · {n.isRead ? t('readStatus') : t('unreadStatus')}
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
                    {t('open')}
                  </button>
                )}
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => void markNotificationRead(n.id).catch(() => {})}
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    {t('markRead')}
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
  title,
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
  const { t } = useLanguage();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [recipientUid, setRecipientUid] = useState(recipientOptions?.[0]?.uid || '');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');

  useEffect(() => {
    if (!recipientOptions || recipientOptions.length === 0) {
      if (recipientUid) setRecipientUid('');
      return;
    }
    if (!recipientOptions.some((r) => r.uid === recipientUid)) {
      setRecipientUid(recipientOptions[0].uid);
    }
  }, [recipientOptions, recipientUid]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    setSubmitSuccess('');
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
      setSubmitSuccess(t('messageSentSuccess'));
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200/90 academy-card rounded-xl p-6">
        <h2 className="text-base font-bold text-slate-900 mb-4">
          {title || t('academySupportTitle')}
        </h2>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {recipientOptions && recipientOptions.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('recipientLabel')}
              </label>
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
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('subjectFieldLabel')}
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
              placeholder={t('subjectPlaceholder')}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('messageFieldLabel')}
            </label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              required
              rows={3}
              placeholder={t('messagePlaceholder')}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          {submitError && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
              {submitError}
            </div>
          )}
          {submitSuccess && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
              {submitSuccess}
            </div>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0B4AA2] text-white rounded-lg hover:bg-[#08367A] cursor-pointer disabled:opacity-60"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{submitting ? t('sending') : t('sendMessageBtn')}</span>
          </button>
        </form>
      </div>

      <div className="bg-white border border-slate-200/90 academy-card rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">{t('messageHistoryTitle')}</h3>
        </div>
        {tickets.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">{t('noMessagesSubmittedYet')}</div>
        ) : (
          <div className="divide-y divide-slate-200">
            {tickets.map((ticket) => (
              <div key={ticket.id} className="p-5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-bold text-slate-900">{ticket.subject}</span>
                  <span className="uppercase font-mono text-slate-600">{ticket.status}</span>
                </div>
                <p className="text-slate-700">{ticket.message}</p>
                {ticket.replyText && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-emerald-900">
                    <strong>{t('responseLabel')}</strong> {ticket.replyText}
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
