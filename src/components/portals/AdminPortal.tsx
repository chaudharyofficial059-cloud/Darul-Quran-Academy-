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
  UserCheck,
  UserPlus,
  Users,
  Video,
  Wallet,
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
import { FUNCTIONS_REGION, auth, db } from '../../firebase';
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
  cancelLiveClassSession,
  createCustomFeeInvoice,
  downloadCsvReport,
  endZoomLiveSession,
  enrollStudentInBatch,
  exportFullBackupJson,
  generateMonthlyFeesForStudents,
  issueStudentCertificate,
  linkParentAndStudentFull,
  logAuditEvent,
  recordCashFeePayment,
  recordLoginActivity,
  resolveSessionTargetRecipients,
  reviewAdmissionApplication,
  sanitizeId,
  seedAcademyInitialData,
  seedFreeLibraryCatalog,
  sendInAppNotification,
  sendPendingFeeReminders,
  subscribeCollectionAll,
  syncApprovedAdmissionsToUsers,
  syncZoomSessionRecordings,
  transferStudentBatch,
  uploadAcademyFile,
} from '../../services/madrasaService';
import {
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
  return Boolean(url && /^https:\/\//i.test(url.trim()));
}

interface IntegrationStatusPayload {
  zoomConfigured: boolean;
  zoomKeyPresent: boolean;
  zoomSecretPresent: boolean;
  zoomApiConfigured?: boolean;
  zoomS2SAccountPresent?: boolean;
  zoomS2SClientIdPresent?: boolean;
  zoomS2SClientSecretPresent?: boolean;
  zoomWebhookConfigured?: boolean;
  razorpayConfigured: boolean;
  razorpayKeyPresent: boolean;
  razorpaySecretPresent: boolean;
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
  const [admFilter, setAdmFilter] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'correction_requested'>('all');
  const [admBatchSelection, setAdmBatchSelection] = useState<Record<string, string>>({});
  const [admNotesMap, setAdmNotesMap] = useState<Record<string, string>>({});
  const [reviewingAdmId, setReviewingAdmId] = useState<string | null>(null);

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
  const [batchZoomNo, setBatchZoomNo] = useState('81234567890');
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
  const [sessTitle, setSessTitle] = useState('');
  const [sessDate, setSessDate] = useState(new Date().toISOString().slice(0, 10));
  const [sessTime, setSessTime] = useState('18:00');
  const [sessDur, setSessDur] = useState(45);
  const [adminSessionSyncId, setAdminSessionSyncId] = useState<string | null>(null);
  const [adminSessionBusyId, setAdminSessionBusyId] = useState<string | null>(null);

  // Monthly Fee Generation, Custom Invoice & Reminders
  const [billingMonth, setBillingMonth] = useState(new Date().toISOString().slice(0, 7));
  const [feeDueDate, setFeeDueDate] = useState(
    new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10)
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

  // Admin Delegation Form
  const [delegateUid, setDelegateUid] = useState('');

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
      onSnapshot(
        doc(db, 'demo_test_credentials', 'default_demo'),
        (snap) => setDemoEnv(snap.exists() ? (snap.data() as DemoEnvironmentRecord) : null),
        () => setDemoEnv(null)
      ),
    ];
    return () => unsubs.forEach((u) => u());
  }, [admin.uid]);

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

  const students = useMemo(
    () => users.filter((u) => u.role === 'male_student' || u.role === 'female_student'),
    [users]
  );
  const teachers = useMemo(
    () => users.filter((u) => u.role === 'male_teacher' || u.role === 'female_teacher'),
    [users]
  );
  const parents = useMemo(() => users.filter((u) => u.role === 'parent'), [users]);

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
        { id: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" /> },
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
    decision: 'approved' | 'rejected' | 'correction_requested'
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
          : `Updated ${adm.applicationNumber} -> ${decision}`
      );
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Unable to review application.');
    } finally {
      setReviewingAdmId(null);
    }
  };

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
  };

  const handleToggleUserActive = async (u: MadrasaUser) => {
    const nextActive = !u.isActive;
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
  };

  const handleCreateBatch = async (e: FormEvent) => {
    e.preventDefault();
    const course = courses.find((c) => c.id === batchCourseId) || courses[0];
    const teacher = teachers.find((t) => t.uid === batchTeacherUid);
    if (!course || !teacher) {
      notifyToast('Select both a course and an approved teacher.');
      return;
    }
    if (!MEETING_NUMBER_PATTERN.test(batchZoomNo.trim())) {
      notifyToast('Zoom Meeting Number must be 9 to 15 digits (numbers only).');
      return;
    }
    if (policy.enforceGenderSeparation && batchStudentGroup !== 'mixed' && teacher.gender !== batchStudentGroup) {
      notifyToast(
        `Safeguarding policy requires a ${batchStudentGroup} teacher for a ${batchStudentGroup}-only batch.`
      );
      return;
    }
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
      zoomMeetingNumber: batchZoomNo.trim(),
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
    notifyToast(`Batch "${batchName}" created.`);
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
  };

  const handleSavePolicy = async (e: FormEvent) => {
    e.preventDefault();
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
  };

  const handleGrantAdminRole = async (e: FormEvent) => {
    e.preventDefault();
    const target = users.find((u) => u.uid === delegateUid);
    if (!target) return;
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
      permissions: DEFAULT_ADMIN_PERMS,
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
  };

  return (
    <PortalShell
      portal="admin"
      user={admin}
      navGroups={navGroups}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      notifications={notifications}
      onOpenNotifications={() => setActiveTab('notifications')}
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
                  onClick={() => void seedAcademyInitialData(admin)}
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
                onClick={() => setActiveTab('monthly-fees')}
                className="px-4 py-2 text-xs font-medium bg-white/15 text-white rounded-lg hover:bg-white/25 cursor-pointer"
              >
                Monthly Billing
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

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {(['pending', 'approved', 'correction_requested', 'rejected'] as const).map((st) => (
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

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">Online Admission Applications</h2>
              <button
                type="button"
                onClick={() => setAdmFilter('all')}
                className="text-xs text-[#4C1D95] font-semibold cursor-pointer"
              >
                Show All ({admissions.length})
              </button>
            </div>
            {admissions.length === 0 ? (
              <div className="p-8 text-xs text-slate-500">No applications in this queue.</div>
            ) : (
              <div className="divide-y divide-slate-200">
                {admissions
                  .filter((a) => admFilter === 'all' || a.status === admFilter)
                  .map((adm) => (
                    <div key={adm.id} className="p-6 space-y-4 text-xs">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="flex items-start gap-4">
                          {isSafeHttpsUrl(adm.photoUrl) && (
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
                              />
                            </a>
                          )}
                          <div>
                            <div className="font-mono text-slate-500">
                              {adm.applicationNumber} ·{' '}
                              <span
                                className={`uppercase font-bold ${
                                  adm.status === 'approved'
                                    ? 'text-emerald-700'
                                    : adm.status === 'rejected'
                                      ? 'text-red-700'
                                      : 'text-[#3B0764]'
                                }`}
                              >
                                {adm.status.replace('_', ' ')}
                              </span>
                              {adm.assignedStudentCode ? ` · Student ID: ${adm.assignedStudentCode}` : ''}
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
                              <span className="font-mono">{adm.mobile}</span> · Student Email: {adm.email}
                            </div>
                            <div className="text-slate-600 mt-0.5">
                              Course: <strong>{adm.courseTitle}</strong> · Timing: {adm.preferredTiming} ·
                              Language: {adm.preferredLanguage} · Teacher Pref:{' '}
                              <span className="capitalize">{adm.teacherGenderPref}</span>
                            </div>
                            {(adm.address || adm.previousEducation || adm.quranExperience) && (
                              <div className="text-slate-500 mt-1">
                                {adm.quranExperience ? `Quran Level: ${adm.quranExperience}` : ''}
                                {adm.previousEducation ? ` · Prev Ed: ${adm.previousEducation}` : ''}
                                {adm.address ? ` · Address: ${adm.address}` : ''}
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-3 mt-2">
                              {isSafeHttpsUrl(adm.photoUrl) && (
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
                              {isSafeHttpsUrl(adm.documentUrl) && (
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

                        <button
                          type="button"
                          onClick={() => setPrintableDoc({ type: 'admission', admission: adm })}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer shrink-0"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Print Form</span>
                        </button>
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
                            <label className="block font-medium text-slate-700 mb-1">Admin Remarks / Rejection Reason</label>
                            <input
                              type="text"
                              value={admNotesMap[adm.id] || ''}
                              onChange={(e) => setAdmNotesMap((p) => ({ ...p, [adm.id]: e.target.value }))}
                              placeholder="Welcome note, correction note, or rejection reason"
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
                              onClick={() => void handleReviewAdmission(adm, 'correction_requested')}
                              className="px-3 py-2 font-medium bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
                            >
                              Request Correction
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ))}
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
                      {f.status === 'paid' && (
                        <button
                          type="button"
                          disabled={feeActionBusyId === f.id}
                          onClick={() => {
                            setFeeActionBusyId(f.id);
                            void adminReviewFeePayment({ admin, fee: f, decision: 'verified' })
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
                        void deleteDoc(doc(db, 'provisioned_accounts', pa.email)).then(() =>
                          notifyToast(`Removed pending pre-provision entry for ${pa.email}.`)
                        )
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
                            onChange={(e) =>
                              void adminUpdateUserRole({
                                admin,
                                target: u,
                                newRole: e.target.value as UserRole,
                              }).then(() => notifyToast(`Updated ${u.displayName} role to ${e.target.value.replace('_', ' ')}.`))
                            }
                            className="px-2 py-1 border border-slate-200 rounded bg-white text-xs capitalize"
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
                required
                placeholder="Zoom Meeting # (9-15 digits)"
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
                  <span className="font-mono text-[#4C1D95]">{b.studentUids.length} students</span>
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
                  onClick={() => void deleteDoc(doc(db, 'subjects', s.id))}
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
                  onClick={() => void deleteDoc(doc(db, 'timetables', t.id))}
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
            <h2 className="text-base font-bold text-slate-900 mb-4">Schedule Live Zoom Session</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const b = batches.find((x) => x.id === (sessBatchId || batches[0]?.id));
                if (!b) return;
                const { allowedStudentUids, linkedParentUids } = resolveSessionTargetRecipients({
                  batch: b,
                  students,
                });
                const id = sanitizeId(`sess-${Date.now()}`);
                await setDoc(doc(db, 'live_sessions', id), {
                  id,
                  batchId: b.id,
                  batchName: b.name,
                  courseId: b.courseId,
                  courseTitle: b.courseTitle,
                  teacherUid: b.teacherUid,
                  teacherName: b.teacherName,
                  title: sessTitle.trim(),
                  scheduledDate: sessDate,
                  scheduledTime: sessTime,
                  durationMinutes: Math.max(10, Math.min(240, Number(sessDur) || 45)),
                  zoomMeetingNumber: b.zoomMeetingNumber,
                  status: 'scheduled',
                  allowedStudentUids,
                  linkedParentUids,
                  attendeeUids: [],
                  recordingStatus: 'none',
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                await Promise.all([
                  ...allowedStudentUids.map((uid) =>
                    sendInAppNotification({
                      targetUid: uid,
                      title: 'New Live Zoom Class Scheduled',
                      message: `"${sessTitle.trim()}" (${b.name}) scheduled on ${sessDate} at ${sessTime}.`,
                      category: 'class',
                      linkTab: 'live-sabak',
                    })
                  ),
                  ...linkedParentUids.map((pUid) =>
                    sendInAppNotification({
                      targetUid: pUid,
                      title: 'New Live Zoom Class Scheduled',
                      message: `"${sessTitle.trim()}" (${b.name}) scheduled on ${sessDate} at ${sessTime}.`,
                      category: 'class',
                      linkTab: 'live-schedule',
                    })
                  ),
                ]);
                setSessTitle('');
                notifyToast(
                  `Live Zoom class scheduled and notified ${allowedStudentUids.length} student(s) & ${linkedParentUids.length} parent(s).`
                );
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
            >
              <select
                value={sessBatchId || batches[0]?.id || ''}
                onChange={(e) => setSessBatchId(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Session Topic"
                value={sessTitle}
                onChange={(e) => setSessTitle(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input type="date" value={sessDate} onChange={(e) => setSessDate(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg" />
              <div className="flex gap-2">
                <input type="time" value={sessTime} onChange={(e) => setSessTime(e.target.value)} className="flex-1 px-2 py-2 border border-slate-200 rounded-lg" />
                <input type="number" min={10} max={240} value={sessDur} onChange={(e) => setSessDur(Number(e.target.value))} className="w-20 px-2 py-2 border border-slate-200 rounded-lg font-mono" />
              </div>
              <button type="submit" className="sm:w-fit px-4 py-2 font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer">
                Schedule Session
              </button>
            </form>
          </div>

          {activeZoomSession && (
            <ZoomLiveClassroom session={activeZoomSession} currentUser={admin} canHost />
          )}

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {liveSessions.map((s) => (
              <div key={s.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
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
                  </div>
                  <div className="text-slate-500">
                    {s.batchName} · {s.teacherName} · {s.scheduledDate} {s.scheduledTime} ({s.durationMinutes}m) · Zoom #{s.zoomMeetingNumber}
                  </div>
                  <div className="font-mono text-[11px] text-slate-600">
                    Attendees Joined: <strong>{s.attendeeUids?.length || 0}</strong> · Recording:{' '}
                    <strong className="uppercase">{s.recordingStatus || 'none'}</strong>
                    {isSafeHttpsUrl(s.recordingUrl) && (
                      <>
                        {' · '}
                        <a
                          href={s.recordingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#4C1D95] underline font-semibold"
                        >
                          Watch Cloud Recording
                        </a>
                      </>
                    )}
                  </div>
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
                            res.recordingUrl
                              ? `Synced cloud recording for "${s.title}".`
                              : `Recording status for "${s.title}": ${res.recordingStatus}.`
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
            ))}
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
                    onClick={() => void deleteDoc(doc(db, 'audio_lessons', l.id))}
                    className="text-red-600 font-normal hover:underline cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
                <AudioPlayer src={l.audioUrl} title={l.teacherName} />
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
                    onClick={() => void updateDoc(doc(db, 'recorded_lessons', v.id), { isPublished: !v.isPublished })}
                    className="px-3 py-1.5 border border-slate-200 rounded-lg cursor-pointer"
                  >
                    {v.isPublished ? 'Unpublish' : 'Publish'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteDoc(doc(db, 'recorded_lessons', v.id))}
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
                        await updateDoc(doc(db, 'attendance', a.id), {
                          status: next,
                          correctedByAdmin: true,
                          updatedAt: serverTimestamp(),
                        });
                        notifyToast(`Corrected ${a.studentName} attendance on ${a.date} -> ${next}`);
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
                      const count = await generateMonthlyFeesForStudents({
                        admin,
                        billingMonth,
                        dueDate: feeDueDate,
                        students,
                        courses,
                        discountInr: feeDiscount,
                      });
                      notifyToast(`Generated ${count} monthly invoices for ${billingMonth}.`);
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
                    <option value="exam">Exam Fee</option>
                    <option value="other">Other / Books Fee</option>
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
                                          .finally(() => setFeeActionBusyId(null));
                                      }}
                                      className="px-2.5 py-1.5 bg-amber-100 text-amber-950 border border-amber-300 rounded-lg font-medium cursor-pointer disabled:opacity-50"
                                    >
                                      Simulate Demo Pay
                                    </button>
                                  )}
                                </>
                              )}
                              {f.status === 'paid' && (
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
                    onClick={() => void deleteDoc(doc(db, 'expenses', ex.id))}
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

      {/* 22, 23, 24. REPORTS */}
      {(activeTab === 'fee-reports' || activeTab === 'teacher-reports' || activeTab === 'student-reports') && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 capitalize">{activeTab.replace('-', ' ')}</h2>
              <p className="text-xs text-slate-500">Real-time Cloud Firestore analytics &amp; CSV export</p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (activeTab === 'fee-reports') {
                  downloadCsvReport(
                    'academy-fee-report.csv',
                    ['Invoice', 'Student', 'Course', 'Month', 'Total INR', 'Paid INR', 'Status'],
                    feeRecords.map((f) => [f.id, f.studentName, f.courseTitle, f.billingMonth, f.totalAmountInr, f.paidAmountInr, f.status])
                  );
                } else if (activeTab === 'teacher-reports') {
                  downloadCsvReport(
                    'academy-teacher-report.csv',
                    ['Teacher', 'Gender', 'Status', 'Assigned Batches', 'Audio Reviews'],
                    teachers.map((t) => [
                      t.displayName,
                      t.gender,
                      t.approvalStatus,
                      batches.filter((b) => b.teacherUid === t.uid).length,
                      audioSubmissions.filter((a) => a.teacherUid === t.uid && a.status !== 'pending_review').length,
                    ])
                  );
                } else {
                  downloadCsvReport(
                    'academy-student-report.csv',
                    ['Student ID', 'Name', 'Gender', 'Course', 'Active'],
                    students.map((s) => [s.studentCode || s.uid, s.displayName, s.gender, s.currentCourseId || '', s.isActive ? 'Yes' : 'No'])
                  );
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#4C1D95] text-white rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download CSV</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-slate-500">Collected Total</div>
              <div className="text-xl font-bold font-mono text-emerald-700">₹{collectedFeesTotal.toLocaleString('en-IN')}</div>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-slate-500">Selected Month ({billingMonth})</div>
              <div className="text-xl font-bold font-mono text-[#3B0764]">₹{monthlyCollectionTotal.toLocaleString('en-IN')}</div>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-slate-500">Total Expenses</div>
              <div className="text-xl font-bold font-mono text-slate-900">₹{totalExpenses.toLocaleString('en-IN')}</div>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-slate-500">Net Surplus</div>
              <div className="text-xl font-bold font-mono text-slate-900">
                ₹{(collectedFeesTotal - totalExpenses).toLocaleString('en-IN')}
              </div>
            </div>
          </div>
        </div>
      )}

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
                const rec = await issueStudentCertificate({
                  admin,
                  student: stu,
                  course,
                  grade: certGrade,
                  completionDate: certDate,
                });
                notifyToast(`Issued certificate ${rec.certificateNumber} to ${stu.displayName}.`);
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
                  const count = await seedFreeLibraryCatalog(admin);
                  notifyToast(`Seeded ${count} free Islamic library books across courses.`);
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
                  <button type="button" onClick={() => void deleteDoc(doc(db, 'library_resources', r.id))} className="text-red-600 hover:underline cursor-pointer">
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
                await sendInAppNotification({
                  targetUid: notifTargetUid,
                  title: notifTitle,
                  message: notifMsg,
                  category: 'announcement',
                });
                setNotifTitle('');
                setNotifMsg('');
                notifyToast('Notification sent.');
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
          <NotificationsPanel notifications={notifications} />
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
                <button type="button" onClick={() => void deleteDoc(doc(db, 'announcements', a.id))} className="text-red-600 cursor-pointer">Delete</button>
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
                    await updateDoc(doc(db, 'support_tickets', t.id), {
                      replyText: ticketReplyMap[t.id] || 'Resolved by Academy Office.',
                      status: 'replied',
                      updatedAt: serverTimestamp(),
                    });
                    notifyToast('Reply posted.');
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
                Live server endpoint health (<code className="font-mono">/api/zoom/signature</code>,{' '}
                <code className="font-mono">/api/razorpay/*</code> &amp; Cloud Functions in{' '}
                <code className="font-mono">{FUNCTIONS_REGION}</code>)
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
                  <span>ZOOM_CLIENT_KEY</span>
                  <span className={integrationStatus?.zoomKeyPresent ? 'text-emerald-700 font-bold' : 'text-amber-700'}>
                    {integrationStatus?.zoomKeyPresent ? 'Configured' : 'Not Set'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>ZOOM_CLIENT_SECRET</span>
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
                      : 'Optional / Not Set'}
                </span>
              </div>
              <p className="text-slate-600 leading-relaxed">
                Auto-creates meetings with cloud recording (<code className="font-mono">/api/zoom/meetings</code>) and receives recording/end events at <code className="font-mono">/api/zoom/webhook</code>.
              </p>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span>ZOOM_ACCOUNT_ID</span>
                  <span className={integrationStatus?.zoomS2SAccountPresent ? 'text-emerald-700 font-bold' : 'text-amber-700'}>
                    {integrationStatus?.zoomS2SAccountPresent ? 'Configured' : 'Not Set'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>ZOOM_S2S_CLIENT_ID</span>
                  <span className={integrationStatus?.zoomS2SClientIdPresent ? 'text-emerald-700 font-bold' : 'text-amber-700'}>
                    {integrationStatus?.zoomS2SClientIdPresent ? 'Configured' : 'Not Set'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>ZOOM_S2S_CLIENT_SECRET</span>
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
            <strong>Security Notice:</strong> Private API secrets (<code className="font-mono">ZOOM_CLIENT_SECRET</code>, <code className="font-mono">ZOOM_S2S_CLIENT_SECRET</code>, <code className="font-mono">ZOOM_WEBHOOK_SECRET_TOKEN</code>, and{' '}
            <code className="font-mono">RAZORPAY_KEY_SECRET</code>) are never stored in the browser or Firestore. Configure the environment variables in{' '}
            <strong>Settings → Secrets</strong> (or server <code className="font-mono">.env</code> and Cloud Functions environment) and Zoom Live Sabak, Cloud Recordings, and Razorpay Parent Payments activate immediately.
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

      {printableDoc && (
        <PrintableDocumentModal doc={printableDoc} onClose={() => setPrintableDoc(null)} />
      )}
      {readingBook && (
        <BookReaderModal book={readingBook} onClose={() => setReadingBook(null)} />
      )}
    </PortalShell>
  );
}
