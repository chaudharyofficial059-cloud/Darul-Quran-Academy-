import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { ArrowRight, Lock, LogOut, ShieldAlert } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PortalSwitcherConfig, PortalSwitcherContext } from './components/PortalShell';
import { PublicAcademyView } from './components/PublicAcademyView';
import { AdminPortal } from './components/portals/AdminPortal';
import { ParentPortal } from './components/portals/ParentPortal';
import { StudentPortal } from './components/portals/StudentPortal';
import { TeacherPortal } from './components/portals/TeacherPortal';
import { auth, db, signOutUser } from './firebase';
import {
  DEFAULT_SAFEGUARDING_POLICY,
  ensureMadrasaUser,
  seedAcademyInitialData,
  subscribeCollectionAll,
  subscribeMadrasaCourses,
  subscribeSafeguardingPolicy,
} from './services/madrasaService';
import {
  MadrasaCourse,
  MadrasaUser,
  PortalType,
  ROLE_LABELS,
  SafeguardingPolicy,
  getPortalForRole,
  getPortalRoutePath,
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

  // Admin Portal Switcher state (strictly scoped to Admin route inspection only)
  const [adminPortalOverride, setAdminPortalOverride] = useState<PortalType>('admin');
  const [selectedPreviewUid, setSelectedPreviewUid] = useState('');
  const [allUsersForAdmin, setAllUsersForAdmin] = useState<MadrasaUser[]>([]);

  const autoSeededRef = useRef(false);

  const navigateToRoute = useCallback((path: string) => {
    if (typeof window === 'undefined') return;
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setCurrentPath(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const routePortal = useMemo(() => parsePortalRoute(currentPath), [currentPath]);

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
      if (!user) {
        setUserProfile(null);
        setAdminPortalOverride('admin');
        setSelectedPreviewUid('');
        setAllUsersForAdmin([]);
        setAuthReady(true);
        return;
      }

      try {
        const ensured = await ensureMadrasaUser(user);
        setUserProfile(ensured);

        unsubUserDoc = onSnapshot(
          doc(db, 'users', user.uid),
          (snap) => {
            if (snap.exists()) {
              setUserProfile(snap.data() as MadrasaUser);
            }
          },
          (err) => console.error('User profile listener error:', err)
        );
      } catch (err) {
        console.error('Auth profile error:', err);
        setUserProfile(null);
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

  // 3. Auto-seed initial Islamic courses & policy on first verified Super Admin sign-in
  useEffect(() => {
    if (
      authReady &&
      firebaseUser &&
      userProfile &&
      isAdminAccount &&
      coursesLoaded &&
      courses.length === 0 &&
      !autoSeededRef.current
    ) {
      autoSeededRef.current = true;
      void seedAcademyInitialData(userProfile);
    }
  }, [authReady, firebaseUser, userProfile, isAdminAccount, coursesLoaded, courses.length]);

  // 4. Subscribe directory users for Admin Portal Switcher
  useEffect(() => {
    if (!authReady || !firebaseUser || !isAdminAccount) {
      setAllUsersForAdmin([]);
      return;
    }
    return subscribeCollectionAll<MadrasaUser>('users', setAllUsersForAdmin);
  }, [authReady, firebaseUser, isAdminAccount]);

  const authorizedPortal: PortalType = userProfile
    ? getPortalForRole(userProfile.role)
    : 'student';

  // Strict route-to-role matching:
  // If user opens /admin, /teacher, /student, or /parent directly, their signed-in role MUST match routePortal.
  const hasPortalRouteMismatch = Boolean(
    userProfile && routePortal !== null && authorizedPortal !== routePortal
  );

  // Admin Portal Switcher is ONLY active on /admin or / (never bypasses /teacher, /student, or /parent route locks)
  const canUseAdminSwitcher = Boolean(
    isAdminAccount && !hasPortalRouteMismatch && (routePortal === null || routePortal === 'admin')
  );

  const effectivePortal: PortalType = userProfile
    ? canUseAdminSwitcher
      ? adminPortalOverride
      : authorizedPortal
    : 'student';

  const previewOptions = useMemo(() => {
    if (!canUseAdminSwitcher || effectivePortal === 'admin') return [];
    return allUsersForAdmin
      .filter((u) => {
        if (effectivePortal === 'teacher') {
          return u.role === 'male_teacher' || u.role === 'female_teacher';
        }
        if (effectivePortal === 'parent') return u.role === 'parent';
        return u.role === 'male_student' || u.role === 'female_student';
      })
      .map((u) => ({
        uid: u.uid,
        label: `${u.displayName} (${u.email})`,
      }));
  }, [canUseAdminSwitcher, effectivePortal, allUsersForAdmin]);

  const portalSwitcherValue: PortalSwitcherConfig | null = useMemo(() => {
    if (!canUseAdminSwitcher) return null;
    return {
      activePortal: effectivePortal,
      onSwitchPortal: (p) => {
        setAdminPortalOverride(p);
        if (p === 'admin') {
          setSelectedPreviewUid('');
          return;
        }
        const firstRealUser = allUsersForAdmin.find((u) => {
          if (!u.isActive || u.approvalStatus !== 'approved') return false;
          if (p === 'teacher') return u.role === 'male_teacher' || u.role === 'female_teacher';
          if (p === 'parent') return u.role === 'parent';
          return u.role === 'male_student' || u.role === 'female_student';
        });
        setSelectedPreviewUid(firstRealUser ? firstRealUser.uid : '');
      },
      previewOptions,
      selectedPreviewUid,
      onSelectPreviewUid: setSelectedPreviewUid,
    };
  }, [canUseAdminSwitcher, effectivePortal, previewOptions, selectedPreviewUid, allUsersForAdmin]);

  if (!authReady || (firebaseUser && !userProfile)) {
    return (
      <div className="min-h-screen bg-[#07152B] text-white flex flex-col items-center justify-center p-6 gap-4">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center">
          <span className="font-arabic text-3xl font-bold text-amber-300">اقرأ</span>
        </div>
        <div className="text-center">
          <div className="text-sm font-bold tracking-wider text-amber-300">DARUL QURAN ACADEMY</div>
          <div className="text-xs text-slate-300 mt-1">Loading secure portal session...</div>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !userProfile) {
    return (
      <PublicAcademyView
        courses={courses}
        policy={policy}
        dedicatedPortal={routePortal}
        onNavigateRoute={navigateToRoute}
      />
    );
  }

  if (!userProfile.isActive || userProfile.approvalStatus === 'deactivated') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-red-200 rounded-xl max-w-md w-full p-8 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-red-600 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">Account Deactivated</h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Your DARUL QURAN ACADEMY account ({userProfile.email}) is currently inactive. Please
            contact Academy Administration at {policy.contactEmail}.
          </p>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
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
              onClick={() => void signOutUser()}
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

  const resolveEffectiveProfile = (targetPortal: PortalType): MadrasaUser => {
    if (!canUseAdminSwitcher || targetPortal === 'admin') return userProfile;
    const picked = selectedPreviewUid
      ? allUsersForAdmin.find((u) => u.uid === selectedPreviewUid)
      : undefined;
    if (picked) {
      return picked;
    }
    return {
      ...userProfile,
      role:
        targetPortal === 'teacher'
          ? 'male_teacher'
          : targetPortal === 'parent'
            ? 'parent'
            : 'male_student',
      gender: 'male',
      approvalStatus: 'approved',
      displayName: `${userProfile.displayName} (Preview)`,
      ...(targetPortal === 'student'
        ? { studentCode: 'DQA-STU-PREVIEW', currentCourseId: courses[0]?.id }
        : {}),
    };
  };

  return (
    <PortalSwitcherContext.Provider value={portalSwitcherValue}>
      {effectivePortal === 'admin' ? (
        <AdminPortal
          admin={userProfile}
          firebaseUser={firebaseUser}
          courses={courses}
          policy={policy}
          onSignOut={() => void signOutUser()}
        />
      ) : effectivePortal === 'teacher' ? (
        <TeacherPortal
          teacher={resolveEffectiveProfile('teacher')}
          firebaseUser={firebaseUser}
          courses={courses}
          onSignOut={() => void signOutUser()}
        />
      ) : effectivePortal === 'parent' ? (
        <ParentPortal
          parent={resolveEffectiveProfile('parent')}
          firebaseUser={firebaseUser}
          courses={courses}
          policy={policy}
          onSignOut={() => void signOutUser()}
        />
      ) : (
        <StudentPortal
          student={resolveEffectiveProfile('student')}
          firebaseUser={firebaseUser}
          courses={courses}
          onSignOut={() => void signOutUser()}
        />
      )}
    </PortalSwitcherContext.Provider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
