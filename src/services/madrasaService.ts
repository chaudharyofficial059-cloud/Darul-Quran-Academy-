import {
  EmailAuthProvider,
  User,
  createUserWithEmailAndPassword,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import {
  Unsubscribe,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import {
  OperationType,
  auth,
  createProvisionedAuthUser,
  db,
  handleFirestoreError,
  logFirestoreError,
  storage,
} from '../firebase';
import {
  AcademyBrandingSettings,
  AcademyFeeSettings,
  AdmissionApplication,
  AdmissionTracking,
  AttendanceRecord,
  AttendanceStatus,
  AudioLesson,
  AudioSubmission,
  AuditLogEntry,
  BOOTSTRAP_ADMIN_EMAIL,
  CertificateRecord,
  DEFAULT_ACADEMY_BRANDING,
  DEFAULT_FEE_SETTINGS,
  DEFAULT_GRADE_CONFIGURATION,
  DEMO_FEE_SCHEDULE,
  DemoCredentialAccount,
  DemoEnvironmentRecord,
  ExamResult,
  ExpenseRecord,
  FeeRecord,
  GenderType,
  GradeConfiguration,
  HomeworkAssignment,
  HomeworkSubmission,
  INITIAL_LIBRARY_RESOURCES,
  INITIAL_MADRASA_COURSES,
  LibraryResource,
  LoginActivityEntry,
  MADRASA_LIMITS,
  MadrasaAnnouncement,
  MadrasaBatch,
  MadrasaCourse,
  MadrasaExam,
  MadrasaLiveSession,
  MadrasaNotification,
  MadrasaSubject,
  MadrasaUser,
  OfficialAward,
  OfficialMarksheet,
  PortalType,
  QuranReadingLog,
  RecordedLesson,
  SafeguardingPolicy,
  StudentAccountArchiveStatus,
  StudentArchiveRecord,
  StudentProgressRecord,
  SupportMessage,
  TeacherRemark,
  TimetableEntry,
  UserRole,
  WatchProgress,
  getPortalForRole,
  isFeeSettledStatus,
  isStudentAccountDeactivated,
  recalculateMarksheetTotals,
} from '../types/madrasa';

export function sanitizeId(raw: string, maxLen = 80): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
  return cleaned || `item-${Date.now()}`;
}

export function clampStr(val: string | undefined | null, maxLen: number): string {
  return (val || '').trim().slice(0, maxLen);
}

export function getDocTimestampMs(value: unknown, fallbackId?: string): number {
  if (value && typeof value === 'object') {
    const maybeTs = value as { toMillis?: () => number; seconds?: number };
    if (typeof maybeTs.toMillis === 'function') {
      return maybeTs.toMillis();
    }
    if (typeof maybeTs.seconds === 'number') {
      return maybeTs.seconds * 1000;
    }
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return parsed;
  }
  if (fallbackId) {
    const match = fallbackId.match(/(\d{13})/);
    if (match) return Number(match[1]);
  }
  return 0;
}

export const DEFAULT_SAFEGUARDING_POLICY: SafeguardingPolicy = {
  enforceGenderSeparation: true,
  allowParentMessagingTeachers: true,
  requireAdminApprovalForTeachers: true,
  hideStudentPhotosPublicly: true,
  enableEmailSmsHooks: false,
  academyTagline: 'Excellence in Quranic Recitation, Tajweed, Hifz & Islamic Tarbiyah',
  academySubtitle:
    'A unified, safeguarding-first online Islamic Madrasa connecting students, qualified Ustadh & Ustadha instructors, parents, and academy administration.',
  admissionBannerText: 'Admissions Open · 2026–2027 Academic Term · Separate Male & Female Batches',
  contactEmail: 'admissions@darulquranacademy.org',
  contactPhone: '+91 98000 11223',
};

// ---------------- AUTHENTICATION HELPERS ----------------

export type RegistrationHint = {
  role?: 'male_student' | 'female_student' | 'parent' | 'male_teacher' | 'female_teacher';
  gender?: GenderType;
  phone?: string;
  displayName?: string;
};

export interface ProvisionedAccountEntry {
  email: string;
  displayName?: string;
  gender?: GenderType;
  role: UserRole;
  phone?: string;
  currentCourseId?: string;
  studentCode?: string;
  placeholderStudentUid?: string;
  admissionId?: string;
  admissionFeeId?: string;
  studentActivated?: boolean;
  activatedAt?: unknown;
  assignedBatchIds?: string[];
  assignedTeacherUid?: string;
  assignedTeacherName?: string;
  linkedParentUids?: string[];
  linkedParentNames?: string[];
  linkedStudentIds?: string[];
  updatedAt?: unknown;
}

const PORTAL_HINT_STORAGE_KEY = 'dqa_pending_portal_hint';
const PORTAL_TARGET_STORAGE_KEY = 'dqa_pending_portal_target';
const PORTAL_AUTH_ERROR_STORAGE_KEY = 'dqa_last_portal_auth_error';
const pendingHintsByEmail = new Map<string, RegistrationHint>();
const inFlightEnsureByUid = new Map<string, Promise<MadrasaUser>>();
let activePortalHint: RegistrationHint | null = null;
let activeAuthPortalTarget: PortalType | null = null;

export interface PortalAuthErrorPayload {
  portal: PortalType;
  message: string;
}

export function setPendingPortalHint(hint: RegistrationHint | null): void {
  activePortalHint = hint;
  try {
    if (hint) {
      sessionStorage.setItem(PORTAL_HINT_STORAGE_KEY, JSON.stringify(hint));
    } else {
      sessionStorage.removeItem(PORTAL_HINT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage unavailability in restricted contexts
  }
}

export function consumePendingPortalHint(): RegistrationHint | null {
  let result = activePortalHint;
  activePortalHint = null;
  try {
    if (!result) {
      const raw = sessionStorage.getItem(PORTAL_HINT_STORAGE_KEY);
      if (raw) result = JSON.parse(raw) as RegistrationHint;
    }
    sessionStorage.removeItem(PORTAL_HINT_STORAGE_KEY);
  } catch {
    // Ignore parse/storage errors
  }
  return result;
}

export function setPendingAuthPortalTarget(portal: PortalType | null): void {
  activeAuthPortalTarget = portal;
  try {
    if (portal) {
      sessionStorage.setItem(PORTAL_TARGET_STORAGE_KEY, portal);
    } else {
      sessionStorage.removeItem(PORTAL_TARGET_STORAGE_KEY);
    }
  } catch {
    // Ignore storage unavailability
  }
}

export function getPendingAuthPortalTarget(): PortalType | null {
  if (activeAuthPortalTarget) return activeAuthPortalTarget;
  try {
    const raw = sessionStorage.getItem(PORTAL_TARGET_STORAGE_KEY);
    if (raw === 'admin' || raw === 'teacher' || raw === 'student' || raw === 'parent') {
      return raw;
    }
  } catch {
    // Ignore storage unavailability
  }
  return null;
}

export function consumePendingAuthPortalTarget(): PortalType | null {
  const result = getPendingAuthPortalTarget();
  activeAuthPortalTarget = null;
  try {
    sessionStorage.removeItem(PORTAL_TARGET_STORAGE_KEY);
  } catch {
    // Ignore storage unavailability
  }
  return result;
}

export function setLastPortalAuthError(payload: PortalAuthErrorPayload | null): void {
  try {
    if (payload) {
      sessionStorage.setItem(PORTAL_AUTH_ERROR_STORAGE_KEY, JSON.stringify(payload));
    } else {
      sessionStorage.removeItem(PORTAL_AUTH_ERROR_STORAGE_KEY);
    }
  } catch {
    // Ignore storage unavailability
  }
}

export function consumeLastPortalAuthError(): PortalAuthErrorPayload | null {
  try {
    const raw = sessionStorage.getItem(PORTAL_AUTH_ERROR_STORAGE_KEY);
    sessionStorage.removeItem(PORTAL_AUTH_ERROR_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PortalAuthErrorPayload>;
    if (
      parsed.message &&
      (parsed.portal === 'admin' ||
        parsed.portal === 'teacher' ||
        parsed.portal === 'student' ||
        parsed.portal === 'parent')
    ) {
      return { portal: parsed.portal, message: parsed.message };
    }
  } catch {
    // Ignore parse/storage errors
  }
  return null;
}

export async function registerUserWithEmail(input: {
  email: string;
  password: string;
  displayName: string;
  gender: GenderType;
  role: 'male_student' | 'female_student' | 'parent' | 'male_teacher' | 'female_teacher';
  phone?: string;
}) {
  const emailLower = input.email.trim().toLowerCase();
  if (!emailLower || !emailLower.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  if (emailLower === BOOTSTRAP_ADMIN_EMAIL) {
    throw new Error('This email address is reserved for the Super Admin Portal (/admin).');
  }
  if (input.role === 'male_student' || input.role === 'female_student') {
    throw new Error(
      'STUDENT_PORTAL_LOCKED: Student accounts cannot self-register. A Parent must log in at /parent, submit the child’s Admission Form, wait for Admin approval, and complete the Admission Fee payment first.'
    );
  }
  const allowedSelfRoles = [
    'parent',
    'male_teacher',
    'female_teacher',
  ] as const;
  if (!allowedSelfRoles.includes(input.role as (typeof allowedSelfRoles)[number])) {
    throw new Error('Selected registration role is invalid.');
  }

  const targetPortal = getPortalForRole(input.role);
  const hint: RegistrationHint = {
    role: input.role,
    gender: input.gender,
    phone: input.phone,
    displayName: input.displayName,
  };
  pendingHintsByEmail.set(emailLower, hint);
  setPendingAuthPortalTarget(targetPortal);

  try {
    const cred = await createUserWithEmailAndPassword(auth, emailLower, input.password);
    await updateProfile(cred.user, {
      displayName: clampStr(input.displayName, MADRASA_LIMITS.nameMax),
    });
    try {
      await sendEmailVerification(cred.user);
    } catch {
      // Non-fatal if verification rate-limited
    }
    const profile = await ensureMadrasaUser(cred.user, hint, targetPortal);
    return { user: cred.user, profile };
  } finally {
    pendingHintsByEmail.delete(emailLower);
  }
}

export async function signInUserWithEmail(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
}

export async function resetUserPassword(email: string) {
  return sendPasswordResetEmail(auth, email.trim());
}

export async function resendVerificationEmail(user: User) {
  return sendEmailVerification(user);
}

export async function changeCurrentUserPassword(
  user: User,
  currentPassword: string,
  newPassword: string
) {
  if (!user.email) throw new Error('Email credential required to change password.');
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}

async function reconcileStudentPlaceholderUid(
  realUid: string,
  displayName: string,
  provisioned: Partial<MadrasaUser> & {
    placeholderStudentUid?: string;
    admissionId?: string;
  }
): Promise<void> {
  const placeholderUid = provisioned.placeholderStudentUid;
  if (!placeholderUid || !placeholderUid.startsWith('stu-') || placeholderUid === realUid) {
    return;
  }

  for (const batchId of provisioned.assignedBatchIds || []) {
    try {
      const batchRef = doc(db, 'batches', batchId);
      const batchSnap = await getDoc(batchRef);
      if (batchSnap.exists()) {
        const bData = batchSnap.data() as MadrasaBatch;
        if (bData.studentUids.includes(placeholderUid) || !bData.studentUids.includes(realUid)) {
          const nextUids = Array.from(
            new Set([...bData.studentUids.filter((id) => id !== placeholderUid), realUid])
          );
          const nextParents = Array.from(
            new Set([...(bData.linkedParentUids || []), ...(provisioned.linkedParentUids || [])].filter(Boolean))
          );
          await updateDoc(batchRef, {
            studentUids: nextUids,
            ...(nextParents.length > 0 ? { linkedParentUids: nextParents } : {}),
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch {
      // Non-fatal: admin sync fallback will also reconcile
    }
  }

  if (provisioned.admissionId) {
    try {
      const feeId = sanitizeId(`fee-adm-${provisioned.admissionId}`);
      const feeRef = doc(db, 'fee_records', feeId);
      const feeSnap = await getDoc(feeRef);
      if (feeSnap.exists()) {
        const fData = feeSnap.data() as FeeRecord;
        if (fData.studentUid === placeholderUid) {
          await updateDoc(feeRef, {
            studentUid: realUid,
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch {
      // Non-fatal: admin sync fallback will also reconcile
    }
  }

  if (provisioned.currentCourseId) {
    try {
      const progId = sanitizeId(`prog-${realUid.slice(0, 20)}-${provisioned.currentCourseId.slice(0, 20)}`);
      const progRef = doc(db, 'student_progress', progId);
      const progSnap = await getDoc(progRef);
      if (!progSnap.exists()) {
        await setDoc(progRef, {
          id: progId,
          studentUid: realUid,
          studentName: displayName,
          ...(provisioned.linkedParentUids?.length ? { linkedParentUids: provisioned.linkedParentUids } : {}),
          courseId: provisioned.currentCourseId,
          courseTitle: provisioned.currentCourseId,
          teacherUid: provisioned.assignedTeacherUid || realUid,
          currentLesson: 'Lesson 01 · Orientation & Assessment',
          completedLessonsCount: 0,
          totalLessonsCount: 30,
          memorizationSurah: 'Al-Fatihah',
          memorizationPages: 0,
          readingAccuracyPct: 0,
          tajweedScorePct: 0,
          revisionNotes: 'Initial placement created upon admission.',
          overallPct: 0,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-fatal
    }
  }

  for (const parentUid of provisioned.linkedParentUids || []) {
    if (!parentUid || parentUid === realUid) continue;
    try {
      const parentRef = doc(db, 'users', parentUid);
      const parentSnap = await getDoc(parentRef);
      if (parentSnap.exists()) {
        const pData = parentSnap.data() as MadrasaUser;
        const nextKids = Array.from(
          new Set([...(pData.linkedStudentIds || []).filter((id) => id !== placeholderUid), realUid])
        );
        await updateDoc(parentRef, {
          linkedStudentIds: nextKids,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-fatal: admin sync fallback will also reconcile
    }
  }
}

export async function ensureMadrasaUser(
  user: User,
  registrationHint?: RegistrationHint,
  requestedPortal?: PortalType
): Promise<MadrasaUser> {
  const existingPromise = inFlightEnsureByUid.get(user.uid);
  if (existingPromise) return existingPromise;

  const task: Promise<MadrasaUser> = (async (): Promise<MadrasaUser> => {
    const emailLower = (user.email || '').trim().toLowerCase();
    const portalTarget = requestedPortal || getPendingAuthPortalTarget() || undefined;
    const resolvedHint =
      registrationHint || pendingHintsByEmail.get(emailLower) || consumePendingPortalHint() || undefined;
    pendingHintsByEmail.delete(emailLower);
    const isBootstrapAdmin = Boolean(user.emailVerified) && emailLower === BOOTSTRAP_ADMIN_EMAIL;

    let isInAdminTable = false;
    try {
      const adminSnap = await getDoc(doc(db, 'admins', user.uid));
      isInAdminTable = adminSnap.exists();
    } catch {
      isInAdminTable = false;
    }

    if (isBootstrapAdmin && !isInAdminTable) {
      await setDoc(doc(db, 'admins', user.uid), {
        uid: user.uid,
        email: emailLower,
        role: 'super_admin',
        createdAt: serverTimestamp(),
      }).then(() => {
        isInAdminTable = true;
      }).catch(() => {});
    }

    // Check if an Admin pre-provisioned an account or admission for this email
    let provisioned: (Partial<MadrasaUser> & {
      placeholderStudentUid?: string;
      admissionId?: string;
      admissionFeeId?: string;
      studentActivated?: boolean;
      activatedAt?: unknown;
    }) | null = null;
    if (emailLower) {
      try {
        const provSnap = await getDoc(doc(db, 'provisioned_accounts', emailLower));
        if (provSnap.exists()) {
          provisioned = provSnap.data() as Partial<MadrasaUser> & {
            placeholderStudentUid?: string;
            admissionId?: string;
            admissionFeeId?: string;
            studentActivated?: boolean;
            activatedAt?: unknown;
          };
        }
      } catch {
        provisioned = null;
      }
    }

    const userRef = doc(db, 'users', user.uid);
    const existingSnap = await getDoc(userRef);

    if (existingSnap.exists()) {
      let data = existingSnap.data() as MadrasaUser;
      // Never allow client registration hints to overwrite an existing account's role.
      // Only trusted Super Admin verification or admins/{uid} table updates can elevate Admin access.
      if (isBootstrapAdmin && data.role !== 'super_admin') {
        await updateDoc(userRef, {
          role: 'super_admin',
          approvalStatus: 'approved',
          isActive: true,
          updatedAt: serverTimestamp(),
        });
        data = { ...data, role: 'super_admin' as const, approvalStatus: 'approved' as const, isActive: true };
      } else if (isInAdminTable && data.role !== 'admin' && data.role !== 'super_admin') {
        await updateDoc(userRef, {
          role: 'admin',
          approvalStatus: 'approved',
          isActive: true,
          updatedAt: serverTimestamp(),
        });
        data = { ...data, role: 'admin' as const, approvalStatus: 'approved' as const, isActive: true };
      } else if (provisioned) {
        const mergedUpdates: Partial<MadrasaUser> = {
          ...(provisioned.studentCode ? { studentCode: provisioned.studentCode } : {}),
          ...(provisioned.currentCourseId ? { currentCourseId: provisioned.currentCourseId } : {}),
          ...(provisioned.assignedTeacherUid ? { assignedTeacherUid: provisioned.assignedTeacherUid } : {}),
          ...(provisioned.assignedTeacherName ? { assignedTeacherName: provisioned.assignedTeacherName } : {}),
          ...(provisioned.admissionId ? { admissionId: provisioned.admissionId } : {}),
          ...(provisioned.admissionFeeId ? { admissionFeeId: provisioned.admissionFeeId } : {}),
          ...(typeof provisioned.studentActivated === 'boolean' ? { studentActivated: provisioned.studentActivated } : {}),
          ...(provisioned.activatedAt ? { activatedAt: provisioned.activatedAt } : {}),
          ...(provisioned.assignedBatchIds?.length
            ? {
                assignedBatchIds: Array.from(
                  new Set([...(data.assignedBatchIds || []), ...provisioned.assignedBatchIds])
                ),
              }
            : {}),
          ...(provisioned.linkedParentUids?.length
            ? {
                linkedParentUids: Array.from(
                  new Set([...(data.linkedParentUids || []), ...provisioned.linkedParentUids])
                ),
              }
            : {}),
          ...(provisioned.linkedParentNames?.length
            ? {
                linkedParentNames: Array.from(
                  new Set([...(data.linkedParentNames || []), ...provisioned.linkedParentNames])
                ),
              }
            : {}),
        };
        try {
          await updateDoc(userRef, {
            ...mergedUpdates,
            updatedAt: serverTimestamp(),
          });
          await reconcileStudentPlaceholderUid(user.uid, data.displayName, provisioned);
          await deleteDoc(doc(db, 'provisioned_accounts', emailLower)).catch(() => {});
          data = { ...data, ...mergedUpdates };
        } catch {
          // Keep existing profile if claim update was blocked
        }
      }
      if (
        (data.role === 'male_student' || data.role === 'female_student') &&
        !data.isDemo
      ) {
        if (data.studentActivated === false) {
          throw new Error(
            'STUDENT_PORTAL_LOCKED: Student Portal is locked until the Admission Fee payment is completed and your Parent activates your Student login link inside /parent.'
          );
        }
        if (
          data.studentActivated !== true &&
          !data.studentCode &&
          !data.admissionId &&
          (!data.assignedBatchIds || data.assignedBatchIds.length === 0)
        ) {
          throw new Error(
            'STUDENT_PORTAL_LOCKED: Student Portal is locked. Self-created student accounts require a Parent-submitted Admission Form, Admin approval, and verified Admission Fee payment.'
          );
        }
      }
      return data;
    }

    if (!emailLower) {
      throw new Error('Authenticated account must include a verified email address.');
    }

    const hasAdminAuthorization =
      isBootstrapAdmin ||
      isInAdminTable ||
      provisioned?.role === 'admin' ||
      provisioned?.role === 'super_admin';

    // Never auto-create a fallback student profile when an unauthorized user tries Admin Portal login.
    if (portalTarget === 'admin' && !hasAdminAuthorization) {
      throw new Error(
        `ADMIN_PORTAL_UNAUTHORIZED: ${emailLower} is not authorized for Admin Portal access. Please sign in with an authorized Admin email or open /student, /teacher, or /parent.`
      );
    }

    if (!isBootstrapAdmin && !isInAdminTable) {
      if (provisioned?.role === 'male_student' || provisioned?.role === 'female_student') {
        if (isStudentAccountDeactivated(provisioned)) {
          throw new Error(
            'STUDENT_PORTAL_LOCKED: Your student account has been deactivated by the Admin. Access will unlock automatically once Admin activates your account.'
          );
        }
        if (!provisioned.isDemo && provisioned.studentActivated === false) {
          throw new Error(
            'STUDENT_PORTAL_LOCKED: Your admission has been approved, but the Student Portal stays locked until the Admission Fee payment is completed and your Parent activates your Student link in /parent.'
          );
        }
      } else if (!provisioned?.role) {
        const attemptingStudentLogin =
          portalTarget === 'student' ||
          resolvedHint?.role === 'male_student' ||
          resolvedHint?.role === 'female_student' ||
          (!portalTarget && !resolvedHint);
        if (attemptingStudentLogin) {
          throw new Error(
            'STUDENT_PORTAL_LOCKED: Student Portal is locked. A Parent must log in at /parent, submit the child’s Admission Form, get Admin approval, and pay the Admission Fee before a student can sign in.'
          );
        }
      }
    }

    let safeHintRole: UserRole =
      resolvedHint?.role &&
      ['parent', 'male_teacher', 'female_teacher'].includes(resolvedHint.role)
        ? resolvedHint.role
        : 'parent';

    if (!provisioned?.role && portalTarget) {
      if (portalTarget === 'teacher' && safeHintRole !== 'male_teacher' && safeHintRole !== 'female_teacher') {
        safeHintRole = resolvedHint?.gender === 'female' ? 'female_teacher' : 'male_teacher';
      } else if (portalTarget === 'parent') {
        safeHintRole = 'parent';
      }
    }

    let assignedRole: UserRole = safeHintRole;
    let gender: GenderType =
      resolvedHint?.gender || (assignedRole.startsWith('female') ? 'female' : 'male');
    let approvalStatus: 'approved' | 'pending' = 'approved';

    if (isBootstrapAdmin) {
      assignedRole = 'super_admin';
      approvalStatus = 'approved';
    } else if (isInAdminTable) {
      assignedRole = 'admin';
      approvalStatus = 'approved';
    } else if (provisioned?.role) {
      assignedRole = provisioned.role;
      gender = provisioned.gender || gender;
      approvalStatus = 'approved';
    } else if (assignedRole === 'male_teacher' || assignedRole === 'female_teacher') {
      approvalStatus = 'pending';
    }

    const newUser: MadrasaUser = {
      uid: user.uid,
      displayName: clampStr(
        provisioned?.displayName || resolvedHint?.displayName || user.displayName || emailLower.split('@')[0] || 'Member',
        MADRASA_LIMITS.nameMax
      ),
      arabicName: provisioned?.arabicName || '',
      email: clampStr(emailLower, MADRASA_LIMITS.emailMax),
      phone: clampStr(provisioned?.phone || resolvedHint?.phone || '', MADRASA_LIMITS.phoneMax),
      whatsapp: provisioned?.whatsapp || '',
      address: provisioned?.address || '',
      dateOfBirth: provisioned?.dateOfBirth || '',
      gender,
      role: assignedRole,
      approvalStatus,
      isActive: true,
      ...(user.photoURL ? { photoURL: clampStr(user.photoURL, MADRASA_LIMITS.urlMax) } : {}),
      ...(provisioned?.studentCode ? { studentCode: provisioned.studentCode } : {}),
      ...(provisioned?.assignedBatchIds ? { assignedBatchIds: provisioned.assignedBatchIds } : {}),
      ...(provisioned?.assignedTeacherUid ? { assignedTeacherUid: provisioned.assignedTeacherUid } : {}),
      ...(provisioned?.assignedTeacherName ? { assignedTeacherName: provisioned.assignedTeacherName } : {}),
      ...(provisioned?.currentCourseId ? { currentCourseId: provisioned.currentCourseId } : {}),
      ...(provisioned?.linkedStudentIds ? { linkedStudentIds: provisioned.linkedStudentIds } : {}),
      ...(provisioned?.linkedParentUids ? { linkedParentUids: provisioned.linkedParentUids } : {}),
      ...(provisioned?.linkedParentNames ? { linkedParentNames: provisioned.linkedParentNames } : {}),
      ...(provisioned?.admissionId ? { admissionId: provisioned.admissionId } : {}),
      ...(provisioned?.admissionFeeId ? { admissionFeeId: provisioned.admissionFeeId } : {}),
      ...(typeof provisioned?.studentActivated === 'boolean' ? { studentActivated: provisioned.studentActivated } : {}),
      ...(provisioned?.activatedAt ? { activatedAt: provisioned.activatedAt } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(userRef, newUser);
      if (provisioned) {
        await reconcileStudentPlaceholderUid(user.uid, newUser.displayName, provisioned);
        await deleteDoc(doc(db, 'provisioned_accounts', emailLower)).catch(() => {});
      }
      return newUser;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}`);
    }
  })().finally(() => {
    inFlightEnsureByUid.delete(user.uid);
  });

  inFlightEnsureByUid.set(user.uid, task);
  return task;
}

export async function recordLoginActivity(user: MadrasaUser): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
  const id = sanitizeId(`login-${user.uid.slice(0, 12)}-${Date.now()}`);
  const entry: LoginActivityEntry = {
    id,
    uid: user.uid,
    email: user.email,
    role: user.role,
    deviceSummary: clampStr(navigator.userAgent || 'Web Browser', 160),
    createdAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'login_activity', id), entry).catch(() => {});
}

export async function updateOwnUserProfile(
  uid: string,
  updates: Partial<
    Pick<
      MadrasaUser,
      'displayName' | 'arabicName' | 'phone' | 'whatsapp' | 'address' | 'dateOfBirth' | 'preferredLanguage' | 'photoURL'
    >
  >
): Promise<void> {
  await updateDoc(doc(db, 'users', uid), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
}

export async function adminCreateOrProvisionAccount(input: {
  admin: MadrasaUser;
  email: string;
  displayName: string;
  gender: GenderType;
  role: UserRole;
  phone?: string;
  currentCourseId?: string;
  password?: string;
  existingUsers: MadrasaUser[];
}): Promise<{
  mode:
    | 'updated_existing'
    | 'created_with_password'
    | 'provisioned_google_only'
    | 'provisioned_existing_auth'
    | 'provisioned_pending_signin';
  message: string;
}> {
  const emailLower = input.email.trim().toLowerCase();
  const displayName = clampStr(input.displayName || emailLower.split('@')[0] || 'Member', MADRASA_LIMITS.nameMax);
  const phone = clampStr(input.phone || '', MADRASA_LIMITS.phoneMax);
  const password = (input.password || '').trim();

  const existing = input.existingUsers.find((u) => u.email.trim().toLowerCase() === emailLower);
  if (existing) {
    await updateDoc(doc(db, 'users', existing.uid), {
      displayName: displayName || existing.displayName,
      gender: input.gender,
      role: input.role,
      phone: phone || existing.phone || '',
      ...(input.currentCourseId ? { currentCourseId: input.currentCourseId } : {}),
      approvalStatus: 'approved',
      isActive: true,
      updatedAt: serverTimestamp(),
    });
    await deleteDoc(doc(db, 'provisioned_accounts', emailLower)).catch(() => {});
    await logAuditEvent({
      actorUid: input.admin.uid,
      actorEmail: input.admin.email,
      actorRole: input.admin.role,
      action: 'UPDATE_USER_ROLE',
      targetType: 'users',
      targetId: existing.uid,
      summary: `Updated ${emailLower} to ${input.role} (approved)`,
    });
    return {
      mode: 'updated_existing',
      message: `${emailLower} already existed and is now active as ${input.role.replace('_', ' ')} in the directory.`,
    };
  }

  const writeProvisionedDoc = async () => {
    await setDoc(doc(db, 'provisioned_accounts', emailLower), {
      email: emailLower,
      displayName,
      gender: input.gender,
      role: input.role,
      phone,
      ...(input.currentCourseId ? { currentCourseId: input.currentCourseId } : {}),
      updatedAt: serverTimestamp(),
    });
  };

  if (password.length >= 6) {
    try {
      const created = await createProvisionedAuthUser(emailLower, password, displayName);
      const newUser: MadrasaUser = {
        uid: created.uid,
        displayName,
        arabicName: '',
        email: emailLower,
        phone,
        whatsapp: '',
        address: '',
        dateOfBirth: '',
        gender: input.gender,
        role: input.role,
        approvalStatus: 'approved',
        isActive: true,
        ...(input.currentCourseId ? { currentCourseId: input.currentCourseId } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'users', created.uid), newUser);
      if (input.role === 'admin' || input.role === 'super_admin') {
        await setDoc(doc(db, 'admins', created.uid), {
          uid: created.uid,
          email: emailLower,
          role: input.role,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
      await deleteDoc(doc(db, 'provisioned_accounts', emailLower)).catch(() => {});
      await logAuditEvent({
        actorUid: input.admin.uid,
        actorEmail: input.admin.email,
        actorRole: input.admin.role,
        action: 'CREATE_ACCOUNT_DIRECT',
        targetType: 'users',
        targetId: created.uid,
        summary: `Created direct Email/Password ${input.role} account for ${emailLower}`,
      });
      return {
        mode: 'created_with_password',
        message: `Account created for ${emailLower} (${input.role.replace('_', ' ')}). They are now listed in the directory and can sign in immediately with their email & password or Google.`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await writeProvisionedDoc();
      await logAuditEvent({
        actorUid: input.admin.uid,
        actorEmail: input.admin.email,
        actorRole: input.admin.role,
        action: 'PROVISION_ACCOUNT',
        targetType: 'provisioned_accounts',
        targetId: emailLower,
        summary: `Pre-provisioned ${input.role} account for ${emailLower}`,
      });
      if (msg.includes('operation-not-allowed')) {
        return {
          mode: 'provisioned_google_only',
          message: `Pre-provisioned ${emailLower} as ${input.role.replace('_', ' ')} for Google Sign-In. Note: Email/Password login is disabled in Firebase Console (enable it in Firebase Console -> Authentication -> Sign-in method to create password logins).`,
        };
      }
      if (msg.includes('email-already-in-use')) {
        return {
          mode: 'provisioned_existing_auth',
          message: `${emailLower} already has a Firebase login. Saved ${input.role.replace('_', ' ')} role in Pre-Provisioned queue — ask them to sign in with Google or their existing password.`,
        };
      }
      throw err;
    }
  }

  await writeProvisionedDoc();
  await logAuditEvent({
    actorUid: input.admin.uid,
    actorEmail: input.admin.email,
    actorRole: input.admin.role,
    action: 'PROVISION_ACCOUNT',
    targetType: 'provisioned_accounts',
    targetId: emailLower,
    summary: `Pre-provisioned ${input.role} account for ${emailLower}`,
  });
  return {
    mode: 'provisioned_pending_signin',
    message: `Pre-provisioned ${emailLower} as ${input.role.replace('_', ' ')}. When they sign in with Google or Register using this email, their portal opens automatically.`,
  };
}

export async function adminUpdateUserRole(input: {
  admin: MadrasaUser;
  target: MadrasaUser;
  newRole: UserRole;
}): Promise<void> {
  const newGender: GenderType = input.newRole.startsWith('female')
    ? 'female'
    : input.newRole.startsWith('male')
      ? 'male'
      : input.target.gender;
  await updateDoc(doc(db, 'users', input.target.uid), {
    role: input.newRole,
    gender: newGender,
    approvalStatus: 'approved',
    isActive: true,
    updatedAt: serverTimestamp(),
  });
  if (input.newRole === 'admin' || input.newRole === 'super_admin') {
    await setDoc(doc(db, 'admins', input.target.uid), {
      uid: input.target.uid,
      email: input.target.email,
      role: input.newRole,
      createdAt: serverTimestamp(),
    }).catch(() => {});
  } else {
    await deleteDoc(doc(db, 'admins', input.target.uid)).catch(() => {});
  }
  await logAuditEvent({
    actorUid: input.admin.uid,
    actorEmail: input.admin.email,
    actorRole: input.admin.role,
    action: 'CHANGE_USER_ROLE',
    targetType: 'users',
    targetId: input.target.uid,
    summary: `Changed ${input.target.email} role from ${input.target.role} to ${input.newRole}`,
  });
}

export async function adminSetUserActiveStatus(input: {
  admin: MadrasaUser;
  targetUser: MadrasaUser;
  nextActive: boolean;
  relatedAdmissions?: AdmissionApplication[];
  relatedUsers?: MadrasaUser[];
}): Promise<void> {
  const { admin, targetUser, nextActive } = input;
  const emailLower = (targetUser.email || '').trim().toLowerCase();
  const statusStr = nextActive ? 'active' : 'deactivated';
  const approvalStr = nextActive ? 'approved' : 'deactivated';

  const matchingUsers = new Map<string, MadrasaUser>();
  matchingUsers.set(targetUser.uid, targetUser);
  for (const u of input.relatedUsers || []) {
    if (!u?.uid) continue;
    const uEmail = (u.email || '').trim().toLowerCase();
    const sameEmail = Boolean(emailLower && uEmail === emailLower);
    const sameCode = Boolean(targetUser.studentCode && u.studentCode === targetUser.studentCode);
    const sameAdmission = Boolean(targetUser.admissionId && u.admissionId === targetUser.admissionId);
    if (u.uid === targetUser.uid || sameEmail || sameCode || sameAdmission) {
      matchingUsers.set(u.uid, u);
    }
  }

  const userUpdates = {
    isActive: nextActive,
    disabled: !nextActive,
    status: statusStr,
    approvalStatus: approvalStr,
    updatedAt: serverTimestamp(),
  };

  await Promise.all(
    Array.from(matchingUsers.keys()).map((uid) =>
      updateDoc(doc(db, 'users', uid), userUpdates)
    )
  );

  // Sync linked admission record(s) matched by admissionId, studentCode, or email
  const matchingAdmIds = new Set<string>();
  if (targetUser.admissionId) {
    matchingAdmIds.add(targetUser.admissionId);
  }
  for (const adm of input.relatedAdmissions || []) {
    if (!adm?.id) continue;
    const admEmail = (adm.email || '').trim().toLowerCase();
    const sameEmail = Boolean(emailLower && admEmail === emailLower);
    const sameCode = Boolean(targetUser.studentCode && adm.assignedStudentCode === targetUser.studentCode);
    if (adm.id === targetUser.admissionId || sameCode || sameEmail) {
      matchingAdmIds.add(adm.id);
    }
  }

  if (matchingAdmIds.size > 0) {
    await Promise.all(
      Array.from(matchingAdmIds).map((admId) =>
        updateDoc(doc(db, 'admissions', admId), {
          studentIsActive: nextActive,
          studentDisabled: !nextActive,
          studentAccountStatus: statusStr,
          updatedAt: serverTimestamp(),
        }).catch(() => {})
      )
    );
  }

  if (emailLower) {
    await updateDoc(doc(db, 'provisioned_accounts', emailLower), {
      isActive: nextActive,
      disabled: !nextActive,
      status: statusStr,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }

  await sendInAppNotification({
    targetUid: targetUser.uid,
    title: nextActive ? 'Account Activated' : 'Account Deactivated by Admin',
    message: nextActive
      ? 'Your Darul Quran Academy account has been reactivated by Administration. Portal access is restored.'
      : 'Your Darul Quran Academy student account has been deactivated by Administration. Portal access and messaging are locked until reactivated.',
    category: 'announcement',
  }).catch(() => {});

  await logAuditEvent({
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorRole: admin.role,
    action: nextActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
    targetType: 'users',
    targetId: targetUser.uid,
    summary: `${targetUser.displayName} (${targetUser.email}) set isActive=${nextActive}, disabled=${!nextActive}, status=${statusStr}`,
  });
}

// ---------------- STORAGE UPLOAD & SAFE URL HELPERS ----------------

export function isSafeAcademyUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (/^https:\/\//i.test(trimmed)) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(trimmed)) return true;
  if (/^\/api\/uploads\/[a-zA-Z0-9_-]{8,120}\.[a-z0-9]{2,5}$/.test(trimmed)) return true;
  return false;
}

async function detectMimeFromMagicBytes(fileOrBlob: Blob): Promise<string | null> {
  try {
    const headerBuf = await fileOrBlob.slice(0, 16).arrayBuffer();
    const b = new Uint8Array(headerBuf);
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
    if (b.length >= 4 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'image/gif';
    if (
      b.length >= 12 &&
      b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
    ) {
      return 'image/webp';
    }
    if (b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'application/pdf';
    if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) {
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    }
    if (b.length >= 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
      const brand = String.fromCharCode(b[8], b[9], b[10], b[11]).toLowerCase();
      if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)) return 'image/heic';
    }
  } catch {
    // ignore slice errors
  }
  return null;
}

async function decodeImageForCanvas(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; release: () => void } | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        release: () => bitmap.close(),
      };
    } catch {
      // fall through to HTMLImageElement fallback
    }
  }
  if (typeof Image !== 'undefined' && typeof URL !== 'undefined') {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = objectUrl;
      });
      return {
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        release: () => URL.revokeObjectURL(objectUrl),
      };
    } catch {
      URL.revokeObjectURL(objectUrl);
    }
  }
  return null;
}

async function compressImageIfNeeded(
  file: File,
  options?: { preserveTransparency?: boolean }
): Promise<File> {
  const detectedMime = (!file.type || file.type === 'application/octet-stream')
    ? (await detectMimeFromMagicBytes(file)) || ''
    : file.type;
  const effectiveType = (detectedMime || file.type || '').toLowerCase();
  const isImageByName = /\.(jpg|jpeg|png|webp|heic|heif|avif|bmp|jfif|gif|tiff?)$/i.test(file.name);
  const isImage = effectiveType.startsWith('image/') || isImageByName;

  if (!isImage || effectiveType === 'image/gif') {
    if (detectedMime && !file.type) {
      return new File([file], file.name, { type: detectedMime });
    }
    return file;
  }

  const preservePngAlpha =
    Boolean(options?.preserveTransparency) &&
    (effectiveType === 'image/png' || effectiveType === 'image/webp' || /\.(png|webp)$/i.test(file.name));

  const isWebSafeImage = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(effectiveType) ||
    /\.(jpg|jpeg|png|webp)$/i.test(file.name);

  if (isWebSafeImage && file.size <= (preservePngAlpha ? 2 * 1024 * 1024 : 300 * 1024)) {
    if (detectedMime && !file.type) {
      const nextName = /\.[a-z0-9]{2,5}$/i.test(file.name)
        ? file.name
        : `${file.name}${UPLOAD_MIME_TO_EXT[detectedMime] || '.jpg'}`;
      return new File([file], nextName, { type: detectedMime });
    }
    return file;
  }

  if (typeof document === 'undefined') {
    return file;
  }

  try {
    const decoded = await decodeImageForCanvas(file);
    if (!decoded) {
      return detectedMime && !file.type ? new File([file], file.name, { type: detectedMime }) : file;
    }
    const maxDim = preservePngAlpha ? 1200 : 1400;
    const scale = Math.min(1, maxDim / Math.max(decoded.width || 1, decoded.height || 1));
    const targetW = Math.max(1, Math.round(decoded.width * scale));
    const targetH = Math.max(1, Math.round(decoded.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      decoded.release();
      return file;
    }
    ctx.clearRect(0, 0, targetW, targetH);
    decoded.draw(ctx, targetW, targetH);
    decoded.release();
    const outMime = preservePngAlpha ? 'image/png' : 'image/jpeg';
    const outExt = preservePngAlpha ? '.png' : '.jpg';
    const compressedBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, outMime, preservePngAlpha ? undefined : 0.8)
    );
    if (compressedBlob && compressedBlob.size > 0 && (!isWebSafeImage || compressedBlob.size < file.size)) {
      const baseName = file.name.replace(/\.[a-zA-Z0-9]+$/, '') || `photo_${Date.now()}`;
      return new File([compressedBlob], `${baseName}${outExt}`, { type: outMime });
    }
  } catch {
    // Fallback to original file if browser canvas fails
  }
  if (detectedMime && !file.type) {
    return new File([file], file.name, { type: detectedMime });
  }
  return file;
}

let skipFirebaseStorageDuringSession = false;
let firebaseStorageProbePromise: Promise<boolean> | null = null;

async function isFirebaseStorageBucketAvailable(): Promise<boolean> {
  if (skipFirebaseStorageDuringSession) return false;
  if (firebaseStorageProbePromise) return firebaseStorageProbePromise;
  const bucket = (storage.app.options as { storageBucket?: string }).storageBucket?.trim();
  if (!bucket) {
    skipFirebaseStorageDuringSession = true;
    return false;
  }
  firebaseStorageProbePromise = (async () => {
    try {
      const res = await fetch(
        `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o?maxResults=1`,
        { signal: AbortSignal.timeout(2500) }
      );
      if (res.status === 404) {
        skipFirebaseStorageDuringSession = true;
        return false;
      }
      return true;
    } catch {
      return true;
    }
  })();
  return firebaseStorageProbePromise;
}

const UPLOAD_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'text/plain': '.txt',
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/ogg': '.ogg',
  'audio/webm': '.webm',
  'video/webm': '.webm',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'application/vnd.android.package-archive': '.apk',
};

function resolveUploadExtension(fileName: string, mimeType: string): string {
  const cleanMime = (mimeType || '').split(';')[0].trim().toLowerCase();
  const match = fileName.toLowerCase().match(/\.[a-z0-9]{2,5}$/);
  const extFromName = match ? match[0] : '';
  const validExts = new Set(Object.values(UPLOAD_MIME_TO_EXT).concat(['.jpeg', '.apk', '.aab']));
  if (extFromName && validExts.has(extFromName)) return extFromName;
  if (UPLOAD_MIME_TO_EXT[cleanMime]) return UPLOAD_MIME_TO_EXT[cleanMime];
  if (cleanMime.startsWith('image/')) return '.jpg';
  return '.bin';
}

function generatePersistentFileId(storageFolderPath: string, fileName: string, mimeType: string): string {
  const topScope = storageFolderPath.split('/')[0] || 'academy';
  const ext = resolveUploadExtension(fileName, mimeType);
  const randBytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(randBytes);
  } else {
    for (let i = 0; i < randBytes.length; i += 1) {
      randBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const randHex = Array.from(randBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${topScope}_${Date.now()}_${randHex}${ext}`;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function persistUploadedFileToFirestore(input: {
  storedFileId: string;
  storageFolderPath: string;
  fileOrBlob: Blob;
  fileName: string;
  mimeType: string;
  onProgress?: (pct: number) => void;
}): Promise<boolean> {
  const { storedFileId, storageFolderPath, fileOrBlob, fileName, mimeType, onProgress } = input;
  const maxFirestoreBytes = 12 * 1024 * 1024;
  if (fileOrBlob.size <= 0 || fileOrBlob.size > maxFirestoreBytes) {
    return false;
  }
  const topScope = storageFolderPath.split('/')[0] || 'academy';
  if (!['admissions', 'academy', 'submissions', 'avatars'].includes(topScope)) {
    return false;
  }
  if (topScope !== 'admissions' && !auth.currentUser) {
    return false;
  }

  const docId = storedFileId.replace(/\./g, '_');
  const ext = resolveUploadExtension(fileName, mimeType);
  const cleanMime = (mimeType || 'application/octet-stream').split(';')[0].trim().toLowerCase() || 'application/octet-stream';
  const cleanFileName = (fileName || storedFileId).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180) || storedFileId;
  const arrayBuf = await fileOrBlob.arrayBuffer();
  const bytes = new Uint8Array(arrayBuf);
  const chunkByteLimit = 540 * 1024;
  const totalChunks = Math.max(1, Math.ceil(bytes.length / chunkByteLimit));
  const uploaderUid = auth.currentUser?.uid;

  if (totalChunks === 1) {
    const inlineBase64 = uint8ArrayToBase64(bytes);
    await setDoc(doc(db, 'uploaded_files', docId), {
      id: docId,
      storedFileId,
      fileName: cleanFileName,
      scope: topScope,
      mimeType: cleanMime.slice(0, 120),
      ext: ext.slice(0, 12),
      sizeBytes: bytes.length,
      chunkCount: 1,
      inlineBase64,
      ...(uploaderUid ? { uploaderUid } : {}),
      createdAt: serverTimestamp(),
    });
    onProgress?.(90);
    return true;
  }

  await setDoc(doc(db, 'uploaded_files', docId), {
    id: docId,
    storedFileId,
    fileName: cleanFileName,
    scope: topScope,
    mimeType: cleanMime.slice(0, 120),
    ext: ext.slice(0, 12),
    sizeBytes: bytes.length,
    chunkCount: totalChunks,
    ...(uploaderUid ? { uploaderUid } : {}),
    createdAt: serverTimestamp(),
  });

  for (let idx = 0; idx < totalChunks; idx += 1) {
    const start = idx * chunkByteLimit;
    const end = Math.min(bytes.length, start + chunkByteLimit);
    const dataBase64 = uint8ArrayToBase64(bytes.subarray(start, end));
    await setDoc(doc(db, 'uploaded_files', docId, 'chunks', String(idx)), {
      fileId: docId,
      index: idx,
      dataBase64,
      createdAt: serverTimestamp(),
    });
    onProgress?.(Math.min(92, Math.round(((idx + 1) / totalChunks) * 90)));
  }
  return true;
}

async function uploadViaServerFallback(
  storageFolderPath: string,
  fileOrBlob: Blob,
  fileName: string,
  mimeType: string,
  onProgress?: (pct: number) => void,
  timeoutMs = 35000
): Promise<{ downloadUrl: string; storagePath: string; fileName: string; sizeBytes: number }> {
  const detectedMime =
    !mimeType || mimeType === 'application/octet-stream'
      ? (await detectMimeFromMagicBytes(fileOrBlob)) || mimeType
      : mimeType;
  const resolvedMime = (detectedMime || 'application/octet-stream').split(';')[0].trim().toLowerCase() || 'application/octet-stream';
  const storedFileId = generatePersistentFileId(storageFolderPath, fileName, resolvedMime);
  const topScope = storageFolderPath.split('/')[0] || 'academy';
  const safeFileName = (fileName || storedFileId).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180) || storedFileId;

  let persistedToFirestore = false;
  let firestoreError: unknown = null;
  try {
    persistedToFirestore = await persistUploadedFileToFirestore({
      storedFileId,
      storageFolderPath,
      fileOrBlob,
      fileName: safeFileName,
      mimeType: resolvedMime,
      onProgress,
    });
  } catch (fsErr) {
    firestoreError = fsErr;
    console.warn('Firestore persistent file write failed:', fsErr);
    persistedToFirestore = false;
  }

  if (persistedToFirestore) {
    const downloadUrl = `/api/uploads/${storedFileId}`;
    // Warm server local cache without re-uploading bytes over mobile connection
    void fetch(downloadUrl, { method: 'HEAD' }).catch(() => {});
    onProgress?.(100);
    return {
      downloadUrl,
      storagePath: `${storageFolderPath}/${storedFileId}`,
      fileName: safeFileName,
      sizeBytes: fileOrBlob.size,
    };
  }

  if (topScope === 'admissions' && fileOrBlob.size <= 12 * 1024 * 1024) {
    const detail = firestoreError instanceof Error ? firestoreError.message : 'Cloud database upload failed.';
    throw new Error(`Could not save file permanently (${detail}). Please check internet connection and retry.`);
  }

  const token = await auth.currentUser?.getIdToken().catch(() => undefined);
  const url = `/api/uploads/academy?folder=${encodeURIComponent(storageFolderPath)}&filename=${encodeURIComponent(safeFileName)}&fileId=${encodeURIComponent(storedFileId)}`;

  return await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.timeout = timeoutMs;
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    xhr.setRequestHeader('Content-Type', resolvedMime);

    xhr.upload.onprogress = (event) => {
      if (onProgress && event.lengthComputable && event.total > 0) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.ontimeout = () => {
      reject(
        new Error(
          `File upload timed out after ${Math.round(timeoutMs / 1000)} seconds. Please check your connection and retry.`
        )
      );
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading file. Please retry.'));
    };

    xhr.onload = () => {
      let json: {
        downloadUrl?: string;
        storagePath?: string;
        fileName?: string;
        sizeBytes?: number;
        error?: string;
      } = {};
      try {
        json = JSON.parse(xhr.responseText || '{}');
      } catch {
        json = {};
      }
      if (xhr.status < 200 || xhr.status >= 300 || !json.downloadUrl) {
        reject(new Error(json.error || `Server upload failed (HTTP ${xhr.status}).`));
        return;
      }
      onProgress?.(100);
      resolve({
        downloadUrl: json.downloadUrl,
        storagePath: json.storagePath || `${storageFolderPath}/${storedFileId}`,
        fileName: json.fileName || safeFileName,
        sizeBytes: json.sizeBytes || fileOrBlob.size,
      });
    };

    xhr.send(fileOrBlob);
  });
}

function uploadToFirebaseStorageWithTimeout(
  fullPath: string,
  fileOrBlob: Blob,
  contentType: string,
  onProgress?: (pct: number) => void,
  timeoutMs = 8000
): Promise<string> {
  const storageRef = ref(storage, fullPath);
  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const task = uploadBytesResumable(storageRef, fileOrBlob, {
      contentType: contentType || 'application/octet-stream',
    });
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        task.cancel();
      } catch {
        // ignore cancel errors
      }
      reject(new Error('STORAGE_TIMEOUT'));
    }, timeoutMs);

    task.on(
      'state_changed',
      (snap) => {
        if (onProgress && snap.totalBytes > 0) {
          onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
        }
      },
      (err) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        reject(err);
      },
      async () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        } catch (e) {
          reject(e);
        }
      }
    );
  });
}

export async function uploadAcademyFile(
  storageFolderPath: string,
  file: File,
  onProgress?: (pct: number) => void,
  options?: { preserveTransparency?: boolean }
): Promise<{ downloadUrl: string; storagePath: string; fileName: string; sizeBytes: number }> {
  const preserveTransparency =
    options?.preserveTransparency ||
    storageFolderPath.startsWith('academy/signatures') ||
    storageFolderPath.startsWith('academy/branding') ||
    file.type === 'image/png';
  const preparedFile = await compressImageIfNeeded(file, { preserveTransparency });
  const isRecordingPath =
    storageFolderPath.startsWith('academy/class_recordings') ||
    storageFolderPath.startsWith('academy/recorded_lessons');
  const maxBytes = storageFolderPath.startsWith('admissions')
    ? 10 * 1024 * 1024
    : isRecordingPath
      ? MADRASA_LIMITS.recordingMaxBytes
      : MADRASA_LIMITS.fileMaxBytes;
  if (preparedFile.size <= 0 || preparedFile.size > maxBytes) {
    throw new Error(`File must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  }
  const safeName = preparedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 160);
  const fullPath = `${storageFolderPath}/${Date.now()}_${safeName}`;
  const storageTimeoutMs = isRecordingPath ? 20000 : 8000;
  const serverTimeoutMs = isRecordingPath ? 120000 : 35000;

  try {
    const storageReady = await isFirebaseStorageBucketAvailable();
    if (!storageReady) {
      throw new Error('STORAGE_SKIPPED');
    }
    const downloadUrl = await uploadToFirebaseStorageWithTimeout(
      fullPath,
      preparedFile,
      preparedFile.type || 'application/octet-stream',
      onProgress,
      storageTimeoutMs
    );
    return { downloadUrl, storagePath: fullPath, fileName: safeName, sizeBytes: preparedFile.size };
  } catch (storageErr) {
    skipFirebaseStorageDuringSession = true;
    try {
      const fallback = await uploadViaServerFallback(
        storageFolderPath,
        preparedFile,
        safeName,
        preparedFile.type || 'application/octet-stream',
        onProgress,
        serverTimeoutMs
      );
      onProgress?.(100);
      return fallback;
    } catch (fallbackErr) {
      const storageMsg = storageErr instanceof Error ? storageErr.message : 'Firebase Storage unavailable';
      const fallbackMsg = fallbackErr instanceof Error ? fallbackErr.message : 'Upload server error';
      throw new Error(
        `Upload failed (${fallbackMsg}${storageMsg && storageMsg !== 'STORAGE_TIMEOUT' && storageMsg !== 'STORAGE_SKIPPED' ? ` / ${storageMsg}` : ''}).`
      );
    }
  }
}

export async function uploadSessionRecordingBlob(
  sessionId: string,
  fileOrBlob: Blob,
  fileName: string,
  onProgress?: (pct: number) => void
): Promise<{ downloadUrl: string; storagePath: string; fileName: string; sizeBytes: number }> {
  if (!fileOrBlob || fileOrBlob.size <= 0 || fileOrBlob.size > MADRASA_LIMITS.recordingMaxBytes) {
    throw new Error(
      `Recording must be between 1 byte and ${Math.round(MADRASA_LIMITS.recordingMaxBytes / (1024 * 1024))} MB.`
    );
  }
  const safeSession = sanitizeId(sessionId);
  const safeName = (fileName || `class_recording_${Date.now()}.webm`)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 160);
  const folder = `academy/class_recordings/${safeSession}`;
  const fullPath = `${folder}/${Date.now()}_${safeName}`;
  const mime = (fileOrBlob.type || 'video/webm').split(';')[0].trim().toLowerCase() || 'video/webm';

  try {
    const storageReady = await isFirebaseStorageBucketAvailable();
    if (!storageReady) {
      throw new Error('STORAGE_SKIPPED');
    }
    const downloadUrl = await uploadToFirebaseStorageWithTimeout(fullPath, fileOrBlob, mime, onProgress, 15000);
    return { downloadUrl, storagePath: fullPath, fileName: safeName, sizeBytes: fileOrBlob.size };
  } catch (storageErr) {
    skipFirebaseStorageDuringSession = true;
    try {
      const fallback = await uploadViaServerFallback(folder, fileOrBlob, safeName, mime, onProgress, 120000);
      onProgress?.(100);
      return fallback;
    } catch (fallbackErr) {
      const storageMsg = storageErr instanceof Error ? storageErr.message : 'Firebase Storage unavailable';
      const fallbackMsg = fallbackErr instanceof Error ? fallbackErr.message : 'Upload server error';
      throw new Error(
        `Class recording upload failed (${fallbackMsg}${storageMsg && storageMsg !== 'STORAGE_TIMEOUT' && storageMsg !== 'STORAGE_SKIPPED' ? ` / ${storageMsg}` : ''}).`
      );
    }
  }
}

export async function uploadAudioBlob(
  storageFolderPath: string,
  blob: Blob,
  ext?: string
): Promise<{ downloadUrl: string; storagePath: string }> {
  if (!blob || blob.size <= 0 || blob.size > MADRASA_LIMITS.fileMaxBytes) {
    throw new Error('Audio recording is empty or exceeds the 25 MB limit.');
  }
  const mime = (blob.type || 'audio/webm').split(';')[0].trim().toLowerCase() || 'audio/webm';
  const resolvedExt =
    ext ||
    (mime.includes('mp4') || mime.includes('m4a')
      ? 'm4a'
      : mime.includes('mpeg') || mime.includes('mp3')
        ? 'mp3'
        : mime.includes('wav')
          ? 'wav'
          : mime.includes('ogg')
            ? 'ogg'
            : 'webm');
  const fileName = `recitation_${Date.now()}.${resolvedExt}`;
  const fullPath = `${storageFolderPath}/${fileName}`;

  try {
    const storageReady = await isFirebaseStorageBucketAvailable();
    if (!storageReady) {
      throw new Error('STORAGE_SKIPPED');
    }
    const downloadUrl = await uploadToFirebaseStorageWithTimeout(fullPath, blob, mime, undefined, 8000);
    return { downloadUrl, storagePath: fullPath };
  } catch (storageErr) {
    skipFirebaseStorageDuringSession = true;
    try {
      const fallback = await uploadViaServerFallback(storageFolderPath, blob, fileName, mime);
      return { downloadUrl: fallback.downloadUrl, storagePath: fallback.storagePath };
    } catch (fallbackErr) {
      const storageMsg = storageErr instanceof Error ? storageErr.message : 'Firebase Storage unavailable';
      const fallbackMsg = fallbackErr instanceof Error ? fallbackErr.message : 'Upload server error';
      throw new Error(
        `Audio upload failed (${fallbackMsg}${storageMsg && storageMsg !== 'STORAGE_TIMEOUT' && storageMsg !== 'STORAGE_SKIPPED' ? ` / ${storageMsg}` : ''}).`
      );
    }
  }
}

// ---------------- NOTIFICATIONS & AUDIT LOGS ----------------

export async function sendInAppNotification(input: {
  targetUid: string;
  title: string;
  message: string;
  category: MadrasaNotification['category'];
  linkTab?: string;
}): Promise<void> {
  if (!input.targetUid) return;
  const id = sanitizeId(`notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  const docData: MadrasaNotification = {
    id,
    targetUid: input.targetUid,
    title: clampStr(input.title, 160),
    message: clampStr(input.message, 800),
    category: input.category,
    isRead: false,
    ...(input.linkTab ? { linkTab: input.linkTab } : {}),
    createdAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'notifications', id), docData).catch((err) => {
    logFirestoreError(err, OperationType.CREATE, `notifications/${id}`);
  });
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { isRead: true });
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
    throw err;
  }
}

export async function markAllNotificationsRead(notifications: MadrasaNotification[]): Promise<number> {
  const unread = notifications.filter((n) => !n.isRead && n.id);
  if (unread.length === 0) return 0;

  let updated = 0;
  for (let i = 0; i < unread.length; i += 450) {
    const chunk = unread.slice(i, i + 450);
    const batch = writeBatch(db);
    chunk.forEach((n) => {
      batch.update(doc(db, 'notifications', n.id), { isRead: true });
    });
    await batch.commit();
    updated += chunk.length;
  }
  return updated;
}

export async function logAuditEvent(input: {
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
}): Promise<void> {
  const id = sanitizeId(`audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  const entry: AuditLogEntry = {
    id,
    actorUid: input.actorUid,
    actorEmail: clampStr(input.actorEmail, 254),
    actorRole: clampStr(input.actorRole, 40),
    action: clampStr(input.action, 80),
    targetType: clampStr(input.targetType, 60),
    targetId: clampStr(input.targetId, 128),
    summary: clampStr(input.summary, 400),
    createdAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'audit_logs', id), entry).catch(() => {});
}

// ---------------- SEEDING & PUBLIC SUBSCRIPTIONS ----------------

export async function seedFreeLibraryCatalog(adminUser: MadrasaUser): Promise<number> {
  const batch = writeBatch(db);
  for (const book of INITIAL_LIBRARY_RESOURCES) {
    batch.set(
      doc(db, 'library_resources', book.id),
      {
        ...book,
        uploadedByUid: adminUser.uid,
        createdAt: serverTimestamp(),
      },
      { merge: true }
    );
  }
  await batch.commit();
  return INITIAL_LIBRARY_RESOURCES.length;
}

export async function seedAcademyInitialData(adminUser: MadrasaUser): Promise<void> {
  const batch = writeBatch(db);
  let hasWrites = false;
  for (const c of INITIAL_MADRASA_COURSES) {
    const courseRef = doc(db, 'courses', c.id);
    const existingCourse = await getDoc(courseRef).catch(() => null);
    if (!existingCourse?.exists()) {
      batch.set(courseRef, {
        ...c,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }
  }
  for (const book of INITIAL_LIBRARY_RESOURCES) {
    const libRef = doc(db, 'library_resources', book.id);
    const existingLib = await getDoc(libRef).catch(() => null);
    if (!existingLib?.exists()) {
      batch.set(libRef, {
        ...book,
        uploadedByUid: adminUser.uid,
        createdAt: serverTimestamp(),
      });
      hasWrites = true;
    }
  }
  const policyRef = doc(db, 'system_settings', 'safeguarding');
  const existingPolicy = await getDoc(policyRef).catch(() => null);
  if (!existingPolicy?.exists()) {
    batch.set(policyRef, {
      ...DEFAULT_SAFEGUARDING_POLICY,
      updatedAt: serverTimestamp(),
    });
    hasWrites = true;
  }
  if (!hasWrites) return;
  await batch.commit();
  await logAuditEvent({
    actorUid: adminUser.uid,
    actorEmail: adminUser.email,
    actorRole: adminUser.role,
    action: 'SEED_ACADEMY_CURRICULUM',
    targetType: 'courses',
    targetId: 'initial_catalog',
    summary: 'Initialized default Islamic Madrasa courses, free books library, and safeguarding policy.',
  });
}

export function subscribeMadrasaCourses(onData: (list: MadrasaCourse[]) => void): Unsubscribe {
  const q = query(collection(db, 'courses'), where('status', 'in', ['active', 'upcoming', 'archived']));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as MadrasaCourse));
    },
    (err) => {
      logFirestoreError(err, OperationType.LIST, 'courses');
    }
  );
}

export function subscribeSafeguardingPolicy(onData: (policy: SafeguardingPolicy) => void): Unsubscribe {
  return onSnapshot(
    doc(db, 'system_settings', 'safeguarding'),
    (snap) => {
      if (snap.exists()) {
        onData({ ...DEFAULT_SAFEGUARDING_POLICY, ...(snap.data() as SafeguardingPolicy) });
      } else {
        onData(DEFAULT_SAFEGUARDING_POLICY);
      }
    },
    () => onData(DEFAULT_SAFEGUARDING_POLICY)
  );
}

export function subscribeFeeSettings(onData: (settings: AcademyFeeSettings) => void): Unsubscribe {
  return onSnapshot(
    doc(db, 'system_settings', 'fee_settings'),
    (snap) => {
      if (snap.exists()) {
        const raw = snap.data() as Partial<AcademyFeeSettings>;
        onData({
          ...DEFAULT_FEE_SETTINGS,
          ...raw,
          courseMonthlyFees: {
            ...DEFAULT_FEE_SETTINGS.courseMonthlyFees,
            ...(raw.courseMonthlyFees || {}),
          },
        });
      } else {
        onData(DEFAULT_FEE_SETTINGS);
      }
    },
    () => onData(DEFAULT_FEE_SETTINGS)
  );
}

export async function getFeeSettingsOnce(): Promise<AcademyFeeSettings> {
  try {
    const snap = await getDoc(doc(db, 'system_settings', 'fee_settings'));
    if (snap.exists()) {
      const raw = snap.data() as Partial<AcademyFeeSettings>;
      return {
        ...DEFAULT_FEE_SETTINGS,
        ...raw,
        courseMonthlyFees: {
          ...DEFAULT_FEE_SETTINGS.courseMonthlyFees,
          ...(raw.courseMonthlyFees || {}),
        },
      };
    }
  } catch {
    // Fall back safely to default fee settings
  }
  return DEFAULT_FEE_SETTINGS;
}

export async function saveAcademyFeeSettings(
  admin: MadrasaUser,
  settings: AcademyFeeSettings
): Promise<void> {
  const cleanCourseFees: Record<string, number> = {};
  for (const [k, v] of Object.entries(settings.courseMonthlyFees || {})) {
    if (k && Number.isFinite(Number(v))) {
      cleanCourseFees[k] = Math.max(0, Math.min(100000, Math.round(Number(v))));
    }
  }

  const cleanSettings: AcademyFeeSettings = {
    admissionFeeInr: Math.max(0, Math.min(100000, Math.round(Number(settings.admissionFeeInr ?? 500)))),
    defaultMonthlyTuitionFeeInr: Math.max(
      0,
      Math.min(100000, Math.round(Number(settings.defaultMonthlyTuitionFeeInr ?? 1200)))
    ),
    booksFeeInr: Math.max(0, Math.min(100000, Math.round(Number(settings.booksFeeInr ?? 0)))),
    additionalFeeInr: Math.max(0, Math.min(100000, Math.round(Number(settings.additionalFeeInr ?? 0)))),
    additionalFeeLabel: clampStr(settings.additionalFeeLabel || 'Annual Exam / Activity Fee', 120),
    defaultDiscountInr: Math.max(0, Math.min(100000, Math.round(Number(settings.defaultDiscountInr ?? 0)))),
    courseMonthlyFees: cleanCourseFees,
    upiId: clampStr(settings.upiId || DEFAULT_FEE_SETTINGS.upiId, 120),
    upiPayeeName: clampStr(settings.upiPayeeName || DEFAULT_FEE_SETTINGS.upiPayeeName, 120),
    monthlyBillingDay: Math.max(1, Math.min(28, Math.round(Number(settings.monthlyBillingDay ?? 5)))),
    gracePeriodDays: Math.max(0, Math.min(60, Math.round(Number(settings.gracePeriodDays ?? 5)))),
    razorpayQrEnabled: settings.razorpayQrEnabled !== false,
    updatedByUid: admin.uid,
    updatedByName: clampStr(admin.displayName, 120),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'system_settings', 'fee_settings'), cleanSettings);
  await logAuditEvent({
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorRole: admin.role,
    action: 'FEE_SETTINGS_UPDATED',
    targetType: 'system_settings',
    targetId: 'fee_settings',
    summary: `Updated Academy Fee Settings: Admission INR ${cleanSettings.admissionFeeInr}, Default Monthly INR ${cleanSettings.defaultMonthlyTuitionFeeInr}, Books INR ${cleanSettings.booksFeeInr}, UPI ${cleanSettings.upiId}`,
  });
}

// ---------------- PUBLIC ADMISSION & CERTIFICATE VERIFICATION ----------------

export async function submitAdmissionApplication(
  input: Omit<
    AdmissionApplication,
    'id' | 'applicationNumber' | 'status' | 'createdAt' | 'updatedAt'
  >
): Promise<{ admissionId: string; applicationNumber: string }> {
  const studentName = clampStr(input.studentName, MADRASA_LIMITS.nameMax);
  const parentName = clampStr(input.parentName, MADRASA_LIMITS.nameMax);
  const mobile = clampStr(input.mobile, MADRASA_LIMITS.phoneMax);
  const email = clampStr((input.email || '').toLowerCase(), MADRASA_LIMITS.emailMax);
  const courseId = (input.courseId || '').trim();
  const courseTitle = clampStr(input.courseTitle, 160);
  const resolvedLiveSettings =
    typeof input.admissionFeeInr === 'number' && Number.isFinite(input.admissionFeeInr)
      ? null
      : await getFeeSettingsOnce();
  const admissionFeeInr =
    typeof input.admissionFeeInr === 'number' && Number.isFinite(input.admissionFeeInr)
      ? Math.max(0, Math.min(100000, input.admissionFeeInr))
      : Math.max(0, Math.min(100000, resolvedLiveSettings?.admissionFeeInr ?? DEMO_FEE_SCHEDULE.admissionFeeInr));

  if (studentName.length < 2) {
    throw new Error('Student full name must be at least 2 characters.');
  }
  if (parentName.length < 2) {
    throw new Error('Parent / Guardian name must be at least 2 characters.');
  }
  if (mobile.length < 5) {
    throw new Error('Mobile number must be at least 5 characters.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Please enter a valid student login email address.');
  }
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(courseId) || courseTitle.length < 2) {
    throw new Error('Please select a valid course before submitting.');
  }
  if (input.parentConsent !== true) {
    throw new Error('Parent / Guardian consent is required before submitting.');
  }

  const currentAuthUid = auth.currentUser?.uid || '';
  const requestedUid = (input.submittedByUid || '').trim();
  const resolvedSubmittedByUid = requestedUid || currentAuthUid;
  if (resolvedSubmittedByUid && !/^[a-zA-Z0-9_-]{1,128}$/.test(resolvedSubmittedByUid)) {
    throw new Error('Invalid parent account UID. Please sign in again.');
  }

  const rand = Math.floor(100000 + Math.random() * 899999);
  const applicationNumber = `DQA-2026-${rand}`;
  const admissionId = sanitizeId(`adm-${Date.now()}-${rand}`);

  const cleanPhotoUrl = clampStr(input.photoUrl, 1200);
  const cleanDocUrl = clampStr(input.documentUrl, 1200);
  const resolvedGender: GenderType = input.gender === 'female' ? 'female' : 'male';
  const resolvedTeacherPref: GenderType =
    input.teacherGenderPref === 'female'
      ? 'female'
      : input.teacherGenderPref === 'male'
        ? 'male'
        : resolvedGender;

  const payload: AdmissionApplication = {
    id: admissionId,
    applicationNumber,
    studentName,
    arabicName: clampStr(input.arabicName, MADRASA_LIMITS.arabicNameMax),
    dateOfBirth: clampStr(input.dateOfBirth, 20),
    gender: resolvedGender,
    parentName,
    mobile,
    whatsapp: clampStr(input.whatsapp || mobile, MADRASA_LIMITS.phoneMax),
    email,
    address: clampStr(input.address, MADRASA_LIMITS.addressMax),
    previousEducation: clampStr(input.previousEducation, 160),
    quranExperience: clampStr(input.quranExperience, 120),
    courseId,
    courseTitle,
    preferredLanguage: clampStr(input.preferredLanguage, 60),
    preferredTiming: clampStr(input.preferredTiming, 80),
    teacherGenderPref: resolvedTeacherPref,
    ...(cleanPhotoUrl ? { photoUrl: cleanPhotoUrl } : {}),
    ...(cleanDocUrl ? { documentUrl: cleanDocUrl } : {}),
    parentConsent: true,
    status: 'pending',
    admissionFeeInr,
    ...(resolvedSubmittedByUid ? { submittedByUid: resolvedSubmittedByUid } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const trackingPayload: AdmissionTracking = {
    applicationNumber,
    studentName: payload.studentName,
    courseTitle: payload.courseTitle,
    status: 'pending',
    remarks: 'Application received. Pending Admissions Committee review.',
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'admissions', admissionId), payload);
  batch.set(doc(db, 'admission_tracking', applicationNumber), trackingPayload);

  if (currentAuthUid) {
    const notifId = sanitizeId(`notif-adm-${Date.now()}-${rand}`);
    const adminNotification: MadrasaNotification = {
      id: notifId,
      targetUid: 'admin-admissions',
      title: clampStr(`New Admission: ${payload.studentName}`, 160),
      message: clampStr(
        `${applicationNumber} · ${payload.courseTitle} (${
          payload.gender === 'female' ? 'Girl' : 'Boy'
        }) · Parent: ${payload.parentName} (${payload.mobile})`,
        800
      ),
      category: 'admission',
      isRead: false,
      linkTab: 'admissions',
      createdAt: serverTimestamp(),
    };
    batch.set(doc(db, 'notifications', notifId), adminNotification);
  }

  try {
    await Promise.race([
      batch.commit(),
      new Promise<never>((_, reject) =>
        window.setTimeout(
          () => reject(new Error('Admission save timed out after 20 seconds. Please check your internet connection and retry.')),
          20000
        )
      ),
    ]);
  } catch (err) {
    logFirestoreError(err, OperationType.CREATE, `admissions/${admissionId}`);
    throw err instanceof Error
      ? err
      : new Error('Unable to save admission application to Firestore.');
  }

  return { admissionId, applicationNumber };
}

export async function resubmitCorrectionAdmission(input: {
  admission: AdmissionApplication;
  updates: Partial<
    Pick<
      AdmissionApplication,
      | 'studentName'
      | 'arabicName'
      | 'dateOfBirth'
      | 'gender'
      | 'parentName'
      | 'mobile'
      | 'whatsapp'
      | 'email'
      | 'address'
      | 'previousEducation'
      | 'quranExperience'
      | 'courseId'
      | 'courseTitle'
      | 'preferredLanguage'
      | 'preferredTiming'
      | 'teacherGenderPref'
      | 'photoUrl'
      | 'documentUrl'
    >
  >;
}): Promise<void> {
  const { admission, updates } = input;
  const studentName = clampStr(updates.studentName ?? admission.studentName, MADRASA_LIMITS.nameMax);
  const parentName = clampStr(updates.parentName ?? admission.parentName, MADRASA_LIMITS.nameMax);
  const mobile = clampStr(updates.mobile ?? admission.mobile, MADRASA_LIMITS.phoneMax);
  const email = clampStr((updates.email ?? admission.email).toLowerCase(), MADRASA_LIMITS.emailMax);
  if (studentName.length < 2 || parentName.length < 2 || mobile.length < 5) {
    throw new Error('Please fill valid student name, parent name, and mobile number.');
  }
  const admRef = doc(db, 'admissions', admission.id);
  try {
    await updateDoc(admRef, {
      studentName,
      arabicName: clampStr(updates.arabicName ?? admission.arabicName, MADRASA_LIMITS.arabicNameMax),
      dateOfBirth: clampStr(updates.dateOfBirth ?? admission.dateOfBirth, 20),
      gender: updates.gender ?? admission.gender,
      parentName,
      mobile,
      whatsapp: clampStr(updates.whatsapp ?? admission.whatsapp ?? mobile, MADRASA_LIMITS.phoneMax),
      email,
      address: clampStr(updates.address ?? admission.address, MADRASA_LIMITS.addressMax),
      previousEducation: clampStr(updates.previousEducation ?? admission.previousEducation, 160),
      quranExperience: clampStr(updates.quranExperience ?? admission.quranExperience, 120),
      courseId: updates.courseId ?? admission.courseId,
      courseTitle: clampStr(updates.courseTitle ?? admission.courseTitle, 160),
      preferredLanguage: clampStr(updates.preferredLanguage ?? admission.preferredLanguage, 60),
      preferredTiming: clampStr(updates.preferredTiming ?? admission.preferredTiming, 80),
      teacherGenderPref: updates.teacherGenderPref ?? admission.teacherGenderPref,
      ...(updates.photoUrl ? { photoUrl: clampStr(updates.photoUrl, 1200) } : {}),
      ...(updates.documentUrl ? { documentUrl: clampStr(updates.documentUrl, 1200) } : {}),
      parentConsent: true,
      status: 'pending',
      updatedAt: serverTimestamp(),
    });
    if (auth.currentUser) {
      await sendInAppNotification({
        targetUid: 'admin-admissions',
        title: `Correction Resubmitted: ${studentName}`,
        message: `${admission.applicationNumber} was updated and resubmitted by ${parentName} (${mobile}).`,
        category: 'admission',
        linkTab: 'admissions',
      });
    }
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, `admissions/${admission.id}`);
    throw err instanceof Error ? err : new Error('Unable to resubmit corrected application.');
  }
}

export async function adminUpdateAdmissionMedia(input: {
  admin: MadrasaUser;
  admission: AdmissionApplication;
  photoUrl?: string;
  documentUrl?: string;
}): Promise<void> {
  const { admin, admission, photoUrl, documentUrl } = input;
  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (photoUrl !== undefined) patch.photoUrl = clampStr(photoUrl, 1200);
  if (documentUrl !== undefined) patch.documentUrl = clampStr(documentUrl, 1200);
  try {
    await updateDoc(doc(db, 'admissions', admission.id), patch);
    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorRole: admin.role,
      action: 'ADMISSION_MEDIA_UPDATED',
      targetType: 'admissions',
      targetId: admission.id,
      summary: `Updated uploaded ${photoUrl ? 'photo' : ''}${photoUrl && documentUrl ? ' & ' : ''}${documentUrl ? 'document' : ''} for ${admission.applicationNumber}`,
    });
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, `admissions/${admission.id}`);
    throw err instanceof Error ? err : new Error('Unable to update admission photo/document.');
  }
}

export async function lookupAdmissionStatus(applicationNumber: string): Promise<AdmissionTracking | null> {
  const clean = applicationNumber.trim().toUpperCase();
  if (!clean || !/^[A-Z0-9_-]{1,128}$/.test(clean)) return null;
  const snap = await getDoc(doc(db, 'admission_tracking', clean));
  return snap.exists() ? (snap.data() as AdmissionTracking) : null;
}

export async function verifyCertificatePublic(certNumber: string): Promise<CertificateRecord | null> {
  const clean = certNumber.trim().toUpperCase();
  if (!clean || !/^[A-Z0-9_-]{1,128}$/.test(clean)) return null;
  const snap = await getDoc(doc(db, 'certificate_verifications', clean));
  return snap.exists() ? (snap.data() as CertificateRecord) : null;
}

// ---------------- ADMIN ADMISSION APPROVAL WORKFLOW (END-TO-END) ----------------

export async function reviewAdmissionApplication(input: {
  admin: MadrasaUser;
  admission: AdmissionApplication;
  decision: 'approved' | 'rejected' | 'cancelled' | 'correction_requested';
  adminNotes: string;
  batch?: MadrasaBatch | null;
  existingUsers: MadrasaUser[];
}): Promise<{ studentCode?: string; feeId?: string; admissionFeeInr?: number }> {
  const { admin, admission, decision, adminNotes, batch, existingUsers } = input;
  const admRef = doc(db, 'admissions', admission.id);
  const trackRef = doc(db, 'admission_tracking', admission.applicationNumber);

  if (decision !== 'approved') {
    const cleanRemarks = clampStr(
      adminNotes ||
        (decision === 'rejected'
          ? 'Application rejected by Administration.'
          : decision === 'cancelled'
            ? 'Application cancelled by Administration.'
            : 'Please review Admin remarks and update your application.'),
      500
    );
    const wb = writeBatch(db);
    wb.update(admRef, {
      status: decision,
      adminNotes: clampStr(adminNotes, 500),
      ...(decision === 'cancelled' ? { cancelledReason: cleanRemarks, studentActivated: false } : {}),
      updatedAt: serverTimestamp(),
    });
    wb.set(
      trackRef,
      {
        applicationNumber: admission.applicationNumber,
        studentName: clampStr(admission.studentName, 120),
        courseTitle: clampStr(admission.courseTitle, 160),
        status: decision,
        remarks: cleanRemarks,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    try {
      await wb.commit();
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, `admissions/${admission.id}`);
      throw err instanceof Error ? err : new Error('Unable to save admission review decision.');
    }

    if (admission.submittedByUid) {
      await sendInAppNotification({
        targetUid: admission.submittedByUid,
        title: `Admission ${
          decision === 'rejected'
            ? 'Rejected'
            : decision === 'cancelled'
              ? 'Cancelled'
              : 'Correction Requested'
        }`,
        message: `${admission.applicationNumber} (${admission.studentName}): ${cleanRemarks}`,
        category: 'admission',
        linkTab: 'admissions',
      });
    }
    await logAuditEvent({
      actorUid: admin.uid,
      actorEmail: admin.email,
      actorRole: admin.role,
      action: `ADMISSION_${decision.toUpperCase()}`,
      targetType: 'admissions',
      targetId: admission.id,
      summary: `Marked application ${admission.applicationNumber} as ${decision}`,
    });
    return {};
  }

  // APPROVED WORKFLOW (forward-pricing uses live Admin Fee Settings; Student activation strictly locked until fee paid/verified):
  const liveFeeSettings = await getFeeSettingsOnce();
  const admissionFeeAmount = Math.max(
    0,
    Math.round(
      typeof liveFeeSettings.admissionFeeInr === 'number' && Number.isFinite(liveFeeSettings.admissionFeeInr)
        ? liveFeeSettings.admissionFeeInr
        : admission.admissionFeeInr ?? DEMO_FEE_SCHEDULE.admissionFeeInr
    )
  );
  const isZeroFee = admissionFeeAmount === 0;
  const feeId = sanitizeId(`fee-adm-${admission.id}`);

  const studentCode =
    admission.assignedStudentCode || `DQA-STU-${Date.now().toString().slice(-5)}`;
  const emailLower = admission.email.trim().toLowerCase();
  const matchedExistingUser = existingUsers.find(
    (u) =>
      u.email.toLowerCase() === emailLower &&
      u.uid !== admission.submittedByUid &&
      (u.role === 'male_student' || u.role === 'female_student')
  );

  const studentRole: UserRole =
    admission.gender === 'female' ? 'female_student' : 'male_student';

  const studentUid = matchedExistingUser?.uid || `stu-${admission.id.slice(0, 24)}`;
  const parentUid = admission.submittedByUid || '';

  const matchedBatch =
    batch ||
    (input as { batches?: MadrasaBatch[] }).batches?.find(
      (b) =>
        b.status === 'active' &&
        b.courseId === admission.courseId &&
        (b.studentGenderGroup === 'mixed' || b.studentGenderGroup === admission.gender)
    ) ||
    (input as { batches?: MadrasaBatch[] }).batches?.find(
      (b) =>
        b.status === 'active' &&
        (b.studentGenderGroup === 'mixed' || b.studentGenderGroup === admission.gender)
    ) ||
    null;

  const parentUser = parentUid ? existingUsers.find((u) => u.uid === parentUid) : undefined;
  const parentNameResolved = parentUser?.displayName || admission.parentName;

  const wb = writeBatch(db);
  wb.update(admRef, {
    status: 'approved',
    adminNotes: clampStr(
      adminNotes ||
        (isZeroFee
          ? 'Approved and ready for Student Portal activation.'
          : `Approved! Complete ₹${admissionFeeAmount} admission fee QR payment to unlock Student Portal activation.`),
      500
    ),
    assignedStudentCode: studentCode,
    admissionFeeInr: admissionFeeAmount,
    admissionFeeId: feeId,
    admissionFeeStatus: isZeroFee ? 'paid' : 'pending',
    studentActivated: isZeroFee,
    ...(isZeroFee ? { activatedAt: serverTimestamp() } : {}),
    ...(matchedBatch
      ? { assignedBatchId: matchedBatch.id, assignedTeacherUid: matchedBatch.teacherUid }
      : {}),
    updatedAt: serverTimestamp(),
  });
  wb.set(
    trackRef,
    {
      applicationNumber: admission.applicationNumber,
      studentName: clampStr(admission.studentName, 120),
      courseTitle: clampStr(admission.courseTitle, 160),
      status: 'approved',
      assignedStudentCode: studentCode,
      remarks: clampStr(
        adminNotes ||
          `Approved! Student ID: ${studentCode}${
            matchedBatch ? ` · Batch: ${matchedBatch.name}` : ''
          }${isZeroFee ? '' : ` · Admission Fee: ₹${admissionFeeAmount} pending`}`,
        500
      ),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  if (matchedExistingUser) {
    wb.update(doc(db, 'users', matchedExistingUser.uid), {
      studentCode,
      currentCourseId: admission.courseId,
      admissionId: admission.id,
      admissionFeeId: feeId,
      studentActivated: isZeroFee,
      ...(isZeroFee ? { activatedAt: serverTimestamp() } : {}),
      ...(matchedBatch
        ? {
            assignedBatchIds: arrayUnion(matchedBatch.id),
            assignedTeacherUid: matchedBatch.teacherUid,
            assignedTeacherName: matchedBatch.teacherName,
          }
        : {}),
      ...(parentUid && parentUid !== matchedExistingUser.uid
        ? {
            linkedParentUids: arrayUnion(parentUid),
            ...(parentNameResolved ? { linkedParentNames: arrayUnion(clampStr(parentNameResolved, 120)) } : {}),
          }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } else {
    // Create pre-provisioned account record for instant claim & UID reconciliation upon student sign-in
    wb.set(doc(db, 'provisioned_accounts', emailLower), {
      email: emailLower,
      displayName: clampStr(admission.studentName, 120),
      arabicName: clampStr(admission.arabicName || '', 120),
      phone: clampStr(admission.mobile, 30),
      whatsapp: clampStr(admission.whatsapp || admission.mobile, 30),
      address: clampStr(admission.address, 320),
      dateOfBirth: clampStr(admission.dateOfBirth, 20),
      gender: admission.gender,
      role: studentRole,
      studentCode,
      placeholderStudentUid: studentUid,
      admissionId: admission.id,
      admissionFeeId: feeId,
      studentActivated: isZeroFee,
      ...(isZeroFee ? { activatedAt: serverTimestamp() } : {}),
      currentCourseId: admission.courseId,
      assignedBatchIds: matchedBatch ? [matchedBatch.id] : [],
      assignedTeacherUid: matchedBatch?.teacherUid || '',
      assignedTeacherName: matchedBatch?.teacherName || '',
      linkedParentUids: parentUid ? [parentUid] : [],
      linkedParentNames: parentUid && parentNameResolved ? [clampStr(parentNameResolved, 120)] : [],
      updatedAt: serverTimestamp(),
    });
  }

  // If parent submitted while signed in, link child UID onto parent user profile
  if (parentUid && parentUser && parentUid !== studentUid) {
    wb.update(doc(db, 'users', parentUid), {
      linkedStudentIds: arrayUnion(studentUid),
      updatedAt: serverTimestamp(),
    });
  }

  // Enroll into selected/auto-matched batch
  if (matchedBatch) {
    wb.update(doc(db, 'batches', matchedBatch.id), {
      studentUids: arrayUnion(studentUid),
      ...(parentUid ? { linkedParentUids: arrayUnion(parentUid) } : {}),
      updatedAt: serverTimestamp(),
    });
  }

  // Generate Admission Fee Invoice linked to this admission
  const dueDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const feeDoc: FeeRecord = {
    id: feeId,
    studentUid,
    studentName: clampStr(admission.studentName, 120),
    ...(parentUid ? { parentUid, linkedParentUids: [parentUid] } : {}),
    ...(matchedBatch?.teacherUid ? { teacherUid: matchedBatch.teacherUid } : {}),
    admissionId: admission.id,
    courseId: admission.courseId,
    courseTitle: clampStr(admission.courseTitle, 160),
    feeType: 'admission',
    billingMonth: 'Admission 2026',
    baseAmountInr: admissionFeeAmount,
    discountInr: 0,
    lateFeeInr: 0,
    totalAmountInr: admissionFeeAmount,
    paidAmountInr: 0,
    dueDate,
    status: isZeroFee ? 'paid' : 'pending',
    notes: `Admission Fee Invoice (${admission.applicationNumber})`,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  wb.set(doc(db, 'fee_records', feeId), feeDoc);

  // Create initial Student Progress Record
  const progId = sanitizeId(`prog-${studentUid.slice(0, 20)}-${admission.courseId.slice(0, 20)}`);
  const progressDoc: StudentProgressRecord & { linkedParentUids?: string[] } = {
    id: progId,
    studentUid,
    studentName: clampStr(admission.studentName, 120),
    ...(parentUid ? { linkedParentUids: [parentUid] } : {}),
    courseId: admission.courseId,
    courseTitle: clampStr(admission.courseTitle, 160),
    teacherUid: matchedBatch?.teacherUid || admin.uid,
    currentLesson: 'Lesson 01 · Orientation & Assessment',
    completedLessonsCount: 0,
    totalLessonsCount: 30,
    memorizationSurah: 'Al-Fatihah',
    memorizationPages: 0,
    readingAccuracyPct: 0,
    tajweedScorePct: 0,
    revisionNotes: 'Initial placement created upon admission.',
    overallPct: 0,
    updatedAt: serverTimestamp(),
  };
  wb.set(doc(db, 'student_progress', progId), progressDoc);

  try {
    await wb.commit();
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, `admissions/${admission.id}`);
    throw err instanceof Error ? err : new Error('Unable to approve admission application.');
  }

  if (parentUid) {
    await sendInAppNotification({
      targetUid: parentUid,
      title: 'Admission Approved — Complete Fee Payment to Activate Student Portal',
      message: isZeroFee
        ? `${admission.studentName} (${studentCode}) has been admitted to ${admission.courseTitle}. You can now activate the Student Portal link.`
        : `${admission.studentName} (${studentCode}) is approved for ${admission.courseTitle}. Please scan the ₹${admissionFeeAmount} UPI QR in Parent Portal to pay the Admission Fee and unlock Student Portal activation.`,
      category: 'admission',
      linkTab: 'admissions',
    });
  }
  if (matchedBatch?.teacherUid) {
    await sendInAppNotification({
      targetUid: matchedBatch.teacherUid,
      title: 'New Student Assigned to Your Batch',
      message: `${admission.studentName} (${studentCode}) joined ${matchedBatch.name}.`,
      category: 'admission',
      linkTab: 'students',
    });
  }
  await logAuditEvent({
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorRole: admin.role,
    action: 'ADMISSION_APPROVED',
    targetType: 'admissions',
    targetId: admission.id,
    summary: `Approved ${admission.applicationNumber} -> Student ID ${studentCode} (Admission Fee ₹${admissionFeeAmount})`,
  });

  return { studentCode, feeId, admissionFeeInr: admissionFeeAmount };
}

export async function linkParentAndStudentFull(input: {
  admin: MadrasaUser;
  parentUid: string;
  parentName?: string;
  studentUid: string;
}): Promise<void> {
  const { admin, parentUid, parentName, studentUid } = input;
  const wb = writeBatch(db);
  wb.update(doc(db, 'users', parentUid), {
    linkedStudentIds: arrayUnion(studentUid),
    updatedAt: serverTimestamp(),
  });
  wb.update(doc(db, 'users', studentUid), {
    linkedParentUids: arrayUnion(parentUid),
    ...(parentName ? { linkedParentNames: arrayUnion(clampStr(parentName, 120)) } : {}),
    updatedAt: serverTimestamp(),
  });

  const batchSnap = await getDocs(
    query(collection(db, 'batches'), where('studentUids', 'array-contains', studentUid))
  );
  batchSnap.docs.forEach((bDoc) => {
    wb.update(bDoc.ref, {
      linkedParentUids: arrayUnion(parentUid),
      updatedAt: serverTimestamp(),
    });
  });

  const sessSnap = await getDocs(
    query(collection(db, 'live_sessions'), where('allowedStudentUids', 'array-contains', studentUid))
  );
  sessSnap.docs.forEach((sDoc) => {
    wb.update(sDoc.ref, {
      linkedParentUids: arrayUnion(parentUid),
      updatedAt: serverTimestamp(),
    });
  });

  const feeSnap = await getDocs(
    query(collection(db, 'fee_records'), where('studentUid', '==', studentUid))
  );
  feeSnap.docs.forEach((feeDoc) => {
    const feeData = feeDoc.data() as { parentUid?: string };
    wb.update(feeDoc.ref, {
      linkedParentUids: arrayUnion(parentUid),
      ...(!feeData.parentUid ? { parentUid } : {}),
      updatedAt: serverTimestamp(),
    });
  });

  const collectionsWithUpdatedAt = ['student_progress', 'attendance'];
  for (const colName of collectionsWithUpdatedAt) {
    const snap = await getDocs(query(collection(db, colName), where('studentUid', '==', studentUid)));
    snap.docs.forEach((d) => {
      const existingData = d.data() as { parentUid?: string };
      wb.update(d.ref, {
        linkedParentUids: arrayUnion(parentUid),
        ...(colName === 'attendance' && !existingData.parentUid ? { parentUid } : {}),
        updatedAt: serverTimestamp(),
      });
    });
  }

  const collectionsWithoutUpdatedAt = [
    'audio_submissions',
    'homework_submissions',
    'exam_results',
    'teacher_remarks',
    'certificates',
  ];
  for (const colName of collectionsWithoutUpdatedAt) {
    const snap = await getDocs(query(collection(db, colName), where('studentUid', '==', studentUid)));
    snap.docs.forEach((d) => {
      wb.update(d.ref, {
        linkedParentUids: arrayUnion(parentUid),
      });
    });
  }

  await wb.commit();
  await logAuditEvent({
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorRole: admin.role,
    action: 'LINK_PARENT_STUDENT',
    targetType: 'users',
    targetId: studentUid,
    summary: `Linked parent ${parentUid} with student ${studentUid} across batches, live classes, fees, attendance, progress, and records`,
  });
}

export async function syncApprovedAdmissionsToUsers(input: {
  admissions: AdmissionApplication[];
  users: MadrasaUser[];
  batches: MadrasaBatch[];
  feeRecords: FeeRecord[];
}): Promise<number> {
  let fixedCount = 0;
  for (const adm of input.admissions) {
    if (adm.status !== 'approved') continue;
    const placeholderUid = `stu-${adm.id.slice(0, 24)}`;
    const realStudent = input.users.find(
      (u) => u.email.trim().toLowerCase() === adm.email.trim().toLowerCase()
    );
    if (!realStudent || realStudent.uid === placeholderUid) continue;

    const wb = writeBatch(db);
    let dirty = false;

    for (const batch of input.batches) {
      if (batch.studentUids.includes(placeholderUid)) {
        const nextUids = Array.from(
          new Set([...batch.studentUids.filter((id) => id !== placeholderUid), realStudent.uid])
        );
        wb.update(doc(db, 'batches', batch.id), {
          studentUids: nextUids,
          updatedAt: serverTimestamp(),
        });
        dirty = true;
      }
    }

    for (const fee of input.feeRecords) {
      if (fee.studentUid === placeholderUid) {
        wb.update(doc(db, 'fee_records', fee.id), {
          studentUid: realStudent.uid,
          updatedAt: serverTimestamp(),
        });
        dirty = true;
      }
    }

    if (adm.submittedByUid && adm.submittedByUid !== realStudent.uid) {
      const parentUser = input.users.find((u) => u.uid === adm.submittedByUid);
      if (
        parentUser &&
        (parentUser.linkedStudentIds?.includes(placeholderUid) ||
          !parentUser.linkedStudentIds?.includes(realStudent.uid))
      ) {
        const nextKids = Array.from(
          new Set([
            ...(parentUser.linkedStudentIds || []).filter((id) => id !== placeholderUid),
            realStudent.uid,
          ])
        );
        wb.update(doc(db, 'users', parentUser.uid), {
          linkedStudentIds: nextKids,
          updatedAt: serverTimestamp(),
        });
        dirty = true;
      }
    }

    if (dirty) {
      await wb.commit();
      fixedCount += 1;
    }
  }
  return fixedCount;
}

export async function enrollStudentInBatch(input: {
  admin: MadrasaUser;
  batch: MadrasaBatch;
  student: MadrasaUser;
}): Promise<void> {
  const { admin, batch, student } = input;
  const wb = writeBatch(db);
  wb.update(doc(db, 'batches', batch.id), {
    studentUids: arrayUnion(student.uid),
    ...(student.linkedParentUids?.length
      ? { linkedParentUids: arrayUnion(...student.linkedParentUids) }
      : {}),
    updatedAt: serverTimestamp(),
  });
  wb.update(doc(db, 'users', student.uid), {
    assignedBatchIds: arrayUnion(batch.id),
    assignedTeacherUid: batch.teacherUid,
    assignedTeacherName: batch.teacherName,
    currentCourseId: batch.courseId,
    updatedAt: serverTimestamp(),
  });

  const progId = sanitizeId(`prog-${student.uid.slice(0, 20)}-${batch.courseId.slice(0, 20)}`);
  const progRef = doc(db, 'student_progress', progId);
  const progSnap = await getDoc(progRef);
  if (progSnap.exists()) {
    wb.update(progRef, {
      teacherUid: batch.teacherUid,
      courseTitle: batch.courseTitle,
      ...(student.linkedParentUids?.length ? { linkedParentUids: student.linkedParentUids } : {}),
      updatedAt: serverTimestamp(),
    });
  } else {
    wb.set(progRef, {
      id: progId,
      studentUid: student.uid,
      studentName: student.displayName,
      ...(student.linkedParentUids?.length ? { linkedParentUids: student.linkedParentUids } : {}),
      courseId: batch.courseId,
      courseTitle: batch.courseTitle,
      teacherUid: batch.teacherUid,
      currentLesson: 'Lesson 01 · Orientation & Sabak Placement',
      completedLessonsCount: 0,
      totalLessonsCount: 30,
      memorizationSurah: 'Al-Fatihah',
      memorizationPages: 0,
      readingAccuracyPct: 0,
      tajweedScorePct: 0,
      revisionNotes: `Enrolled in ${batch.name} with ${batch.teacherName}.`,
      overallPct: 0,
      updatedAt: serverTimestamp(),
    });
  }

  await wb.commit();

  await sendInAppNotification({
    targetUid: student.uid,
    title: 'Batch & Ustadh Assigned',
    message: `You are enrolled in ${batch.name} (${batch.courseTitle}) with ${batch.teacherName}.`,
    category: 'class',
    linkTab: 'classes',
  });
  await sendInAppNotification({
    targetUid: batch.teacherUid,
    title: 'New Student Enrolled in Your Batch',
    message: `${student.displayName} joined ${batch.name} (${batch.courseTitle}).`,
    category: 'admission',
    linkTab: 'students',
  });
  for (const parentUid of student.linkedParentUids || []) {
    await sendInAppNotification({
      targetUid: parentUid,
      title: `Batch Assigned for ${student.displayName}`,
      message: `${student.displayName} has been assigned to ${batch.name} under ${batch.teacherName}.`,
      category: 'class',
      linkTab: 'live-schedule',
    });
  }
  await logAuditEvent({
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorRole: admin.role,
    action: 'ASSIGN_STUDENT_BATCH',
    targetType: 'batches',
    targetId: batch.id,
    summary: `Enrolled ${student.displayName} into ${batch.name} (Teacher: ${batch.teacherName})`,
  });
}

export async function transferStudentBatch(input: {
  admin: MadrasaUser;
  student: MadrasaUser;
  oldBatch?: MadrasaBatch | null;
  newBatch: MadrasaBatch;
}): Promise<void> {
  const { admin, student, oldBatch, newBatch } = input;
  const wb = writeBatch(db);

  if (oldBatch && oldBatch.id !== newBatch.id) {
    wb.update(doc(db, 'batches', oldBatch.id), {
      studentUids: arrayRemove(student.uid),
      updatedAt: serverTimestamp(),
    });
  }

  wb.update(doc(db, 'batches', newBatch.id), {
    studentUids: arrayUnion(student.uid),
    ...(student.linkedParentUids?.length
      ? { linkedParentUids: arrayUnion(...student.linkedParentUids) }
      : {}),
    updatedAt: serverTimestamp(),
  });

  const nextBatchIds = Array.from(
    new Set([
      ...(student.assignedBatchIds || []).filter((id) => !oldBatch || id !== oldBatch.id),
      newBatch.id,
    ])
  );
  wb.update(doc(db, 'users', student.uid), {
    assignedBatchIds: nextBatchIds,
    assignedTeacherUid: newBatch.teacherUid,
    assignedTeacherName: newBatch.teacherName,
    currentCourseId: newBatch.courseId,
    updatedAt: serverTimestamp(),
  });

  const progId = sanitizeId(`prog-${student.uid.slice(0, 20)}-${newBatch.courseId.slice(0, 20)}`);
  const progRef = doc(db, 'student_progress', progId);
  const progSnap = await getDoc(progRef);
  if (progSnap.exists()) {
    wb.update(progRef, {
      teacherUid: newBatch.teacherUid,
      courseTitle: newBatch.courseTitle,
      revisionNotes: `Transferred to ${newBatch.name} (${newBatch.teacherName}).`,
      updatedAt: serverTimestamp(),
    });
  } else {
    wb.set(progRef, {
      id: progId,
      studentUid: student.uid,
      studentName: student.displayName,
      ...(student.linkedParentUids?.length ? { linkedParentUids: student.linkedParentUids } : {}),
      courseId: newBatch.courseId,
      courseTitle: newBatch.courseTitle,
      teacherUid: newBatch.teacherUid,
      currentLesson: 'Lesson 01 · Batch Transfer Placement',
      completedLessonsCount: 0,
      totalLessonsCount: 30,
      memorizationSurah: 'Al-Fatihah',
      memorizationPages: 0,
      readingAccuracyPct: 0,
      tajweedScorePct: 0,
      revisionNotes: `Transferred to ${newBatch.name} under ${newBatch.teacherName}.`,
      overallPct: 0,
      updatedAt: serverTimestamp(),
    });
  }

  await wb.commit();

  if (oldBatch && oldBatch.teacherUid !== newBatch.teacherUid) {
    await sendInAppNotification({
      targetUid: oldBatch.teacherUid,
      title: 'Student Transferred Out',
      message: `${student.displayName} moved from ${oldBatch.name} to ${newBatch.name}.`,
      category: 'class',
      linkTab: 'students',
    });
  }
  await sendInAppNotification({
    targetUid: newBatch.teacherUid,
    title: 'New Student Transferred to Your Batch',
    message: `${student.displayName} is now enrolled in ${newBatch.name} (${newBatch.courseTitle}).`,
    category: 'admission',
    linkTab: 'students',
  });
  await sendInAppNotification({
    targetUid: student.uid,
    title: 'Batch & Ustadh Updated',
    message: `Your group has been updated to ${newBatch.name} (${newBatch.courseTitle}) with ${newBatch.teacherName}.`,
    category: 'class',
    linkTab: 'classes',
  });
  for (const pUid of student.linkedParentUids || []) {
    await sendInAppNotification({
      targetUid: pUid,
      title: `Batch Transfer for ${student.displayName}`,
      message: `${student.displayName} has moved to ${newBatch.name} with ${newBatch.teacherName}.`,
      category: 'class',
      linkTab: 'live-schedule',
    });
  }
  await logAuditEvent({
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorRole: admin.role,
    action: 'TRANSFER_STUDENT_BATCH',
    targetType: 'users',
    targetId: student.uid,
    summary: `Transferred ${student.displayName} from ${oldBatch?.name || 'unassigned'} to ${newBatch.name}`,
  });
}

export async function admitStudentDirectlyByAdmin(input: {
  admin: MadrasaUser;
  studentName: string;
  arabicName?: string;
  email: string;
  phone: string;
  gender: GenderType;
  course: MadrasaCourse;
  batch?: MadrasaBatch | null;
  parentUser?: MadrasaUser | null;
  password?: string;
  existingUsers: MadrasaUser[];
}): Promise<{ studentCode: string; studentUid: string; message: string }> {
  const emailLower = input.email.trim().toLowerCase();
  const displayName = clampStr(input.studentName, MADRASA_LIMITS.nameMax);
  const studentRole: UserRole = input.gender === 'female' ? 'female_student' : 'male_student';
  const studentCode = `DQA-STU-${Date.now().toString().slice(-5)}`;
  const existing = input.existingUsers.find((u) => u.email.trim().toLowerCase() === emailLower);

  let studentUid = existing?.uid || '';
  let statusNote = '';
  const isZeroDirectFee = Number(input.course.admissionFeeInr || 0) <= 0;
  const provisionalFeeKey = studentUid || sanitizeId(`stu-dir-${Date.now()}`);
  const feeId = sanitizeId(`fee-adm-${provisionalFeeKey.slice(0, 14)}-${Date.now().toString().slice(-6)}`);

  if (existing) {
    studentUid = existing.uid;
    await updateDoc(doc(db, 'users', studentUid), {
      studentCode,
      displayName,
      gender: input.gender,
      role: studentRole,
      phone: clampStr(input.phone, MADRASA_LIMITS.phoneMax),
      currentCourseId: input.course.id,
      admissionFeeId: feeId,
      studentActivated: isZeroDirectFee,
      ...(isZeroDirectFee ? { activatedAt: serverTimestamp() } : {}),
      ...(input.batch
        ? {
            assignedBatchIds: arrayUnion(input.batch.id),
            assignedTeacherUid: input.batch.teacherUid,
            assignedTeacherName: input.batch.teacherName,
          }
        : {}),
      ...(input.parentUser
        ? {
            linkedParentUids: arrayUnion(input.parentUser.uid),
            linkedParentNames: arrayUnion(input.parentUser.displayName),
          }
        : {}),
      approvalStatus: 'approved',
      isActive: true,
      updatedAt: serverTimestamp(),
    });
    statusNote = isZeroDirectFee
      ? 'Enrolled existing account immediately.'
      : 'Enrolled existing account; Student Portal unlocks after Admission Fee settlement.';
  } else if (input.password && input.password.trim().length >= 6) {
    try {
      const created = await createProvisionedAuthUser(emailLower, input.password.trim(), displayName);
      studentUid = created.uid;
      const newUser: MadrasaUser = {
        uid: studentUid,
        studentCode,
        displayName,
        arabicName: clampStr(input.arabicName || '', MADRASA_LIMITS.arabicNameMax),
        email: emailLower,
        phone: clampStr(input.phone, MADRASA_LIMITS.phoneMax),
        whatsapp: clampStr(input.phone, MADRASA_LIMITS.phoneMax),
        address: '',
        dateOfBirth: '',
        gender: input.gender,
        role: studentRole,
        approvalStatus: 'approved',
        isActive: true,
        currentCourseId: input.course.id,
        admissionFeeId: feeId,
        studentActivated: isZeroDirectFee,
        ...(isZeroDirectFee ? { activatedAt: serverTimestamp() } : {}),
        ...(input.batch
          ? {
              assignedBatchIds: [input.batch.id],
              assignedTeacherUid: input.batch.teacherUid,
              assignedTeacherName: input.batch.teacherName,
            }
          : {}),
        ...(input.parentUser
          ? {
              linkedParentUids: [input.parentUser.uid],
              linkedParentNames: [input.parentUser.displayName],
            }
          : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'users', studentUid), newUser);
      statusNote = isZeroDirectFee
        ? 'Created Firebase login + live student profile.'
        : 'Created Firebase login; Student Portal stays locked until Admission Fee is paid.';
    } catch {
      studentUid = provisionalFeeKey;
    }
  }

  if (!studentUid || studentUid.startsWith('stu-dir-')) {
    studentUid = studentUid || provisionalFeeKey;
    await setDoc(doc(db, 'provisioned_accounts', emailLower), {
      email: emailLower,
      displayName,
      arabicName: clampStr(input.arabicName || '', MADRASA_LIMITS.arabicNameMax),
      phone: clampStr(input.phone, MADRASA_LIMITS.phoneMax),
      gender: input.gender,
      role: studentRole,
      studentCode,
      placeholderStudentUid: studentUid,
      admissionFeeId: feeId,
      studentActivated: isZeroDirectFee,
      ...(isZeroDirectFee ? { activatedAt: serverTimestamp() } : {}),
      currentCourseId: input.course.id,
      assignedBatchIds: input.batch ? [input.batch.id] : [],
      assignedTeacherUid: input.batch?.teacherUid || '',
      assignedTeacherName: input.batch?.teacherName || '',
      linkedParentUids: input.parentUser ? [input.parentUser.uid] : [],
      linkedParentNames: input.parentUser ? [input.parentUser.displayName] : [],
      updatedAt: serverTimestamp(),
    });
    statusNote = isZeroDirectFee
      ? 'Pre-provisioned student profile; student claims batch on Google Sign-In.'
      : 'Pre-provisioned student profile; locked until Admission Fee is paid.';
  }

  const wb = writeBatch(db);
  if (input.batch) {
    wb.update(doc(db, 'batches', input.batch.id), {
      studentUids: arrayUnion(studentUid),
      ...(input.parentUser ? { linkedParentUids: arrayUnion(input.parentUser.uid) } : {}),
      updatedAt: serverTimestamp(),
    });
  }
  if (input.parentUser) {
    wb.update(doc(db, 'users', input.parentUser.uid), {
      linkedStudentIds: arrayUnion(studentUid),
      updatedAt: serverTimestamp(),
    });
  }

  wb.set(doc(db, 'fee_records', feeId), {
    id: feeId,
    studentUid,
    studentName: displayName,
    ...(input.parentUser ? { parentUid: input.parentUser.uid, linkedParentUids: [input.parentUser.uid] } : {}),
    ...(input.batch?.teacherUid ? { teacherUid: input.batch.teacherUid } : {}),
    courseId: input.course.id,
    courseTitle: input.course.title,
    feeType: 'admission',
    billingMonth: 'Admission 2026',
    baseAmountInr: input.course.admissionFeeInr,
    discountInr: 0,
    lateFeeInr: 0,
    totalAmountInr: input.course.admissionFeeInr,
    paidAmountInr: 0,
    dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    status: input.course.admissionFeeInr === 0 ? 'paid' : 'pending',
    notes: `Direct admission by Academy Office (${studentCode})`,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const progId = sanitizeId(`prog-${studentUid.slice(0, 20)}-${input.course.id.slice(0, 20)}`);
  wb.set(doc(db, 'student_progress', progId), {
    id: progId,
    studentUid,
    studentName: displayName,
    ...(input.parentUser ? { linkedParentUids: [input.parentUser.uid] } : {}),
    courseId: input.course.id,
    courseTitle: input.course.title,
    teacherUid: input.batch?.teacherUid || input.admin.uid,
    currentLesson: 'Lesson 01 · Orientation & Placement',
    completedLessonsCount: 0,
    totalLessonsCount: input.course.totalLessons || 30,
    memorizationSurah: 'Al-Fatihah',
    memorizationPages: 0,
    readingAccuracyPct: 0,
    tajweedScorePct: 0,
    revisionNotes: 'Admitted directly by Administration.',
    overallPct: 0,
    updatedAt: serverTimestamp(),
  });

  await wb.commit();

  if (input.batch?.teacherUid) {
    await sendInAppNotification({
      targetUid: input.batch.teacherUid,
      title: 'New Student Admitted to Your Batch',
      message: `${displayName} (${studentCode}) joined ${input.batch.name}.`,
      category: 'admission',
      linkTab: 'students',
    });
  }
  if (input.parentUser) {
    await sendInAppNotification({
      targetUid: input.parentUser.uid,
      title: 'Student Admission Confirmed',
      message: `${displayName} (${studentCode}) has been admitted to ${input.course.title}.`,
      category: 'admission',
      linkTab: 'overview',
    });
  }

  await logAuditEvent({
    actorUid: input.admin.uid,
    actorEmail: input.admin.email,
    actorRole: input.admin.role,
    action: 'DIRECT_STUDENT_ADMISSION',
    targetType: 'users',
    targetId: studentUid,
    summary: `Directly admitted ${displayName} (${studentCode}) into ${input.course.title}`,
  });

  return {
    studentCode,
    studentUid,
    message: `Admitted ${displayName} (${studentCode}). ${statusNote}`,
  };
}

export async function notifyBatchLiveClassStarted(input: {
  session: MadrasaLiveSession;
  batch?: MadrasaBatch | null;
  students?: MadrasaUser[];
}): Promise<void> {
  const targetStudentUids = Array.from(
    new Set([
      ...(input.batch?.studentUids || []),
      ...(input.students || []).map((s) => s.uid),
    ])
  );
  const parentUids = new Set<string>();
  for (const stu of input.students || []) {
    for (const pUid of stu.linkedParentUids || []) {
      if (pUid) parentUids.add(pUid);
    }
  }

  await Promise.all([
    ...targetStudentUids.map((uid) =>
      sendInAppNotification({
        targetUid: uid,
        title: 'LIVE Zoom Sabak Started!',
        message: `${input.session.teacherName} started "${input.session.title}" (${input.session.batchName}). Join Live Video Sabak now.`,
        category: 'class',
        linkTab: 'live-sabak',
      })
    ),
    ...Array.from(parentUids).map((pUid) =>
      sendInAppNotification({
        targetUid: pUid,
        title: 'Live Zoom Class Started',
        message: `${input.session.teacherName} is live for "${input.session.title}" (${input.session.batchName}).`,
        category: 'class',
        linkTab: 'live-schedule',
      })
    ),
  ]);
}

// ---------------- REAL-TIME PORTAL DATA SUBSCRIPTIONS ----------------

export function subscribeCollectionAll<T>(
  collectionName: string,
  onData: (items: T[]) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, collectionName),
    (snap) => onData(snap.docs.map((d) => d.data() as T)),
    (err) => {
      logFirestoreError(err, OperationType.LIST, collectionName);
    }
  );
}

export function subscribeWhere<T>(
  collectionName: string,
  field: string,
  op: '==' | 'array-contains' | 'in',
  value: unknown,
  onData: (items: T[]) => void
): Unsubscribe {
  const q = query(collection(db, collectionName), where(field, op, value));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as T)),
    (err) => {
      logFirestoreError(err, OperationType.LIST, collectionName);
    }
  );
}

// ---------------- ACADEMIC & TEACHING OPERATIONS ----------------

export async function markBatchAttendance(input: {
  teacher: MadrasaUser;
  batch: MadrasaBatch;
  date: string;
  entries: Array<{
    studentUid: string;
    studentName: string;
    parentUid?: string;
    linkedParentUids?: string[];
    status: AttendanceStatus;
    notes?: string;
  }>;
}): Promise<void> {
  const existingSnaps = await Promise.all(
    input.entries.map((item) => {
      const id = sanitizeId(`att-${input.batch.id.slice(0, 20)}-${input.date}-${item.studentUid.slice(0, 20)}`);
      return getDoc(doc(db, 'attendance', id)).catch(() => null);
    })
  );

  const wb = writeBatch(db);
  input.entries.forEach((item, idx) => {
    const id = sanitizeId(`att-${input.batch.id.slice(0, 20)}-${input.date}-${item.studentUid.slice(0, 20)}`);
    const attRef = doc(db, 'attendance', id);
    const existingSnap = existingSnaps[idx];
    if (existingSnap && existingSnap.exists()) {
      wb.update(attRef, {
        status: item.status,
        notes: clampStr(item.notes || '', 240),
        teacherUid: input.teacher.uid,
        ...(item.parentUid ? { parentUid: item.parentUid } : {}),
        ...(item.linkedParentUids?.length ? { linkedParentUids: item.linkedParentUids } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      const rec: AttendanceRecord & { parentUid?: string; linkedParentUids?: string[] } = {
        id,
        date: input.date,
        batchId: input.batch.id,
        batchName: input.batch.name,
        courseId: input.batch.courseId,
        studentUid: item.studentUid,
        studentName: item.studentName,
        ...(item.parentUid ? { parentUid: item.parentUid } : {}),
        ...(item.linkedParentUids?.length ? { linkedParentUids: item.linkedParentUids } : {}),
        teacherUid: input.teacher.uid,
        status: item.status,
        notes: clampStr(item.notes || '', 240),
        correctedByAdmin: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      wb.set(attRef, rec);
    }
  });
  await wb.commit();

  for (const item of input.entries) {
    if (item.status === 'absent' || item.status === 'late') {
      await sendInAppNotification({
        targetUid: item.studentUid,
        title: `Attendance Marked: ${item.status.toUpperCase()}`,
        message: `${input.batch.name} on ${input.date}: marked ${item.status}.`,
        category: 'attendance',
      });
      const parentTargets = Array.from(
        new Set([item.parentUid, ...(item.linkedParentUids || [])].filter((v): v is string => Boolean(v)))
      );
      for (const pUid of parentTargets) {
        await sendInAppNotification({
          targetUid: pUid,
          title: `Child Attendance Notice (${item.studentName})`,
          message: `Marked ${item.status} in ${input.batch.name} on ${input.date}.`,
          category: 'attendance',
          linkTab: 'attendance',
        });
      }
    }
  }
}

export async function submitAudioRecitation(input: {
  student: MadrasaUser;
  courseId: string;
  courseTitle: string;
  batchId: string;
  teacherUid: string;
  lessonId?: string;
  title: string;
  surahOrAyah: string;
  audioUrl: string;
  storagePath: string;
  durationSeconds: number;
}): Promise<string> {
  const id = sanitizeId(`asub-${input.student.uid.slice(0, 12)}-${Date.now()}`);
  const payload: AudioSubmission & { linkedParentUids?: string[] } = {
    id,
    ...(input.lessonId ? { lessonId: input.lessonId } : {}),
    courseId: input.courseId,
    courseTitle: input.courseTitle,
    batchId: input.batchId,
    studentUid: input.student.uid,
    studentName: input.student.displayName,
    teacherUid: input.teacherUid,
    ...(input.student.linkedParentUids?.length ? { linkedParentUids: input.student.linkedParentUids } : {}),
    title: clampStr(input.title, 160),
    surahOrAyah: clampStr(input.surahOrAyah, 120),
    studentAudioUrl: input.audioUrl,
    studentStoragePath: input.storagePath,
    durationSeconds: Math.max(1, Math.round(input.durationSeconds)),
    status: 'pending_review',
    submittedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'audio_submissions', id), payload);
  await sendInAppNotification({
    targetUid: input.teacherUid,
    title: 'New Student Audio Sabak Received',
    message: `${input.student.displayName} sent "${input.title}" (${input.surahOrAyah}) for your Tajweed review.`,
    category: 'audio',
    linkTab: 'audio-submissions',
  });
  for (const parentUid of input.student.linkedParentUids || []) {
    await sendInAppNotification({
      targetUid: parentUid,
      title: `Audio Sabak Sent by ${input.student.displayName}`,
      message: `Submitted "${input.title}" (${input.surahOrAyah}) to their Ustadh/Ustadha.`,
      category: 'audio',
      linkTab: 'lesson-history',
    });
  }
  return id;
}

export async function reviewAudioSubmission(input: {
  submission: AudioSubmission & { linkedParentUids?: string[] };
  status: 'approved' | 're_record_requested';
  teacherFeedback: string;
  tajweedScore: number;
  teacherFeedbackAudioUrl?: string;
}): Promise<void> {
  await updateDoc(doc(db, 'audio_submissions', input.submission.id), {
    status: input.status,
    teacherFeedback: clampStr(input.teacherFeedback, 800),
    tajweedScore: Math.max(0, Math.min(100, Math.round(input.tajweedScore))),
    ...(input.teacherFeedbackAudioUrl ? { teacherFeedbackAudioUrl: input.teacherFeedbackAudioUrl } : {}),
    reviewedAt: serverTimestamp(),
  });

  // Automatically increment student progress if approved
  if (input.status === 'approved') {
    const progId = sanitizeId(
      `prog-${input.submission.studentUid.slice(0, 20)}-${input.submission.courseId.slice(0, 20)}`
    );
    const progRef = doc(db, 'student_progress', progId);
    const progSnap = await getDoc(progRef);
    if (progSnap.exists()) {
      const prev = progSnap.data() as StudentProgressRecord;
      const completed = Math.min(prev.totalLessonsCount || 30, (prev.completedLessonsCount || 0) + 1);
      const overallPct = Math.min(100, Math.round((completed / (prev.totalLessonsCount || 30)) * 100));
      await updateDoc(progRef, {
        completedLessonsCount: completed,
        tajweedScorePct: Math.round(input.tajweedScore),
        overallPct,
        currentLesson: input.submission.surahOrAyah || prev.currentLesson,
        updatedAt: serverTimestamp(),
      });
    }
  }

  await sendInAppNotification({
    targetUid: input.submission.studentUid,
    title:
      input.status === 'approved'
        ? 'Audio Sabak Approved!'
        : 'Audio Sabak: Re-recording Requested',
    message: `${input.submission.title} (${input.tajweedScore}/100): ${input.teacherFeedback}`,
    category: 'audio',
    linkTab: 'audio-sabak',
  });

  for (const parentUid of input.submission.linkedParentUids || []) {
    await sendInAppNotification({
      targetUid: parentUid,
      title:
        input.status === 'approved'
          ? `${input.submission.studentName}'s Sabak Approved`
          : `${input.submission.studentName}: Sabak Correction Requested`,
      message: `${input.submission.title} (${input.tajweedScore}/100): ${input.teacherFeedback}`,
      category: 'audio',
      linkTab: 'lesson-history',
    });
  }
}

export async function submitHomeworkWork(input: {
  student: MadrasaUser;
  homework: HomeworkAssignment;
  notes: string;
  fileUrl?: string;
  fileName?: string;
}): Promise<void> {
  const id = sanitizeId(`hwsub-${input.homework.id.slice(0, 20)}-${input.student.uid.slice(0, 20)}`);
  const payload: HomeworkSubmission & { linkedParentUids?: string[] } = {
    id,
    homeworkId: input.homework.id,
    homeworkTitle: input.homework.title,
    courseId: input.homework.courseId,
    batchId: input.homework.batchId,
    studentUid: input.student.uid,
    studentName: input.student.displayName,
    teacherUid: input.homework.teacherUid,
    ...(input.student.linkedParentUids?.length ? { linkedParentUids: input.student.linkedParentUids } : {}),
    notes: clampStr(input.notes, 1000),
    ...(input.fileUrl ? { fileUrl: input.fileUrl } : {}),
    ...(input.fileName ? { fileName: input.fileName } : {}),
    status: 'submitted',
    submittedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'homework_submissions', id), payload);
  await sendInAppNotification({
    targetUid: input.homework.teacherUid,
    title: 'Homework Submitted',
    message: `${input.student.displayName} submitted "${input.homework.title}".`,
    category: 'homework',
    linkTab: 'homework',
  });
}

export async function gradeHomeworkSubmission(input: {
  submission: HomeworkSubmission & { linkedParentUids?: string[] };
  marksObtained: number;
  grade: string;
  teacherComment: string;
}): Promise<void> {
  await updateDoc(doc(db, 'homework_submissions', input.submission.id), {
    status: 'reviewed',
    marksObtained: Math.max(0, Math.round(input.marksObtained)),
    grade: clampStr(input.grade, 20),
    teacherComment: clampStr(input.teacherComment, 600),
    reviewedAt: serverTimestamp(),
  });

  await sendInAppNotification({
    targetUid: input.submission.studentUid,
    title: `Homework Graded: ${input.grade}`,
    message: `"${input.submission.homeworkTitle}" — Marks: ${input.marksObtained}. ${input.teacherComment}`,
    category: 'homework',
    linkTab: 'homework',
  });

  for (const pUid of input.submission.linkedParentUids || []) {
    await sendInAppNotification({
      targetUid: pUid,
      title: `${input.submission.studentName}'s Homework Graded (${input.grade})`,
      message: `"${input.submission.homeworkTitle}" — Marks: ${input.marksObtained}. ${input.teacherComment}`,
      category: 'homework',
      linkTab: 'academics',
    });
  }
}

export function computeEffectiveFeeStatus(
  fee: FeeRecord,
  gracePeriodDays = 5
): FeeRecord['status'] {
  if (
    isFeeSettledStatus(fee.status) ||
    fee.status === 'refunded' ||
    fee.status === 'payment_initiated'
  ) {
    return fee.status;
  }
  const balance = Math.max(0, Number(fee.totalAmountInr || 0) - Number(fee.paidAmountInr || 0));
  if (balance <= 0) return fee.status;

  if (fee.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(fee.dueDate)) {
    const dueMs = Date.parse(`${fee.dueDate}T23:59:59Z`);
    if (!Number.isNaN(dueMs) && Date.now() > dueMs + Math.max(0, gracePeriodDays) * 86400000) {
      return 'overdue';
    }
  }
  return fee.status;
}

export async function syncOverdueFeeStatuses(
  admin: MadrasaUser,
  fees: FeeRecord[],
  gracePeriodDays = 5
): Promise<number> {
  const candidates = fees.filter(
    (f) =>
      (f.status === 'pending' || f.status === 'unpaid' || f.status === 'partial') &&
      computeEffectiveFeeStatus(f, gracePeriodDays) === 'overdue'
  );
  if (candidates.length === 0) return 0;
  const wb = writeBatch(db);
  for (const fee of candidates.slice(0, 400)) {
    wb.update(doc(db, 'fee_records', fee.id), {
      status: 'overdue',
      updatedAt: serverTimestamp(),
    });
  }
  await wb.commit();
  await logAuditEvent({
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorRole: admin.role,
    action: 'OVERDUE_FEES_SYNCED',
    targetType: 'fee_records',
    targetId: 'batch-sync',
    summary: `Marked ${candidates.length} unpaid invoice(s) past due + ${gracePeriodDays}d grace period as overdue.`,
  });
  return candidates.length;
}

export async function generateMonthlyFeesForStudents(input: {
  admin: MadrasaUser;
  billingMonth: string;
  dueDate: string;
  students: MadrasaUser[];
  courses: MadrasaCourse[];
  discountInr?: number;
  feeSettings?: AcademyFeeSettings;
  includeBooksFee?: boolean;
  includeAdditionalFee?: boolean;
}): Promise<number> {
  const settings = input.feeSettings || (await getFeeSettingsOnce());
  const wb = writeBatch(db);
  let createdCount = 0;

  for (const stu of input.students) {
    if (!stu.isActive || !stu.currentCourseId) continue;
    const course = input.courses.find((c) => c.id === stu.currentCourseId);
    if (!course) continue;

    const feeId = sanitizeId(`fee-${stu.uid.slice(0, 14)}-${input.billingMonth}`);
    const base = Math.max(
      0,
      Math.round(
        settings.courseMonthlyFees?.[course.id] ??
          course.monthlyFeeInr ??
          settings.defaultMonthlyTuitionFeeInr ??
          0
      )
    );
    const booksFeeInr = input.includeBooksFee ? Math.max(0, Math.round(settings.booksFeeInr || 0)) : 0;
    const additionalFeeInr = input.includeAdditionalFee
      ? Math.max(0, Math.round(settings.additionalFeeInr || 0))
      : 0;
    const subtotal = base + booksFeeInr + additionalFeeInr;
    const discount = Math.min(
      subtotal,
      Math.max(0, Math.round(input.discountInr ?? settings.defaultDiscountInr ?? 0))
    );
    const total = Math.max(0, subtotal - discount);
    const parentUid = stu.linkedParentUids?.[0] || '';
    const linkedParents = Array.isArray(stu.linkedParentUids) ? stu.linkedParentUids.filter(Boolean) : [];

    const rec: FeeRecord = {
      id: feeId,
      studentUid: stu.uid,
      studentName: stu.displayName,
      ...(parentUid ? { parentUid } : {}),
      ...(linkedParents.length > 0 ? { linkedParentUids: linkedParents } : {}),
      ...(stu.assignedTeacherUid ? { teacherUid: stu.assignedTeacherUid } : {}),
      courseId: course.id,
      courseTitle: course.title,
      feeType: 'monthly',
      billingMonth: input.billingMonth,
      baseAmountInr: base,
      ...(booksFeeInr > 0 ? { booksFeeInr } : {}),
      ...(additionalFeeInr > 0
        ? {
            additionalFeeInr,
            additionalFeeLabel: settings.additionalFeeLabel || 'Additional Fee',
          }
        : {}),
      discountInr: discount,
      lateFeeInr: 0,
      totalAmountInr: total,
      paidAmountInr: 0,
      dueDate: input.dueDate,
      status: total === 0 ? 'paid' : 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    wb.set(doc(db, 'fee_records', feeId), rec);
    createdCount += 1;
  }

  if (createdCount > 0) {
    await wb.commit();
    await logAuditEvent({
      actorUid: input.admin.uid,
      actorEmail: input.admin.email,
      actorRole: input.admin.role,
      action: 'MONTHLY_FEES_GENERATED',
      targetType: 'fee_records',
      targetId: input.billingMonth,
      summary: `Generated ${createdCount} monthly fee invoices for ${input.billingMonth} (Due ${input.dueDate})`,
    });
  }
  return createdCount;
}

export async function recordCashFeePayment(input: {
  admin: MadrasaUser;
  fee: FeeRecord;
  amountPaidInr: number;
  notes?: string;
}): Promise<string> {
  const newPaid = Math.min(input.fee.totalAmountInr, (input.fee.paidAmountInr || 0) + input.amountPaidInr);
  const isSettled = newPaid >= input.fee.totalAmountInr;
  const receiptNumber = input.fee.receiptNumber || `DQA-RCPT-${Date.now().toString().slice(-6)}`;

  await updateDoc(doc(db, 'fee_records', input.fee.id), {
    paidAmountInr: newPaid,
    status: isSettled ? 'paid' : 'partial',
    paymentMethod: 'cash',
    transactionId: receiptNumber,
    receiptNumber,
    notes: clampStr(input.notes || 'Cash payment recorded by Academy Office.', 300),
    paidAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (isSettled && input.fee.feeType === 'admission' && input.fee.admissionId) {
    await updateDoc(doc(db, 'admissions', input.fee.admissionId), {
      admissionFeeStatus: 'paid',
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }

  await sendInAppNotification({
    targetUid: input.fee.studentUid,
    title: 'Cash Fee Payment Recorded',
    message: `INR ${input.amountPaidInr} recorded for ${input.fee.billingMonth}. Receipt #${receiptNumber}.`,
    category: 'fee',
    linkTab: 'fees',
  });
  const parentTargets = Array.from(
    new Set([input.fee.parentUid, ...(input.fee.linkedParentUids || [])].filter((v): v is string => Boolean(v)))
  );
  for (const pUid of parentTargets) {
    await sendInAppNotification({
      targetUid: pUid,
      title: 'Fee Receipt Issued',
      message: `INR ${input.amountPaidInr} paid for ${input.fee.studentName} (${input.fee.billingMonth}). Receipt #${receiptNumber}.`,
      category: 'fee',
      linkTab: 'fees',
    });
  }

  await logAuditEvent({
    actorUid: input.admin.uid,
    actorEmail: input.admin.email,
    actorRole: input.admin.role,
    action: 'CASH_PAYMENT_RECORDED',
    targetType: 'fee_records',
    targetId: input.fee.id,
    summary: `Recorded INR ${input.amountPaidInr} cash payment (${receiptNumber})`,
  });

  return receiptNumber;
}

export async function issueStudentCertificate(input: {
  admin: MadrasaUser;
  student: MadrasaUser;
  course: MadrasaCourse;
  grade: string;
  completionDate: string;
  teacherUid?: string;
  teacherName?: string;
  teacherSignatureUrl?: string;
  principalSignatureUrl?: string;
  academySealUrl?: string;
}): Promise<CertificateRecord> {
  const certNum = `DQA-CERT-${Date.now().toString().slice(-6)}`;
  const id = sanitizeId(certNum);
  const record: CertificateRecord & { linkedParentUids?: string[] } = {
    id,
    certificateNumber: certNum,
    studentUid: input.student.uid,
    studentName: input.student.displayName,
    ...(input.student.linkedParentUids?.length ? { linkedParentUids: input.student.linkedParentUids } : {}),
    courseId: input.course.id,
    courseTitle: input.course.title,
    completionDate: input.completionDate,
    grade: clampStr(input.grade, 20),
    issuedByUid: input.admin.uid,
    ...(input.teacherUid ? { teacherUid: input.teacherUid } : {}),
    ...(input.teacherName ? { teacherName: clampStr(input.teacherName, 120) } : {}),
    ...(input.teacherSignatureUrl ? { teacherSignatureUrl: input.teacherSignatureUrl } : {}),
    ...(input.principalSignatureUrl ? { principalSignatureUrl: input.principalSignatureUrl } : {}),
    ...(input.academySealUrl ? { academySealUrl: input.academySealUrl } : {}),
    status: 'active',
    createdAt: serverTimestamp(),
  };

  const wb = writeBatch(db);
  wb.set(doc(db, 'certificates', id), record);
  wb.set(doc(db, 'certificate_verifications', certNum), {
    certificateNumber: certNum,
    studentName: input.student.displayName,
    courseTitle: input.course.title,
    completionDate: input.completionDate,
    grade: clampStr(input.grade, 20),
    status: 'active',
  });
  await wb.commit();

  await sendInAppNotification({
    targetUid: input.student.uid,
    title: 'Completion Certificate Issued',
    message: `Congratulations! Certificate ${certNum} for ${input.course.title} is now available.`,
    category: 'exam',
    linkTab: 'certificates',
  });
  for (const pUid of input.student.linkedParentUids || []) {
    await sendInAppNotification({
      targetUid: pUid,
      title: `Certificate Issued for ${input.student.displayName}`,
      message: `Certificate ${certNum} for ${input.course.title} (${input.grade}) has been issued.`,
      category: 'exam',
      linkTab: 'academics',
    });
  }

  await logAuditEvent({
    actorUid: input.admin.uid,
    actorEmail: input.admin.email,
    actorRole: input.admin.role,
    action: 'CERTIFICATE_ISSUED',
    targetType: 'certificates',
    targetId: certNum,
    summary: `Issued certificate ${certNum} to ${input.student.displayName}`,
  });

  return record;
}

// ---------------- LIVE ZOOM CLASSROOM & CLOUD RECORDINGS ----------------

export function resolveSessionTargetRecipients(input: {
  batch: MadrasaBatch;
  students: MadrasaUser[];
  targetStudentUids?: string[];
}): {
  targetStudentUids: string[];
  allowedStudentUids: string[];
  linkedParentUids: string[];
} {
  const batchMemberUids = Array.from(
    new Set([
      ...input.batch.studentUids,
      ...input.students
        .filter((s) => s.assignedBatchIds?.includes(input.batch.id))
        .map((s) => s.uid),
    ])
  );
  const selectedTargets = (input.targetStudentUids || []).filter(Boolean);
  const allowedStudentUids = selectedTargets.length > 0 ? selectedTargets : batchMemberUids;

  const parentSet = new Set<string>(selectedTargets.length === 0 ? input.batch.linkedParentUids || [] : []);
  for (const stu of input.students) {
    if (allowedStudentUids.includes(stu.uid)) {
      for (const pUid of stu.linkedParentUids || []) {
        if (pUid) parentSet.add(pUid);
      }
    }
  }

  return {
    targetStudentUids: selectedTargets,
    allowedStudentUids,
    linkedParentUids: Array.from(parentSet),
  };
}

const PLACEHOLDER_ZOOM_IDS = new Set([
  '81234567890',
  '1234567890',
  '12345678901',
  '0000000000',
  '00000000000',
  '9999999999',
  '99999999999',
  '1111111111',
  '11111111111',
  '8888888888',
  '88888888888',
]);

export function isPlaceholderZoomMeetingId(raw?: string): boolean {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return true;
  if (PLACEHOLDER_ZOOM_IDS.has(digits)) return true;
  if (/^(\d)\1{8,14}$/.test(digits)) return true;
  return false;
}

export function parseZoomMeetingId(raw?: string): string {
  const clean = (raw || '').trim();
  if (/^[0-9]{9,15}$/.test(clean)) {
    return isPlaceholderZoomMeetingId(clean) ? '' : clean;
  }
  const digitsMatch = clean.match(/\/j\/([0-9]{9,15})/i) || clean.match(/\b([0-9]{9,15})\b/);
  const found = digitsMatch ? digitsMatch[1] : '';
  return found && !isPlaceholderZoomMeetingId(found) ? found : '';
}

export async function repairLiveSessionRoom(
  session: MadrasaLiveSession,
  preferZoomApi = true
): Promise<MadrasaLiveSession> {
  if (!preferZoomApi) {
    throw new Error(
      'Zoom Server-to-Server API is required to generate a real Zoom meeting room. Please configure ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, and ZOOM_CLIENT_SECRET.'
    );
  }

  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    throw new Error('Authentication required to create a live Zoom classroom.');
  }

  const startTimeIso =
    session.scheduledDate && session.scheduledTime
      ? `${session.scheduledDate}T${session.scheduledTime.slice(0, 5)}:00+05:30`
      : undefined;

  const apiRes = await fetch('/api/zoom/meetings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      batchId: session.batchId,
      topic: session.title || 'Live Sabak',
      startTimeIso,
      durationMinutes: session.durationMinutes || 45,
      password: session.zoomPasscode || undefined,
    }),
  });
  const json = (await apiRes.json().catch(() => ({}))) as {
    meetingId?: string;
    meetingNumber?: string;
    zoomUuid?: string;
    password?: string;
    passcode?: string;
    joinUrl?: string;
    startUrl?: string;
    error?: string;
  };
  const resolvedId = json.meetingNumber || json.meetingId || '';
  if (!apiRes.ok || !resolvedId || isPlaceholderZoomMeetingId(resolvedId)) {
    throw new Error(
      json.error || 'Unable to create a Zoom meeting via Zoom Server-to-Server API.'
    );
  }

  const zoomMeetingNumber = resolvedId;
  const zoomUuid = json.zoomUuid || '';
  const zoomPasscode = json.passcode || json.password || session.zoomPasscode || '';
  const joinUrl = json.joinUrl || `https://zoom.us/j/${resolvedId}`;
  const startUrl = json.startUrl || '';

  await updateDoc(doc(db, 'live_sessions', session.id), {
    zoomMeetingNumber,
    ...(zoomUuid ? { zoomUuid } : {}),
    ...(zoomPasscode ? { zoomPasscode } : {}),
    meetingUrl: clampStr(joinUrl, 1200),
    joinUrl: clampStr(joinUrl, 1200),
    ...(startUrl ? { startUrl: clampStr(startUrl, 2000) } : {}),
    meetingProvider: 'zoom',
    updatedAt: serverTimestamp(),
  });

  return {
    ...session,
    zoomMeetingNumber,
    ...(zoomUuid ? { zoomUuid } : {}),
    ...(zoomPasscode ? { zoomPasscode } : {}),
    meetingUrl: joinUrl,
    joinUrl,
    ...(startUrl ? { startUrl } : {}),
    meetingProvider: 'zoom',
  };
}

export interface SmsReminderRecipientPayload {
  uid: string;
  name: string;
  role: 'student' | 'parent';
  phone: string;
}

export function collectSessionSmsRecipients(
  session: Pick<MadrasaLiveSession, 'allowedStudentUids' | 'targetStudentUids' | 'linkedParentUids'>,
  usersList: MadrasaUser[]
): SmsReminderRecipientPayload[] {
  const byUid = new Map<string, SmsReminderRecipientPayload>();
  const studentTargets = new Set(
    (session.targetStudentUids && session.targetStudentUids.length > 0
      ? session.targetStudentUids
      : session.allowedStudentUids) || []
  );
  const parentTargets = new Set(session.linkedParentUids || []);

  for (const u of usersList) {
    const phone = (u.whatsapp || u.phone || '').trim();
    if (!phone) continue;
    const isParent = u.role === 'parent';
    if (!isParent && studentTargets.has(u.uid)) {
      byUid.set(u.uid, { uid: u.uid, name: u.displayName, role: 'student', phone });
    } else if (
      isParent &&
      (parentTargets.has(u.uid) || (u.linkedStudentIds || []).some((sid) => studentTargets.has(sid)))
    ) {
      byUid.set(u.uid, { uid: u.uid, name: u.displayName, role: 'parent', phone });
    }
  }
  return Array.from(byUid.values());
}

export async function registerLiveSessionForSmsReminder(
  session: MadrasaLiveSession,
  usersList: MadrasaUser[]
): Promise<{
  smsConfigured: boolean;
  smsProvider: string;
  reminderSent30Min: boolean;
  reminderSentAt?: string | null;
  reminderLastError?: string | null;
} | null> {
  try {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return null;
    const recipients = collectSessionSmsRecipients(session, usersList);
    const res = await fetch('/api/sms/register-session', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sessionId: session.id,
        batchId: session.batchId,
        batchName: session.batchName,
        title: session.title,
        teacherUid: session.teacherUid,
        teacherName: session.teacherName,
        scheduledDate: session.scheduledDate,
        scheduledTime: session.scheduledTime,
        zoomMeetingNumber: session.zoomMeetingNumber,
        zoomPasscode: session.zoomPasscode,
        joinUrl: session.joinUrl || session.meetingUrl,
        status: session.status,
        reminderSent30Min: Boolean(session.reminderSent30Min),
        recipients,
      }),
    });
    if (!res.ok) return null;
    return (await res.json()) as {
      smsConfigured: boolean;
      smsProvider: string;
      reminderSent30Min: boolean;
      reminderSentAt?: string | null;
      reminderLastError?: string | null;
    };
  } catch {
    return null;
  }
}

export async function sendManualClassSmsReminder(
  session: MadrasaLiveSession,
  usersList: MadrasaUser[]
): Promise<{
  success: boolean;
  sentCount: number;
  failedCount: number;
  skippedNoPhoneCount: number;
  provider: string;
  smsConfigured: boolean;
  error?: string;
}> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    throw new Error('Authentication required to send class SMS reminders.');
  }
  const recipients = collectSessionSmsRecipients(session, usersList);
  const res = await fetch(`/api/zoom/sessions/${encodeURIComponent(session.id)}/send-reminder`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      batchId: session.batchId,
      batchName: session.batchName,
      title: session.title,
      teacherName: session.teacherName,
      scheduledDate: session.scheduledDate,
      scheduledTime: session.scheduledTime,
      zoomMeetingNumber: session.zoomMeetingNumber,
      zoomPasscode: session.zoomPasscode,
      joinUrl: session.joinUrl || session.meetingUrl,
      recipients,
    }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    sentCount?: number;
    failedCount?: number;
    skippedNoPhoneCount?: number;
    provider?: string;
    smsConfigured?: boolean;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(json.error || 'Unable to send SMS reminder.');
  }
  return {
    success: Boolean(json.success),
    sentCount: Number(json.sentCount || 0),
    failedCount: Number(json.failedCount || 0),
    skippedNoPhoneCount: Number(json.skippedNoPhoneCount || 0),
    provider: String(json.provider || 'sms'),
    smsConfigured: json.smsConfigured !== false,
    error: json.error,
  };
}

export function formatSessionDateTime(scheduledDate?: string, scheduledTime?: string): string {
  const dateStr = (scheduledDate || '').trim();
  const timeStr = (scheduledTime || '').trim();
  if (!dateStr) return timeStr || 'Date TBD';
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  let prettyDate = dateStr;
  if (match) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthIdx = Math.max(0, Math.min(11, Number(match[2]) - 1));
    prettyDate = `${match[3]} ${months[monthIdx]} ${match[1]}`;
  }
  const cleanTime = timeStr ? timeStr.slice(0, 5) : '';
  return cleanTime ? `${prettyDate}, ${cleanTime}` : prettyDate;
}

export async function createZoomLiveSession(input: {
  teacher: MadrasaUser;
  batch: MadrasaBatch;
  students: MadrasaUser[];
  allUsersForSms?: MadrasaUser[];
  title: string;
  subjectName?: string;
  instructions?: string;
  scheduledDate: string;
  scheduledTime: string;
  durationMinutes: number;
  startNow: boolean;
  useZoomApi: boolean;
  reuseBatchRoom?: boolean;
  manualMeetingId?: string;
  manualPasscode?: string;
  manualMeetingUrl?: string;
  targetStudentUids?: string[];
}): Promise<{ session: MadrasaLiveSession; usedZoomApi: boolean; apiNotice?: string }> {
  const extractedManualId = parseZoomMeetingId(input.manualMeetingId || input.manualMeetingUrl);
  const cleanBatchZoomId = parseZoomMeetingId(input.batch.zoomMeetingNumber);
  let zoomMeetingNumber = extractedManualId || (input.reuseBatchRoom ? cleanBatchZoomId : '');
  let zoomUuid = '';
  let zoomPasscode = (input.manualPasscode || '').trim().slice(0, 32);
  let meetingUrl = (input.manualMeetingUrl || '').trim();
  let joinUrl = meetingUrl;
  let startUrl = '';
  let usedZoomApi = false;
  let apiNotice: string | undefined;

  if (input.useZoomApi && !meetingUrl && !extractedManualId) {
    const token = await auth.currentUser?.getIdToken();
    if (!token) {
      throw new Error('Authentication required to create a Zoom live class.');
    }
    const startTimeIso = input.startNow
      ? undefined
      : `${input.scheduledDate}T${input.scheduledTime.slice(0, 5)}:00+05:30`;
    const apiRes = await fetch('/api/zoom/meetings', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        batchId: input.batch.id,
        topic: input.title,
        startTimeIso,
        durationMinutes: input.durationMinutes,
        password: zoomPasscode || undefined,
      }),
    });
    const json = (await apiRes.json().catch(() => ({}))) as {
      meetingId?: string;
      meetingNumber?: string;
      zoomUuid?: string;
      password?: string;
      passcode?: string;
      joinUrl?: string;
      startUrl?: string;
      error?: string;
    };
    const apiMeetingId = json.meetingNumber || json.meetingId || '';
    if (apiRes.ok && apiMeetingId && !isPlaceholderZoomMeetingId(apiMeetingId)) {
      zoomMeetingNumber = apiMeetingId;
      zoomUuid = json.zoomUuid || '';
      zoomPasscode = json.passcode || json.password || zoomPasscode;
      joinUrl = json.joinUrl || `https://zoom.us/j/${apiMeetingId}`;
      meetingUrl = joinUrl;
      startUrl = json.startUrl || '';
      usedZoomApi = true;
    } else if (!input.reuseBatchRoom || !cleanBatchZoomId) {
      throw new Error(
        json.error ||
          'Unable to create Zoom meeting via Server-to-Server API. Verify ZOOM_ACCOUNT_ID / ZOOM_CLIENT_ID / ZOOM_CLIENT_SECRET or enter a valid Zoom Meeting Link / ID.'
      );
    } else {
      zoomMeetingNumber = cleanBatchZoomId;
      apiNotice = json.error || 'Used assigned Batch Zoom Meeting ID because Zoom API returned an error.';
    }
  }

  if (!zoomMeetingNumber || isPlaceholderZoomMeetingId(zoomMeetingNumber)) {
    throw new Error(
      'Please enter a valid 9-15 digit Zoom Meeting ID/link, enable Zoom API auto-creation, or check "Reuse Batch Recurring Room".'
    );
  }

  if (!joinUrl) {
    joinUrl = `https://zoom.us/j/${zoomMeetingNumber}${
      zoomPasscode ? `?pwd=${encodeURIComponent(zoomPasscode)}` : ''
    }`;
  }
  if (!meetingUrl) {
    meetingUrl = joinUrl;
  }

  const { targetStudentUids, allowedStudentUids, linkedParentUids } = resolveSessionTargetRecipients({
    batch: input.batch,
    students: input.students,
    targetStudentUids: input.targetStudentUids,
  });

  const id = sanitizeId(`sess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const session: MadrasaLiveSession = {
    id,
    batchId: input.batch.id,
    batchName: input.batch.name,
    courseId: input.batch.courseId,
    courseTitle: input.batch.courseTitle,
    ...(input.subjectName ? { subjectName: clampStr(input.subjectName, 160) } : {}),
    teacherUid: input.teacher.uid,
    teacherName: input.teacher.displayName,
    title: clampStr(input.title, 160),
    ...(input.instructions ? { instructions: clampStr(input.instructions, 600) } : {}),
    scheduledDate: input.scheduledDate,
    scheduledTime: input.scheduledTime,
    durationMinutes: Math.max(10, Math.min(240, Math.round(input.durationMinutes))),
    zoomMeetingNumber,
    ...(zoomUuid ? { zoomUuid } : {}),
    ...(zoomPasscode ? { zoomPasscode } : {}),
    meetingUrl: clampStr(meetingUrl, 1200),
    joinUrl: clampStr(joinUrl, 1200),
    ...(startUrl ? { startUrl: clampStr(startUrl, 2000) } : {}),
    meetingProvider: 'zoom',
    status: input.startNow ? 'live' : 'scheduled',
    ...(targetStudentUids.length > 0 ? { targetStudentUids } : {}),
    allowedStudentUids,
    linkedParentUids,
    attendeeUids: [],
    recordingStatus: 'none',
    reminderSent30Min: false,
    ...(input.startNow ? { startedAt: serverTimestamp() } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'live_sessions', id), session);

  // Sync with backend 30-min automated SMS reminder scheduler
  await registerLiveSessionForSmsReminder(session, input.allUsersForSms || input.students);

  const notifyTitle = input.startNow ? 'LIVE Sabak Classroom Started!' : 'New Live Class Scheduled';
  const notifyMsg = `${input.teacher.displayName} ${input.startNow ? 'started' : 'scheduled'} "${session.title}" (${input.batch.name} · ${input.scheduledDate} ${input.scheduledTime}).`;

  await Promise.all([
    ...allowedStudentUids.map((uid) =>
      sendInAppNotification({
        targetUid: uid,
        title: notifyTitle,
        message: notifyMsg,
        category: 'class',
        linkTab: 'live-sabak',
      })
    ),
    ...linkedParentUids.map((pUid) =>
      sendInAppNotification({
        targetUid: pUid,
        title: notifyTitle,
        message: notifyMsg,
        category: 'class',
        linkTab: 'live-schedule',
      })
    ),
  ]);

  return { session, usedZoomApi, apiNotice };
}

export async function editLiveClassSession(input: {
  session: MadrasaLiveSession;
  batch: MadrasaBatch;
  students: MadrasaUser[];
  title: string;
  subjectName?: string;
  instructions?: string;
  scheduledDate: string;
  scheduledTime: string;
  durationMinutes: number;
  targetStudentUids?: string[];
}): Promise<void> {
  const { targetStudentUids, allowedStudentUids, linkedParentUids } = resolveSessionTargetRecipients({
    batch: input.batch,
    students: input.students,
    targetStudentUids: input.targetStudentUids,
  });

  await updateDoc(doc(db, 'live_sessions', input.session.id), {
    title: clampStr(input.title, 160),
    subjectName: clampStr(input.subjectName || '', 160),
    instructions: clampStr(input.instructions || '', 600),
    scheduledDate: input.scheduledDate,
    scheduledTime: input.scheduledTime,
    durationMinutes: Math.max(10, Math.min(240, Math.round(input.durationMinutes))),
    targetStudentUids,
    allowedStudentUids,
    linkedParentUids,
    updatedAt: serverTimestamp(),
  });
}

export async function cancelLiveClassSession(input: {
  session: MadrasaLiveSession;
  reason?: string;
}): Promise<void> {
  const reasonClean = clampStr(input.reason || 'Cancelled by Ustadh/Ustadha.', 300);
  await updateDoc(doc(db, 'live_sessions', input.session.id), {
    status: 'cancelled',
    cancelledReason: reasonClean,
    updatedAt: serverTimestamp(),
  });

  const recipients = Array.from(
    new Set([
      ...(input.session.allowedStudentUids || []),
      ...(input.session.targetStudentUids || []),
      ...(input.session.linkedParentUids || []),
    ])
  );
  await Promise.all(
    recipients.map((uid) =>
      sendInAppNotification({
        targetUid: uid,
        title: 'Live Class Cancelled',
        message: `"${input.session.title}" (${input.session.scheduledDate} ${input.session.scheduledTime}) was cancelled. Reason: ${reasonClean}`,
        category: 'class',
      })
    )
  );
}

export async function endZoomLiveSession(input: {
  session: MadrasaLiveSession;
  completedDurationMinutes?: number;
}): Promise<void> {
  const token = await auth.currentUser?.getIdToken().catch(() => undefined);
  if (token) {
    await fetch(`/api/zoom/meetings/${encodeURIComponent(input.session.zoomMeetingNumber)}/end`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ batchId: input.session.batchId }),
    }).catch(() => {});
  }

  const nextRecStatus =
    input.session.recordingStatus === 'completed'
      ? 'completed'
      : input.session.recordingStatus === 'no_cloud_recording'
        ? 'no_cloud_recording'
        : 'none';

  await updateDoc(doc(db, 'live_sessions', input.session.id), {
    status: 'completed',
    completedDurationMinutes: input.completedDurationMinutes ?? input.session.durationMinutes,
    recordingStatus: nextRecStatus,
    endedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function attachSessionRecording(input: {
  sessionId: string;
  recordingUrl?: string;
  recordingAudioUrl?: string;
  recordingSource: NonNullable<MadrasaLiveSession['recordingSource']>;
  recordingSizeBytes?: number;
  recordingDurationSeconds?: number;
  recordingPublished?: boolean;
  statusNote?: string;
}): Promise<void> {
  const videoUrl = (input.recordingUrl || '').trim();
  const audioUrl = (input.recordingAudioUrl || '').trim();
  if (!videoUrl && !audioUrl) {
    throw new Error('Please provide a valid recorded video or audio URL.');
  }
  if (videoUrl && !isSafeAcademyUrl(videoUrl)) {
    throw new Error('Recording video URL format is invalid.');
  }
  if (audioUrl && !isSafeAcademyUrl(audioUrl)) {
    throw new Error('Recording audio URL format is invalid.');
  }

  await updateDoc(doc(db, 'live_sessions', input.sessionId), {
    recordingStatus: 'completed',
    ...(videoUrl ? { recordingUrl: clampStr(videoUrl, 1200) } : {}),
    ...(audioUrl ? { recordingAudioUrl: clampStr(audioUrl, 1200) } : {}),
    recordingSource: input.recordingSource,
    ...(typeof input.recordingSizeBytes === 'number' && input.recordingSizeBytes > 0
      ? { recordingSizeBytes: Math.round(input.recordingSizeBytes) }
      : {}),
    ...(typeof input.recordingDurationSeconds === 'number' && input.recordingDurationSeconds >= 0
      ? { recordingDurationSeconds: Math.round(input.recordingDurationSeconds) }
      : {}),
    recordingPublished: input.recordingPublished ?? true,
    recordingStatusNote: clampStr(
      input.statusNote ||
        (input.recordingSource === 'browser_recorder'
          ? 'Recorded directly in-app by teacher.'
          : input.recordingSource === 'manual_upload'
            ? 'Uploaded manually by teacher.'
            : 'Synced from Zoom Cloud Recording.'),
      300
    ),
    updatedAt: serverTimestamp(),
  });
}

export async function toggleSessionRecordingPublished(
  sessionId: string,
  recordingPublished: boolean
): Promise<void> {
  await updateDoc(doc(db, 'live_sessions', sessionId), {
    recordingPublished,
    updatedAt: serverTimestamp(),
  });
}

export async function syncZoomSessionRecordings(input: {
  session: MadrasaLiveSession;
  canPersistToFirestore: boolean;
}): Promise<{
  recordingStatus: 'none' | 'processing' | 'completed' | 'no_cloud_recording';
  recordingUrl: string;
  recordingAudioUrl: string;
  recordingFiles: NonNullable<MadrasaLiveSession['recordingFiles']>;
  statusNote?: string;
}> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    throw new Error('Authentication required to check Zoom cloud recordings.');
  }
  const url = `/api/zoom/meetings/${encodeURIComponent(
    input.session.zoomMeetingNumber
  )}/recordings?batchId=${encodeURIComponent(input.session.batchId)}&sessionId=${encodeURIComponent(
    input.session.id
  )}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const json = (await res.json().catch(() => ({}))) as {
    recordingStatus?: 'none' | 'processing' | 'completed' | 'no_cloud_recording';
    recordingUrl?: string;
    recordingAudioUrl?: string;
    recordingFiles?: NonNullable<MadrasaLiveSession['recordingFiles']>;
    statusNote?: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(json.error || 'Unable to sync recordings.');
  }

  const nextStatus = json.recordingStatus || 'no_cloud_recording';
  const nextUrl = json.recordingUrl || '';
  const nextAudioUrl = json.recordingAudioUrl || '';
  const nextFiles = json.recordingFiles || [];
  const nextNote = json.statusNote || '';

  const hasExistingLocalRecording =
    input.session.recordingStatus === 'completed' &&
    Boolean(input.session.recordingUrl || input.session.recordingAudioUrl);

  if (input.canPersistToFirestore) {
    if (nextStatus === 'completed' || nextUrl || nextAudioUrl) {
      await updateDoc(doc(db, 'live_sessions', input.session.id), {
        recordingStatus: 'completed',
        ...(nextUrl ? { recordingUrl: nextUrl } : {}),
        ...(nextAudioUrl ? { recordingAudioUrl: nextAudioUrl } : {}),
        ...(nextFiles.length ? { recordingFiles: nextFiles } : {}),
        recordingSource: 'zoom_cloud',
        recordingPublished: input.session.recordingPublished ?? true,
        recordingStatusNote: clampStr(nextNote || 'Synced from Zoom Cloud Recording.', 300),
        updatedAt: serverTimestamp(),
      });
    } else if (!hasExistingLocalRecording) {
      await updateDoc(doc(db, 'live_sessions', input.session.id), {
        recordingStatus: nextStatus,
        ...(nextNote ? { recordingStatusNote: clampStr(nextNote, 300) } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  }

  return {
    recordingStatus: nextStatus,
    recordingUrl: nextUrl,
    recordingAudioUrl: nextAudioUrl,
    recordingFiles: nextFiles,
    statusNote: nextNote,
  };
}

export async function recordStudentSessionJoin(input: {
  session: MadrasaLiveSession;
  studentUid: string;
}): Promise<void> {
  if (!input.studentUid || input.session.attendeeUids?.includes(input.studentUid)) return;
  await updateDoc(doc(db, 'live_sessions', input.session.id), {
    attendeeUids: arrayUnion(input.studentUid),
    updatedAt: serverTimestamp(),
  }).catch(() => {});
}

// ---------------- CUSTOM FEES, REMINDERS & PARENT-TEACHER MESSAGING ----------------

export async function createCustomFeeInvoice(input: {
  admin: MadrasaUser;
  student: MadrasaUser;
  course: MadrasaCourse;
  feeType: FeeRecord['feeType'];
  billingMonth: string;
  amountInr: number;
  discountInr?: number;
  dueDate: string;
  notes?: string;
}): Promise<string> {
  const feeId = sanitizeId(`fee-custom-${input.student.uid.slice(0, 12)}-${Date.now()}`);
  const base = Math.max(0, Math.round(input.amountInr));
  const discount = Math.min(base, Math.max(0, Math.round(input.discountInr || 0)));
  const total = Math.max(0, base - discount);
  const parentUid = input.student.linkedParentUids?.[0] || '';
  const linkedParents = Array.isArray(input.student.linkedParentUids)
    ? input.student.linkedParentUids.filter(Boolean)
    : [];

  const rec: FeeRecord = {
    id: feeId,
    studentUid: input.student.uid,
    studentName: input.student.displayName,
    ...(parentUid ? { parentUid } : {}),
    ...(linkedParents.length > 0 ? { linkedParentUids: linkedParents } : {}),
    ...(input.student.assignedTeacherUid ? { teacherUid: input.student.assignedTeacherUid } : {}),
    courseId: input.course.id,
    courseTitle: input.course.title,
    feeType: input.feeType,
    billingMonth: clampStr(input.billingMonth, 30),
    baseAmountInr: base,
    discountInr: discount,
    lateFeeInr: 0,
    totalAmountInr: total,
    paidAmountInr: 0,
    dueDate: input.dueDate,
    status: total === 0 ? 'paid' : 'pending',
    ...(input.notes ? { notes: clampStr(input.notes, 300) } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'fee_records', feeId), rec);

  await Promise.all([
    sendInAppNotification({
      targetUid: input.student.uid,
      title: `New Fee Invoice: ${input.billingMonth}`,
      message: `INR ${total} (${input.course.title}) due by ${input.dueDate}.`,
      category: 'fee',
      linkTab: 'fees',
    }),
    ...linkedParents.map((pUid) =>
      sendInAppNotification({
        targetUid: pUid,
        title: `New Fee Invoice for ${input.student.displayName}`,
        message: `${input.billingMonth} (${input.course.title}): INR ${total} due by ${input.dueDate}.`,
        category: 'fee',
        linkTab: 'fees',
      })
    ),
  ]);

  await logAuditEvent({
    actorUid: input.admin.uid,
    actorEmail: input.admin.email,
    actorRole: input.admin.role,
    action: 'CUSTOM_FEE_CREATED',
    targetType: 'fee_records',
    targetId: feeId,
    summary: `Created ${input.feeType} fee invoice (INR ${total}) for ${input.student.displayName}`,
  });

  return feeId;
}

export async function sendPendingFeeReminders(feeRecords: FeeRecord[]): Promise<number> {
  const unpaid = feeRecords.filter(
    (f) => !isFeeSettledStatus(f.status) && f.status !== 'refunded' && f.totalAmountInr > (f.paidAmountInr || 0)
  );
  let sent = 0;
  for (const fee of unpaid) {
    const due = Math.max(0, fee.totalAmountInr - (fee.paidAmountInr || 0));
    const targets = Array.from(
      new Set([fee.studentUid, fee.parentUid, ...(fee.linkedParentUids || [])].filter((v): v is string => Boolean(v)))
    );
    await Promise.all(
      targets.map((targetUid) =>
        sendInAppNotification({
          targetUid,
          title: `Fee Payment Reminder (${fee.billingMonth})`,
          message: `Balance of INR ${due.toLocaleString('en-IN')} is due for ${fee.studentName} (${fee.courseTitle}) by ${fee.dueDate}. Pay online via Razorpay in your Fees tab.`,
          category: 'fee',
          linkTab: 'fees',
        })
      )
    );
    sent += 1;
  }
  return sent;
}

export async function sendTeacherParentMessage(input: {
  sender: MadrasaUser;
  recipientUid: string;
  recipientName: string;
  studentUid?: string;
  studentName?: string;
  batchId?: string;
  subject: string;
  messageType: NonNullable<SupportMessage['messageType']>;
  message: string;
}): Promise<string> {
  if (
    input.studentUid &&
    input.sender.role !== 'admin' &&
    input.sender.role !== 'super_admin'
  ) {
    const stuSnap = await getDoc(doc(db, 'users', input.studentUid)).catch(() => null);
    if (stuSnap?.exists() && isStudentAccountDeactivated(stuSnap.data() as MadrasaUser)) {
      throw new Error(
        "Messaging Teacher is disabled because this child's account has been deactivated by the Admin. It will unlock automatically once Admin activates the account."
      );
    }
  }

  const id = sanitizeId(`msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const docData: SupportMessage = {
    id,
    senderUid: input.sender.uid,
    senderName: clampStr(input.sender.displayName, 120),
    senderRole: input.sender.role,
    recipientUid: input.recipientUid,
    recipientName: clampStr(input.recipientName, 120),
    ...(input.studentUid ? { studentUid: input.studentUid } : {}),
    ...(input.studentName ? { studentName: clampStr(input.studentName, 120) } : {}),
    ...(input.batchId ? { batchId: input.batchId } : {}),
    subject: clampStr(input.subject, 160),
    category: 'parent_teacher_message',
    messageType: input.messageType,
    message: clampStr(input.message, 1200),
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'support_tickets', id), docData);
  await sendInAppNotification({
    targetUid: input.recipientUid,
    title: `Message from ${input.sender.displayName}`,
    message: `${docData.subject}: ${clampStr(input.message, 140)}`,
    category: 'remark',
    linkTab:
      input.sender.role === 'parent' ? 'parent-messages' : 'messages',
  });
  return id;
}

export async function replySupportThread(input: {
  ticket: SupportMessage;
  replier: MadrasaUser;
  replyText: string;
}): Promise<void> {
  if (
    input.ticket.category === 'parent_teacher_message' &&
    input.ticket.studentUid &&
    input.replier.role !== 'admin' &&
    input.replier.role !== 'super_admin'
  ) {
    const stuSnap = await getDoc(doc(db, 'users', input.ticket.studentUid)).catch(() => null);
    if (stuSnap?.exists() && isStudentAccountDeactivated(stuSnap.data() as MadrasaUser)) {
      throw new Error(
        "Messaging is disabled because this child's account has been deactivated by the Admin."
      );
    }
  }

  const cleanReply = clampStr(input.replyText, 1200);
  if (!cleanReply) return;
  await updateDoc(doc(db, 'support_tickets', input.ticket.id), {
    replyText: cleanReply,
    status: 'replied',
    updatedAt: serverTimestamp(),
  });

  const notifyUid =
    input.replier.uid === input.ticket.senderUid
      ? input.ticket.recipientUid || ''
      : input.ticket.senderUid;
  if (notifyUid) {
    await sendInAppNotification({
      targetUid: notifyUid,
      title: `Reply from ${input.replier.displayName}`,
      message: `${input.ticket.subject}: ${clampStr(cleanReply, 140)}`,
      category: 'remark',
      linkTab:
        input.replier.role === 'parent' ? 'parent-messages' : 'messages',
    });
  }
}

// ---------------- EXPORT UTILITIES ----------------

export function downloadCsvReport(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const escapeCell = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportFullBackupJson(): Promise<void> {
  const collections = [
    'users',
    'admissions',
    'courses',
    'batches',
    'attendance',
    'fee_records',
    'expenses',
    'certificates',
    'announcements',
  ];
  const dump: Record<string, unknown[]> = {};
  for (const colName of collections) {
    try {
      const snap = await getDocs(collection(db, colName));
      dump[colName] = snap.docs.map((d) => d.data());
    } catch {
      dump[colName] = [];
    }
  }
  const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `darul-quran-academy-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

// ---------------- PASSWORD RESET, EXTENDED FEE WORKFLOW & DEMO ENVIRONMENT ----------------

export async function adminSendUserPasswordReset(input: {
  admin: MadrasaUser;
  targetEmail: string;
}): Promise<void> {
  const cleanEmail = input.targetEmail.trim().toLowerCase();
  if (!cleanEmail) throw new Error('Valid email address is required.');
  await sendPasswordResetEmail(auth, cleanEmail);
  await logAuditEvent({
    actorUid: input.admin.uid,
    actorEmail: input.admin.email,
    actorRole: input.admin.role,
    action: 'PASSWORD_RESET_SENT',
    targetType: 'users',
    targetId: cleanEmail,
    summary: `Sent Firebase password reset email to ${cleanEmail}`,
  });
}

export function buildDynamicUpiUri(input: {
  upiId: string;
  payeeName: string;
  amountInr: number;
  feeId: string;
  note?: string;
}): string {
  const cleanAmount = Math.max(0, Number(input.amountInr || 0)).toFixed(2);
  const params = new URLSearchParams({
    pa: (input.upiId || 'darulquranacademy@okaxis').trim(),
    pn: (input.payeeName || 'Darul Quran Academy').trim(),
    am: cleanAmount,
    cu: 'INR',
    tr: `DQA_${sanitizeId(input.feeId, 24)}`,
    tn: (input.note || `DQA Fee ${input.feeId}`).slice(0, 60),
  });
  return `upi://pay?${params.toString()}`;
}

export async function requestServerDynamicUpiQr(feeId: string): Promise<{
  feeId: string;
  amountInr: number;
  upiId: string;
  payeeName: string;
  upiUri: string;
  qrDataUrl: string;
  razorpayQrId?: string;
  razorpayQrImageUrl?: string;
}> {
  if (!auth.currentUser) {
    throw new Error('Please sign in first to generate a payment QR code.');
  }
  const idToken = await auth.currentUser.getIdToken();
  const res = await fetch('/api/payments/upi-qr', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ feeId }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    feeId?: string;
    amountInr?: number;
    upiId?: string;
    payeeName?: string;
    upiUri?: string;
    qrDataUrl?: string;
    razorpayQrId?: string;
    razorpayQrImageUrl?: string;
    error?: string;
  };
  if (!res.ok || !json.qrDataUrl || !json.upiUri) {
    throw new Error(json.error || 'Unable to generate payment QR code.');
  }
  return {
    feeId: json.feeId || feeId,
    amountInr: Number(json.amountInr || 0),
    upiId: json.upiId || '',
    payeeName: json.payeeName || 'Darul Quran Academy',
    upiUri: json.upiUri,
    qrDataUrl: json.qrDataUrl,
    razorpayQrId: json.razorpayQrId,
    razorpayQrImageUrl: json.razorpayQrImageUrl,
  };
}

export async function submitUpiTransactionReference(input: {
  fee: FeeRecord;
  upiTransactionRef: string;
  payer: MadrasaUser;
}): Promise<void> {
  const cleanRef = clampStr(input.upiTransactionRef.replace(/\s+/g, ''), 160);
  if (cleanRef.length < 6) {
    throw new Error('Please enter a valid UPI Transaction ID / UTR reference (at least 6 characters).');
  }
  await updateDoc(doc(db, 'fee_records', input.fee.id), {
    status: 'payment_initiated',
    paymentMethod: input.fee.razorpayQrId ? 'razorpay_qr' : 'upi_qr',
    upiTransactionRef: cleanRef,
    notes: clampStr(`UPI UTR submitted by ${input.payer.displayName}: ${cleanRef} (Pending Verification)`, 300),
    updatedAt: serverTimestamp(),
  });
  await sendInAppNotification({
    targetUid: 'admin-fees',
    title: `UPI Payment Reference Submitted: ${input.fee.studentName}`,
    message: `INR ${Math.max(0, input.fee.totalAmountInr - (input.fee.paidAmountInr || 0)).toLocaleString('en-IN')} (${input.fee.billingMonth}) · UTR: ${cleanRef}. Please verify in Fee Management.`,
    category: 'fee',
    linkTab: 'fee-management',
  });
}

export async function checkServerFeePaymentStatus(feeId: string): Promise<{
  feeId: string;
  paid: boolean;
  status: string;
  receiptNumber?: string;
  transactionId?: string;
  paymentId?: string;
  verifiedViaRazorpay?: boolean;
}> {
  if (!auth.currentUser) {
    throw new Error('Authentication required.');
  }
  const idToken = await auth.currentUser.getIdToken();
  const res = await fetch(`/api/payments/status/${encodeURIComponent(feeId)}`, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  const json = (await res.json().catch(() => ({}))) as {
    feeId?: string;
    paid?: boolean;
    status?: string;
    receiptNumber?: string;
    transactionId?: string;
    paymentId?: string;
    verifiedViaRazorpay?: boolean;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(json.error || 'Unable to verify payment status.');
  }
  return {
    feeId: json.feeId || feeId,
    paid: Boolean(json.paid),
    status: json.status || 'pending',
    receiptNumber: json.receiptNumber,
    transactionId: json.transactionId,
    paymentId: json.paymentId,
    verifiedViaRazorpay: json.verifiedViaRazorpay,
  };
}

export async function activateChildStudentAccount(input: {
  admission: AdmissionApplication;
  linkedStudent?: MadrasaUser | null;
}): Promise<{ activated: boolean }> {
  if (!auth.currentUser) {
    throw new Error('Please sign in first to activate your child account.');
  }
  const idToken = await auth.currentUser.getIdToken();
  const res = await fetch('/api/admissions/activate', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      admissionId: input.admission.id,
      ...(input.linkedStudent?.uid ? { studentUid: input.linkedStudent.uid } : {}),
    }),
  });
  const json = (await res.json().catch(() => ({}))) as { activated?: boolean; error?: string };
  if (!res.ok) {
    throw new Error(json.error || 'Unable to activate Student Portal account yet.');
  }

  // Also ensure any already-signed-in linked student user doc gets studentActivated: true if needed
  if (input.linkedStudent?.uid && input.linkedStudent.studentActivated !== true) {
    await updateDoc(doc(db, 'users', input.linkedStudent.uid), {
      studentActivated: true,
      activatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }

  await sendInAppNotification({
    targetUid: input.admission.submittedByUid || auth.currentUser.uid,
    title: `Student Portal Activated: ${input.admission.studentName}`,
    message: `${input.admission.assignedStudentCode || input.admission.applicationNumber} is now active! Your child can sign in at /student with ${input.admission.email}.`,
    category: 'admission',
    linkTab: 'admissions',
  }).catch(() => {});

  return { activated: true };
}

export async function markFeePaymentInitiated(feeId: string): Promise<void> {
  await updateDoc(doc(db, 'fee_records', feeId), {
    status: 'payment_initiated',
    updatedAt: serverTimestamp(),
  });
}

export async function adminReviewFeePayment(input: {
  admin: MadrasaUser;
  fee: FeeRecord;
  decision: 'verified' | 'rejected' | 'refunded';
  note?: string;
}): Promise<void> {
  const { admin, fee, decision, note } = input;
  const cleanNote = clampStr(note || '', 300);
  const receiptNumber =
    fee.receiptNumber || `DQA-RCPT-${Date.now().toString().slice(-6)}`;

  const payload: Record<string, unknown> = {
    status: decision,
    verifiedByUid: admin.uid,
    verifiedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (decision === 'verified') {
    payload.paidAmountInr = fee.totalAmountInr;
    payload.receiptNumber = receiptNumber;
    payload.transactionId = fee.transactionId || fee.upiTransactionRef || fee.razorpayPaymentId || receiptNumber;
    payload.paidAt = fee.paidAt || serverTimestamp();
    payload.notes = cleanNote || fee.notes || 'Payment verified by Academy Office.';
  } else if (decision === 'rejected') {
    payload.paidAmountInr = 0;
    payload.rejectionReason = cleanNote || 'Payment verification failed or rejected by Academy Office.';
    payload.notes = cleanNote || 'Rejected by Academy Office. Please retry payment.';
  } else if (decision === 'refunded') {
    payload.refundReason = cleanNote || 'Refund processed by Academy Office.';
    payload.notes = cleanNote || 'Fee refunded by Academy Office.';
  }

  await updateDoc(doc(db, 'fee_records', fee.id), payload);

  if (fee.feeType === 'admission' && fee.admissionId) {
    await updateDoc(doc(db, 'admissions', fee.admissionId), {
      admissionFeeStatus: decision === 'verified' ? 'verified' : 'pending',
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  } else if (fee.feeType === 'admission' && !fee.admissionId && decision === 'verified' && fee.studentUid) {
    await updateDoc(doc(db, 'users', fee.studentUid), {
      studentActivated: true,
      activatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }

  const recipients = Array.from(
    new Set([fee.studentUid, fee.parentUid, ...(fee.linkedParentUids || [])].filter((v): v is string => Boolean(v)))
  );
  await Promise.all(
    recipients.map((uid) =>
      sendInAppNotification({
        targetUid: uid,
        title: `Fee ${decision === 'verified' ? 'Verified' : decision === 'rejected' ? 'Rejected' : 'Refunded'}: ${fee.billingMonth}`,
        message: `${fee.studentName} (INR ${fee.totalAmountInr.toLocaleString('en-IN')}) marked ${decision}. ${cleanNote}`,
        category: 'fee',
        linkTab: 'fees',
      })
    )
  );

  await logAuditEvent({
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorRole: admin.role,
    action: `FEE_${decision.toUpperCase()}`,
    targetType: 'fee_records',
    targetId: fee.id,
    summary: `Marked ${fee.studentName} fee (${fee.billingMonth}) as ${decision}`,
  });
}

export async function adminSimulateDemoFeePayment(input: {
  admin: MadrasaUser;
  fee: FeeRecord;
  markVerified?: boolean;
}): Promise<string> {
  const { admin, fee, markVerified = false } = input;
  const receiptNumber = `DQA-DEMO-RCPT-${Date.now().toString().slice(-6)}`;
  const nextStatus = markVerified ? 'verified' : 'paid';

  await updateDoc(doc(db, 'fee_records', fee.id), {
    paidAmountInr: fee.totalAmountInr,
    status: nextStatus,
    paymentMethod: 'demo_simulated',
    transactionId: receiptNumber,
    receiptNumber,
    verifiedByUid: admin.uid,
    ...(markVerified ? { verifiedAt: serverTimestamp() } : {}),
    paidAt: serverTimestamp(),
    notes: `Admin Demo Simulated Payment (${receiptNumber}) — Not a real Razorpay transaction.`,
    updatedAt: serverTimestamp(),
  });

  if (fee.feeType === 'admission' && fee.admissionId) {
    await updateDoc(doc(db, 'admissions', fee.admissionId), {
      admissionFeeStatus: markVerified ? 'verified' : 'paid',
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }

  const recipients = Array.from(
    new Set([fee.studentUid, fee.parentUid, ...(fee.linkedParentUids || [])].filter((v): v is string => Boolean(v)))
  );
  await Promise.all(
    recipients.map((uid) =>
      sendInAppNotification({
        targetUid: uid,
        title: `Demo Simulated Payment (${nextStatus.toUpperCase()})`,
        message: `Demo receipt #${receiptNumber} recorded by Admin for ${fee.studentName} — INR ${fee.totalAmountInr.toLocaleString('en-IN')}.`,
        category: 'fee',
        linkTab: 'fees',
      })
    )
  );

  await logAuditEvent({
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorRole: admin.role,
    action: 'ADMIN_DEMO_FEE_SIMULATED',
    targetType: 'fee_records',
    targetId: fee.id,
    summary: `Simulated demo payment (${receiptNumber}) -> ${nextStatus} for ${fee.studentName}`,
  });

  return receiptNumber;
}

export async function adminProvisionDemoEnvironment(input: {
  admin: MadrasaUser;
  existingUsers: MadrasaUser[];
  courses: MadrasaCourse[];
  autoApproveAdmissions: boolean;
}): Promise<{
  environment: DemoEnvironmentRecord;
  summaryMessage: string;
}> {
  const { admin, existingUsers, courses, autoApproveAdmissions } = input;
  const targetCourse =
    courses.find((c) => c.status === 'active') ||
    ({
      id: INITIAL_MADRASA_COURSES[0].id,
      title: INITIAL_MADRASA_COURSES[0].title,
      totalLessons: INITIAL_MADRASA_COURSES[0].totalLessons,
    } as Pick<MadrasaCourse, 'id' | 'title' | 'totalLessons'>);

  const demoRunSuffix = '2026';
  const teacherEmail = 'demo.ustadh@darulquran.test';
  const teacherPassword = `DqaTeach#${demoRunSuffix}!`;
  const teacherName = 'Ustadh Ahmad Demo (DEMO)';
  const batchId = 'batch-demo-quran-group-a';
  const batchName = 'Demo Quran Group A';

  const ensureAuthAccount = async (params: {
    email: string;
    password: string;
    displayName: string;
    role: UserRole;
    gender: GenderType;
    phone: string;
    studentCode?: string;
    currentCourseId?: string;
    assignedBatchIds?: string[];
    assignedTeacherUid?: string;
    assignedTeacherName?: string;
    linkedParentUids?: string[];
    linkedParentNames?: string[];
    linkedStudentIds?: string[];
  }): Promise<{ uid: string; email: string; alreadyExisted: boolean }> => {
    const emailLower = params.email.trim().toLowerCase();
    const existing = existingUsers.find((u) => u.email.trim().toLowerCase() === emailLower);
    let uid = existing?.uid || '';
    let alreadyExisted = Boolean(existing);

    if (!uid) {
      try {
        const created = await createProvisionedAuthUser(
          emailLower,
          params.password,
          params.displayName
        );
        uid = created.uid;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('email-already-in-use')) {
          alreadyExisted = true;
          uid = sanitizeId(`demo-${emailLower.split('@')[0]}`);
        } else {
          throw err;
        }
      }
    }

    const userPayload: MadrasaUser = {
      uid,
      ...(params.studentCode ? { studentCode: params.studentCode } : {}),
      displayName: params.displayName,
      arabicName: '',
      email: emailLower,
      phone: params.phone,
      whatsapp: params.phone,
      address: 'Darul Quran Demo Campus',
      dateOfBirth: params.studentCode ? '2015-05-12' : '',
      gender: params.gender,
      role: params.role,
      approvalStatus: 'approved',
      isActive: true,
      isDemo: true,
      ...(params.currentCourseId ? { currentCourseId: params.currentCourseId } : {}),
      ...(params.assignedBatchIds ? { assignedBatchIds: params.assignedBatchIds } : {}),
      ...(params.assignedTeacherUid ? { assignedTeacherUid: params.assignedTeacherUid } : {}),
      ...(params.assignedTeacherName ? { assignedTeacherName: params.assignedTeacherName } : {}),
      ...(params.linkedParentUids ? { linkedParentUids: params.linkedParentUids } : {}),
      ...(params.linkedParentNames ? { linkedParentNames: params.linkedParentNames } : {}),
      ...(params.linkedStudentIds ? { linkedStudentIds: params.linkedStudentIds } : {}),
      createdAt: existing?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (!uid.startsWith('demo-')) {
      await setDoc(doc(db, 'users', uid), userPayload, { merge: true });
      await deleteDoc(doc(db, 'provisioned_accounts', emailLower)).catch(() => {});
    } else {
      await setDoc(doc(db, 'provisioned_accounts', emailLower), {
        email: emailLower,
        displayName: params.displayName,
        gender: params.gender,
        role: params.role,
        phone: params.phone,
        ...(params.studentCode ? { studentCode: params.studentCode } : {}),
        ...(params.currentCourseId ? { currentCourseId: params.currentCourseId } : {}),
        ...(params.assignedBatchIds ? { assignedBatchIds: params.assignedBatchIds } : {}),
        ...(params.assignedTeacherUid ? { assignedTeacherUid: params.assignedTeacherUid } : {}),
        ...(params.assignedTeacherName ? { assignedTeacherName: params.assignedTeacherName } : {}),
        ...(params.linkedParentUids ? { linkedParentUids: params.linkedParentUids } : {}),
        ...(params.linkedParentNames ? { linkedParentNames: params.linkedParentNames } : {}),
        ...(params.linkedStudentIds ? { linkedStudentIds: params.linkedStudentIds } : {}),
        updatedAt: serverTimestamp(),
      });
    }

    return { uid, email: emailLower, alreadyExisted };
  };

  // 1. Provision Demo Teacher
  const demoTeacher = await ensureAuthAccount({
    email: teacherEmail,
    password: teacherPassword,
    displayName: teacherName,
    role: 'male_teacher',
    gender: 'male',
    phone: '+91 98000 00100',
    assignedBatchIds: [batchId],
  });

  const credentialList: DemoCredentialAccount[] = [
    {
      uid: demoTeacher.uid,
      role: 'male_teacher',
      portal: 'teacher',
      displayName: teacherName,
      email: teacherEmail,
      password: teacherPassword,
      batchName,
    },
  ];

  // 2. Provision 5 Demo Parents + 5 Demo Students
  const studentUids: string[] = [];
  const parentUids: string[] = [];
  const billingMonth = new Date().toISOString().slice(0, 7);
  const dueDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

  for (let i = 1; i <= 5; i++) {
    const num = String(i).padStart(2, '0');
    const parentEmail = `demo.parent${num}@darulquran.test`;
    const parentPassword = `DqaParent${num}#${demoRunSuffix}`;
    const parentName = `Guardian Demo ${num} (DEMO)`;

    const studentEmail = `demo.student${num}@darulquran.test`;
    const studentPassword = `DqaStu${num}#${demoRunSuffix}`;
    const studentName = `Demo Student ${num}`;
    const studentCode = `DQA-DEMO-${num}`;
    const gender: GenderType = i % 2 === 0 ? 'female' : 'male';
    const studentRole: UserRole = gender === 'female' ? 'female_student' : 'male_student';

    const parentAcc = await ensureAuthAccount({
      email: parentEmail,
      password: parentPassword,
      displayName: parentName,
      role: 'parent',
      gender: 'male',
      phone: `+91 98000 100${num}`,
    });

    const studentAcc = await ensureAuthAccount({
      email: studentEmail,
      password: studentPassword,
      displayName: studentName,
      role: studentRole,
      gender,
      phone: `+91 98000 200${num}`,
      studentCode,
      currentCourseId: targetCourse.id,
      assignedBatchIds: autoApproveAdmissions ? [batchId] : [],
      assignedTeacherUid: autoApproveAdmissions ? demoTeacher.uid : '',
      assignedTeacherName: autoApproveAdmissions ? teacherName : '',
      linkedParentUids: [parentAcc.uid],
      linkedParentNames: [parentName],
    });

    if (!parentAcc.uid.startsWith('demo-')) {
      await updateDoc(doc(db, 'users', parentAcc.uid), {
        linkedStudentIds: arrayUnion(studentAcc.uid),
        updatedAt: serverTimestamp(),
      });
    }

    studentUids.push(studentAcc.uid);
    parentUids.push(parentAcc.uid);

    credentialList.push(
      {
        uid: parentAcc.uid,
        role: 'parent',
        portal: 'parent',
        displayName: parentName,
        email: parentEmail,
        password: parentPassword,
        batchName,
      },
      {
        uid: studentAcc.uid,
        role: studentRole,
        portal: 'student',
        displayName: studentName,
        email: studentEmail,
        password: studentPassword,
        studentCode,
        linkedParentEmail: parentEmail,
        batchName,
      }
    );

    const admissionId = `adm-demo-${num}`;
    const applicationNumber = `DQA-DEMO-2026-${num}`;
    const admPayload: AdmissionApplication = {
      id: admissionId,
      applicationNumber,
      studentName,
      arabicName: '',
      dateOfBirth: '2015-05-12',
      gender,
      parentName,
      mobile: `+91 98000 100${num}`,
      whatsapp: `+91 98000 100${num}`,
      email: studentEmail,
      address: `Demo Residence ${num}, Darul Quran Test Block`,
      previousEducation: 'Grade 4',
      quranExperience: 'Beginner',
      courseId: targetCourse.id,
      courseTitle: targetCourse.title,
      preferredLanguage: 'English',
      preferredTiming: 'Evening (5:00 PM – 6:30 PM)',
      teacherGenderPref: 'male',
      parentConsent: true,
      status: autoApproveAdmissions ? 'approved' : 'pending',
      adminNotes: autoApproveAdmissions
        ? `DEMO: Auto-approved and assigned to ${batchName} under ${teacherName}.`
        : 'DEMO: Pending Admin confirmation.',
      ...(autoApproveAdmissions
        ? {
            assignedStudentCode: studentCode,
            assignedBatchId: batchId,
            assignedTeacherUid: demoTeacher.uid,
          }
        : {}),
      admissionFeeInr: DEMO_FEE_SCHEDULE.admissionFeeInr,
      submittedByUid: parentAcc.uid,
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const wb = writeBatch(db);
    wb.set(doc(db, 'admissions', admissionId), admPayload);
    wb.set(doc(db, 'admission_tracking', applicationNumber), {
      applicationNumber,
      studentName,
      courseTitle: targetCourse.title,
      status: autoApproveAdmissions ? 'approved' : 'pending',
      ...(autoApproveAdmissions ? { assignedStudentCode: studentCode } : {}),
      remarks: admPayload.adminNotes,
      updatedAt: serverTimestamp(),
    });

    if (autoApproveAdmissions) {
      const admFeeId = sanitizeId(`fee-demo-adm-${num}`);
      const monthlyFeeId = sanitizeId(`fee-demo-mon-${num}-${billingMonth}`);
      wb.set(doc(db, 'fee_records', admFeeId), {
        id: admFeeId,
        studentUid: studentAcc.uid,
        studentName,
        parentUid: parentAcc.uid,
        linkedParentUids: [parentAcc.uid],
        teacherUid: demoTeacher.uid,
        courseId: targetCourse.id,
        courseTitle: targetCourse.title,
        feeType: 'admission',
        billingMonth: 'Admission 2026',
        baseAmountInr: DEMO_FEE_SCHEDULE.admissionFeeInr,
        discountInr: 0,
        lateFeeInr: 0,
        totalAmountInr: DEMO_FEE_SCHEDULE.admissionFeeInr,
        paidAmountInr: 0,
        dueDate,
        status: 'pending',
        isDemo: true,
        notes: `DEMO Admission Fee (${studentCode})`,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      } satisfies FeeRecord);

      wb.set(doc(db, 'fee_records', monthlyFeeId), {
        id: monthlyFeeId,
        studentUid: studentAcc.uid,
        studentName,
        parentUid: parentAcc.uid,
        linkedParentUids: [parentAcc.uid],
        teacherUid: demoTeacher.uid,
        courseId: targetCourse.id,
        courseTitle: targetCourse.title,
        feeType: 'monthly',
        billingMonth,
        baseAmountInr: DEMO_FEE_SCHEDULE.monthlyFeeInr,
        discountInr: 0,
        lateFeeInr: 0,
        totalAmountInr: DEMO_FEE_SCHEDULE.monthlyFeeInr,
        paidAmountInr: 0,
        dueDate,
        status: 'pending',
        isDemo: true,
        notes: `DEMO Monthly Tuition Fee (${studentCode})`,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      } satisfies FeeRecord);

      const progId = sanitizeId(`prog-${studentAcc.uid.slice(0, 20)}-${targetCourse.id.slice(0, 20)}`);
      wb.set(doc(db, 'student_progress', progId), {
        id: progId,
        studentUid: studentAcc.uid,
        studentName,
        linkedParentUids: [parentAcc.uid],
        courseId: targetCourse.id,
        courseTitle: targetCourse.title,
        teacherUid: demoTeacher.uid,
        currentLesson: 'Lesson 01 · Noorani Qaida Assessment (DEMO)',
        completedLessonsCount: 0,
        totalLessonsCount: targetCourse.totalLessons || 28,
        memorizationSurah: 'Al-Fatihah',
        memorizationPages: 0,
        readingAccuracyPct: 0,
        tajweedScorePct: 0,
        revisionNotes: 'DEMO student ready for live class and recitation.',
        overallPct: 0,
        updatedAt: serverTimestamp(),
      });
    }

    await wb.commit();
  }

  // 3. Create / update Demo Group Batch
  const demoBatch: MadrasaBatch = {
    id: batchId,
    name: batchName,
    courseId: targetCourse.id,
    courseTitle: targetCourse.title,
    teacherUid: demoTeacher.uid,
    teacherName,
    teacherGender: 'male',
    studentGenderGroup: 'mixed',
    timingLabel: 'Daily 5:00 PM – 6:30 PM IST (DEMO)',
    language: 'English',
    zoomMeetingNumber: '98765432109',
    studentUids: autoApproveAdmissions ? studentUids : [],
    linkedParentUids: autoApproveAdmissions ? parentUids : [],
    status: 'active',
    isDemo: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'batches', batchId), demoBatch);

  const envRecord: DemoEnvironmentRecord = {
    id: 'default_demo',
    batchId,
    batchName,
    courseId: targetCourse.id,
    teacherEmail,
    accounts: credentialList,
    admissionCount: 5,
    admissionFeeTotalInr: DEMO_FEE_SCHEDULE.admissionFeeInr * 5,
    monthlyFeeTotalInr: DEMO_FEE_SCHEDULE.monthlyFeeInr * 5,
    updatedAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'demo_test_credentials', 'default_demo'), envRecord);

  await logAuditEvent({
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorRole: admin.role,
    action: 'DEMO_ENVIRONMENT_PROVISIONED',
    targetType: 'demo_test_credentials',
    targetId: 'default_demo',
    summary: `Provisioned 1 Demo Teacher, ${batchName}, 5 Demo Parents, and 5 Demo Students (${autoApproveAdmissions ? 'approved & billed' : 'pending review'})`,
  });

  return {
    environment: envRecord,
    summaryMessage: `Demo Environment ready: 1 Demo Teacher (${teacherEmail}), ${batchName}, 5 Demo Parents, and 5 Demo Students (${autoApproveAdmissions ? 'approved + ₹5,000 admission & ₹2,500 monthly invoices created' : 'awaiting manual Confirm/Reject in Admissions'}).`,
  };
}

// ---------------- STORAGE ASSET DELETION ----------------

function extractStoredUploadFileId(url?: string | null, storagePath?: string | null): string | null {
  const urlMatch = String(url || '').match(/\/api\/uploads\/([a-zA-Z0-9_-]{8,120}\.[a-z0-9]{2,5})/);
  if (urlMatch?.[1]) return urlMatch[1];
  const pathTail = String(storagePath || '').split('/').pop() || '';
  if (/^[a-zA-Z0-9_-]{8,120}\.[a-z0-9]{2,5}$/.test(pathTail) && /^(admissions|academy|submissions|avatars)_/.test(pathTail)) {
    return pathTail;
  }
  return null;
}

export async function deleteStoredMediaAsset(
  url?: string | null,
  storagePath?: string | null
): Promise<void> {
  const fileId = extractStoredUploadFileId(url, storagePath);

  if (fileId) {
    try {
      const token = await auth.currentUser?.getIdToken().catch(() => undefined);
      if (token) {
        await fetch(`/api/uploads/${encodeURIComponent(fileId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }
    } catch {
      // Non-fatal server disk cache cleanup
    }

    try {
      const docId = fileId.replace(/\./g, '_');
      const metaRef = doc(db, 'uploaded_files', docId);
      const metaSnap = await getDoc(metaRef).catch(() => null);
      const chunkCount = metaSnap?.exists() ? Number(metaSnap.data()?.chunkCount || 1) : 1;
      for (let i = 0; i < Math.min(500, Math.max(0, chunkCount)); i += 1) {
        await deleteDoc(doc(db, 'uploaded_files', docId, 'chunks', String(i))).catch(() => {});
      }
      await deleteDoc(metaRef).catch(() => {});
    } catch {
      // Non-fatal Firestore uploaded_files cleanup
    }
  }

  const trimmedPath = String(storagePath || '').trim();
  if (trimmedPath && !trimmedPath.startsWith('http') && !fileId) {
    try {
      await deleteObject(ref(storage, trimmedPath));
    } catch {
      // Ignore not-found or bucket unavailable
    }
  } else if (trimmedPath && trimmedPath.startsWith('academy/')) {
    try {
      await deleteObject(ref(storage, trimmedPath));
    } catch {
      // Ignore if file was in Firestore fallback
    }
  }

  const trimmedUrl = String(url || '').trim();
  if (trimmedUrl.includes('firebasestorage.googleapis.com')) {
    try {
      await deleteObject(ref(storage, trimmedUrl));
    } catch {
      // Ignore not-found or unavailable
    }
  }
}

// ---------------- ACADEMY BRANDING & SIGNATURES ----------------

export function subscribeAcademyBranding(
  onData: (branding: AcademyBrandingSettings) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'system_settings', 'academy_branding'),
    (snap) => {
      if (snap.exists()) {
        onData({
          ...DEFAULT_ACADEMY_BRANDING,
          ...(snap.data() as Partial<AcademyBrandingSettings>),
        });
      } else {
        onData(DEFAULT_ACADEMY_BRANDING);
      }
    },
    () => onData(DEFAULT_ACADEMY_BRANDING)
  );
}

export async function saveAcademyBranding(input: {
  admin: MadrasaUser;
  updates: Partial<AcademyBrandingSettings>;
}): Promise<void> {
  if (input.admin.role !== 'admin' && input.admin.role !== 'super_admin') {
    throw new Error('Only Admin can update Academy branding and Principal signature.');
  }
  const cleanUpdates: Record<string, unknown> = {
    updatedByUid: input.admin.uid,
    updatedAt: serverTimestamp(),
  };
  if (input.updates.principalSignatureUrl !== undefined) {
    cleanUpdates.principalSignatureUrl = input.updates.principalSignatureUrl;
  }
  if (input.updates.principalSignatureStoragePath !== undefined) {
    cleanUpdates.principalSignatureStoragePath = input.updates.principalSignatureStoragePath;
  }
  if (input.updates.principalNameTitle !== undefined) {
    cleanUpdates.principalNameTitle = clampStr(input.updates.principalNameTitle, 120);
  }
  if (input.updates.academySealUrl !== undefined) {
    cleanUpdates.academySealUrl = input.updates.academySealUrl;
  }
  if (input.updates.academySealStoragePath !== undefined) {
    cleanUpdates.academySealStoragePath = input.updates.academySealStoragePath;
  }
  if (input.updates.androidApkUrl !== undefined) {
    cleanUpdates.androidApkUrl = clampStr(input.updates.androidApkUrl, 1200);
  }
  if (input.updates.androidAabUrl !== undefined) {
    cleanUpdates.androidAabUrl = clampStr(input.updates.androidAabUrl, 1200);
  }
  await setDoc(doc(db, 'system_settings', 'academy_branding'), cleanUpdates, { merge: true });
}

export async function uploadAndroidReleasePackage(input: {
  admin: MadrasaUser;
  kind: 'apk' | 'aab';
  file: File;
}): Promise<{ url: string; storagePath: string }> {
  if (input.admin.role !== 'admin' && input.admin.role !== 'super_admin') {
    throw new Error('Only Admin can upload Android release packages.');
  }
  const expectedExt = input.kind === 'apk' ? '.apk' : '.aab';
  if (!input.file.name.toLowerCase().endsWith(expectedExt)) {
    throw new Error(`Please select a valid ${expectedExt.toUpperCase()} file.`);
  }
  const up = await uploadAcademyFile('academy/app_releases', input.file);
  await saveAcademyBranding({
    admin: input.admin,
    updates:
      input.kind === 'apk'
        ? { androidApkUrl: up.downloadUrl }
        : { androidAabUrl: up.downloadUrl },
  });
  return { url: up.downloadUrl, storagePath: up.storagePath };
}

export async function uploadBrandingAsset(input: {
  admin: MadrasaUser;
  kind: 'principal_signature' | 'academy_seal';
  file: File;
  currentBranding?: AcademyBrandingSettings;
}): Promise<{ url: string; storagePath: string }> {
  if (input.admin.role !== 'admin' && input.admin.role !== 'super_admin') {
    throw new Error('Only Admin can update official Academy branding assets.');
  }
  const up = await uploadAcademyFile('academy/branding', input.file, undefined, {
    preserveTransparency: true,
  });

  if (input.kind === 'principal_signature') {
    if (input.currentBranding?.principalSignatureUrl || input.currentBranding?.principalSignatureStoragePath) {
      await deleteStoredMediaAsset(
        input.currentBranding.principalSignatureUrl,
        input.currentBranding.principalSignatureStoragePath
      );
    }
    await saveAcademyBranding({
      admin: input.admin,
      updates: {
        principalSignatureUrl: up.downloadUrl,
        principalSignatureStoragePath: up.storagePath,
      },
    });
  } else {
    if (input.currentBranding?.academySealUrl || input.currentBranding?.academySealStoragePath) {
      await deleteStoredMediaAsset(
        input.currentBranding.academySealUrl,
        input.currentBranding.academySealStoragePath
      );
    }
    await saveAcademyBranding({
      admin: input.admin,
      updates: {
        academySealUrl: up.downloadUrl,
        academySealStoragePath: up.storagePath,
      },
    });
  }

  await logAuditEvent({
    actorUid: input.admin.uid,
    actorEmail: input.admin.email,
    actorRole: input.admin.role,
    action: input.kind === 'principal_signature' ? 'PRINCIPAL_SIGNATURE_UPDATED' : 'ACADEMY_SEAL_UPDATED',
    targetType: 'system_settings',
    targetId: 'academy_branding',
    summary: `Updated ${input.kind.replace('_', ' ')} PNG asset`,
  });

  return { url: up.downloadUrl, storagePath: up.storagePath };
}

export async function uploadTeacherSignatureAsset(input: {
  actor: MadrasaUser;
  teacher: MadrasaUser;
  file: File;
}): Promise<{ url: string; storagePath: string }> {
  const isAdminActor = input.actor.role === 'admin' || input.actor.role === 'super_admin';
  if (!isAdminActor && input.actor.uid !== input.teacher.uid) {
    throw new Error('Only Admin or the teacher themselves can update this signature.');
  }
  const up = await uploadAcademyFile(
    `academy/signatures/${sanitizeId(input.teacher.uid)}`,
    input.file,
    undefined,
    { preserveTransparency: true }
  );

  if (input.teacher.signatureUrl || input.teacher.signatureStoragePath) {
    await deleteStoredMediaAsset(input.teacher.signatureUrl, input.teacher.signatureStoragePath);
  }

  await updateDoc(doc(db, 'users', input.teacher.uid), {
    signatureUrl: up.downloadUrl,
    signatureStoragePath: up.storagePath,
    updatedAt: serverTimestamp(),
  });

  await logAuditEvent({
    actorUid: input.actor.uid,
    actorEmail: input.actor.email,
    actorRole: input.actor.role,
    action: 'TEACHER_SIGNATURE_UPDATED',
    targetType: 'users',
    targetId: input.teacher.uid,
    summary: `Uploaded authorized transparent PNG signature for ${input.teacher.displayName}`,
  });

  return { url: up.downloadUrl, storagePath: up.storagePath };
}

export async function removeTeacherSignatureAsset(input: {
  actor: MadrasaUser;
  teacher: MadrasaUser;
}): Promise<void> {
  const isAdminActor = input.actor.role === 'admin' || input.actor.role === 'super_admin';
  if (!isAdminActor && input.actor.uid !== input.teacher.uid) {
    throw new Error('Only Admin or the teacher themselves can remove this signature.');
  }
  if (input.teacher.signatureUrl || input.teacher.signatureStoragePath) {
    await deleteStoredMediaAsset(input.teacher.signatureUrl, input.teacher.signatureStoragePath);
  }
  await updateDoc(doc(db, 'users', input.teacher.uid), {
    signatureUrl: '',
    signatureStoragePath: '',
    updatedAt: serverTimestamp(),
  });
}

// ---------------- SUBJECTS, GRADE CONFIG & OFFICIAL MARKSHEETS ----------------

export function subscribeGradeConfiguration(
  onData: (config: GradeConfiguration) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'system_settings', 'grade_configuration'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as Partial<GradeConfiguration>;
        onData({
          rules: Array.isArray(data.rules) && data.rules.length > 0 ? data.rules : DEFAULT_GRADE_CONFIGURATION.rules,
          overallPassingPercentage:
            typeof data.overallPassingPercentage === 'number'
              ? data.overallPassingPercentage
              : DEFAULT_GRADE_CONFIGURATION.overallPassingPercentage,
          updatedByUid: data.updatedByUid,
          updatedAt: data.updatedAt,
        });
      } else {
        onData(DEFAULT_GRADE_CONFIGURATION);
      }
    },
    () => onData(DEFAULT_GRADE_CONFIGURATION)
  );
}

export async function saveGradeConfiguration(input: {
  admin: MadrasaUser;
  config: GradeConfiguration;
  recalculateDraftMarksheets?: boolean;
}): Promise<number> {
  if (input.admin.role !== 'admin' && input.admin.role !== 'super_admin') {
    throw new Error('Only Admin can configure Academy grading rules.');
  }
  const cleanRules = (input.config.rules || [])
    .filter((r) => r.gradeName.trim().length > 0)
    .map((r) => ({
      id: sanitizeId(r.id || `grade-${r.gradeName}`),
      gradeName: clampStr(r.gradeName, 20),
      minPercentage: Math.max(0, Math.min(100, Number(r.minPercentage) || 0)),
      maxPercentage: Math.max(0, Math.min(100, Number(r.maxPercentage) || 0)),
      description: clampStr(r.description, 120),
      isPassing: Boolean(r.isPassing),
    }));
  if (cleanRules.length === 0) {
    throw new Error('At least one grade rule is required.');
  }
  const cleanConfig: GradeConfiguration = {
    rules: cleanRules,
    overallPassingPercentage: Math.max(0, Math.min(100, Number(input.config.overallPassingPercentage) || 40)),
    updatedByUid: input.admin.uid,
  };

  await setDoc(
    doc(db, 'system_settings', 'grade_configuration'),
    {
      ...cleanConfig,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  let updatedDrafts = 0;
  if (input.recalculateDraftMarksheets) {
    const draftSnap = await getDocs(
      query(collection(db, 'official_marksheets'), where('status', '==', 'draft'))
    );
    for (const d of draftSnap.docs) {
      const ms = d.data() as OfficialMarksheet;
      try {
        const calc = recalculateMarksheetTotals(ms.subjects || [], cleanConfig);
        await updateDoc(doc(db, 'official_marksheets', ms.id), {
          subjects: calc.recalculatedSubjects,
          overallTotalMarks: calc.overallTotalMarks,
          overallObtainedMarks: calc.overallObtainedMarks,
          overallPercentage: calc.overallPercentage,
          overallGrade: calc.overallGrade,
          overallPassed: calc.overallPassed,
          updatedAt: serverTimestamp(),
        });
        updatedDrafts += 1;
      } catch {
        // Skip invalid draft rows
      }
    }
  }

  await logAuditEvent({
    actorUid: input.admin.uid,
    actorEmail: input.admin.email,
    actorRole: input.admin.role,
    action: 'GRADE_RULES_UPDATED',
    targetType: 'system_settings',
    targetId: 'grade_configuration',
    summary: `Updated ${cleanRules.length} grade rules (min pass ${cleanConfig.overallPassingPercentage}%); recalculated ${updatedDrafts} draft marksheet(s)`,
  });

  return updatedDrafts;
}

export async function createOrUpdateAcademySubject(input: {
  admin: MadrasaUser;
  subject: {
    id?: string;
    name: string;
    arabicName?: string;
    bookName?: string;
    courseId?: string;
    defaultTotalMarks?: number;
    defaultPassingMarks?: number;
  };
}): Promise<string> {
  if (input.admin.role !== 'admin' && input.admin.role !== 'super_admin') {
    throw new Error('Only Admin can manage custom subjects and books.');
  }
  const cleanName = clampStr(input.subject.name, 160);
  if (!cleanName) {
    throw new Error('Subject name is required.');
  }
  const totalMarks = Math.max(1, Number(input.subject.defaultTotalMarks) || 100);
  const passingMarks = Math.max(0, Math.min(totalMarks, Number(input.subject.defaultPassingMarks) || 40));
  const id = input.subject.id
    ? sanitizeId(input.subject.id)
    : sanitizeId(`subj-${cleanName.slice(0, 24)}-${Date.now().toString().slice(-5)}`);

  let courseTitle = 'All Courses';
  const courseId = clampStr(input.subject.courseId || '', 128);
  if (courseId) {
    const cSnap = await getDoc(doc(db, 'courses', courseId)).catch(() => null);
    if (cSnap?.exists()) {
      courseTitle = String(cSnap.data()?.title || courseId);
    } else {
      courseTitle = courseId;
    }
  }

  await setDoc(
    doc(db, 'subjects', id),
    {
      id,
      name: cleanName,
      arabicName: clampStr(input.subject.arabicName || '', 160),
      bookName: clampStr(input.subject.bookName || '', 160),
      courseId,
      courseTitle,
      defaultTotalMarks: totalMarks,
      defaultPassingMarks: passingMarks,
      totalLessons: 30,
      description: clampStr(input.subject.bookName ? `Book: ${input.subject.bookName}` : cleanName, 400),
      ...(input.subject.id ? {} : { createdAt: serverTimestamp() }),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return id;
}

export async function deleteAcademySubject(input: {
  admin: MadrasaUser;
  subject: MadrasaSubject;
}): Promise<void> {
  if (input.admin.role !== 'admin' && input.admin.role !== 'super_admin') {
    throw new Error('Only Admin can delete subjects.');
  }
  await deleteDoc(doc(db, 'subjects', input.subject.id));
  await logAuditEvent({
    actorUid: input.admin.uid,
    actorEmail: input.admin.email,
    actorRole: input.admin.role,
    action: 'SUBJECT_DELETED',
    targetType: 'subjects',
    targetId: input.subject.id,
    summary: `Deleted subject ${input.subject.name}`,
  });
}

export function subscribeOfficialMarksheets(
  filter: { isAdmin?: boolean; teacherUid?: string; parentUid?: string; studentUid?: string },
  onData: (list: OfficialMarksheet[]) => void
): Unsubscribe {
  const sortDesc = (items: OfficialMarksheet[]) =>
    [...items].sort((a, b) => getDocTimestampMs(b.updatedAt || b.createdAt, b.id) - getDocTimestampMs(a.updatedAt || a.createdAt, a.id));

  if (filter.isAdmin) {
    return onSnapshot(
      collection(db, 'official_marksheets'),
      (snap) => onData(sortDesc(snap.docs.map((d) => d.data() as OfficialMarksheet))),
      (err) => logFirestoreError(err, OperationType.LIST, 'official_marksheets')
    );
  }

  if (filter.teacherUid) {
    let byTeacher: OfficialMarksheet[] = [];
    let byCreator: OfficialMarksheet[] = [];
    const emit = () => {
      const merged = new Map<string, OfficialMarksheet>();
      for (const m of byTeacher) merged.set(m.id, m);
      for (const m of byCreator) merged.set(m.id, m);
      onData(sortDesc(Array.from(merged.values())));
    };
    const u1 = onSnapshot(
      query(collection(db, 'official_marksheets'), where('teacherUid', '==', filter.teacherUid)),
      (snap) => {
        byTeacher = snap.docs.map((d) => d.data() as OfficialMarksheet);
        emit();
      },
      (err) => logFirestoreError(err, OperationType.LIST, 'official_marksheets')
    );
    const u2 = onSnapshot(
      query(collection(db, 'official_marksheets'), where('createdByUid', '==', filter.teacherUid)),
      (snap) => {
        byCreator = snap.docs.map((d) => d.data() as OfficialMarksheet);
        emit();
      },
      (err) => logFirestoreError(err, OperationType.LIST, 'official_marksheets')
    );
    return () => {
      u1();
      u2();
    };
  }

  if (filter.studentUid) {
    return onSnapshot(
      query(
        collection(db, 'official_marksheets'),
        where('studentUid', '==', filter.studentUid),
        where('status', '==', 'published')
      ),
      (snap) => onData(sortDesc(snap.docs.map((d) => d.data() as OfficialMarksheet))),
      (err) => logFirestoreError(err, OperationType.LIST, 'official_marksheets')
    );
  }

  if (filter.parentUid) {
    let byParent: OfficialMarksheet[] = [];
    let byLinked: OfficialMarksheet[] = [];
    const emit = () => {
      const merged = new Map<string, OfficialMarksheet>();
      for (const m of byParent) merged.set(m.id, m);
      for (const m of byLinked) merged.set(m.id, m);
      onData(sortDesc(Array.from(merged.values())));
    };
    const u1 = onSnapshot(
      query(
        collection(db, 'official_marksheets'),
        where('parentUid', '==', filter.parentUid),
        where('status', '==', 'published')
      ),
      (snap) => {
        byParent = snap.docs.map((d) => d.data() as OfficialMarksheet);
        emit();
      },
      (err) => logFirestoreError(err, OperationType.LIST, 'official_marksheets')
    );
    const u2 = onSnapshot(
      query(
        collection(db, 'official_marksheets'),
        where('linkedParentUids', 'array-contains', filter.parentUid),
        where('status', '==', 'published')
      ),
      (snap) => {
        byLinked = snap.docs.map((d) => d.data() as OfficialMarksheet);
        emit();
      },
      (err) => logFirestoreError(err, OperationType.LIST, 'official_marksheets')
    );
    return () => {
      u1();
      u2();
    };
  }

  onData([]);
  return () => {};
}

export async function saveOfficialMarksheetDraft(input: {
  actor: MadrasaUser;
  marksheet: Omit<OfficialMarksheet, 'id'> & { id?: string };
  gradeConfig: GradeConfiguration;
}): Promise<OfficialMarksheet> {
  const { actor, marksheet, gradeConfig } = input;
  const calc = recalculateMarksheetTotals(marksheet.subjects || [], gradeConfig);
  const existingId =
    marksheet.id && !marksheet.id.startsWith('draft-') ? sanitizeId(marksheet.id) : '';
  const id = existingId || sanitizeId(`ms-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const existingSnap = existingId ? await getDoc(doc(db, 'official_marksheets', id)).catch(() => null) : null;
  const existingData = existingSnap?.exists() ? (existingSnap.data() as OfficialMarksheet) : null;

  const year = new Date().getFullYear();
  const marksheetNumber =
    marksheet.marksheetNumber && !marksheet.marksheetNumber.endsWith('-DRAFT')
      ? clampStr(marksheet.marksheetNumber, 64)
      : existingData?.marksheetNumber || `DQA-MS-${year}-${Date.now().toString().slice(-6)}-DRAFT`;

  const payload: OfficialMarksheet = {
    id,
    marksheetNumber,
    studentUid: marksheet.studentUid,
    studentName: clampStr(marksheet.studentName, 120),
    ...(marksheet.studentCode ? { studentCode: clampStr(marksheet.studentCode, 40) } : {}),
    ...(marksheet.parentUid ? { parentUid: marksheet.parentUid } : {}),
    linkedParentUids: Array.isArray(marksheet.linkedParentUids) ? marksheet.linkedParentUids.filter(Boolean) : [],
    courseId: marksheet.courseId || 'general',
    courseTitle: clampStr(marksheet.courseTitle || 'Islamic Madrasa', 160),
    ...(marksheet.batchId ? { batchId: marksheet.batchId } : {}),
    ...(marksheet.batchName ? { batchName: clampStr(marksheet.batchName, 160) } : {}),
    examinationName: clampStr(marksheet.examinationName || 'Term Examination', 160),
    academicSession: clampStr(marksheet.academicSession || `${year}–${year + 1}`, 60),
    issueDate: clampStr(marksheet.issueDate || new Date().toISOString().slice(0, 10), 20),
    subjects: calc.recalculatedSubjects,
    overallTotalMarks: calc.overallTotalMarks,
    overallObtainedMarks: calc.overallObtainedMarks,
    overallPercentage: calc.overallPercentage,
    overallGrade: calc.overallGrade,
    overallPassed: calc.overallPassed,
    ...(marksheet.teacherUid ? { teacherUid: marksheet.teacherUid } : {}),
    ...(marksheet.teacherName ? { teacherName: clampStr(marksheet.teacherName, 120) } : {}),
    ...(marksheet.teacherSignatureUrl ? { teacherSignatureUrl: marksheet.teacherSignatureUrl } : {}),
    ...(marksheet.principalSignatureUrl ? { principalSignatureUrl: marksheet.principalSignatureUrl } : {}),
    ...(marksheet.academySealUrl ? { academySealUrl: marksheet.academySealUrl } : {}),
    ...(marksheet.overallRemarks ? { overallRemarks: clampStr(marksheet.overallRemarks, 500) } : {}),
    status: 'draft',
    createdByUid: existingData?.createdByUid || actor.uid,
    createdByName: existingData?.createdByName || clampStr(actor.displayName, 120),
    createdAt: existingData?.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'official_marksheets', id), payload);
  return payload;
}

export async function publishOfficialMarksheet(input: {
  admin: MadrasaUser;
  marksheet: OfficialMarksheet;
  gradeConfig: GradeConfiguration;
  branding: AcademyBrandingSettings;
}): Promise<OfficialMarksheet> {
  if (input.admin.role !== 'admin' && input.admin.role !== 'super_admin') {
    throw new Error('Only Admin-authorized users can publish final official marksheets.');
  }
  const { marksheet, gradeConfig, branding } = input;
  if (!marksheet.subjects || marksheet.subjects.length === 0) {
    throw new Error('Add at least one subject and obtained marks before publishing.');
  }
  const calc = recalculateMarksheetTotals(marksheet.subjects, gradeConfig);
  const year = new Date().getFullYear();
  const cleanNumber =
    marksheet.marksheetNumber && !marksheet.marksheetNumber.endsWith('-DRAFT')
      ? marksheet.marksheetNumber
      : `DQA-MS-${year}-${Date.now().toString().slice(-6)}`;

  const published: OfficialMarksheet = {
    ...marksheet,
    marksheetNumber: cleanNumber,
    subjects: calc.recalculatedSubjects,
    overallTotalMarks: calc.overallTotalMarks,
    overallObtainedMarks: calc.overallObtainedMarks,
    overallPercentage: calc.overallPercentage,
    overallGrade: calc.overallGrade,
    overallPassed: calc.overallPassed,
    principalSignatureUrl: marksheet.principalSignatureUrl || branding.principalSignatureUrl || '',
    academySealUrl: marksheet.academySealUrl || branding.academySealUrl || '',
    status: 'published',
    publishedByUid: input.admin.uid,
    publishedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'official_marksheets', published.id), published, { merge: true });

  await sendInAppNotification({
    targetUid: published.studentUid,
    title: 'Official Marksheet Published',
    message: `Your marksheet (${cleanNumber}) for ${published.examinationName} is now available (${calc.overallPercentage}% · Grade ${calc.overallGrade}).`,
    category: 'exam',
    linkTab: 'exams',
  }).catch(() => {});

  for (const pUid of published.linkedParentUids || []) {
    await sendInAppNotification({
      targetUid: pUid,
      title: `Official Marksheet Published: ${published.studentName}`,
      message: `${published.examinationName} marksheet ${cleanNumber} is ready to view & download PDF (${calc.overallPercentage}% · Grade ${calc.overallGrade}).`,
      category: 'exam',
      linkTab: 'academics',
    }).catch(() => {});
  }

  await logAuditEvent({
    actorUid: input.admin.uid,
    actorEmail: input.admin.email,
    actorRole: input.admin.role,
    action: 'MARKSHEET_PUBLISHED',
    targetType: 'official_marksheets',
    targetId: published.id,
    summary: `Published marksheet ${cleanNumber} for ${published.studentName} (${calc.overallPercentage}%, Grade ${calc.overallGrade})`,
  });

  return published;
}

export async function deleteOfficialMarksheet(input: {
  admin: MadrasaUser;
  marksheet: OfficialMarksheet;
}): Promise<void> {
  if (input.admin.role !== 'admin' && input.admin.role !== 'super_admin') {
    throw new Error('Only Admin can delete official marksheets.');
  }
  await deleteDoc(doc(db, 'official_marksheets', input.marksheet.id));
  await logAuditEvent({
    actorUid: input.admin.uid,
    actorEmail: input.admin.email,
    actorRole: input.admin.role,
    action: 'MARKSHEET_DELETED',
    targetType: 'official_marksheets',
    targetId: input.marksheet.id,
    summary: `Deleted marksheet ${input.marksheet.marksheetNumber} for ${input.marksheet.studentName}`,
  });
}

// ---------------- VERIFIED AWARDS ----------------

export interface VerifiedStudentMetrics {
  avgTajweedScore: number;
  attendancePresent: number;
  attendanceTotal: number;
  attendanceRatePct: number;
  audioApproved: number;
  homeworkGraded: number;
  examCount: number;
  avgExamPct: number;
  completedLessonsCount: number;
  totalLessonsCount: number;
  progressOverallPct: number;
}

export async function computeVerifiedStudentMetrics(
  studentUid: string
): Promise<VerifiedStudentMetrics> {
  if (!studentUid) {
    return {
      avgTajweedScore: 0,
      attendancePresent: 0,
      attendanceTotal: 0,
      attendanceRatePct: 0,
      audioApproved: 0,
      homeworkGraded: 0,
      examCount: 0,
      avgExamPct: 0,
      completedLessonsCount: 0,
      totalLessonsCount: 0,
      progressOverallPct: 0,
    };
  }

  const [audioSnap, attSnap, hwSnap, examSnap, msSnap, progSnap] = await Promise.all([
    getDocs(query(collection(db, 'audio_submissions'), where('studentUid', '==', studentUid))).catch(() => null),
    getDocs(query(collection(db, 'attendance'), where('studentUid', '==', studentUid))).catch(() => null),
    getDocs(query(collection(db, 'homework_submissions'), where('studentUid', '==', studentUid))).catch(() => null),
    getDocs(query(collection(db, 'exam_results'), where('studentUid', '==', studentUid))).catch(() => null),
    getDocs(
      query(
        collection(db, 'official_marksheets'),
        where('studentUid', '==', studentUid),
        where('status', '==', 'published')
      )
    ).catch(() => null),
    getDocs(query(collection(db, 'student_progress'), where('studentUid', '==', studentUid))).catch(() => null),
  ]);

  const audios = audioSnap ? audioSnap.docs.map((d) => d.data() as AudioSubmission) : [];
  const tajweedScores = audios.map((a) => Number(a.tajweedScore || 0)).filter((n) => n > 0);
  const avgTajweedScore =
    tajweedScores.length > 0
      ? Math.round(tajweedScores.reduce((s, n) => s + n, 0) / tajweedScores.length)
      : 0;
  const audioApproved = audios.filter((a) => a.status === 'approved').length;

  const atts = attSnap ? attSnap.docs.map((d) => d.data() as AttendanceRecord) : [];
  const attendanceTotal = atts.length;
  const attendancePresent = atts.filter((a) => a.status === 'present' || a.status === 'late').length;
  const attendanceRatePct =
    attendanceTotal > 0 ? Math.round((attendancePresent / attendanceTotal) * 100) : 0;

  const hws = hwSnap ? hwSnap.docs.map((d) => d.data() as HomeworkSubmission) : [];
  const homeworkGraded = hws.filter((h) => h.status === 'reviewed').length;

  const examResults = examSnap ? examSnap.docs.map((d) => d.data() as ExamResult) : [];
  const marksheets = msSnap ? msSnap.docs.map((d) => d.data() as OfficialMarksheet) : [];
  const evalPcts: number[] = [
    ...examResults
      .filter((r) => Number(r.maxMarks || 0) > 0)
      .map((r) => (Number(r.marksObtained || 0) / Number(r.maxMarks)) * 100),
    ...marksheets
      .filter((m) => Number(m.overallTotalMarks || 0) > 0)
      .map((m) => Number(m.overallPercentage || 0)),
  ];
  const examCount = evalPcts.length;
  const avgExamPct =
    examCount > 0 ? Math.round(evalPcts.reduce((s, n) => s + n, 0) / examCount) : 0;

  const progs = progSnap ? progSnap.docs.map((d) => d.data() as StudentProgressRecord) : [];
  const completedLessonsCount = progs.reduce((s, p) => s + Number(p.completedLessonsCount || 0), 0);
  const totalLessonsCount = progs.reduce((s, p) => s + Number(p.totalLessonsCount || 0), 0);
  const progressOverallPct =
    progs.length > 0
      ? Math.round(progs.reduce((s, p) => s + Number(p.overallPct || 0), 0) / progs.length)
      : 0;

  return {
    avgTajweedScore,
    attendancePresent,
    attendanceTotal,
    attendanceRatePct,
    audioApproved,
    homeworkGraded,
    examCount,
    avgExamPct,
    completedLessonsCount,
    totalLessonsCount,
    progressOverallPct,
  };
}

export function subscribeOfficialAwards(
  filter: { isAdmin?: boolean; parentUid?: string; studentUid?: string },
  onData: (list: OfficialAward[]) => void
): Unsubscribe {
  const sortDesc = (items: OfficialAward[]) =>
    [...items].sort((a, b) => getDocTimestampMs(b.updatedAt || b.createdAt, b.id) - getDocTimestampMs(a.updatedAt || a.createdAt, a.id));

  if (filter.isAdmin) {
    return onSnapshot(
      collection(db, 'official_awards'),
      (snap) => onData(sortDesc(snap.docs.map((d) => d.data() as OfficialAward))),
      (err) => logFirestoreError(err, OperationType.LIST, 'official_awards')
    );
  }

  if (filter.studentUid) {
    return onSnapshot(
      query(
        collection(db, 'official_awards'),
        where('studentUid', '==', filter.studentUid),
        where('status', '==', 'published')
      ),
      (snap) => onData(sortDesc(snap.docs.map((d) => d.data() as OfficialAward))),
      (err) => logFirestoreError(err, OperationType.LIST, 'official_awards')
    );
  }

  if (filter.parentUid) {
    let byParent: OfficialAward[] = [];
    let byLinked: OfficialAward[] = [];
    const emit = () => {
      const merged = new Map<string, OfficialAward>();
      for (const a of byParent) merged.set(a.id, a);
      for (const a of byLinked) merged.set(a.id, a);
      onData(sortDesc(Array.from(merged.values())));
    };
    const u1 = onSnapshot(
      query(
        collection(db, 'official_awards'),
        where('parentUid', '==', filter.parentUid),
        where('status', '==', 'published')
      ),
      (snap) => {
        byParent = snap.docs.map((d) => d.data() as OfficialAward);
        emit();
      },
      (err) => logFirestoreError(err, OperationType.LIST, 'official_awards')
    );
    const u2 = onSnapshot(
      query(
        collection(db, 'official_awards'),
        where('linkedParentUids', 'array-contains', filter.parentUid),
        where('status', '==', 'published')
      ),
      (snap) => {
        byLinked = snap.docs.map((d) => d.data() as OfficialAward);
        emit();
      },
      (err) => logFirestoreError(err, OperationType.LIST, 'official_awards')
    );
    return () => {
      u1();
      u2();
    };
  }

  onData([]);
  return () => {};
}

export async function saveOfficialAward(input: {
  admin: MadrasaUser;
  award: Omit<OfficialAward, 'id' | 'awardNumber' | 'issuedByUid'> & { id?: string; awardNumber?: string };
}): Promise<OfficialAward> {
  if (input.admin.role !== 'admin' && input.admin.role !== 'super_admin') {
    throw new Error('Only Admin can issue or publish Official Academy Awards.');
  }
  if (!input.award.verifiedMetricValue || !input.award.verifiedMetricValue.trim()) {
    throw new Error('Verified academy metrics are required before issuing an Official Award.');
  }
  const id = input.award.id
    ? sanitizeId(input.award.id)
    : sanitizeId(`awd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const existingSnap = input.award.id
    ? await getDoc(doc(db, 'official_awards', id)).catch(() => null)
    : null;
  const existingData = existingSnap?.exists() ? (existingSnap.data() as OfficialAward) : null;
  const year = new Date().getFullYear();
  const awardNumber =
    input.award.awardNumber || existingData?.awardNumber || `DQA-AWD-${year}-${Date.now().toString().slice(-6)}`;

  const payload: OfficialAward = {
    id,
    awardNumber,
    studentUid: input.award.studentUid,
    studentName: clampStr(input.award.studentName, 120),
    ...(input.award.studentCode ? { studentCode: clampStr(input.award.studentCode, 40) } : {}),
    ...(input.award.parentUid ? { parentUid: input.award.parentUid } : {}),
    linkedParentUids: Array.isArray(input.award.linkedParentUids) ? input.award.linkedParentUids.filter(Boolean) : [],
    ...(input.award.courseId ? { courseId: input.award.courseId } : {}),
    ...(input.award.courseTitle ? { courseTitle: clampStr(input.award.courseTitle, 160) } : {}),
    category: input.award.category,
    awardTitle: clampStr(input.award.awardTitle, 160),
    description: clampStr(input.award.description, 600),
    achievementCriteria: clampStr(input.award.achievementCriteria, 400),
    verifiedMetricValue: clampStr(input.award.verifiedMetricValue, 120),
    verifiedMetricSource: clampStr(input.award.verifiedMetricSource, 160),
    awardDate: clampStr(input.award.awardDate || new Date().toISOString().slice(0, 10), 20),
    ...(input.award.teacherUid ? { teacherUid: input.award.teacherUid } : {}),
    ...(input.award.teacherName ? { teacherName: clampStr(input.award.teacherName, 120) } : {}),
    ...(input.award.teacherSignatureUrl ? { teacherSignatureUrl: input.award.teacherSignatureUrl } : {}),
    ...(input.award.principalSignatureUrl ? { principalSignatureUrl: input.award.principalSignatureUrl } : {}),
    ...(input.award.academySealUrl ? { academySealUrl: input.award.academySealUrl } : {}),
    status: input.award.status === 'published' ? 'published' : 'draft',
    issuedByUid: existingData?.issuedByUid || input.admin.uid,
    createdAt: existingData?.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'official_awards', id), payload, { merge: true });

  if (payload.status === 'published') {
    await sendInAppNotification({
      targetUid: payload.studentUid,
      title: `Award Earned: ${payload.awardTitle}`,
      message: `MashaAllah! Official award ${awardNumber} has been published (${payload.verifiedMetricValue}).`,
      category: 'exam',
      linkTab: 'rewards',
    }).catch(() => {});

    for (const pUid of payload.linkedParentUids || []) {
      await sendInAppNotification({
        targetUid: pUid,
        title: `Academic Award for ${payload.studentName}`,
        message: `${payload.awardTitle} (${awardNumber}) has been published based on verified records.`,
        category: 'exam',
        linkTab: 'academics',
      }).catch(() => {});
    }
  }

  await logAuditEvent({
    actorUid: input.admin.uid,
    actorEmail: input.admin.email,
    actorRole: input.admin.role,
    action: payload.status === 'published' ? 'OFFICIAL_AWARD_PUBLISHED' : 'OFFICIAL_AWARD_SAVED',
    targetType: 'official_awards',
    targetId: id,
    summary: `${payload.status === 'published' ? 'Published' : 'Saved'} ${awardNumber} (${payload.awardTitle}) for ${payload.studentName}`,
  });

  return payload;
}

export async function deleteOfficialAward(input: {
  admin: MadrasaUser;
  award: OfficialAward;
}): Promise<void> {
  if (input.admin.role !== 'admin' && input.admin.role !== 'super_admin') {
    throw new Error('Only Admin can delete Official Awards.');
  }
  await deleteDoc(doc(db, 'official_awards', input.award.id));
  await logAuditEvent({
    actorUid: input.admin.uid,
    actorEmail: input.admin.email,
    actorRole: input.admin.role,
    action: 'OFFICIAL_AWARD_DELETED',
    targetType: 'official_awards',
    targetId: input.award.id,
    summary: `Deleted award ${input.award.awardNumber} for ${input.award.studentName}`,
  });
}

// ---------------- PERMANENT MEDIA & MESSAGE DELETION ----------------

function assertAdminOrOwner(actor: MadrasaUser, ownerUid?: string, label = 'record'): void {
  const isAdminActor = actor.role === 'admin' || actor.role === 'super_admin';
  if (!isAdminActor && (!ownerUid || actor.uid !== ownerUid)) {
    throw new Error(`Only Admin or the owner can permanently delete this ${label}.`);
  }
}

export async function deleteRecordedLessonPermanently(input: {
  actor: MadrasaUser;
  lesson: RecordedLesson;
}): Promise<void> {
  assertAdminOrOwner(input.actor, input.lesson.teacherUid, 'recorded lesson');
  await deleteStoredMediaAsset(input.lesson.videoUrl, input.lesson.storagePath);
  await deleteDoc(doc(db, 'recorded_lessons', input.lesson.id));
  await logAuditEvent({
    actorUid: input.actor.uid,
    actorEmail: input.actor.email,
    actorRole: input.actor.role,
    action: 'RECORDED_LESSON_DELETED',
    targetType: 'recorded_lessons',
    targetId: input.lesson.id,
    summary: `Permanently deleted video lesson "${input.lesson.title}" and storage file`,
  });
}

export async function deleteAudioLessonPermanently(input: {
  actor: MadrasaUser;
  lesson: AudioLesson;
}): Promise<void> {
  assertAdminOrOwner(input.actor, input.lesson.teacherUid, 'audio lesson');
  await deleteStoredMediaAsset(input.lesson.audioUrl, input.lesson.storagePath);
  await deleteDoc(doc(db, 'audio_lessons', input.lesson.id));
  await logAuditEvent({
    actorUid: input.actor.uid,
    actorEmail: input.actor.email,
    actorRole: input.actor.role,
    action: 'AUDIO_LESSON_DELETED',
    targetType: 'audio_lessons',
    targetId: input.lesson.id,
    summary: `Permanently deleted audio lesson "${input.lesson.title}" and storage file`,
  });
}

export async function deleteAudioSubmissionPermanently(input: {
  actor: MadrasaUser;
  submission: AudioSubmission;
}): Promise<void> {
  const isAdminActor = input.actor.role === 'admin' || input.actor.role === 'super_admin';
  if (!isAdminActor && input.actor.uid !== input.submission.studentUid && input.actor.uid !== input.submission.teacherUid) {
    throw new Error('Only Admin, the student, or the assigned teacher can permanently delete this audio sabak.');
  }
  await deleteStoredMediaAsset(input.submission.studentAudioUrl, input.submission.studentStoragePath);
  if (input.submission.teacherFeedbackAudioUrl) {
    await deleteStoredMediaAsset(input.submission.teacherFeedbackAudioUrl, null);
  }
  await deleteDoc(doc(db, 'audio_submissions', input.submission.id));
  await logAuditEvent({
    actorUid: input.actor.uid,
    actorEmail: input.actor.email,
    actorRole: input.actor.role,
    action: 'AUDIO_SUBMISSION_DELETED',
    targetType: 'audio_submissions',
    targetId: input.submission.id,
    summary: `Permanently deleted audio sabak "${input.submission.title}" by ${input.submission.studentName}`,
  });
}

export async function deleteSessionRecordingPermanently(input: {
  actor: MadrasaUser;
  session: MadrasaLiveSession;
}): Promise<void> {
  assertAdminOrOwner(input.actor, input.session.teacherUid, 'live session recording');
  if (input.session.recordingUrl || input.session.recordingStoragePath) {
    await deleteStoredMediaAsset(input.session.recordingUrl, input.session.recordingStoragePath);
  }
  if (input.session.recordingAudioUrl) {
    await deleteStoredMediaAsset(input.session.recordingAudioUrl, null);
  }
  await updateDoc(doc(db, 'live_sessions', input.session.id), {
    recordingStatus: 'none',
    recordingUrl: '',
    recordingAudioUrl: '',
    recordingStoragePath: '',
    recordingFiles: [],
    recordingSource: deleteField(),
    recordingSizeBytes: 0,
    recordingDurationSeconds: 0,
    recordingPublished: false,
    recordingStatusNote: 'Recording permanently removed from storage.',
    updatedAt: serverTimestamp(),
  });
  await logAuditEvent({
    actorUid: input.actor.uid,
    actorEmail: input.actor.email,
    actorRole: input.actor.role,
    action: 'LIVE_RECORDING_DELETED',
    targetType: 'live_sessions',
    targetId: input.session.id,
    summary: `Permanently deleted live recording for session "${input.session.title}"`,
  });
}

export async function deleteLibraryResourcePermanently(input: {
  actor: MadrasaUser;
  resource: LibraryResource;
}): Promise<void> {
  assertAdminOrOwner(input.actor, input.resource.uploadedByUid, 'library resource');
  await deleteStoredMediaAsset(input.resource.fileUrl, input.resource.storagePath);
  await deleteDoc(doc(db, 'library_resources', input.resource.id));
  await logAuditEvent({
    actorUid: input.actor.uid,
    actorEmail: input.actor.email,
    actorRole: input.actor.role,
    action: 'LIBRARY_RESOURCE_DELETED',
    targetType: 'library_resources',
    targetId: input.resource.id,
    summary: `Permanently deleted library resource "${input.resource.title}"`,
  });
}

export async function sendSupportMessageWithAttachment(input: {
  sender: MadrasaUser;
  recipientUid?: string;
  recipientName?: string;
  studentUid?: string;
  studentName?: string;
  batchId?: string;
  subject: string;
  category: 'support' | 'parent_teacher_message';
  messageType: NonNullable<SupportMessage['messageType']>;
  message: string;
  attachmentFile?: File | null;
}): Promise<string> {
  if (
    input.category === 'parent_teacher_message' &&
    input.studentUid &&
    input.sender.role !== 'admin' &&
    input.sender.role !== 'super_admin'
  ) {
    const stuSnap = await getDoc(doc(db, 'users', input.studentUid)).catch(() => null);
    if (stuSnap?.exists() && isStudentAccountDeactivated(stuSnap.data() as MadrasaUser)) {
      throw new Error(
        "Messaging is disabled because this child's account has been deactivated by the Admin."
      );
    }
  }

  let attachmentUrl = '';
  let attachmentName = '';
  let attachmentStoragePath = '';
  if (input.attachmentFile) {
    const up = await uploadAcademyFile(
      `academy/support_attachments/${sanitizeId(input.sender.uid)}`,
      input.attachmentFile
    );
    attachmentUrl = up.downloadUrl;
    attachmentName = up.fileName;
    attachmentStoragePath = up.storagePath;
  }

  const id = sanitizeId(`msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const docData: SupportMessage = {
    id,
    senderUid: input.sender.uid,
    senderName: clampStr(input.sender.displayName, 120),
    senderRole: input.sender.role,
    ...(input.recipientUid ? { recipientUid: input.recipientUid } : {}),
    ...(input.recipientName ? { recipientName: clampStr(input.recipientName, 120) } : {}),
    ...(input.studentUid ? { studentUid: input.studentUid } : {}),
    ...(input.studentName ? { studentName: clampStr(input.studentName, 120) } : {}),
    ...(input.batchId ? { batchId: input.batchId } : {}),
    subject: clampStr(input.subject, 160),
    category: input.category,
    messageType: input.messageType,
    message: clampStr(input.message, 1200),
    ...(attachmentUrl ? { attachmentUrl, attachmentName, attachmentStoragePath } : {}),
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'support_tickets', id), docData);
  if (input.recipientUid) {
    await sendInAppNotification({
      targetUid: input.recipientUid,
      title: `Message from ${input.sender.displayName}`,
      message: `${docData.subject}: ${clampStr(input.message, 140)}`,
      category: 'remark',
      linkTab: input.sender.role === 'parent' ? 'parent-messages' : 'messages',
    }).catch(() => {});
  }
  return id;
}

export async function deleteSupportMessagePermanently(input: {
  actor: MadrasaUser;
  ticket: SupportMessage;
}): Promise<void> {
  assertAdminOrOwner(input.actor, input.ticket.senderUid, 'message');
  if (input.ticket.attachmentUrl || input.ticket.attachmentStoragePath) {
    await deleteStoredMediaAsset(input.ticket.attachmentUrl, input.ticket.attachmentStoragePath);
  }
  await deleteDoc(doc(db, 'support_tickets', input.ticket.id));
  await logAuditEvent({
    actorUid: input.actor.uid,
    actorEmail: input.actor.email,
    actorRole: input.actor.role,
    action: 'SUPPORT_MESSAGE_DELETED',
    targetType: 'support_tickets',
    targetId: input.ticket.id,
    summary: `Deleted message "${input.ticket.subject}" (all user accounts unaffected)`,
  });
}

export async function deleteSupportAttachmentPermanently(input: {
  actor: MadrasaUser;
  ticket: SupportMessage;
}): Promise<void> {
  assertAdminOrOwner(input.actor, input.ticket.senderUid, 'message attachment');
  if (input.ticket.attachmentUrl || input.ticket.attachmentStoragePath) {
    await deleteStoredMediaAsset(input.ticket.attachmentUrl, input.ticket.attachmentStoragePath);
  }
  await updateDoc(doc(db, 'support_tickets', input.ticket.id), {
    attachmentUrl: '',
    attachmentName: '',
    attachmentStoragePath: '',
    updatedAt: serverTimestamp(),
  });
}

export async function bulkDeleteSupportMessages(input: {
  actor: MadrasaUser;
  tickets: SupportMessage[];
}): Promise<number> {
  let count = 0;
  for (const ticket of input.tickets) {
    await deleteSupportMessagePermanently({ actor: input.actor, ticket });
    count += 1;
  }
  return count;
}

// ---------------- STUDENT ACCOUNT ARCHIVE & ISOLATED LOGIN DELETION ----------------

export function subscribeStudentArchive(
  onData: (list: StudentArchiveRecord[]) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'student_archive'),
    (snap) => {
      const items = snap.docs.map((d) => d.data() as StudentArchiveRecord);
      items.sort(
        (a, b) =>
          getDocTimestampMs(b.updatedAt || b.createdAt, b.id) -
          getDocTimestampMs(a.updatedAt || a.createdAt, a.id)
      );
      onData(items);
    },
    (err) => logFirestoreError(err, OperationType.LIST, 'student_archive')
  );
}

export async function archiveAndSynchronizeStudentRecord(input: {
  admin: MadrasaUser;
  student: MadrasaUser;
  accountStatus: StudentAccountArchiveStatus;
  courses: MadrasaCourse[];
  batches: MadrasaBatch[];
  admissions: AdmissionApplication[];
  feeRecords: FeeRecord[];
  marksheets: OfficialMarksheet[];
  awards: OfficialAward[];
  certificates: CertificateRecord[];
  allUsers: MadrasaUser[];
  markLoginDeleted?: boolean;
}): Promise<StudentArchiveRecord> {
  if (input.admin.role !== 'admin' && input.admin.role !== 'super_admin') {
    throw new Error('Only Admin can archive student records.');
  }
  const { student } = input;
  const attSnap = await getDocs(
    query(collection(db, 'attendance'), where('studentUid', '==', student.uid))
  ).catch(() => null);
  const atts = attSnap ? attSnap.docs.map((d) => d.data() as AttendanceRecord) : [];
  const present = atts.filter((a) => a.status === 'present').length;
  const late = atts.filter((a) => a.status === 'late').length;
  const absent = atts.filter((a) => a.status === 'absent').length;
  const totalAtt = atts.length;
  const attPct = totalAtt > 0 ? Math.round(((present + late) / totalAtt) * 100) : 0;

  const linkedParents = input.allUsers.filter((u) =>
    (student.linkedParentUids || []).includes(u.uid)
  );
  const course = input.courses.find((c) => c.id === student.currentCourseId);
  const batch = input.batches.find((b) => (student.assignedBatchIds || []).includes(b.id));
  const adm = input.admissions.find(
    (a) =>
      a.id === student.admissionId ||
      (student.studentCode && a.assignedStudentCode === student.studentCode)
  );

  const feeReceipts = input.feeRecords
    .filter((f) => f.studentUid === student.uid)
    .map((f) => ({
      id: f.id,
      ...(f.receiptNumber ? { receiptNumber: f.receiptNumber } : {}),
      billingMonth: f.billingMonth,
      totalAmountInr: f.totalAmountInr,
      paidAmountInr: f.paidAmountInr,
      status: f.status,
    }));

  const marksheetsSummary = input.marksheets
    .filter((m) => m.studentUid === student.uid)
    .map((m) => ({
      id: m.id,
      marksheetNumber: m.marksheetNumber,
      examinationName: m.examinationName,
      overallPercentage: m.overallPercentage,
      overallGrade: m.overallGrade,
      status: m.status,
    }));

  const awardsSummary = input.awards
    .filter((a) => a.studentUid === student.uid)
    .map((a) => ({
      id: a.id,
      awardNumber: a.awardNumber,
      awardTitle: a.awardTitle,
      verifiedMetricValue: a.verifiedMetricValue,
    }));

  const certificatesSummary = input.certificates
    .filter((c) => c.studentUid === student.uid)
    .map((c) => ({
      id: c.id,
      certificateNumber: c.certificateNumber,
      courseTitle: c.courseTitle,
      grade: c.grade,
    }));

  const archiveId = sanitizeId(student.uid);
  const existingSnap = await getDoc(doc(db, 'student_archive', archiveId)).catch(() => null);
  const existingData = existingSnap?.exists() ? (existingSnap.data() as StudentArchiveRecord) : null;

  const parentUid = linkedParents[0]?.uid || student.linkedParentUids?.[0] || adm?.submittedByUid;
  const parentName =
    linkedParents.map((p) => p.displayName).join(', ') ||
    student.linkedParentNames?.join(', ') ||
    adm?.parentName;

  const archiveRecord: StudentArchiveRecord = {
    id: archiveId,
    studentUid: student.uid,
    studentName: clampStr(student.displayName, 120),
    ...(student.studentCode ? { studentCode: student.studentCode } : {}),
    studentEmail: clampStr(student.email, 254),
    ...(parentUid ? { parentUid } : {}),
    ...(parentName ? { parentName: clampStr(parentName, 120) } : {}),
    ...(course?.id || student.currentCourseId ? { courseId: course?.id || student.currentCourseId } : {}),
    ...(course?.title || adm?.courseTitle ? { courseTitle: clampStr(course?.title || adm?.courseTitle || '', 160) } : {}),
    ...(batch?.name ? { batchName: clampStr(batch.name, 160) } : {}),
    accountStatus: input.accountStatus,
    attendanceSummary: {
      present,
      absent,
      late,
      total: totalAtt,
      percentage: attPct,
    },
    feeReceipts,
    marksheetsSummary,
    awardsSummary,
    certificatesSummary,
    archivedByUid: input.admin.uid,
    ...(input.markLoginDeleted || input.accountStatus === 'Login Account Deleted'
      ? { loginDeletedAt: existingData?.loginDeletedAt || serverTimestamp() }
      : existingData?.loginDeletedAt
        ? { loginDeletedAt: existingData.loginDeletedAt }
        : {}),
    createdAt: existingData?.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'student_archive', archiveId), archiveRecord);
  return archiveRecord;
}

export async function updateStudentArchiveRecordStatus(input: {
  admin: MadrasaUser;
  archive: StudentArchiveRecord;
  accountStatus: StudentAccountArchiveStatus;
}): Promise<void> {
  if (input.admin.role !== 'admin' && input.admin.role !== 'super_admin') {
    throw new Error('Only Admin can update Student Archive status.');
  }
  await updateDoc(doc(db, 'student_archive', input.archive.id), {
    accountStatus: input.accountStatus,
    updatedAt: serverTimestamp(),
  });
}

export async function permanentlyDeleteStudentLoginAccount(input: {
  admin: MadrasaUser;
  student: MadrasaUser;
  courses: MadrasaCourse[];
  batches: MadrasaBatch[];
  admissions: AdmissionApplication[];
  feeRecords: FeeRecord[];
  marksheets: OfficialMarksheet[];
  awards: OfficialAward[];
  certificates: CertificateRecord[];
  allUsers: MadrasaUser[];
}): Promise<void> {
  if (input.admin.role !== 'admin' && input.admin.role !== 'super_admin') {
    throw new Error('Only Admin can permanently delete a student login.');
  }
  const { student } = input;
  if (student.role !== 'male_student' && student.role !== 'female_student') {
    throw new Error(
      'Isolated student login deletion blocked: only student accounts can be deleted here. Parent and Teacher accounts remain untouched.'
    );
  }

  // 1. Preserve complete historical record BEFORE deleting student login
  await archiveAndSynchronizeStudentRecord({
    ...input,
    accountStatus: 'Login Account Deleted',
    markLoginDeleted: true,
  });

  // 2. Revoke/delete student Firebase Auth login via Admin-verified server endpoint
  const token = await auth.currentUser?.getIdToken().catch(() => undefined);
  if (token) {
    const resp = await fetch(`/api/admin/students/${encodeURIComponent(student.uid)}/delete-login`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resp.ok) {
      const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
      if (resp.status === 403 || resp.status === 400) {
        throw new Error(errJson.error || 'Server rejected student login deletion.');
      }
    }
  }

  // 3. Remove ONLY this student's UID from batch enrollment arrays (never touch parents or siblings)
  for (const b of input.batches) {
    if (b.studentUids.includes(student.uid)) {
      await updateDoc(doc(db, 'batches', b.id), {
        studentUids: arrayRemove(student.uid),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  }

  // 4. Unlink ONLY this deleted student UID from parent linkedStudentIds (never delete or lock parent/siblings)
  for (const pUid of student.linkedParentUids || []) {
    if (!pUid || pUid === student.uid) continue;
    await updateDoc(doc(db, 'users', pUid), {
      linkedStudentIds: arrayRemove(student.uid),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }

  // 5. Mark linked admission records as deactivated without deleting historical admission
  for (const adm of input.admissions) {
    const emailLower = (student.email || '').trim().toLowerCase();
    const admEmail = (adm.email || '').trim().toLowerCase();
    if (
      adm.id === student.admissionId ||
      (student.studentCode && adm.assignedStudentCode === student.studentCode) ||
      (emailLower && admEmail === emailLower)
    ) {
      await updateDoc(doc(db, 'admissions', adm.id), {
        studentIsActive: false,
        studentDisabled: true,
        studentAccountStatus: 'deactivated',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  }

  // 6. Delete student login profile & pre-provisioned login doc
  const studentEmailLower = (student.email || '').trim().toLowerCase();
  if (studentEmailLower) {
    await deleteDoc(doc(db, 'provisioned_accounts', studentEmailLower)).catch(() => {});
  }
  await deleteDoc(doc(db, 'users', student.uid));

  await logAuditEvent({
    actorUid: input.admin.uid,
    actorEmail: input.admin.email,
    actorRole: input.admin.role,
    action: 'STUDENT_LOGIN_PERMANENTLY_DELETED',
    targetType: 'student_archive',
    targetId: student.uid,
    summary: `Permanently deleted student login for ${student.displayName} (${student.email}); preserved full archive and kept parent/sibling accounts intact`,
  });
}


