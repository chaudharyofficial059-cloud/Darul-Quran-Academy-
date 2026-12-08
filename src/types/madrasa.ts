export const BOOTSTRAP_ADMIN_EMAIL = 'chaudharyofficial059@gmail.com';

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const MEETING_NUMBER_PATTERN = /^[0-9]{9,15}$/;

export const MADRASA_LIMITS = {
  idMax: 128,
  nameMax: 120,
  arabicNameMax: 120,
  emailMax: 254,
  phoneMax: 30,
  addressMax: 320,
  titleMax: 160,
  descMax: 1200,
  urlMax: 1200,
  fileMaxBytes: 25 * 1024 * 1024,
  recordingMaxBytes: 100 * 1024 * 1024,
} as const;

export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'male_teacher'
  | 'female_teacher'
  | 'male_student'
  | 'female_student'
  | 'parent';

export type PortalType = 'student' | 'teacher' | 'parent' | 'admin';

export type GenderType = 'male' | 'female';
export type ApprovalStatus = 'approved' | 'pending' | 'deactivated';

export type AppLanguageCode = 'en' | 'ur' | 'ar' | 'hi';

export interface AppLanguageOption {
  code: AppLanguageCode;
  englishLabel: string;
  nativeLabel: string;
  dir: 'ltr' | 'rtl';
}

export const APP_LANGUAGE_OPTIONS: AppLanguageOption[] = [
  { code: 'en', englishLabel: 'English', nativeLabel: 'English', dir: 'ltr' },
  { code: 'ur', englishLabel: 'Urdu', nativeLabel: 'اردو', dir: 'rtl' },
  { code: 'ar', englishLabel: 'Arabic', nativeLabel: 'العربية', dir: 'rtl' },
  { code: 'hi', englishLabel: 'Hindi', nativeLabel: 'हिन्दी', dir: 'ltr' },
];

export function isRtlLanguage(code: AppLanguageCode): boolean {
  return code === 'ur' || code === 'ar';
}

export function normalizeAppLanguageCode(raw?: string | null): AppLanguageCode {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean) return 'en';
  if (clean === 'ur' || clean.includes('urdu') || clean.includes('اردو')) return 'ur';
  if (clean === 'ar' || clean.includes('arab') || clean.includes('عرب')) return 'ar';
  if (clean === 'hi' || clean.includes('hind') || clean.includes('हिन्द')) return 'hi';
  return 'en';
}

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  male_teacher: 'Male Teacher (Ustadh)',
  female_teacher: 'Female Teacher (Ustadha)',
  male_student: 'Male Student',
  female_student: 'Female Student',
  parent: 'Parent / Guardian',
};

export function getPortalForRole(role: UserRole): PortalType {
  if (role === 'super_admin' || role === 'admin') return 'admin';
  if (role === 'male_teacher' || role === 'female_teacher') return 'teacher';
  if (role === 'parent') return 'parent';
  return 'student';
}

export function getPortalRoutePath(portal: PortalType): string {
  return `/${portal}`;
}

export function parsePortalRoute(pathname: string): PortalType | null {
  const normalized = pathname.replace(/\/+$/, '').toLowerCase();
  if (normalized === '/admin') return 'admin';
  if (normalized === '/teacher') return 'teacher';
  if (normalized === '/student') return 'student';
  if (normalized === '/parent') return 'parent';
  return null;
}

export function isPrivacyPolicyPath(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, '').toLowerCase();
  return normalized === '/privacy-policy' || normalized === '/privacy';
}

export function parseLegalPolicyPath(pathname: string): 'privacy' | 'terms' | 'refund' | null {
  const normalized = pathname.replace(/\/+$/, '').toLowerCase();
  if (normalized === '/privacy-policy' || normalized === '/privacy') return 'privacy';
  if (normalized === '/terms' || normalized === '/terms-and-conditions') return 'terms';
  if (normalized === '/refund-policy' || normalized === '/cancellation-policy') return 'refund';
  return null;
}

export interface AdminPermissions {
  manageAdmissions: boolean;
  manageUsers: boolean;
  manageAcademics: boolean;
  manageFees: boolean;
  manageReports: boolean;
  manageSettings: boolean;
}

