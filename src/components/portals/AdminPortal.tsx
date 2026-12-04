import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Award,
  BarChart3,
  Bell,
  BookMarked,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Copy,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileCheck,
  FileSpreadsheet,
  Film,
  Globe,
  GraduationCap,
  Headphones,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  Layers,
  Link2,
  Megaphone,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  Video,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../../firebase';
import {
  DEFAULT_SAFEGUARDING_POLICY,
  ProvisionedAccountEntry,
  adminCreateOrProvisionAccount,
  adminProvisionDemoEnvironment,
  adminReviewFeePayment,
  adminSendUserPasswordReset,
  adminSimulateDemoFeePayment,
  adminUpdateUserRole,
  admitStudentDirectlyByAdmin,
  attachSessionRecording,
  cancelLiveClassSession,
  computeEffectiveFeeStatus,
  createCustomFeeInvoice,
  createZoomLiveSession,
  downloadCsvReport,
  endZoomLiveSession,
  enrollStudentInBatch,
  exportFullBackupJson,
  formatSessionDateTime,
  generateMonthlyFeesForStudents,
  getDocTimestampMs,
  isSafeAcademyUrl,
  issueStudentCertificate,
  linkParentAndStudentFull,
  logAuditEvent,
  markAllNotificationsRead,
  markNotificationRead,
  parseZoomMeetingId,
  recordCashFeePayment,
  recordLoginActivity,
  registerLiveSessionForSmsReminder,
  reviewAdmissionApplication,
  sanitizeId,
  saveAcademyFeeSettings,
  seedAcademyInitialData,
  seedFreeLibraryCatalog,
  sendInAppNotification,
  sendManualClassSmsReminder,
  sendPendingFeeReminders,
  subscribeCollectionAll,
  subscribeFeeSettings,
  syncApprovedAdmissionsToUsers,
  syncOverdueFeeStatuses,
  syncZoomSessionRecordings,
  toggleSessionRecordingPublished,
  transferStudentBatch,
  uploadAcademyFile,
  uploadSessionRecordingBlob,
} from '../../services/madrasaService';
import {
  AcademyFeeSettings,
  AdminPermissions,
  AdmissionApplication,
  AttendanceRecord,
  AttendanceStatus,
  AudioLesson,
  AudioSubmission,
  AuditLogEntry,
  BOOTSTRAP_ADMIN_EMAIL,
  COURSE_PROGRAMS,
  CertificateRecord,
  CourseProgramCategory,
  DEFAULT_FEE_SETTINGS,
  DEMO_FEE_SCHEDULE,
  DemoEnvironmentRecord,
  ExamResult,
  ExpenseRecord,
  FeeRecord,
  GenderType,
  HomeworkAssignment,
  HomeworkSubmission,
  LibraryResource,
  LoginActivityEntry,
  MEETING_NUMBER_PATTERN,
  MadrasaAnnouncement,
  MadrasaBatch,
  MadrasaCourse,
  MadrasaExam,
  MadrasaLiveSession,
  MadrasaNotification,
  MadrasaSubject,
  MadrasaUser,
  RecordedLesson,
  SafeguardingPolicy,
  StudentProgressRecord,
  SupportMessage,
  TimetableEntry,
  UserRole,
  getFeeStatusLabel,
  isFeeSettledStatus,
} from '../../types/madrasa';
import { AudioPlayer } from '../AudioPlayer';
import { BookReaderModal } from '../BookReaderModal';
import { PWAInstallBanner } from '../PWAInstallBanner';
import { NavGroup, PortalShell } from '../PortalShell';
import { PrintableDocumentModal, PrintableDocPayload } from '../PrintableDocumentModal';
import { RecordedLecturePlayer } from '../RecordedLecturePlayer';
import { NotificationsPanel, ProfileSettingsPanel } from '../SharedAccountPanels';
import { ZoomLiveClassroom } from '../ZoomLiveClassroom';

interface AdminPortalProps {
  admin: MadrasaUser;
  firebaseUser: User;
  courses: MadrasaCourse[];
  policy: SafeguardingPolicy;
  onSignOut: () => void;
}

const DEFAULT_ADMIN_PERMS: AdminPermissions = {
  manageAdmissions: true,
  manageUsers: true,
  manageAcademics: true,
  manageFees: true,
  manageReports: true,
  manageSettings: true,
};

function isSafeHttpsUrl(url?: string): boolean {
  return isSafeAcademyUrl(url);
}

interface IntegrationStatusPayload {
  zoomConfigured: boolean;
  zoomKeyPresent: boolean;
  zoomSecretPresent: boolean;
  missingZoomSdkVars?: string[];
  zoomApiConfigured?: boolean;
  zoomS2SAccountPresent?: boolean;
  zoomS2SClientIdPresent?: boolean;
  zoomS2SClientSecretPresent?: boolean;
  missingZoomApiVars?: string[];
  zoomWebhookConfigured?: boolean;
  smsConfigured?: boolean;
  smsProvider?: string;
  razorpayConfigured: boolean;
  razorpayKeyPresent: boolean;
  razorpaySecretPresent: boolean;
  missingRazorpayVars?: string[];
  runtimeMode?: string;
}

