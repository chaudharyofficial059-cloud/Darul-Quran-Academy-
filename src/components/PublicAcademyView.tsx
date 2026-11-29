import { FormEvent, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCheck,
  GraduationCap,
  Lock,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { signInWithGoogle, signOutUser } from '../firebase';
import {
  lookupAdmissionStatus,
  registerUserWithEmail,
  resetUserPassword,
  setPendingPortalHint,
  signInUserWithEmail,
  submitAdmissionApplication,
  uploadAcademyFile,
  verifyCertificatePublic,
} from '../services/madrasaService';
import {
  AdmissionApplication,
  AdmissionTracking,
  BOOTSTRAP_ADMIN_EMAIL,
  CertificateRecord,
  GenderType,
  INITIAL_MADRASA_COURSES,
  MadrasaCourse,
  PortalType,
  SafeguardingPolicy,
  getPortalForRole,
} from '../types/madrasa';
import { PWAInstallBanner } from './PWAInstallBanner';
import { PrintableDocumentModal, PrintableDocPayload } from './PrintableDocumentModal';

const HERO_IMAGE = '/src/assets/images/hero_islamic_academy_1795889734538.jpg';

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
  const displayCourses = courses.length > 0 ? courses : INITIAL_MADRASA_COURSES;

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [selectedPortal, setSelectedPortal] = useState<PortalType>(dedicatedPortal || 'student');
  const [authTab, setAuthTab] = useState<'signin' | 'register' | 'reset'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authGender, setAuthGender] = useState<GenderType>('male');
  const [authRole, setAuthRole] = useState<
    'male_student' | 'female_student' | 'parent' | 'male_teacher' | 'female_teacher'
  >('male_student');
  const [authPhone, setAuthPhone] = useState('');
  const [authMsg, setAuthMsg] = useState('');
  const [authErr, setAuthErr] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [copiedPortalUrl, setCopiedPortalUrl] = useState<string | null>(null);

  const configurePortalState = (portal: PortalType, tab: 'signin' | 'register' = 'signin') => {
    setSelectedPortal(portal);
    setAuthTab(portal === 'admin' ? 'signin' : tab);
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
    if (dedicatedPortal) {
      configurePortalState(dedicatedPortal, 'signin');
      setAuthModalOpen(false);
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
    setAuthErr('');
    setAuthBusy(true);
    try {
      if (selectedPortal !== 'admin') {
        setPendingPortalHint({
          role: authRole,
          gender: authGender,
        });
      } else {
        setPendingPortalHint(null);
      }
      await signInWithGoogle();
      setAuthModalOpen(false);
    } catch (err) {
      setPendingPortalHint(null);
      setAuthErr(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleEmailAuth = async (e: FormEvent) => {
    e.preventDefault();
    setAuthErr('');
    setAuthMsg('');
    const cleanEmail = authEmail.trim().toLowerCase();

    // Prevent Bootstrap Admin email from signing in inside Teacher/Student/Parent login UI
    if (
      authTab === 'signin' &&
      selectedPortal !== 'admin' &&
      cleanEmail === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()
    ) {
      setAuthErr(
        `Admin email (${cleanEmail}) is only authorized for /admin. Please sign in at /admin or use a dedicated ${selectedPortal} account.`
      );
      return;
    }

    setAuthBusy(true);
    try {
      if (authTab === 'signin') {
        const cred = await signInUserWithEmail(authEmail, authPassword);
        const { ensureMadrasaUser } = await import('../services/madrasaService');
        const profile = await ensureMadrasaUser(cred.user);
        const actualPortal = getPortalForRole(profile.role);
        if (dedicatedPortal && actualPortal !== dedicatedPortal) {
          await signOutUser();
          setAuthErr(
            `Access denied on /${dedicatedPortal}: ${cleanEmail} belongs to the ${actualPortal.toUpperCase()} Portal. Please use a ${dedicatedPortal} email or open /${actualPortal}.`
          );
          return;
        }
        setAuthModalOpen(false);
      } else if (authTab === 'register') {
        if (selectedPortal === 'admin') {
          setAuthErr('Admin accounts cannot self-register.');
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
        setAuthModalOpen(false);
      } else {
        await resetUserPassword(authEmail);
        setAuthMsg('Password reset link sent to ' + authEmail);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.includes('operation-not-allowed')) {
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
      setAdmError('Parent / Guardian consent is mandatory to submit an admission application.');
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
        admissionFeeInr: selectedCourse.admissionFeeInr,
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
        admissionFeeInr: selectedCourse.admissionFeeInr,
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
    const res = await lookupAdmissionStatus(trackCode);
    if (!res) setTrackError('No application found for ' + trackCode);
    else setTrackResult(res);
  };

  const handleCertLookup = async (e: FormEvent) => {
    e.preventDefault();
    setCertError('');
    setCertResult(null);
    const res = await verifyCertificatePublic(certCode);
    if (!res) setCertError('No active certificate found for code ' + certCode);
    else setCertResult(res);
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
          <div className="text-[11px] font-semibold text-slate-500 mb-1.5">Select Portal</div>
          <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg text-[11px] font-semibold">
            {(['student', 'teacher', 'parent', 'admin'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => openPortalAuth(p, authTab === 'register' && p !== 'admin' ? 'register' : 'signin')}
                className={`py-1.5 rounded-md capitalize cursor-pointer ${
                  selectedPortal === p ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex gap-1 p-1 bg-slate-100 rounded-lg text-xs font-medium">
        {(['signin', ...(selectedPortal !== 'admin' ? ['register' as const] : []), 'reset'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setAuthTab(t);
              setAuthErr('');
              setAuthMsg('');
            }}
            className={`flex-1 py-1.5 rounded-md cursor-pointer ${
              authTab === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {t === 'signin' ? 'Sign In' : t === 'register' ? 'Register' : 'Reset Password'}
          </button>
        ))}
      </div>

      {selectedPortal !== 'admin' && (
        <div className="grid grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-700 mb-1">Portal Role</label>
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
              {selectedPortal === 'student' && (
                <>
                  <option value="male_student">Male Student</option>
                  <option value="female_student">Female Student</option>
                </>
              )}
              {selectedPortal === 'teacher' && (
                <>
                  <option value="male_teacher">Male Teacher (Ustadh)</option>
                  <option value="female_teacher">Female Teacher (Ustadha)</option>
                </>
              )}
              {selectedPortal === 'parent' && (
                <option value="parent">Parent / Guardian</option>
              )}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-700 mb-1">Gender</label>
            <select
              value={authGender}
              onChange={(e) => setAuthGender(e.target.value as GenderType)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </div>
        </div>
      )}

      <form onSubmit={(e) => void handleEmailAuth(e)} className="space-y-3">
        {authTab === 'register' && selectedPortal !== 'admin' && (
          <>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={authName}
                onChange={(e) => setAuthName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mobile / WhatsApp</label>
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
            {selectedPortal.charAt(0).toUpperCase() + selectedPortal.slice(1)} Email Address
          </label>
          <input
            type="email"
            required
            value={authEmail}
            onChange={(e) => setAuthEmail(e.target.value)}
            placeholder={`Enter your ${selectedPortal} account email`}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
        </div>

        {authTab !== 'reset' && (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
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
            ? 'Please wait...'
            : authTab === 'signin'
              ? `Sign In to ${selectedPortal.charAt(0).toUpperCase() + selectedPortal.slice(1)} Portal`
              : authTab === 'register'
                ? `Create ${selectedPortal.charAt(0).toUpperCase() + selectedPortal.slice(1)} Account`
                : 'Send Password Reset Email'}
        </button>
      </form>

      <div className="relative flex py-1 items-center">
        <div className="flex-grow border-t border-slate-200" />
        <span className="shrink mx-3 text-[11px] text-slate-400">or instant verified login</span>
        <div className="flex-grow border-t border-slate-200" />
      </div>

      <button
        type="button"
        disabled={authBusy}
        onClick={() => void handleGoogleLogin()}
        className="w-full py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
      >
        Continue with Google ({selectedPortal === 'admin' ? 'Admin Only' : authRole.replace('_', ' ')})
      </button>
    </div>
  );

  // Dedicated Full-Page Role-Locked Login Screen for /admin, /teacher, /student, /parent
  if (dedicatedPortal) {
    const themeMap: Record<PortalType, { bg: string; headBg: string; title: string; subtitle: string }> = {
      student: {
        bg: 'from-[#07152B] via-[#0F2547] to-[#133262]',
        headBg: 'bg-[#0F2547]',
        title: 'Student Portal Login',
        subtitle: 'Live Zoom Sabak, Audio Sabak Recitation, Homework, Attendance & Progress.',
      },
      teacher: {
        bg: 'from-[#02261D] via-[#064E3B] to-[#065F46]',
        headBg: 'bg-[#064E3B]',
        title: 'Teacher Portal Login (Ustadh / Ustadha)',
        subtitle: 'Manage assigned Quran batches, start Live Zoom classes, mark attendance & grade work.',
      },
      parent: {
        bg: 'from-[#0F1B44] via-[#1E3A8A] to-[#1D4ED8]',
        headBg: 'bg-[#1E3A8A]',
        title: 'Parent / Guardian Portal Login',
        subtitle: 'Track linked children, open Student Portal links, inspect reports & pay fees online.',
      },
      admin: {
        bg: 'from-[#1F0438] via-[#3B0764] to-[#4C1D95]',
        headBg: 'bg-[#3B0764]',
        title: 'Super Admin / Admin Portal Login',
        subtitle: 'Authorized Academy Administration only. Teachers, Students & Parents must use their own portal URL.',
      },
    };
    const meta = themeMap[dedicatedPortal];

    return (
      <div className={`min-h-screen bg-gradient-to-b ${meta.bg} flex flex-col`}>
        <PWAInstallBanner portalLabel={meta.title} />

        <header className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 text-white max-w-6xl w-full mx-auto">
          <button
            type="button"
            onClick={() => onNavigateRoute?.('/')}
            className="inline-flex items-center gap-2 text-xs font-medium text-amber-200 hover:text-amber-100 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to DARUL QURAN ACADEMY Home</span>
          </button>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {(['student', 'teacher', 'parent', 'admin'] as const).map((p) => (
              <a
                key={p}
                href={`/${p}`}
                onClick={(e) => {
                  if (onNavigateRoute) {
                    e.preventDefault();
                    onNavigateRoute(`/${p}`);
                  }
                }}
                className={`px-2.5 py-1 rounded-md border capitalize ${
                  dedicatedPortal === p
                    ? 'bg-amber-400 text-slate-950 border-amber-300 font-bold'
                    : 'bg-white/10 text-white border-white/15 hover:bg-white/20'
                }`}
              >
                /{p}
              </a>
            ))}
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
          <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className={`${meta.headBg} text-white px-6 py-5 space-y-1.5`}>
              <div className="flex items-center justify-between">
                <span className="font-arabic text-2xl font-bold text-amber-300">دار القرآن أكاديمي</span>
                <span className="text-[11px] font-mono bg-white/15 px-2 py-0.5 rounded">
                  /{dedicatedPortal}
                </span>
              </div>
              <h1 className="text-lg font-bold">{meta.title}</h1>
              <p className="text-xs text-white/80 leading-relaxed">{meta.subtitle}</p>
            </div>
            {renderAuthCardBody(true)}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <PWAInstallBanner />
      {/* 3-Zone Top Header */}
      <header className="sticky top-0 z-40 bg-[#0A1931] text-white border-b border-amber-500/30">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <span className="font-arabic text-xl font-bold text-amber-300">اقرأ</span>
            <span className="font-display text-sm sm:text-base font-bold tracking-wide text-white">
              DARUL QURAN ACADEMY
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-200">
            <a href="#portals" className="hover:text-amber-300 transition-colors whitespace-nowrap shrink-0">
              4 Portals
            </a>
            <a href="#programs" className="hover:text-amber-300 transition-colors whitespace-nowrap shrink-0">
              Programs
            </a>
            <a href="#admissions" className="hover:text-amber-300 transition-colors whitespace-nowrap shrink-0">
              Online Admission
            </a>
            <a href="#verify" className="hover:text-amber-300 transition-colors whitespace-nowrap shrink-0">
              Track &amp; Verify
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openPortalAuth('student', 'signin')}
              className="px-4 py-2 text-xs font-semibold text-[#0A1931] bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Portal Sign In
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split */}
        <section className="bg-[#0F2547] text-white border-b border-amber-500/30 islamic-lattice-bg">
          <div className="max-w-7xl mx-auto px-6 py-12 lg:py-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
                <div className="flex items-center gap-3 text-amber-300">
                  <span className="font-arabic text-3xl font-bold leading-none">دار القرآن أكاديمي</span>
                </div>
                <p className="text-xs font-medium text-amber-200/90">
                  {policy.admissionBannerText}
                </p>
                <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight leading-[1.1] text-balance">
                  {policy.academyTagline}
                </h1>
                <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-xl">
                  {policy.academySubtitle}
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <a
                    href="#admissions"
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#0A1931] bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Apply for Admission</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => openPortalAuth('student', 'signin')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    <span>Student · Teacher · Parent · Admin Login</span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="relative h-72 sm:h-96 lg:h-full min-h-[340px] rounded-xl overflow-hidden border border-amber-400/30 bg-slate-900">
                  <img
                    src={HERO_IMAGE}
                    alt="Darul Quran Academy Islamic Study Hall"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-6">
                    <div className="text-xs text-amber-200 font-medium">
                      Live Zoom Classroom · Audio Sabak Recitation · Gender-Separated Batches
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 4-Column Metric Strip */}
            <div className="mt-12 pt-8 border-t border-white/15 grid grid-cols-2 lg:grid-cols-4 gap-6 text-xs">
              <div>
                <div className="text-slate-300 mb-1">Active Islamic Programs</div>
                <div className="text-2xl font-bold tabular-nums text-amber-300">
                  {displayCourses.length}
                </div>
              </div>
              <div>
                <div className="text-slate-300 mb-1">Safeguarding Policy</div>
                <div className="text-lg font-bold text-white">
                  {policy.enforceGenderSeparation ? 'Separate Male & Female' : 'Flexible Batches'}
                </div>
              </div>
              <div>
                <div className="text-slate-300 mb-1">Unified Portals</div>
                <div className="text-lg font-bold text-white">Student · Teacher · Parent · Admin</div>
              </div>
              <div>
                <div className="text-slate-300 mb-1">Admissions Desk</div>
                <div className="text-sm font-mono text-amber-200 truncate">{policy.contactEmail}</div>
              </div>
            </div>
          </div>
        </section>

        {/* Dedicated 4 Portals Entry Section */}
        <section id="portals" className="bg-white border-b border-slate-200 py-12">
          <div className="max-w-7xl mx-auto px-6">
            <div className="mb-7">
              <div className="text-xs font-semibold text-amber-700 mb-1">DEDICATED ROLE PORTALS</div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2547]">
                Choose Your Portal to Sign In or Register
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Separate secure dashboards for Students, Teachers (Ustadh/Ustadha), Parents/Guardians, and Academy Administration.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {/* Student Portal */}
              <div className="rounded-xl border border-blue-200 bg-gradient-to-b from-[#0A1931] to-[#133262] text-white p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-lg bg-amber-400/15 border border-amber-300/40 flex items-center justify-center text-amber-300">
                      <BookOpen className="w-5 h-5" />
                    </div>
                    <span className="text-[11px] font-mono text-amber-200/90">/student</span>
                  </div>
                  <h3 className="text-base font-bold text-amber-300">Student Portal</h3>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    Join Live Sabak, record &amp; submit Quran Audio Sabak, view homework, attendance, exams, and certificates.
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
                      className="flex-1 py-2 text-center text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-[#0A1931] rounded-lg"
                    >
                      Open /student
                    </a>
                    <button
                      type="button"
                      onClick={() => openPortalAuth('student', 'register')}
                      className="px-3 py-2 text-xs font-medium bg-white/10 hover:bg-white/20 text-white rounded-lg cursor-pointer"
                    >
                      Register
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyUrl('/student')}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-[11px] text-slate-200 bg-white/5 hover:bg-white/15 rounded-md cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedPortalUrl === '/student' ? 'Copied /student URL!' : 'Copy Student Portal URL'}</span>
                  </button>
                </div>
              </div>

              {/* Teacher Portal */}
              <div className="rounded-xl border border-emerald-200 bg-gradient-to-b from-[#043629] to-[#065F46] text-white p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-lg bg-amber-400/15 border border-amber-300/40 flex items-center justify-center text-amber-300">
                      <GraduationCap className="w-5 h-5" />
                    </div>
                    <span className="text-[11px] font-mono text-amber-200/90">/teacher</span>
                  </div>
                  <h3 className="text-base font-bold text-amber-300">Teacher Portal</h3>
                  <p className="text-xs text-emerald-100 leading-relaxed">
                    Ustadh &amp; Ustadha workspace: manage batches, live classes, mark attendance, review audio recitations &amp; grade work.
                  </p>
                </div>
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <a
                      href="/teacher"
                      onClick={(e) => {
                        if (onNavigateRoute) {
                          e.preventDefault();
                          onNavigateRoute('/teacher');
                        }
                      }}
                      className="flex-1 py-2 text-center text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-[#043629] rounded-lg"
                    >
                      Open /teacher
                    </a>
                    <button
                      type="button"
                      onClick={() => openPortalAuth('teacher', 'register')}
                      className="px-3 py-2 text-xs font-medium bg-white/10 hover:bg-white/20 text-white rounded-lg cursor-pointer"
                    >
                      Register
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyUrl('/teacher')}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-[11px] text-emerald-100 bg-white/5 hover:bg-white/15 rounded-md cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedPortalUrl === '/teacher' ? 'Copied /teacher URL!' : 'Copy Teacher Portal URL'}</span>
                  </button>
                </div>
              </div>

              {/* Parent Portal */}
              <div className="rounded-xl border border-sky-200 bg-gradient-to-b from-[#172554] to-[#1D4ED8] text-white p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-lg bg-amber-400/15 border border-amber-300/40 flex items-center justify-center text-amber-300">
                      <Users className="w-5 h-5" />
                    </div>
                    <span className="text-[11px] font-mono text-amber-200/90">/parent</span>
                  </div>
                  <h3 className="text-base font-bold text-amber-300">Parent Portal</h3>
                  <p className="text-xs text-blue-100 leading-relaxed">
                    Monitor children&apos;s Quran progress, attendance alerts, open My Child&apos;s Portal link, and pay monthly fees online.
                  </p>
                </div>
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <a
                      href="/parent"
                      onClick={(e) => {
                        if (onNavigateRoute) {
                          e.preventDefault();
                          onNavigateRoute('/parent');
                        }
                      }}
                      className="flex-1 py-2 text-center text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-[#172554] rounded-lg"
                    >
                      Open /parent
                    </a>
                    <button
                      type="button"
                      onClick={() => openPortalAuth('parent', 'register')}
                      className="px-3 py-2 text-xs font-medium bg-white/10 hover:bg-white/20 text-white rounded-lg cursor-pointer"
                    >
                      Register
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyUrl('/parent')}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-[11px] text-blue-100 bg-white/5 hover:bg-white/15 rounded-md cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedPortalUrl === '/parent' ? 'Copied /parent URL!' : 'Copy Parent Portal URL'}</span>
                  </button>
                </div>
              </div>

              {/* Admin Portal */}
              <div className="rounded-xl border border-purple-200 bg-gradient-to-b from-[#2E064F] to-[#4C1D95] text-white p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-lg bg-amber-400/15 border border-amber-300/40 flex items-center justify-center text-amber-300">
                      <UserCheck className="w-5 h-5" />
                    </div>
                    <span className="text-[11px] font-mono text-amber-200/90">/admin</span>
                  </div>
                  <h3 className="text-base font-bold text-amber-300">Admin Portal</h3>
                  <p className="text-xs text-purple-100 leading-relaxed">
                    Admissions approval, Demo Test Environment, Student/Teacher/Parent accounts, batches, fees &amp; audit logs.
                  </p>
                </div>
                <div className="space-y-2">
                  <a
                    href="/admin"
                    onClick={(e) => {
                      if (onNavigateRoute) {
                        e.preventDefault();
                        onNavigateRoute('/admin');
                      }
                    }}
                    className="block w-full py-2 text-center text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-[#2E064F] rounded-lg"
                  >
                    Open /admin
                  </a>
                  <button
                    type="button"
                    onClick={() => copyUrl('/admin')}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-[11px] text-purple-100 bg-white/5 hover:bg-white/15 rounded-md cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedPortalUrl === '/admin' ? 'Copied /admin URL!' : 'Copy Admin Portal URL'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Live Environment URLs Notice */}
            <div className="mt-6 bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <div className="font-semibold text-slate-900">
                  Portal Access URLs (Role-Isolated Login)
                </div>
                <div className="text-slate-600">
                  Each role must sign in with its own separate email on its dedicated URL:{' '}
                  <span className="font-mono text-slate-800">{originUrl}/student</span>,{' '}
                  <span className="font-mono text-slate-800">{originUrl}/teacher</span>,{' '}
                  <span className="font-mono text-slate-800">{originUrl}/parent</span>,{' '}
                  <span className="font-mono text-slate-800">{originUrl}/admin</span>.
                </div>
              </div>
              <a
                href="/student"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F2547] bg-white border border-slate-300 rounded-lg hover:bg-slate-100 shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Student Portal</span>
              </a>
            </div>
          </div>
        </section>

        {/* Programs Section */}
        <section id="programs" className="max-w-7xl mx-auto px-6 py-14">
          <div className="mb-8">
            <div className="text-xs font-semibold text-amber-700 mb-1">STRUCTURED ISLAMIC CURRICULUM</div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2547]">
              Academy Courses &amp; Tarbiyah Tracks
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {displayCourses.map((course) => (
              <article
                key={course.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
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
            <div className="mb-8">
              <div className="text-xs font-semibold text-amber-700 mb-1">ONLINE ADMISSION SYSTEM</div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2547]">
                Student Admission Application Form
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Submit your child&apos;s or your own application. Admissions Committee reviews every
                application, assigns a dedicated batch and Ustadh/Ustadha, and issues a Student ID.
              </p>
            </div>

            {submittedAdm ? (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2.5 text-emerald-900 font-bold text-base">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Admission Application Submitted Successfully</span>
                </div>
                <p className="text-xs text-slate-700">
                  Save your Application Number to track status or print your admission copy:
                </p>
                <div className="bg-white border border-emerald-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-[11px] text-slate-500">Application Number</div>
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
                      Print / Save Admission Form
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubmittedAdm(null)}
                      className="px-4 py-2 text-xs font-medium border border-slate-200 bg-white rounded-lg cursor-pointer"
                    >
                      Submit Another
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
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ID / Previous Certificate (PDF/Image)
                  </label>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-slate-600"
                  />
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
                      I confirm parent/guardian consent for enrollment and agree to Darul Quran
                      Academy&apos;s safeguarding, attendance, and Islamic conduct guidelines.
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
                    {submittingAdm ? 'Submitting Application...' : 'Submit Admission Application'}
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
              <h3>Track Admission Application</h3>
            </div>
            <form onSubmit={(e) => void handleTrackLookup(e)} className="flex gap-2">
              <input
                type="text"
                value={trackCode}
                onChange={(e) => setTrackCode(e.target.value)}
                placeholder="Enter Application # (e.g. DQA-2026-123456)"
                className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0F2547] text-white rounded-lg cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Track</span>
              </button>
            </form>
            {trackError && <p className="text-xs text-red-700">{trackError}</p>}
            {trackResult && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs space-y-1">
                <div className="font-bold text-slate-900">
                  {trackResult.studentName} · {trackResult.courseTitle}
                </div>
                <div>
                  Status: <strong className="uppercase text-amber-800">{trackResult.status}</strong>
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
              <h3>Verify Academy Certificate</h3>
            </div>
            <form onSubmit={(e) => void handleCertLookup(e)} className="flex gap-2">
              <input
                type="text"
                value={certCode}
                onChange={(e) => setCertCode(e.target.value)}
                placeholder="Enter Certificate Code (e.g. DQA-CERT-123456)"
                className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-emerald-800 text-white rounded-lg cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Verify</span>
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

      <footer className="bg-[#0A1931] text-slate-300 py-8 border-t border-amber-500/30">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-amber-300" />
            <span>DARUL QURAN ACADEMY · دار القرآن أكاديمي</span>
          </div>
          <div>Contact: {policy.contactEmail} · {policy.contactPhone}</div>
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
                    ? 'bg-[#1E3A8A]'
                    : selectedPortal === 'admin'
                      ? 'bg-[#3B0764]'
                      : 'bg-[#0F2547]'
              }`}
            >
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-amber-300" />
                <h3 className="text-sm font-bold capitalize">
                  {selectedPortal} Portal — Access
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="text-white/70 hover:text-white cursor-pointer"
                aria-label="Close sign in"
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