export interface MadrasaUser {
  uid: string;
  studentCode?: string;
  displayName: string;
  arabicName?: string;
  email: string;
  phone?: string;
  whatsapp?: string;
  address?: string;
  dateOfBirth?: string;
  gender: GenderType;
  role: UserRole;
  approvalStatus: ApprovalStatus;
  isActive: boolean;
  disabled?: boolean;
  status?: 'active' | 'deactivated';
  photoURL?: string;
  linkedStudentIds?: string[];
  linkedParentUids?: string[];
  assignedBatchIds?: string[];
  assignedTeacherUid?: string;
  assignedTeacherName?: string;
  linkedParentNames?: string[];
  currentCourseId?: string;
  preferredLanguage?: string;
  permissions?: string[] | AdminPermissions;
  studentActivated?: boolean;
  activatedAt?: unknown;
  admissionId?: string;
  admissionFeeId?: string;
  signatureUrl?: string;
  signatureStoragePath?: string;
  isDemo?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AdmissionStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'correction_requested';

export interface AdmissionApplication {
  id: string;
  applicationNumber: string;
  studentName: string;
  arabicName: string;
  dateOfBirth: string;
  gender: GenderType;
  parentName: string;
  mobile: string;
  whatsapp: string;
  email: string;
  address: string;
  previousEducation: string;
  quranExperience: string;
  courseId: string;
  courseTitle: string;
  preferredLanguage: string;
  preferredTiming: string;
  teacherGenderPref: GenderType;
  photoUrl?: string;
  documentUrl?: string;
  parentConsent: boolean;
  status: AdmissionStatus;
  adminNotes?: string;
  cancelledReason?: string;
  assignedStudentCode?: string;
  assignedBatchId?: string;
  assignedTeacherUid?: string;
  admissionFeeInr: number;
  admissionFeeStatus?: 'pending' | 'payment_initiated' | 'paid' | 'verified' | 'waived';
  admissionFeeId?: string;
  studentActivated?: boolean;
  studentIsActive?: boolean;
  studentDisabled?: boolean;
  studentAccountStatus?: 'active' | 'deactivated';
  activatedAt?: unknown;
  submittedByUid?: string;
  isDemo?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function isStudentAccountDeactivated(
  record?:
    | {
        isActive?: boolean;
        disabled?: boolean;
        status?: string;
        approvalStatus?: string;
        studentIsActive?: boolean;
        studentDisabled?: boolean;
        studentAccountStatus?: string;
      }
    | null
): boolean {
  if (!record) return false;
  if (record.isActive === false) return true;
  if (record.disabled === true) return true;
  if (record.status === 'deactivated') return true;
  if (record.approvalStatus === 'deactivated') return true;
  if (record.studentIsActive === false) return true;
  if (record.studentDisabled === true) return true;
  if (record.studentAccountStatus === 'deactivated') return true;
  return false;
}

export interface AdmissionTracking {
  applicationNumber: string;
  studentName: string;
  courseTitle: string;
  status: AdmissionStatus;
  remarks?: string;
  assignedStudentCode?: string;
  updatedAt?: unknown;
}

export type CourseProgramCategory =
  | 'Noorani Qaida'
  | 'Nazra Quran'
  | 'Quran with Tajweed'
  | 'Hifz-ul-Quran'
  | 'Islamic Studies'
  | 'Duas & Sunnah'
  | 'Namaz Learning'
  | 'Arabic Learning'
  | 'Basic Islamic Knowledge';

export const COURSE_PROGRAMS: CourseProgramCategory[] = [
  'Noorani Qaida',
  'Nazra Quran',
  'Quran with Tajweed',
  'Hifz-ul-Quran',
  'Islamic Studies',
  'Duas & Sunnah',
  'Namaz Learning',
  'Arabic Learning',
  'Basic Islamic Knowledge',
];

export interface MadrasaCourse {
  id: string;
  title: string;
  arabicTitle: string;
  category: CourseProgramCategory;
  description: string;
  level: string;
  durationMonths: number;
  totalLessons: number;
  monthlyFeeInr: number;
  admissionFeeInr: number;
  gradingCriteria: string;
  syllabusTopics: string[];
  coverImage: string;
  status: 'active' | 'upcoming' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MadrasaSubject {
  id: string;
  courseId: string;
  courseTitle: string;
  name: string;
  arabicName: string;
  bookName?: string;
  defaultTotalMarks?: number;
  defaultPassingMarks?: number;
  totalLessons: number;
  description: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MadrasaBatch {
  id: string;
  name: string;
  courseId: string;
  courseTitle: string;
  teacherUid: string;
  teacherName: string;
  teacherGender: GenderType;
  studentGenderGroup: 'male' | 'female' | 'mixed';
  timingLabel: string;
  language: string;
  zoomMeetingNumber: string;
  meetingUrl?: string;
  meetingProvider?: 'zoom';
  studentUids: string[];
  linkedParentUids?: string[];
  status: 'active' | 'archived';
  isDemo?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TimetableEntry {
  id: string;
  batchId: string;
  batchName: string;
  courseId: string;
  teacherUid: string;
  teacherName: string;
  dayOfWeek: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
  startTime: string;
  endTime: string;
  subjectName: string;
  zoomMeetingNumber: string;
  createdAt?: unknown;
}

export interface ZoomRecordingFile {
  id: string;
  fileType: string;
  playUrl?: string;
  downloadUrl?: string;
  recordingStart?: string;
  recordingEnd?: string;
}

export interface MadrasaLiveSession {
  id: string;
  batchId: string;
  batchName: string;
  courseId: string;
  courseTitle: string;
  subjectName?: string;
  teacherUid: string;
  teacherName: string;
  title: string;
  instructions?: string;
  scheduledDate: string;
  scheduledTime: string;
  durationMinutes: number;
  zoomMeetingNumber: string;
  zoomUuid?: string;
  zoomPasscode?: string;
  meetingUrl?: string;
  joinUrl?: string;
  startUrl?: string;
  meetingProvider?: 'zoom';
  status: 'scheduled' | 'live' | 'completed' | 'cancelled';
  cancelledReason?: string;
  targetStudentUids?: string[];
  allowedStudentUids?: string[];
  linkedParentUids?: string[];
  attendeeUids?: string[];
  recordingStatus?: 'none' | 'processing' | 'completed' | 'no_cloud_recording';
  recordingUrl?: string;
  recordingAudioUrl?: string;
  recordingStoragePath?: string;
  recordingFiles?: ZoomRecordingFile[];
  recordingSource?: 'browser_recorder' | 'zoom_cloud' | 'manual_upload';
  recordingSizeBytes?: number;
  recordingDurationSeconds?: number;
  recordingPublished?: boolean;
  recordingStatusNote?: string;
  completedDurationMinutes?: number;
  reminderSent30Min?: boolean;
  reminderSentAt?: string;
  reminderRecipientUids?: string[];
  reminderLastError?: string;
  startedAt?: unknown;
  endedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'leave' | 'excused';

export interface AttendanceRecord {
  id: string;
  date: string;
  batchId: string;
  batchName: string;
  courseId: string;
  sessionId?: string;
  studentUid: string;
  studentName: string;
  teacherUid: string;
  status: AttendanceStatus;
  notes?: string;
  correctedByAdmin?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AudioLesson {
  id: string;
  courseId: string;
  courseTitle: string;
  batchId: string;
  teacherUid: string;
  teacherName: string;
  title: string;
  surahOrLesson: string;
  description: string;
  audioUrl: string;
  storagePath: string;
  durationSeconds: number;
  durationLabel?: string;
  createdAt?: unknown;
}

export interface AudioSubmission {
  id: string;
  lessonId?: string;
  courseId: string;
  courseTitle: string;
  batchId: string;
  studentUid: string;
  studentName: string;
  teacherUid: string;
  title: string;
  surahOrAyah: string;
  studentAudioUrl: string;
  studentStoragePath: string;
  durationSeconds: number;
  status: 'pending_review' | 'approved' | 're_record_requested';
  teacherFeedback?: string;
  teacherFeedbackAudioUrl?: string;
  tajweedScore?: number;
  submittedAt?: unknown;
  reviewedAt?: unknown;
}

export interface RecordedLesson {
  id: string;
  courseId: string;
  courseTitle: string;
  batchId?: string;
  chapterName: string;
  title: string;
  description: string;
  teacherUid: string;
  teacherName: string;
  videoUrl: string;
  storagePath?: string;
  durationMinutes: number;
  durationLabel?: string;
  isPublished: boolean;
  createdAt?: unknown;
}

export interface WatchProgress {
  id: string;
  studentUid: string;
  videoId: string;
  lastPositionSeconds: number;
  completed: boolean;
  updatedAt?: unknown;
}

export interface HomeworkAssignment {
  id: string;
  courseId: string;
  courseTitle: string;
  batchId: string;
  batchName: string;
  teacherUid: string;
  teacherName: string;
  title: string;
  instructions: string;
  dueDate: string;
  attachmentUrl?: string;
  maxMarks: number;
  createdAt?: unknown;
}

export interface HomeworkSubmission {
  id: string;
  homeworkId: string;
  homeworkTitle: string;
  courseId: string;
  batchId: string;
  studentUid: string;
  studentName: string;
  teacherUid: string;
  notes: string;
  fileUrl?: string;
  fileName?: string;
  status: 'submitted' | 'reviewed';
  marksObtained?: number;
  grade?: string;
  teacherComment?: string;
  submittedAt?: unknown;
  reviewedAt?: unknown;
}

export interface MadrasaExam {
  id: string;
  courseId: string;
  courseTitle: string;
  batchId: string;
  batchName: string;
  title: string;
  subjectName: string;
  examDate: string;
  maxMarks: number;
  passingMarks: number;
  teacherUid: string;
  teacherName: string;
  createdAt?: unknown;
}

export interface ExamResult {
  id: string;
  examId: string;
  examTitle: string;
  subjectName: string;
  courseId: string;
  batchId: string;
  studentUid: string;
  studentName: string;
  marksObtained: number;
  maxMarks: number;
  grade: string;
  remarks: string;
  published: boolean;
  recordedByUid: string;
  createdAt?: unknown;
}

export interface StudentProgressRecord {
  id: string;
  studentUid: string;
  studentName: string;
  courseId: string;
  courseTitle: string;
  teacherUid: string;
  currentLesson: string;
  completedLessonsCount: number;
  totalLessonsCount: number;
  memorizationSurah: string;
  memorizationPages: number;
  readingAccuracyPct: number;
  tajweedScorePct: number;
  revisionNotes: string;
  overallPct: number;
  updatedAt?: unknown;
}

export interface TeacherRemark {
  id: string;
  studentUid: string;
  studentName: string;
  teacherUid: string;
  teacherName: string;
  batchId: string;
  type: 'appreciation' | 'warning' | 'guidance';
  title: string;
  reason: string;
  createdAt?: unknown;
}

export type FeeStatus =
  | 'pending'
  | 'payment_initiated'
  | 'paid'
  | 'verified'
  | 'rejected'
  | 'refunded'
  | 'unpaid'
  | 'partial'
  | 'overdue';

export function isFeeSettledStatus(status: FeeStatus): boolean {
  return status === 'paid' || status === 'verified';
}

export function getFeeStatusLabel(status: FeeStatus): string {
  switch (status) {
    case 'payment_initiated':
      return 'Payment Initiated';
    case 'verified':
      return 'Verified';
    case 'paid':
      return 'Paid';
    case 'rejected':
      return 'Rejected';
    case 'refunded':
      return 'Refunded';
    case 'partial':
      return 'Partial';
    case 'overdue':
      return 'Overdue';
    case 'pending':
    case 'unpaid':
    default:
      return 'Pending';
  }
}

export interface FeeRecord {
  id: string;
  studentUid: string;
  studentName: string;
  parentUid?: string;
  linkedParentUids?: string[];
  teacherUid?: string;
  admissionId?: string;
  courseId: string;
  courseTitle: string;
  feeType: 'admission' | 'monthly' | 'books' | 'additional' | 'exam' | 'other';
  billingMonth: string;
  baseAmountInr: number;
  booksFeeInr?: number;
  additionalFeeInr?: number;
  additionalFeeLabel?: string;
  discountInr: number;
  lateFeeInr: number;
  totalAmountInr: number;
  paidAmountInr: number;
  dueDate: string;
  status: FeeStatus;
  receiptNumber?: string;
  paymentMethod?: 'razorpay' | 'upi_qr' | 'razorpay_qr' | 'cash' | 'demo_simulated' | '';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpayQrId?: string;
  transactionId?: string;
  upiTransactionRef?: string;
  paymentQrPayload?: string;
  verifiedByUid?: string;
  verifiedAt?: unknown;
  rejectionReason?: string;
  refundReason?: string;
  isDemo?: boolean;
  notes?: string;
  paidAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AcademyFeeSettings {
  admissionFeeInr: number;
  defaultMonthlyTuitionFeeInr: number;
  courseMonthlyFees: Record<string, number>;
  booksFeeInr: number;
  additionalFeeInr: number;
  additionalFeeLabel: string;
  defaultDiscountInr: number;
  monthlyBillingDay: number;
  gracePeriodDays: number;
  upiId: string;
  upiPayeeName: string;
  razorpayQrEnabled: boolean;
  updatedByUid?: string;
  updatedByName?: string;
  updatedAt?: unknown;
}

export const DEFAULT_FEE_SETTINGS: AcademyFeeSettings = {
  admissionFeeInr: 500,
  defaultMonthlyTuitionFeeInr: 1500,
  courseMonthlyFees: {},
  booksFeeInr: 0,
  additionalFeeInr: 0,
  additionalFeeLabel: 'Academy Resource & Study Material Fee',
  defaultDiscountInr: 0,
  monthlyBillingDay: 5,
  gracePeriodDays: 5,
  upiId: '',
  upiPayeeName: 'DARUL QURAN ACADEMY',
  razorpayQrEnabled: true,
};

export const DEMO_FEE_SCHEDULE = {
  admissionFeeInr: 1000,
  monthlyFeeInr: 500,
} as const;

export interface DemoCredentialAccount {
  uid: string;
  role: UserRole;
  portal: PortalType;
  displayName: string;
  email: string;
  password: string;
  studentCode?: string;
  linkedParentEmail?: string;
  batchName?: string;
}

export interface DemoEnvironmentRecord {
  id: string;
  batchId: string;
  batchName: string;
  courseId: string;
  teacherEmail: string;
  accounts: DemoCredentialAccount[];
  admissionCount: number;
  admissionFeeTotalInr: number;
  monthlyFeeTotalInr: number;
  updatedAt?: unknown;
}

export interface ExpenseRecord {
  id: string;
  title: string;
  category: 'Teacher Honorarium' | 'Technology & Zoom' | 'Curriculum & Print' | 'Operations' | 'Scholarships';
  amountInr: number;
  expenseDate: string;
  notes: string;
  recordedByUid: string;
  createdAt?: unknown;
}

export interface MadrasaNotification {
  id: string;
  targetUid: string;
  targetRole?: UserRole | 'all';
  title: string;
  message: string;
  category: 'admission' | 'class' | 'attendance' | 'audio' | 'homework' | 'fee' | 'exam' | 'announcement' | 'remark';
  isRead: boolean;
  linkTab?: string;
  createdAt?: unknown;
}

export interface MadrasaAnnouncement {
  id: string;
  title: string;
  body: string;
  targetAudience: 'all' | 'students' | 'teachers' | 'parents';
  priority: 'normal' | 'urgent';
  publishedByUid: string;
  publishedByName: string;
  createdAt?: unknown;
}

export interface LibraryBookSection {
  heading: string;
  arabic?: string;
  content: string;
}

export interface LibraryResource {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  category: string;
  author: string;
  fileUrl: string;
  storagePath: string;
  fileName: string;
  sizeBytes: number;
  uploadedByUid: string;
  summary?: string;
  isFreeCatalog?: boolean;
  studySections?: LibraryBookSection[];
  createdAt?: unknown;
}

export interface CertificateRecord {
  id: string;
  certificateNumber: string;
  studentUid: string;
  studentName: string;
  linkedParentUids?: string[];
  courseId: string;
  courseTitle: string;
  completionDate: string;
  grade: string;
  issuedByUid: string;
  teacherUid?: string;
  teacherName?: string;
  teacherSignatureUrl?: string;
  principalSignatureUrl?: string;
  academySealUrl?: string;
  status: 'active' | 'revoked';
  createdAt?: unknown;
}

export type ParentTeacherMessageType =
  | 'support'
  | 'appreciation'
  | 'absence_notice'
  | 'progress_report'
  | 'homework_info'
  | 'behavioural_feedback'
  | 'announcement'
  | 'general';

export interface SupportMessage {
  id: string;
  senderUid: string;
  senderName: string;
  senderRole: UserRole;
  recipientUid?: string;
  recipientName?: string;
  studentUid?: string;
  studentName?: string;
  batchId?: string;
  subject: string;
  category: 'support' | 'parent_teacher_message';
  messageType?: ParentTeacherMessageType;
  message: string;
  replyText?: string;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentStoragePath?: string;
  status: 'open' | 'replied' | 'closed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}

export interface LoginActivityEntry {
  id: string;
  uid: string;
  email: string;
  role: string;
  deviceSummary: string;
  createdAt?: unknown;
}

export interface SafeguardingPolicy {
  enforceGenderSeparation: boolean;
  allowParentMessagingTeachers: boolean;
  requireAdminApprovalForTeachers: boolean;
  hideStudentPhotosPublicly: boolean;
  enableEmailSmsHooks: boolean;
  academyTagline: string;
  academySubtitle: string;
  admissionBannerText: string;
  contactEmail: string;
  contactPhone: string;
  updatedAt?: unknown;
}

export interface QuranReadingLog {
  uid: string;
  currentSurahNumber: number;
  currentSurahName: string;
  currentAyah: number;
  completedJuz: number;
  dailyGoalPages: number;
  tajweedFocusRule: string;
  notes: string;
  updatedAt?: unknown;
}

export const QURAN_SURAHS = [
  { number: 1, name: 'Al-Fatihah', arabic: 'الفاتحة', ayahs: 7 },
  { number: 2, name: 'Al-Baqarah', arabic: 'البقرة', ayahs: 286 },
  { number: 3, name: 'Aal-E-Imran', arabic: 'آل عمران', ayahs: 200 },
  { number: 36, name: 'Ya-Sin', arabic: 'يس', ayahs: 83 },
  { number: 55, name: 'Ar-Rahman', arabic: 'الرحمن', ayahs: 78 },
  { number: 67, name: 'Al-Mulk', arabic: 'الملك', ayahs: 30 },
  { number: 78, name: 'An-Naba', arabic: 'النبأ', ayahs: 40 },
  { number: 87, name: 'Al-A’la', arabic: 'الأعلى', ayahs: 19 },
  { number: 93, name: 'Ad-Duhaa', arabic: 'الضحى', ayahs: 11 },
  { number: 97, name: 'Al-Qadr', arabic: 'القدر', ayahs: 5 },
  { number: 103, name: 'Al-Asr', arabic: 'العصر', ayahs: 3 },
  { number: 112, name: 'Al-Ikhlas', arabic: 'الإخلاص', ayahs: 4 },
  { number: 113, name: 'Al-Falaq', arabic: 'الفلق', ayahs: 5 },
  { number: 114, name: 'An-Nas', arabic: 'الناس', ayahs: 6 },
];

export const INITIAL_MADRASA_COURSES: Omit<MadrasaCourse, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'noorani-qaida-foundation',
    title: 'Noorani Qaida & Makharij Foundation',
    arabicTitle: 'القاعدة النورانية ومخارج الحروف',
    category: 'Noorani Qaida',
    description:
      'Step-by-step foundational Arabic alphabet articulation (Makharij), Harakaat, Tanween, Sukoon, and Shaddah for beginners.',
    level: 'Beginner · Ages 5+',
    durationMonths: 4,
    totalLessons: 28,
    monthlyFeeInr: 1200,
    admissionFeeInr: 500,
    gradingCriteria: 'Letter articulation accuracy (50%), Harakaat fluency (30%), Attendance (20%)',
    syllabusTopics: [
      'Mufradaat (Isolated Letters & Makharij)',
      'Murakkabaat (Joined Letter Forms)',
      'Harakaat & Tanween Fluency',
      'Madd, Leen, Sukoon & Tashdeed',
    ],
    coverImage: '/src/assets/images/course_noorani_qaida_1795889735541.jpg',
    status: 'active',
  },
  {
    id: 'quran-with-tajweed',
    title: 'Nazra & Holy Quran with Applied Tajweed',
    arabicTitle: 'القرآن الكريم مع أحكام التجويد',
    category: 'Quran with Tajweed',
    description:
      'Guided recitation of the Holy Quran applying Noon Sakinah, Meem Sakinah, Idgham, Ikhfa, Qalqalah, and Madd rules.',
    level: 'Intermediate',
    durationMonths: 12,
    totalLessons: 60,
    monthlyFeeInr: 1800,
    admissionFeeInr: 500,
    gradingCriteria: 'Tajweed application (50%), Audio Sabak consistency (30%), Oral Exam (20%)',
    syllabusTopics: [
      'Ahkam al-Noon al-Sakinah wal-Tanween',
      'Ahkam al-Meem al-Sakinah & Ghunnah',
      'Tafkheem & Tarqeeq of Ra and Lam',
      'Waqf, Ibtida & Juz Amma Mastery',
    ],
    coverImage: '/src/assets/images/course_quran_tajweed_1795889735787.jpg',
    status: 'active',
  },
  {
    id: 'hifz-ul-quran-academy',
    title: 'Hifz-ul-Quran (Structured Memorization & Dhor)',
    arabicTitle: 'برنامج تحفيظ القرآن الكريم',
    category: 'Hifz-ul-Quran',
    description:
      'Daily Sabak, Sabqi, and Manzil revision system under certified Huffaz with separate male and female tracks.',
    level: 'Dedicated Hifz Track',
    durationMonths: 24,
    totalLessons: 120,
    monthlyFeeInr: 2500,
    admissionFeeInr: 500,
    gradingCriteria: 'Sabak retention (40%), Sabqi accuracy (35%), Manzil Dhor exam (25%)',
    syllabusTopics: [
      'Juz 30 & Juz 29 Foundation Hifz',
      'Daily Sabak + Sabqi 7-Day Cycle',
      'Monthly Manzil Quarter Assessments',
      'Complete Sanad Preparation & Testing',
    ],
    coverImage: '/src/assets/images/course_hifz_program_1795889736705.jpg',
    status: 'active',
  },
  {
    id: 'islamic-studies-arabic',
    title: 'Islamic Studies, Duas, Namaz & Arabic',
    arabicTitle: 'الدراسات الإسلامية واللغة العربية',
    category: 'Islamic Studies',
    description:
      'Comprehensive Tarbiyah curriculum covering Aqeedah, Seerah, Masnoon Duas, practical Salah/Wudu, and foundational Arabic.',
    level: 'All Levels',
    durationMonths: 9,
    totalLessons: 36,
    monthlyFeeInr: 1500,
    admissionFeeInr: 500,
    gradingCriteria: 'Written & Oral Assessments (50%), Practical Salah/Dua check (30%), Homework (20%)',
    syllabusTopics: [
      'Taharah, Wudu & Practical Namaz',
      'Daily Masnoon Duas & Adab-e-Sunnah',
      'Seerah of Prophet Muhammad (SAW)',
      'Foundational Arabic Vocabulary & Grammar',
    ],
    coverImage: '/src/assets/images/course_arabic_islamic_1795889737003.jpg',
    status: 'active',
  },
];

export const INITIAL_LIBRARY_RESOURCES: Omit<LibraryResource, 'createdAt' | 'uploadedByUid'>[] = [
  {
    id: 'book-noorani-qaida-complete',
    title: 'Noorani Qaida (Complete Makharij & Takhti Guide)',
    courseId: 'noorani-qaida-foundation',
    courseTitle: 'Noorani Qaida & Makharij Foundation',
    category: 'Noorani Qaida',
    author: 'Maulana Noor Muhammad Ludhianvi (Academy Edition)',
    fileUrl: '',
    storagePath: '',
    fileName: 'noorani-qaida-academy-edition.pdf',
    sizeBytes: 0,
    isFreeCatalog: true,
    summary:
      'Foundational Arabic alphabet articulation (Makharij), Murakkabaat joined letter forms, Harakaat, Tanween, Sukoon, and Tashdeed.',
    studySections: [
      {
        heading: 'Lesson 1: Mufradaat (Isolated Arabic Letters)',
        arabic: 'ا ب ت ث ج ح خ د ذ ر ز س ش ص ض ط ظ ع غ ف ق ك ل م ن و ه ء ي',
        content:
          'Practice each of the 29 Huruf-e-Mufradaat with distinct Makharij (throat, tongue, lips, and nasal passage). Avoid elongating short consonants.',
      },
      {
        heading: 'Lesson 2: Harakaat (Fathah, Kasrah, Dammah)',
        arabic: 'بَ بِ بُ · تَ تِ تُ · ثَ ثِ ثُ',
        content:
          'Each short vowel lasts exactly one count (one harakah). Never stretch a Fathah into Alif, Kasrah into Yaa, or Dammah into Waaw.',
      },
      {
        heading: 'Lesson 3: Sukoon (Jazm) & Qalqalah Letters',
        arabic: 'أَبْ · أَجْ · أَدْ · أَطْ · أَقْ (قُطْبُ جَدٍّ)',
        content:
          'When Qaaf, Taa, Baa, Jeem, or Daal carries a Sukoon, produce a crisp echoing bounce (Qalqalah) without adding a vowel sound.',
      },
    ],
  },
  {
    id: 'book-nazra-quran-juz-amma',
    title: 'Nazra Quran & Juz Amma Recitation Workbook',
    courseId: 'quran-with-tajweed',
    courseTitle: 'Nazra & Holy Quran with Applied Tajweed',
    category: 'Nazra Quran',
    author: 'Darul Quran Curriculum Board',
    fileUrl: '',
    storagePath: '',
    fileName: 'nazra-juz-amma-workbook.pdf',
    sizeBytes: 0,
    isFreeCatalog: true,
    summary:
      'Guided Juz 30 (Amma Para) reading practice from Surah An-Naba to Surah An-Nas with Waqf stop signs and fluency checkpoints.',
    studySections: [
      {
        heading: 'Surah Al-Fatihah (The Opening)',
        arabic: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ ۝ الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ',
        content:
          'Recite slowly with Tarteel, distinguishing heavy letters (Khaa, Saad, Daad, Taa, Zaa, Ghayn, Qaaf) from light letters.',
      },
      {
        heading: 'Surah Al-Ikhlas, Al-Falaq & An-Nas (Al-Mu’awwidhat)',
        arabic: 'قُلْ هُوَ اللَّهُ أَحَدٌ ۝ اللَّهُ الصَّمَدُ',
        content:
          'Observe Qalqalah Kubra when stopping on the final Daal of Al-Ikhlas and Al-Falaq, and full Ghunnah on Mushaddad Noon in An-Nas.',
      },
    ],
  },
  {
    id: 'book-tajweed-rules-handbook',
    title: 'Essential Tajweed Rules & Makharij Handbook',
    courseId: 'quran-with-tajweed',
    courseTitle: 'Nazra & Holy Quran with Applied Tajweed',
    category: 'Quran with Tajweed',
    author: 'Qari Abdul Basit Curriculum Desk',
    fileUrl: '',
    storagePath: '',
    fileName: 'essential-tajweed-handbook.pdf',
    sizeBytes: 0,
    isFreeCatalog: true,
    summary:
      'Clear reference for Noon Sakinah & Tanween (Izhar, Idgham, Iqlab, Ikhfa), Meem Sakinah, Madd lengths, and Lam/Ra Tafkheem rules.',
    studySections: [
      {
        heading: '1. Four Rules of Noon Sakinah & Tanween',
        arabic: 'إظهار · إدغام · إقلاب · إخفاء',
        content:
          'Izhar Halqi (throat letters: ء ه ع ح غ خ), Idgham (ي ر م ل و ن — with Ghunnah on ي ن م و), Iqlab (before ب), and Ikhfa (remaining 15 letters).',
      },
      {
        heading: '2. Rules of Meem Sakinah & Ghunnah',
        arabic: 'إخفاء شفوي · إدغام شفوي · إظهار شفوي',
        content:
          'Hold Ghunnah for 2 full counts on Noon Mushaddadah (نّ) and Meem Mushaddadah (مّ) in every position.',
      },
    ],
  },
  {
    id: 'book-40-hadith-nawawi',
    title: '40 Hadith Essentials (Al-Arba’in An-Nawawiyyah)',
    courseId: 'islamic-studies-arabic',
    courseTitle: 'Islamic Studies, Duas, Namaz & Arabic',
    category: 'Islamic Studies',
    author: 'Imam Yahya ibn Sharaf al-Nawawi',
    fileUrl: '',
    storagePath: '',
    fileName: '40-hadith-nawawi-essentials.pdf',
    sizeBytes: 0,
    isFreeCatalog: true,
    summary:
      'Foundational prophetic traditions on intention, Islam-Iman-Ihsan, halal livelihood, brotherhood, and character.',
    studySections: [
      {
        heading: 'Hadith 1: Sincerity of Intention (Niyyah)',
        arabic: 'إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى',
        content:
          'Actions are judged strictly by intentions, and every person shall have only what they intended. Begin every Sabak seeking the pleasure of Allah.',
      },
      {
        heading: 'Hadith 13: Love for Your Brother',
        arabic: 'لَا يُؤْمِنُ أَحَدُكُمْ حَتَّى يُحِبَّ لِأَخِيهِ مَا يُحِبُّ لِنَفْسِهِ',
        content:
          'None of you truly believes until he loves for his brother what he loves for himself.',
      },
    ],
  },
  {
    id: 'book-masnoon-duas-sunnah',
    title: 'Masnoon Daily Duas & Sunnah Adhkar',
    courseId: 'islamic-studies-arabic',
    courseTitle: 'Islamic Studies, Duas, Namaz & Arabic',
    category: 'Duas & Sunnah',
    author: 'Darul Quran Tarbiyah Wing',
    fileUrl: '',
    storagePath: '',
    fileName: 'masnoon-daily-duas-sunnah.pdf',
    sizeBytes: 0,
    isFreeCatalog: true,
    summary:
      'Authentic morning/evening supplications, duas for seeking knowledge, entering/leaving home, meals, travel, and parents.',
    studySections: [
      {
        heading: 'Dua for Increasing Knowledge',
        arabic: 'رَبِّ زِدْنِي عِلْمًا · اللَّهُمَّ انْفَعْنِي بِمَا عَلَّمْتَنِي وَعَلِّمْنِي مَا يَنْفَعُنِي',
        content:
          'My Lord, increase me in knowledge. O Allah, benefit me through what You have taught me and teach me what will benefit me.',
      },
      {
        heading: 'Dua for Parents',
        arabic: 'رَّبِّ ارْحَمْهُمَا كَمَا رَبَّيَانِي صَغِيرًا',
        content:
          'My Lord, have mercy upon them (both my parents) as they brought me up when I was small.',
      },
    ],
  },
  {
    id: 'book-namaz-seerah-basics',
    title: 'Practical Namaz, Wudu & Seerah Foundation',
    courseId: 'islamic-studies-arabic',
    courseTitle: 'Islamic Studies, Duas, Namaz & Arabic',
    category: 'Namaz Learning',
    author: 'Darul Quran Fiqh & Seerah Desk',
    fileUrl: '',
    storagePath: '',
    fileName: 'namaz-wudu-seerah-guide.pdf',
    sizeBytes: 0,
    isFreeCatalog: true,
    summary:
      'Step-by-step Wudu, five daily Salah postures & recitations (Thana, Tashahhud, Durood Shareef), and key Seerah milestones.',
    studySections: [
      {
        heading: 'Four Faraid of Wudu & Five Daily Prayers',
        arabic: 'إِنَّ الصَّلَاةَ كَانَتْ عَلَى الْمُؤْمِنِينَ كِتَابًا مَّوْقُوتًا',
        content:
          'Faraid of Wudu: washing the face, arms including elbows, wiping a quarter of the head (Masah), and washing both feet including ankles.',
      },
      {
        heading: 'Tashahhud (At-Tahiyyat)',
        arabic: 'التَّحِيَّاتُ لِلَّهِ وَالصَّلَوَاتُ وَالطَّيِّبَاتُ',
        content:
          'Recited while seated calmly in Qa’dah during every two-rak’ah and final sitting of Salah.',
      },
    ],
  },
  {
    id: 'book-urdu-qaida-foundation',
    title: 'Urdu Qaida & Islamic Reading Foundation',
    courseId: 'noorani-qaida-foundation',
    courseTitle: 'Noorani Qaida & Makharij Foundation',
    category: 'Basic Islamic Knowledge',
    author: 'Darul Quran Language Department',
    fileUrl: '',
    storagePath: '',
    fileName: 'urdu-qaida-foundation.pdf',
    sizeBytes: 0,
    isFreeCatalog: true,
    summary:
      'Haroof-e-Tahajji (Alif to Yay), short & long Urdu vowel joins, simple Islamic vocabulary, and reading exercises for children.',
    studySections: [
      {
        heading: 'Haroof-e-Tahajji & Joined Forms',
        arabic: 'ا ب پ ت ٹ ث ج چ ح خ د ڈ ذ ر ڑ ز ژ س ش ص ض ط ظ ع غ ف ق ک گ ل م ن و ہ ی ے',
        content:
          'Identify Urdu-specific letters (پ ٹ چ ڈ ڑ ژ گ ے) alongside Arabic script letters so students read Islamic Urdu texts confidently.',
      },
    ],
  },
];

// ---------------- MARKSHEETS, GRADES, SIGNATURES, SEAL, AWARDS & ARCHIVE ----------------

export interface AcademyBrandingSettings {
  principalSignatureUrl: string;
  principalSignatureStoragePath?: string;
  principalNameTitle: string;
  academySealUrl: string;
  academySealStoragePath?: string;
  androidApkUrl?: string;
  androidAabUrl?: string;
  updatedByUid?: string;
  updatedAt?: unknown;
}

export const DEFAULT_ACADEMY_BRANDING: AcademyBrandingSettings = {
  principalSignatureUrl: '',
  principalSignatureStoragePath: '',
  principalNameTitle: 'Principal / Academy Registrar',
  academySealUrl: '',
  academySealStoragePath: '',
  androidApkUrl: '',
  androidAabUrl: '',
};

export interface GradeRule {
  id: string;
  gradeName: string;
  minPercentage: number;
  maxPercentage: number;
  description: string;
  isPassing: boolean;
}

export interface GradeConfiguration {
  rules: GradeRule[];
  overallPassingPercentage: number;
  updatedByUid?: string;
  updatedAt?: unknown;
}

export const DEFAULT_GRADE_CONFIGURATION: GradeConfiguration = {
  overallPassingPercentage: 40,
  rules: [
    { id: 'grade-aplus', gradeName: 'A+', minPercentage: 90, maxPercentage: 100, description: 'Mumtaz (Distinction)', isPassing: true },
    { id: 'grade-a', gradeName: 'A', minPercentage: 80, maxPercentage: 89, description: 'Jayyid Jiddan (Excellent)', isPassing: true },
    { id: 'grade-b', gradeName: 'B', minPercentage: 70, maxPercentage: 79, description: 'Jayyid (Very Good)', isPassing: true },
    { id: 'grade-c', gradeName: 'C', minPercentage: 60, maxPercentage: 69, description: 'Maqbool (Good)', isPassing: true },
    { id: 'grade-d', gradeName: 'D', minPercentage: 40, maxPercentage: 59, description: 'Pass', isPassing: true },
    { id: 'grade-f', gradeName: 'F', minPercentage: 0, maxPercentage: 39, description: 'Needs Improvement (Fail)', isPassing: false },
  ],
};

export interface MarksheetSubjectEntry {
  id: string;
  subjectName: string;
  bookName: string;
  examinationName: string;
  totalMarks: number;
  passingMarks: number;
  obtainedMarks: number;
  percentage: number;
  grade: string;
  passed: boolean;
  teacherRemarks: string;
}

export interface OfficialMarksheet {
  id: string;
  marksheetNumber: string;
  studentUid: string;
  studentName: string;
  studentCode?: string;
  parentUid?: string;
  linkedParentUids?: string[];
  courseId: string;
  courseTitle: string;
  batchId?: string;
  batchName?: string;
  examinationName: string;
  academicSession: string;
  issueDate: string;
  subjects: MarksheetSubjectEntry[];
  overallTotalMarks: number;
  overallObtainedMarks: number;
  overallPercentage: number;
  overallGrade: string;
  overallPassed: boolean;
  teacherUid?: string;
  teacherName?: string;
  teacherSignatureUrl?: string;
  principalSignatureUrl?: string;
  academySealUrl?: string;
  overallRemarks?: string;
  status: 'draft' | 'published';
  createdByUid: string;
  createdByName?: string;
  publishedByUid?: string;
  publishedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

function resolveGradeRuleForPercentage(
  percentage: number,
  gradeConfig: GradeConfiguration
): GradeRule | undefined {
  const rules = [...(gradeConfig?.rules || DEFAULT_GRADE_CONFIGURATION.rules)].sort(
    (a, b) => Number(b.minPercentage) - Number(a.minPercentage)
  );
  const exact = rules.find(
    (r) => percentage >= Number(r.minPercentage) && percentage <= Number(r.maxPercentage)
  );
  if (exact) return exact;
  const rounded = Math.round(percentage);
  const roundedMatch = rules.find(
    (r) => rounded >= Number(r.minPercentage) && rounded <= Number(r.maxPercentage)
  );
  if (roundedMatch) return roundedMatch;
  return rules.find((r) => rounded >= Number(r.minPercentage)) || rules[rules.length - 1];
}

export function computeMarksheetSubjectRow(
  input: {
    id: string;
    subjectName: string;
    bookName: string;
    examinationName: string;
    totalMarks: number;
    passingMarks: number;
    obtainedMarks: number;
    teacherRemarks: string;
  },
  gradeConfig: GradeConfiguration
): MarksheetSubjectEntry {
  const totalMarks = Number(input.totalMarks);
  const passingMarks = Number(input.passingMarks);
  const obtainedMarks = Number(input.obtainedMarks);

  if (!Number.isFinite(totalMarks) || totalMarks <= 0) {
    throw new Error(`Total marks must be greater than zero for ${input.subjectName || 'subject'}.`);
  }
  if (!Number.isFinite(obtainedMarks) || obtainedMarks < 0) {
    throw new Error(`Obtained marks cannot be negative for ${input.subjectName || 'subject'}.`);
  }
  if (obtainedMarks > totalMarks) {
    throw new Error(
      `Invalid marks for ${input.subjectName || 'subject'}: Obtained marks (${obtainedMarks}) cannot exceed Total marks (${totalMarks}).`
    );
  }
  if (!Number.isFinite(passingMarks) || passingMarks < 0 || passingMarks > totalMarks) {
    throw new Error(`Passing marks must be between 0 and ${totalMarks} for ${input.subjectName || 'subject'}.`);
  }

  const percentage = Math.round((obtainedMarks / totalMarks) * 1000) / 10;
  const matchedRule = resolveGradeRuleForPercentage(percentage, gradeConfig);
  const grade = matchedRule?.gradeName || '—';
  const passed = obtainedMarks >= passingMarks && (matchedRule ? matchedRule.isPassing : percentage >= (gradeConfig?.overallPassingPercentage ?? 40));

  return {
    id: input.id,
    subjectName: input.subjectName.trim(),
    bookName: input.bookName.trim(),
    examinationName: input.examinationName.trim(),
    totalMarks,
    passingMarks,
    obtainedMarks,
    percentage,
    grade,
    passed,
    teacherRemarks: input.teacherRemarks.trim(),
  };
}

export function recalculateMarksheetTotals(
  rows: MarksheetSubjectEntry[],
  gradeConfig: GradeConfiguration
): {
  recalculatedSubjects: MarksheetSubjectEntry[];
  overallTotalMarks: number;
  overallObtainedMarks: number;
  overallPercentage: number;
  overallGrade: string;
  overallPassed: boolean;
} {
  const recalculatedSubjects = (rows || []).map((r) =>
    computeMarksheetSubjectRow(
      {
        id: r.id,
        subjectName: r.subjectName,
        bookName: r.bookName,
        examinationName: r.examinationName,
        totalMarks: r.totalMarks,
        passingMarks: r.passingMarks,
        obtainedMarks: r.obtainedMarks,
        teacherRemarks: r.teacherRemarks,
      },
      gradeConfig
    )
  );

  const overallTotalMarks = recalculatedSubjects.reduce((sum, r) => sum + r.totalMarks, 0);
  const overallObtainedMarks = recalculatedSubjects.reduce((sum, r) => sum + r.obtainedMarks, 0);

  if (recalculatedSubjects.length === 0 || overallTotalMarks <= 0) {
    return {
      recalculatedSubjects,
      overallTotalMarks: 0,
      overallObtainedMarks: 0,
      overallPercentage: 0,
      overallGrade: '—',
      overallPassed: false,
    };
  }

  const overallPercentage = Math.round((overallObtainedMarks / overallTotalMarks) * 1000) / 10;
  const overallRule = resolveGradeRuleForPercentage(overallPercentage, gradeConfig);
  const minPassPct = Number(gradeConfig?.overallPassingPercentage ?? 40);
  const overallPassed =
    overallPercentage >= minPassPct &&
    (overallRule ? overallRule.isPassing : true) &&
    recalculatedSubjects.every((r) => r.passed);

  return {
    recalculatedSubjects,
    overallTotalMarks,
    overallObtainedMarks,
    overallPercentage,
    overallGrade: overallRule?.gradeName || '—',
    overallPassed,
  };
}

export type VerifiedAwardCategory =
  | 'tajweed_excellence'
  | 'regular_attendance'
  | 'approved_audio_sabaks'
  | 'homework_completion'
  | 'outstanding_performance'
  | 'course_achievement';

export interface OfficialAward {
  id: string;
  awardNumber: string;
  studentUid: string;
  studentName: string;
  studentCode?: string;
  parentUid?: string;
  linkedParentUids?: string[];
  courseId?: string;
  courseTitle?: string;
  category: VerifiedAwardCategory;
  awardTitle: string;
  description: string;
  achievementCriteria: string;
  verifiedMetricValue: string;
  verifiedMetricSource: string;
  awardDate: string;
  teacherUid?: string;
  teacherName?: string;
  teacherSignatureUrl?: string;
  principalSignatureUrl?: string;
  academySealUrl?: string;
  status: 'draft' | 'published';
  issuedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type StudentAccountArchiveStatus =
  | 'Active'
  | 'Locked'
  | 'Completed'
  | 'Withdrawn'
  | 'Archived'
  | 'Login Account Deleted';

export interface StudentArchiveRecord {
  id: string;
  studentUid: string;
  studentName: string;
  studentCode?: string;
  studentEmail: string;
  parentUid?: string;
  parentName?: string;
  courseId?: string;
  courseTitle?: string;
  batchName?: string;
  accountStatus: StudentAccountArchiveStatus;
  attendanceSummary: {
    present: number;
    absent: number;
    late: number;
    total: number;
    percentage: number;
  };
  feeReceipts: Array<{
    id: string;
    receiptNumber?: string;
    billingMonth: string;
    totalAmountInr: number;
    paidAmountInr: number;
    status: string;
  }>;
  marksheetsSummary: Array<{
    id: string;
    marksheetNumber: string;
    examinationName: string;
    overallPercentage: number;
    overallGrade: string;
    status: string;
  }>;
  awardsSummary: Array<{
    id: string;
    awardNumber: string;
    awardTitle: string;
    verifiedMetricValue: string;
  }>;
  certificatesSummary: Array<{
    id: string;
    certificateNumber: string;
    courseTitle: string;
    grade: string;
  }>;
  archivedByUid?: string;
  loginDeletedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}


