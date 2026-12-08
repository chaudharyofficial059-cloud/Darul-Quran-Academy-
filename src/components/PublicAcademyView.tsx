import { FormEvent, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCheck,
  Lock,
  Menu,
  Search,
  ShieldCheck,
  Smartphone,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { signInWithGoogle, signOutUser } from '../firebase';
import {
  consumeLastPortalAuthError,
  consumePendingAuthPortalTarget,
  ensureMadrasaUser,
  lookupAdmissionStatus,
  registerUserWithEmail,
  resetUserPassword,
  setLastPortalAuthError,
  setPendingAuthPortalTarget,
  setPendingPortalHint,
  signInUserWithEmail,
  submitAdmissionApplication,
  subscribeAcademyBranding,
  subscribeFeeSettings,
  uploadAcademyFile,
  verifyCertificatePublic,
} from '../services/madrasaService';
import {
  AcademyBrandingSettings,
  AcademyFeeSettings,
  AdmissionApplication,
  AdmissionTracking,
  BOOTSTRAP_ADMIN_EMAIL,
  CertificateRecord,
  DEFAULT_ACADEMY_BRANDING,
  DEFAULT_FEE_SETTINGS,
  GenderType,
  INITIAL_MADRASA_COURSES,
  MadrasaCourse,
  PortalType,
  SafeguardingPolicy,
  getPortalForRole,
} from '../types/madrasa';
import { PrintableDocumentModal, PrintableDocPayload } from './PrintableDocumentModal';
import { LanguageDropdownButton, LanguageSidebarButton, useLanguage } from '../i18n/LanguageContext';

const HERO_IMAGE = '/images/academy-hero.jpg';

interface PublicAcademyViewProps {
  courses: MadrasaCourse[];
  policy: SafeguardingPolicy;
  currentUid?: string;
  dedicatedPortal?: PortalType | null;
  onNavigateRoute?: (path: string) => void;
}

export function PublicAcademyView({
  courses,
  policy,
  currentUid,
  dedicatedPortal = null,
  onNavigateRoute,
}: PublicAcademyViewProps) {
  const { t, dir } = useLanguage();
  const displayCourses = courses.length > 0 ? courses : INITIAL_MADRASA_COURSES;
  const [feeSettings, setFeeSettings] = useState<AcademyFeeSettings>(DEFAULT_FEE_SETTINGS);
  const [academyBranding, setAcademyBranding] = useState<AcademyBrandingSettings>(DEFAULT_ACADEMY_BRANDING);
  const [publicMenuOpen, setPublicMenuOpen] = useState(false);

  useEffect(() => {
    const unsubFees = subscribeFeeSettings(setFeeSettings);
    const unsubBrand = subscribeAcademyBranding(setAcademyBranding);
    return () => {
      unsubFees();
      unsubBrand();
    };
  }, []);

  const configuredApkUrl = String(academyBranding.androidApkUrl || '').trim();
  const androidApkDownloadUrl = /^https:\/\//i.test(configuredApkUrl)
    ? configuredApkUrl
    : '/downloads/darul-quran-parent-release.apk';

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [selectedPortal, setSelectedPortal] = useState<PortalType>(dedicatedPortal || 'parent');
  const [authTab, setAuthTab] = useState<'signin' | 'register' | 'reset'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authGender, setAuthGender] = useState<GenderType>('male');
  const [authRole, setAuthRole] = useState<
    'male_student' | 'female_student' | 'parent' | 'male_teacher' | 'female_teacher'
  >('parent');
  const [authPhone, setAuthPhone] = useState('');
  const [authMsg, setAuthMsg] = useState('');
  const [authErr, setAuthErr] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [copiedPortalUrl, setCopiedPortalUrl] = useState<string | null>(null);

  const configurePortalState = (portal: PortalType, tab: 'signin' | 'register' = 'signin') => {
    setSelectedPortal(portal);
    setAuthTab(portal === 'admin' || portal === 'student' ? 'signin' : tab);
    setAuthErr('');
    setAuthMsg('');
    if (portal === 'teacher') {
      setAuthRole('male_teacher');
      setAuthGender('male');
    } else if (portal === 'parent') {
      setAuthRole('parent');
    } else if (portal === 'student') {
      setAuthRole('male_student');
      setAuthGender('male');
    }
  };

  const openPortalAuth = (portal: PortalType, tab: 'signin' | 'register' = 'signin') => {
    configurePortalState(portal, tab);
    setAuthModalOpen(true);
  };

  useEffect(() => {
    const savedError = consumeLastPortalAuthError();
    if (dedicatedPortal) {
      configurePortalState(dedicatedPortal, 'signin');
      setAuthModalOpen(false);
      if (savedError && savedError.portal === dedicatedPortal) {
        setAuthErr(savedError.message);
      } else if (savedError) {
        setAuthErr(savedError.message);
      }
      return;
    }
    if (savedError) {
      configurePortalState(savedError.portal, 'signin');
      setAuthModalOpen(true);
      setAuthErr(savedError.message);
      return;
    }
    const p = new URLSearchParams(window.location.search).get('portal');
    if (p === 'student' || p === 'teacher' || p === 'parent' || p === 'admin') {
      openPortalAuth(p, 'signin');
    }
  }, [dedicatedPortal]);

  // Admission Form State
  const [studentName, setStudentName] = useState('');
  const [arabicName, setArabicName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<GenderType>('male');
  const [parentName, setParentName] = useState('');
  const [mobile, setMobile] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [previousEducation, setPreviousEducation] = useState('');
  const [quranExperience, setQuranExperience] = useState('Beginner');
  const [courseId, setCourseId] = useState(displayCourses[0]?.id || 'noorani-qaida-foundation');
  const [preferredLanguage, setPreferredLanguage] = useState('English');
  const [preferredTiming, setPreferredTiming] = useState('Evening (5:00 PM – 8:00 PM)');
  const [teacherGenderPref, setTeacherGenderPref] = useState<GenderType>('male');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [docFile, setDocFile] = useState<File | null>(null);
  const [parentConsent, setParentConsent] = useState(false);
  const [submittingAdm, setSubmittingAdm] = useState(false);
  const [admError, setAdmError] = useState('');
  const [submittedAdm, setSubmittedAdm] = useState<AdmissionApplication | null>(null);
  const [printableDoc, setPrintableDoc] = useState<PrintableDocPayload | null>(null);

  // Application Tracker & Certificate Verifier
  const [trackCode, setTrackCode] = useState('');
  const [trackResult, setTrackResult] = useState<AdmissionTracking | null>(null);
  const [trackError, setTrackError] = useState('');

  const [certCode, setCertCode] = useState('');
  const [certResult, setCertResult] = useState<CertificateRecord | null>(null);
  const [certError, setCertError] = useState('');

  const handleGoogleLogin = async () => {
    const targetPortal = dedicatedPortal || selectedPortal;
    setAuthErr('');
    setAuthMsg('');
    setAuthBusy(true);
    try {
      setPendingAuthPortalTarget(targetPortal);
      if (targetPortal !== 'admin') {
        setPendingPortalHint({
          role: authRole,
          gender: authGender,
        });
      } else {
        setPendingPortalHint(null);
      }

      const cred = await signInWithGoogle();
      const profile = await ensureMadrasaUser(cred.user, undefined, targetPortal);
      const actualPortal = getPortalForRole(profile.role);

      if (actualPortal !== targetPortal) {
        const errMsg = `Access denied for ${targetPortal.toUpperCase()} Portal: ${profile.email} belongs to the ${actualPortal.toUpperCase()} Portal. Please use a dedicated ${targetPortal} email or open /${actualPortal}.`;
        setLastPortalAuthError({ portal: targetPortal, message: errMsg });
        consumePendingAuthPortalTarget();
        await signOutUser();
        setAuthErr(errMsg);
        return;
      }

      consumePendingAuthPortalTarget();
      setAuthModalOpen(false);
    } catch (err) {
      setPendingPortalHint(null);
      consumePendingAuthPortalTarget();
      const rawMsg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      const isWebViewOAuthErr =
        /disallowed_useragent|popup|webview/i.test(rawMsg) ||
        (typeof navigator !== 'undefined' && /;\s*wv\)|DqaNativeApp/i.test(navigator.userAgent));
      const cleanMsg = isWebViewOAuthErr
        ? 'Google popup sign-in is blocked inside mobile app view. Please sign in using your Email & Password above (or reset/register with Email).'
        : rawMsg.replace(/^(ADMIN_PORTAL_UNAUTHORIZED|STUDENT_PORTAL_LOCKED):\s*/i, '');
      if (rawMsg.includes('ADMIN_PORTAL_UNAUTHORIZED') || rawMsg.includes('STUDENT_PORTAL_LOCKED')) {
        setLastPortalAuthError({ portal: targetPortal, message: cleanMsg });
        await signOutUser().catch(() => {});
      }
      setAuthErr(cleanMsg);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleEmailAuth = async (e: FormEvent) => {
    e.preventDefault();
    const targetPortal = dedicatedPortal || selectedPortal;
    setAuthErr('');
    setAuthMsg('');
    const cleanEmail = authEmail.trim().toLowerCase();

    // Prevent Bootstrap Admin email from signing in inside Teacher/Student/Parent login UI
    if (
      authTab !== 'reset' &&
      targetPortal !== 'admin' &&
      cleanEmail === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()
    ) {
      setAuthErr(
        `Admin email (${cleanEmail}) is only authorized for /admin. Please sign in at /admin or use a dedicated ${targetPortal} account.`
      );
      return;
    }

    setAuthBusy(true);
    try {
      if (authTab === 'signin') {
        setPendingAuthPortalTarget(targetPortal);
        const cred = await signInUserWithEmail(authEmail, authPassword);
        const profile = await ensureMadrasaUser(cred.user, undefined, targetPortal);
        const actualPortal = getPortalForRole(profile.role);
        if (actualPortal !== targetPortal) {
          const errMsg = `Access denied for ${targetPortal.toUpperCase()} Portal: ${cleanEmail} belongs to the ${actualPortal.toUpperCase()} Portal. Please use a dedicated ${targetPortal} email or open /${actualPortal}.`;
          setLastPortalAuthError({ portal: targetPortal, message: errMsg });
          consumePendingAuthPortalTarget();
          await signOutUser();
          setAuthErr(errMsg);
          return;
        }
        consumePendingAuthPortalTarget();
        setAuthModalOpen(false);
      } else if (authTab === 'register') {
        if (targetPortal === 'admin') {
          setAuthErr('Admin accounts cannot self-register.');
          return;
        }
        if (targetPortal === 'student') {
          setAuthErr(
            'Student self-registration is locked. A Parent must log in at /parent, submit the child’s Admission Form, get Admin approval, and complete the Admission Fee payment first.'
          );
          return;
        }
        const expectedRolePortal = getPortalForRole(authRole);
        if (expectedRolePortal !== targetPortal) {
          setAuthErr(`Selected account role must match the ${targetPortal} portal.`);
          return;
        }
        await registerUserWithEmail({
          email: authEmail,
          password: authPassword,
          displayName: authName,
          gender: authGender,
          role: authRole,
          phone: authPhone,
        });
        consumePendingAuthPortalTarget();
        setAuthModalOpen(false);
      } else {
        await resetUserPassword(authEmail);
        setAuthMsg(`${t('passwordResetSent')} ${authEmail}`);
      }
    } catch (err) {
      consumePendingAuthPortalTarget();
      const rawMsg = err instanceof Error ? err.message : 'Authentication failed.';
      const msg = rawMsg.replace(/^(ADMIN_PORTAL_UNAUTHORIZED|STUDENT_PORTAL_LOCKED):\s*/i, '');
      if (rawMsg.includes('ADMIN_PORTAL_UNAUTHORIZED') || rawMsg.includes('STUDENT_PORTAL_LOCKED')) {
        setLastPortalAuthError({ portal: targetPortal, message: msg });
        await signOutUser().catch(() => {});
        setAuthErr(msg);
      } else if (msg.includes('operation-not-allowed')) {
        setAuthErr(
          'Email/Password login is not enabled in Firebase Console yet. Click "Continue with Google" below for instant access, or enable Email/Password in Firebase Console -> Authentication -> Sign-in method.'
        );
      } else if (
        msg.includes('invalid-credential') ||
        msg.includes('user-not-found') ||
        msg.includes('wrong-password')
      ) {
        setAuthErr(
          'Invalid email/password, or this email was pre-provisioned without a password. Try "Continue with Google" below or switch to "Register" to create a password for this email.'
        );
      } else {
        setAuthErr(msg);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAdmissionSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAdmError('');
    if (!parentConsent) {
      setAdmError(t('parentConsentRequired'));
      return;
    }
    setSubmittingAdm(true);
    try {
      const selectedCourse =
        displayCourses.find((c) => c.id === courseId) || displayCourses[0];
      const tempFolder = `admissions/temp-${Date.now()}`;

      let photoUrl = '';
      let documentUrl = '';
      if (photoFile) {
        const res = await uploadAcademyFile(tempFolder, photoFile);
        photoUrl = res.downloadUrl;
      }
      if (docFile) {
        const res = await uploadAcademyFile(tempFolder, docFile);
        documentUrl = res.downloadUrl;
      }

      const { admissionId, applicationNumber } = await submitAdmissionApplication({
        studentName,
        arabicName,
        dateOfBirth,
        gender,
        parentName,
        mobile,
        whatsapp: whatsapp || mobile,
        email,
        address,
        previousEducation,
        quranExperience,
        courseId: selectedCourse.id,
        courseTitle: selectedCourse.title,
        preferredLanguage,
        preferredTiming,
        teacherGenderPref: policy.enforceGenderSeparation ? gender : teacherGenderPref,
        ...(photoUrl ? { photoUrl } : {}),
        ...(documentUrl ? { documentUrl } : {}),
        parentConsent,
        admissionFeeInr: feeSettings.admissionFeeInr,
        ...(currentUid ? { submittedByUid: currentUid } : {}),
      });

      setSubmittedAdm({
        id: admissionId,
        applicationNumber,
        studentName,
        arabicName,
        dateOfBirth,
        gender,
        parentName,
        mobile,
        whatsapp: whatsapp || mobile,
        email,
        address,
        previousEducation,
        quranExperience,
        courseId: selectedCourse.id,
        courseTitle: selectedCourse.title,
        preferredLanguage,
        preferredTiming,
        teacherGenderPref,
        parentConsent: true,
        status: 'pending',
        admissionFeeInr: feeSettings.admissionFeeInr,
      });
    } catch (err) {
      setAdmError(err instanceof Error ? err.message : 'Unable to submit admission.');
    } finally {
      setSubmittingAdm(false);
    }
  };

  const handleTrackLookup = async (e: FormEvent) => {
    e.preventDefault();
    setTrackError('');
    setTrackResult(null);
    try {
      const res = await lookupAdmissionStatus(trackCode);
      if (!res) setTrackError('No application found for ' + trackCode);
      else setTrackResult(res);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Unable to check application status.');
    }
  };

  const handleCertLookup = async (e: FormEvent) => {
    e.preventDefault();
    setCertError('');
    setCertResult(null);
    try {
      const res = await verifyCertificatePublic(certCode);
      if (!res) setCertError('No active certificate found for code ' + certCode);
      else setCertResult(res);
    } catch (err) {
      setCertError(err instanceof Error ? err.message : 'Unable to verify certificate code.');
    }
  };

  const originUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const copyUrl = (path: string) => {
    const full = `${originUrl}${path}`;
    void navigator.clipboard?.writeText(full);
    setCopiedPortalUrl(path);
    setTimeout(() => setCopiedPortalUrl(null), 2000);
  };

  const renderAuthCardBody = (isLockedRoute: boolean) => (
    <div className="p-6 space-y-4">
      {!isLockedRoute && (
        <div>
          <div className="text-[11px] font-semibold text-slate-500 mb-1.5">{t('selectPortal')}</div>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg text-[11px] font-semibold">
            {(['parent', 'student'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => openPortalAuth(p, authTab === 'register' && p === 'parent' ? 'register' : 'signin')}
                className={`py-1.5 rounded-md cursor-pointer ${
                  selectedPortal === p ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {p === 'parent' ? t('parentPortalOption') : t('studentPortalLockedOption')}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex gap-1 p-1 bg-slate-100 rounded-lg text-xs font-medium">
        {(['signin', ...(selectedPortal !== 'admin' && selectedPortal !== 'student' ? ['register' as const] : []), 'reset'] as const).map((tabKey) => (
          <button
            key={tabKey}
            type="button"
            onClick={() => {
              setAuthTab(tabKey);
              setAuthErr('');
              setAuthMsg('');
            }}
            className={`flex-1 py-1.5 rounded-md cursor-pointer ${
              authTab === tabKey ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {tabKey === 'signin' ? t('signIn') : tabKey === 'register' ? t('register') : t('resetPassword')}
          </button>
        ))}
      </div>

      {selectedPortal === 'student' ? (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1.5 text-[11px] text-amber-950">
          <div className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wide text-amber-800">
            <Lock className="w-3.5 h-3.5" />
            <span>{t('studentAccessGateTitle')}</span>
          </div>
          <p className="leading-relaxed">
            {t('studentAccessGateDesc')}
          </p>
        </div>
      ) : selectedPortal !== 'admin' ? (
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
          <div className="text-[11px] text-slate-500">
            {authTab === 'register'
              ? t('selectPortalRoleDesc')
              : t('existingAccountsHint')}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-700 mb-1">{t('portalRoleLabel')}</label>
              <select
                value={authRole}
                onChange={(e) => {
                  const r = e.target.value as typeof authRole;
                  setAuthRole(r);
                  if (r.startsWith('female')) setAuthGender('female');
                  if (r.startsWith('male')) setAuthGender('male');
                }}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {selectedPortal === 'teacher' && (
                  <>
                    <option value="male_teacher">{t('maleTeacherOption')}</option>
                    <option value="female_teacher">{t('femaleTeacherOption')}</option>
                  </>
                )}
                {selectedPortal === 'parent' && (
                  <option value="parent">{t('parentGuardianOption')}</option>
                )}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-700 mb-1">{t('genderLabel')}</label>
              <select
                value={authGender}
                onChange={(e) => setAuthGender(e.target.value as GenderType)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="male">{t('maleLabel')}</option>
                <option value="female">{t('femaleLabel')}</option>
              </select>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-purple-50 border border-purple-200 rounded-lg p-2.5 text-[11px] text-purple-900">
          {t('adminOnlyNotice')}
        </div>
      )}

      <form onSubmit={(e) => void handleEmailAuth(e)} className="space-y-3">
        {authTab === 'register' && selectedPortal !== 'admin' && (
          <>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t('fullNameLabel')}</label>
              <input
                type="text"
                required
                value={authName}
                onChange={(e) => setAuthName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t('mobileWhatsappLabel')}</label>
              <input
                type="tel"
                value={authPhone}
                onChange={(e) => setAuthPhone(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          </>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            {t('emailAddressLabel')}
          </label>
          <input
            type="email"
            required
            value={authEmail}
            onChange={(e) => setAuthEmail(e.target.value)}
            placeholder={t('enterEmailPlaceholder')}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>

        {authTab !== 'reset' && (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{t('passwordLabel')}</label>
            <input
              type="password"
              required
              minLength={6}
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
        )}

        {authErr && (
          <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
            {authErr}
          </div>
        )}
        {authMsg && (
          <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
            {authMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={authBusy}
          className="w-full py-2.5 text-xs font-semibold text-white bg-[#0F2547] hover:bg-[#163668] rounded-lg cursor-pointer"
        >
          {authBusy
            ? t('pleaseWait')
            : authTab === 'signin'
              ? t('signInToPortal')
              : authTab === 'register'
                ? t('createAccount')
                : t('sendPasswordReset')}
        </button>
      </form>

      <div className="relative flex py-1 items-center">
        <div className="flex-grow border-t border-slate-200" />
        <span className="shrink mx-3 text-[11px] text-slate-400">{t('orInstantLogin')}</span>
        <div className="flex-grow border-t border-slate-200" />
      </div>

      <button
        type="button"
        disabled={authBusy}
        onClick={() => void handleGoogleLogin()}
        className="w-full py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
      >
        {t('continueWithGoogle')} (
        {selectedPortal === 'admin'
          ? t('googleAdminOnly')
          : selectedPortal === 'student'
            ? t('googleStudentOnly')
            : selectedPortal === 'parent'
              ? t('parentGuardianOption')
              : authGender === 'female'
                ? t('femaleTeacherOption')
                : t('maleTeacherOption')}
        )
      </button>
    </div>
  );

  // Dedicated Full-Page Role-Locked Login Screen for /admin, /teacher, /student, /parent
  if (dedicatedPortal) {
    const themeMap: Record<PortalType, { bg: string; headBg: string; title: string; subtitle: string }> = {
      student: {
        bg: 'from-[#07152B] via-[#0F2547] to-[#133262]',
        headBg: 'bg-[#0F2547]',
        title: t('studentPortalLoginTitle'),
        subtitle: t('studentPortalLoginSubtitle'),
      },
      teacher: {
        bg: 'from-[#02261D] via-[#064E3B] to-[#065F46]',
        headBg: 'bg-[#064E3B]',
        title: t('teacherPortalLoginTitle'),
        subtitle: t('teacherPortalLoginSubtitle'),
      },
      parent: {
        bg: 'from-[#082B6B] via-[#0B4AA2] to-[#065F46]',
        headBg: 'bg-gradient-to-r from-[#0B4AA2] to-[#059669]',
        title: t('parentPortalLoginTitle'),
        subtitle: t('parentPortalLoginSubtitle'),
      },
      admin: {
        bg: 'from-[#1F0438] via-[#3B0764] to-[#4C1D95]',
        headBg: 'bg-[#3B0764]',
        title: t('adminPortalLoginTitle'),
        subtitle: t('adminPortalLoginSubtitle'),
      },
    };
    const meta = themeMap[dedicatedPortal];
    const isParentDedicated = dedicatedPortal === 'parent';

    return (
      <div dir={dir} className={`min-h-screen bg-[#082B6B] bg-gradient-to-b ${meta.bg} flex flex-col`}>
        <header className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 border-b border-amber-300/20 text-white max-w-6xl w-full mx-auto">
          <button
            type="button"
            onClick={() => onNavigateRoute?.('/')}
            className="inline-flex items-center gap-2 text-xs font-medium text-emerald-200 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
            <span>{t('backToHome')}</span>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <LanguageDropdownButton />
            <span className="px-2.5 py-1 rounded-md border border-amber-300/30 bg-white/10 text-[11px] font-mono text-amber-200">
              {t('roleLockedAccess')} · /{dedicatedPortal}
            </span>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
          <div
            className={`${
              isParentDedicated ? 'max-w-4xl grid grid-cols-1 md:grid-cols-12' : 'max-w-md'
            } w-full bg-white rounded-2xl border border-amber-200/70 shadow-2xl overflow-hidden`}
          >
            {isParentDedicated && (
              <div className="hidden md:flex md:col-span-5 bg-gradient-to-b from-blue-50 via-white to-emerald-50 border-e border-slate-200 p-4 flex-col items-center justify-center">
                <img
                  src={HERO_IMAGE}
                  alt="Darul Quran Academy Online Madrasa"
                  className="w-full max-h-[470px] object-contain rounded-xl shadow-md border border-blue-100 bg-white"
                />
              </div>
            )}

            <div className={isParentDedicated ? 'md:col-span-7 flex flex-col' : ''}>
              <div className={`${meta.headBg} text-white px-6 py-5 space-y-2 border-b border-amber-400/25`}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src="/darul-quran-logo.png"
                      alt="Darul Quran Academy"
                      className="w-11 h-9 rounded-lg bg-white p-0.5 object-contain border border-white/30 shrink-0 shadow-xs"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold tracking-wider text-white truncate">
                        DARUL QURAN ACADEMY
                      </div>
                      <div className="text-[11px] text-emerald-200 truncate">
                        {t('onlineMadrasaSubtitle')}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono bg-white/15 px-2 py-0.5 rounded shrink-0">
                    /{dedicatedPortal}
                  </span>
                </div>
                <h1 className="text-lg font-bold">{meta.title}</h1>
                <p className="text-xs text-white/85 leading-relaxed">{meta.subtitle}</p>
              </div>
              {renderAuthCardBody(true)}
              {isParentDedicated && (
                <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Smartphone className="w-3.5 h-3.5 text-[#0B4AA2]" />
                      <span>Darul Quran Android App (.apk)</span>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Install as an Android application on your phone.
                    </div>
                  </div>
                  <a
                    href={androidApkDownloadUrl}
                    download="darul-quran-parent-release.apk"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0B4AA2] hover:bg-[#082B6B] text-white rounded-lg shadow-xs shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download App (.apk)</span>
                  </a>
                </div>
              )}
            </div>
          </div>
        </main>
        <footer className="px-6 py-4 flex flex-wrap items-center justify-center gap-4 text-[11px] text-blue-100/80 border-t border-white/10">
          <a
            href="/privacy-policy"
            onClick={(e) => {
              if (onNavigateRoute) {
                e.preventDefault();
                onNavigateRoute('/privacy-policy');
              }
            }}
            className="hover:text-amber-300 underline"
          >
            {t('privacyPolicySafeguarding')}
          </a>
          <span>·</span>
          <a
            href="/terms-and-conditions"
            onClick={(e) => {
              if (onNavigateRoute) {
                e.preventDefault();
                onNavigateRoute('/terms-and-conditions');
              }
            }}
            className="hover:text-amber-300 underline"
          >
            Terms &amp; Conditions
          </a>
          <span>·</span>
          <a
            href="/refund-policy"
            onClick={(e) => {
              if (onNavigateRoute) {
                e.preventDefault();
                onNavigateRoute('/refund-policy');
              }
            }}
            className="hover:text-amber-300 underline"
          >
            Refund Policy
          </a>
        </footer>
      </div>
    );
  }

  return (
    <div dir={dir} className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Top Header */}
      <header className="sticky top-0 z-40 bg-[#082B6B]/95 backdrop-blur-sm text-white border-b border-amber-400/35 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setPublicMenuOpen(true)}
              className="lg:hidden p-2 -ms-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <a href="#top" className="flex items-center gap-2.5 whitespace-nowrap shrink-0 min-w-0">
              <img
                src="/darul-quran-logo.png"
                alt="Darul Quran Academy"
                className="w-10 h-8 rounded-lg bg-white p-0.5 object-contain border border-amber-300/60 shrink-0 shadow-xs"
              />
              <span className="font-display text-sm sm:text-base font-bold tracking-wide text-white truncate">
                DARUL QURAN ACADEMY
              </span>
            </a>
          </div>

          <nav className="hidden lg:flex items-center gap-6 text-xs font-medium text-blue-100">
            <a href="#portals" className="hover:text-amber-300 transition-colors whitespace-nowrap shrink-0">
              {t('parentPortalOption')}
            </a>
            <a href="#programs" className="hover:text-amber-300 transition-colors whitespace-nowrap shrink-0">
              {t('enrolledProgram')}
            </a>
            <a href="#admissions" className="hover:text-amber-300 transition-colors whitespace-nowrap shrink-0">
              {t('applyChildAdmissionBtn')}
            </a>
            <a href="#verify" className="hover:text-amber-300 transition-colors whitespace-nowrap shrink-0">
              {t('trackBtn')} &amp; {t('verifyBtn')}
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden lg:block">
              <LanguageDropdownButton />
            </div>
            <button
              type="button"
              onClick={() => openPortalAuth('parent', 'signin')}
              className="px-3.5 sm:px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#059669] border border-emerald-400/30 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              {t('parentPortalOption')}
            </button>
          </div>
        </div>
      </header>

      {/* Public 3-Line Mobile Sidebar Menu */}
      {publicMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 h-full bg-gradient-to-b from-[#04183B] via-[#08285E] to-[#0B3980] text-white shadow-2xl flex flex-col">
            <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/darul-quran-logo.png"
                  alt="Darul Quran Academy"
                  className="w-9 h-9 rounded-lg bg-white p-0.5 object-contain shrink-0"
                />
                <span className="text-xs font-extrabold tracking-wider uppercase truncate">
                  DARUL QURAN ACADEMY
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPublicMenuOpen(false)}
                className="p-1.5 text-white/75 hover:text-white cursor-pointer"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5">
              <a
                href="#portals"
                onClick={() => setPublicMenuOpen(false)}
                className="block px-3.5 py-2.5 rounded-xl text-xs font-medium text-blue-100 hover:bg-white/10 hover:text-white"
              >
                {t('parentPortalOption')}
              </a>
              <a
                href="#programs"
                onClick={() => setPublicMenuOpen(false)}
                className="block px-3.5 py-2.5 rounded-xl text-xs font-medium text-blue-100 hover:bg-white/10 hover:text-white"
              >
                {t('enrolledProgram')}
              </a>
              <a
                href="#admissions"
                onClick={() => setPublicMenuOpen(false)}
                className="block px-3.5 py-2.5 rounded-xl text-xs font-medium text-blue-100 hover:bg-white/10 hover:text-white"
              >
                {t('applyChildAdmissionBtn')}
              </a>
              <a
                href="#verify"
                onClick={() => setPublicMenuOpen(false)}
                className="block px-3.5 py-2.5 rounded-xl text-xs font-medium text-blue-100 hover:bg-white/10 hover:text-white"
              >
                {t('trackBtn')} &amp; {t('verifyBtn')}
              </a>
              <div className="pt-2">
                <LanguageSidebarButton onSelect={() => setPublicMenuOpen(false)} />
              </div>
            </nav>
          </div>
          <div
            className="flex-1 bg-slate-950/65 backdrop-blur-xs"
            onClick={() => setPublicMenuOpen(false)}
          />
        </div>
      )}

      <main id="top" className="flex-1">
        {/* Hero Split */}
        <section className="bg-gradient-to-br from-[#072255] via-[#0B4AA2] to-[#064E3B] islamic-lattice-bg text-white border-b border-amber-400/40">
          <div className="max-w-7xl mx-auto px-6 py-10 lg:py-14">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-7 flex flex-col justify-center space-y-5">
                <div className="inline-flex items-center gap-3">
                  <img
                    src="/darul-quran-logo.png"
                    alt="Darul Quran Academy Crest"
                    className="w-14 h-11 rounded-xl bg-white p-1 object-contain shadow-md border border-amber-300/70 shrink-0"
                  />
                  <div>
                    <span className="font-arabic text-2xl sm:text-3xl font-bold text-white leading-none block">
                      دار القرآن أكاديمي
                    </span>
                    <span className="text-xs font-semibold tracking-wider text-amber-300">
                      ONLINE ISLAMIC MADRASA
                    </span>
                  </div>
                </div>
                <p className="text-xs font-medium text-emerald-200">
                  {policy.admissionBannerText}
                </p>
                <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight leading-[1.1] text-balance text-white">
                  {policy.academyTagline}
                </h1>
                <p className="text-sm sm:text-base text-blue-100 leading-relaxed max-w-xl">
                  {policy.academySubtitle}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <a
                    href="#admissions"
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#059669] hover:bg-[#047857] border border-emerald-300/35 rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-md"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{t('applyChildAdmissionBtn')}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => openPortalAuth('parent', 'signin')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#082B6B] bg-white hover:bg-amber-50 border border-amber-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-md"
                  >
                    <Lock className="w-4 h-4" />
                    <span>{t('parentPortalLoginTitle')}</span>
                  </button>
                  <a
                    href={androidApkDownloadUrl}
                    download="darul-quran-parent-release.apk"
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-950 bg-[#F6D58E] hover:bg-amber-300 border border-amber-200 rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-md"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Android App (.apk)</span>
                  </a>
                </div>
              </div>

              <div className="lg:col-span-5 flex justify-center">
                <div className="relative w-full max-w-sm rounded-2xl overflow-hidden border-2 border-amber-300/60 bg-white p-2 shadow-2xl">
                  <img
                    src={HERO_IMAGE}
                    alt="Darul Quran Academy — Children reading Quran at the Masjid"
                    className="w-full max-h-[500px] object-contain rounded-xl bg-white"
                  />
                </div>
              </div>
            </div>

            <div className="mt-10 academy-gold-divider" />

            {/* 4-Column Metric Strip */}
            <div className="pt-8 grid grid-cols-2 lg:grid-cols-4 gap-6 text-xs">
              <div>
                <div className="text-blue-200 mb-1">Active Islamic Programs</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-amber-300">
                  {displayCourses.length}
                </div>
              </div>
              <div>
                <div className="text-blue-200 mb-1">Safeguarding Policy</div>
                <div className="text-lg font-bold text-white">
                  {policy.enforceGenderSeparation ? 'Separate Male & Female' : 'Flexible Batches'}
                </div>
              </div>
              <div>
                <div className="text-blue-200 mb-1">Family &amp; Learning Access</div>
                <div className="text-lg font-bold text-white">Student Portal · Parent Portal</div>
              </div>
              <div>
                <div className="text-blue-200 mb-1">Admissions Desk</div>
                <div className="text-sm font-mono text-emerald-200 truncate">{policy.contactEmail}</div>
              </div>
            </div>
          </div>
        </section>

        {/* Public Student & Parent Portal Access Section (Admin & Teacher stay isolated at direct URLs) */}
        <section id="portals" className="bg-white border-b border-slate-200 py-12">
          <div className="max-w-7xl mx-auto px-6">
            <div className="mb-7">
              <div className="text-xs font-semibold text-[#059669] mb-1">STUDENT &amp; PARENT ACCESS</div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0B4AA2]">
                Sign In to Your Student or Parent Portal
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Students join Live Zoom Sabak and submit Audio Sabak in Google Chrome. Parents manage admissions, fees, and child progress securely via the online Parent Portal.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Parent & Guardian Portal */}
              <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-[#082B6B] via-[#0B4AA2] to-[#047857] text-white p-6 flex flex-col justify-between gap-4 shadow-lg">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <img
                      src="/darul-quran-logo.png"
                      alt="Darul Quran Parent Portal"
                      className="w-12 h-12 rounded-xl object-contain border-2 border-white/40 bg-white p-1 shadow-sm"
                    />
                    <span className="text-[11px] font-mono text-emerald-200">/parent · Family Portal</span>
                  </div>
                  <h3 className="text-base font-bold text-white">Parent &amp; Guardian Portal</h3>
                  <p className="text-xs text-blue-100 leading-relaxed">
                    Start here: Parents log in or register at /parent, submit child admissions, pay Admission Fees after Admin confirmation, and unlock their child&apos;s Student Portal login link.
                  </p>
                </div>
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <a
                      href="/parent"
                      onClick={(e) => {
                        if (onNavigateRoute) {
                          e.preventDefault();
                          onNavigateRoute('/parent');
                        }
                      }}
                      className="flex-1 py-2 text-center text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-white rounded-lg min-w-[120px]"
                    >
                      Open /parent
                    </a>
                    <button
                      type="button"
                      onClick={() => openPortalAuth('parent', 'register')}
                      className="px-4 py-2 text-xs font-medium bg-white/15 hover:bg-white/25 text-white rounded-lg cursor-pointer"
                    >
                      Register
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <a
                      href={androidApkDownloadUrl}
                      download="darul-quran-parent-release.apk"
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-bold bg-[#F6D58E] hover:bg-amber-300 text-slate-950 rounded-lg shadow-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Parent App (.apk)</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => copyUrl('/downloads/darul-quran-parent-release.apk')}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-[11px] font-medium text-blue-100 bg-white/10 hover:bg-white/20 rounded-lg cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>
                        {copiedPortalUrl === '/downloads/darul-quran-parent-release.apk'
                          ? 'Copied App (.apk) Link!'
                          : 'Copy Direct App (.apk) Link'}
                      </span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyUrl('/parent')}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-[11px] text-blue-100 bg-white/10 hover:bg-white/20 rounded-md cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedPortalUrl === '/parent' ? 'Copied /parent URL!' : 'Copy Parent Portal URL'}</span>
                  </button>
                </div>
              </div>

              {/* Student Portal (Locked Until Parent Admission + Fee Payment) */}
              <div className="rounded-xl border border-blue-200 bg-gradient-to-b from-[#0A1931] to-[#133262] text-white p-6 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-lg bg-amber-400/15 border border-amber-300/40 flex items-center justify-center text-amber-300">
                      <Lock className="w-5 h-5" />
                    </div>
                    <span className="text-[11px] font-mono text-amber-200/90">/student · Locked</span>
                  </div>
                  <h3 className="text-base font-bold text-amber-300">Student Portal (Locked Until Fee Paid)</h3>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    Direct student registration is locked. Students can sign in here ONLY after a Parent logs into /parent, submits admission, Admin approves, and the Admission Fee is paid &amp; activated.
                  </p>
                </div>
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <a
                      href="/student"
                      onClick={(e) => {
                        if (onNavigateRoute) {
                          e.preventDefault();
                          onNavigateRoute('/student');
                        }
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-center text-xs font-semibold bg-white/15 hover:bg-white/25 text-amber-200 border border-amber-300/30 rounded-lg"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Student Login (Activated Only)</span>
                    </a>
                  </div>
                  <button
                    type="button"
                    onClick={() => openPortalAuth('parent', 'signin')}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-[11px] text-amber-200 bg-white/5 hover:bg-white/15 rounded-md cursor-pointer"
                  >
                    <Users className="w-3 h-3" />
                    <span>Parent Login Needed to Unlock Student Access</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Live Environment URLs Notice */}
            <div className="mt-6 bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <div className="font-semibold text-slate-900">
                  Parent-First Admission &amp; Activation Flow
                </div>
                <div className="text-slate-600">
                  Share Parent Portal (<span className="font-mono text-slate-800">{originUrl}/parent</span>) with families. Activated students receive their <span className="font-mono text-slate-800">{originUrl}/student</span> link inside Parent Portal once Admission Fee payment is complete.
                </div>
              </div>
              <a
                href="/parent"
                onClick={(e) => {
                  if (onNavigateRoute) {
                    e.preventDefault();
                    onNavigateRoute('/parent');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B4AA2] rounded-lg hover:bg-[#08367A] shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Parent Portal</span>
              </a>
            </div>
          </div>
        </section>

        {/* Programs Section */}
        <section id="programs" className="max-w-7xl mx-auto px-6 py-14">
          <div className="mb-8">
            <div className="text-xs font-semibold text-[#059669] mb-1">STRUCTURED ISLAMIC CURRICULUM</div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0B4AA2]">
              Academy Courses &amp; Tarbiyah Tracks
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {displayCourses.map((course) => (
              <article
                key={course.id}
                className="bg-white border border-slate-200/90 academy-card hover:shadow-md transition-shadow rounded-xl overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-slate-100 border-b border-slate-200 overflow-hidden">
                  <img
                    src={course.coverImage}
                    alt={course.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <div className="text-[11px] text-slate-500 mb-1">
                    {course.category} · {course.durationMonths} months
                  </div>
                  <div className="font-arabic text-base text-amber-800 mb-0.5">
                    {course.arabicTitle}
                  </div>
                  <h3 className="text-base font-bold text-slate-900 mb-2">{course.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed flex-1 mb-4">
                    {course.description}
                  </p>
                  <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs">
                    <div>
                      <span className="text-slate-500">Monthly: </span>
                      <span className="font-mono font-bold tabular-nums text-slate-900">
                        ₹{course.monthlyFeeInr.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <a
                      href="#admissions"
                      onClick={() => setCourseId(course.id)}
                      className="font-semibold text-[#0F2547] hover:underline"
                    >
                      Apply →
                    </a>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Online Admission Application Section */}
        <section id="admissions" className="bg-white border-y border-slate-200 py-14">
          <div className="max-w-5xl mx-auto px-6">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-amber-700 mb-1">ONLINE ADMISSION SYSTEM</div>
                <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2547]">
                  Student Admission Application Form
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Parents/Guardians should preferably log in at <span className="font-mono font-semibold">/parent</span> so this admission links automatically to your Parent Portal for approval tracking, Admission Fee payment, and Student login activation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openPortalAuth('parent', 'signin')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded-lg cursor-pointer shrink-0"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Login at /parent to Apply</span>
              </button>
            </div>

            {submittedAdm ? (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2.5 text-emerald-900 font-bold text-base">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>{t('admSubmittedSuccess')}</span>
                </div>
                <p className="text-xs text-slate-700">
                  {t('admSaveAppNumHint')}
                </p>
                <div className="bg-white border border-emerald-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-[11px] text-slate-500">{t('applicationNumber')}</div>
                    <div className="text-lg font-mono font-bold text-[#0F2547]">
                      {submittedAdm.applicationNumber}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPrintableDoc({ type: 'admission', admission: submittedAdm })}
                      className="px-4 py-2 text-xs font-medium bg-[#0F2547] text-white rounded-lg cursor-pointer"
                    >
                      {t('printSaveAdmForm')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubmittedAdm(null)}
                      className="px-4 py-2 text-xs font-medium border border-slate-200 bg-white rounded-lg cursor-pointer"
                    >
                      {t('submitAnother')}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => void handleAdmissionSubmit(e)}
                className="bg-slate-50 border border-slate-200 rounded-xl p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
              >
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Student Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Arabic Name (الاسم)
                  </label>
                  <input
                    type="text"
                    value={arabicName}
                    onChange={(e) => setArabicName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-arabic"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Date of Birth *
                  </label>
                  <input
                    type="date"
                    required
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Gender *</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as GenderType)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Parent / Guardian Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={parentName}
                    onChange={(e) => setParentName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Mobile Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    WhatsApp Number
                  </label>
                  <input
                    type="tel"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Course Selection *
                  </label>
                  <select
                    value={courseId}
                    onChange={(e) => setCourseId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    {displayCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Previous Education
                  </label>
                  <input
                    type="text"
                    value={previousEducation}
                    onChange={(e) => setPreviousEducation(e.target.value)}
                    placeholder="Grade / School"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Quran Learning Experience
                  </label>
                  <select
                    value={quranExperience}
                    onChange={(e) => setQuranExperience(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="Beginner">Complete Beginner</option>
                    <option value="Qaida Completed">Noorani Qaida Completed</option>
                    <option value="Nazra">Can Read Nazra</option>
                    <option value="Hifz">Partial Hifz</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Preferred Language
                  </label>
                  <select
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="English">English</option>
                    <option value="Urdu">Urdu</option>
                    <option value="Arabic">Arabic</option>
                    <option value="Hindi">Hindi</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Preferred Class Timing
                  </label>
                  <select
                    value={preferredTiming}
                    onChange={(e) => setPreferredTiming(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="Morning (7:00 AM – 10:00 AM)">Morning (7:00 AM – 10:00 AM)</option>
                    <option value="Afternoon (2:00 PM – 5:00 PM)">Afternoon (2:00 PM – 5:00 PM)</option>
                    <option value="Evening (5:00 PM – 8:00 PM)">Evening (5:00 PM – 8:00 PM)</option>
                    <option value="Weekend Intensive">Weekend Intensive</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Teacher Preference
                  </label>
                  <select
                    value={policy.enforceGenderSeparation ? gender : teacherGenderPref}
                    disabled={policy.enforceGenderSeparation}
                    onChange={(e) => setTeacherGenderPref(e.target.value as GenderType)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg disabled:bg-slate-100"
                  >
                    <option value="male">Male Teacher (Ustadh)</option>
                    <option value="female">Female Teacher (Ustadha)</option>
                  </select>
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Full Residential Address *
                  </label>
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Student Photograph (Private to Admin)
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-slate-600"
                  />
                  {photoFile && (
                    <p className="text-[11px] text-emerald-700 mt-1 font-medium truncate">
                      Selected: {photoFile.name} ({Math.max(1, Math.round(photoFile.size / 1024))} KB)
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ID / Previous Certificate (PDF/Image)
                  </label>
                  <input
                    type="file"
                    accept="image/*,.pdf,.doc,.docx,application/pdf"
                    onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-slate-600"
                  />
                  {docFile && (
                    <p className="text-[11px] text-emerald-700 mt-1 font-medium truncate">
                      Selected: {docFile.name} ({Math.max(1, Math.round(docFile.size / 1024))} KB)
                    </p>
                  )}
                </div>
                <div className="sm:col-span-2 lg:col-span-3 pt-2">
                  <label className="inline-flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={parentConsent}
                      onChange={(e) => setParentConsent(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      {t('parentConsentText')}
                    </span>
                  </label>
                </div>

                {admError && (
                  <div className="sm:col-span-2 lg:col-span-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                    {admError}
                  </div>
                )}

                <div className="sm:col-span-2 lg:col-span-3 flex items-center justify-end">
                  <button
                    type="submit"
                    disabled={submittingAdm}
                    className="px-6 py-2.5 text-xs font-semibold text-white bg-[#0F2547] hover:bg-[#163668] disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    {submittingAdm ? t('submittingAdmission') : t('submitAdmAppBtn')}
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>

        {/* Application Tracking & Certificate Verification */}
        <section id="verify" className="max-w-7xl mx-auto px-6 py-14 grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#0F2547] font-bold text-base">
              <FileCheck className="w-5 h-5 text-amber-600" />
              <h3>{t('trackAdmissionTitle')}</h3>
            </div>
            <form onSubmit={(e) => void handleTrackLookup(e)} className="flex gap-2">
              <input
                type="text"
                value={trackCode}
                onChange={(e) => setTrackCode(e.target.value)}
                placeholder="DQA-2026-123456"
                className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0F2547] text-white rounded-lg cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{t('trackBtn')}</span>
              </button>
            </form>
            {trackError && <p className="text-xs text-red-700">{trackError}</p>}
            {trackResult && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs space-y-1">
                <div className="font-bold text-slate-900">
                  {trackResult.studentName} · {trackResult.courseTitle}
                </div>
                <div>
                  {t('status')}: <strong className="uppercase text-amber-800">{trackResult.status}</strong>
                </div>
                {trackResult.assignedStudentCode && (
                  <div className="font-mono">Student ID: {trackResult.assignedStudentCode}</div>
                )}
                {trackResult.remarks && <div className="text-slate-600">{trackResult.remarks}</div>}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#0F2547] font-bold text-base">
              <Award className="w-5 h-5 text-amber-600" />
              <h3>{t('verifyCertificateTitle')}</h3>
            </div>
            <form onSubmit={(e) => void handleCertLookup(e)} className="flex gap-2">
              <input
                type="text"
                value={certCode}
                onChange={(e) => setCertCode(e.target.value)}
                placeholder="DQA-CERT-123456"
                className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-emerald-800 text-white rounded-lg cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{t('verifyBtn')}</span>
              </button>
            </form>
            {certError && <p className="text-xs text-red-700">{certError}</p>}
            {certResult && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 text-xs space-y-1">
                <div className="font-bold text-emerald-950">
                  Verified Certificate · {certResult.certificateNumber}
                </div>
                <div>
                  Student: <strong>{certResult.studentName}</strong>
                </div>
                <div>
                  Course: <strong>{certResult.courseTitle}</strong> · Grade {certResult.grade}
                </div>
                <div>Completion Date: {certResult.completionDate}</div>
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="bg-[#082B6B] text-blue-100 py-8 border-t border-emerald-400/35">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2.5">
            <img
              src="/darul-quran-logo.png"
              alt="Darul Quran Academy"
              className="w-8 h-7 rounded bg-white p-0.5 object-contain shrink-0"
            />
            <span>DARUL QURAN ACADEMY · دار القرآن أكاديمي</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <a
              href="/privacy-policy"
              onClick={(e) => {
                if (onNavigateRoute) {
                  e.preventDefault();
                  onNavigateRoute('/privacy-policy');
                }
              }}
              className="text-amber-200 hover:text-white underline"
            >
              Privacy Policy
            </a>
            <span>·</span>
            <a
              href="/terms-and-conditions"
              onClick={(e) => {
                if (onNavigateRoute) {
                  e.preventDefault();
                  onNavigateRoute('/terms-and-conditions');
                }
              }}
              className="text-amber-200 hover:text-white underline"
            >
              Terms &amp; Conditions
            </a>
            <span>·</span>
            <a
              href="/refund-policy"
              onClick={(e) => {
                if (onNavigateRoute) {
                  e.preventDefault();
                  onNavigateRoute('/refund-policy');
                }
              }}
              className="text-amber-200 hover:text-white underline"
            >
              Refund Policy
            </a>
            <span>·</span>
            <span>Contact: {policy.contactEmail} · {policy.contactPhone}</span>
          </div>
        </div>
      </footer>

      {/* Auth Modal */}
      {authModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full overflow-hidden shadow-2xl my-auto">
            <div
              className={`px-6 py-4 text-white flex items-center justify-between ${
                selectedPortal === 'teacher'
                  ? 'bg-[#064E3B]'
                  : selectedPortal === 'parent'
                    ? 'bg-gradient-to-r from-[#0B4AA2] to-[#059669]'
                    : selectedPortal === 'admin'
                      ? 'bg-[#3B0764]'
                      : 'bg-[#0F2547]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <img
                  src="/darul-quran-logo.png"
                  alt="Darul Quran Academy"
                  className="w-8 h-7 rounded bg-white p-0.5 object-contain shrink-0"
                />
                <h3 className="text-sm font-bold">
                  {(selectedPortal === 'parent'
                    ? t('parentPortalOption')
                    : selectedPortal === 'student'
                      ? t('portalStudentTitle')
                      : selectedPortal === 'teacher'
                        ? t('portalTeacherTitle')
                        : t('portalAdminTitle'))}{' '}
                  · {t('signIn')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="text-white/70 hover:text-white cursor-pointer"
                aria-label={t('close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {renderAuthCardBody(false)}
          </div>
        </div>
      )}

      {printableDoc && (
        <PrintableDocumentModal doc={printableDoc} onClose={() => setPrintableDoc(null)} />
      )}
    </div>
  );
}
