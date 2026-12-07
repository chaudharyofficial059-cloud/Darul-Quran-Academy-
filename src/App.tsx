import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { ArrowRight, Lock, LogOut, Mail, ShieldAlert } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PrivacyPolicyView } from './components/PrivacyPolicyView';
import { PublicAcademyView } from './components/PublicAcademyView';
import { AdminPortal } from './components/portals/AdminPortal';
import { ParentPortal } from './components/portals/ParentPortal';
import { StudentPortal } from './components/portals/StudentPortal';
import { TeacherPortal } from './components/portals/TeacherPortal';
import { LanguageProvider } from './i18n/LanguageContext';
import { OperationType, auth, db, logFirestoreError, signInWithGoogle, signOutUser } from './firebase';
import {
  DEFAULT_SAFEGUARDING_POLICY,
  consumePendingAuthPortalTarget,
  ensureMadrasaUser,
  getPendingAuthPortalTarget,
  resendVerificationEmail,
  seedAcademyInitialData,
  setLastPortalAuthError,
  subscribeMadrasaCourses,
  subscribeSafeguardingPolicy,
} from './services/madrasaService';
import {
  AdmissionApplication,
  BOOTSTRAP_ADMIN_EMAIL,
  MadrasaCourse,
  MadrasaUser,
  ROLE_LABELS,
  SafeguardingPolicy,
  getPortalForRole,
  getPortalRoutePath,
  isStudentAccountDeactivated,
  parseLegalPolicyPath,
  parsePortalRoute,
} from './types/madrasa';