export function AdminPortal({
  admin,
  firebaseUser,
  courses,
  policy,
  onSignOut,
}: AdminPortalProps) {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [toast, setToast] = useState('');

  // Centralized Real-Time Collections
  const [users, setUsers] = useState<MadrasaUser[]>([]);
  const [admissions, setAdmissions] = useState<AdmissionApplication[]>([]);
  const [subjects, setSubjects] = useState<MadrasaSubject[]>([]);
  const [batches, setBatches] = useState<MadrasaBatch[]>([]);
  const [timetables, setTimetables] = useState<TimetableEntry[]>([]);
  const [liveSessions, setLiveSessions] = useState<MadrasaLiveSession[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [audioLessons, setAudioLessons] = useState<AudioLesson[]>([]);
  const [audioSubmissions, setAudioSubmissions] = useState<AudioSubmission[]>([]);
  const [recordedLessons, setRecordedLessons] = useState<RecordedLesson[]>([]);
  const [homework, setHomework] = useState<HomeworkAssignment[]>([]);
  const [hwSubmissions, setHwSubmissions] = useState<HomeworkSubmission[]>([]);
  const [exams, setExams] = useState<MadrasaExam[]>([]);
  const [examResults, setExamResults] = useState<ExamResult[]>([]);
  const [progressRecords, setProgressRecords] = useState<StudentProgressRecord[]>([]);
  const [feeRecords, setFeeRecords] = useState<FeeRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [notifications, setNotifications] = useState<MadrasaNotification[]>([]);
  const [announcements, setAnnouncements] = useState<MadrasaAnnouncement[]>([]);
  const [library, setLibrary] = useState<LibraryResource[]>([]);
  const [certificates, setCertificates] = useState<CertificateRecord[]>([]);
  const [tickets, setTickets] = useState<SupportMessage[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loginActivity, setLoginActivity] = useState<LoginActivityEntry[]>([]);

  const [printableDoc, setPrintableDoc] = useState<PrintableDocPayload | null>(null);
  const [readingBook, setReadingBook] = useState<LibraryResource | null>(null);
  const [activeZoomSession, setActiveZoomSession] = useState<MadrasaLiveSession | null>(null);
  const autoSeededLibRef = useRef(false);
  const lastAdmSyncSigRef = useRef('');

  // Admissions Review State
  const [admFilter, setAdmFilter] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'cancelled' | 'correction_requested'>('all');
  const [admBatchSelection, setAdmBatchSelection] = useState<Record<string, string>>({});
  const [admNotesMap, setAdmNotesMap] = useState<Record<string, string>>({});
  const [reviewingAdmId, setReviewingAdmId] = useState<string | null>(null);
  const [openedAdmission, setOpenedAdmission] = useState<AdmissionApplication | null>(null);
  const [failedPhotoMap, setFailedPhotoMap] = useState<Record<string, boolean>>({});
  const [failedDocMap, setFailedDocMap] = useState<Record<string, boolean>>({});

  // Fee Settings & Dedicated Fee Management State
  const [feeSettings, setFeeSettings] = useState<AcademyFeeSettings>(DEFAULT_FEE_SETTINGS);
  const [feeSettingsDraft, setFeeSettingsDraft] = useState<AcademyFeeSettings>(DEFAULT_FEE_SETTINGS);
  const [savingFeeSettings, setSavingFeeSettings] = useState(false);
  const [includeBooksInBatch, setIncludeBooksInBatch] = useState(false);
  const [includeAdditionalInBatch, setIncludeAdditionalInBatch] = useState(false);
  const [syncingOverdue, setSyncingOverdue] = useState(false);
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'paid' | 'pending' | 'overdue'>('all');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerModalStudent, setLedgerModalStudent] = useState<MadrasaUser | null>(null);
  const [ledgerQuickFeeType, setLedgerQuickFeeType] = useState<FeeRecord['feeType']>('books');
  const [ledgerQuickAmount, setLedgerQuickAmount] = useState(300);
  const [ledgerQuickDiscount, setLedgerQuickDiscount] = useState(0);
  const [ledgerQuickLabel, setLedgerQuickLabel] = useState(new Date().toISOString().slice(0, 7));
  const [ledgerQuickDueDate, setLedgerQuickDueDate] = useState(
    `${new Date().toISOString().slice(0, 7)}-05`
  );
  const [ledgerQuickNotes, setLedgerQuickNotes] = useState('');
  const [ledgerQuickBusy, setLedgerQuickBusy] = useState(false);

  // Provision User / Link Parent-Student Forms
  const [provisionedAccounts, setProvisionedAccounts] = useState<ProvisionedAccountEntry[]>([]);
  const [provEmail, setProvEmail] = useState('');
  const [provName, setProvName] = useState('');
  const [provGender, setProvGender] = useState<GenderType>('male');
  const [provRole, setProvRole] = useState<UserRole>('male_student');
  const [provPhone, setProvPhone] = useState('');
  const [provCourseId, setProvCourseId] = useState('');
  const [provPassword, setProvPassword] = useState('');
  const [provBusy, setProvBusy] = useState(false);

  const [linkParentUid, setLinkParentUid] = useState('');
  const [linkStudentUid, setLinkStudentUid] = useState('');
  const [studentGenderFilter, setStudentGenderFilter] = useState<'all' | 'male' | 'female'>('all');

  // Batch Creation Form
  const [batchName, setBatchName] = useState('');
  const [batchCourseId, setBatchCourseId] = useState('');
  const [batchTeacherUid, setBatchTeacherUid] = useState('');
  const [batchStudentGroup, setBatchStudentGroup] = useState<'male' | 'female' | 'mixed'>('male');
  const [batchTiming, setBatchTiming] = useState('Mon–Fri · 6:00 PM IST');
  const [batchLang, setBatchLang] = useState('English / Urdu');
  const [batchZoomNo, setBatchZoomNo] = useState('');
  const [enrollBatchId, setEnrollBatchId] = useState('');
  const [enrollStudentUid, setEnrollStudentUid] = useState('');
  const [txStudentUid, setTxStudentUid] = useState('');
  const [txNewBatchId, setTxNewBatchId] = useState('');
  const [txBusy, setTxBusy] = useState(false);

  // Direct Student Admission Form State
  const [dirAdmName, setDirAdmName] = useState('');
  const [dirAdmArabic, setDirAdmArabic] = useState('');
  const [dirAdmEmail, setDirAdmEmail] = useState('');
  const [dirAdmPhone, setDirAdmPhone] = useState('');
  const [dirAdmGender, setDirAdmGender] = useState<GenderType>('male');
  const [dirAdmCourseId, setDirAdmCourseId] = useState('');
  const [dirAdmBatchId, setDirAdmBatchId] = useState('');
  const [dirAdmParentUid, setDirAdmParentUid] = useState('');
  const [dirAdmPassword, setDirAdmPassword] = useState('');
  const [dirAdmBusy, setDirAdmBusy] = useState(false);

  // Course & Subject Creation Forms
  const [courseTitle, setCourseTitle] = useState('');
  const [courseArabic, setCourseArabic] = useState('');
  const [courseCategory, setCourseCategory] = useState<CourseProgramCategory>('Noorani Qaida');
  const [courseDesc, setCourseDesc] = useState('');
  const [courseMonths, setCourseMonths] = useState(6);
  const [courseLessons, setCourseLessons] = useState(30);
  const [courseMonthlyFee, setCourseMonthlyFee] = useState(1500);
  const [courseAdmFee, setCourseAdmFee] = useState(500);

  const [subCourseId, setSubCourseId] = useState('');
  const [subName, setSubName] = useState('');
  const [subArabic, setSubArabic] = useState('');
  const [subLessons, setSubLessons] = useState(20);

  // Timetable & Live Session Forms
  const [ttBatchId, setTtBatchId] = useState('');
  const [ttDay, setTtDay] = useState<TimetableEntry['dayOfWeek']>('Mon');
  const [ttStart, setTtStart] = useState('18:00');
  const [ttEnd, setTtEnd] = useState('18:45');
  const [ttSubject, setTtSubject] = useState('Quran & Tajweed');

  const [sessBatchId, setSessBatchId] = useState('');
  const [sessSubjectName, setSessSubjectName] = useState('');
  const [sessTitle, setSessTitle] = useState('');
  const [sessDate, setSessDate] = useState(new Date().toISOString().slice(0, 10));
  const [sessTime, setSessTime] = useState('18:00');
  const [sessDur, setSessDur] = useState(45);
  const [sessMeetingUrl, setSessMeetingUrl] = useState('');
  const [sessPasscode, setSessPasscode] = useState('');
  const [adminReuseBatchRoom, setAdminReuseBatchRoom] = useState(false);
  const [creatingAdminSession, setCreatingAdminSession] = useState(false);
  const [adminSessionSyncId, setAdminSessionSyncId] = useState<string | null>(null);
  const [adminSessionBusyId, setAdminSessionBusyId] = useState<string | null>(null);
  const [adminSendingSmsId, setAdminSendingSmsId] = useState<string | null>(null);
  const [adminPreviewRecordingSession, setAdminPreviewRecordingSession] = useState<MadrasaLiveSession | null>(null);
  const [adminUploadingRecId, setAdminUploadingRecId] = useState<string | null>(null);
  const [adminUploadingRecProgress, setAdminUploadingRecProgress] = useState(0);
  const [adminTogglingRecId, setAdminTogglingRecId] = useState<string | null>(null);
  const [adminSmsBannerDismissed, setAdminSmsBannerDismissed] = useState(() => {
    try {
      return localStorage.getItem('dqa_hide_admin_sms_warning') === '1';
    } catch {
      return false;
    }
  });
  const adminSmsSyncedSigRef = useRef<string>('');

  // Monthly Fee Generation, Reports Month, Custom Invoice & Reminders
  const [billingMonth, setBillingMonth] = useState(new Date().toISOString().slice(0, 7));
  const [reportMonth, setReportMonth] = useState(new Date().toISOString().slice(0, 7));
  const [feeDueDate, setFeeDueDate] = useState(
    `${new Date().toISOString().slice(0, 7)}-05`
  );
  const [feeDiscount, setFeeDiscount] = useState(0);
  const [feeStatusFilter, setFeeStatusFilter] = useState<
    'all' | 'pending' | 'payment_initiated' | 'paid' | 'verified' | 'rejected' | 'refunded'
  >('all');
  const [custFeeStudentUid, setCustFeeStudentUid] = useState('');
  const [custFeeType, setCustFeeType] = useState<FeeRecord['feeType']>('monthly');
  const [custFeeMonth, setCustFeeMonth] = useState(new Date().toISOString().slice(0, 7));
  const [custFeeAmount, setCustFeeAmount] = useState(1500);
  const [custFeeDiscount, setCustFeeDiscount] = useState(0);
  const [custFeeDueDate, setCustFeeDueDate] = useState(
    new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10)
  );
  const [custFeeNotes, setCustFeeNotes] = useState('');
  const [custFeeBusy, setCustFeeBusy] = useState(false);
  const [reminderBusy, setReminderBusy] = useState(false);

  // Demo Test Environment, Fee Review & Password Reset States
  const [demoEnv, setDemoEnv] = useState<DemoEnvironmentRecord | null>(null);
  const [demoAutoApprove, setDemoAutoApprove] = useState(true);
  const [demoBusy, setDemoBusy] = useState(false);
  const [approvingAllDemo, setApprovingAllDemo] = useState(false);
  const [copiedDemoField, setCopiedDemoField] = useState('');
  const [feeActionBusyId, setFeeActionBusyId] = useState<string | null>(null);
  const [feeReviewNoteMap, setFeeReviewNoteMap] = useState<Record<string, string>>({});
  const [resettingEmail, setResettingEmail] = useState<string | null>(null);

  // Expense Form
  const [expTitle, setExpTitle] = useState('');
  const [expCat, setExpCat] = useState<ExpenseRecord['category']>('Teacher Honorarium');
  const [expAmount, setExpAmount] = useState(0);
  const [expDate, setExpDate] = useState(new Date().toISOString().slice(0, 10));
  const [expNotes, setExpNotes] = useState('');

  // Certificates, Library, Announcements, Notices, Support
  const [certStudentUid, setCertStudentUid] = useState('');
  const [certCourseId, setCertCourseId] = useState('');
  const [certGrade, setCertGrade] = useState('A+ (Mumtaz)');
  const [certDate, setCertDate] = useState(new Date().toISOString().slice(0, 10));

  const [libTitle, setLibTitle] = useState('');
  const [libCourseId, setLibCourseId] = useState('');
  const [libAuthor, setLibAuthor] = useState('Darul Quran Curriculum Board');
  const [libFile, setLibFile] = useState<File | null>(null);
  const [uploadingLib, setUploadingLib] = useState(false);

  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annAudience, setAnnAudience] = useState<MadrasaAnnouncement['targetAudience']>('all');
  const [annPriority, setAnnPriority] = useState<'normal' | 'urgent'>('normal');

  const [notifTargetUid, setNotifTargetUid] = useState('');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMsg, setNotifMsg] = useState('');

  const [ticketReplyMap, setTicketReplyMap] = useState<Record<string, string>>({});

  // Website Content & Safeguarding Policy Form
  const [policyDraft, setPolicyDraft] = useState<SafeguardingPolicy>(policy);

  // Admin Delegation & Role Fix Form
  const [delegateUid, setDelegateUid] = useState('');
  const [roleFixUid, setRoleFixUid] = useState('');
  const [roleFixValue, setRoleFixValue] = useState<UserRole>('male_student');
  const [roleFixBusy, setRoleFixBusy] = useState(false);
  const [updatingRoleUid, setUpdatingRoleUid] = useState<string | null>(null);

  // Server Integration Readiness (booleans only from /api/integrations/status)
  const [integrationStatus, setIntegrationStatus] = useState<IntegrationStatusPayload | null>(null);
  const [checkingIntegrations, setCheckingIntegrations] = useState(false);

  const refreshIntegrationStatus = async () => {
    setCheckingIntegrations(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch('/api/integrations/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as IntegrationStatusPayload;
        setIntegrationStatus(data);
      }
    } catch {
      setIntegrationStatus(null);
    } finally {
      setCheckingIntegrations(false);
    }
  };

  useEffect(() => {
    setPolicyDraft(policy);
  }, [policy]);

  useEffect(() => {
    if (activeTab === 'integrations') {
      void refreshIntegrationStatus();
    }
  }, [activeTab]);

  useEffect(() => {
    void recordLoginActivity(admin);
    const unsubs = [
      subscribeCollectionAll<MadrasaUser>('users', setUsers),
      subscribeCollectionAll<AdmissionApplication>('admissions', setAdmissions),
      subscribeCollectionAll<MadrasaSubject>('subjects', setSubjects),
      subscribeCollectionAll<MadrasaBatch>('batches', setBatches),
      subscribeCollectionAll<TimetableEntry>('timetables', setTimetables),
      subscribeCollectionAll<MadrasaLiveSession>('live_sessions', setLiveSessions),
      subscribeCollectionAll<AttendanceRecord>('attendance', setAttendance),
      subscribeCollectionAll<AudioLesson>('audio_lessons', setAudioLessons),
      subscribeCollectionAll<AudioSubmission>('audio_submissions', setAudioSubmissions),
      subscribeCollectionAll<RecordedLesson>('recorded_lessons', setRecordedLessons),
      subscribeCollectionAll<HomeworkAssignment>('homework', setHomework),
      subscribeCollectionAll<HomeworkSubmission>('homework_submissions', setHwSubmissions),
      subscribeCollectionAll<MadrasaExam>('exams', setExams),
      subscribeCollectionAll<ExamResult>('exam_results', setExamResults),
      subscribeCollectionAll<StudentProgressRecord>('student_progress', setProgressRecords),
      subscribeCollectionAll<FeeRecord>('fee_records', setFeeRecords),
      subscribeCollectionAll<ExpenseRecord>('expenses', setExpenses),
      subscribeCollectionAll<MadrasaNotification>('notifications', setNotifications),
      subscribeCollectionAll<MadrasaAnnouncement>('announcements', setAnnouncements),
      subscribeCollectionAll<LibraryResource>('library_resources', setLibrary),
      subscribeCollectionAll<CertificateRecord>('certificates', setCertificates),
      subscribeCollectionAll<SupportMessage>('support_tickets', setTickets),
      subscribeCollectionAll<AuditLogEntry>('audit_logs', setAuditLogs),
      subscribeCollectionAll<LoginActivityEntry>('login_activity', setLoginActivity),
      subscribeCollectionAll<ProvisionedAccountEntry>('provisioned_accounts', setProvisionedAccounts),
      subscribeFeeSettings((settings) => {
        setFeeSettings(settings);
        setFeeSettingsDraft(settings);
      }),
      onSnapshot(
        doc(db, 'demo_test_credentials', 'default_demo'),
        (snap) => setDemoEnv(snap.exists() ? (snap.data() as DemoEnvironmentRecord) : null),
        () => setDemoEnv(null)
      ),
    ];
    return () => unsubs.forEach((u) => u());
  }, [admin.uid]);

  useEffect(() => {
    const day = String(Math.min(28, Math.max(1, feeSettings.monthlyBillingDay || 5))).padStart(2, '0');
    if (/^\d{4}-\d{2}$/.test(billingMonth)) {
      setFeeDueDate(`${billingMonth}-${day}`);
    }
  }, [billingMonth, feeSettings.monthlyBillingDay]);

  useEffect(() => {
    if (activeTab === 'teachers') {
      setProvRole('male_teacher');
      setProvGender('male');
    } else if (activeTab === 'parents') {
      setProvRole('parent');
    } else if (activeTab === 'students') {
      setProvRole('male_student');
      setProvGender('male');
    }
  }, [activeTab]);

  useEffect(() => {
    if (courses.length > 0) {
      if (!provCourseId) setProvCourseId(courses[0].id);
      if (!batchCourseId) setBatchCourseId(courses[0].id);
      if (!subCourseId) setSubCourseId(courses[0].id);
      if (!certCourseId) setCertCourseId(courses[0].id);
      if (!libCourseId) setLibCourseId(courses[0].id);
    }
  }, [courses]);

  useEffect(() => {
    if (courses.length > 0 && library.length === 0 && !autoSeededLibRef.current) {
      autoSeededLibRef.current = true;
      void seedFreeLibraryCatalog(admin).catch(() => {});
    }
  }, [courses.length, library.length, admin]);

  useEffect(() => {
    const approvedCount = admissions.filter((a) => a.status === 'approved').length;
    if (approvedCount === 0 || users.length === 0) return;
    const sig = `${approvedCount}-${users.length}-${batches.length}-${feeRecords.length}`;
    if (lastAdmSyncSigRef.current === sig) return;
    lastAdmSyncSigRef.current = sig;
    void syncApprovedAdmissionsToUsers({ admissions, users, batches, feeRecords }).catch(() => {});
  }, [admissions, users, batches, feeRecords]);

  useEffect(() => {
    const scheduled = liveSessions.filter((s) => s.status === 'scheduled');
    if (scheduled.length === 0 || users.length === 0) return;
    const sig = `${scheduled.map((s) => `${s.id}:${s.scheduledDate}:${s.scheduledTime}:${s.reminderSent30Min}`).join('|')}::${users.length}`;
    if (adminSmsSyncedSigRef.current === sig) return;
    adminSmsSyncedSigRef.current = sig;
    void (async () => {
      for (const s of scheduled) {
        const res = await registerLiveSessionForSmsReminder(s, users);
        if (res?.reminderSent30Min && !s.reminderSent30Min) {
          await updateDoc(doc(db, 'live_sessions', s.id), {
            reminderSent30Min: true,
            ...(res.reminderSentAt ? { reminderSentAt: res.reminderSentAt } : {}),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }
    })();
  }, [liveSessions, users]);

  const students = useMemo(
    () => users.filter((u) => u.role === 'male_student' || u.role === 'female_student'),
    [users]
  );
  const teachers = useMemo(
    () => users.filter((u) => u.role === 'male_teacher' || u.role === 'female_teacher'),
    [users]
  );
  const parents = useMemo(() => users.filter((u) => u.role === 'parent'), [users]);

  const sortedAdmissions = useMemo(
    () =>
      [...admissions].sort(
        (a, b) => getDocTimestampMs(b.createdAt, b.id) - getDocTimestampMs(a.createdAt, a.id)
      ),
    [admissions]
  );

  const adminNotifications = useMemo(
    () =>
      [...notifications]
        .filter(
          (n) =>
            n.targetUid === admin.uid ||
            n.targetUid === 'admin-admissions' ||
            n.targetUid === 'admin-fees' ||
            n.targetUid === 'all-admins'
        )
        .sort(
          (a, b) => getDocTimestampMs(b.createdAt, b.id) - getDocTimestampMs(a.createdAt, a.id)
        ),
    [notifications, admin.uid]
  );

  const unreadAdminNotifications = useMemo(
    () => adminNotifications.filter((n) => !n.isRead),
    [adminNotifications]
  );

  const unreadAdmissionNotifications = useMemo(
    () => unreadAdminNotifications.filter((n) => n.category === 'admission'),
    [unreadAdminNotifications]
  );

  const pendingAdmissionsCount = admissions.filter((a) => a.status === 'pending').length;
  const pendingTeachersCount = teachers.filter((t) => t.approvalStatus === 'pending').length;
  const openTicketsCount = tickets.filter((t) => t.status === 'open').length;

  const collectedFeesTotal = useMemo(
    () => feeRecords.reduce((s, f) => s + (f.paidAmountInr || 0), 0),
    [feeRecords]
  );
  const pendingFeesTotal = useMemo(
    () =>
      feeRecords
        .filter((f) => !isFeeSettledStatus(f.status) && f.status !== 'refunded')
        .reduce((s, f) => s + Math.max(0, f.totalAmountInr - (f.paidAmountInr || 0)), 0),
    [feeRecords]
  );
  const monthlyCollectionTotal = useMemo(
    () =>
      feeRecords
        .filter((f) => f.billingMonth === billingMonth)
        .reduce((s, f) => s + (f.paidAmountInr || 0), 0),
    [feeRecords, billingMonth]
  );
  const totalExpenses = useMemo(
    () => expenses.reduce((s, e) => s + (e.amountInr || 0), 0),
    [expenses]
  );
  const overallAttendancePct = useMemo(() => {
    if (attendance.length === 0) return 0;
    const p = attendance.filter((a) => a.status === 'present' || a.status === 'late').length;
    return Math.round((p / attendance.length) * 100);
  }, [attendance]);

  const notifyToast = (msg: string) => {
    setToast(msg);
  };

  // All 35 Admin Sidebar Items
  const navGroups: NavGroup[] = [
    {
      groupLabel: 'Executive Overview',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
        { id: 'admissions', label: 'Admissions', icon: <UserPlus className="w-4 h-4" />, badgeCount: pendingAdmissionsCount },
        { id: 'admission-apps', label: 'Admission Applications', icon: <FileCheck className="w-4 h-4" /> },
        { id: 'admission-fees', label: 'Admission Fees', icon: <Wallet className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: 'People & Batches',
      items: [
        { id: 'students', label: 'Students', icon: <Users className="w-4 h-4" /> },
        { id: 'parents', label: 'Parents', icon: <UserCheck className="w-4 h-4" /> },
        { id: 'teachers', label: 'Teachers', icon: <GraduationCap className="w-4 h-4" />, badgeCount: pendingTeachersCount },
        { id: 'batches', label: 'Classes / Batches', icon: <Layers className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: 'Curriculum & Teaching',
      items: [
        { id: 'courses', label: 'Courses', icon: <BookOpen className="w-4 h-4" /> },
        { id: 'subjects', label: 'Subjects', icon: <BookMarked className="w-4 h-4" /> },
        { id: 'timetable', label: 'Timetable', icon: <Calendar className="w-4 h-4" /> },
        { id: 'live-classes', label: 'Live Classes', icon: <Video className="w-4 h-4" /> },
        { id: 'audio-lessons', label: 'Audio Lessons', icon: <Headphones className="w-4 h-4" /> },
        { id: 'recorded-lessons', label: 'Recorded Lessons', icon: <Film className="w-4 h-4" /> },
        { id: 'homework', label: 'Homework', icon: <ClipboardList className="w-4 h-4" /> },
        { id: 'attendance', label: 'Attendance', icon: <ClipboardCheck className="w-4 h-4" /> },
        { id: 'student-progress', label: 'Student Progress', icon: <TrendingUp className="w-4 h-4" /> },
        { id: 'exams', label: 'Exams & Results', icon: <FileSpreadsheet className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: 'Finance & Reports',
      items: [
        { id: 'fee-management', label: 'Fee Management', icon: <Wallet className="w-4 h-4" /> },
        { id: 'monthly-fees', label: 'Monthly Fees', icon: <CreditCard className="w-4 h-4" /> },
        { id: 'payments', label: 'Payments', icon: <Receipt className="w-4 h-4" /> },
        { id: 'expenses', label: 'Expenses', icon: <Wallet className="w-4 h-4" /> },
        { id: 'fee-reports', label: 'Fee Reports', icon: <BarChart3 className="w-4 h-4" /> },
        { id: 'teacher-reports', label: 'Teacher Reports', icon: <BarChart3 className="w-4 h-4" /> },
        { id: 'student-reports', label: 'Student Reports', icon: <BarChart3 className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: 'Content & Governance',
      items: [
        { id: 'certificates', label: 'Certificates', icon: <Award className="w-4 h-4" /> },
        { id: 'library', label: 'Books Library', icon: <BookOpen className="w-4 h-4" /> },
        {
          id: 'notifications',
          label: 'Notifications',
          icon: <Bell className="w-4 h-4" />,
          badgeCount: unreadAdminNotifications.length,
        },
        { id: 'announcements', label: 'Announcements', icon: <Megaphone className="w-4 h-4" /> },
        { id: 'support-tickets', label: 'Support Tickets', icon: <HelpCircle className="w-4 h-4" />, badgeCount: openTicketsCount },
        { id: 'website-content', label: 'Website Content', icon: <Globe className="w-4 h-4" /> },
        { id: 'roles-permissions', label: 'Roles & Permissions', icon: <ShieldCheck className="w-4 h-4" /> },
        { id: 'audit-logs', label: 'Audit Logs', icon: <ShieldAlert className="w-4 h-4" /> },
        { id: 'integrations', label: 'Integrations', icon: <KeyRound className="w-4 h-4" /> },
        { id: 'backup-export', label: 'Backup & Export', icon: <Database className="w-4 h-4" /> },
        { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
      ],
    },
  ];

  // ---------------- HANDLERS ----------------

  const getSuggestedBatchForAdmission = (adm: AdmissionApplication): MadrasaBatch | null => {
    const eligible = batches.filter(
      (b) =>
        b.status === 'active' &&
        (!policy.enforceGenderSeparation ||
          b.studentGenderGroup === 'mixed' ||
          b.studentGenderGroup === adm.gender)
    );
    return (
      eligible.find((b) => b.courseId === adm.courseId) ||
      eligible[0] ||
      null
    );
  };

  const handleReviewAdmission = async (
    adm: AdmissionApplication,
    decision: 'approved' | 'rejected' | 'cancelled' | 'correction_requested'
  ) => {
    setReviewingAdmId(adm.id);
    try {
      const selectedBatchId =
        admBatchSelection[adm.id] ?? getSuggestedBatchForAdmission(adm)?.id ?? '';
      const batch = batches.find((b) => b.id === selectedBatchId) || null;
      if (decision === 'approved' && batch && policy.enforceGenderSeparation) {
        if (batch.studentGenderGroup !== 'mixed' && batch.studentGenderGroup !== adm.gender) {
          notifyToast(
            `Gender safeguarding error: Cannot assign a ${adm.gender} student to a ${batch.studentGenderGroup} batch.`
          );
          setReviewingAdmId(null);
          return;
        }
      }
      const res = await reviewAdmissionApplication({
        admin,
        admission: adm,
        decision,
        adminNotes: admNotesMap[adm.id] || '',
        batch,
        existingUsers: users,
      });
      notifyToast(
        decision === 'approved'
          ? `Approved ${adm.applicationNumber}. Student ID: ${res.studentCode}`
          : `Updated ${adm.applicationNumber} -> ${decision.replace('_', ' ')}`
      );
      if (openedAdmission?.id === adm.id) {
        setOpenedAdmission(null);
      }
      for (const n of unreadAdmissionNotifications) {
        if (n.message.includes(adm.applicationNumber)) {
          void markNotificationRead(n.id).catch(() => {});
        }
      }
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Unable to review application.');
    } finally {
      setReviewingAdmId(null);
    }
  };

  useEffect(() => {
    if (!openedAdmission) return;
    const admId = openedAdmission.id;
    let cancelled = false;

    const probeIfLocalUpload = async (url: string | undefined, kind: 'photo' | 'doc') => {
      if (!url || !url.startsWith('/api/uploads/')) return;
      try {
        const res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
        if (!cancelled && !res.ok) {
          if (kind === 'photo') {
            setFailedPhotoMap((prev) => (prev[admId] ? prev : { ...prev, [admId]: true }));
          } else {
            setFailedDocMap((prev) => (prev[admId] ? prev : { ...prev, [admId]: true }));
          }
        }
      } catch {
        // ignore offline check errors
      }
    };

    void probeIfLocalUpload(openedAdmission.photoUrl, 'photo');
    void probeIfLocalUpload(openedAdmission.documentUrl, 'doc');

    return () => {
      cancelled = true;
    };
  }, [openedAdmission?.id, openedAdmission?.photoUrl, openedAdmission?.documentUrl]);

  const handleProvisionAccount = async (e: FormEvent) => {
    e.preventDefault();
    const emailLower = provEmail.trim().toLowerCase();
    if (!emailLower) return;
    if (provPassword.trim() && provPassword.trim().length < 6) {
      notifyToast('Password must be at least 6 characters (or leave blank for Google Sign-In pre-provisioning).');
      return;
    }
    setProvBusy(true);
    try {
      const res = await adminCreateOrProvisionAccount({
        admin,
        email: emailLower,
        displayName: provName.trim(),
        gender: provGender,
        role: provRole,
        phone: provPhone.trim(),
        currentCourseId: provCourseId,
        password: provPassword.trim() || undefined,
        existingUsers: users,
      });
      setProvEmail('');
      setProvName('');
      setProvPhone('');
      setProvPassword('');
      notifyToast(res.message);
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Unable to provision account.');
    } finally {
      setProvBusy(false);
    }
  };

  const handleLinkParentAndStudent = async (e: FormEvent) => {
    e.preventDefault();
    if (!linkParentUid || !linkStudentUid) return;
    try {
      const parentObj = parents.find((p) => p.uid === linkParentUid);
      await linkParentAndStudentFull({
        admin,
        parentUid: linkParentUid,
        parentName: parentObj?.displayName,
        studentUid: linkStudentUid,
      });
      notifyToast('Parent and Student accounts linked across fees, attendance, progress, batches, live sessions, and records.');
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Unable to link parent and student.');
    }
  };

  const handleTeacherApproval = async (t: MadrasaUser, status: 'approved' | 'deactivated') => {
    try {
      await updateDoc(doc(db, 'users', t.uid), {
        approvalStatus: status,
        isActive: status === 'approved',
        updatedAt: serverTimestamp(),
      });
      await sendInAppNotification({
        targetUid: t.uid,
        title: status === 'approved' ? 'Teacher Account Approved' : 'Account Deactivated',
        message:
          status === 'approved'
            ? 'Your Ustad/Ustadha Teacher Portal is now active.'
            : 'Your account has been deactivated by Academy Administration.',
        category: 'announcement',
      });
      await logAuditEvent({
        actorUid: admin.uid,
        actorEmail: admin.email,
        actorRole: admin.role,
        action: `TEACHER_${status.toUpperCase()}`,
        targetType: 'users',
        targetId: t.uid,
        summary: `${t.displayName} marked ${status}`,
      });
      notifyToast(`Teacher ${t.displayName} marked ${status}.`);
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Unable to update teacher approval.');
    }
  };

  const handleToggleUserActive = async (u: MadrasaUser) => {
    const nextActive = !u.isActive;
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        isActive: nextActive,
        approvalStatus: nextActive ? 'approved' : 'deactivated',
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        actorUid: admin.uid,
        actorEmail: admin.email,
        actorRole: admin.role,
        action: nextActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
        targetType: 'users',
        targetId: u.uid,
        summary: `${u.displayName} set active=${nextActive}`,
      });
      notifyToast(`${u.displayName} ${nextActive ? 'activated' : 'deactivated'}.`);
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Unable to update user status.');
    }
  };

  const handleCreateBatch = async (e: FormEvent) => {
    e.preventDefault();
    const course = courses.find((c) => c.id === batchCourseId) || courses[0];
    const teacher = teachers.find((t) => t.uid === batchTeacherUid);
    if (!course || !teacher) {
      notifyToast('Select both a course and an approved teacher.');
      return;
    }
    const trimmedZoom = batchZoomNo.trim();
    const parsedZoom = trimmedZoom ? parseZoomMeetingId(trimmedZoom) : '';
    const finalZoomNo = trimmedZoom
      ? parsedZoom
      : String(Math.floor(80000000000 + Math.random() * 19999999999));
    if (trimmedZoom && !MEETING_NUMBER_PATTERN.test(finalZoomNo)) {
      notifyToast('Zoom Meeting Number must be 9 to 15 digits (or paste a Zoom link, or leave blank to auto-generate).');
      return;
    }
    if (policy.enforceGenderSeparation && batchStudentGroup !== 'mixed' && teacher.gender !== batchStudentGroup) {
      notifyToast(
        `Safeguarding policy requires a ${batchStudentGroup} teacher for a ${batchStudentGroup}-only batch.`
      );
      return;
    }
    try {
      const id = sanitizeId(`batch-${course.id.slice(0, 12)}-${Date.now()}`);
      await setDoc(doc(db, 'batches', id), {
        id,
        name: batchName.trim(),
        courseId: course.id,
        courseTitle: course.title,
        teacherUid: teacher.uid,
        teacherName: teacher.displayName,
        teacherGender: teacher.gender,
        studentGenderGroup: batchStudentGroup,
        timingLabel: batchTiming.trim(),
        language: batchLang.trim(),
        zoomMeetingNumber: finalZoomNo,
        studentUids: [],
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        actorUid: admin.uid,
        actorEmail: admin.email,
        actorRole: admin.role,
        action: 'CREATE_BATCH',
        targetType: 'batches',
        targetId: id,
        summary: `Created batch ${batchName} (${batchStudentGroup}) with ${teacher.displayName}`,
      });
      setBatchName('');
      setBatchZoomNo('');
      notifyToast(`Batch "${batchName}" created.`);
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Unable to create batch.');
    }
  };

  const handleEnrollStudentInBatch = async (e: FormEvent) => {
    e.preventDefault();
    const batch = batches.find((b) => b.id === enrollBatchId);
    const stu = students.find((s) => s.uid === enrollStudentUid);
    if (!batch || !stu) return;
    if (policy.enforceGenderSeparation && batch.studentGenderGroup !== 'mixed' && stu.gender !== batch.studentGenderGroup) {
      notifyToast(`Cannot assign ${stu.gender} student to ${batch.studentGenderGroup} batch.`);
      return;
    }
    try {
      await enrollStudentInBatch({ admin, batch, student: stu });
      notifyToast(`Assigned ${stu.displayName} to ${batch.name} (${batch.teacherName}).`);
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Unable to assign student to batch.');
    }
  };

  const handleCreateCourse = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const id = sanitizeId(courseTitle);
      await setDoc(doc(db, 'courses', id), {
        id,
        title: courseTitle.trim(),
        arabicTitle: courseArabic.trim(),
        category: courseCategory,
        description: courseDesc.trim(),
        level: 'Structured Program',
        durationMonths: courseMonths,
        totalLessons: courseLessons,
        monthlyFeeInr: courseMonthlyFee,
        admissionFeeInr: courseAdmFee,
        gradingCriteria: 'Tajweed & Accuracy (50%), Attendance (25%), Exam (25%)',
        syllabusTopics: [courseCategory, 'Guided Sabak & Revision', 'Final Oral Assessment'],
        coverImage: '/src/assets/images/course_quran_tajweed_1795889735787.jpg',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCourseTitle('');
      setCourseArabic('');
      setCourseDesc('');
      notifyToast(`Course "${courseTitle}" saved.`);
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Unable to publish course.');
    }
  };

  const handleSavePolicy = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await setDoc(doc(db, 'system_settings', 'safeguarding'), {
        ...DEFAULT_SAFEGUARDING_POLICY,
        ...policyDraft,
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        actorUid: admin.uid,
        actorEmail: admin.email,
        actorRole: admin.role,
        action: 'UPDATE_SYSTEM_POLICY',
        targetType: 'system_settings',
        targetId: 'safeguarding',
        summary: 'Updated Academy Safeguarding Policy & Website Content',
      });
      notifyToast('Academy Settings & Website Content saved.');
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Unable to save academy settings.');
    }
  };

  const handleGrantAdminRole = async (e: FormEvent) => {
    e.preventDefault();
    const target = users.find((u) => u.uid === delegateUid);
    if (!target) return;
    try {
      const permissionKeys = Object.entries(DEFAULT_ADMIN_PERMS)
        .filter(([, allowed]) => allowed)
        .map(([key]) => key);
      const wb = writeBatch(db);
      wb.set(doc(db, 'admins', target.uid), {
        uid: target.uid,
        email: target.email,
        role: 'admin',
        permissions: DEFAULT_ADMIN_PERMS,
        createdAt: serverTimestamp(),
      });
      wb.update(doc(db, 'users', target.uid), {
        role: 'admin',
        approvalStatus: 'approved',
        isActive: true,
        permissions: permissionKeys,
        updatedAt: serverTimestamp(),
      });
      await wb.commit();
      await logAuditEvent({
        actorUid: admin.uid,
        actorEmail: admin.email,
        actorRole: admin.role,
        action: 'GRANT_ADMIN_ROLE',
        targetType: 'admins',
        targetId: target.uid,
        summary: `Promoted ${target.email} to Admin`,
      });
      notifyToast(`${target.displayName} promoted to Admin.`);
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Unable to grant Admin role (Super Admin required).');
    }
  };

  return (
    <PortalShell
      portal="admin"
      user={admin}
      navGroups={navGroups}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      notifications={adminNotifications}
      onOpenNotifications={() => setActiveTab('notifications')}
      onMarkAllRead={async () => {
        await markAllNotificationsRead(adminNotifications);
      }}
      onSignOut={onSignOut}
    >
      {toast && (
        <div className="mb-5 p-3.5 bg-purple-50 border border-purple-200 rounded-xl text-xs text-purple-950 flex items-center justify-between gap-4">
          <span className="font-medium">{toast}</span>
          <button
            type="button"
            onClick={() => setToast('')}
            className="text-purple-800 font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1. DASHBOARD */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <PWAInstallBanner compact portalLabel="Admin Portal" />

          <div className="bg-gradient-to-r from-[#2E064F] via-[#3B0764] to-[#5B21B6] text-white rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="font-arabic text-xl text-amber-300">
                دار القرآن أكاديمي · بوابة الإدارة العليا
              </div>
              <h2 className="text-xl font-bold mt-0.5">Academy Administration &amp; Governance</h2>
              <p className="text-xs text-purple-100 mt-1">
                Centralized real-time operations across Students, Teachers, Parents, Finance &amp; Safeguarding
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {courses.length === 0 && (
                <button
                  type="button"
                  onClick={() =>
                    void seedAcademyInitialData(admin)
                      .then(() => notifyToast('Default courses and library seeded.'))
                      .catch((err) => notifyToast(err instanceof Error ? err.message : 'Unable to seed default courses.'))
                  }
                  className="px-4 py-2 text-xs font-semibold bg-amber-400 text-slate-950 rounded-lg cursor-pointer"
                >
                  Seed Default Courses
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab('admission-apps')}
                className="px-4 py-2 text-xs font-semibold bg-amber-400 text-slate-950 rounded-lg hover:bg-amber-300 cursor-pointer"
              >
                Review Admissions ({pendingAdmissionsCount})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('admissions')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-white/15 text-white rounded-lg hover:bg-white/25 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>{demoEnv ? 'Demo Test Environment' : 'Setup Demo Environment'}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('fee-management')}
                className="px-4 py-2 text-xs font-medium bg-white/15 text-white rounded-lg hover:bg-white/25 cursor-pointer"
              >
                Fee Management
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Total Students (M / F)</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#3B0764]">
                {students.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {students.filter((s) => s.gender === 'male').length} Male ·{' '}
                {students.filter((s) => s.gender === 'female').length} Female
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Teachers (Pending)</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {teachers.length}
              </div>
              <div className="text-[11px] text-amber-700 mt-0.5">
                {pendingTeachersCount} awaiting approval
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Collected Fees</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
                ₹{collectedFeesTotal.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Pending: ₹{pendingFeesTotal.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Active Batches · Attendance</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {batches.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Avg Attendance: {overallAttendancePct}%
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Recent Admissions Queue</h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('admission-apps')}
                  className="text-xs text-[#4C1D95] font-semibold hover:underline cursor-pointer"
                >
                  Open Queue
                </button>
              </div>
              {admissions.length === 0 ? (
                <p className="text-xs text-slate-500">No admission applications submitted yet.</p>
              ) : (
                <div className="divide-y divide-slate-200">
                  {admissions.slice(0, 5).map((a) => (
                    <div key={a.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-semibold text-slate-900">
                          {a.studentName} <span className="font-mono text-slate-500">({a.applicationNumber})</span>
                        </div>
                        <div className="text-slate-500">{a.courseTitle}</div>
                      </div>
                      <span className="uppercase font-mono font-semibold text-[#3B0764]">{a.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Recent Audit Activity</h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('audit-logs')}
                  className="text-xs text-[#4C1D95] font-semibold hover:underline cursor-pointer"
                >
                  Full Log
                </button>
              </div>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500">No audit entries recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-200">
                  {auditLogs.slice(0, 5).map((log) => (
                    <div key={log.id} className="py-2.5 text-xs">
                      <div className="flex justify-between font-mono text-[11px] text-slate-500">
                        <span>{log.action}</span>
                        <span>{log.actorEmail}</span>
                      </div>
                      <div className="text-slate-800 mt-0.5">{log.summary}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. ADMISSIONS OVERVIEW & 3. ADMISSION APPLICATIONS */}
      {(activeTab === 'admissions' || activeTab === 'admission-apps') && (() => {
        const pendingDemoAdms = admissions.filter(
          (a) => (a.isDemo || a.id.startsWith('adm-demo-')) && a.status === 'pending'
        );
        return (
        <div className="space-y-6">
          {/* DEMO TEST ENVIRONMENT (ADMIN-ONLY) */}
          <div className="bg-gradient-to-br from-[#2E064F] via-[#3B0764] to-[#4C1D95] text-white rounded-xl p-6 space-y-4 border border-amber-400/30">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>DEMO TEST ENVIRONMENT (ADMIN ONLY)</span>
                </div>
                <h2 className="text-lg font-bold text-white">
                  1 Demo Teacher + Demo Group + 5 Demo Parents + 5 Demo Students
                </h2>
                <p className="text-xs text-purple-100 leading-relaxed">
                  Provisions real Firebase Auth &amp; Firestore test accounts across all portals with unique emails, Demo Batch (<span className="font-mono">Demo Quran Group A</span>), and standardized fees (Admission ₹{DEMO_FEE_SCHEDULE.admissionFeeInr.toLocaleString('en-IN')} × 5 = ₹{(DEMO_FEE_SCHEDULE.admissionFeeInr * 5).toLocaleString('en-IN')} &amp; Monthly ₹{DEMO_FEE_SCHEDULE.monthlyFeeInr.toLocaleString('en-IN')} × 5 = ₹{(DEMO_FEE_SCHEDULE.monthlyFeeInr * 5).toLocaleString('en-IN')}).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={demoBusy}
                  onClick={async () => {
                    setDemoBusy(true);
                    try {
                      const res = await adminProvisionDemoEnvironment({
                        admin,
                        existingUsers: users,
                        courses,
                        autoApproveAdmissions: demoAutoApprove,
                      });
                      setDemoEnv(res.environment);
                      notifyToast(res.summaryMessage);
                    } catch (err) {
                      notifyToast(err instanceof Error ? err.message : 'Unable to provision Demo Environment.');
                    } finally {
                      setDemoBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-amber-400 text-slate-950 rounded-lg hover:bg-amber-300 disabled:opacity-60 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{demoBusy ? 'Provisioning Demo...' : 'Provision Demo Test Environment'}</span>
                </button>
                {pendingDemoAdms.length > 0 && (
                  <button
                    type="button"
                    disabled={approvingAllDemo}
                    onClick={async () => {
                      setApprovingAllDemo(true);
                      try {
                        const demoBatch =
                          batches.find((b) => b.id === 'batch-demo-quran-group-a') || null;
                        let count = 0;
                        for (const adm of pendingDemoAdms) {
                          const targetBatch = demoBatch || getSuggestedBatchForAdmission(adm);
                          await reviewAdmissionApplication({
                            admin,
                            admission: adm,
                            decision: 'approved',
                            adminNotes: 'Batch-approved via Demo Test Environment panel.',
                            batch: targetBatch,
                            existingUsers: users,
                          });
                          count += 1;
                        }
                        notifyToast(`Approved ${count} pending Demo Admission(s) and synced Teacher, Parent & Student portals.`);
                      } catch (err) {
                        notifyToast(err instanceof Error ? err.message : 'Failed to batch approve demo admissions.');
                      } finally {
                        setApprovingAllDemo(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-500 text-white rounded-lg hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {approvingAllDemo
                        ? 'Approving...'
                        : `Approve All Pending Demo Admissions (${pendingDemoAdms.length})`}
                    </span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 bg-white/10 border border-white/15 rounded-lg p-3 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer text-purple-50 font-medium">
                <input
                  type="checkbox"
                  checked={demoAutoApprove}
                  onChange={(e) => setDemoAutoApprove(e.target.checked)}
                />
                <span>
                  Auto-approve all 5 Demo Admissions &amp; create ₹1,000 + ₹500 invoices immediately (uncheck to review them manually below)
                </span>
              </label>
              <div className="font-mono text-[11px] text-amber-200">
                Fee Breakdown: ₹{DEMO_FEE_SCHEDULE.admissionFeeInr}×5 = ₹{(DEMO_FEE_SCHEDULE.admissionFeeInr * 5).toLocaleString('en-IN')} Adm · ₹{DEMO_FEE_SCHEDULE.monthlyFeeInr}×5 = ₹{(DEMO_FEE_SCHEDULE.monthlyFeeInr * 5).toLocaleString('en-IN')} Monthly
              </div>
            </div>

            {demoEnv && demoEnv.accounts.length > 0 && (
              <div className="bg-white text-slate-900 rounded-xl overflow-hidden border border-purple-200">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold text-slate-900">
                      Stored Demo Portal Credentials ({demoEnv.accounts.length} Accounts)
                    </span>
                    <span className="ml-2 text-slate-500">
                      Batch: <strong className="font-mono">{demoEnv.batchName}</strong>
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-purple-900 bg-purple-100 px-2 py-0.5 rounded">
                    Admin-Only View · Sign out or use Private Window to test separate logins
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2.5 px-4">Portal</th>
                        <th className="py-2.5 px-4">Name &amp; Code</th>
                        <th className="py-2.5 px-4">Email</th>
                        <th className="py-2.5 px-4">Password</th>
                        <th className="py-2.5 px-4 text-right">Test Access</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {demoEnv.accounts.map((acc) => (
                        <tr key={acc.email} className="hover:bg-slate-50">
                          <td className="py-2 px-4 uppercase font-mono font-bold text-[#4C1D95]">
                            /{acc.portal}
                          </td>
                          <td className="py-2 px-4">
                            <div className="font-semibold text-slate-900">{acc.displayName}</div>
                            {acc.studentCode && (
                              <div className="font-mono text-[11px] text-slate-500">{acc.studentCode}</div>
                            )}
                          </td>
                          <td className="py-2 px-4 font-mono text-slate-700">{acc.email}</td>
                          <td className="py-2 px-4 font-mono text-slate-900">{acc.password}</td>
                          <td className="py-2 px-4 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(`${acc.email} / ${acc.password}`);
                                setCopiedDemoField(acc.email);
                                setTimeout(() => setCopiedDemoField(''), 2000);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>{copiedDemoField === acc.email ? 'Copied!' : 'Copy'}</span>
                            </button>
                            <a
                              href={`/${acc.portal}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#4C1D95] text-white rounded hover:bg-[#3B0764]"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>/{acc.portal}</span>
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
            {(['pending', 'approved', 'correction_requested', 'rejected', 'cancelled'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setAdmFilter(st)}
                className={`p-4 bg-white border rounded-xl text-left cursor-pointer ${
                  admFilter === st ? 'border-[#4C1D95] ring-1 ring-[#4C1D95]/20' : 'border-slate-200'
                }`}
              >
                <div className="text-xs text-slate-500 uppercase">{st.replace('_', ' ')}</div>
                <div className="text-2xl font-bold font-mono text-slate-900">
                  {admissions.filter((a) => a.status === st).length}
                </div>
              </button>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Direct Student Admission (Admin Instant Enrollment)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Admit a student directly with course placement, gender-matched batch, linked parent account, initial progress record, and admission fee invoice.
              </p>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const course = courses.find((c) => c.id === (dirAdmCourseId || courses[0]?.id)) || courses[0];
                if (!course) {
                  notifyToast('Create or seed at least one course first.');
                  return;
                }
                const batch = batches.find((b) => b.id === dirAdmBatchId) || null;
                if (batch && policy.enforceGenderSeparation && batch.studentGenderGroup !== 'mixed' && batch.studentGenderGroup !== dirAdmGender) {
                  notifyToast(`Gender policy: Cannot place a ${dirAdmGender} student into ${batch.studentGenderGroup} batch.`);
                  return;
                }
                const parentUser = parents.find((p) => p.uid === dirAdmParentUid) || null;
                setDirAdmBusy(true);
                try {
                  const res = await admitStudentDirectlyByAdmin({
                    admin,
                    studentName: dirAdmName.trim(),
                    arabicName: dirAdmArabic.trim() || undefined,
                    email: dirAdmEmail.trim().toLowerCase(),
                    phone: dirAdmPhone.trim(),
                    gender: dirAdmGender,
                    course,
                    batch,
                    parentUser,
                    password: dirAdmPassword.trim() || undefined,
                    existingUsers: users,
                  });
                  setDirAdmName('');
                  setDirAdmArabic('');
                  setDirAdmEmail('');
                  setDirAdmPhone('');
                  setDirAdmPassword('');
                  setDirAdmBatchId('');
                  setDirAdmParentUid('');
                  notifyToast(res.message);
                } catch (err) {
                  notifyToast(err instanceof Error ? err.message : 'Direct student admission failed.');
                } finally {
                  setDirAdmBusy(false);
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
            >
              <input
                type="text"
                required
                placeholder="Student Full Name *"
                value={dirAdmName}
                onChange={(e) => setDirAdmName(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                placeholder="Arabic Name (Optional)"
                value={dirAdmArabic}
                onChange={(e) => setDirAdmArabic(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg font-arabic"
              />
              <input
                type="email"
                required
                placeholder="Student Email *"
                value={dirAdmEmail}
                onChange={(e) => setDirAdmEmail(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                type="tel"
                required
                placeholder="Mobile Number *"
                value={dirAdmPhone}
                onChange={(e) => setDirAdmPhone(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <select
                value={dirAdmGender}
                onChange={(e) => setDirAdmGender(e.target.value as GenderType)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="male">Male Student</option>
                <option value="female">Female Student</option>
              </select>
              <select
                value={dirAdmCourseId || courses[0]?.id || ''}
                onChange={(e) => setDirAdmCourseId(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} (Adm ₹{c.admissionFeeInr})
                  </option>
                ))}
              </select>
              <select
                value={dirAdmBatchId}
                onChange={(e) => setDirAdmBatchId(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Assign Batch (Optional)...</option>
                {batches
                  .filter(
                    (b) =>
                      b.status === 'active' &&
                      (!policy.enforceGenderSeparation ||
                        b.studentGenderGroup === 'mixed' ||
                        b.studentGenderGroup === dirAdmGender)
                  )
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} — {b.teacherName} ({b.studentGenderGroup})
                    </option>
                  ))}
              </select>
              <select
                value={dirAdmParentUid}
                onChange={(e) => setDirAdmParentUid(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Link Parent (Optional)...</option>
                {parents.map((p) => (
                  <option key={p.uid} value={p.uid}>
                    {p.displayName} ({p.email})
                  </option>
                ))}
              </select>
              <input
                type="password"
                minLength={6}
                placeholder="Initial Password (Optional, 6+ chars)"
                value={dirAdmPassword}
                onChange={(e) => setDirAdmPassword(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <button
                type="submit"
                disabled={dirAdmBusy}
                className="sm:w-fit px-5 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                {dirAdmBusy ? 'Admitting...' : 'Admit & Enroll Student'}
              </button>
            </form>
          </div>

          {unreadAdmissionNotifications.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-2 text-xs text-amber-950">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-sm">
                  <Bell className="w-4 h-4 text-amber-700" />
                  <span>
                    {unreadAdmissionNotifications.length} New Admission Alert
                    {unreadAdmissionNotifications.length > 1 ? 's' : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    for (const n of unreadAdmissionNotifications) {
                      void markNotificationRead(n.id).catch(() => {});
                    }
                  }}
                  className="px-2.5 py-1 bg-white border border-amber-300 rounded-md font-medium hover:bg-amber-100 cursor-pointer"
                >
                  Mark Alerts Read
                </button>
              </div>
              <div className="space-y-1">
                {unreadAdmissionNotifications.slice(0, 3).map((n) => (
                  <div key={n.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong>{n.title}:</strong> {n.message}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Online Admission Applications (Real-Time)
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Newest applications appear first. Open any application to inspect complete student
                  and parent details or approve, reject, or request corrections.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdmFilter('all')}
                className="text-xs text-[#4C1D95] font-semibold cursor-pointer"
              >
                Show All ({sortedAdmissions.length})
              </button>
            </div>
            {sortedAdmissions.length === 0 ? (
              <div className="p-8 text-xs text-slate-500">No applications in this queue.</div>
            ) : (
              <div className="divide-y divide-slate-200">
                {sortedAdmissions
                  .filter((a) => admFilter === 'all' || a.status === admFilter)
                  .map((adm) => {
                    const linkedAdmFee = feeRecords.find(
                      (f) => f.id === adm.admissionFeeId || (f.feeType === 'admission' && f.admissionId === adm.id)
                    );
                    const effectiveAdmFeeAmount = linkedAdmFee?.totalAmountInr ?? adm.admissionFeeInr ?? feeSettings.admissionFeeInr;
                    const admFeeSettled =
                      isFeeSettledStatus(linkedAdmFee?.status || (adm.admissionFeeStatus as FeeRecord['status']) || 'pending') ||
                      (adm.status === 'approved' && effectiveAdmFeeAmount === 0);
                    return (
                    <div key={adm.id} className="p-6 space-y-4 text-xs">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="flex items-start gap-4">
                          {isSafeHttpsUrl(adm.photoUrl) && !failedPhotoMap[adm.id] ? (
                            <a
                              href={adm.photoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-16 h-16 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 shrink-0 block"
                              title="View uploaded student photograph"
                            >
                              <img
                                src={adm.photoUrl}
                                alt={adm.studentName}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                                onError={() =>
                                  setFailedPhotoMap((prev) =>
                                    prev[adm.id] ? prev : { ...prev, [adm.id]: true }
                                  )
                                }
                              />
                            </a>
                          ) : (
                            <div
                              className="w-16 h-16 rounded-lg border border-slate-200 bg-purple-50 text-[#4C1D95] shrink-0 flex flex-col items-center justify-center text-center p-1"
                              title="Student photograph status"
                            >
                              <span className="text-sm font-bold leading-none">
                                {adm.studentName.trim().slice(0, 2).toUpperCase() || 'ST'}
                              </span>
                              <span className="text-[9px] font-medium text-purple-700 mt-1 leading-tight">
                                {failedPhotoMap[adm.id] ? 'Unavailable' : 'No Photo'}
                              </span>
                            </div>
                          )}
                          <div>
                            <div className="font-mono text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>{adm.applicationNumber}</span>
                              <span>·</span>
                              <span
                                className={`uppercase font-bold ${
                                  adm.status === 'approved'
                                    ? 'text-emerald-700'
                                    : adm.status === 'rejected' || adm.status === 'cancelled'
                                      ? 'text-red-700'
                                      : 'text-[#3B0764]'
                                }`}
                              >
                                {adm.status.replace('_', ' ')}
                              </span>
                              {adm.assignedStudentCode && <span>· Student ID: {adm.assignedStudentCode}</span>}
                              {adm.status === 'approved' && (
                                <span>
                                  · Fee:{' '}
                                  <strong className={admFeeSettled ? 'text-emerald-700' : 'text-amber-700'}>
                                    {admFeeSettled ? 'PAID' : 'PENDING QR'}
                                  </strong>{' '}
                                  · Access:{' '}
                                  <strong className={adm.studentActivated ? 'text-emerald-700' : 'text-slate-700'}>
                                    {adm.studentActivated ? 'ACTIVATED' : 'LOCKED'}
                                  </strong>
                                </span>
                              )}
                            </div>
                            <h3 className="text-base font-bold text-slate-900 mt-0.5">
                              {adm.studentName}{' '}
                              {adm.arabicName && (
                                <span className="font-arabic text-slate-600">({adm.arabicName})</span>
                              )}
                            </h3>
                            <div className="text-slate-600 mt-1">
                              Gender: <strong className="capitalize">{adm.gender}</strong>
                              {adm.dateOfBirth ? ` · DOB: ${adm.dateOfBirth}` : ''} · Parent:{' '}
                              <strong>{adm.parentName}</strong> · Mobile:{' '}
                              <span className="font-mono">{adm.mobile}</span>
                              {adm.whatsapp && adm.whatsapp !== adm.mobile
                                ? ` · WhatsApp: ${adm.whatsapp}`
                                : ''}{' '}
                              · Student Email: {adm.email}
                            </div>
                            <div className="text-slate-600 mt-0.5">
                              Course: <strong>{adm.courseTitle}</strong> (Adm Fee ₹
                              {effectiveAdmFeeAmount.toLocaleString('en-IN')}) · Timing:{' '}
                              {adm.preferredTiming} · Language: {adm.preferredLanguage} · Teacher Pref:{' '}
                              <span className="capitalize">{adm.teacherGenderPref}</span>
                            </div>
                            {(adm.address || adm.previousEducation || adm.quranExperience || adm.submittedByUid) && (
                              <div className="text-slate-500 mt-1">
                                {adm.quranExperience ? `Quran Level: ${adm.quranExperience}` : ''}
                                {adm.previousEducation ? ` · Prev Ed: ${adm.previousEducation}` : ''}
                                {adm.address ? ` · Address: ${adm.address}` : ''}
                                {adm.submittedByUid ? ` · Parent UID: ${adm.submittedByUid}` : ''}
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-3 mt-2">
                              {isSafeHttpsUrl(adm.photoUrl) && !failedPhotoMap[adm.id] && (
                                <a
                                  href={adm.photoUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-purple-50 text-[#4C1D95] border border-purple-200 rounded-md font-medium hover:bg-purple-100"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  <span>Student Photo</span>
                                </a>
                              )}
                              {isSafeHttpsUrl(adm.documentUrl) && !failedDocMap[adm.id] && (
                                <a
                                  href={adm.documentUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 text-blue-800 border border-blue-200 rounded-md font-medium hover:bg-blue-100"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  <span>View Uploaded Document</span>
                                </a>
                              )}
                              {adm.adminNotes && (
                                <span className="text-slate-600 italic">Admin Note: {adm.adminNotes}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (adm.adminNotes && admNotesMap[adm.id] === undefined) {
                                setAdmNotesMap((p) => ({ ...p, [adm.id]: adm.adminNotes || '' }));
                              }
                              setOpenedAdmission(adm);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#4C1D95] text-white font-semibold rounded-lg hover:bg-[#3B0764] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Open Application</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrintableDoc({ type: 'admission', admission: adm })}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Print Form</span>
                          </button>
                        </div>
                      </div>

                      {adm.status === 'pending' || adm.status === 'correction_requested' ? (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-4">
                          <div>
                            <label className="block font-medium text-slate-700 mb-1">Assign Batch (Auto-Matched by Course & Gender)</label>
                            <select
                              value={admBatchSelection[adm.id] ?? getSuggestedBatchForAdmission(adm)?.id ?? ''}
                              onChange={(e) =>
                                setAdmBatchSelection((p) => ({ ...p, [adm.id]: e.target.value }))
                              }
                              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                            >
                              <option value="">Select Batch (Optional)...</option>
                              {batches
                                .filter(
                                  (b) =>
                                    b.status === 'active' &&
                                    (!policy.enforceGenderSeparation ||
                                      b.studentGenderGroup === 'mixed' ||
                                      b.studentGenderGroup === adm.gender)
                                )
                                .map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.name} ({b.studentGenderGroup} · {b.teacherName})
                                  </option>
                                ))}
                            </select>
                          </div>
                          <div>
                            <label className="block font-medium text-slate-700 mb-1">Admin Remarks / Rejection / Cancel Reason</label>
                            <input
                              type="text"
                              value={admNotesMap[adm.id] || ''}
                              onChange={(e) => setAdmNotesMap((p) => ({ ...p, [adm.id]: e.target.value }))}
                              placeholder="Welcome note, correction note, or reason"
                              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                            />
                          </div>
                          <div className="flex items-end flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={reviewingAdmId === adm.id}
                              onClick={() => void handleReviewAdmission(adm, 'approved')}
                              className="px-4 py-2 font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                            >
                              {reviewingAdmId === adm.id ? 'Processing...' : 'Confirm & Approve'}
                            </button>
                            <button
                              type="button"
                              disabled={reviewingAdmId === adm.id}
                              onClick={() => void handleReviewAdmission(adm, 'rejected')}
                              className="px-4 py-2 font-semibold bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                            >
                              Reject Admission
                            </button>
                            <button
                              type="button"
                              disabled={reviewingAdmId === adm.id}
                              onClick={() => void handleReviewAdmission(adm, 'cancelled')}
                              className="px-3 py-2 font-semibold border border-red-300 text-red-700 bg-white rounded-lg hover:bg-red-50 disabled:opacity-60 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={reviewingAdmId === adm.id}
                              onClick={() => void handleReviewAdmission(adm, 'correction_requested')}
                              className="px-3 py-2 font-medium bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
                            >
                              Request Correction
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                  })}
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* 4. ADMISSION FEES */}
      {activeTab === 'admission-fees' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">Admission Fee Records</h2>
          </div>
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-3 px-6">Student</th>
                <th className="py-3 px-6">Course</th>
                <th className="py-3 px-6 text-right">Amount</th>
                <th className="py-3 px-6">Status</th>
                <th className="py-3 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {feeRecords
                .filter((f) => f.feeType === 'admission')
                .map((f) => {
                  const settled = isFeeSettledStatus(f.status);
                  return (
                  <tr key={f.id}>
                    <td className="py-3 px-6 font-semibold">
                      {f.studentName}
                      {f.paymentMethod === 'demo_simulated' && (
                        <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-900 rounded">
                          DEMO SIMULATED
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-6">{f.courseTitle}</td>
                    <td className="py-3 px-6 text-right font-mono">₹{f.totalAmountInr.toLocaleString('en-IN')}</td>
                    <td className="py-3 px-6">
                      <div className="uppercase font-semibold">{getFeeStatusLabel(f.status)}</div>
                      {f.receiptNumber && <div className="font-mono text-[11px] text-slate-500">#{f.receiptNumber}</div>}
                    </td>
                    <td className="py-3 px-6 text-right space-x-1.5 whitespace-nowrap">
                      {!settled && f.status !== 'refunded' && (
                        <>
                          <button
                            type="button"
                            disabled={feeActionBusyId === f.id}
                            onClick={() => {
                              setFeeActionBusyId(f.id);
                              void recordCashFeePayment({
                                admin,
                                fee: f,
                                amountPaidInr: f.totalAmountInr - (f.paidAmountInr || 0),
                              })
                                .then((r) => notifyToast(`Cash admission fee recorded (${r}).`))
                                .finally(() => setFeeActionBusyId(null));
                            }}
                            className="px-2.5 py-1.5 bg-[#4C1D95] text-white rounded-lg cursor-pointer disabled:opacity-50"
                          >
                            Mark Cash Paid
                          </button>
                          {(f.isDemo || f.id.includes('-demo-')) && (
                            <button
                              type="button"
                              disabled={feeActionBusyId === f.id}
                              onClick={() => {
                                setFeeActionBusyId(f.id);
                                void adminSimulateDemoFeePayment({ admin, fee: f, markVerified: true })
                                  .then((r) => notifyToast(`Simulated demo fee paid & verified (${r}).`))
                                  .finally(() => setFeeActionBusyId(null));
                              }}
                              className="px-2.5 py-1.5 bg-amber-100 text-amber-950 border border-amber-300 rounded-lg font-medium cursor-pointer disabled:opacity-50"
                            >
                              Simulate Demo Pay
                            </button>
                          )}
                        </>
                      )}
                      {(f.status === 'paid' || f.status === 'payment_initiated') && (
                        <button
                          type="button"
                          disabled={feeActionBusyId === f.id}
                          onClick={() => {
                            setFeeActionBusyId(f.id);
                            void adminReviewFeePayment({ admin, fee: f, decision: 'verified', note: feeReviewNoteMap[f.id] || undefined })
                              .then(() => notifyToast(`Verified payment for ${f.studentName}.`))
                              .finally(() => setFeeActionBusyId(null));
                          }}
                          className="px-2.5 py-1.5 bg-emerald-700 text-white rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          Verify
                        </button>
                      )}
                      {(f.status === 'paid' || f.status === 'payment_initiated') && (
                        <button
                          type="button"
                          disabled={feeActionBusyId === f.id}
                          onClick={() => {
                            setFeeActionBusyId(f.id);
                            void adminReviewFeePayment({ admin, fee: f, decision: 'rejected' })
                              .then(() => notifyToast(`Rejected payment for ${f.studentName}.`))
                              .finally(() => setFeeActionBusyId(null));
                          }}
                          className="px-2.5 py-1.5 bg-red-600 text-white rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          Reject
                        </button>
                      )}
                      {settled && (
                        <button
                          type="button"
                          disabled={feeActionBusyId === f.id}
                          onClick={() => {
                            setFeeActionBusyId(f.id);
                            void adminReviewFeePayment({ admin, fee: f, decision: 'refunded' })
                              .then(() => notifyToast(`Marked ${f.studentName} fee refunded.`))
                              .finally(() => setFeeActionBusyId(null));
                          }}
                          className="px-2.5 py-1.5 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                        >
                          Refund
                        </button>
                      )}
                      {(f.paidAmountInr || 0) > 0 && f.status !== 'rejected' && (
                        <button
                          type="button"
                          onClick={() => setPrintableDoc({ type: 'receipt', fee: f })}
                          className="px-2.5 py-1.5 border border-slate-200 rounded-lg cursor-pointer"
                        >
                          Receipt PDF
                        </button>
                      )}
                    </td>
                  </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}

      {/* 5. STUDENTS / 6. PARENTS / 7. TEACHERS */}
      {(activeTab === 'students' || activeTab === 'parents' || activeTab === 'teachers') && (
        <div className="space-y-6">
          {/* Create / Pre-provision User Form */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Create or Pre-Provision Academy Account (Student / Teacher / Parent)
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Enter an optional initial password (6+ chars) to create their login immediately and add them to the directory, or leave password blank so their role attaches automatically when they sign in with Google.
              </p>
            </div>
            <form onSubmit={(e) => void handleProvisionAccount(e)} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <input
                type="email"
                required
                placeholder="User Email Address"
                value={provEmail}
                onChange={(e) => setProvEmail(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="Full Name"
                value={provName}
                onChange={(e) => setProvName(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <select
                value={provRole}
                onChange={(e) => {
                  const nextRole = e.target.value as UserRole;
                  setProvRole(nextRole);
                  if (nextRole.startsWith('female')) setProvGender('female');
                  if (nextRole.startsWith('male')) setProvGender('male');
                }}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="male_student">Male Student</option>
                <option value="female_student">Female Student</option>
                <option value="male_teacher">Male Teacher (Ustadh)</option>
                <option value="female_teacher">Female Teacher (Ustadha)</option>
                <option value="parent">Parent / Guardian</option>
              </select>
              <select
                value={provGender}
                onChange={(e) => setProvGender(e.target.value as GenderType)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
              <input
                type="tel"
                placeholder="Mobile Number"
                value={provPhone}
                onChange={(e) => setProvPhone(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <select
                value={provCourseId}
                onChange={(e) => setProvCourseId(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
              <input
                type="password"
                minLength={6}
                placeholder="Initial Password (Optional, min 6 chars)"
                value={provPassword}
                onChange={(e) => setProvPassword(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg sm:col-span-2"
              />
              <button
                type="submit"
                disabled={provBusy}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg disabled:opacity-60 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{provBusy ? 'Saving...' : provPassword.trim() ? 'Create Login & Provision' : 'Provision Account'}</span>
              </button>
            </form>
          </div>

          {provisionedAccounts.length > 0 && (
            <div className="bg-amber-50/60 border border-amber-200 rounded-xl overflow-hidden">
              <div className="px-6 py-3.5 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-amber-950">
                    Pending First Sign-In (Pre-Provisioned Emails · {provisionedAccounts.length})
                  </h3>
                  <p className="text-[11px] text-amber-800">
                    These users are authorized and move into the active directory automatically as soon as they sign in with Google or register with their email.
                  </p>
                </div>
              </div>
              <div className="divide-y divide-amber-200/70 text-xs">
                {provisionedAccounts.map((pa) => (
                  <div key={pa.email} className="px-6 py-3 flex flex-wrap items-center justify-between gap-3 bg-white/70">
                    <div>
                      <div className="font-semibold text-slate-900">
                        {pa.displayName || pa.email}{' '}
                        <span className="font-mono text-slate-500">({pa.email})</span>
                      </div>
                      <div className="text-slate-600 capitalize">
                        Assigned Role: <strong>{pa.role.replace('_', ' ')}</strong> · Gender: {pa.gender || 'male'}
                        {pa.studentCode ? ` · Student ID: ${pa.studentCode}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void deleteDoc(doc(db, 'provisioned_accounts', pa.email))
                          .then(() => notifyToast(`Removed pending pre-provision entry for ${pa.email}.`))
                          .catch((err) => notifyToast(err instanceof Error ? err.message : 'Unable to remove entry.'))
                      }
                      className="px-3 py-1.5 border border-red-200 text-red-700 bg-white hover:bg-red-50 rounded-lg cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'parents' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Link Parent / Guardian to Student</h3>
              <form onSubmit={(e) => void handleLinkParentAndStudent(e)} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <select
                  required
                  value={linkParentUid}
                  onChange={(e) => setLinkParentUid(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Select Parent...</option>
                  {parents.map((p) => (
                    <option key={p.uid} value={p.uid}>{p.displayName} ({p.email})</option>
                  ))}
                </select>
                <select
                  required
                  value={linkStudentUid}
                  onChange={(e) => setLinkStudentUid(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Select Student...</option>
                  {students.map((s) => (
                    <option key={s.uid} value={s.uid}>{s.displayName} ({s.studentCode || s.email})</option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="sm:w-fit inline-flex items-center gap-1.5 px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Link Child to Parent</span>
                </button>
              </form>
            </div>
          )}

          {/* Directory Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-900 capitalize">{activeTab} Directory</h3>
              {activeTab === 'students' && (
                <div className="flex gap-1 bg-slate-100 p-1 rounded-lg text-xs">
                  {(['all', 'male', 'female'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setStudentGenderFilter(g)}
                      className={`px-3 py-1 rounded-md capitalize cursor-pointer ${
                        studentGenderFilter === g ? 'bg-white font-semibold shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-3 px-6">Name &amp; Email</th>
                    <th className="py-3 px-6">Gender &amp; Role</th>
                    <th className="py-3 px-6">Status</th>
                    <th className="py-3 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(activeTab === 'students'
                    ? students.filter((s) => studentGenderFilter === 'all' || s.gender === studentGenderFilter)
                    : activeTab === 'teachers'
                      ? teachers
                      : parents
                  ).length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-6 px-6 text-slate-500 text-center">
                        No active {activeTab} in the directory yet. Create an account with a password above or ask them to sign in.
                      </td>
                    </tr>
                  ) : (
                    (activeTab === 'students'
                      ? students.filter((s) => studentGenderFilter === 'all' || s.gender === studentGenderFilter)
                      : activeTab === 'teachers'
                        ? teachers
                        : parents
                    ).map((u) => (
                      <tr key={u.uid}>
                        <td className="py-3 px-6">
                          <div className="font-semibold text-slate-900">
                            {u.displayName} {u.studentCode ? <span className="font-mono text-slate-500">({u.studentCode})</span> : ''}
                          </div>
                          <div className="text-slate-500">{u.email}</div>
                        </td>
                        <td className="py-3 px-6">
                          <select
                            value={u.role}
                            disabled={updatingRoleUid === u.uid}
                            onChange={(e) => {
                              const nextRole = e.target.value as UserRole;
                              setUpdatingRoleUid(u.uid);
                              void adminUpdateUserRole({
                                admin,
                                target: u,
                                newRole: nextRole,
                              })
                                .then(() => notifyToast(`Updated ${u.displayName} role to ${nextRole.replace('_', ' ')}.`))
                                .catch((err) => notifyToast(err instanceof Error ? err.message : 'Unable to update user role.'))
                                .finally(() => setUpdatingRoleUid(null));
                            }}
                            className="px-2 py-1 border border-slate-200 rounded bg-white text-xs capitalize disabled:opacity-50"
                          >
                            <option value="male_student">Male Student</option>
                            <option value="female_student">Female Student</option>
                            <option value="male_teacher">Male Teacher</option>
                            <option value="female_teacher">Female Teacher</option>
                            <option value="parent">Parent / Guardian</option>
                          </select>
                        </td>
                        <td className="py-3 px-6 uppercase font-mono">
                          {u.approvalStatus} · {u.isActive ? 'Active' : 'Disabled'}
                        </td>
                        <td className="py-3 px-6 text-right space-x-2 whitespace-nowrap">
                          {activeTab === 'teachers' && u.approvalStatus === 'pending' && (
                            <button
                              type="button"
                              onClick={() => void handleTeacherApproval(u, 'approved')}
                              className="px-3 py-1.5 bg-emerald-700 text-white rounded-lg cursor-pointer"
                            >
                              Approve Teacher
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={resettingEmail === u.email}
                            onClick={async () => {
                              setResettingEmail(u.email);
                              try {
                                await adminSendUserPasswordReset({ admin, targetEmail: u.email });
                                notifyToast(`Password reset email sent to ${u.email}.`);
                              } catch (err) {
                                notifyToast(
                                  err instanceof Error ? err.message : 'Unable to send password reset email.'
                                );
                              } finally {
                                setResettingEmail(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 border border-purple-200 text-[#4C1D95] rounded-lg hover:bg-purple-50 cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{resettingEmail === u.email ? 'Sending...' : 'Reset Password'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleUserActive(u)}
                            className="px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            {u.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 8. CLASSES / BATCHES */}
      {activeTab === 'batches' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Create Gender-Separated Class / Batch</h2>
              <span className="text-xs text-slate-500">
                Gender Separation Policy: {policy.enforceGenderSeparation ? 'ENFORCED' : 'Flexible'}
              </span>
            </div>
            <form onSubmit={(e) => void handleCreateBatch(e)} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <input
                type="text"
                required
                placeholder="Batch Name (e.g. Tajweed Girls Morning A)"
                value={batchName}
                onChange={(e) => setBatchName(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <select
                value={batchCourseId}
                onChange={(e) => setBatchCourseId(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
              <select
                required
                value={batchTeacherUid}
                onChange={(e) => setBatchTeacherUid(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select Approved Teacher...</option>
                {teachers
                  .filter((t) => t.approvalStatus === 'approved' && t.isActive)
                  .map((t) => (
                    <option key={t.uid} value={t.uid}>
                      {t.displayName} ({t.gender})
                    </option>
                  ))}
              </select>
              <select
                value={batchStudentGroup}
                onChange={(e) => setBatchStudentGroup(e.target.value as 'male' | 'female' | 'mixed')}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="male">Male Students Only</option>
                <option value="female">Female Students Only</option>
                <option value="mixed">Mixed (Kids Foundation)</option>
              </select>
              <input
                type="text"
                required
                placeholder="Timing (e.g. Mon–Fri 6:00 PM)"
                value={batchTiming}
                onChange={(e) => setBatchTiming(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                placeholder="Zoom Meeting # or Link (blank = auto room)"
                value={batchZoomNo}
                onChange={(e) => setBatchZoomNo(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
              <button
                type="submit"
                className="sm:w-fit px-5 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer"
              >
                Create Batch
              </button>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Assign Student to Batch</h3>
            <form onSubmit={(e) => void handleEnrollStudentInBatch(e)} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <select
                required
                value={enrollBatchId}
                onChange={(e) => setEnrollBatchId(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select Batch...</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({b.studentGenderGroup})</option>
                ))}
              </select>
              <select
                required
                value={enrollStudentUid}
                onChange={(e) => setEnrollStudentUid(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select Student...</option>
                {students.map((s) => (
                  <option key={s.uid} value={s.uid}>{s.displayName} ({s.gender})</option>
                ))}
              </select>
              <button
                type="submit"
                className="sm:w-fit px-5 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer"
              >
                Assign to Batch
              </button>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Transfer Student Between Batches &amp; Teachers</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Moves the student from their current batch to a new batch, updates assigned Ustadh/Ustadha, syncs linked parents, and notifies all connected portals.
              </p>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const stu = students.find((s) => s.uid === txStudentUid);
                const newBatch = batches.find((b) => b.id === txNewBatchId);
                if (!stu || !newBatch) return;
                if (policy.enforceGenderSeparation && newBatch.studentGenderGroup !== 'mixed' && stu.gender !== newBatch.studentGenderGroup) {
                  notifyToast(`Gender separation policy: Cannot move ${stu.gender} student to ${newBatch.studentGenderGroup} batch.`);
                  return;
                }
                const oldBatch =
                  batches.find((b) => b.id !== newBatch.id && (b.studentUids.includes(stu.uid) || stu.assignedBatchIds?.includes(b.id))) ||
                  null;
                setTxBusy(true);
                try {
                  await transferStudentBatch({ admin, student: stu, oldBatch, newBatch });
                  notifyToast(`Transferred ${stu.displayName} to ${newBatch.name} (${newBatch.teacherName}).`);
                  setTxStudentUid('');
                  setTxNewBatchId('');
                } catch (err) {
                  notifyToast(err instanceof Error ? err.message : 'Unable to transfer student batch.');
                } finally {
                  setTxBusy(false);
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
            >
              <select
                required
                value={txStudentUid}
                onChange={(e) => setTxStudentUid(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select Student to Transfer...</option>
                {students.map((s) => (
                  <option key={s.uid} value={s.uid}>
                    {s.displayName} ({s.gender} · Teacher: {s.assignedTeacherName || 'Unassigned'})
                  </option>
                ))}
              </select>
              <select
                required
                value={txNewBatchId}
                onChange={(e) => setTxNewBatchId(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select Destination Batch...</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} — {b.teacherName} ({b.studentGenderGroup})
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={txBusy}
                className="sm:w-fit px-5 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                {txBusy ? 'Transferring...' : 'Transfer Batch & Sync'}
              </button>
            </form>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {batches.map((b) => (
              <div key={b.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 text-xs">
                <div className="flex justify-between font-bold text-slate-900 text-sm">
                  <span>{b.name}</span>
                  <span className="font-mono text-[#4C1D95]">
                    {b.studentUids.length} {b.studentUids.length === 1 ? 'student' : 'students'}
                  </span>
                </div>
                <div className="text-slate-600">
                  {b.courseTitle} · Ustadh/Ustadha: <strong>{b.teacherName}</strong>
                </div>
                <div className="text-slate-500">
                  Group: <span className="capitalize">{b.studentGenderGroup}</span> · {b.timingLabel} · Zoom #{b.zoomMeetingNumber}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 9. COURSES */}
      {activeTab === 'courses' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">Add Islamic Madrasa Course</h2>
            <form onSubmit={(e) => void handleCreateCourse(e)} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <input
                type="text"
                required
                placeholder="Course Title"
                value={courseTitle}
                onChange={(e) => setCourseTitle(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                placeholder="Arabic Title (الاسم بالعربية)"
                value={courseArabic}
                onChange={(e) => setCourseArabic(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg font-arabic"
              />
              <select
                value={courseCategory}
                onChange={(e) => setCourseCategory(e.target.value as CourseProgramCategory)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {COURSE_PROGRAMS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
              <input
                type="number"
                placeholder="Monthly Fee (INR)"
                value={courseMonthlyFee}
                onChange={(e) => setCourseMonthlyFee(Number(e.target.value))}
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
              <input
                type="number"
                placeholder="Admission Fee (INR)"
                value={courseAdmFee}
                onChange={(e) => setCourseAdmFee(Number(e.target.value))}
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
              <input
                type="number"
                placeholder="Total Lessons"
                value={courseLessons}
                onChange={(e) => setCourseLessons(Number(e.target.value))}
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
              <input
                type="text"
                required
                placeholder="Course Description"
                value={courseDesc}
                onChange={(e) => setCourseDesc(e.target.value)}
                className="sm:col-span-2 px-3 py-2 border border-slate-200 rounded-lg"
              />
              <button
                type="submit"
                className="px-5 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer"
              >
                Publish Course
              </button>
            </form>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {courses.map((c) => (
              <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 text-xs">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <div className="text-[#4C1D95] font-semibold">{c.category}</div>
                    <div className="text-sm font-bold text-slate-900">{c.title}</div>
                    <div className="font-arabic text-slate-600">{c.arabicTitle}</div>
                  </div>
                  <span className="font-mono font-bold">₹{c.monthlyFeeInr}/mo</span>
                </div>
                <p className="text-slate-600">{c.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 10. SUBJECTS */}
      {activeTab === 'subjects' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">Add Subject</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const course = courses.find((c) => c.id === subCourseId) || courses[0];
                if (!course) return;
                try {
                  const id = sanitizeId(`sub-${Date.now()}`);
                  await setDoc(doc(db, 'subjects', id), {
                    id,
                    courseId: course.id,
                    courseTitle: course.title,
                    name: subName.trim(),
                    arabicName: subArabic.trim(),
                    totalLessons: subLessons,
                    description: `${subName} module`,
                    createdAt: serverTimestamp(),
                  });
                  setSubName('');
                  setSubArabic('');
                  notifyToast('Subject added.');
                } catch (err) {
                  notifyToast(err instanceof Error ? err.message : 'Unable to add subject.');
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
            >
              <select
                value={subCourseId}
                onChange={(e) => setSubCourseId(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Subject Name (e.g. Makharij)"
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                placeholder="Arabic Name"
                value={subArabic}
                onChange={(e) => setSubArabic(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg font-arabic"
              />
              <button type="submit" className="px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer">
                Add Subject
              </button>
            </form>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {subjects.map((s) => (
              <div key={s.id} className="p-4 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-slate-900">{s.name}</div>
                  <div className="text-slate-500">{s.courseTitle}</div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void deleteDoc(doc(db, 'subjects', s.id))
                      .then(() => notifyToast(`Removed subject "${s.name}".`))
                      .catch((err) => notifyToast(err instanceof Error ? err.message : 'Unable to remove subject.'))
                  }
                  className="text-red-600 hover:underline cursor-pointer"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 11. TIMETABLE */}
      {activeTab === 'timetable' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">Manage Weekly Timetable</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const b = batches.find((x) => x.id === (ttBatchId || batches[0]?.id));
                if (!b) return;
                try {
                  const id = sanitizeId(`tt-${Date.now()}`);
                  await setDoc(doc(db, 'timetables', id), {
                    id,
                    batchId: b.id,
                    batchName: b.name,
                    courseId: b.courseId,
                    teacherUid: b.teacherUid,
                    teacherName: b.teacherName,
                    dayOfWeek: ttDay,
                    startTime: ttStart,
                    endTime: ttEnd,
                    subjectName: ttSubject,
                    zoomMeetingNumber: b.zoomMeetingNumber,
                    createdAt: serverTimestamp(),
                  });
                  notifyToast('Timetable slot added.');
                } catch (err) {
                  notifyToast(err instanceof Error ? err.message : 'Unable to add timetable slot.');
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs"
            >
              <select
                value={ttBatchId || batches[0]?.id || ''}
                onChange={(e) => setTtBatchId(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
              <select
                value={ttDay}
                onChange={(e) => setTtDay(e.target.value as TimetableEntry['dayOfWeek'])}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const).map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <input type="time" value={ttStart} onChange={(e) => setTtStart(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input type="time" value={ttEnd} onChange={(e) => setTtEnd(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input type="text" value={ttSubject} onChange={(e) => setTtSubject(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <button type="submit" className="sm:w-fit px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer">
                Add Slot
              </button>
            </form>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {timetables.map((t) => (
              <div key={t.id} className="p-4 flex items-center justify-between text-xs">
                <div>
                  <strong>{t.dayOfWeek}</strong> · {t.startTime}–{t.endTime} · {t.batchName} ({t.subjectName})
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void deleteDoc(doc(db, 'timetables', t.id))
                      .then(() => notifyToast('Timetable slot deleted.'))
                      .catch((err) => notifyToast(err instanceof Error ? err.message : 'Unable to delete timetable slot.'))
                  }
                  className="text-red-600 hover:underline cursor-pointer"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 12. LIVE CLASSES */}
      {activeTab === 'live-classes' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">Schedule Live Zoom / Video Classroom Session</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (creatingAdminSession) return;
                const b = batches.find((x) => x.id === (sessBatchId || batches[0]?.id));
                if (!b) {
                  notifyToast('Create or select a batch first.');
                  return;
                }
                const assignedTeacher =
                  teachers.find((t) => t.uid === b.teacherUid) || {
                    ...admin,
                    uid: b.teacherUid,
                    displayName: b.teacherName,
                  };
                setCreatingAdminSession(true);
                try {
                  const res = await createZoomLiveSession({
                    teacher: assignedTeacher,
                    batch: b,
                    students,
                    allUsersForSms: users,
                    title: sessTitle.trim(),
                    subjectName: sessSubjectName.trim() || undefined,
                    scheduledDate: sessDate,
                    scheduledTime: sessTime,
                    durationMinutes: Math.max(10, Math.min(240, Number(sessDur) || 45)),
                    startNow: false,
                    useZoomApi: Boolean(integrationStatus?.zoomApiConfigured),
                    reuseBatchRoom: adminReuseBatchRoom,
                    manualMeetingUrl: sessMeetingUrl.trim() || undefined,
                    manualPasscode: sessPasscode.trim() || undefined,
                  });
                  setSessTitle('');
                  setSessSubjectName('');
                  setSessMeetingUrl('');
                  setSessPasscode('');
                  notifyToast(
                    `Live Zoom class scheduled (Zoom #${res.session.zoomMeetingNumber}) and notified ${res.session.allowedStudentUids?.length || 0} student(s) & ${res.session.linkedParentUids?.length || 0} parent(s).`
                  );
                } catch (err) {
                  notifyToast(err instanceof Error ? err.message : 'Unable to schedule live class.');
                } finally {
                  setCreatingAdminSession(false);
                }
              }}
              className="space-y-4 text-xs"
            >
              {integrationStatus && !integrationStatus.smsConfigured && !adminSmsBannerDismissed && (
                <div className="px-3 py-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg text-[11px] flex items-center justify-between gap-2">
                  <span>
                    SMS reminders optional: configure <code className="font-mono">TWILIO_*</code>,{' '}
                    <code className="font-mono">FAST2SMS_API_KEY</code>, or{' '}
                    <code className="font-mono">MSG91_*</code> in Secrets to enable automatic 30-min class SMS reminders.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminSmsBannerDismissed(true);
                      try {
                        localStorage.setItem('dqa_hide_admin_sms_warning', '1');
                      } catch {
                        // ignore
                      }
                    }}
                    className="shrink-0 font-semibold text-amber-950 underline cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">Batch / Group *</label>
                  <select
                    value={sessBatchId || batches[0]?.id || ''}
                    onChange={(e) => setSessBatchId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.studentUids.length} {b.studentUids.length === 1 ? 'student' : 'students'})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">Subject / Kitaab</label>
                  <input
                    type="text"
                    placeholder="e.g. Noorani Qaida / Tajweed"
                    value={sessSubjectName}
                    onChange={(e) => setSessSubjectName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">Session Topic *</label>
                  <input
                    type="text"
                    required
                    placeholder="Session Topic"
                    value={sessTitle}
                    onChange={(e) => setSessTitle(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Class Date</label>
                  <input
                    type="date"
                    value={sessDate}
                    onChange={(e) => setSessDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Start Time</label>
                  <input
                    type="time"
                    value={sessTime}
                    onChange={(e) => setSessTime(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Duration (Min)</label>
                  <input
                    type="number"
                    min={10}
                    max={240}
                    value={sessDur}
                    onChange={(e) => setSessDur(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">Zoom Link / Meeting ID (Optional)</label>
                  <input
                    type="text"
                    placeholder="https://zoom.us/j/... or 11-digit ID"
                    value={sessMeetingUrl}
                    onChange={(e) => setSessMeetingUrl(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Passcode (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. 786012"
                    value={sessPasscode}
                    onChange={(e) => setSessPasscode(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={adminReuseBatchRoom}
                  onChange={(e) => setAdminReuseBatchRoom(e.target.checked)}
                />
                <span>Use Batch&apos;s Recurring Room ID (only if no link/API)</span>
              </label>
              <div>
                <button
                  type="submit"
                  disabled={batches.length === 0 || creatingAdminSession}
                  className="px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {creatingAdminSession ? 'Scheduling...' : 'Schedule Session'}
                </button>
              </div>
            </form>
          </div>

          {activeZoomSession && (
            <ZoomLiveClassroom
              session={activeZoomSession}
              currentUser={admin}
              canHost
              onSessionUpdated={(updated) => setActiveZoomSession(updated)}
            />
          )}

          {adminPreviewRecordingSession && (
            <RecordedLecturePlayer
              session={adminPreviewRecordingSession}
              onClose={() => setAdminPreviewRecordingSession(null)}
            />
          )}

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {liveSessions.map((s) => {
              const hasPlayable = Boolean(
                (s.recordingUrl && isSafeHttpsUrl(s.recordingUrl)) ||
                  (s.recordingAudioUrl && isSafeHttpsUrl(s.recordingAudioUrl)) ||
                  (s.recordingFiles && s.recordingFiles.some((rf) => isSafeHttpsUrl(rf.playUrl) || isSafeHttpsUrl(rf.downloadUrl)))
              );
              const isPublished = s.recordingPublished !== false;
              const recLabel =
                s.recordingStatus === 'completed' || hasPlayable
                  ? 'RECORDING READY'
                  : s.recordingStatus === 'no_cloud_recording'
                    ? 'NO CLOUD RECORDING'
                    : (s.recordingStatus || 'none').toUpperCase();
              return (
              <div key={s.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900 text-sm">{s.title}</span>
                    <span
                      className={`font-mono uppercase text-[11px] font-bold ${
                        s.status === 'live'
                          ? 'text-red-700'
                          : s.status === 'completed'
                            ? 'text-emerald-700'
                            : s.status === 'cancelled'
                              ? 'text-slate-400'
                              : 'text-[#4C1D95]'
                      }`}
                    >
                      {s.status}
                    </span>
                    {s.status === 'scheduled' && (
                      <span
                        className={`px-2 py-0.5 text-[10px] font-semibold rounded ${
                          s.reminderSent30Min
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {s.reminderSent30Min ? 'SMS Sent' : 'Auto SMS 30m Before'}
                      </span>
                    )}
                  </div>
                  <div className="text-slate-500 tabular-nums">
                    {s.batchName} · {s.teacherName} · {formatSessionDateTime(s.scheduledDate, s.scheduledTime)} ({s.durationMinutes}m) · Zoom #{s.zoomMeetingNumber}
                  </div>
                  <div className="font-mono text-[11px] text-slate-600">
                    Attendees Joined: <strong>{s.attendeeUids?.length || 0}</strong> · Recording:{' '}
                    <strong className="uppercase">{recLabel}</strong>
                    {s.recordingStatusNote ? ` · ${s.recordingStatusNote}` : ''}
                  </div>
                  {adminUploadingRecId === s.id && (
                    <div className="text-[11px] text-[#4C1D95] font-medium tabular-nums">
                      Uploading class recording... {adminUploadingRecProgress}%
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {s.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => setActiveZoomSession(s)}
                      className="px-3 py-1.5 font-medium bg-[#4C1D95] text-white rounded-lg cursor-pointer"
                    >
                      Open Zoom Stage
                    </button>
                  )}
                  {hasPlayable && (
                    <>
                      <button
                        type="button"
                        onClick={() => setAdminPreviewRecordingSession(s)}
                        className="px-3 py-1.5 font-medium bg-[#064E3B] text-white rounded-lg cursor-pointer"
                      >
                        Watch Recording
                      </button>
                      <button
                        type="button"
                        disabled={adminTogglingRecId === s.id}
                        onClick={async () => {
                          setAdminTogglingRecId(s.id);
                          try {
                            await toggleSessionRecordingPublished(s.id, !isPublished);
                            notifyToast(!isPublished ? 'Published recording to Students.' : 'Hid recording from Students.');
                          } finally {
                            setAdminTogglingRecId(null);
                          }
                        }}
                        className={`px-2.5 py-1.5 rounded-lg border font-medium cursor-pointer ${
                          isPublished
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-slate-100 border-slate-300 text-slate-700'
                        }`}
                      >
                        {isPublished ? 'Published' : 'Hidden'}
                      </button>
                    </>
                  )}
                  {s.status === 'completed' && (
                    <label className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer font-medium">
                      <Upload className="w-3 h-3" />
                      <span>
                        {adminUploadingRecId === s.id
                          ? `${adminUploadingRecProgress}%`
                          : hasPlayable
                            ? 'Replace File'
                            : 'Upload Recording'}
                      </span>
                      <input
                        type="file"
                        accept="video/*,audio/*,.mp4,.webm,.m4a,.mp3,.wav"
                        disabled={adminUploadingRecId === s.id}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setAdminUploadingRecId(s.id);
                          setAdminUploadingRecProgress(0);
                          try {
                            const up = await uploadSessionRecordingBlob(s.id, file, file.name, (pct) =>
                              setAdminUploadingRecProgress(pct)
                            );
                            const isAudio =
                              file.type.startsWith('audio/') || /\.(mp3|m4a|wav|aac|ogg)$/i.test(file.name);
                            await attachSessionRecording({
                              sessionId: s.id,
                              ...(isAudio ? { recordingAudioUrl: up.downloadUrl } : { recordingUrl: up.downloadUrl }),
                              recordingSource: 'manual_upload',
                              recordingSizeBytes: up.sizeBytes,
                              recordingPublished: true,
                              statusNote: `Uploaded by Admin (${file.name}).`,
                            });
                            notifyToast(`Attached recording to "${s.title}".`);
                          } catch (err) {
                            notifyToast(err instanceof Error ? err.message : 'Unable to upload recording.');
                          } finally {
                            setAdminUploadingRecId(null);
                            setAdminUploadingRecProgress(0);
                          }
                        }}
                        className="sr-only"
                      />
                    </label>
                  )}
                  {s.status === 'scheduled' && (
                    <button
                      type="button"
                      disabled={adminSendingSmsId === s.id}
                      onClick={async () => {
                        setAdminSendingSmsId(s.id);
                        try {
                          const res = await sendManualClassSmsReminder(s, users);
                          notifyToast(
                            `Sent ${res.sentCount} SMS reminder(s) via ${res.provider.toUpperCase()} for "${s.title}".`
                          );
                        } catch (err) {
                          notifyToast(err instanceof Error ? err.message : 'Unable to send SMS reminder.');
                        } finally {
                          setAdminSendingSmsId(null);
                        }
                      }}
                      className="px-3 py-1.5 font-medium bg-amber-50 border border-amber-300 text-amber-900 rounded-lg hover:bg-amber-100 cursor-pointer disabled:opacity-50"
                    >
                      {adminSendingSmsId === s.id ? 'Sending SMS...' : 'Send SMS Reminder Now'}
                    </button>
                  )}
                  {(s.status === 'live' || s.status === 'scheduled') && (
                    <>
                      <button
                        type="button"
                        disabled={adminSessionBusyId === s.id}
                        onClick={async () => {
                          setAdminSessionBusyId(s.id);
                          try {
                            await endZoomLiveSession({ session: s });
                            notifyToast(`Ended class "${s.title}" and marked completed.`);
                          } catch (err) {
                            notifyToast(err instanceof Error ? err.message : 'Unable to end session.');
                          } finally {
                            setAdminSessionBusyId(null);
                          }
                        }}
                        className="px-3 py-1.5 font-medium border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                      >
                        End Class
                      </button>
                      <button
                        type="button"
                        disabled={adminSessionBusyId === s.id}
                        onClick={async () => {
                          setAdminSessionBusyId(s.id);
                          try {
                            await cancelLiveClassSession({ session: s, reason: 'Cancelled by Academy Admin.' });
                            notifyToast(`Cancelled "${s.title}".`);
                          } catch (err) {
                            notifyToast(err instanceof Error ? err.message : 'Unable to cancel session.');
                          } finally {
                            setAdminSessionBusyId(null);
                          }
                        }}
                        className="px-3 py-1.5 font-medium text-red-700 border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </>
                  )}
                  {s.status !== 'cancelled' && (
                    <button
                      type="button"
                      disabled={adminSessionSyncId === s.id}
                      onClick={async () => {
                        setAdminSessionSyncId(s.id);
                        try {
                          const res = await syncZoomSessionRecordings({
                            session: s,
                            canPersistToFirestore: true,
                          });
                          notifyToast(
                            res.recordingUrl || res.recordingAudioUrl
                              ? `Synced cloud recording for "${s.title}".`
                              : res.statusNote || `Recording status for "${s.title}": ${res.recordingStatus}.`
                          );
                        } catch (err) {
                          notifyToast(err instanceof Error ? err.message : 'Unable to sync Zoom recording.');
                        } finally {
                          setAdminSessionSyncId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 font-medium border border-purple-200 text-[#4C1D95] rounded-lg hover:bg-purple-50 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${adminSessionSyncId === s.id ? 'animate-spin' : ''}`} />
                      <span>Sync Recording</span>
                    </button>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 13. AUDIO LESSONS */}
      {activeTab === 'audio-lessons' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">Academy Audio Lessons ({audioLessons.length})</h2>
            {audioLessons.map((l) => (
              <div key={l.id} className="p-4 border border-slate-200 rounded-lg space-y-2 text-xs">
                <div className="flex justify-between font-bold text-slate-900">
                  <span>{l.title} ({l.surahOrLesson})</span>
                  <button
                    type="button"
                    onClick={() =>
                      void deleteDoc(doc(db, 'audio_lessons', l.id))
                        .then(() => notifyToast('Audio lesson deleted.'))
                        .catch((err) => notifyToast(err instanceof Error ? err.message : 'Unable to delete audio lesson.'))
                    }
                    className="text-red-600 font-normal hover:underline cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
                <AudioPlayer src={l.audioUrl} title={l.teacherName} knownDuration={l.durationSeconds} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 14. RECORDED LESSONS */}
      {activeTab === 'recorded-lessons' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">Recorded Video Library ({recordedLessons.length})</h2>
          </div>
          <div className="divide-y divide-slate-200">
            {recordedLessons.map((v) => (
              <div key={v.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                <div>
                  <div className="font-bold text-slate-900">{v.title}</div>
                  <div className="text-slate-500">
                    {v.courseTitle} · {v.chapterName} · By {v.teacherName}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void updateDoc(doc(db, 'recorded_lessons', v.id), { isPublished: !v.isPublished })
                        .then(() => notifyToast(`Video ${v.isPublished ? 'unpublished' : 'published'}.`))
                        .catch((err) => notifyToast(err instanceof Error ? err.message : 'Unable to update video status.'))
                    }
                    className="px-3 py-1.5 border border-slate-200 rounded-lg cursor-pointer"
                  >
                    {v.isPublished ? 'Unpublish' : 'Publish'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void deleteDoc(doc(db, 'recorded_lessons', v.id))
                        .then(() => notifyToast('Recorded lesson deleted.'))
                        .catch((err) => notifyToast(err instanceof Error ? err.message : 'Unable to delete recorded lesson.'))
                    }
                    className="px-3 py-1.5 text-red-700 border border-red-200 rounded-lg cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 15. HOMEWORK */}
      {activeTab === 'homework' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">
              Homework Oversight ({homework.length} Assigned · {hwSubmissions.length} Submitted)
            </h2>
          </div>
          <div className="divide-y divide-slate-200">
            {homework.map((h) => (
              <div key={h.id} className="p-4 flex justify-between text-xs">
                <div>
                  <div className="font-bold text-slate-900">{h.title}</div>
                  <div className="text-slate-500">{h.batchName} · {h.teacherName} · Due {h.dueDate}</div>
                </div>
                <span className="font-mono text-[#4C1D95]">
                  {hwSubmissions.filter((s) => s.homeworkId === h.id).length} submissions
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 16. ATTENDANCE (WITH ADMIN OVERRIDE) */}
      {activeTab === 'attendance' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Attendance Records &amp; Admin Correction</h2>
              <p className="text-xs text-slate-500">Overall Academy Attendance: {overallAttendancePct}%</p>
            </div>
          </div>
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-3 px-6">Date</th>
                <th className="py-3 px-6">Student</th>
                <th className="py-3 px-6">Batch</th>
                <th className="py-3 px-6">Status (Admin Override)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {attendance.slice(0, 60).map((a) => (
                <tr key={a.id}>
                  <td className="py-3 px-6 font-mono">{a.date}</td>
                  <td className="py-3 px-6 font-semibold">{a.studentName}</td>
                  <td className="py-3 px-6">{a.batchName}</td>
                  <td className="py-3 px-6">
                    <select
                      value={a.status}
                      onChange={async (e) => {
                        const next = e.target.value as AttendanceStatus;
                        try {
                          await updateDoc(doc(db, 'attendance', a.id), {
                            status: next,
                            correctedByAdmin: true,
                            updatedAt: serverTimestamp(),
                          });
                          notifyToast(`Corrected ${a.studentName} attendance on ${a.date} -> ${next}`);
                        } catch (err) {
                          notifyToast(err instanceof Error ? err.message : 'Unable to update attendance.');
                        }
                      }}
                      className="px-2.5 py-1 border border-slate-200 rounded bg-white"
                    >
                      <option value="present">present</option>
                      <option value="absent">absent</option>
                      <option value="late">late</option>
                      <option value="leave">leave</option>
                      <option value="excused">excused</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 17. STUDENT PROGRESS */}
      {activeTab === 'student-progress' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">Student Learning Progress Registry</h2>
          </div>
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-3 px-6">Student</th>
                <th className="py-3 px-6">Course</th>
                <th className="py-3 px-6">Current Lesson</th>
                <th className="py-3 px-6 text-right">Tajweed</th>
                <th className="py-3 px-6 text-right">Completion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {progressRecords.map((p) => (
                <tr key={p.id}>
                  <td className="py-3 px-6 font-semibold">{p.studentName}</td>
                  <td className="py-3 px-6">{p.courseTitle}</td>
                  <td className="py-3 px-6">{p.currentLesson}</td>
                  <td className="py-3 px-6 text-right font-mono">{p.tajweedScorePct}%</td>
                  <td className="py-3 px-6 text-right font-mono font-bold">{p.overallPct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 18. EXAMS & RESULTS */}
      {activeTab === 'exams' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">
              Exams ({exams.length}) &amp; Published Results ({examResults.length})
            </h2>
          </div>
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-3 px-6">Student</th>
                <th className="py-3 px-6">Exam</th>
                <th className="py-3 px-6 text-right">Score</th>
                <th className="py-3 px-6 text-center">Grade</th>
                <th className="py-3 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {examResults.map((r) => (
                <tr key={r.id}>
                  <td className="py-3 px-6 font-semibold">{r.studentName}</td>
                  <td className="py-3 px-6">{r.examTitle}</td>
                  <td className="py-3 px-6 text-right font-mono">{r.marksObtained}/{r.maxMarks}</td>
                  <td className="py-3 px-6 text-center font-bold">{r.grade}</td>
                  <td className="py-3 px-6 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        setPrintableDoc({
                          type: 'report_card',
                          studentName: r.studentName,
                          results: examResults.filter((x) => x.studentUid === r.studentUid),
                        })
                      }
                      className="text-[#4C1D95] font-medium hover:underline cursor-pointer"
                    >
                      Report Card
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* DEDICATED FEE MANAGEMENT MODULE (SEPARATE FROM ADMISSIONS) */}
      {activeTab === 'fee-management' && (() => {
        const feeRows = students.map((stu) => {
          const stuFees = feeRecords.filter((f) => f.studentUid === stu.uid);
          const admFees = stuFees.filter((f) => f.feeType === 'admission');
          const monthlyFees = stuFees.filter((f) => f.feeType === 'monthly');
          const booksFees = stuFees.filter((f) => f.feeType === 'books' || (f.booksFeeInr || 0) > 0);
          const additionalFees = stuFees.filter((f) => f.feeType === 'additional' || (f.additionalFeeInr || 0) > 0);

          const outstandingInr = stuFees
            .filter((f) => !isFeeSettledStatus(f.status) && f.status !== 'refunded')
            .reduce((sum, f) => sum + Math.max(0, f.totalAmountInr - (f.paidAmountInr || 0)), 0);
          const totalPaidInr = stuFees.reduce((sum, f) => sum + (f.paidAmountInr || 0), 0);
          const totalDiscountInr = stuFees.reduce((sum, f) => sum + (f.discountInr || 0), 0);

          const hasOverdue = stuFees.some(
            (f) => computeEffectiveFeeStatus(f, feeSettings.gracePeriodDays) === 'overdue'
          );
          const hasPending = stuFees.some(
            (f) => !isFeeSettledStatus(f.status) && f.status !== 'refunded'
          );

          const paidInvoices = stuFees
            .filter((f) => (f.paidAmountInr || 0) > 0)
            .sort((a, b) => getDocTimestampMs(b.paidAt || b.updatedAt, b.id) - getDocTimestampMs(a.paidAt || a.updatedAt, a.id));
          const latestPaid = paidInvoices[0];
          const latestTxId =
            latestPaid?.transactionId ||
            latestPaid?.upiTransactionRef ||
            latestPaid?.razorpayPaymentId ||
            latestPaid?.receiptNumber ||
            '—';
          const lastPayMs = latestPaid ? getDocTimestampMs(latestPaid.paidAt || latestPaid.updatedAt) : 0;
          const lastPayDate = lastPayMs > 0 ? new Date(lastPayMs).toLocaleDateString('en-IN') : '—';

          const courseTitle =
            courses.find((c) => c.id === stu.currentCourseId)?.title ||
            stuFees[0]?.courseTitle ||
            'Unassigned';

          const statusBucket: 'paid' | 'pending' | 'overdue' = hasOverdue
            ? 'overdue'
            : hasPending
              ? 'pending'
              : 'paid';

          const admState =
            admFees.length === 0
              ? '—'
              : admFees.every((f) => isFeeSettledStatus(f.status))
                ? 'Paid'
                : 'Pending';

          const monthlyState =
            monthlyFees.length === 0
              ? '—'
              : monthlyFees.some((f) => computeEffectiveFeeStatus(f, feeSettings.gracePeriodDays) === 'overdue')
                ? 'Overdue'
                : monthlyFees.every((f) => isFeeSettledStatus(f.status))
                  ? 'Paid'
                  : 'Pending';

          const booksState =
            booksFees.length === 0
              ? '—'
              : booksFees.every((f) => isFeeSettledStatus(f.status))
                ? 'Paid'
                : 'Pending';

          return {
            stu,
            stuFees,
            courseTitle,
            admState,
            monthlyState,
            booksState,
            additionalTotal: additionalFees.reduce((s, f) => s + (f.additionalFeeInr ?? (f.feeType === 'additional' ? f.totalAmountInr : 0)), 0),
            totalDiscountInr,
            lastPayDate,
            totalPaidInr,
            latestTxId,
            outstandingInr,
            statusBucket,
          };
        });

        const paidStudentsCount = feeRows.filter((r) => r.statusBucket === 'paid' && r.totalPaidInr > 0).length;
        const pendingStudentsCount = feeRows.filter((r) => r.statusBucket === 'pending').length;
        const overdueStudentsCount = feeRows.filter((r) => r.statusBucket === 'overdue').length;

        const filteredRows = feeRows.filter((r) => {
          if (ledgerFilter !== 'all' && r.statusBucket !== ledgerFilter) return false;
          const q = ledgerSearch.trim().toLowerCase();
          if (!q) return true;
          return (
            r.stu.displayName.toLowerCase().includes(q) ||
            (r.stu.studentCode || '').toLowerCase().includes(q) ||
            r.courseTitle.toLowerCase().includes(q) ||
            r.latestTxId.toLowerCase().includes(q)
          );
        });

        return (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Fee Management &amp; Dynamic Billing</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Configure Admission Fee (₹500), Monthly Tuition, Books &amp; Additional Charges, Dynamic UPI QR, 5th-of-month billing, and student-wise ledgers.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={syncingOverdue}
                    onClick={async () => {
                      setSyncingOverdue(true);
                      try {
                        const count = await syncOverdueFeeStatuses(
                          admin,
                          feeRecords,
                          feeSettings.gracePeriodDays
                        );
                        notifyToast(
                          count > 0
                            ? `Marked ${count} unpaid past-due invoice(s) as Overdue.`
                            : 'All unpaid invoices are currently within grace period.'
                        );
                      } catch (err) {
                        notifyToast(err instanceof Error ? err.message : 'Unable to sync overdue invoices.');
                      } finally {
                        setSyncingOverdue(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-red-200 bg-red-50 text-red-800 rounded-lg hover:bg-red-100 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingOverdue ? 'animate-spin' : ''}`} />
                    <span>{syncingOverdue ? 'Syncing...' : 'Sync Overdue Invoices'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={reminderBusy}
                    onClick={async () => {
                      setReminderBusy(true);
                      try {
                        const count = await sendPendingFeeReminders(feeRecords);
                        notifyToast(
                          count > 0
                            ? `Sent pending fee reminder notifications for ${count} unpaid invoice(s).`
                            : 'No unpaid invoices require reminders.'
                        );
                      } finally {
                        setReminderBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-purple-200 bg-purple-50 text-[#4C1D95] rounded-lg hover:bg-purple-100 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>{reminderBusy ? 'Sending...' : 'Send Fee Reminders'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                <div className="p-4 border border-slate-200 rounded-xl bg-slate-50">
                  <div className="text-slate-500">Total Collected</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                    ₹{collectedFeesTotal.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="p-4 border border-slate-200 rounded-xl bg-slate-50">
                  <div className="text-slate-500">Remaining Outstanding</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1">
                    ₹{pendingFeesTotal.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="p-4 border border-slate-200 rounded-xl bg-slate-50">
                  <div className="text-slate-500">Paid Students</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {paidStudentsCount}
                  </div>
                </div>
                <div className="p-4 border border-slate-200 rounded-xl bg-slate-50">
                  <div className="text-slate-500">Pending Students</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1">
                    {pendingStudentsCount}
                  </div>
                </div>
                <div className="p-4 border border-slate-200 rounded-xl bg-slate-50">
                  <div className="text-slate-500">Overdue Students</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-red-700 mt-1">
                    {overdueStudentsCount}
                  </div>
                </div>
              </div>
            </div>

            {/* DYNAMIC FEE SETTINGS & UPI CONFIGURATION */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingFeeSettings(true);
                try {
                  await saveAcademyFeeSettings(admin, feeSettingsDraft);
                  notifyToast(
                    `Fee settings saved (Admission Fee ₹${feeSettingsDraft.admissionFeeInr}). Updates apply to new QRs & invoices only.`
                  );
                } catch (err) {
                  notifyToast(err instanceof Error ? err.message : 'Unable to save fee settings.');
                } finally {
                  setSavingFeeSettings(false);
                }
              }}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Dynamic Fee Structure &amp; UPI QR Configuration
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Fee updates automatically reflect on new Admission QRs and newly generated invoices without altering historical paid records.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={savingFeeSettings}
                  className="px-4 py-2 text-xs font-semibold bg-[#4C1D95] text-white rounded-lg hover:bg-[#3B0764] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {savingFeeSettings ? 'Saving Settings...' : 'Save Fee Settings'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Admission Fee (₹)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={feeSettingsDraft.admissionFeeInr}
                    onChange={(e) =>
                      setFeeSettingsDraft((p) => ({ ...p, admissionFeeInr: Math.max(0, Number(e.target.value)) }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Default Monthly Tuition (₹)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={feeSettingsDraft.defaultMonthlyTuitionFeeInr}
                    onChange={(e) =>
                      setFeeSettingsDraft((p) => ({
                        ...p,
                        defaultMonthlyTuitionFeeInr: Math.max(0, Number(e.target.value)),
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Books &amp; Study Material Fee (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={feeSettingsDraft.booksFeeInr}
                    onChange={(e) =>
                      setFeeSettingsDraft((p) => ({ ...p, booksFeeInr: Math.max(0, Number(e.target.value)) }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Default Discount (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={feeSettingsDraft.defaultDiscountInr}
                    onChange={(e) =>
                      setFeeSettingsDraft((p) => ({
                        ...p,
                        defaultDiscountInr: Math.max(0, Number(e.target.value)),
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Additional Fee (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={feeSettingsDraft.additionalFeeInr}
                    onChange={(e) =>
                      setFeeSettingsDraft((p) => ({
                        ...p,
                        additionalFeeInr: Math.max(0, Number(e.target.value)),
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Additional Fee Label</label>
                  <input
                    type="text"
                    value={feeSettingsDraft.additionalFeeLabel}
                    onChange={(e) =>
                      setFeeSettingsDraft((p) => ({ ...p, additionalFeeLabel: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Monthly Billing Day (1–28)</label>
                  <input
                    type="number"
                    min={1}
                    max={28}
                    value={feeSettingsDraft.monthlyBillingDay}
                    onChange={(e) =>
                      setFeeSettingsDraft((p) => ({
                        ...p,
                        monthlyBillingDay: Math.min(28, Math.max(1, Number(e.target.value) || 5)),
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Overdue Grace Period (Days)</label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={feeSettingsDraft.gracePeriodDays}
                    onChange={(e) =>
                      setFeeSettingsDraft((p) => ({
                        ...p,
                        gracePeriodDays: Math.min(60, Math.max(0, Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Dynamic UPI ID (VPA)</label>
                  <input
                    type="text"
                    placeholder="academy@upi"
                    value={feeSettingsDraft.upiId}
                    onChange={(e) => setFeeSettingsDraft((p) => ({ ...p, upiId: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">UPI Payee Name</label>
                  <input
                    type="text"
                    value={feeSettingsDraft.upiPayeeName}
                    onChange={(e) =>
                      setFeeSettingsDraft((p) => ({ ...p, upiPayeeName: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2 flex items-end">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 font-medium cursor-pointer pb-2">
                    <input
                      type="checkbox"
                      checked={feeSettingsDraft.razorpayQrEnabled}
                      onChange={(e) =>
                        setFeeSettingsDraft((p) => ({ ...p, razorpayQrEnabled: e.target.checked }))
                      }
                    />
                    <span>Enable Razorpay Single-Use Fixed-Amount QR (auto-verifies via webhook)</span>
                  </label>
                </div>
              </div>

              {courses.length > 0 && (
                <div className="border-t border-slate-200 pt-4 space-y-2">
                  <div className="text-xs font-semibold text-slate-800">
                    Per-Course Monthly Tuition Fee Overrides (INR)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    {courses.map((c) => {
                      const val =
                        feeSettingsDraft.courseMonthlyFees?.[c.id] ??
                        c.monthlyFeeInr ??
                        feeSettingsDraft.defaultMonthlyTuitionFeeInr;
                      return (
                        <div key={c.id} className="p-3 border border-slate-200 rounded-lg bg-slate-50 space-y-1">
                          <div className="font-semibold text-slate-900 truncate">{c.title}</div>
                          <input
                            type="number"
                            min={0}
                            value={val}
                            onChange={(e) => {
                              const nextAmt = Math.max(0, Number(e.target.value));
                              setFeeSettingsDraft((p) => ({
                                ...p,
                                courseMonthlyFees: {
                                  ...(p.courseMonthlyFees || {}),
                                  [c.id]: nextAmt,
                                },
                              }));
                            }}
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white font-mono tabular-nums"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </form>

            {/* 5TH-OF-MONTH BILLING BATCH GENERATOR */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Monthly Fee Cycle Generator (Billing Day: {feeSettings.monthlyBillingDay}th)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automatically calculates each student&apos;s course fee using the live Fee Settings above and optional Books / Additional fee components.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Billing Month</label>
                  <input
                    type="month"
                    value={billingMonth}
                    onChange={(e) => setBillingMonth(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={feeDueDate}
                    onChange={(e) => setFeeDueDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Override Discount (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={feeDiscount}
                    onChange={(e) => setFeeDiscount(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const count = await generateMonthlyFeesForStudents({
                          admin,
                          billingMonth,
                          dueDate: feeDueDate,
                          students,
                          courses,
                          discountInr: feeDiscount,
                          feeSettings,
                          includeBooksFee: includeBooksInBatch,
                          includeAdditionalFee: includeAdditionalInBatch,
                        });
                        notifyToast(`Generated ${count} monthly fee invoices for ${billingMonth}.`);
                      } catch (err) {
                        notifyToast(err instanceof Error ? err.message : 'Unable to generate monthly fees.');
                      }
                    }}
                    className="w-full px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer hover:bg-[#3B0764] whitespace-nowrap"
                  >
                    Generate Monthly Fees
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-5 text-xs text-slate-700">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeBooksInBatch}
                    onChange={(e) => setIncludeBooksInBatch(e.target.checked)}
                  />
                  <span>Include Books Fee (+₹{feeSettings.booksFeeInr.toLocaleString('en-IN')})</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeAdditionalInBatch}
                    onChange={(e) => setIncludeAdditionalInBatch(e.target.checked)}
                  />
                  <span>
                    Include {feeSettings.additionalFeeLabel || 'Additional Fee'} (+₹{feeSettings.additionalFeeInr.toLocaleString('en-IN')})
                  </span>
                </label>
              </div>
            </div>

            {/* STUDENT-WISE FEE TRACKING LEDGER */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Student-Wise Fee Ledger</h3>
                  <p className="text-xs text-slate-500">
                    Click any student&apos;s Manage button to inspect full invoice history, verify UPI UTRs, issue Books/Additional charges, or print receipts.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="search"
                    placeholder="Search student, ID, or Txn..."
                    value={ledgerSearch}
                    onChange={(e) => setLedgerSearch(e.target.value)}
                    className="px-3 py-1.5 border border-slate-200 rounded-lg w-52"
                  />
                  <div className="flex gap-1 bg-slate-100 p-1 rounded-lg">
                    {(['all', 'paid', 'pending', 'overdue'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setLedgerFilter(f)}
                        className={`px-2.5 py-1 rounded capitalize cursor-pointer ${
                          ledgerFilter === f ? 'bg-white font-semibold text-slate-900' : 'text-slate-600'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsvReport(
                        `student-fee-ledger-${billingMonth}.csv`,
                        [
                          'Student',
                          'Code',
                          'Course',
                          'Admission Fee',
                          'Monthly Fee',
                          'Books Fee',
                          'Additional INR',
                          'Discount INR',
                          'Last Payment Date',
                          'Paid INR',
                          'Transaction ID',
                          'Outstanding INR',
                        ],
                        filteredRows.map((r) => [
                          r.stu.displayName,
                          r.stu.studentCode || '',
                          r.courseTitle,
                          r.admState,
                          r.monthlyState,
                          r.booksState,
                          r.additionalTotal,
                          r.totalDiscountInr,
                          r.lastPayDate,
                          r.totalPaidInr,
                          r.latestTxId,
                          r.outstandingInr,
                        ])
                      )
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-3 px-4">Student</th>
                      <th className="py-3 px-4">Course</th>
                      <th className="py-3 px-4">Adm</th>
                      <th className="py-3 px-4">Monthly</th>
                      <th className="py-3 px-4">Books</th>
                      <th className="py-3 px-4 text-right">Addl / Disc</th>
                      <th className="py-3 px-4">Last Pay Date</th>
                      <th className="py-3 px-4 text-right">Paid</th>
                      <th className="py-3 px-4">Transaction ID</th>
                      <th className="py-3 px-4 text-right">Balance</th>
                      <th className="py-3 px-4 text-right">History</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredRows.length === 0 ? (
                      <tr>
                        <td colSpan={11} className="py-8 text-center text-slate-500">
                          No students match this fee filter.
                        </td>
                      </tr>
                    ) : (
                      filteredRows.map((r) => (
                        <tr key={r.stu.uid} className="hover:bg-slate-50">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">{r.stu.displayName}</div>
                            {r.stu.studentCode && (
                              <div className="font-mono text-[11px] text-slate-500">{r.stu.studentCode}</div>
                            )}
                          </td>
                          <td className="py-3 px-4">{r.courseTitle}</td>
                          <td className="py-3 px-4">
                            <span
                              className={`font-semibold ${
                                r.admState === 'Paid'
                                  ? 'text-emerald-700'
                                  : r.admState === 'Pending'
                                    ? 'text-amber-700'
                                    : 'text-slate-400'
                              }`}
                            >
                              {r.admState}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`font-semibold ${
                                r.monthlyState === 'Paid'
                                  ? 'text-emerald-700'
                                  : r.monthlyState === 'Overdue'
                                    ? 'text-red-700'
                                    : r.monthlyState === 'Pending'
                                      ? 'text-amber-700'
                                      : 'text-slate-400'
                              }`}
                            >
                              {r.monthlyState}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`font-semibold ${
                                r.booksState === 'Paid'
                                  ? 'text-emerald-700'
                                  : r.booksState === 'Pending'
                                    ? 'text-amber-700'
                                    : 'text-slate-400'
                              }`}
                            >
                              {r.booksState}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                            {r.additionalTotal > 0 ? `+₹${r.additionalTotal}` : '—'}
                            {r.totalDiscountInr > 0 ? ` / -₹${r.totalDiscountInr}` : ''}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-600">{r.lastPayDate}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                            ₹{r.totalPaidInr.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-600">{r.latestTxId}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                            <span className={r.outstandingInr > 0 ? 'text-red-700' : 'text-emerald-700'}>
                              ₹{r.outstandingInr.toLocaleString('en-IN')}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => setLedgerModalStudent(r.stu)}
                              className="px-2.5 py-1.5 bg-[#4C1D95] text-white rounded-lg hover:bg-[#3B0764] cursor-pointer whitespace-nowrap"
                            >
                              Manage ({r.stuFees.length})
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 19. MONTHLY FEES & 20. PAYMENTS */}
      {(activeTab === 'monthly-fees' || activeTab === 'payments') && (
        <div className="space-y-6">
          {activeTab === 'monthly-fees' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-bold text-slate-900">Generate Monthly Fee Invoices</h2>
                  <button
                    type="button"
                    disabled={reminderBusy}
                    onClick={async () => {
                      setReminderBusy(true);
                      try {
                        const count = await sendPendingFeeReminders(feeRecords);
                        notifyToast(
                          count > 0
                            ? `Sent pending fee reminder notifications for ${count} unpaid invoice(s).`
                            : 'No unpaid fee invoices require reminders.'
                        );
                      } finally {
                        setReminderBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-purple-200 bg-purple-50 text-[#4C1D95] rounded-lg hover:bg-purple-100 cursor-pointer disabled:opacity-50"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>{reminderBusy ? 'Sending...' : 'Send Pending Fee Reminders'}</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                  <input
                    type="month"
                    value={billingMonth}
                    onChange={(e) => setBillingMonth(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                  <input
                    type="date"
                    value={feeDueDate}
                    onChange={(e) => setFeeDueDate(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="Optional Discount (INR)"
                    value={feeDiscount}
                    onChange={(e) => setFeeDiscount(Number(e.target.value))}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const count = await generateMonthlyFeesForStudents({
                          admin,
                          billingMonth,
                          dueDate: feeDueDate,
                          students,
                          courses,
                          discountInr: feeDiscount,
                          feeSettings,
                        });
                        notifyToast(`Generated ${count} monthly invoices for ${billingMonth}.`);
                      } catch (err) {
                        notifyToast(err instanceof Error ? err.message : 'Unable to generate monthly fees.');
                      }
                    }}
                    className="px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer"
                  >
                    Generate Monthly Fees
                  </button>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h3 className="text-sm font-bold text-slate-900">Create Custom Student Fee Invoice</h3>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const stu = students.find((s) => s.uid === custFeeStudentUid);
                    if (!stu) return;
                    const course = courses.find((c) => c.id === stu.currentCourseId) || courses[0];
                    if (!course) return;
                    setCustFeeBusy(true);
                    try {
                      const id = await createCustomFeeInvoice({
                        admin,
                        student: stu,
                        course,
                        feeType: custFeeType,
                        billingMonth: custFeeMonth,
                        amountInr: custFeeAmount,
                        discountInr: custFeeDiscount,
                        dueDate: custFeeDueDate,
                        notes: custFeeNotes.trim() || undefined,
                      });
                      setCustFeeNotes('');
                      notifyToast(`Custom fee invoice created (${id}) and sent to student & linked parents.`);
                    } catch (err) {
                      notifyToast(err instanceof Error ? err.message : 'Unable to create custom fee.');
                    } finally {
                      setCustFeeBusy(false);
                    }
                  }}
                  className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
                >
                  <select
                    required
                    value={custFeeStudentUid}
                    onChange={(e) => setCustFeeStudentUid(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Select Student...</option>
                    {students.map((s) => (
                      <option key={s.uid} value={s.uid}>
                        {s.displayName} ({s.studentCode || s.email})
                      </option>
                    ))}
                  </select>
                  <select
                    value={custFeeType}
                    onChange={(e) => setCustFeeType(e.target.value as FeeRecord['feeType'])}
                    className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="monthly">Monthly Tuition</option>
                    <option value="admission">Admission Fee</option>
                    <option value="books">Books &amp; Study Material</option>
                    <option value="additional">Additional Fee</option>
                    <option value="exam">Exam Fee</option>
                    <option value="other">Other Fee</option>
                  </select>
                  <input
                    type="text"
                    required
                    placeholder="Billing Label (e.g. 2026-12)"
                    value={custFeeMonth}
                    onChange={(e) => setCustFeeMonth(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                  <input
                    type="number"
                    required
                    min={0}
                    placeholder="Amount (INR)"
                    value={custFeeAmount}
                    onChange={(e) => setCustFeeAmount(Number(e.target.value))}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="Discount (INR)"
                    value={custFeeDiscount}
                    onChange={(e) => setCustFeeDiscount(Number(e.target.value))}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                  <input
                    type="date"
                    required
                    value={custFeeDueDate}
                    onChange={(e) => setCustFeeDueDate(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="Notes (Optional)"
                    value={custFeeNotes}
                    onChange={(e) => setCustFeeNotes(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={custFeeBusy}
                    className="px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {custFeeBusy ? 'Creating...' : 'Create Invoice'}
                  </button>
                </form>
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-900">
                {activeTab === 'payments' ? 'Completed Payments' : 'All Fee Invoices'}
              </h3>
              {activeTab === 'monthly-fees' && (
                <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-lg text-xs">
                  {(['all', 'pending', 'payment_initiated', 'paid', 'verified', 'rejected', 'refunded'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setFeeStatusFilter(s)}
                      className={`px-2.5 py-1 rounded capitalize cursor-pointer ${
                        feeStatusFilter === s ? 'bg-white font-semibold' : 'text-slate-600'
                      }`}
                    >
                      {s === 'all' ? 'All' : getFeeStatusLabel(s)}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-3 px-6">Student</th>
                    <th className="py-3 px-6">Month &amp; Type</th>
                    <th className="py-3 px-6 text-right">Total</th>
                    <th className="py-3 px-6 text-right">Paid</th>
                    <th className="py-3 px-6">Status / Receipt Ref</th>
                    <th className="py-3 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {feeRecords
                    .filter((f) => {
                      if (activeTab === 'payments') return (f.paidAmountInr || 0) > 0;
                      if (feeStatusFilter === 'all') return true;
                      if (feeStatusFilter === 'pending') {
                        return (
                          f.status === 'pending' ||
                          f.status === 'unpaid' ||
                          f.status === 'partial' ||
                          f.status === 'overdue'
                        );
                      }
                      return f.status === feeStatusFilter;
                    })
                    .map((f) => {
                      const settled = isFeeSettledStatus(f.status);
                      return (
                        <tr key={f.id}>
                          <td className="py-3 px-6 font-semibold">
                            {f.studentName}
                            {f.paymentMethod === 'demo_simulated' && (
                              <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-900 rounded">
                                DEMO SIMULATED
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-6">{f.billingMonth} ({f.feeType})</td>
                          <td className="py-3 px-6 text-right font-mono">₹{f.totalAmountInr.toLocaleString('en-IN')}</td>
                          <td className="py-3 px-6 text-right font-mono">₹{(f.paidAmountInr || 0).toLocaleString('en-IN')}</td>
                          <td className="py-3 px-6">
                            <div className="uppercase font-semibold">{getFeeStatusLabel(f.status)}</div>
                            {(f.receiptNumber || f.razorpayPaymentId || f.paymentMethod) && (
                              <div className="font-mono text-[11px] text-slate-500">
                                {f.paymentMethod ? f.paymentMethod.toUpperCase() : ''}
                                {f.receiptNumber ? ` · #${f.receiptNumber}` : ''}
                                {f.razorpayPaymentId ? ` · ${f.razorpayPaymentId}` : ''}
                              </div>
                            )}
                            {(f.rejectionReason || f.refundReason) && (
                              <div className="text-[11px] text-red-700 mt-0.5">
                                {f.rejectionReason || f.refundReason}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-6 text-right space-y-1.5">
                            <div className="flex flex-wrap justify-end items-center gap-1.5">
                              <input
                                type="text"
                                placeholder="Review / refund note..."
                                value={feeReviewNoteMap[f.id] || ''}
                                onChange={(e) =>
                                  setFeeReviewNoteMap((prev) => ({ ...prev, [f.id]: e.target.value }))
                                }
                                className="w-36 px-2 py-1 border border-slate-200 rounded text-[11px]"
                              />
                              {!settled && f.status !== 'refunded' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={feeActionBusyId === f.id}
                                    onClick={() => {
                                      setFeeActionBusyId(f.id);
                                      void recordCashFeePayment({
                                        admin,
                                        fee: f,
                                        amountPaidInr: f.totalAmountInr - (f.paidAmountInr || 0),
                                        notes: feeReviewNoteMap[f.id] || undefined,
                                      })
                                        .then((r) => notifyToast(`Cash payment recorded (${r}).`))
                                        .catch((err) => notifyToast(err instanceof Error ? err.message : 'Unable to record cash payment.'))
                                        .finally(() => setFeeActionBusyId(null));
                                    }}
                                    className="px-2.5 py-1.5 bg-[#4C1D95] text-white rounded-lg cursor-pointer disabled:opacity-50"
                                  >
                                    Record Cash
                                  </button>
                                  {(f.isDemo || f.id.includes('-demo-')) && (
                                    <button
                                      type="button"
                                      disabled={feeActionBusyId === f.id}
                                      onClick={() => {
                                        setFeeActionBusyId(f.id);
                                        void adminSimulateDemoFeePayment({ admin, fee: f, markVerified: false })
                                          .then((r) =>
                                            notifyToast(`Demo simulated payment recorded (${r}) — clearly marked simulated.`)
                                          )
                                          .catch((err) => notifyToast(err instanceof Error ? err.message : 'Unable to simulate demo payment.'))
                                          .finally(() => setFeeActionBusyId(null));
                                      }}
                                      className="px-2.5 py-1.5 bg-amber-100 text-amber-950 border border-amber-300 rounded-lg font-medium cursor-pointer disabled:opacity-50"
                                    >
                                      Simulate Demo Pay
                                    </button>
                                  )}
                                </>
                              )}
                              {(f.status === 'paid' || f.status === 'payment_initiated') && (
                                <button
                                  type="button"
                                  disabled={feeActionBusyId === f.id}
                                  onClick={() => {
                                    setFeeActionBusyId(f.id);
                                    void adminReviewFeePayment({
                                      admin,
                                      fee: f,
                                      decision: 'verified',
                                      note: feeReviewNoteMap[f.id] || undefined,
                                    })
                                      .then(() => notifyToast(`Verified payment for ${f.studentName}.`))
                                      .catch((err) => notifyToast(err instanceof Error ? err.message : 'Unable to verify payment.'))
                                      .finally(() => setFeeActionBusyId(null));
                                  }}
                                  className="px-2.5 py-1.5 bg-emerald-700 text-white rounded-lg cursor-pointer disabled:opacity-50"
                                >
                                  Verify
                                </button>
                              )}
                              {(f.status === 'paid' || f.status === 'payment_initiated') && (
                                <button
                                  type="button"
                                  disabled={feeActionBusyId === f.id}
                                  onClick={() => {
                                    setFeeActionBusyId(f.id);
                                    void adminReviewFeePayment({
                                      admin,
                                      fee: f,
                                      decision: 'rejected',
                                      note: feeReviewNoteMap[f.id] || undefined,
                                    })
                                      .then(() => notifyToast(`Rejected payment for ${f.studentName}.`))
                                      .catch((err) => notifyToast(err instanceof Error ? err.message : 'Unable to reject payment.'))
                                      .finally(() => setFeeActionBusyId(null));
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-red-600 text-white rounded-lg cursor-pointer disabled:opacity-50"
                                >
                                  <XCircle className="w-3 h-3" />
                                  <span>Reject</span>
                                </button>
                              )}
                              {settled && (
                                <button
                                  type="button"
                                  disabled={feeActionBusyId === f.id}
                                  onClick={() => {
                                    setFeeActionBusyId(f.id);
                                    void adminReviewFeePayment({
                                      admin,
                                      fee: f,
                                      decision: 'refunded',
                                      note: feeReviewNoteMap[f.id] || undefined,
                                    })
                                      .then(() => notifyToast(`Refunded payment for ${f.studentName}.`))
                                      .catch((err) => notifyToast(err instanceof Error ? err.message : 'Unable to refund payment.'))
                                      .finally(() => setFeeActionBusyId(null));
                                  }}
                                  className="px-2.5 py-1.5 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                                >
                                  Refund
                                </button>
                              )}
                              {(f.paidAmountInr || 0) > 0 && f.status !== 'rejected' && (
                                <button
                                  type="button"
                                  onClick={() => setPrintableDoc({ type: 'receipt', fee: f })}
                                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg cursor-pointer"
                                >
                                  Receipt
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 21. EXPENSES */}
      {activeTab === 'expenses' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">Record Madrasa Expense</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const id = sanitizeId(`exp-${Date.now()}`);
                  await setDoc(doc(db, 'expenses', id), {
                    id,
                    title: expTitle.trim(),
                    category: expCat,
                    amountInr: expAmount,
                    expenseDate: expDate,
                    notes: expNotes.trim(),
                    recordedByUid: admin.uid,
                    createdAt: serverTimestamp(),
                  });
                  setExpTitle('');
                  setExpAmount(0);
                  setExpNotes('');
                  notifyToast('Expense recorded.');
                } catch (err) {
                  notifyToast(err instanceof Error ? err.message : 'Unable to record expense.');
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
            >
              <input
                type="text"
                required
                placeholder="Expense Title"
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <select
                value={expCat}
                onChange={(e) => setExpCat(e.target.value as ExpenseRecord['category'])}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="Teacher Honorarium">Teacher Honorarium</option>
                <option value="Technology & Zoom">Technology &amp; Zoom</option>
                <option value="Curriculum & Print">Curriculum &amp; Print</option>
                <option value="Operations">Operations</option>
                <option value="Scholarships">Scholarships</option>
              </select>
              <input
                type="number"
                required
                min={1}
                placeholder="Amount (INR)"
                value={expAmount}
                onChange={(e) => setExpAmount(Number(e.target.value))}
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
              <input type="date" value={expDate} onChange={(e) => setExpDate(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <button type="submit" className="sm:w-fit px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer">
                Add Expense
              </button>
            </form>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {expenses.map((ex) => (
              <div key={ex.id} className="p-4 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-slate-900">{ex.title}</div>
                  <div className="text-slate-500">{ex.category} · {ex.expenseDate}</div>
                </div>
                <div className="flex items-center gap-4">
                  <span className="font-mono font-bold">₹{ex.amountInr.toLocaleString('en-IN')}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void deleteDoc(doc(db, 'expenses', ex.id))
                        .then(() => notifyToast('Expense deleted.'))
                        .catch((err) => notifyToast(err instanceof Error ? err.message : 'Unable to delete expense.'))
                    }
                    className="text-red-600 hover:underline cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 22. FEE REPORTS */}
      {activeTab === 'fee-reports' && (() => {
        const selectedMonthFees = feeRecords.filter((f) => f.billingMonth === reportMonth);
        const selectedMonthCollected = selectedMonthFees.reduce((s, f) => s + (f.paidAmountInr || 0), 0);
        const selectedMonthExpenses = expenses
          .filter((ex) => (ex.expenseDate || '').startsWith(reportMonth))
          .reduce((s, ex) => s + (ex.amountInr || 0), 0);
        const netSurplus = collectedFeesTotal - totalExpenses;
        const formattedNetSurplus =
          netSurplus < 0
            ? `-₹${Math.abs(netSurplus).toLocaleString('en-IN')}`
            : `₹${netSurplus.toLocaleString('en-IN')}`;
        const settledCount = feeRecords.filter((f) => isFeeSettledStatus(f.status)).length;
        const pendingCount = feeRecords.filter((f) => !isFeeSettledStatus(f.status) && f.status !== 'refunded').length;

        return (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Fee &amp; Financial Reports</h2>
                  <p className="text-xs text-slate-500">
                    Real-time collections, outstanding dues, monthly breakdown ({settledCount} settled / {pendingCount} pending)
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-0.5">Report Month</label>
                    <input
                      type="month"
                      value={reportMonth}
                      onChange={(e) => setReportMonth(e.target.value)}
                      className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg font-mono"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsvReport(
                        `academy-fee-report-${reportMonth}.csv`,
                        ['Invoice', 'Student', 'Course', 'Type', 'Month', 'Total INR', 'Paid INR', 'Status'],
                        feeRecords.map((f) => [
                          f.id,
                          f.studentName,
                          f.courseTitle,
                          f.feeType,
                          f.billingMonth,
                          f.totalAmountInr,
                          f.paidAmountInr,
                          f.status,
                        ])
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer mt-4"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Fee CSV</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Collected Total (All-Time)</div>
                  <div className="text-xl font-bold font-mono text-emerald-700 mt-0.5">
                    ₹{collectedFeesTotal.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Month Collection ({reportMonth})</div>
                  <div className="text-xl font-bold font-mono text-[#3B0764] mt-0.5">
                    ₹{selectedMonthCollected.toLocaleString('en-IN')}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Month Expenses: ₹{selectedMonthExpenses.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Total Expenses</div>
                  <div className="text-xl font-bold font-mono text-slate-900 mt-0.5">
                    ₹{totalExpenses.toLocaleString('en-IN')}
                  </div>
                  <div className="text-[11px] text-amber-700 mt-0.5">
                    Pending Dues: ₹{pendingFeesTotal.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Net Surplus</div>
                  <div
                    className={`text-xl font-bold font-mono mt-0.5 ${
                      netSurplus < 0 ? 'text-red-600' : 'text-emerald-700'
                    }`}
                  >
                    {formattedNetSurplus}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4">Student</th>
                      <th className="py-2.5 px-4">Course &amp; Type</th>
                      <th className="py-2.5 px-4">Month</th>
                      <th className="py-2.5 px-4 text-right">Total</th>
                      <th className="py-2.5 px-4 text-right">Paid</th>
                      <th className="py-2.5 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {feeRecords.slice(0, 25).map((f) => (
                      <tr key={f.id}>
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{f.studentName}</td>
                        <td className="py-2.5 px-4">
                          {f.courseTitle} <span className="capitalize text-slate-500">({f.feeType})</span>
                        </td>
                        <td className="py-2.5 px-4 font-mono">{f.billingMonth}</td>
                        <td className="py-2.5 px-4 text-right font-mono">₹{f.totalAmountInr.toLocaleString('en-IN')}</td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold text-emerald-700">
                          ₹{(f.paidAmountInr || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-4 uppercase font-mono">{getFeeStatusLabel(f.status)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 23. STUDENT REPORTS */}
      {activeTab === 'student-reports' && (() => {
        const maleStuCount = students.filter((s) => s.gender === 'male').length;
        const femaleStuCount = students.filter((s) => s.gender === 'female').length;
        const approvedAdmCount = admissions.filter((a) => a.status === 'approved').length;
        const gradedHwCount = hwSubmissions.filter((h) => h.status === 'reviewed').length;

        return (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Student Academic &amp; Enrollment Reports</h2>
                  <p className="text-xs text-slate-500">
                    Real-time student enrollments, admissions pipeline, batch attendance, and assessments
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsvReport(
                      'academy-student-report.csv',
                      ['Student ID', 'Name', 'Gender', 'Course', 'Attendance %', 'Progress %', 'Active'],
                      students.map((s) => {
                        const stuAtt = attendance.filter((a) => a.studentUid === s.uid);
                        const stuAttPct =
                          stuAtt.length === 0
                            ? 100
                            : Math.round(
                                (stuAtt.filter((a) => a.status === 'present' || a.status === 'late').length /
                                  stuAtt.length) *
                                  100
                              );
                        const stuProg = progressRecords.find((p) => p.studentUid === s.uid);
                        return [
                          s.studentCode || s.uid,
                          s.displayName,
                          s.gender,
                          courses.find((c) => c.id === s.currentCourseId)?.title || s.currentCourseId || '',
                          `${stuAttPct}%`,
                          `${stuProg?.overallPct ?? 0}%`,
                          s.isActive ? 'Yes' : 'No',
                        ];
                      })
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Student CSV</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Enrolled Students</div>
                  <div className="text-xl font-bold font-mono text-slate-900 mt-0.5">{students.length}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Boys: {maleStuCount} · Girls: {femaleStuCount}
                  </div>
                </div>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Admissions Pipeline</div>
                  <div className="text-xl font-bold font-mono text-[#3B0764] mt-0.5">{approvedAdmCount}</div>
                  <div className="text-[11px] text-amber-700 mt-0.5">
                    Pending Review: {pendingAdmissionsCount}
                  </div>
                </div>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Overall Attendance Rate</div>
                  <div className="text-xl font-bold font-mono text-emerald-700 mt-0.5">{overallAttendancePct}%</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{attendance.length} logs</div>
                </div>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Assessments &amp; Sabaks</div>
                  <div className="text-xl font-bold font-mono text-slate-900 mt-0.5">{gradedHwCount}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Audio Sabaks: {audioSubmissions.length} · Exams: {examResults.length}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4">Student</th>
                      <th className="py-2.5 px-4">Gender</th>
                      <th className="py-2.5 px-4">Course</th>
                      <th className="py-2.5 px-4">Teacher</th>
                      <th className="py-2.5 px-4 text-right">Attendance</th>
                      <th className="py-2.5 px-4 text-right">Progress</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {students.slice(0, 30).map((s) => {
                      const stuAtt = attendance.filter((a) => a.studentUid === s.uid);
                      const stuAttPct =
                        stuAtt.length === 0
                          ? 100
                          : Math.round(
                              (stuAtt.filter((a) => a.status === 'present' || a.status === 'late').length /
                                stuAtt.length) *
                                100
                            );
                      const stuProg = progressRecords.find((p) => p.studentUid === s.uid);
                      return (
                        <tr key={s.uid}>
                          <td className="py-2.5 px-4 font-semibold text-slate-900">
                            {s.displayName}{' '}
                            {s.studentCode && <span className="font-mono text-[11px] text-slate-500">({s.studentCode})</span>}
                          </td>
                          <td className="py-2.5 px-4 capitalize">{s.gender}</td>
                          <td className="py-2.5 px-4">
                            {courses.find((c) => c.id === s.currentCourseId)?.title || s.currentCourseId || '—'}
                          </td>
                          <td className="py-2.5 px-4">{s.assignedTeacherName || 'Unassigned'}</td>
                          <td className="py-2.5 px-4 text-right font-mono">{stuAttPct}%</td>
                          <td className="py-2.5 px-4 text-right font-mono font-bold">{stuProg?.overallPct ?? 0}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 24. TEACHER REPORTS */}
      {activeTab === 'teacher-reports' && (() => {
        const approvedTeachersCount = teachers.filter((t) => t.approvalStatus === 'approved').length;
        const activeBatchesCount = batches.filter((b) => b.status === 'active').length;
        const totalPublishedLessons = audioLessons.length + recordedLessons.length + liveSessions.length;

        return (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Teacher Activity &amp; Teaching Reports</h2>
                  <p className="text-xs text-slate-500">
                    Real-time Ustadh / Ustadha workload, published Sabak lessons, live classes, and attendance logs
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsvReport(
                      'academy-teacher-report.csv',
                      ['Teacher', 'Gender', 'Approval', 'Batches', 'Students', 'Live Classes', 'Audio/Video', 'Audio Reviews', 'Attendance Logs'],
                      teachers.map((t) => {
                        const tBatches = batches.filter((b) => b.teacherUid === t.uid);
                        return [
                          t.displayName,
                          t.gender,
                          t.approvalStatus,
                          tBatches.length,
                          students.filter((s) => s.assignedTeacherUid === t.uid).length,
                          liveSessions.filter((ls) => ls.teacherUid === t.uid).length,
                          audioLessons.filter((al) => al.teacherUid === t.uid).length +
                            recordedLessons.filter((rl) => rl.teacherUid === t.uid).length,
                          audioSubmissions.filter((a) => a.teacherUid === t.uid && a.status !== 'pending_review').length,
                          attendance.filter((at) => at.teacherUid === t.uid).length,
                        ];
                      })
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Teacher CSV</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Faculty Directory</div>
                  <div className="text-xl font-bold font-mono text-slate-900 mt-0.5">{teachers.length}</div>
                  <div className="text-[11px] text-emerald-700 mt-0.5">
                    Approved: {approvedTeachersCount} · Pending: {pendingTeachersCount}
                  </div>
                </div>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Active Assigned Batches</div>
                  <div className="text-xl font-bold font-mono text-[#3B0764] mt-0.5">{activeBatchesCount}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Total Batches: {batches.length}</div>
                </div>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Published Lessons &amp; Classes</div>
                  <div className="text-xl font-bold font-mono text-emerald-700 mt-0.5">{totalPublishedLessons}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Audio: {audioLessons.length} · Video: {recordedLessons.length} · Live: {liveSessions.length}
                  </div>
                </div>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Attendance Records Marked</div>
                  <div className="text-xl font-bold font-mono text-slate-900 mt-0.5">{attendance.length}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Homework Assigned: {homework.length}</div>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4">Teacher</th>
                      <th className="py-2.5 px-4">Gender &amp; Status</th>
                      <th className="py-2.5 px-4 text-right">Batches</th>
                      <th className="py-2.5 px-4 text-right">Students</th>
                      <th className="py-2.5 px-4 text-right">Live Classes</th>
                      <th className="py-2.5 px-4 text-right">Audio Reviews</th>
                      <th className="py-2.5 px-4 text-right">Attendance Marked</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {teachers.map((t) => {
                      const tBatches = batches.filter((b) => b.teacherUid === t.uid).length;
                      const tStudents = students.filter((s) => s.assignedTeacherUid === t.uid).length;
                      const tLive = liveSessions.filter((ls) => ls.teacherUid === t.uid).length;
                      const tReviews = audioSubmissions.filter(
                        (a) => a.teacherUid === t.uid && a.status !== 'pending_review'
                      ).length;
                      const tAtt = attendance.filter((at) => at.teacherUid === t.uid).length;
                      return (
                        <tr key={t.uid}>
                          <td className="py-2.5 px-4 font-semibold text-slate-900">{t.displayName}</td>
                          <td className="py-2.5 px-4 capitalize">
                            {t.gender} · <span className="font-mono">{t.approvalStatus}</span>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono">{tBatches}</td>
                          <td className="py-2.5 px-4 text-right font-mono">{tStudents}</td>
                          <td className="py-2.5 px-4 text-right font-mono">{tLive}</td>
                          <td className="py-2.5 px-4 text-right font-mono">{tReviews}</td>
                          <td className="py-2.5 px-4 text-right font-mono font-bold">{tAtt}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 25. CERTIFICATES */}
      {activeTab === 'certificates' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">Issue Completion Certificate</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const stu = students.find((s) => s.uid === certStudentUid);
                const course = courses.find((c) => c.id === certCourseId) || courses[0];
                if (!stu || !course) return;
                try {
                  const rec = await issueStudentCertificate({
                    admin,
                    student: stu,
                    course,
                    grade: certGrade,
                    completionDate: certDate,
                  });
                  notifyToast(`Issued certificate ${rec.certificateNumber} to ${stu.displayName}.`);
                } catch (err) {
                  notifyToast(err instanceof Error ? err.message : 'Unable to issue certificate.');
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
            >
              <select
                required
                value={certStudentUid}
                onChange={(e) => setCertStudentUid(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select Student...</option>
                {students.map((s) => (
                  <option key={s.uid} value={s.uid}>{s.displayName}</option>
                ))}
              </select>
              <select
                value={certCourseId}
                onChange={(e) => setCertCourseId(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
              <input type="text" value={certGrade} onChange={(e) => setCertGrade(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input type="date" value={certDate} onChange={(e) => setCertDate(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <button type="submit" className="sm:w-fit px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer">
                Issue Certificate
              </button>
            </form>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {certificates.map((cert) => (
              <div key={cert.id} className="p-4 flex items-center justify-between text-xs">
                <div>
                  <div className="font-mono font-bold text-[#3B0764]">{cert.certificateNumber}</div>
                  <div className="font-semibold text-slate-900">{cert.studentName} · {cert.courseTitle}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setPrintableDoc({ type: 'certificate', cert })}
                  className="px-3 py-1.5 bg-[#4C1D95] text-white rounded-lg cursor-pointer"
                >
                  Print PDF
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 26. BOOKS LIBRARY */}
      {activeTab === 'library' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-base font-bold text-slate-900">Upload Books &amp; Qaida PDFs</h2>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const count = await seedFreeLibraryCatalog(admin);
                    notifyToast(`Seeded ${count} free Islamic library books across courses.`);
                  } catch (err) {
                    notifyToast(err instanceof Error ? err.message : 'Unable to seed free library books.');
                  }
                }}
                className="px-3.5 py-2 text-xs font-semibold border border-purple-200 bg-purple-50 text-[#4C1D95] rounded-lg hover:bg-purple-100 cursor-pointer"
              >
                Seed Free Islamic Books (7)
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!libFile) return;
                setUploadingLib(true);
                try {
                  const course = courses.find((c) => c.id === libCourseId) || courses[0];
                  const up = await uploadAcademyFile('academy/library', libFile);
                  const id = sanitizeId(`lib-${Date.now()}`);
                  await setDoc(doc(db, 'library_resources', id), {
                    id,
                    title: libTitle.trim(),
                    courseId: course.id,
                    courseTitle: course.title,
                    category: course.category,
                    author: libAuthor.trim(),
                    fileUrl: up.downloadUrl,
                    storagePath: up.storagePath,
                    fileName: up.fileName,
                    sizeBytes: up.sizeBytes,
                    uploadedByUid: admin.uid,
                    createdAt: serverTimestamp(),
                  });
                  setLibTitle('');
                  setLibFile(null);
                  notifyToast('Library book uploaded.');
                } catch (err) {
                  notifyToast(err instanceof Error ? err.message : 'Unable to upload library book.');
                } finally {
                  setUploadingLib(false);
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
            >
              <input type="text" required placeholder="Book / Worksheet Title" value={libTitle} onChange={(e) => setLibTitle(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <select value={libCourseId} onChange={(e) => setLibCourseId(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg bg-white">
                {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
              <input type="file" accept=".pdf,application/pdf" required onChange={(e) => setLibFile(e.target.files?.[0] || null)} className="px-3 py-1.5 border border-slate-200 rounded-lg" />
              <button type="submit" disabled={uploadingLib} className="sm:w-fit px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer">
                {uploadingLib ? 'Uploading...' : 'Upload Resource'}
              </button>
            </form>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {library.map((r) => (
              <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-bold text-slate-900">{r.title}</div>
                  <div className="text-slate-500">{r.courseTitle} · {r.author} · {r.fileName}</div>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setReadingBook(r)}
                    className="px-3 py-1.5 font-medium bg-[#4C1D95] text-white rounded-lg cursor-pointer"
                  >
                    Read / View
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void deleteDoc(doc(db, 'library_resources', r.id))
                        .then(() => notifyToast('Library resource deleted.'))
                        .catch((err) => notifyToast(err instanceof Error ? err.message : 'Unable to delete library resource.'))
                    }
                    className="text-red-600 hover:underline cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 27. NOTIFICATIONS */}
      {activeTab === 'notifications' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">Send Direct Notification</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!notifTargetUid) return;
                try {
                  await sendInAppNotification({
                    targetUid: notifTargetUid,
                    title: notifTitle,
                    message: notifMsg,
                    category: 'announcement',
                  });
                  setNotifTitle('');
                  setNotifMsg('');
                  notifyToast('Notification sent.');
                } catch (err) {
                  notifyToast(err instanceof Error ? err.message : 'Unable to send notification.');
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
            >
              <select required value={notifTargetUid} onChange={(e) => setNotifTargetUid(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg bg-white">
                <option value="">Select Recipient...</option>
                {users.map((u) => <option key={u.uid} value={u.uid}>{u.displayName} ({u.role})</option>)}
              </select>
              <input type="text" required placeholder="Title" value={notifTitle} onChange={(e) => setNotifTitle(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <input type="text" required placeholder="Message" value={notifMsg} onChange={(e) => setNotifMsg(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <button type="submit" className="sm:w-fit px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer">
                Send Notice
              </button>
            </form>
          </div>
          <NotificationsPanel
            notifications={adminNotifications}
            onOpenLinkTab={(tabId) => setActiveTab(tabId)}
          />
        </div>
      )}

      {/* 28. ANNOUNCEMENTS */}
      {activeTab === 'announcements' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">Publish Academy Announcement</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const id = sanitizeId(`ann-${Date.now()}`);
                  await setDoc(doc(db, 'announcements', id), {
                    id,
                    title: annTitle.trim(),
                    body: annBody.trim(),
                    targetAudience: annAudience,
                    priority: annPriority,
                    publishedByUid: admin.uid,
                    publishedByName: admin.displayName,
                    createdAt: serverTimestamp(),
                  });
                  setAnnTitle('');
                  setAnnBody('');
                  notifyToast('Announcement published.');
                } catch (err) {
                  notifyToast(err instanceof Error ? err.message : 'Unable to publish announcement.');
                }
              }}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input type="text" required placeholder="Announcement Title" value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
                <select value={annAudience} onChange={(e) => setAnnAudience(e.target.value as MadrasaAnnouncement['targetAudience'])} className="px-3 py-2 border border-slate-200 rounded-lg bg-white">
                  <option value="all">All Portals</option>
                  <option value="students">Students Only</option>
                  <option value="teachers">Teachers Only</option>
                  <option value="parents">Parents Only</option>
                </select>
                <select value={annPriority} onChange={(e) => setAnnPriority(e.target.value as 'normal' | 'urgent')} className="px-3 py-2 border border-slate-200 rounded-lg bg-white">
                  <option value="normal">Normal Priority</option>
                  <option value="urgent">Urgent Notice</option>
                </select>
              </div>
              <textarea required rows={3} placeholder="Announcement details..." value={annBody} onChange={(e) => setAnnBody(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              <button type="submit" className="px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer">Publish Notice</button>
            </form>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {announcements.map((a) => (
              <div key={a.id} className="p-4 flex items-start justify-between gap-4 text-xs">
                <div>
                  <div className="font-bold text-slate-900">{a.title} ({a.targetAudience})</div>
                  <p className="text-slate-600 mt-1">{a.body}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void deleteDoc(doc(db, 'announcements', a.id))
                      .then(() => notifyToast('Announcement deleted.'))
                      .catch((err) => notifyToast(err instanceof Error ? err.message : 'Unable to delete announcement.'))
                  }
                  className="text-red-600 cursor-pointer"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 29. SUPPORT TICKETS */}
      {activeTab === 'support-tickets' && (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          <div className="px-6 py-4">
            <h2 className="text-base font-bold text-slate-900">Support &amp; Communication Desk</h2>
          </div>
          {tickets.map((t) => (
            <div key={t.id} className="p-5 space-y-3 text-xs">
              <div className="flex justify-between">
                <div>
                  <span className="font-bold text-slate-900">{t.subject}</span> · From {t.senderName} ({t.senderRole})
                </div>
                <span className="font-mono uppercase">{t.status}</span>
              </div>
              <p className="text-slate-700">{t.message}</p>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Write official reply..."
                  value={ticketReplyMap[t.id] || ''}
                  onChange={(e) => setTicketReplyMap((p) => ({ ...p, [t.id]: e.target.value }))}
                  className="flex-1 px-3 py-1.5 border border-slate-200 rounded-lg"
                />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await updateDoc(doc(db, 'support_tickets', t.id), {
                        replyText: ticketReplyMap[t.id] || 'Resolved by Academy Office.',
                        status: 'replied',
                        updatedAt: serverTimestamp(),
                      });
                      notifyToast('Reply posted.');
                    } catch (err) {
                      notifyToast(err instanceof Error ? err.message : 'Unable to reply to support ticket.');
                    }
                  }}
                  className="px-3.5 py-1.5 bg-[#4C1D95] text-white rounded-lg cursor-pointer"
                >
                  Reply &amp; Resolve
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 30. WEBSITE CONTENT */}
      {activeTab === 'website-content' && (
        <form onSubmit={(e) => void handleSavePolicy(e)} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs">
          <h2 className="text-base font-bold text-slate-900">Public Academy Homepage &amp; Contact Content</h2>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Hero Tagline</label>
            <input type="text" value={policyDraft.academyTagline} onChange={(e) => setPolicyDraft((p) => ({ ...p, academyTagline: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Hero Subtitle</label>
            <textarea rows={2} value={policyDraft.academySubtitle} onChange={(e) => setPolicyDraft((p) => ({ ...p, academySubtitle: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Admission Banner Text</label>
            <input type="text" value={policyDraft.admissionBannerText} onChange={(e) => setPolicyDraft((p) => ({ ...p, admissionBannerText: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input type="email" value={policyDraft.contactEmail} onChange={(e) => setPolicyDraft((p) => ({ ...p, contactEmail: e.target.value }))} className="px-3 py-2 border border-slate-200 rounded-lg" />
            <input type="text" value={policyDraft.contactPhone} onChange={(e) => setPolicyDraft((p) => ({ ...p, contactPhone: e.target.value }))} className="px-3 py-2 border border-slate-200 rounded-lg" />
          </div>
          <button type="submit" className="px-5 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer">Save Website Content</button>
        </form>
      )}

      {/* 31. ROLES & PERMISSIONS */}
      {activeTab === 'roles-permissions' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">Reassign Account Role (Student / Teacher / Parent)</h2>
            <p className="text-xs text-slate-600">
              Fix any user account that registered under the wrong portal role (for example, changing a Parent account to Student or Teacher).
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const target = users.find((u) => u.uid === roleFixUid);
                if (!target) return;
                setRoleFixBusy(true);
                try {
                  await adminUpdateUserRole({ admin, target, newRole: roleFixValue });
                  notifyToast(`Updated ${target.displayName} (${target.email}) to ${roleFixValue.replace('_', ' ')}.`);
                  setRoleFixUid('');
                } catch (err) {
                  notifyToast(err instanceof Error ? err.message : 'Unable to update user role.');
                } finally {
                  setRoleFixBusy(false);
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
            >
              <select
                required
                value={roleFixUid}
                onChange={(e) => {
                  const nextUid = e.target.value;
                  setRoleFixUid(nextUid);
                  const found = users.find((u) => u.uid === nextUid);
                  if (found && found.role !== 'admin' && found.role !== 'super_admin') {
                    setRoleFixValue(found.role);
                  }
                }}
                className="sm:col-span-2 px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select Account to Reassign Role...</option>
                {users
                  .filter((u) => u.role !== 'super_admin' && u.role !== 'admin')
                  .map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} ({u.email}) — currently {u.role.replace('_', ' ')}
                    </option>
                  ))}
              </select>
              <select
                value={roleFixValue}
                onChange={(e) => setRoleFixValue(e.target.value as UserRole)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="male_student">Male Student</option>
                <option value="female_student">Female Student</option>
                <option value="male_teacher">Male Teacher</option>
                <option value="female_teacher">Female Teacher</option>
                <option value="parent">Parent / Guardian</option>
              </select>
              <button
                type="submit"
                disabled={!roleFixUid || roleFixBusy}
                className="px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                {roleFixBusy ? 'Updating Role...' : 'Update User Role'}
              </button>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">Roles &amp; Admin Delegation</h2>
            <p className="text-xs text-slate-600">
              Bootstrap Super Admin: <span className="font-mono font-bold">{BOOTSTRAP_ADMIN_EMAIL}</span>. Only the Super Admin can grant Admin privileges.
            </p>
            <form onSubmit={(e) => void handleGrantAdminRole(e)} className="flex flex-wrap gap-3 text-xs">
              <select required value={delegateUid} onChange={(e) => setDelegateUid(e.target.value)} className="flex-1 min-w-[220px] px-3 py-2 border border-slate-200 rounded-lg bg-white">
                <option value="">Select User to Promote to Admin...</option>
                {users.filter((u) => u.role !== 'super_admin' && u.role !== 'admin').map((u) => (
                  <option key={u.uid} value={u.uid}>{u.displayName} ({u.email})</option>
                ))}
              </select>
              <button type="submit" className="px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer">
                Grant Admin Access
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 32. AUDIT LOGS */}
      {activeTab === 'audit-logs' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">Immutable System Audit Log</h2>
          </div>
          <div className="divide-y divide-slate-200">
            {auditLogs.map((log) => (
              <div key={log.id} className="p-4 text-xs flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-[#3B0764]">{log.action}</span> · {log.summary}
                </div>
                <div className="font-mono text-slate-500">{log.actorEmail}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 33. INTEGRATIONS */}
      {activeTab === 'integrations' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Zoom Meeting SDK &amp; Razorpay Server Integrations
              </h2>
              <p className="text-slate-600 mt-0.5">
                Live Express server integration status (<code className="font-mono">/api/zoom/*</code> &amp;{' '}
                <code className="font-mono">/api/razorpay/*</code>)
                {integrationStatus?.runtimeMode ? ` · Mode: ${integrationStatus.runtimeMode}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refreshIntegrationStatus()}
              disabled={checkingIntegrations}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 font-medium cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingIntegrations ? 'animate-spin' : ''}`} />
              <span>Refresh Status</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 border border-slate-200 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="font-bold text-sm text-slate-900">Zoom Meeting SDK</div>
                <span
                  className={`px-2 py-0.5 rounded font-semibold uppercase text-[11px] ${
                    integrationStatus?.zoomConfigured
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {integrationStatus === null
                    ? 'Checking...'
                    : integrationStatus.zoomConfigured
                      ? 'Connected & Ready'
                      : 'Awaiting Keys'}
                </span>
              </div>
              <p className="text-slate-600 leading-relaxed">
                Signs live class JWTs on the server at <code className="font-mono">/api/zoom/signature</code> after verifying student/teacher batch enrollment.
              </p>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span>ZOOM_SDK_KEY</span>
                  <span className={integrationStatus?.zoomKeyPresent ? 'text-emerald-700 font-bold' : 'text-amber-700'}>
                    {integrationStatus?.zoomKeyPresent ? 'Configured' : 'Not Set'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>ZOOM_SDK_SECRET</span>
                  <span className={integrationStatus?.zoomSecretPresent ? 'text-emerald-700 font-bold' : 'text-amber-700'}>
                    {integrationStatus?.zoomSecretPresent ? 'Configured' : 'Not Set'}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 border border-slate-200 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="font-bold text-sm text-slate-900">Zoom Cloud API &amp; Webhooks</div>
                <span
                  className={`px-2 py-0.5 rounded font-semibold uppercase text-[11px] ${
                    integrationStatus?.zoomApiConfigured
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {integrationStatus === null
                    ? 'Checking...'
                    : integrationStatus.zoomApiConfigured
                      ? 'S2S Connected'
                      : 'Awaiting Keys'}
                </span>
              </div>
              <p className="text-slate-600 leading-relaxed">
                Auto-creates real Zoom meetings (<code className="font-mono">/api/zoom/meetings</code>) and receives recording events at <code className="font-mono">/api/zoom/webhook</code>.
              </p>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span>ZOOM_ACCOUNT_ID</span>
                  <span className={integrationStatus?.zoomS2SAccountPresent ? 'text-emerald-700 font-bold' : 'text-amber-700'}>
                    {integrationStatus?.zoomS2SAccountPresent ? 'Configured' : 'Not Set'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>ZOOM_CLIENT_ID</span>
                  <span className={integrationStatus?.zoomS2SClientIdPresent ? 'text-emerald-700 font-bold' : 'text-amber-700'}>
                    {integrationStatus?.zoomS2SClientIdPresent ? 'Configured' : 'Not Set'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>ZOOM_CLIENT_SECRET</span>
                  <span className={integrationStatus?.zoomS2SClientSecretPresent ? 'text-emerald-700 font-bold' : 'text-amber-700'}>
                    {integrationStatus?.zoomS2SClientSecretPresent ? 'Configured' : 'Not Set'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>ZOOM_WEBHOOK_SECRET_TOKEN</span>
                  <span className={integrationStatus?.zoomWebhookConfigured ? 'text-emerald-700 font-bold' : 'text-amber-700'}>
                    {integrationStatus?.zoomWebhookConfigured ? 'Configured' : 'Not Set'}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 border border-slate-200 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="font-bold text-sm text-slate-900">SMS Class Reminders</div>
                <span
                  className={`px-2 py-0.5 rounded font-semibold uppercase text-[11px] ${
                    integrationStatus?.smsConfigured
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {integrationStatus === null
                    ? 'Checking...'
                    : integrationStatus.smsConfigured
                      ? `${String(integrationStatus.smsProvider || 'SMS').toUpperCase()} Ready`
                      : 'Awaiting Keys'}
                </span>
              </div>
              <p className="text-slate-600 leading-relaxed">
                Sends automated SMS 30 minutes before scheduled live Zoom classes with the Zoom Join Link, ID &amp; passcode.
              </p>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span>Provider</span>
                  <span className={integrationStatus?.smsConfigured ? 'text-emerald-700 font-bold uppercase' : 'text-amber-700'}>
                    {integrationStatus?.smsConfigured ? integrationStatus.smsProvider : 'Not Set'}
                  </span>
                </div>
                <div className="text-[10px] text-slate-500">
                  Supports TWILIO_*, FAST2SMS_API_KEY, or MSG91_*
                </div>
              </div>
            </div>

            <div className="p-4 border border-slate-200 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="font-bold text-sm text-slate-900">Razorpay Payments</div>
                <span
                  className={`px-2 py-0.5 rounded font-semibold uppercase text-[11px] ${
                    integrationStatus?.razorpayConfigured
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {integrationStatus === null
                    ? 'Checking...'
                    : integrationStatus.razorpayConfigured
                      ? 'Connected & Ready'
                      : 'Awaiting Keys'}
                </span>
              </div>
              <p className="text-slate-600 leading-relaxed">
                Creates orders and verifies HMAC-SHA256 signatures server-side via <code className="font-mono">/api/razorpay/order</code> and <code className="font-mono">/api/razorpay/verify</code>.
              </p>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span>RAZORPAY_KEY_ID</span>
                  <span className={integrationStatus?.razorpayKeyPresent ? 'text-emerald-700 font-bold' : 'text-amber-700'}>
                    {integrationStatus?.razorpayKeyPresent ? 'Configured' : 'Not Set'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>RAZORPAY_KEY_SECRET</span>
                  <span className={integrationStatus?.razorpaySecretPresent ? 'text-emerald-700 font-bold' : 'text-amber-700'}>
                    {integrationStatus?.razorpaySecretPresent ? 'Configured' : 'Not Set'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="p-4 bg-purple-50/60 border border-purple-200 rounded-xl text-slate-700 leading-relaxed">
            <strong>Security Notice:</strong> Private API secrets (<code className="font-mono">ZOOM_SDK_SECRET</code>, <code className="font-mono">ZOOM_CLIENT_SECRET</code>, <code className="font-mono">TWILIO_AUTH_TOKEN</code> / SMS API keys, and{' '}
            <code className="font-mono">RAZORPAY_KEY_SECRET</code>) are never stored in the browser or Firestore. Configure environment variables in{' '}
            <strong>Settings → Secrets</strong> (or server <code className="font-mono">.env</code>).
            {integrationStatus &&
              ((integrationStatus.missingZoomSdkVars?.length ?? 0) > 0 ||
                (integrationStatus.missingZoomApiVars?.length ?? 0) > 0 ||
                (integrationStatus.missingRazorpayVars?.length ?? 0) > 0) && (
                <div className="mt-2 font-mono text-[11px] text-amber-900">
                  Missing server variables:{' '}
                  {[
                    ...(integrationStatus.missingZoomSdkVars || []),
                    ...(integrationStatus.missingZoomApiVars || []),
                    ...(integrationStatus.missingRazorpayVars || []),
                  ].join(', ')}
                </div>
              )}
          </div>
        </div>
      )}

      {/* 34. BACKUP & EXPORT */}
      {activeTab === 'backup-export' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs">
          <h2 className="text-base font-bold text-slate-900">Database Backup &amp; Real Exports</h2>
          <p className="text-slate-600">Export real Cloud Firestore records in JSON or CSV format.</p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void exportFullBackupJson()}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              <span>Export Full JSON Backup</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadCsvReport(
                  'admissions-export.csv',
                  ['App #', 'Student', 'Gender', 'Parent', 'Mobile', 'Course', 'Status'],
                  admissions.map((a) => [a.applicationNumber, a.studentName, a.gender, a.parentName, a.mobile, a.courseTitle, a.status])
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 font-medium border border-slate-200 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Admissions CSV</span>
            </button>
          </div>
        </div>
      )}

      {/* 35. SETTINGS & PROFILE */}
      {(activeTab === 'settings' || activeTab === 'profile') && (
        <div className="space-y-6">
          {activeTab === 'settings' && (
            <form onSubmit={(e) => void handleSavePolicy(e)} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs">
              <h2 className="text-base font-bold text-slate-900">Islamic Safeguarding &amp; Privacy Policies</h2>
              {(
                [
                  ['enforceGenderSeparation', 'Enforce Male/Female Batch & Teacher Separation'],
                  ['allowParentMessagingTeachers', 'Allow Parents to Message Assigned Teachers'],
                  ['requireAdminApprovalForTeachers', 'Require Admin Approval for New Teacher Accounts'],
                  ['hideStudentPhotosPublicly', 'Hide Female & Student Photos Publicly'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
                  <span className="font-medium text-slate-800">{label}</span>
                  <input
                    type="checkbox"
                    checked={policyDraft[key]}
                    onChange={(e) => setPolicyDraft((p) => ({ ...p, [key]: e.target.checked }))}
                  />
                </label>
              ))}
              <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Save Safeguarding Policy</span>
              </button>
            </form>
          )}
          <ProfileSettingsPanel
            userProfile={admin}
            firebaseUser={firebaseUser}
            loginActivity={loginActivity}
            mode={activeTab === 'profile' ? 'profile' : 'settings'}
          />
        </div>
      )}

      {openedAdmission && (() => {
        const adm =
          admissions.find((item) => item.id === openedAdmission.id) || openedAdmission;
        const selectedBatchId =
          admBatchSelection[adm.id] ??
          adm.assignedBatchId ??
          getSuggestedBatchForAdmission(adm)?.id ??
          '';
        const submittedMs = getDocTimestampMs(adm.createdAt, adm.id);
        const submittedLabel =
          submittedMs > 0 ? new Date(submittedMs).toLocaleString('en-IN') : 'Recent';

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 bg-white z-10">
                <div>
                  <div className="flex items-center gap-2 text-xs font-mono text-slate-500">
                    <span>{adm.applicationNumber}</span>
                    <span>·</span>
                    <span
                      className={`uppercase font-bold ${
                        adm.status === 'approved'
                          ? 'text-emerald-700'
                          : adm.status === 'rejected'
                            ? 'text-red-700'
                            : adm.status === 'correction_requested'
                              ? 'text-amber-700'
                              : 'text-[#4C1D95]'
                      }`}
                    >
                      {adm.status.replace('_', ' ')}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                    Admission Application · {adm.studentName}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenedAdmission(null)}
                  className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
                  aria-label="Close application modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-5 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="font-bold text-slate-900 text-sm">Student Details</div>
                    <div className="space-y-1 text-slate-700">
                      <div>
                        <strong>Full Name:</strong> {adm.studentName}{' '}
                        {adm.arabicName && <span className="font-arabic">({adm.arabicName})</span>}
                      </div>
                      <div>
                        <strong>Student Login Email:</strong>{' '}
                        <span className="font-mono">{adm.email}</span>
                      </div>
                      <div>
                        <strong>Gender:</strong> <span className="capitalize">{adm.gender}</span> ·{' '}
                        <strong>DOB:</strong> {adm.dateOfBirth || 'Not provided'}
                      </div>
                      <div>
                        <strong>Course:</strong> {adm.courseTitle} (Adm Fee ₹
                        {(adm.admissionFeeInr || 0).toLocaleString('en-IN')})
                      </div>
                      <div>
                        <strong>Preferred Timing:</strong> {adm.preferredTiming || 'Flexible'} ·{' '}
                        <strong>Language:</strong> {adm.preferredLanguage || 'English'}
                      </div>
                      <div>
                        <strong>Teacher Preference:</strong>{' '}
                        <span className="capitalize">{adm.teacherGenderPref}</span>
                      </div>
                      <div>
                        <strong>Quran Level:</strong> {adm.quranExperience || 'Not specified'} ·{' '}
                        <strong>Previous Education:</strong>{' '}
                        {adm.previousEducation || 'Not specified'}
                      </div>
                      {adm.assignedStudentCode && (
                        <div>
                          <strong>Assigned Student ID:</strong>{' '}
                          <span className="font-mono font-bold text-emerald-700">
                            {adm.assignedStudentCode}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="font-bold text-slate-900 text-sm">
                      Parent / Guardian Details
                    </div>
                    <div className="space-y-1 text-slate-700">
                      <div>
                        <strong>Parent / Guardian:</strong> {adm.parentName}
                      </div>
                      <div>
                        <strong>Mobile:</strong> <span className="font-mono">{adm.mobile}</span>
                      </div>
                      <div>
                        <strong>WhatsApp:</strong>{' '}
                        <span className="font-mono">{adm.whatsapp || adm.mobile}</span>
                      </div>
                      <div>
                        <strong>Address:</strong> {adm.address || 'Not provided'}
                      </div>
                      <div>
                        <strong>Parent Consent:</strong>{' '}
                        {adm.parentConsent ? 'Confirmed' : 'Pending'}
                      </div>
                      <div>
                        <strong>Submitted By UID:</strong>{' '}
                        <span className="font-mono">{adm.submittedByUid || 'Public Form'}</span>
                      </div>
                      <div>
                        <strong>Submitted On:</strong> {submittedLabel}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-900 text-sm">
                      Student Photo &amp; Uploaded Document
                    </div>
                    {(failedPhotoMap[adm.id] || failedDocMap[adm.id]) && (
                      <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded">
                        Pre-fix temporary file lost on server reset — ask parent to resubmit
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Student Photo Box */}
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="font-semibold text-slate-800 text-xs">Student Photograph</div>
                      {isSafeHttpsUrl(adm.photoUrl) && !failedPhotoMap[adm.id] ? (
                        <div className="space-y-2">
                          <a
                            href={adm.photoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block rounded-lg overflow-hidden border border-purple-200 bg-white"
                          >
                            <img
                              src={adm.photoUrl}
                              alt={adm.studentName}
                              className="w-full max-h-56 object-contain bg-slate-100"
                              onError={() =>
                                setFailedPhotoMap((prev) =>
                                  prev[adm.id] ? prev : { ...prev, [adm.id]: true }
                                )
                              }
                            />
                          </a>
                          <a
                            href={adm.photoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-purple-50 text-[#4C1D95] border border-purple-200 rounded-md font-medium hover:bg-purple-100"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>View Student Photo</span>
                          </a>
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-600 leading-relaxed">
                          {failedPhotoMap[adm.id]
                            ? 'This student photo was submitted before permanent cloud storage was enabled and was wiped when the server restarted. New submissions save permanently and display right here.'
                            : 'No student photograph was attached by the applicant.'}
                        </div>
                      )}
                    </div>

                    {/* Uploaded Document Box */}
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="font-semibold text-slate-800 text-xs">Uploaded ID / Document</div>
                      {isSafeHttpsUrl(adm.documentUrl) && !failedDocMap[adm.id] ? (
                        <div className="space-y-2">
                          {/\.(jpg|jpeg|png|webp|gif|heic|heif)(\?|$)/i.test(adm.documentUrl || '') ? (
                            <a
                              href={adm.documentUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block rounded-lg overflow-hidden border border-blue-200 bg-white"
                            >
                              <img
                                src={adm.documentUrl}
                                alt={`${adm.studentName} document`}
                                className="w-full max-h-56 object-contain bg-slate-100"
                                onError={() =>
                                  setFailedDocMap((prev) =>
                                    prev[adm.id] ? prev : { ...prev, [adm.id]: true }
                                  )
                                }
                              />
                            </a>
                          ) : /\.pdf(\?|$)/i.test(adm.documentUrl || '') ? (
                            <iframe
                              src={adm.documentUrl}
                              title={`${adm.studentName} uploaded document`}
                              className="w-full h-56 rounded-lg border border-blue-200 bg-white"
                            />
                          ) : null}
                          <a
                            href={adm.documentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 text-blue-800 border border-blue-200 rounded-md font-medium hover:bg-blue-100"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>View Uploaded Document</span>
                          </a>
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-600 leading-relaxed">
                          {failedDocMap[adm.id]
                            ? 'This document was submitted before permanent cloud storage was enabled and was wiped when the server restarted. New submissions save permanently and display right here.'
                            : 'No ID or previous certificate was attached by the applicant.'}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {adm.adminNotes && (
                  <div className="p-3 rounded-lg bg-purple-50 border border-purple-200 text-purple-950">
                    <strong>Current Admin Remarks:</strong> {adm.adminNotes}
                  </div>
                )}

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="font-bold text-slate-900 text-sm">
                    Admin Decision &amp; Enrollment Controls
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Assign Batch (for Approval)
                      </label>
                      <select
                        value={selectedBatchId}
                        onChange={(e) =>
                          setAdmBatchSelection((p) => ({ ...p, [adm.id]: e.target.value }))
                        }
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="">Select Batch (Optional)...</option>
                        {batches
                          .filter(
                            (b) =>
                              b.status === 'active' &&
                              (!policy.enforceGenderSeparation ||
                                b.studentGenderGroup === 'mixed' ||
                                b.studentGenderGroup === adm.gender)
                          )
                          .map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name} ({b.studentGenderGroup} · {b.teacherName})
                            </option>
                          ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Admin Remarks / Correction / Rejection Note
                      </label>
                      <input
                        type="text"
                        value={admNotesMap[adm.id] ?? adm.adminNotes ?? ''}
                        onChange={(e) =>
                          setAdmNotesMap((p) => ({ ...p, [adm.id]: e.target.value }))
                        }
                        placeholder="Enter remarks for parent..."
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {adm.status !== 'approved' && (
                        <button
                          type="button"
                          disabled={reviewingAdmId === adm.id}
                          onClick={() => void handleReviewAdmission(adm, 'approved')}
                          className="px-4 py-2 font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                        >
                          {reviewingAdmId === adm.id ? 'Processing...' : 'Confirm & Approve'}
                        </button>
                      )}
                      {adm.status !== 'approved' && (
                        <button
                          type="button"
                          disabled={reviewingAdmId === adm.id}
                          onClick={() => void handleReviewAdmission(adm, 'correction_requested')}
                          className="px-4 py-2 font-semibold bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
                        >
                          Request Correction
                        </button>
                      )}
                      {adm.status !== 'approved' && adm.status !== 'rejected' && (
                        <button
                          type="button"
                          disabled={reviewingAdmId === adm.id}
                          onClick={() => void handleReviewAdmission(adm, 'rejected')}
                          className="px-4 py-2 font-semibold bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                        >
                          Reject Admission
                        </button>
                      )}
                      {adm.status !== 'cancelled' && (
                        <button
                          type="button"
                          disabled={reviewingAdmId === adm.id}
                          onClick={() => void handleReviewAdmission(adm, 'cancelled')}
                          className="px-4 py-2 font-semibold border border-red-300 text-red-700 bg-white rounded-lg hover:bg-red-50 disabled:opacity-60 cursor-pointer"
                        >
                          Cancel Admission
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPrintableDoc({ type: 'admission', admission: adm })}
                        className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-lg bg-white hover:bg-slate-100 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Print Form</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpenedAdmission(null)}
                        className="px-3 py-2 border border-slate-200 rounded-lg bg-white hover:bg-slate-100 cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {ledgerModalStudent && (() => {
        const stu = ledgerModalStudent;
        const stuCourse = courses.find((c) => c.id === stu.currentCourseId) || courses[0];
        const stuFees = [...feeRecords]
          .filter((f) => f.studentUid === stu.uid)
          .sort((a, b) => getDocTimestampMs(b.createdAt, b.id) - getDocTimestampMs(a.createdAt, a.id));
        const stuPaid = stuFees.reduce((s, f) => s + (f.paidAmountInr || 0), 0);
        const stuBalance = stuFees
          .filter((f) => !isFeeSettledStatus(f.status) && f.status !== 'refunded')
          .reduce((s, f) => s + Math.max(0, f.totalAmountInr - (f.paidAmountInr || 0)), 0);

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#4C1D95]">
                    Student Fee Payment History &amp; Ledger
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                    {stu.displayName}{' '}
                    {stu.studentCode && (
                      <span className="font-mono text-xs text-slate-500">({stu.studentCode})</span>
                    )}
                  </h3>
                  <div className="text-xs text-slate-600 mt-0.5">
                    Course: <strong>{stuCourse?.title || 'Unassigned'}</strong> · Paid:{' '}
                    <strong className="text-emerald-700 font-mono">₹{stuPaid.toLocaleString('en-IN')}</strong> · Balance:{' '}
                    <strong className={stuBalance > 0 ? 'text-red-700 font-mono' : 'text-emerald-700 font-mono'}>
                      ₹{stuBalance.toLocaleString('en-IN')}
                    </strong>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLedgerModalStudent(null)}
                  className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-lg cursor-pointer"
                  aria-label="Close fee history"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {stuCourse && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setLedgerQuickBusy(true);
                    try {
                      const id = await createCustomFeeInvoice({
                        admin,
                        student: stu,
                        course: stuCourse,
                        feeType: ledgerQuickFeeType,
                        billingMonth: ledgerQuickLabel,
                        amountInr: ledgerQuickAmount,
                        discountInr: ledgerQuickDiscount,
                        dueDate: ledgerQuickDueDate,
                        notes: ledgerQuickNotes.trim() || undefined,
                      });
                      setLedgerQuickNotes('');
                      notifyToast(`Issued invoice ${id} to ${stu.displayName}.`);
                    } catch (err) {
                      notifyToast(err instanceof Error ? err.message : 'Unable to issue student invoice.');
                    } finally {
                      setLedgerQuickBusy(false);
                    }
                  }}
                  className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs"
                >
                  <select
                    value={ledgerQuickFeeType}
                    onChange={(e) => setLedgerQuickFeeType(e.target.value as FeeRecord['feeType'])}
                    className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="books">Books Fee</option>
                    <option value="additional">Additional Fee</option>
                    <option value="monthly">Monthly Tuition</option>
                    <option value="admission">Admission Fee</option>
                    <option value="exam">Exam Fee</option>
                  </select>
                  <input
                    type="text"
                    required
                    placeholder="Month / Label"
                    value={ledgerQuickLabel}
                    onChange={(e) => setLedgerQuickLabel(e.target.value)}
                    className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white font-mono"
                  />
                  <input
                    type="number"
                    required
                    min={0}
                    placeholder="Amount ₹"
                    value={ledgerQuickAmount}
                    onChange={(e) => setLedgerQuickAmount(Number(e.target.value))}
                    className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white font-mono"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="Discount ₹"
                    value={ledgerQuickDiscount}
                    onChange={(e) => setLedgerQuickDiscount(Number(e.target.value))}
                    className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white font-mono"
                  />
                  <input
                    type="date"
                    required
                    value={ledgerQuickDueDate}
                    onChange={(e) => setLedgerQuickDueDate(e.target.value)}
                    className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white font-mono"
                  />
                  <button
                    type="submit"
                    disabled={ledgerQuickBusy}
                    className="px-3 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg hover:bg-[#3B0764] disabled:opacity-50 cursor-pointer"
                  >
                    {ledgerQuickBusy ? 'Issuing...' : 'Issue Fee'}
                  </button>
                </form>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4">Type &amp; Period</th>
                      <th className="py-2.5 px-4">Due / Paid Date</th>
                      <th className="py-2.5 px-4 text-right">Total / Paid</th>
                      <th className="py-2.5 px-4">Method &amp; Txn ID</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {stuFees.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-500">
                          No fee invoices found for this student.
                        </td>
                      </tr>
                    ) : (
                      stuFees.map((f) => {
                        const settled = isFeeSettledStatus(f.status);
                        const effStatus = computeEffectiveFeeStatus(f, feeSettings.gracePeriodDays);
                        const paidMs = f.paidAt ? getDocTimestampMs(f.paidAt) : 0;
                        const txId = f.transactionId || f.upiTransactionRef || f.razorpayPaymentId || f.receiptNumber || '—';
                        return (
                          <tr key={f.id}>
                            <td className="py-2.5 px-4">
                              <div className="font-semibold capitalize text-slate-900">
                                {f.feeType} · {f.billingMonth}
                              </div>
                              <div className="text-[11px] text-slate-500">{f.courseTitle}</div>
                            </td>
                            <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                              <div>Due: {f.dueDate}</div>
                              {paidMs > 0 && (
                                <div className="text-emerald-700">
                                  Paid: {new Date(paidMs).toLocaleDateString('en-IN')}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                              <div>₹{f.totalAmountInr.toLocaleString('en-IN')}</div>
                              <div className="text-emerald-700 font-semibold">
                                Paid ₹{(f.paidAmountInr || 0).toLocaleString('en-IN')}
                              </div>
                            </td>
                            <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600">
                              <div>{f.paymentMethod ? f.paymentMethod.toUpperCase() : '—'}</div>
                              <div>{txId}</div>
                            </td>
                            <td className="py-2.5 px-4">
                              <span
                                className={`font-semibold uppercase ${
                                  settled
                                    ? 'text-emerald-700'
                                    : effStatus === 'overdue' || f.status === 'rejected'
                                      ? 'text-red-700'
                                      : f.status === 'payment_initiated'
                                        ? 'text-blue-700'
                                        : 'text-amber-700'
                                }`}
                              >
                                {getFeeStatusLabel(effStatus)}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                              {(f.status === 'payment_initiated' || f.status === 'paid') && (
                                <button
                                  type="button"
                                  disabled={feeActionBusyId === f.id}
                                  onClick={() => {
                                    setFeeActionBusyId(f.id);
                                    void adminReviewFeePayment({ admin, fee: f, decision: 'verified' })
                                      .then(() => notifyToast(`Verified payment (${f.billingMonth}).`))
                                      .finally(() => setFeeActionBusyId(null));
                                  }}
                                  className="px-2.5 py-1 bg-emerald-700 text-white rounded cursor-pointer disabled:opacity-50"
                                >
                                  Verify
                                </button>
                              )}
                              {!settled && f.status !== 'refunded' && (
                                <button
                                  type="button"
                                  disabled={feeActionBusyId === f.id}
                                  onClick={() => {
                                    setFeeActionBusyId(f.id);
                                    void recordCashFeePayment({
                                      admin,
                                      fee: f,
                                      amountPaidInr: f.totalAmountInr - (f.paidAmountInr || 0),
                                    })
                                      .then((r) => notifyToast(`Cash recorded (${r}).`))
                                      .finally(() => setFeeActionBusyId(null));
                                  }}
                                  className="px-2.5 py-1 bg-[#4C1D95] text-white rounded cursor-pointer disabled:opacity-50"
                                >
                                  Record Cash
                                </button>
                              )}
                              {(f.status === 'payment_initiated' || f.status === 'paid') && (
                                <button
                                  type="button"
                                  disabled={feeActionBusyId === f.id}
                                  onClick={() => {
                                    setFeeActionBusyId(f.id);
                                    void adminReviewFeePayment({ admin, fee: f, decision: 'rejected' })
                                      .then(() => notifyToast(`Rejected payment (${f.billingMonth}).`))
                                      .finally(() => setFeeActionBusyId(null));
                                  }}
                                  className="px-2.5 py-1 bg-red-600 text-white rounded cursor-pointer disabled:opacity-50"
                                >
                                  Reject
                                </button>
                              )}
                              {(f.paidAmountInr || 0) > 0 && f.status !== 'rejected' && (
                                <button
                                  type="button"
                                  onClick={() => setPrintableDoc({ type: 'receipt', fee: f })}
                                  className="px-2.5 py-1 border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                                >
                                  Receipt
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {printableDoc && (
        <PrintableDocumentModal doc={printableDoc} onClose={() => setPrintableDoc(null)} />
      )}
      {readingBook && (
        <BookReaderModal book={readingBook} onClose={() => setReadingBook(null)} />
      )}
    </PortalShell>
  );
}
