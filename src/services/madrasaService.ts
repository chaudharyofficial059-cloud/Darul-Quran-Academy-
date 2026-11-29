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
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import {
  OperationType,
  auth,
  createProvisionedAuthUser,
  db,
  handleFirestoreError,
  storage,
} from '../firebase';
import {
  AdmissionApplication,
  AdmissionTracking,
  AttendanceRecord,
  AttendanceStatus,
  AudioLesson,
  AudioSubmission,
  AuditLogEntry,
  BOOTSTRAP_ADMIN_EMAIL,
  CertificateRecord,
  DEMO_FEE_SCHEDULE,
  DemoCredentialAccount,
  DemoEnvironmentRecord,
  ExamResult,
  ExpenseRecord,
  FeeRecord,
  GenderType,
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
  QuranReadingLog,
  RecordedLesson,
  SafeguardingPolicy,
  StudentProgressRecord,
  SupportMessage,
  TeacherRemark,
  TimetableEntry,
  UserRole,
  WatchProgress,
  isFeeSettledStatus,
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

export function clampStr(val: string, maxLen: number): string {
  return (val || '').trim().slice(0, maxLen);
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
  assignedBatchIds?: string[];
  assignedTeacherUid?: string;
  assignedTeacherName?: string;
  linkedParentUids?: string[];
  linkedParentNames?: string[];
  linkedStudentIds?: string[];
  updatedAt?: unknown;
}

const PORTAL_HINT_STORAGE_KEY = 'dqa_pending_portal_hint';
const pendingHintsByEmail = new Map<string, RegistrationHint>();
const inFlightEnsureByUid = new Map<string, Promise<MadrasaUser>>();
let activePortalHint: RegistrationHint | null = null;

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

export async function registerUserWithEmail(input: {
  email: string;
  password: string;
  displayName: string;
  gender: GenderType;
  role: 'male_student' | 'female_student' | 'parent' | 'male_teacher' | 'female_teacher';
  phone?: string;
}) {
  const emailLower = input.email.trim().toLowerCase();
  const hint: RegistrationHint = {
    role: input.role,
    gender: input.gender,
    phone: input.phone,
    displayName: input.displayName,
  };
  pendingHintsByEmail.set(emailLower, hint);

  const cred = await createUserWithEmailAndPassword(auth, input.email.trim(), input.password);
  await updateProfile(cred.user, { displayName: clampStr(input.displayName, MADRASA_LIMITS.nameMax) });
  try {
    await sendEmailVerification(cred.user);
  } catch {
    // Non-fatal if verification rate-limited
  }
  const profile = await ensureMadrasaUser(cred.user, hint);
  pendingHintsByEmail.delete(emailLower);
  return { user: cred.user, profile };
}

export async function signInUserWithEmail(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email.trim(), password);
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
  registrationHint?: RegistrationHint
): Promise<MadrasaUser> {
  const existingPromise = inFlightEnsureByUid.get(user.uid);
  if (existingPromise) return existingPromise;

  const task: Promise<MadrasaUser> = (async (): Promise<MadrasaUser> => {
    const emailLower = (user.email || '').trim().toLowerCase();
    const resolvedHint =
      registrationHint || pendingHintsByEmail.get(emailLower) || consumePendingPortalHint() || undefined;
    const isBootstrapAdmin = Boolean(user.emailVerified) && emailLower === BOOTSTRAP_ADMIN_EMAIL;

    let isInAdminTable = false;
    try {
      const adminSnap = await getDoc(doc(db, 'admins', user.uid));
      isInAdminTable = adminSnap.exists();
    } catch {
      isInAdminTable = false;
    }

    // Check if an Admin pre-provisioned an account or admission for this email
    let provisioned: (Partial<MadrasaUser> & { placeholderStudentUid?: string; admissionId?: string }) | null = null;
    if (emailLower) {
      try {
        const provSnap = await getDoc(doc(db, 'provisioned_accounts', emailLower));
        if (provSnap.exists()) {
          provisioned = provSnap.data() as Partial<MadrasaUser> & {
            placeholderStudentUid?: string;
            admissionId?: string;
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
      if (isBootstrapAdmin && data.role !== 'super_admin') {
        await updateDoc(userRef, {
          role: 'super_admin',
          approvalStatus: 'approved',
          isActive: true,
          updatedAt: serverTimestamp(),
        });
        data = { ...data, role: 'super_admin' as const, approvalStatus: 'approved' as const, isActive: true };
      } else if (provisioned) {
        const mergedUpdates: Partial<MadrasaUser> = {
          ...(provisioned.studentCode ? { studentCode: provisioned.studentCode } : {}),
          ...(provisioned.currentCourseId ? { currentCourseId: provisioned.currentCourseId } : {}),
          ...(provisioned.assignedTeacherUid ? { assignedTeacherUid: provisioned.assignedTeacherUid } : {}),
          ...(provisioned.assignedTeacherName ? { assignedTeacherName: provisioned.assignedTeacherName } : {}),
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
      return data;
    }

    const safeHintRole: UserRole =
      resolvedHint?.role &&
      ['male_student', 'female_student', 'parent', 'male_teacher', 'female_teacher'].includes(resolvedHint.role)
        ? resolvedHint.role
        : 'male_student';

    let assignedRole: UserRole = safeHintRole;
    let gender: GenderType =
      resolvedHint?.gender ||
      (assignedRole.startsWith('female') ? 'female' : 'male');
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
      email: clampStr(emailLower || `${user.uid}@darulquran.local`, MADRASA_LIMITS.emailMax),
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(userRef, newUser);
      if (provisioned) {
        await reconcileStudentPlaceholderUid(user.uid, newUser.displayName, provisioned);
        if (emailLower) {
          await deleteDoc(doc(db, 'provisioned_accounts', emailLower)).catch(() => {});
        }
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

// ---------------- STORAGE UPLOAD ----------------

export async function uploadAcademyFile(
  storageFolderPath: string,
  file: File,
  onProgress?: (pct: number) => void
): Promise<{ downloadUrl: string; storagePath: string; fileName: string; sizeBytes: number }> {
  if (file.size <= 0 || file.size > MADRASA_LIMITS.fileMaxBytes) {
    throw new Error('File must be between 1 byte and 25 MB.');
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 160);
  const fullPath = `${storageFolderPath}/${Date.now()}_${safeName}`;
  const storageRef = ref(storage, fullPath);

  const downloadUrl = await new Promise<string>((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, file, {
      contentType: file.type || 'application/octet-stream',
    });
    task.on(
      'state_changed',
      (snap) => {
        if (onProgress && snap.totalBytes > 0) {
          onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
        }
      },
      (err) => reject(err),
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        } catch (e) {
          reject(e);
        }
      }
    );
  });

  return { downloadUrl, storagePath: fullPath, fileName: safeName, sizeBytes: file.size };
}

export async function uploadAudioBlob(
  storageFolderPath: string,
  blob: Blob,
  ext?: string
): Promise<{ downloadUrl: string; storagePath: string }> {
  if (!blob || blob.size <= 0 || blob.size > MADRASA_LIMITS.fileMaxBytes) {
    throw new Error('Audio recording is empty or exceeds the 25 MB limit.');
  }
  const mime = (blob.type || 'audio/webm').toLowerCase();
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
  const fullPath = `${storageFolderPath}/recitation_${Date.now()}.${resolvedExt}`;
  const storageRef = ref(storage, fullPath);

  const downloadUrl = await new Promise<string>((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, blob, {
      contentType: mime || 'audio/webm',
    });
    task.on(
      'state_changed',
      undefined,
      (err) => reject(err),
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        } catch (e) {
          reject(e);
        }
      }
    );
  });

  return { downloadUrl, storagePath: fullPath };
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
  await setDoc(doc(db, 'notifications', id), docData).catch(() => {});
}

export async function markNotificationRead(id: string): Promise<void> {
  await updateDoc(doc(db, 'notifications', id), { isRead: true });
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
  for (const c of INITIAL_MADRASA_COURSES) {
    batch.set(doc(db, 'courses', c.id), {
      ...c,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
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
  batch.set(doc(db, 'system_settings', 'safeguarding'), {
    ...DEFAULT_SAFEGUARDING_POLICY,
    updatedAt: serverTimestamp(),
  });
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
    (err) => console.error('Courses listener error:', err)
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

// ---------------- PUBLIC ADMISSION & CERTIFICATE VERIFICATION ----------------

export async function submitAdmissionApplication(
  input: Omit<
    AdmissionApplication,
    'id' | 'applicationNumber' | 'status' | 'createdAt' | 'updatedAt'
  >
): Promise<{ admissionId: string; applicationNumber: string }> {
  const rand = Math.floor(100000 + Math.random() * 899999);
  const applicationNumber = `DQA-2026-${rand}`;
  const admissionId = sanitizeId(`adm-${Date.now()}-${rand}`);

  const payload: AdmissionApplication = {
    ...input,
    id: admissionId,
    applicationNumber,
    studentName: clampStr(input.studentName, MADRASA_LIMITS.nameMax),
    arabicName: clampStr(input.arabicName, MADRASA_LIMITS.arabicNameMax),
    parentName: clampStr(input.parentName, MADRASA_LIMITS.nameMax),
    mobile: clampStr(input.mobile, MADRASA_LIMITS.phoneMax),
    whatsapp: clampStr(input.whatsapp || input.mobile, MADRASA_LIMITS.phoneMax),
    email: clampStr(input.email.toLowerCase(), MADRASA_LIMITS.emailMax),
    address: clampStr(input.address, MADRASA_LIMITS.addressMax),
    status: 'pending',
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
  await batch.commit();

  return { admissionId, applicationNumber };
}

export async function lookupAdmissionStatus(applicationNumber: string): Promise<AdmissionTracking | null> {
  const clean = applicationNumber.trim().toUpperCase();
  if (!clean) return null;
  const snap = await getDoc(doc(db, 'admission_tracking', clean));
  return snap.exists() ? (snap.data() as AdmissionTracking) : null;
}

export async function verifyCertificatePublic(certNumber: string): Promise<CertificateRecord | null> {
  const clean = certNumber.trim().toUpperCase();
  if (!clean) return null;
  const snap = await getDoc(doc(db, 'certificate_verifications', clean));
  return snap.exists() ? (snap.data() as CertificateRecord) : null;
}

// ---------------- ADMIN ADMISSION APPROVAL WORKFLOW (END-TO-END) ----------------

export async function reviewAdmissionApplication(input: {
  admin: MadrasaUser;
  admission: AdmissionApplication;
  decision: 'approved' | 'rejected' | 'correction_requested';
  adminNotes: string;
  batch?: MadrasaBatch | null;
  existingUsers: MadrasaUser[];
}): Promise<{ studentCode?: string }> {
  const { admin, admission, decision, adminNotes, batch, existingUsers } = input;
  const admRef = doc(db, 'admissions', admission.id);
  const trackRef = doc(db, 'admission_tracking', admission.applicationNumber);

  if (decision !== 'approved') {
    const wb = writeBatch(db);
    wb.update(admRef, {
      status: decision,
      adminNotes: clampStr(adminNotes, 500),
      updatedAt: serverTimestamp(),
    });
    wb.update(trackRef, {
      status: decision,
      remarks: clampStr(adminNotes || `Application marked as ${decision}`, 500),
      updatedAt: serverTimestamp(),
    });
    await wb.commit();

    if (admission.submittedByUid) {
      await sendInAppNotification({
        targetUid: admission.submittedByUid,
        title: `Admission ${decision === 'rejected' ? 'Rejected' : 'Correction Requested'}`,
        message: `${admission.applicationNumber} (${admission.studentName}): ${adminNotes || decision}`,
        category: 'admission',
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

  // APPROVED WORKFLOW:
  const studentCode = `DQA-STU-${Date.now().toString().slice(-5)}`;
  const emailLower = admission.email.trim().toLowerCase();
  const matchedExistingUser = existingUsers.find((u) => u.email.toLowerCase() === emailLower);

  const studentRole: UserRole =
    admission.gender === 'female' ? 'female_student' : 'male_student';

  const studentUid = matchedExistingUser?.uid || `stu-${admission.id.slice(0, 24)}`;
  const parentUid = admission.submittedByUid || matchedExistingUser?.uid || '';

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
    adminNotes: clampStr(adminNotes || 'Approved and enrolled.', 500),
    assignedStudentCode: studentCode,
    ...(matchedBatch
      ? { assignedBatchId: matchedBatch.id, assignedTeacherUid: matchedBatch.teacherUid }
      : {}),
    updatedAt: serverTimestamp(),
  });
  wb.update(trackRef, {
    status: 'approved',
    assignedStudentCode: studentCode,
    remarks: clampStr(
      adminNotes ||
        `Approved! Student ID: ${studentCode}${
          matchedBatch ? ` · Batch: ${matchedBatch.name}` : ''
        }`,
      500
    ),
    updatedAt: serverTimestamp(),
  });

  if (matchedExistingUser) {
    wb.update(doc(db, 'users', matchedExistingUser.uid), {
      studentCode,
      currentCourseId: admission.courseId,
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
            ...(parentNameResolved ? { linkedParentNames: arrayUnion(parentNameResolved) } : {}),
          }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } else {
    // Create pre-provisioned account record for instant claim & UID reconciliation upon student sign-in
    wb.set(doc(db, 'provisioned_accounts', emailLower), {
      email: emailLower,
      displayName: admission.studentName,
      arabicName: admission.arabicName || '',
      phone: admission.mobile,
      whatsapp: admission.whatsapp,
      address: admission.address,
      dateOfBirth: admission.dateOfBirth,
      gender: admission.gender,
      role: studentRole,
      studentCode,
      placeholderStudentUid: studentUid,
      admissionId: admission.id,
      currentCourseId: admission.courseId,
      assignedBatchIds: matchedBatch ? [matchedBatch.id] : [],
      assignedTeacherUid: matchedBatch?.teacherUid || '',
      assignedTeacherName: matchedBatch?.teacherName || '',
      linkedParentUids: parentUid ? [parentUid] : [],
      linkedParentNames: parentUid && parentNameResolved ? [parentNameResolved] : [],
      updatedAt: serverTimestamp(),
    });
  }

  // If parent submitted while signed in, link child UID onto parent user profile
  if (parentUid && parentUser) {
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

  // Generate Admission Fee Invoice
  const feeId = sanitizeId(`fee-adm-${admission.id}`);
  const dueDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const feeDoc: FeeRecord = {
    id: feeId,
    studentUid,
    studentName: admission.studentName,
    ...(parentUid ? { parentUid, linkedParentUids: [parentUid] } : {}),
    ...(matchedBatch?.teacherUid ? { teacherUid: matchedBatch.teacherUid } : {}),
    courseId: admission.courseId,
    courseTitle: admission.courseTitle,
    feeType: 'admission',
    billingMonth: 'Admission 2026',
    baseAmountInr: admission.admissionFeeInr,
    discountInr: 0,
    lateFeeInr: 0,
    totalAmountInr: admission.admissionFeeInr,
    paidAmountInr: 0,
    dueDate,
    status: admission.admissionFeeInr === 0 ? 'paid' : 'pending',
    notes: `Generated automatically upon admission approval (${admission.applicationNumber})`,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  wb.set(doc(db, 'fee_records', feeId), feeDoc);

  // Create initial Student Progress Record
  const progId = sanitizeId(`prog-${studentUid.slice(0, 20)}-${admission.courseId.slice(0, 20)}`);
  const progressDoc: StudentProgressRecord & { linkedParentUids?: string[] } = {
    id: progId,
    studentUid,
    studentName: admission.studentName,
    ...(parentUid ? { linkedParentUids: [parentUid] } : {}),
    courseId: admission.courseId,
    courseTitle: admission.courseTitle,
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

  await wb.commit();

  if (parentUid) {
    await sendInAppNotification({
      targetUid: parentUid,
      title: 'Admission Approved — Welcome to Darul Quran Academy',
      message: `${admission.studentName} (${studentCode}) has been admitted to ${admission.courseTitle}${
        matchedBatch ? ` (${matchedBatch.name} · Ustadh/a ${matchedBatch.teacherName})` : ''
      }. Admission fee invoice generated.`,
      category: 'admission',
      linkTab: 'fees',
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
    summary: `Approved ${admission.applicationNumber} -> Student ID ${studentCode}`,
  });

  return { studentCode };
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

  if (existing) {
    studentUid = existing.uid;
    await updateDoc(doc(db, 'users', studentUid), {
      studentCode,
      displayName,
      gender: input.gender,
      role: studentRole,
      phone: clampStr(input.phone, MADRASA_LIMITS.phoneMax),
      currentCourseId: input.course.id,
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
    statusNote = 'Enrolled existing account immediately.';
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
      statusNote = 'Created Firebase login + live student profile.';
    } catch {
      studentUid = sanitizeId(`stu-dir-${Date.now()}`);
    }
  }

  if (!studentUid || studentUid.startsWith('stu-dir-')) {
    studentUid = studentUid || sanitizeId(`stu-dir-${Date.now()}`);
    await setDoc(doc(db, 'provisioned_accounts', emailLower), {
      email: emailLower,
      displayName,
      arabicName: clampStr(input.arabicName || '', MADRASA_LIMITS.arabicNameMax),
      phone: clampStr(input.phone, MADRASA_LIMITS.phoneMax),
      gender: input.gender,
      role: studentRole,
      studentCode,
      placeholderStudentUid: studentUid,
      currentCourseId: input.course.id,
      assignedBatchIds: input.batch ? [input.batch.id] : [],
      assignedTeacherUid: input.batch?.teacherUid || '',
      assignedTeacherName: input.batch?.teacherName || '',
      linkedParentUids: input.parentUser ? [input.parentUser.uid] : [],
      linkedParentNames: input.parentUser ? [input.parentUser.displayName] : [],
      updatedAt: serverTimestamp(),
    });
    statusNote = 'Pre-provisioned student profile; student claims batch & fees on Google Sign-In.';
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

  const feeId = sanitizeId(`fee-adm-${studentUid.slice(0, 14)}-${Date.now().toString().slice(-6)}`);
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
    (err) => console.error(`Subscription error (${collectionName}):`, err)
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
    (err) => console.error(`Query subscription error (${collectionName}):`, err)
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
  const wb = writeBatch(db);
  for (const item of input.entries) {
    const id = sanitizeId(`att-${input.batch.id.slice(0, 20)}-${input.date}-${item.studentUid.slice(0, 20)}`);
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
    wb.set(doc(db, 'attendance', id), rec);
  }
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

export async function generateMonthlyFeesForStudents(input: {
  admin: MadrasaUser;
  billingMonth: string;
  dueDate: string;
  students: MadrasaUser[];
  courses: MadrasaCourse[];
  discountInr?: number;
}): Promise<number> {
  const wb = writeBatch(db);
  let createdCount = 0;

  for (const stu of input.students) {
    if (!stu.isActive || !stu.currentCourseId) continue;
    const course = input.courses.find((c) => c.id === stu.currentCourseId);
    if (!course) continue;

    const feeId = sanitizeId(`fee-${stu.uid.slice(0, 14)}-${input.billingMonth}`);
    const base = course.monthlyFeeInr;
    const discount = Math.min(base, Math.max(0, input.discountInr || 0));
    const total = Math.max(0, base - discount);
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
      summary: `Generated ${createdCount} monthly fee invoices for ${input.billingMonth}`,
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
  const receiptNumber = input.fee.receiptNumber || `DQA-CASH-${Date.now().toString().slice(-6)}`;

  await updateDoc(doc(db, 'fee_records', input.fee.id), {
    paidAmountInr: newPaid,
    status: isSettled ? 'paid' : 'partial',
    paymentMethod: 'cash',
    receiptNumber,
    notes: clampStr(input.notes || 'Cash payment recorded by Academy Office.', 300),
    paidAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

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

export async function createZoomLiveSession(input: {
  teacher: MadrasaUser;
  batch: MadrasaBatch;
  students: MadrasaUser[];
  title: string;
  subjectName?: string;
  instructions?: string;
  scheduledDate: string;
  scheduledTime: string;
  durationMinutes: number;
  startNow: boolean;
  useZoomApi: boolean;
  targetStudentUids?: string[];
}): Promise<{ session: MadrasaLiveSession; usedZoomApi: boolean; apiNotice?: string }> {
  let zoomMeetingNumber = input.batch.zoomMeetingNumber;
  let zoomUuid = '';
  let zoomPasscode = '';
  let usedZoomApi = false;
  let apiNotice: string | undefined;

  if (input.useZoomApi) {
    const token = await auth.currentUser?.getIdToken();
    if (!token) {
      throw new Error('Authentication required to create Zoom meeting.');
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
      }),
    });
    const json = (await apiRes.json().catch(() => ({}))) as {
      meetingNumber?: string;
      zoomUuid?: string;
      passcode?: string;
      error?: string;
      code?: string;
    };
    if (apiRes.ok && json.meetingNumber) {
      zoomMeetingNumber = json.meetingNumber;
      zoomUuid = json.zoomUuid || '';
      zoomPasscode = json.passcode || '';
      usedZoomApi = true;
    } else if (apiRes.status === 412 || json.code === 'failed-precondition') {
      if (!/^[0-9]{9,15}$/.test(zoomMeetingNumber || '')) {
        throw new Error(
          json.error ||
            'INTEGRATION_NOT_CONFIGURED: Configure Zoom Server-to-Server OAuth credentials or set a valid 9-15 digit Batch Zoom Meeting #.'
        );
      }
      apiNotice = json.error;
    } else {
      throw new Error(json.error || 'Failed to create Zoom meeting via API.');
    }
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
    status: input.startNow ? 'live' : 'scheduled',
    ...(targetStudentUids.length > 0 ? { targetStudentUids } : {}),
    allowedStudentUids,
    linkedParentUids,
    attendeeUids: [],
    recordingStatus: 'none',
    ...(input.startNow ? { startedAt: serverTimestamp() } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'live_sessions', id), session);

  const notifyTitle = input.startNow ? 'LIVE Zoom Sabak Started!' : 'New Live Zoom Class Scheduled';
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

  await updateDoc(doc(db, 'live_sessions', input.session.id), {
    status: 'completed',
    completedDurationMinutes: input.completedDurationMinutes ?? input.session.durationMinutes,
    recordingStatus:
      input.session.recordingStatus === 'completed' ? 'completed' : 'processing',
    endedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function syncZoomSessionRecordings(input: {
  session: MadrasaLiveSession;
  canPersistToFirestore: boolean;
}): Promise<{
  recordingStatus: 'none' | 'processing' | 'completed';
  recordingUrl: string;
  recordingFiles: NonNullable<MadrasaLiveSession['recordingFiles']>;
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
    recordingStatus?: 'none' | 'processing' | 'completed';
    recordingUrl?: string;
    recordingFiles?: NonNullable<MadrasaLiveSession['recordingFiles']>;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(json.error || 'Unable to sync recordings.');
  }

  const nextStatus = json.recordingStatus || 'none';
  const nextUrl = json.recordingUrl || '';
  const nextFiles = json.recordingFiles || [];

  if (input.canPersistToFirestore && (nextStatus === 'completed' || nextUrl)) {
    await updateDoc(doc(db, 'live_sessions', input.session.id), {
      recordingStatus: nextStatus,
      ...(nextUrl ? { recordingUrl: nextUrl } : {}),
      ...(nextFiles.length ? { recordingFiles: nextFiles } : {}),
      updatedAt: serverTimestamp(),
    });
  }

  return {
    recordingStatus: nextStatus,
    recordingUrl: nextUrl,
    recordingFiles: nextFiles,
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
    receiptNumber,
    verifiedByUid: admin.uid,
    ...(markVerified ? { verifiedAt: serverTimestamp() } : {}),
    paidAt: serverTimestamp(),
    notes: `Admin Demo Simulated Payment (${receiptNumber}) — Not a real Razorpay transaction.`,
    updatedAt: serverTimestamp(),
  });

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