function AppContent() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<MadrasaUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [currentPath, setCurrentPath] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  const [courses, setCourses] = useState<MadrasaCourse[]>([]);
  const [coursesLoaded, setCoursesLoaded] = useState(false);
  const [policy, setPolicy] = useState<SafeguardingPolicy>(DEFAULT_SAFEGUARDING_POLICY);

  const [hasAdminDoc, setHasAdminDoc] = useState(false);
  const [adminCheckDone, setAdminCheckDone] = useState(false);
  const [adminVerifyNotice, setAdminVerifyNotice] = useState('');
  const [linkedAdmission, setLinkedAdmission] = useState<AdmissionApplication | null>(null);

  const autoSeededRef = useRef(false);

  const navigateToRoute = useCallback((path: string) => {
    if (typeof window === 'undefined') return;
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setCurrentPath(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleFullSignOut = useCallback(
    async (redirectPath?: string) => {
      consumePendingAuthPortalTarget();
      try {
        localStorage.removeItem('dqa_pending_portal_hint');
        localStorage.removeItem('dqa_pending_portal_target');
        localStorage.removeItem('dqa_last_portal_auth_error');
        sessionStorage.removeItem('dqa_pending_portal_hint');
        sessionStorage.removeItem('dqa_pending_portal_target');
        sessionStorage.removeItem('dqa_last_portal_auth_error');
      } catch {
        // ignore storage errors
      }
      setUserProfile(null);
      setHasAdminDoc(false);
      await signOutUser().catch(() => {});
      if (redirectPath) {
        navigateToRoute(redirectPath);
      }
    },
    [navigateToRoute]
  );

  useEffect(() => {
    const onPopState = () => {
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const routePortal = useMemo(() => parsePortalRoute(currentPath), [currentPath]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    let manifestEl = document.querySelector('link[rel="manifest"]');
    if (!manifestEl) {
      manifestEl = document.createElement('link');
      manifestEl.setAttribute('rel', 'manifest');
      document.head.appendChild(manifestEl);
    }
    manifestEl.setAttribute(
      'href',
      routePortal === 'parent' ? '/parent-manifest.webmanifest' : '/manifest.webmanifest'
    );
  }, [routePortal]);

  // 1. Public courses & safeguarding policy subscriptions
  useEffect(() => {
    const unsubCourses = subscribeMadrasaCourses((list) => {
      setCourses(list);
      setCoursesLoaded(true);
    });
    const unsubPolicy = subscribeSafeguardingPolicy(setPolicy);
    return () => {
      unsubCourses();
      unsubPolicy();
    };
  }, []);

  // 2. Firebase Auth + real-time user profile sync
  useEffect(() => {
    let unsubUserDoc: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubUserDoc) {
        unsubUserDoc();
        unsubUserDoc = null;
      }

      setFirebaseUser(user);
      setAdminVerifyNotice('');
      if (!user) {
        setUserProfile(null);
        setHasAdminDoc(false);
        setAdminCheckDone(true);
        setAuthReady(true);
        return;
      }
      setAdminCheckDone(false);

      const pendingTarget = getPendingAuthPortalTarget();
      const liveRoutePortal =
        typeof window !== 'undefined' ? parsePortalRoute(window.location.pathname) : null;
      const requestedPortal = pendingTarget || liveRoutePortal || undefined;

      try {
        const ensured = await ensureMadrasaUser(user, undefined, requestedPortal);
        if (pendingTarget) {
          const actualPortal = getPortalForRole(ensured.role);
          if (actualPortal !== pendingTarget) {
            const errMsg = `Access denied for ${pendingTarget.toUpperCase()} Portal: ${ensured.email} belongs to the ${actualPortal.toUpperCase()} Portal. Please use a dedicated ${pendingTarget} email or open /${actualPortal}.`;
            setLastPortalAuthError({ portal: pendingTarget, message: errMsg });
            consumePendingAuthPortalTarget();
            await signOutUser();
            setUserProfile(null);
            setAuthReady(true);
            return;
          }
          consumePendingAuthPortalTarget();
        }

        setUserProfile(ensured);
        try {
          const adminSnap = await getDoc(doc(db, 'admins', user.uid));
          setHasAdminDoc(adminSnap.exists());
        } catch {
          setHasAdminDoc(false);
        } finally {
          setAdminCheckDone(true);
        }

        unsubUserDoc = onSnapshot(
          doc(db, 'users', user.uid),
          (snap) => {
            if (snap.exists()) {
              setUserProfile(snap.data() as MadrasaUser);
            }
          },
          (err) => {
            logFirestoreError(err, OperationType.GET, `users/${user.uid}`);
          }
        );
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : 'Unable to verify portal account.';
        if (rawMsg.includes('ADMIN_PORTAL_UNAUTHORIZED')) {
          const cleanMsg = rawMsg.replace(/^ADMIN_PORTAL_UNAUTHORIZED:\s*/i, '');
          setLastPortalAuthError({
            portal: pendingTarget || liveRoutePortal || 'admin',
            message: cleanMsg,
          });
          consumePendingAuthPortalTarget();
          await signOutUser().catch(() => {});
        } else if (rawMsg.includes('STUDENT_PORTAL_LOCKED')) {
          const cleanMsg = rawMsg.replace(/^STUDENT_PORTAL_LOCKED:\s*/i, '');
          setLastPortalAuthError({
            portal: pendingTarget || liveRoutePortal || 'student',
            message: cleanMsg,
          });
          consumePendingAuthPortalTarget();
          await signOutUser().catch(() => {});
        } else {
          console.error('Auth profile error:', err);
        }
        setUserProfile(null);
        setHasAdminDoc(false);
        setAdminCheckDone(true);
      } finally {
        setAuthReady(true);
      }
    });

    return () => {
      unsubAuth();
      if (unsubUserDoc) unsubUserDoc();
    };
  }, []);

  const isAdminAccount =
    userProfile?.role === 'super_admin' || userProfile?.role === 'admin';

  const isVerifiedBootstrapAdmin = Boolean(
    firebaseUser?.emailVerified &&
      (firebaseUser.email || '').trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL
  );

  const isAdminRulesAuthorized = Boolean(
    isAdminAccount && adminCheckDone && (hasAdminDoc || isVerifiedBootstrapAdmin)
  );

  const needsAdminEmailVerification = Boolean(
    authReady &&
      firebaseUser &&
      userProfile &&
      isAdminAccount &&
      adminCheckDone &&
      !isAdminRulesAuthorized
  );

  // 3. Auto-seed initial Islamic courses & policy on first verified Super Admin sign-in
  useEffect(() => {
    if (
      authReady &&
      firebaseUser &&
      userProfile &&
      isAdminRulesAuthorized &&
      coursesLoaded &&
      courses.length === 0 &&
      !autoSeededRef.current
    ) {
      autoSeededRef.current = true;
      void seedAcademyInitialData(userProfile).catch((err) => {
        logFirestoreError(err, OperationType.WRITE, 'seedAcademyInitialData');
      });
    }
  }, [authReady, firebaseUser, userProfile, isAdminRulesAuthorized, coursesLoaded, courses.length]);

  const authorizedPortal = userProfile
    ? getPortalForRole(userProfile.role)
    : 'student';

  // Strict route-to-role matching:
  // If user opens /admin, /teacher, /student, or /parent directly, their signed-in role MUST match routePortal.
  const hasPortalRouteMismatch = Boolean(
    userProfile && routePortal !== null && authorizedPortal !== routePortal
  );

  const effectivePortal = authorizedPortal;

  // Real-time admission status sync for students (enforces Admin deactivation even if linked only on admission)
  useEffect(() => {
    const admId = userProfile?.admissionId;
    if (!firebaseUser || !userProfile || effectivePortal !== 'student' || !admId) {
      setLinkedAdmission(null);
      return;
    }
    const unsubAdm = onSnapshot(
      doc(db, 'admissions', admId),
      (snap) => {
        if (snap.exists()) {
          setLinkedAdmission(snap.data() as AdmissionApplication);
        } else {
          setLinkedAdmission(null);
        }
      },
      () => {
        // Ignore if student doesn't have read access to parent-submitted admission doc
        setLinkedAdmission(null);
      }
    );
    return () => unsubAdm();
  }, [firebaseUser, userProfile?.uid, userProfile?.admissionId, effectivePortal]);

  const wrapLang = (node: ReactNode) => (
    <LanguageProvider
      activeUserUid={userProfile?.uid}
      activeUserPreferredLanguage={userProfile?.preferredLanguage}
      canPersistProfileLanguage={Boolean(firebaseUser && userProfile && firebaseUser.uid === userProfile.uid)}
    >
      {node}
    </LanguageProvider>
  );

  const legalSection = parseLegalPolicyPath(currentPath);
  if (legalSection) {
    return wrapLang(
      <PrivacyPolicyView
        policy={policy}
        section={legalSection}
        onNavigateRoute={navigateToRoute}
      />
    );
  }

  if (!authReady || (firebaseUser && !userProfile) || (firebaseUser && !adminCheckDone)) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#082B6B] via-[#0B4AA2] to-[#065F46] text-white flex flex-col items-center justify-center p-6 gap-4">
        <div className="w-24 h-20 rounded-2xl bg-white shadow-xl border-2 border-emerald-400/50 flex items-center justify-center p-2">
          <img
            src="/darul-quran-logo.png"
            alt="Darul Quran Academy"
            className="w-full h-full object-contain"
          />
        </div>
        <div className="text-center">
          <div className="text-sm font-bold tracking-wider text-white">DARUL QURAN ACADEMY</div>
          <div className="text-xs text-emerald-200 mt-1">Loading secure portal session...</div>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !userProfile) {
    return wrapLang(
      <PublicAcademyView
        courses={courses}
        policy={policy}
        dedicatedPortal={routePortal}
        onNavigateRoute={navigateToRoute}
      />
    );
  }

  const isAccountDeactivated =
    isStudentAccountDeactivated(userProfile) ||
    (effectivePortal === 'student' && isStudentAccountDeactivated(linkedAdmission));

  if (isAccountDeactivated) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6 overflow-x-hidden">
        <div className="bg-white border-2 border-red-200 rounded-2xl max-w-md w-full p-6 sm:p-8 text-center space-y-4 shadow-lg">
          <div className="w-12 h-12 rounded-full bg-red-100 text-red-700 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold uppercase tracking-wider">
            <Lock className="w-3 h-3" />
            <span>Portal Access Locked</span>
          </div>
          <h1 className="text-lg font-bold text-slate-900">Account Deactivated by Admin</h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Your DARUL QURAN ACADEMY account ({userProfile.email}) has been deactivated by Academy
            Administration. All Student Portal classes, lessons, and features are locked until the
            Admin reactivates your account. Please contact Administration at {policy.contactEmail}.
          </p>
          <button
            type="button"
            onClick={() => void handleFullSignOut('/')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );
  }

  if (needsAdminEmailVerification) {
    return (
      <div className="min-h-screen bg-[#07152B] flex items-center justify-center p-6">
        <div className="bg-white border border-amber-200 rounded-2xl max-w-md w-full p-8 text-center space-y-4 shadow-2xl">
          <Mail className="w-10 h-10 text-amber-600 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">Admin Email Verification Required</h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            For Firestore security, Super Admin access for{' '}
            <strong className="font-mono">{userProfile.email}</strong> requires a verified email.
            Verify your email or sign in directly with Google.
          </p>
          {adminVerifyNotice && (
            <div className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
              {adminVerifyNotice}
            </div>
          )}
          <div className="flex flex-col gap-2 pt-2">
            <button
              type="button"
              onClick={() => void signInWithGoogle().catch((e) => setAdminVerifyNotice(e instanceof Error ? e.message : 'Google Sign-In failed.'))}
              className="w-full px-4 py-2 text-xs font-semibold bg-[#4C1D95] text-white rounded-lg hover:bg-[#3B0764] cursor-pointer"
            >
              Verify &amp; Continue with Google
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await resendVerificationEmail(firebaseUser);
                  setAdminVerifyNotice(`Verification email sent to ${firebaseUser.email}. Refresh after verifying.`);
                } catch (e) {
                  setAdminVerifyNotice(e instanceof Error ? e.message : 'Unable to send verification email.');
                }
              }}
              className="w-full px-4 py-2 text-xs font-semibold border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Send Verification Email
            </button>
            <button
              type="button"
              onClick={() => void handleFullSignOut('/')}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Strict Role-Locked Portal Guard
  if (hasPortalRouteMismatch && routePortal) {
    const targetRouteLabel = routePortal.charAt(0).toUpperCase() + routePortal.slice(1);
    const authorizedRoute = getPortalRoutePath(authorizedPortal);
    const authorizedLabel =
      authorizedPortal.charAt(0).toUpperCase() + authorizedPortal.slice(1);

    return (
      <div className="min-h-screen bg-[#07152B] flex items-center justify-center p-6">
        <div className="bg-white border border-red-200 rounded-2xl max-w-lg w-full p-8 space-y-5 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center text-red-700 shrink-0">
              <Lock className="w-6 h-6" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-red-700">
                Access Denied · Role Isolation Enforced
              </div>
              <h1 className="text-lg font-bold text-slate-900">
                {targetRouteLabel} Portal Requires a {targetRouteLabel} Account
              </h1>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs text-slate-700">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Signed-in Email</span>
              <span className="font-mono font-semibold text-slate-900">{userProfile.email}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Account Role</span>
              <span className="font-semibold text-slate-900">{ROLE_LABELS[userProfile.role]}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Requested Route</span>
              <span className="font-mono text-red-700">/{routePortal}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Authorized Portal</span>
              <span className="font-mono text-emerald-700">{authorizedRoute}</span>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            For security and safeguarding, one email cannot log into multiple portals. Sign out first to log into{' '}
            <strong className="font-mono">/{routePortal}</strong> with a separate {targetRouteLabel} email, or continue to your authorized{' '}
            <strong>{authorizedLabel} Portal</strong>.
          </p>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={() => navigateToRoute(authorizedRoute)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <span>Open {authorizedLabel} Portal</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void handleFullSignOut(`/${routePortal}`)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out &amp; Use {targetRouteLabel} Email</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return wrapLang(
    effectivePortal === 'admin' ? (
      <AdminPortal
        admin={userProfile}
        firebaseUser={firebaseUser}
        courses={courses}
        policy={policy}
        onSignOut={() => void handleFullSignOut('/')}
      />
    ) : effectivePortal === 'teacher' ? (
      <TeacherPortal
        teacher={userProfile}
        firebaseUser={firebaseUser}
        courses={courses}
        onSignOut={() => void handleFullSignOut('/')}
      />
    ) : effectivePortal === 'parent' ? (
      <ParentPortal
        parent={userProfile}
        firebaseUser={firebaseUser}
        courses={courses}
        policy={policy}
        onSignOut={() => void handleFullSignOut('/')}
      />
    ) : (
      <StudentPortal
        student={userProfile}
        firebaseUser={firebaseUser}
        courses={courses}
        onSignOut={() => void handleFullSignOut('/')}
      />
    )
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
