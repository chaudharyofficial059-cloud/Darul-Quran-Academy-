import { FormEvent, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import QRCode from 'qrcode';
import {
  AlertCircle,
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
  Download,
  ExternalLink,
  FileText,
  Film,
  GraduationCap,
  Headphones,
  HelpCircle,
  LayoutDashboard,
  Link2,
  Lock,
  MessageSquare,
  MessageSquareHeart,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  Video,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import {
  activateChildStudentAccount,
  buildDynamicUpiUri,
  computeEffectiveFeeStatus,
  downloadCsvReport,
  getDocTimestampMs,
  isSafeAcademyUrl,
  markAllNotificationsRead,
  recordLoginActivity,
  replySupportThread,
  resubmitCorrectionAdmission,
  sanitizeId,
  sendInAppNotification,
  sendTeacherParentMessage,
  submitAdmissionApplication,
  subscribeFeeSettings,
  subscribeWhere,
  syncZoomSessionRecordings,
  uploadAcademyFile,
} from '../../services/madrasaService';
import {
  AcademyFeeSettings,
  AdmissionApplication,
  AttendanceRecord,
  AudioSubmission,
  CertificateRecord,
  DEFAULT_FEE_SETTINGS,
  ExamResult,
  FeeRecord,
  GenderType,
  HomeworkAssignment,
  HomeworkSubmission,
  INITIAL_LIBRARY_RESOURCES,
  INITIAL_MADRASA_COURSES,
  LibraryResource,
  LoginActivityEntry,
  MadrasaAnnouncement,
  MadrasaBatch,
  MadrasaCourse,
  MadrasaLiveSession,
  MadrasaNotification,
  MadrasaUser,
  ParentTeacherMessageType,
  RecordedLesson,
  SafeguardingPolicy,
  StudentProgressRecord,
  SupportMessage,
  TeacherRemark,
  TimetableEntry,
  getFeeStatusLabel,
  isFeeSettledStatus,
} from '../../types/madrasa';
import { AudioPlayer } from '../AudioPlayer';
import { BookReaderModal } from '../BookReaderModal';
import { PWAInstallBanner } from '../PWAInstallBanner';
import { NavGroup, PortalShell } from '../PortalShell';
import { PrintableDocumentModal, PrintableDocPayload } from '../PrintableDocumentModal';
import { RazorpayFeeModal } from '../RazorpayFeeModal';
import { NotificationsPanel, ProfileSettingsPanel, SupportDeskPanel } from '../SharedAccountPanels';
import { ZoomLiveClassroom } from '../ZoomLiveClassroom';

interface ParentPortalProps {
  parent: MadrasaUser;
  firebaseUser: User;
  courses: MadrasaCourse[];
  policy: SafeguardingPolicy;
  onSignOut: () => void;
}

export function ParentPortal({
  parent,
  firebaseUser,
  courses,
  policy,
  onSignOut,
}: ParentPortalProps) {
  const [activeTab, setActiveTab] = useState('dashboard');

  const [childrenList, setChildrenList] = useState<MadrasaUser[]>([]);
  const [selectedChildUid, setSelectedChildUid] = useState('');
  const [linkedBatches, setLinkedBatches] = useState<MadrasaBatch[]>([]);

  const [attByParentUid, setAttByParentUid] = useState<AttendanceRecord[]>([]);
  const [attByLinkedParents, setAttByLinkedParents] = useState<AttendanceRecord[]>([]);
  const [library, setLibrary] = useState<LibraryResource[]>([]);
  const [readingBook, setReadingBook] = useState<LibraryResource | null>(null);
  const [libSearch, setLibSearch] = useState('');
  const [copiedChildUid, setCopiedChildUid] = useState('');
  const [audioSubmissions, setAudioSubmissions] = useState<AudioSubmission[]>([]);
  const [homework, setHomework] = useState<HomeworkAssignment[]>([]);
  const [hwSubmissions, setHwSubmissions] = useState<HomeworkSubmission[]>([]);
  const [examResults, setExamResults] = useState<ExamResult[]>([]);
  const [progressRecords, setProgressRecords] = useState<StudentProgressRecord[]>([]);
  const [remarks, setRemarks] = useState<TeacherRemark[]>([]);
  const [timetables, setTimetables] = useState<TimetableEntry[]>([]);
  const [liveSessions, setLiveSessions] = useState<MadrasaLiveSession[]>([]);
  const [recordedLessons, setRecordedLessons] = useState<RecordedLesson[]>([]);
  const [feesByParentUid, setFeesByParentUid] = useState<FeeRecord[]>([]);
  const [feesByLinkedParents, setFeesByLinkedParents] = useState<FeeRecord[]>([]);
  const [certificates, setCertificates] = useState<CertificateRecord[]>([]);
  const [notifications, setNotifications] = useState<MadrasaNotification[]>([]);
  const [announcements, setAnnouncements] = useState<MadrasaAnnouncement[]>([]);
  const [ticketsSent, setTicketsSent] = useState<SupportMessage[]>([]);
  const [ticketsReceived, setTicketsReceived] = useState<SupportMessage[]>([]);
  const [loginActivity, setLoginActivity] = useState<LoginActivityEntry[]>([]);
  const [myAdmissions, setMyAdmissions] = useState<AdmissionApplication[]>([]);

  const tickets = useMemo(() => {
    const byId = new Map<string, SupportMessage>();
    for (const t of ticketsSent) byId.set(t.id, t);
    for (const t of ticketsReceived) byId.set(t.id, t);
    return Array.from(byId.values());
  }, [ticketsSent, ticketsReceived]);

  const displayCourses = useMemo(
    () => (courses.length > 0 ? courses : INITIAL_MADRASA_COURSES),
    [courses]
  );

  // Child Admission Form State
  const [admStudentName, setAdmStudentName] = useState('');
  const [admArabicName, setAdmArabicName] = useState('');
  const [admDob, setAdmDob] = useState('');
  const [admGender, setAdmGender] = useState<GenderType>('male');
  const [admParentName, setAdmParentName] = useState(parent.displayName || '');
  const [admMobile, setAdmMobile] = useState(parent.phone || '');
  const [admWhatsapp, setAdmWhatsapp] = useState(parent.whatsapp || parent.phone || '');
  const [admChildEmail, setAdmChildEmail] = useState('');
  const [admAddress, setAdmAddress] = useState(parent.address || '');
  const [admPrevEd, setAdmPrevEd] = useState('');
  const [admQuranExp, setAdmQuranExp] = useState('Beginner');
  const [admCourseId, setAdmCourseId] = useState(displayCourses[0]?.id || 'noorani-qaida-foundation');
  const [admLanguage, setAdmLanguage] = useState(parent.preferredLanguage || 'English');
  const [admTiming, setAdmTiming] = useState('Evening (5:00 PM – 8:00 PM)');
  const [admTeacherPref, setAdmTeacherPref] = useState<GenderType>('male');
  const [admPhotoFile, setAdmPhotoFile] = useState<File | null>(null);
  const [admDocFile, setAdmDocFile] = useState<File | null>(null);
  const [admFileKey, setAdmFileKey] = useState(0);
  const [admConsent, setAdmConsent] = useState(false);
  const [submittingAdm, setSubmittingAdm] = useState(false);
  const [admError, setAdmError] = useState('');
  const [admSuccess, setAdmSuccess] = useState<AdmissionApplication | null>(null);
  const [editingCorrectionAdm, setEditingCorrectionAdm] = useState<AdmissionApplication | null>(null);

  const [payingFee, setPayingFee] = useState<FeeRecord | null>(null);
  const [printableDoc, setPrintableDoc] = useState<PrintableDocPayload | null>(null);
  const [paymentToast, setPaymentToast] = useState('');
  const [feeSettings, setFeeSettings] = useState<AcademyFeeSettings>(DEFAULT_FEE_SETTINGS);
  const [inlineQrByFeeId, setInlineQrByFeeId] = useState<Record<string, { dataUrl: string; uri: string }>>({});
  const [activatingAdmId, setActivatingAdmId] = useState<string | null>(null);
  const [activationError, setActivationError] = useState('');
  const [videoSearch, setVideoSearch] = useState('');
  const [feeScopeFilter, setFeeScopeFilter] = useState<'selected' | 'all'>('selected');
  const [feeStatusFilter, setFeeStatusFilter] = useState<
    'all' | 'pending' | 'overdue' | 'paid' | 'verified' | 'rejected' | 'refunded'
  >('all');

  // Live Zoom & Recording Check State
  const [joiningSession, setJoiningSession] = useState<MadrasaLiveSession | null>(null);
  const [recordingSyncId, setRecordingSyncId] = useState<string | null>(null);
  const [recordingSyncNotice, setRecordingSyncNotice] = useState('');
  const [syncedRecordingMap, setSyncedRecordingMap] = useState<
    Record<string, { recordingStatus: string; recordingUrl: string; recordingFiles: NonNullable<MadrasaLiveSession['recordingFiles']> }>
  >({});

  // Attendance Period Filter
  const [attReportPeriod, setAttReportPeriod] = useState<'daily' | 'weekly' | 'monthly'>('monthly');

  // Bidirectional Teacher <-> Parent Messaging State
  const [msgRecipientUid, setMsgRecipientUid] = useState('');
  const [msgType, setMsgType] = useState<ParentTeacherMessageType>('general');
  const [msgSubject, setMsgSubject] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [sendingTeacherMsg, setSendingTeacherMsg] = useState(false);
  const [msgFeedback, setMsgFeedback] = useState('');
  const [msgError, setMsgError] = useState('');
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});
  const [replyBusyId, setReplyBusyId] = useState<string | null>(null);

  const feeRecords = useMemo(() => {
    const byId = new Map<string, FeeRecord>();
    for (const f of feesByParentUid) byId.set(f.id, f);
    for (const f of feesByLinkedParents) byId.set(f.id, f);
    return Array.from(byId.values()).sort((a, b) => {
      const aPaid = isFeeSettledStatus(a.status) || a.status === 'refunded' ? 1 : 0;
      const bPaid = isFeeSettledStatus(b.status) || b.status === 'refunded' ? 1 : 0;
      if (aPaid !== bPaid) return aPaid - bPaid;
      return (b.dueDate || '').localeCompare(a.dueDate || '');
    });
  }, [feesByParentUid, feesByLinkedParents]);

  const attendance = useMemo(() => {
    const byId = new Map<string, AttendanceRecord>();
    for (const a of attByParentUid) byId.set(a.id, a);
    for (const a of attByLinkedParents) byId.set(a.id, a);
    return Array.from(byId.values()).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [attByParentUid, attByLinkedParents]);

  useEffect(() => {
    void recordLoginActivity(parent);
    const unsubs = [
      subscribeWhere<MadrasaUser>('users', 'linkedParentUids', 'array-contains', parent.uid, setChildrenList),
      subscribeWhere<MadrasaBatch>('batches', 'linkedParentUids', 'array-contains', parent.uid, setLinkedBatches),
      subscribeWhere<AdmissionApplication>('admissions', 'submittedByUid', '==', parent.uid, setMyAdmissions),
      subscribeWhere<AttendanceRecord>('attendance', 'parentUid', '==', parent.uid, setAttByParentUid),
      subscribeWhere<AttendanceRecord>('attendance', 'linkedParentUids', 'array-contains', parent.uid, setAttByLinkedParents),
      subscribeWhere<AudioSubmission>('audio_submissions', 'linkedParentUids', 'array-contains', parent.uid, setAudioSubmissions),
      subscribeWhere<HomeworkSubmission>('homework_submissions', 'linkedParentUids', 'array-contains', parent.uid, setHwSubmissions),
      subscribeWhere<ExamResult>('exam_results', 'linkedParentUids', 'array-contains', parent.uid, setExamResults),
      subscribeWhere<StudentProgressRecord>('student_progress', 'linkedParentUids', 'array-contains', parent.uid, setProgressRecords),
      subscribeWhere<TeacherRemark>('teacher_remarks', 'linkedParentUids', 'array-contains', parent.uid, setRemarks),
      subscribeWhere<FeeRecord>('fee_records', 'parentUid', '==', parent.uid, setFeesByParentUid),
      subscribeWhere<FeeRecord>('fee_records', 'linkedParentUids', 'array-contains', parent.uid, setFeesByLinkedParents),
      subscribeWhere<CertificateRecord>('certificates', 'linkedParentUids', 'array-contains', parent.uid, setCertificates),
      subscribeWhere<MadrasaNotification>('notifications', 'targetUid', '==', parent.uid, setNotifications),
      subscribeWhere<SupportMessage>('support_tickets', 'senderUid', '==', parent.uid, setTicketsSent),
      subscribeWhere<SupportMessage>('support_tickets', 'recipientUid', '==', parent.uid, setTicketsReceived),
      subscribeWhere<LoginActivityEntry>('login_activity', 'uid', '==', parent.uid, setLoginActivity),
      subscribeWhere<TimetableEntry>('timetables', 'dayOfWeek', 'in', ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], setTimetables),
      subscribeWhere<MadrasaLiveSession>('live_sessions', 'linkedParentUids', 'array-contains', parent.uid, setLiveSessions),
      subscribeWhere<RecordedLesson>('recorded_lessons', 'isPublished', '==', true, setRecordedLessons),
      subscribeWhere<MadrasaAnnouncement>('announcements', 'targetAudience', 'in', ['all', 'students', 'teachers', 'parents'], setAnnouncements),
      subscribeFeeSettings(setFeeSettings),
    ];
    return () => unsubs.forEach((u) => u());
  }, [parent.uid]);

  useEffect(() => {
    setAdmParentName(parent.displayName || '');
    setAdmMobile(parent.phone || '');
    setAdmWhatsapp(parent.whatsapp || parent.phone || '');
    setAdmAddress(parent.address || '');
    setAdmLanguage(parent.preferredLanguage || 'English');
    setEditingCorrectionAdm(null);
  }, [parent.uid]);

  const sortedMyAdmissions = useMemo(
    () =>
      [...myAdmissions].sort(
        (a, b) => getDocTimestampMs(b.createdAt, b.id) - getDocTimestampMs(a.createdAt, a.id)
      ),
    [myAdmissions]
  );

  const sortedNotifications = useMemo(
    () =>
      [...notifications].sort(
        (a, b) => getDocTimestampMs(b.createdAt, b.id) - getDocTimestampMs(a.createdAt, a.id)
      ),
    [notifications]
  );

  const parentQueryCourseIds = useMemo(() => {
    const ids = Array.from(
      new Set(childrenList.map((c) => c.currentCourseId).filter((v): v is string => Boolean(v)))
    );
    if (ids.length > 0) return ids.slice(0, 10);
    return courses.slice(0, 10).map((c) => c.id);
  }, [childrenList, courses]);

  const parentQueryCourseIdsKey = parentQueryCourseIds.join(',');

  useEffect(() => {
    if (parentQueryCourseIds.length === 0) return;
    const unsubs = [
      subscribeWhere<HomeworkAssignment>('homework', 'courseId', 'in', parentQueryCourseIds, setHomework),
      subscribeWhere<LibraryResource>('library_resources', 'courseId', 'in', parentQueryCourseIds, setLibrary),
    ];
    return () => unsubs.forEach((u) => u());
  }, [parentQueryCourseIdsKey]);

  const effectiveLibrary = useMemo(() => {
    const byId = new Map<string, LibraryResource>();
    for (const b of INITIAL_LIBRARY_RESOURCES) byId.set(b.id, { ...b, uploadedByUid: 'academy-catalog' });
    for (const b of library) byId.set(b.id, b);
    return Array.from(byId.values());
  }, [library]);

  useEffect(() => {
    if (childrenList.length > 0 && !childrenList.some((c) => c.uid === selectedChildUid)) {
      setSelectedChildUid(childrenList[0].uid);
    }
  }, [childrenList, selectedChildUid]);

  const selectedChild = useMemo(
    () => childrenList.find((c) => c.uid === selectedChildUid) || childrenList[0] || null,
    [childrenList, selectedChildUid]
  );

  const childCourse = useMemo(() => {
    if (!selectedChild) return null;
    return courses.find((c) => c.id === selectedChild.currentCourseId) || null;
  }, [courses, selectedChild]);

  // Filter all records to the active selected child
  const childAttendance = useMemo(
    () => (selectedChild ? attendance.filter((a) => a.studentUid === selectedChild.uid) : attendance),
    [attendance, selectedChild]
  );

  const childAudioSubmissions = useMemo(
    () => (selectedChild ? audioSubmissions.filter((a) => a.studentUid === selectedChild.uid) : audioSubmissions),
    [audioSubmissions, selectedChild]
  );

  const childHwSubmissions = useMemo(
    () => (selectedChild ? hwSubmissions.filter((h) => h.studentUid === selectedChild.uid) : hwSubmissions),
    [hwSubmissions, selectedChild]
  );

  const childHomework = useMemo(() => {
    if (!selectedChild) return [];
    const batchSet = new Set(selectedChild.assignedBatchIds || []);
    return homework.filter(
      (h) => batchSet.has(h.batchId) || (selectedChild.currentCourseId && h.courseId === selectedChild.currentCourseId)
    );
  }, [homework, selectedChild]);

  const childExamResults = useMemo(
    () => (selectedChild ? examResults.filter((r) => r.studentUid === selectedChild.uid) : examResults),
    [examResults, selectedChild]
  );

  const childProgress = useMemo(
    () => (selectedChild ? progressRecords.filter((p) => p.studentUid === selectedChild.uid) : progressRecords),
    [progressRecords, selectedChild]
  );

  const childRemarks = useMemo(
    () => (selectedChild ? remarks.filter((r) => r.studentUid === selectedChild.uid) : remarks),
    [remarks, selectedChild]
  );

  const childFees = useMemo(
    () => (selectedChild ? feeRecords.filter((f) => f.studentUid === selectedChild.uid) : feeRecords),
    [feeRecords, selectedChild]
  );

  const childCertificates = useMemo(
    () => (selectedChild ? certificates.filter((c) => c.studentUid === selectedChild.uid) : certificates),
    [certificates, selectedChild]
  );

  const childBatches = useMemo(() => {
    if (!selectedChild) return linkedBatches;
    const batchSet = new Set(selectedChild.assignedBatchIds || []);
    return linkedBatches.filter(
      (b) => batchSet.has(b.id) || b.studentUids.includes(selectedChild.uid)
    );
  }, [linkedBatches, selectedChild]);

  const childSessions = useMemo(() => {
    if (!selectedChild) return [];
    const batchSet = new Set(selectedChild.assignedBatchIds || []);
    return liveSessions
      .filter((s) => {
        if (s.status === 'cancelled') return false;
        if (s.targetStudentUids && s.targetStudentUids.length > 0) {
          return s.targetStudentUids.includes(selectedChild.uid);
        }
        return (
          batchSet.has(s.batchId) ||
          Boolean(s.allowedStudentUids?.includes(selectedChild.uid)) ||
          (Boolean(selectedChild.currentCourseId) && s.courseId === selectedChild.currentCourseId)
        );
      })
      .sort((a, b) => {
        const rank = (st: MadrasaLiveSession['status']) =>
          st === 'live' ? 0 : st === 'scheduled' ? 1 : 2;
        return rank(a.status) - rank(b.status);
      });
  }, [liveSessions, selectedChild]);

  const childTimetable = useMemo(() => {
    if (!selectedChild) return [];
    const batchSet = new Set(selectedChild.assignedBatchIds || []);
    return timetables.filter(
      (t) => batchSet.has(t.batchId) || (selectedChild.currentCourseId && t.courseId === selectedChild.currentCourseId)
    );
  }, [timetables, selectedChild]);

  const childRecordedLessons = useMemo(() => {
    const base = recordedLessons.filter(
      (v) =>
        v.isPublished &&
        (!selectedChild?.currentCourseId || v.courseId === selectedChild.currentCourseId)
    );
    const q = videoSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (v) =>
        v.title.toLowerCase().includes(q) ||
        v.chapterName.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q)
    );
  }, [recordedLessons, selectedChild, videoSearch]);

  const attendancePct = useMemo(() => {
    if (childAttendance.length === 0) return 0;
    const present = childAttendance.filter((a) => a.status === 'present' || a.status === 'late').length;
    return Math.round((present / childAttendance.length) * 100);
  }, [childAttendance]);

  const unpaidFeesTotal = useMemo(
    () =>
      feeRecords
        .filter((f) => !isFeeSettledStatus(f.status) && f.status !== 'refunded')
        .reduce((sum, f) => sum + Math.max(0, f.totalAmountInr - (f.paidAmountInr || 0)), 0),
    [feeRecords]
  );

  const pendingChildHomeworkCount = useMemo(() => {
    const done = new Set(childHwSubmissions.map((s) => s.homeworkId));
    return childHomework.filter((h) => !done.has(h.id)).length;
  }, [childHomework, childHwSubmissions]);

  const childTeachers = useMemo(() => {
    const map = new Map<string, string>();
    childBatches.forEach((b) => {
      if (b.teacherUid) map.set(b.teacherUid, b.teacherName);
    });
    childSessions.forEach((s) => {
      if (s.teacherUid) map.set(s.teacherUid, s.teacherName);
    });
    childTimetable.forEach((t) => {
      if (t.teacherUid) map.set(t.teacherUid, t.teacherName);
    });
    if (selectedChild?.assignedTeacherUid && !map.has(selectedChild.assignedTeacherUid)) {
      map.set(
        selectedChild.assignedTeacherUid,
        selectedChild.assignedTeacherName || 'Assigned Ustadh / Ustadha'
      );
    }
    return Array.from(map.entries()).map(([uid, name]) => ({ uid, name }));
  }, [childBatches, childSessions, childTimetable, selectedChild]);

  const unreadNotifCount = notifications.filter((n) => !n.isRead).length;
  const pendingAdmCount = myAdmissions.filter(
    (a) => a.status === 'pending' || a.status === 'correction_requested'
  ).length;

  const navGroups: NavGroup[] = [
    {
      groupLabel: 'Overview',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
        {
          id: 'admissions',
          label: 'Child Admission',
          icon: <UserPlus className="w-4 h-4" />,
          badgeCount: pendingAdmCount,
        },
        { id: 'children', label: 'My Children', icon: <Users className="w-4 h-4" />, badgeCount: childrenList.length },
        { id: 'child-profile', label: 'Child Profile', icon: <UserCheck className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: 'Academic Tracking',
      items: [
        { id: 'attendance', label: 'Attendance', icon: <ClipboardCheck className="w-4 h-4" /> },
        { id: 'progress', label: 'Learning Progress', icon: <TrendingUp className="w-4 h-4" /> },
        { id: 'lesson-history', label: 'Lesson History', icon: <Headphones className="w-4 h-4" /> },
        { id: 'homework', label: 'Homework', icon: <ClipboardList className="w-4 h-4" />, badgeCount: pendingChildHomeworkCount },
        { id: 'exams', label: 'Exams & Results', icon: <GraduationCap className="w-4 h-4" /> },
        { id: 'teacher-reports', label: 'Teacher Reports', icon: <BarChart3 className="w-4 h-4" /> },
        { id: 'remarks', label: 'Teacher Remarks', icon: <MessageSquareHeart className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: 'Classes & Lessons',
      items: [
        { id: 'live-schedule', label: 'Live Class Schedule', icon: <Video className="w-4 h-4" /> },
        { id: 'recorded-lessons', label: 'Recorded Lessons', icon: <Film className="w-4 h-4" /> },
        { id: 'library', label: 'Books Library', icon: <BookMarked className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: 'Fees & Communication',
      items: [
        {
          id: 'fees',
          label: 'Fee & Receipts',
          icon: <CreditCard className="w-4 h-4" />,
          badgeCount: feeRecords.filter((f) => !isFeeSettledStatus(f.status) && f.status !== 'refunded').length,
        },
        { id: 'payment-history', label: 'Payment History', icon: <Receipt className="w-4 h-4" /> },
        { id: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" />, badgeCount: unreadNotifCount },
        { id: 'contact-teacher', label: 'Contact Teacher', icon: <MessageSquare className="w-4 h-4" /> },
        { id: 'support', label: 'Support', icon: <HelpCircle className="w-4 h-4" /> },
        { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
      ],
    },
  ];

  const handleSubmitTicket = async (input: {
    subject: string;
    message: string;
    category: 'support' | 'parent_teacher_message';
    recipientUid?: string;
    recipientName?: string;
  }) => {
    if (parent.uid !== firebaseUser.uid) {
      throw new Error('Admin Sandbox Preview is read-only when inspecting another parent account.');
    }
    const id = sanitizeId(`tkt-${parent.uid.slice(0, 12)}-${Date.now()}`);
    await setDoc(doc(db, 'support_tickets', id), {
      id,
      senderUid: parent.uid,
      senderName: parent.displayName,
      senderRole: parent.role,
      ...(selectedChild ? { studentUid: selectedChild.uid } : {}),
      ...(input.recipientUid ? { recipientUid: input.recipientUid, recipientName: input.recipientName } : {}),
      subject: input.subject,
      category: input.category,
      message: input.message,
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (input.recipientUid) {
      await sendInAppNotification({
        targetUid: input.recipientUid,
        title: `Parent Inquiry from ${parent.displayName}`,
        message: `${input.subject}${selectedChild ? ` (Student: ${selectedChild.displayName})` : ''}`,
        category: 'remark',
      });
    }
  };

  const handleDownloadChildReportCsv = () => {
    if (!selectedChild) return;
    downloadCsvReport(
      `parent-report-${selectedChild.studentCode || selectedChild.uid.slice(0, 8)}.csv`,
      ['Student', 'Course', 'Attendance %', 'Completed Lessons', 'Tajweed Score %', 'Exam Count'],
      [
        [
          selectedChild.displayName,
          childCourse?.title || selectedChild.currentCourseId || 'N/A',
          `${attendancePct}%`,
          childProgress[0]?.completedLessonsCount ?? 0,
          `${childProgress[0]?.tajweedScorePct ?? 0}%`,
          childExamResults.length,
        ],
      ]
    );
  };

  const handleParentAdmissionSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAdmError('');
    setAdmSuccess(null);

    if (!firebaseUser?.uid) {
      setAdmError('Your session has expired. Please sign in again before submitting.');
      return;
    }

    const cleanStudentName = admStudentName.trim();
    const cleanParentName = (admParentName || parent.displayName || '').trim();
    const cleanMobile = (admMobile || parent.phone || '').trim();
    const cleanWhatsapp = (admWhatsapp || cleanMobile).trim();
    const cleanEmail = admChildEmail.trim().toLowerCase();
    const cleanAddress = (admAddress || parent.address || '').trim();

    if (cleanStudentName.length < 2) {
      setAdmError('Child full name must be at least 2 characters.');
      return;
    }
    if (cleanParentName.length < 2) {
      setAdmError('Parent / Guardian name must be at least 2 characters.');
      return;
    }
    if (cleanMobile.length < 5 || cleanMobile.length > 30) {
      setAdmError('Please enter a valid mobile number (5 to 30 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAdmError('Please enter a valid Child / Student login email address.');
      return;
    }
    if (parent.email && cleanEmail === parent.email.trim().toLowerCase()) {
      setAdmError(
        'Child / Student login email must be unique and different from your Parent login email.'
      );
      return;
    }
    if (cleanAddress.length < 3) {
      setAdmError('Please enter a complete residential address.');
      return;
    }
    if (!admConsent) {
      setAdmError('Parent / Guardian consent is required before submitting.');
      return;
    }
    if (admPhotoFile && admPhotoFile.size > 10 * 1024 * 1024) {
      setAdmError('Student photograph must be 10 MB or smaller.');
      return;
    }
    if (admDocFile && admDocFile.size > 10 * 1024 * 1024) {
      setAdmError('Uploaded document must be 10 MB or smaller.');
      return;
    }

    setSubmittingAdm(true);
    try {
      const selectedCourse =
        displayCourses.find((c) => c.id === admCourseId) || displayCourses[0];
      if (!selectedCourse) {
        throw new Error('No course selected. Please refresh and choose a course.');
      }

      const resolvedUid = parent.uid === firebaseUser.uid ? firebaseUser.uid : parent.uid;
      const folder = `admissions/${sanitizeId(resolvedUid, 40)}-${Date.now()}`;

      let photoUrl = editingCorrectionAdm?.photoUrl || '';
      let documentUrl = editingCorrectionAdm?.documentUrl || '';
      if (admPhotoFile) {
        const res = await uploadAcademyFile(folder, admPhotoFile);
        photoUrl = res.downloadUrl;
      }
      if (admDocFile) {
        const res = await uploadAcademyFile(folder, admDocFile);
        documentUrl = res.downloadUrl;
      }

      const resolvedTeacherPref = policy.enforceGenderSeparation ? admGender : admTeacherPref;

      if (editingCorrectionAdm) {
        await resubmitCorrectionAdmission({
          admission: editingCorrectionAdm,
          updates: {
            studentName: cleanStudentName,
            arabicName: admArabicName.trim(),
            dateOfBirth: admDob,
            gender: admGender,
            parentName: cleanParentName,
            mobile: cleanMobile,
            whatsapp: cleanWhatsapp,
            email: cleanEmail,
            address: cleanAddress,
            previousEducation: admPrevEd.trim(),
            quranExperience: admQuranExp,
            courseId: selectedCourse.id,
            courseTitle: selectedCourse.title,
            preferredLanguage: admLanguage,
            preferredTiming: admTiming,
            teacherGenderPref: resolvedTeacherPref,
            ...(photoUrl ? { photoUrl } : {}),
            ...(documentUrl ? { documentUrl } : {}),
          },
        });

        setAdmSuccess({
          ...editingCorrectionAdm,
          studentName: cleanStudentName,
          arabicName: admArabicName.trim(),
          dateOfBirth: admDob,
          gender: admGender,
          parentName: cleanParentName,
          mobile: cleanMobile,
          whatsapp: cleanWhatsapp,
          email: cleanEmail,
          address: cleanAddress,
          previousEducation: admPrevEd.trim(),
          quranExperience: admQuranExp,
          courseId: selectedCourse.id,
          courseTitle: selectedCourse.title,
          preferredLanguage: admLanguage,
          preferredTiming: admTiming,
          teacherGenderPref: resolvedTeacherPref,
          ...(photoUrl ? { photoUrl } : {}),
          ...(documentUrl ? { documentUrl } : {}),
          status: 'pending',
        });
        setEditingCorrectionAdm(null);
      } else {
        const { admissionId, applicationNumber } = await submitAdmissionApplication({
          studentName: cleanStudentName,
          arabicName: admArabicName.trim(),
          dateOfBirth: admDob,
          gender: admGender,
          parentName: cleanParentName,
          mobile: cleanMobile,
          whatsapp: cleanWhatsapp,
          email: cleanEmail,
          address: cleanAddress,
          previousEducation: admPrevEd.trim(),
          quranExperience: admQuranExp,
          courseId: selectedCourse.id,
          courseTitle: selectedCourse.title,
          preferredLanguage: admLanguage,
          preferredTiming: admTiming,
          teacherGenderPref: resolvedTeacherPref,
          ...(photoUrl ? { photoUrl } : {}),
          ...(documentUrl ? { documentUrl } : {}),
          parentConsent: true,
          admissionFeeInr: feeSettings.admissionFeeInr,
          submittedByUid: resolvedUid,
        });

        setAdmSuccess({
          id: admissionId,
          applicationNumber,
          studentName: cleanStudentName,
          arabicName: admArabicName.trim(),
          dateOfBirth: admDob,
          gender: admGender,
          parentName: cleanParentName,
          mobile: cleanMobile,
          whatsapp: cleanWhatsapp,
          email: cleanEmail,
          address: cleanAddress,
          previousEducation: admPrevEd.trim(),
          quranExperience: admQuranExp,
          courseId: selectedCourse.id,
          courseTitle: selectedCourse.title,
          preferredLanguage: admLanguage,
          preferredTiming: admTiming,
          teacherGenderPref: resolvedTeacherPref,
          ...(photoUrl ? { photoUrl } : {}),
          ...(documentUrl ? { documentUrl } : {}),
          parentConsent: true,
          status: 'pending',
          admissionFeeInr: feeSettings.admissionFeeInr,
          submittedByUid: resolvedUid,
        });
      }

      setAdmStudentName('');
      setAdmArabicName('');
      setAdmDob('');
      setAdmChildEmail('');
      setAdmPrevEd('');
      setAdmPhotoFile(null);
      setAdmDocFile(null);
      setAdmFileKey((k) => k + 1);
      setAdmConsent(false);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to submit child admission.';
      setAdmError(message);
    } finally {
      setSubmittingAdm(false);
    }
  };

  const renderChildSwitcherBanner = () => {
    if (childrenList.length === 0) {
      return (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs text-amber-900">
          <div className="flex items-start gap-3 max-w-2xl">
            <ShieldCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-sm text-amber-950 mb-1">No Children Linked Yet</div>
              <p className="leading-relaxed">
                Your Parent account ({parent.email}) is active. Submit your child&apos;s admission
                form with documents here — once the Admin confirms &amp; approves it, your child&apos;s
                Student ID, classes, and admission fee invoice appear automatically.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('admissions')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#1E40AF] text-white rounded-lg hover:bg-[#1D4ED8] cursor-pointer shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Apply Child Admission</span>
          </button>
        </div>
      );
    }

    return (
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <img
            src="/darul-quran-logo.png"
            alt="Darul Quran Academy"
            className="w-11 h-10 rounded-lg bg-white border border-blue-200 p-0.5 object-contain shrink-0"
          />
          <div>
            <div className="text-[11px] text-slate-500">Monitoring Student</div>
            <div className="text-sm font-bold text-slate-900">
              {selectedChild?.displayName}{' '}
              {selectedChild?.studentCode ? (
                <span className="font-mono text-xs font-normal text-slate-500">
                  ({selectedChild.studentCode})
                </span>
              ) : null}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-500">Switch Child:</label>
          <select
            value={selectedChild?.uid || ''}
            onChange={(e) => setSelectedChildUid(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white"
          >
            {childrenList.map((c) => (
              <option key={c.uid} value={c.uid}>
                {c.displayName} {c.studentCode ? `(${c.studentCode})` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>
    );
  };

  // Generate lightweight inline dynamic UPI QR data URLs for any approved unpaid admission invoices
  useEffect(() => {
    const unpaidAdmFees = feeRecords.filter(
      (f) => f.feeType === 'admission' && !isFeeSettledStatus(f.status) && f.totalAmountInr > (f.paidAmountInr || 0)
    );
    if (unpaidAdmFees.length === 0) return;
    let active = true;
    void (async () => {
      const next: Record<string, { dataUrl: string; uri: string }> = {};
      for (const f of unpaidAdmFees) {
        const due = Math.max(0, f.totalAmountInr - (f.paidAmountInr || 0));
        const uri = buildDynamicUpiUri({
          upiId: feeSettings.upiId,
          payeeName: feeSettings.upiPayeeName,
          amountInr: due,
          feeId: f.id,
          note: `DQA Admission - ${f.studentName}`,
        });
        const dataUrl = await QRCode.toDataURL(uri, { width: 180, margin: 1 }).catch(() => '');
        if (dataUrl) next[f.id] = { dataUrl, uri };
      }
      if (active && Object.keys(next).length > 0) {
        setInlineQrByFeeId((prev) => ({ ...prev, ...next }));
      }
    })();
    return () => {
      active = false;
    };
  }, [feeRecords, feeSettings.upiId, feeSettings.upiPayeeName]);

  const resolveAdmissionAccess = (
    adm?: AdmissionApplication | null,
    child?: MadrasaUser | null
  ): {
    stage: 'not_approved' | 'payment_required' | 'ready_to_activate' | 'activated';
    adm: AdmissionApplication | null;
    child: MadrasaUser | null;
    admissionFee: FeeRecord | null;
    feeAmountInr: number;
    feePaid: boolean;
  } => {
    const matchedAdm =
      adm ||
      (child
        ? myAdmissions.find(
            (a) =>
              (child.admissionId && a.id === child.admissionId) ||
              (child.studentCode && a.assignedStudentCode === child.studentCode) ||
              a.email.toLowerCase() === child.email.toLowerCase()
          ) || null
        : null);

    const matchedChild =
      child ||
      (matchedAdm
        ? childrenList.find(
            (c) =>
              (matchedAdm.id && c.admissionId === matchedAdm.id) ||
              (matchedAdm.assignedStudentCode && c.studentCode === matchedAdm.assignedStudentCode) ||
              c.email.toLowerCase() === matchedAdm.email.toLowerCase()
          ) || null
        : null);

    const admissionFee =
      (matchedAdm?.admissionFeeId
        ? feeRecords.find((f) => f.id === matchedAdm.admissionFeeId)
        : undefined) ||
      feeRecords.find(
        (f) =>
          f.feeType === 'admission' &&
          ((matchedAdm && (f.admissionId === matchedAdm.id || f.id === sanitizeId(`fee-adm-${matchedAdm.id}`))) ||
            (matchedChild && f.studentUid === matchedChild.uid))
      ) ||
      null;

    if (matchedAdm) {
      if (matchedAdm.status !== 'approved') {
        return {
          stage: 'not_approved',
          adm: matchedAdm,
          child: matchedChild,
          admissionFee,
          feeAmountInr: Number(matchedAdm.admissionFeeInr ?? feeSettings.admissionFeeInr ?? 500),
          feePaid: false,
        };
      }
      const feeAmountInr = admissionFee
        ? Math.max(0, Number(admissionFee.totalAmountInr || 0) - Number(admissionFee.paidAmountInr || 0))
        : Number(matchedAdm.admissionFeeInr ?? 0);
      const feePaid =
        (admissionFee ? isFeeSettledStatus(admissionFee.status) || admissionFee.totalAmountInr === 0 : false) ||
        feeAmountInr === 0 ||
        matchedAdm.admissionFeeStatus === 'paid' ||
        matchedAdm.admissionFeeStatus === 'verified' ||
        matchedAdm.admissionFeeStatus === 'waived';

      if (!feePaid) {
        return {
          stage: 'payment_required',
          adm: matchedAdm,
          child: matchedChild,
          admissionFee,
          feeAmountInr,
          feePaid: false,
        };
      }

      const isActivated =
        matchedAdm.studentActivated === true ||
        matchedChild?.studentActivated === true ||
        (matchedAdm.studentActivated === undefined && matchedChild !== null);
      return {
        stage: isActivated ? 'activated' : 'ready_to_activate',
        adm: matchedAdm,
        child: matchedChild,
        admissionFee,
        feeAmountInr,
        feePaid: true,
      };
    }

    // Legacy or Direct Admin Student without a Parent-submitted Admission record
    if (matchedChild) {
      if (matchedChild.studentActivated === false) {
        const due = admissionFee
          ? Math.max(0, admissionFee.totalAmountInr - (admissionFee.paidAmountInr || 0))
          : 0;
        const paid = !admissionFee || isFeeSettledStatus(admissionFee.status) || due === 0;
        return {
          stage: paid ? 'ready_to_activate' : 'payment_required',
          adm: null,
          child: matchedChild,
          admissionFee,
          feeAmountInr: due,
          feePaid: paid,
        };
      }
      if (admissionFee && !isFeeSettledStatus(admissionFee.status) && admissionFee.totalAmountInr > 0) {
        return {
          stage: 'payment_required',
          adm: null,
          child: matchedChild,
          admissionFee,
          feeAmountInr: Math.max(0, admissionFee.totalAmountInr - (admissionFee.paidAmountInr || 0)),
          feePaid: false,
        };
      }
      return {
        stage: 'activated',
        adm: null,
        child: matchedChild,
        admissionFee,
        feeAmountInr: 0,
        feePaid: true,
      };
    }

    return {
      stage: 'not_approved',
      adm: null,
      child: null,
      admissionFee: null,
      feeAmountInr: feeSettings.admissionFeeInr,
      feePaid: false,
    };
  };

  const handleActivateStudentPortal = async (
    adm: AdmissionApplication,
    linkedStudent?: MadrasaUser | null
  ) => {
    setActivatingAdmId(adm.id);
    setActivationError('');
    try {
      await activateChildStudentAccount({ admission: adm, linkedStudent });
      setPaymentToast(
        `${adm.studentName}'s Student Portal account is now active! They can sign in at /student with ${adm.email}.`
      );
    } catch (err) {
      setActivationError(err instanceof Error ? err.message : 'Unable to activate Student Portal account.');
    } finally {
      setActivatingAdmId(null);
    }
  };

  const renderMyChildPortalCard = () => {
    const primaryAdm =
      sortedMyAdmissions.find((a) =>
        selectedChild
          ? (selectedChild.admissionId && a.id === selectedChild.admissionId) ||
            (selectedChild.studentCode && a.assignedStudentCode === selectedChild.studentCode) ||
            a.email.toLowerCase() === selectedChild.email.toLowerCase()
          : a.status === 'approved'
      ) || sortedMyAdmissions[0] || null;

    const access = resolveAdmissionAccess(primaryAdm, selectedChild);
    const childName = selectedChild?.displayName || access.adm?.studentName || '';
    const childCode = selectedChild?.studentCode || access.adm?.assignedStudentCode || '';
    const childEmail = selectedChild?.email || access.adm?.email || '';
    const studentPortalUrl =
      typeof window !== 'undefined' ? `${window.location.origin}/student` : '/student';

    if (access.stage !== 'activated') {
      const admFee = access.admissionFee;
      const inlineQr = admFee ? inlineQrByFeeId[admFee.id] : undefined;
      return (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                <Lock className="w-3.5 h-3.5 text-amber-700" />
                <span>STUDENT PORTAL ACCESS LOCKED</span>
              </div>
              <h3 className="text-base font-bold text-slate-900 mt-0.5">
                {childName ? `${childName} — Activation Status` : 'Child Student Portal Activation'}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {access.stage === 'not_approved'
                  ? 'Student Portal link is generated only after Admin approves the admission and the Admission Fee is verified.'
                  : access.stage === 'payment_required'
                    ? `Admin approved this application! Pay the ₹${access.feeAmountInr.toLocaleString('en-IN')} Admission Fee using the dynamic UPI QR below to unlock Student Portal activation.`
                    : 'Admission Fee payment is verified! Click below to activate your child’s Student Portal account and generate their login link.'}
              </p>
            </div>

            {access.stage === 'ready_to_activate' && access.adm && (
              <button
                type="button"
                disabled={activatingAdmId === access.adm.id}
                onClick={() => void handleActivateStudentPortal(access.adm!, access.child)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <UserCheck className="w-4 h-4" />
                <span>
                  {activatingAdmId === access.adm.id
                    ? 'Activating Account...'
                    : 'Activate Child Account & Generate Student Link'}
                </span>
              </button>
            )}

            {access.stage === 'not_approved' && (
              <button
                type="button"
                onClick={() => setActiveTab('admissions')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#1E40AF] text-white rounded-lg hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{access.adm ? 'View Application Status' : 'Submit Child Admission'}</span>
              </button>
            )}
          </div>

          {activationError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
              {activationError}
            </div>
          )}

          {access.stage === 'payment_required' && admFee && (
            <div className="bg-blue-50/50 border border-blue-200 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4 text-xs">
              {inlineQr?.dataUrl && (
                <div className="w-36 h-36 bg-white border border-slate-200 rounded-lg p-2 shrink-0 flex items-center justify-center">
                  <img
                    src={inlineQr.dataUrl}
                    alt={`Admission Fee UPI QR ₹${access.feeAmountInr}`}
                    className="w-full h-full object-contain"
                  />
                </div>
              )}
              <div className="flex-1 space-y-2">
                <div className="font-bold text-sm text-slate-900">
                  Admission Fee Due: <span className="font-mono tabular-nums">₹{access.feeAmountInr.toLocaleString('en-IN')}</span>
                </div>
                <p className="text-slate-600 leading-relaxed">
                  Scan this dynamic QR (amount ₹{access.feeAmountInr} pre-filled) via any UPI app, or click below to pay via Razorpay / submit your UPI UTR reference for verification.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPayingFee(admFee)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1E40AF] hover:bg-[#1D4ED8] text-white font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Pay Fee / Submit UPI UTR</span>
                  </button>
                  {inlineQr?.uri && (
                    <a
                      href={inlineQr.uri}
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open UPI App</span>
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="bg-gradient-to-br from-[#0B193D] via-[#102657] to-[#1E3A8A] text-white rounded-xl p-5 border border-[#C69749]/40 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Smartphone className="w-3.5 h-3.5" />
              <span>ACTIVATED STUDENT PORTAL</span>
            </div>
            <h3 className="text-base sm:text-lg font-bold text-white mt-0.5">
              {childName ? `${childName} — Dedicated Student Login` : 'Dedicated Child Student Portal'}
            </h3>
            <p className="text-xs text-blue-100 mt-0.5">
              Admission approved and verified! Share this Student Portal URL and your child&apos;s Student Email so they can attend live Zoom classes and submit Sabak.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/student"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-amber-400 text-slate-950 rounded-lg hover:bg-amber-300 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Student Portal</span>
            </a>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(studentPortalUrl);
                setCopiedChildUid(selectedChild?.uid || 'student-portal-link');
                setTimeout(() => setCopiedChildUid(''), 2500);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white/15 hover:bg-white/25 text-white rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>
                {copiedChildUid === (selectedChild?.uid || 'student-portal-link')
                  ? 'Portal Link Copied!'
                  : 'Copy Student Portal Link'}
              </span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="bg-white/10 border border-white/15 rounded-lg p-3">
            <div className="text-blue-200 text-[11px]">Student Name &amp; ID</div>
            <div className="font-bold text-white mt-0.5">{childName}</div>
            <div className="font-mono text-[11px] text-amber-300 mt-0.5">
              {childCode || 'ID Assigned'}
            </div>
          </div>
          <div className="bg-white/10 border border-white/15 rounded-lg p-3">
            <div className="text-blue-200 text-[11px]">Student Login Email</div>
            <div className="font-mono font-semibold text-white mt-0.5 break-all">{childEmail}</div>
            <div className="text-[11px] text-blue-200 mt-0.5">
              Separate student login · Use child email at /student
            </div>
          </div>
          <div className="bg-white/10 border border-white/15 rounded-lg p-3">
            <div className="text-blue-200 text-[11px]">Student Portal URL</div>
            <div className="font-mono text-[11px] text-amber-200 mt-0.5 break-all">
              {studentPortalUrl}
            </div>
            <div className="text-[11px] text-blue-200 mt-0.5">
              Install Academy App on child&apos;s phone from the Student Portal banner
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <PortalShell
      portal="parent"
      user={parent}
      navGroups={navGroups}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      notifications={notifications}
      onOpenNotifications={() => setActiveTab('notifications')}
      onMarkAllRead={async () => {
        await markAllNotificationsRead(notifications);
      }}
      onSignOut={onSignOut}
    >
      {parent.displayName.endsWith(' (Preview)') && (
        <div className="mb-4 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950">
          <strong>Admin Sandbox Preview Mode:</strong> You are viewing the Parent Portal under your Admin account ({parent.email}). Switch to a real Parent login or submit a child admission here to test end-to-end Parent ↔ Admin ↔ Teacher synchronization.
        </div>
      )}

      {paymentToast && (
        <div className="mb-4 p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-center justify-between">
          <span>{paymentToast}</span>
          <button
            type="button"
            onClick={() => setPaymentToast('')}
            className="text-emerald-700 font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <PWAInstallBanner compact portalLabel="Parent Portal" />

          <div className="bg-gradient-to-r from-[#172554] via-[#1E3A8A] to-[#1D4ED8] text-white rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="font-arabic text-xl text-amber-300">
                السَّلَامُ عَلَيْكُمْ، {parent.displayName}
              </div>
              <h2 className="text-xl font-bold mt-0.5">Parent &amp; Guardian Portal</h2>
              <p className="text-xs text-blue-100 mt-1">
                Linked Children: {childrenList.length} · Pending Fees: ₹
                {unpaidFeesTotal.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('admissions')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-amber-400 text-slate-950 rounded-lg hover:bg-amber-300 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Apply Child Admission</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('fees')}
                className="px-4 py-2 text-xs font-medium bg-white/15 text-white rounded-lg hover:bg-white/25 cursor-pointer"
              >
                Fee &amp; Receipts
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('live-schedule')}
                className="px-4 py-2 text-xs font-medium bg-white/15 text-white rounded-lg hover:bg-white/25 cursor-pointer"
              >
                Class Schedule
              </button>
            </div>
          </div>

          {renderChildSwitcherBanner()}
          {renderMyChildPortalCard()}

          {childSessions.some((s) => s.status === 'live') && (
            <div className="bg-emerald-50 border-2 border-emerald-500 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-2.5">
                <span className="mt-1 w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse shrink-0" />
                <div>
                  <div className="font-bold uppercase text-red-700">Live Zoom Class In Progress</div>
                  <div className="font-semibold text-slate-900">
                    {childSessions.find((s) => s.status === 'live')?.title} ·{' '}
                    {childSessions.find((s) => s.status === 'live')?.teacherName}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('live-schedule')}
                className="px-3.5 py-2 bg-[#1E40AF] text-white font-semibold rounded-lg cursor-pointer"
              >
                View Live Schedule
              </button>
            </div>
          )}

          {/* Key Child Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Child Attendance</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#1E40AF]">
                {attendancePct}%
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Completed Lessons</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {childProgress[0]?.completedLessonsCount ?? 0}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Pending Homework</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-700">
                {pendingChildHomeworkCount}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Total Pending Fees</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                ₹{unpaidFeesTotal.toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          {selectedChild && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="space-y-1">
                <div className="text-slate-500 font-medium">
                  Assigned Ustadh / Ustadha &amp; Batch for {selectedChild.displayName}
                </div>
                <div className="text-sm font-bold text-slate-900">
                  {selectedChild.assignedTeacherName || childTeachers[0]?.name || 'Teacher placement pending'}{' '}
                  {childBatches[0] ? `· ${childBatches[0].name}` : ''}
                </div>
                <div className="text-slate-600">
                  {childBatches[0]
                    ? `${childBatches[0].courseTitle} · ${childBatches[0].timingLabel} · Zoom #${childBatches[0].zoomMeetingNumber}`
                    : childCourse?.title || 'Enrolled course'}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (childTeachers[0]) setMsgRecipientUid(childTeachers[0].uid);
                    setActiveTab('contact-teacher');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1E40AF] text-white font-semibold rounded-lg hover:bg-[#1D4ED8] cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Message Teacher</span>
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Current Course & Progress */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Current Learning Summary</h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('progress')}
                  className="text-xs text-[#1E40AF] font-medium hover:underline cursor-pointer"
                >
                  Full Progress
                </button>
              </div>
              {childProgress.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Progress metrics appear once the teacher records the initial Sabak evaluation.
                </p>
              ) : (
                childProgress.map((p) => (
                  <div key={p.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs">
                    <div className="flex justify-between font-semibold text-slate-900">
                      <span>{p.courseTitle}</span>
                      <span className="font-mono text-[#1E40AF]">{p.overallPct}%</span>
                    </div>
                    <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div className="h-full bg-[#1E40AF]" style={{ width: `${p.overallPct}%` }} />
                    </div>
                    <div className="text-slate-600">
                      Current Lesson: <strong>{p.currentLesson}</strong> · Memorization:{' '}
                      <strong>{p.memorizationSurah}</strong> · Tajweed: {p.tajweedScorePct}%
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Recent Teacher Remarks & Announcements */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Recent Remarks &amp; Notices</h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('remarks')}
                  className="text-xs text-[#1E40AF] font-medium hover:underline cursor-pointer"
                >
                  All Remarks
                </button>
              </div>
              {childRemarks.length === 0 && announcements.length === 0 ? (
                <p className="text-xs text-slate-500">No teacher remarks or announcements yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {childRemarks.slice(0, 3).map((r) => (
                    <div
                      key={r.id}
                      className={`p-3 rounded-lg border text-xs ${
                        r.type === 'warning'
                          ? 'bg-red-50 border-red-200 text-red-900'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      }`}
                    >
                      <div className="font-bold uppercase text-[10px] mb-0.5">
                        {r.type} · {r.teacherName}
                      </div>
                      <div className="font-semibold">{r.title}</div>
                      <div>{r.reason}</div>
                    </div>
                  ))}
                  {announcements.slice(0, 2).map((a) => (
                    <div key={a.id} className="p-3 rounded-lg bg-blue-50/70 border border-blue-200 text-xs">
                      <div className="font-bold text-[#1E40AF]">{a.title}</div>
                      <div className="text-slate-700 mt-0.5">{a.body}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'admissions' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Child Online Admission Application
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Complete your child&apos;s profile, upload photo &amp; documents, and click{' '}
                  <strong>Confirm &amp; Submit Admission</strong>. Student Portal link unlocks after Admin approval &amp; Admission Fee payment.
                </p>
              </div>
              <div className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                <div className="text-slate-500">Current Admission Fee</div>
                <div className="font-mono font-bold tabular-nums text-slate-900">
                  ₹{feeSettings.admissionFeeInr.toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            {editingCorrectionAdm && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                <div>
                  Editing Application{' '}
                  <span className="font-mono font-bold">
                    {editingCorrectionAdm.applicationNumber}
                  </span>{' '}
                  for correction resubmission.
                </div>
                <button
                  type="button"
                  onClick={() => setEditingCorrectionAdm(null)}
                  className="px-2.5 py-1 bg-white border border-amber-300 rounded font-medium cursor-pointer"
                >
                  Cancel Edit
                </button>
              </div>
            )}

            {admError && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 text-xs text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Admission Submission Failed</div>
                  <div className="mt-0.5 break-all">{admError}</div>
                </div>
              </div>
            )}

            {admSuccess && (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-950">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-sm">
                      Admission Application Saved &amp; Sent to Administration!
                    </div>
                    <div>
                      Application Number:{' '}
                      <span className="font-mono font-bold">{admSuccess.applicationNumber}</span> ·
                      Student: <strong>{admSuccess.studentName}</strong> · Course:{' '}
                      <strong>{admSuccess.courseTitle}</strong> · Status:{' '}
                      <strong>Pending Admin Confirmation</strong>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPrintableDoc({ type: 'admission', admission: admSuccess })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-emerald-300 rounded-lg font-medium hover:bg-emerald-100 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Form</span>
                </button>
              </div>
            )}

            <form
              onSubmit={(e) => void handleParentAdmissionSubmit(e)}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs"
            >
              <div>
                <label className="block font-medium text-slate-700 mb-1">Child Full Name *</label>
                <input
                  type="text"
                  required
                  value={admStudentName}
                  onChange={(e) => setAdmStudentName(e.target.value)}
                  placeholder="e.g. Zaid Ahmed"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Arabic Name (Optional)</label>
                <input
                  type="text"
                  value={admArabicName}
                  onChange={(e) => setAdmArabicName(e.target.value)}
                  placeholder="زيد أحمد"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-arabic"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Date of Birth *</label>
                <input
                  type="date"
                  required
                  value={admDob}
                  onChange={(e) => setAdmDob(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Student Gender *</label>
                <select
                  value={admGender}
                  onChange={(e) => {
                    const g = e.target.value as GenderType;
                    setAdmGender(g);
                    if (policy.enforceGenderSeparation) setAdmTeacherPref(g);
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="male">Male (Boy)</option>
                  <option value="female">Female (Girl)</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Parent / Guardian Name *</label>
                <input
                  type="text"
                  required
                  value={admParentName}
                  onChange={(e) => setAdmParentName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Mobile Number *</label>
                <input
                  type="tel"
                  required
                  value={admMobile}
                  onChange={(e) => setAdmMobile(e.target.value)}
                  placeholder="+91 98XXXXXXXX"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">WhatsApp Number</label>
                <input
                  type="tel"
                  value={admWhatsapp}
                  onChange={(e) => setAdmWhatsapp(e.target.value)}
                  placeholder="Same as mobile if blank"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Child / Student Login Email *
                </label>
                <input
                  type="email"
                  required
                  value={admChildEmail}
                  onChange={(e) => setAdmChildEmail(e.target.value)}
                  placeholder="student@email.com"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Course Selection *</label>
                <select
                  value={admCourseId}
                  onChange={(e) => setAdmCourseId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {displayCourses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} (Adm Fee ₹{c.admissionFeeInr} · ₹{c.monthlyFeeInr}/mo)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Preferred Language</label>
                <select
                  value={admLanguage}
                  onChange={(e) => setAdmLanguage(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="English">English</option>
                  <option value="Urdu">Urdu</option>
                  <option value="Arabic">Arabic</option>
                  <option value="Hindi">Hindi</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Preferred Class Timing</label>
                <select
                  value={admTiming}
                  onChange={(e) => setAdmTiming(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Morning (6:00 AM – 9:00 AM)">Morning (6:00 AM – 9:00 AM)</option>
                  <option value="Afternoon (2:00 PM – 5:00 PM)">Afternoon (2:00 PM – 5:00 PM)</option>
                  <option value="Evening (5:00 PM – 8:00 PM)">Evening (5:00 PM – 8:00 PM)</option>
                  <option value="Night (8:00 PM – 10:00 PM)">Night (8:00 PM – 10:00 PM)</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Teacher Preference {policy.enforceGenderSeparation ? '(Safeguarding Locked)' : ''}
                </label>
                <select
                  disabled={policy.enforceGenderSeparation}
                  value={policy.enforceGenderSeparation ? admGender : admTeacherPref}
                  onChange={(e) => setAdmTeacherPref(e.target.value as GenderType)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
                >
                  <option value="male">Male Teacher (Ustadh)</option>
                  <option value="female">Female Teacher (Ustadha)</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Quran Learning Experience</label>
                <select
                  value={admQuranExp}
                  onChange={(e) => setAdmQuranExp(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Beginner">Beginner (Starting Noorani Qaida)</option>
                  <option value="Reads with help">Reads Quran with assistance</option>
                  <option value="Fluent Nazra">Fluent Nazra Quran</option>
                  <option value="Partial Hifz">Partial Hifz / Memorization</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Previous Education</label>
                <input
                  type="text"
                  value={admPrevEd}
                  onChange={(e) => setAdmPrevEd(e.target.value)}
                  placeholder="School grade / previous madrasa"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Full Residential Address *</label>
                <input
                  type="text"
                  required
                  value={admAddress}
                  onChange={(e) => setAdmAddress(e.target.value)}
                  placeholder="House #, Street, City, State"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Student Photograph (Max 10 MB)
                </label>
                <input
                  key={`photo-${admFileKey}`}
                  type="file"
                  accept="image/*"
                  onChange={(e) => setAdmPhotoFile(e.target.files?.[0] || null)}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg bg-slate-50"
                />
                {admPhotoFile && (
                  <p className="text-[11px] text-emerald-700 mt-1 font-medium truncate">
                    Selected: {admPhotoFile.name} ({Math.max(1, Math.round(admPhotoFile.size / 1024))} KB)
                  </p>
                )}
              </div>

              <div className="md:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Required Document (Birth Certificate / ID / Previous Record, Max 10 MB)
                </label>
                <input
                  key={`doc-${admFileKey}`}
                  type="file"
                  accept="image/*,.pdf,.doc,.docx,application/pdf"
                  onChange={(e) => setAdmDocFile(e.target.files?.[0] || null)}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg bg-slate-50"
                />
                {admDocFile && (
                  <p className="text-[11px] text-emerald-700 mt-1 font-medium truncate">
                    Selected: {admDocFile.name} ({Math.max(1, Math.round(admDocFile.size / 1024))} KB)
                  </p>
                )}
              </div>

              <div className="md:col-span-2 lg:col-span-3 pt-2">
                <label className="flex items-start gap-2.5 p-3.5 bg-blue-50/70 border border-blue-200 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={admConsent}
                    onChange={(e) => setAdmConsent(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span className="text-slate-700 leading-relaxed">
                    <strong>Parent / Guardian Consent:</strong> I confirm that all information and
                    uploaded documents are accurate and consent to my child&apos;s enrollment at
                    DARUL QURAN ACADEMY under Islamic safeguarding and attendance guidelines.
                  </span>
                </label>
              </div>

              {admError && (
                <div className="md:col-span-2 lg:col-span-3 p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 text-xs text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">Admission Submission Failed</div>
                    <div className="mt-0.5 break-all">{admError}</div>
                  </div>
                </div>
              )}

              <div className="md:col-span-2 lg:col-span-3 flex justify-end">
                <button
                  type="submit"
                  disabled={submittingAdm}
                  className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-semibold bg-[#1E40AF] hover:bg-[#1D4ED8] text-white rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {submittingAdm
                      ? 'Uploading Photo & Document...'
                      : editingCorrectionAdm
                        ? 'Resubmit Corrected Application'
                        : 'Confirm & Submit Admission'}
                  </span>
                </button>
              </div>
            </form>
          </div>

          {/* Parent's Submitted Admissions Queue */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  My Submitted Child Admissions ({myAdmissions.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Live status updates from Administration (Pending, Confirmed &amp; Approved, or Rejected)
                </p>
              </div>
            </div>
            {myAdmissions.length === 0 ? (
              <div className="p-8 text-xs text-slate-500">
                No admission applications submitted from this parent account yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {sortedMyAdmissions.map((adm) => {
                  const access = resolveAdmissionAccess(adm, null);
                  const admFee = access.admissionFee;
                  const inlineQr = admFee ? inlineQrByFeeId[admFee.id] : undefined;
                  return (
                    <div
                      key={adm.id}
                      className="p-6 space-y-4 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2 font-mono">
                            <span className="font-semibold text-slate-700">{adm.applicationNumber}</span>
                            <span
                              className={`px-2 py-0.5 rounded font-bold uppercase text-[11px] ${
                                adm.status === 'approved'
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : adm.status === 'rejected' || adm.status === 'cancelled'
                                    ? 'bg-red-50 text-red-800 border border-red-200'
                                    : adm.status === 'correction_requested'
                                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                      : 'bg-blue-50 text-blue-800 border border-blue-200'
                              }`}
                            >
                              {adm.status === 'pending'
                                ? 'Pending Admin Confirmation'
                                : adm.status === 'approved'
                                  ? 'Confirmed & Approved'
                                  : adm.status.replace('_', ' ')}
                            </span>
                            {adm.assignedStudentCode && (
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-bold">
                                Student ID: {adm.assignedStudentCode}
                              </span>
                            )}
                          </div>
                          <div className="text-sm font-bold text-slate-900">
                            {adm.studentName}{' '}
                            {adm.arabicName && (
                              <span className="font-arabic text-slate-600">({adm.arabicName})</span>
                            )}
                          </div>
                          <div className="text-slate-600">
                            Course: <strong>{adm.courseTitle}</strong> · Gender:{' '}
                            <span className="capitalize">{adm.gender}</span> · Student Email: {adm.email}
                          </div>
                          {(adm.adminNotes || adm.cancelledReason) && (
                            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700">
                              <strong>Admin Note:</strong> {adm.cancelledReason || adm.adminNotes}
                            </div>
                          )}
                          <div className="flex flex-wrap gap-3 pt-1">
                            {isSafeAcademyUrl(adm.photoUrl) && (
                              <a
                                href={adm.photoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#1E40AF] hover:underline font-medium"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Uploaded Photo</span>
                              </a>
                            )}
                            {isSafeAcademyUrl(adm.documentUrl) && (
                              <a
                                href={adm.documentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#1E40AF] hover:underline font-medium"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Uploaded Document</span>
                              </a>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPrintableDoc({ type: 'admission', admission: adm })}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Print Form</span>
                          </button>
                          {adm.status === 'correction_requested' && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCorrectionAdm(adm);
                                setAdmStudentName(adm.studentName || '');
                                setAdmArabicName(adm.arabicName || '');
                                setAdmDob(adm.dateOfBirth || '');
                                setAdmGender(adm.gender || 'male');
                                setAdmParentName(adm.parentName || '');
                                setAdmMobile(adm.mobile || '');
                                setAdmWhatsapp(adm.whatsapp || '');
                                setAdmChildEmail(adm.email || '');
                                setAdmAddress(adm.address || '');
                                setAdmPrevEd(adm.previousEducation || '');
                                setAdmQuranExp(adm.quranExperience || 'Beginner');
                                setAdmCourseId(adm.courseId || displayCourses[0]?.id || '');
                                setAdmLanguage(adm.preferredLanguage || 'English');
                                setAdmTiming(adm.preferredTiming || 'Evening (5:00 PM – 8:00 PM)');
                                setAdmTeacherPref(adm.teacherGenderPref || adm.gender || 'male');
                                setAdmConsent(true);
                                setAdmError('');
                                setAdmSuccess(null);
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-600 text-white font-semibold rounded-lg hover:bg-amber-700 cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>Edit &amp; Resubmit</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Stage-Gated Admission Fee Payment & Student Activation Box */}
                      {access.stage === 'payment_required' && admFee && (
                        <div className="p-4 bg-blue-50/50 border border-blue-200 rounded-xl flex flex-col sm:flex-row items-center gap-4">
                          {inlineQr?.dataUrl && (
                            <div className="w-32 h-32 bg-white border border-slate-200 rounded-lg p-1.5 shrink-0 flex items-center justify-center">
                              <img
                                src={inlineQr.dataUrl}
                                alt={`UPI QR ₹${access.feeAmountInr}`}
                                className="w-full h-full object-contain"
                              />
                            </div>
                          )}
                          <div className="flex-1 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-slate-900">
                                Step 2: Pay Admission Fee (₹{access.feeAmountInr.toLocaleString('en-IN')})
                              </span>
                              <span className="px-2 py-0.5 text-[10px] font-semibold uppercase bg-amber-100 text-amber-900 rounded">
                                {getFeeStatusLabel(admFee.status)}
                              </span>
                            </div>
                            <p className="text-slate-600 leading-relaxed">
                              Student activation is locked until this ₹{access.feeAmountInr.toLocaleString('en-IN')} fee is verified. Scan the dynamic UPI QR (amount auto-filled) or click below to pay via Razorpay / submit UTR.
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setPayingFee(admFee)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#1E40AF] text-white font-semibold rounded-lg hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                <span>Pay ₹{access.feeAmountInr.toLocaleString('en-IN')} / Enter UTR</span>
                              </button>
                              {inlineQr?.uri && (
                                <a
                                  href={inlineQr.uri}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 text-white font-semibold rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>Open UPI App</span>
                                </a>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {access.stage === 'ready_to_activate' && (
                        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="font-bold text-emerald-950">
                              Payment Verified — Ready to Activate Student Portal
                            </div>
                            <p className="text-emerald-900">
                              Activate your child&apos;s Student Account to generate their dedicated Student Portal access link.
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={activatingAdmId === adm.id}
                            onClick={() => void handleActivateStudentPortal(adm, access.child)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
                          >
                            <UserCheck className="w-4 h-4" />
                            <span>
                              {activatingAdmId === adm.id
                                ? 'Activating...'
                                : 'Activate Child Account & Generate Link'}
                            </span>
                          </button>
                        </div>
                      )}

                      {access.stage === 'activated' && (
                        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="font-bold text-emerald-950">
                              Student Account Activated · Sign in at /student ({adm.email})
                            </div>
                            <div className="font-mono text-[11px] text-emerald-800">
                              {typeof window !== 'undefined' ? `${window.location.origin}/student` : '/student'}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <a
                              href="/student"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1E40AF] text-white font-semibold rounded-lg hover:bg-[#1D4ED8] whitespace-nowrap"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Open Student Portal</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                const link = `${window.location.origin}/student`;
                                void navigator.clipboard?.writeText(link);
                                setCopiedChildUid(adm.id);
                                setTimeout(() => setCopiedChildUid(''), 2500);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-emerald-300 text-emerald-900 font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span>{copiedChildUid === adm.id ? 'Link Copied!' : 'Copy Student Link'}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'children' && (
        <div className="space-y-6">
          {renderChildSwitcherBanner()}
          {renderMyChildPortalCard()}
          {myAdmissions.filter(
            (a) =>
              a.status === 'approved' &&
              !childrenList.some(
                (c) =>
                  c.studentCode === a.assignedStudentCode ||
                  c.email.toLowerCase() === a.email.toLowerCase()
              )
          ).length > 0 && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 space-y-2 text-xs text-emerald-950">
              <div className="font-bold text-sm">
                Approved Admissions (Awaiting Student First Sign-In)
              </div>
              {myAdmissions
                .filter(
                  (a) =>
                    a.status === 'approved' &&
                    !childrenList.some(
                      (c) =>
                        c.studentCode === a.assignedStudentCode ||
                        c.email.toLowerCase() === a.email.toLowerCase()
                    )
                )
                .map((a) => (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-emerald-200/70">
                    <div>
                      <strong>{a.studentName}</strong> · Student ID:{' '}
                      <span className="font-mono font-bold">{a.assignedStudentCode}</span> · Course:{' '}
                      {a.courseTitle} · Login Email: <span className="font-mono">{a.email}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('fees')}
                      className="px-3 py-1 bg-emerald-700 text-white rounded-md font-medium cursor-pointer"
                    >
                      View Admission Fee
                    </button>
                  </div>
                ))}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {childrenList.map((child) => {
              const cCourse = courses.find((c) => c.id === child.currentCourseId);
              const isSelected = selectedChild?.uid === child.uid;
              const access = resolveAdmissionAccess(null, child);
              return (
                <div
                  key={child.uid}
                  className={`bg-white border rounded-xl p-5 space-y-3 ${
                    isSelected ? 'border-[#1E40AF] ring-1 ring-[#1E40AF]/20' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">{child.displayName}</h3>
                      {child.arabicName && (
                        <div className="font-arabic text-sm text-slate-600">{child.arabicName}</div>
                      )}
                      <div className="text-xs font-mono text-slate-500 mt-0.5">
                        {child.studentCode || child.uid.slice(0, 12)} ·{' '}
                        <span className="capitalize">{child.gender}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChildUid(child.uid);
                        setActiveTab('child-profile');
                      }}
                      className="px-3 py-1.5 text-xs font-medium bg-[#1E40AF] text-white rounded-lg cursor-pointer"
                    >
                      {isSelected ? 'Active Child' : 'Select Child'}
                    </button>
                  </div>
                  <div className="pt-3 border-t border-slate-200 text-xs text-slate-600 space-y-2">
                    <div>
                      Course: <strong className="text-slate-900">{cCourse?.title || 'Pending Placement'}</strong>
                    </div>
                    <div>
                      Language: <strong>{child.preferredLanguage || 'English'}</strong> · Batches:{' '}
                      <strong className="font-mono">{child.assignedBatchIds?.length || 0}</strong>
                    </div>
                    {access.stage === 'activated' ? (
                      <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-[#1E40AF]">Child Student Portal Access</div>
                          <div className="text-[11px] text-slate-600 font-mono">{child.email}</div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <a
                            href="/student"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#1E40AF] text-white rounded-lg font-medium hover:bg-[#1D4ED8] whitespace-nowrap"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Open Student Portal</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              const link = `${window.location.origin}/student`;
                              void navigator.clipboard?.writeText(link);
                              setCopiedChildUid(child.uid);
                              setTimeout(() => setCopiedChildUid(''), 2500);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-blue-200 text-[#1E40AF] rounded-lg font-medium hover:bg-blue-50 cursor-pointer whitespace-nowrap"
                          >
                            <Copy className="w-3 h-3" />
                            <span>{copiedChildUid === child.uid ? 'Link Copied!' : 'Copy Student Link'}</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-amber-900">
                            {access.stage === 'payment_required'
                              ? `Admission Fee Due (₹${access.feeAmountInr.toLocaleString('en-IN')})`
                              : access.stage === 'ready_to_activate'
                                ? 'Payment Verified — Ready to Activate'
                                : 'Portal Access Locked'}
                          </div>
                          <div className="text-[11px] text-amber-800">
                            Student link unlocks after verified Admission Fee &amp; activation.
                          </div>
                        </div>
                        {access.stage === 'payment_required' && access.admissionFee && (
                          <button
                            type="button"
                            onClick={() => setPayingFee(access.admissionFee)}
                            className="px-2.5 py-1.5 bg-[#1E40AF] text-white rounded-lg font-medium cursor-pointer whitespace-nowrap"
                          >
                            Pay via UPI QR
                          </button>
                        )}
                        {access.stage === 'ready_to_activate' && access.adm && (
                          <button
                            type="button"
                            disabled={activatingAdmId === access.adm.id}
                            onClick={() => void handleActivateStudentPortal(access.adm!, child)}
                            className="px-2.5 py-1.5 bg-emerald-700 text-white rounded-lg font-medium cursor-pointer disabled:opacity-60 whitespace-nowrap"
                          >
                            {activatingAdmId === access.adm.id ? 'Activating...' : 'Activate Account'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === 'child-profile' && (
        <div className="space-y-6">
          {renderChildSwitcherBanner()}
          {selectedChild && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-4 pb-4 border-b border-slate-200">
                <div className="w-16 h-16 rounded-xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center p-1">
                  {selectedChild.photoURL ? (
                    <img
                      src={selectedChild.photoURL}
                      alt={selectedChild.displayName}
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
                  <h2 className="text-lg font-bold text-slate-900">{selectedChild.displayName}</h2>
                  <div className="text-xs text-slate-500">
                    Student ID: <span className="font-mono">{selectedChild.studentCode || 'Pending'}</span> ·{' '}
                    <span className="capitalize">{selectedChild.gender}</span> Student
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="text-slate-500">Arabic Name</div>
                  <div className="font-semibold font-arabic text-sm">{selectedChild.arabicName || '—'}</div>
                </div>
                <div>
                  <div className="text-slate-500">Enrolled Program</div>
                  <div className="font-semibold">{childCourse?.title || 'Pending Assignment'}</div>
                </div>
                <div>
                  <div className="text-slate-500">Date of Birth</div>
                  <div className="font-semibold">{selectedChild.dateOfBirth || '—'}</div>
                </div>
                <div>
                  <div className="text-slate-500">Preferred Language</div>
                  <div className="font-semibold">{selectedChild.preferredLanguage || 'English'}</div>
                </div>
                <div>
                  <div className="text-slate-500">Email</div>
                  <div className="font-semibold">{selectedChild.email}</div>
                </div>
                <div>
                  <div className="text-slate-500">Account Status</div>
                  <div className="font-semibold uppercase">
                    {selectedChild.isActive ? 'Active' : 'Inactive'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Assigned Teacher</div>
                  <div className="font-semibold">
                    {selectedChild.assignedTeacherName || childTeachers[0]?.name || 'Pending Batch Placement'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Assigned Batch &amp; Timing</div>
                  <div className="font-semibold">
                    {childBatches.length > 0
                      ? childBatches.map((b) => `${b.name} (${b.timingLabel})`).join(', ')
                      : 'Pending Batch Placement'}
                  </div>
                </div>
              </div>

              {(() => {
                const profileAccess = resolveAdmissionAccess(null, selectedChild);
                if (profileAccess.stage === 'activated') {
                  return (
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 font-bold text-[#1E40AF]">
                          <Link2 className="w-4 h-4" />
                          <span>Student Mobile Login &amp; Portal Link</span>
                        </div>
                        <p className="text-slate-600">
                          Share this link with {selectedChild.displayName} to open their Student Portal on their phone/tablet using{' '}
                          <span className="font-mono font-semibold text-slate-900">{selectedChild.email}</span>{' '}
                          (Student ID: <span className="font-mono">{selectedChild.studentCode || 'Pending'}</span>).
                        </p>
                        <div className="font-mono text-[11px] text-slate-500 break-all">
                          {typeof window !== 'undefined' ? `${window.location.origin}/student` : '/student'}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <a
                          href="/student"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-400 text-slate-950 font-semibold rounded-lg hover:bg-amber-300"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open Student Portal</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            const link = `${window.location.origin}/student`;
                            void navigator.clipboard?.writeText(link);
                            setCopiedChildUid(selectedChild.uid);
                            setTimeout(() => setCopiedChildUid(''), 2500);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1E40AF] text-white font-semibold rounded-lg cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>{copiedChildUid === selectedChild.uid ? 'Student Link Copied' : 'Copy Student Portal Link'}</span>
                        </button>
                      </div>
                    </div>
                  );
                }
                return (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 font-bold text-amber-900">
                        <Lock className="w-4 h-4" />
                        <span>Student Portal Activation Locked</span>
                      </div>
                      <p className="text-amber-800">
                        {profileAccess.stage === 'payment_required'
                          ? `Complete the ₹${profileAccess.feeAmountInr.toLocaleString('en-IN')} Admission Fee payment via UPI QR to unlock Student Portal activation.`
                          : 'Payment is verified! Click Activate Account in the Admissions or Overview tab to generate the Student Portal link.'}
                      </p>
                    </div>
                    {profileAccess.stage === 'payment_required' && profileAccess.admissionFee && (
                      <button
                        type="button"
                        onClick={() => setPayingFee(profileAccess.admissionFee)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1E40AF] text-white font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>Pay Admission Fee</span>
                      </button>
                    )}
                    {profileAccess.stage === 'ready_to_activate' && profileAccess.adm && (
                      <button
                        type="button"
                        disabled={activatingAdmId === profileAccess.adm.id}
                        onClick={() => void handleActivateStudentPortal(profileAccess.adm!, selectedChild)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 text-white font-semibold rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>
                          {activatingAdmId === profileAccess.adm.id ? 'Activating...' : 'Activate Child Account'}
                        </span>
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {activeTab === 'attendance' && (() => {
        const nowMs = Date.now();
        const todayStr = new Date().toISOString().slice(0, 10);
        const filteredAttendance = childAttendance.filter((a) => {
          if (!a.date) return true;
          if (attReportPeriod === 'daily') return a.date === todayStr;
          const recordMs = Date.parse(`${a.date}T00:00:00`);
          if (!Number.isFinite(recordMs)) return true;
          const daysWindow = attReportPeriod === 'weekly' ? 7 : 31;
          return nowMs - recordMs <= daysWindow * 86400000;
        });
        const periodPresent = filteredAttendance.filter((a) => a.status === 'present' || a.status === 'late').length;
        const periodAbsent = filteredAttendance.filter((a) => a.status === 'absent').length;
        const periodPct =
          filteredAttendance.length > 0 ? Math.round((periodPresent / filteredAttendance.length) * 100) : 0;

        return (
          <div className="space-y-6">
            {renderChildSwitcherBanner()}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Child Attendance Record</h2>
                  <p className="text-xs text-slate-500">
                    Period rate: <span className="font-mono font-bold text-[#1E40AF]">{periodPct}%</span> ({periodPresent} present · {periodAbsent} absent out of {filteredAttendance.length}) · Overall: {attendancePct}%
                  </p>
                </div>
                <div className="inline-flex border border-slate-200 rounded-lg overflow-hidden text-xs">
                  {(['daily', 'weekly', 'monthly'] as const).map((periodOpt, idx) => (
                    <button
                      key={periodOpt}
                      type="button"
                      onClick={() => setAttReportPeriod(periodOpt)}
                      className={`px-3 py-1.5 font-medium capitalize cursor-pointer ${
                        idx > 0 ? 'border-l border-slate-200 ' : ''
                      }${
                        attReportPeriod === periodOpt
                          ? 'bg-[#1E40AF] text-white'
                          : 'bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {periodOpt}
                    </button>
                  ))}
                </div>
              </div>
              {filteredAttendance.length === 0 ? (
                <div className="p-8 text-xs text-slate-500">
                  No attendance marked in this {attReportPeriod} window yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-3 px-6">Date</th>
                        <th className="py-3 px-6">Batch</th>
                        <th className="py-3 px-6">Status</th>
                        <th className="py-3 px-6">Notes</th>
                        <th className="py-3 px-6 text-right">Follow-up</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredAttendance.map((a) => (
                        <tr key={a.id}>
                          <td className="py-3 px-6 font-mono">{a.date}</td>
                          <td className="py-3 px-6 font-medium">{a.batchName}</td>
                          <td className="py-3 px-6 uppercase font-semibold">{a.status}</td>
                          <td className="py-3 px-6 text-slate-500">{a.notes || '—'}</td>
                          <td className="py-3 px-6 text-right">
                            {a.status === 'absent' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const targetTeacher =
                                    childTeachers.find((t) => t.uid === a.teacherUid)?.uid ||
                                    childTeachers[0]?.uid ||
                                    '';
                                  setMsgRecipientUid(targetTeacher);
                                  setMsgType('absence_notice');
                                  setMsgSubject(
                                    `Absence Notice — ${selectedChild?.displayName || a.studentName} (${a.date})`
                                  );
                                  setMsgBody(
                                    `Assalamu Alaikum, regarding ${selectedChild?.displayName || a.studentName}'s absence in ${a.batchName} on ${a.date}: `
                                  );
                                  setActiveTab('contact-teacher');
                                }}
                                className="px-3 py-1 bg-amber-50 border border-amber-300 text-amber-900 rounded-lg font-medium hover:bg-amber-100 cursor-pointer"
                              >
                                Message Teacher About Absence
                              </button>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {activeTab === 'progress' && (
        <div className="space-y-6">
          {renderChildSwitcherBanner()}
          {childProgress.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-xs text-slate-500">
              No learning progress records available yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {childProgress.map((p) => (
                <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="flex justify-between items-start">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{p.courseTitle}</h3>
                      <div className="text-xs text-slate-500">Current Lesson: {p.currentLesson}</div>
                    </div>
                    <span className="text-lg font-bold font-mono text-[#1E40AF]">{p.overallPct}%</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-[#1E40AF]" style={{ width: `${p.overallPct}%` }} />
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-200">
                    <div>
                      <div className="text-slate-500">Completed Lessons</div>
                      <div className="font-mono font-bold">
                        {p.completedLessonsCount} / {p.totalLessonsCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Memorization Surah</div>
                      <div className="font-semibold">{p.memorizationSurah}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Reading Accuracy</div>
                      <div className="font-mono font-bold">{p.readingAccuracyPct}%</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Tajweed Score</div>
                      <div className="font-mono font-bold">{p.tajweedScorePct}%</div>
                    </div>
                  </div>
                  {p.revisionNotes && (
                    <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200">
                      {p.revisionNotes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'lesson-history' && (
        <div className="space-y-6">
          {renderChildSwitcherBanner()}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">Audio Sabak &amp; Lesson History</h2>
              <p className="text-xs text-slate-500">Listen to your child&apos;s submitted Quran recitations and teacher voice corrections</p>
            </div>
            {childAudioSubmissions.length === 0 ? (
              <div className="p-8 text-xs text-slate-500">No Audio Sabak submissions recorded yet.</div>
            ) : (
              <div className="divide-y divide-slate-200">
                {childAudioSubmissions.map((sub) => (
                  <div key={sub.id} className="p-6 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900">{sub.title}</div>
                        <div className="text-xs text-slate-500">
                          {sub.surahOrAyah} · {sub.courseTitle}
                        </div>
                      </div>
                      <div className="text-xs font-mono uppercase font-semibold text-[#1E40AF]">
                        {sub.status.replace('_', ' ')}
                        {typeof sub.tajweedScore === 'number' ? ` · ${sub.tajweedScore}/100` : ''}
                      </div>
                    </div>
                    <AudioPlayer src={sub.studentAudioUrl} title="Student Recitation" knownDuration={sub.durationSeconds} />
                    {sub.teacherFeedback && (
                      <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
                        <strong>Teacher Feedback:</strong> {sub.teacherFeedback}
                      </div>
                    )}
                    {sub.teacherFeedbackAudioUrl && (
                      <AudioPlayer src={sub.teacherFeedbackAudioUrl} title="Teacher Voice Correction" />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'homework' && (
        <div className="space-y-6">
          {renderChildSwitcherBanner()}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">Child Homework &amp; Evaluations</h2>
            </div>
            {childHomework.length === 0 ? (
              <div className="p-8 text-xs text-slate-500">No homework assigned to your child&apos;s batch yet.</div>
            ) : (
              <div className="divide-y divide-slate-200">
                {childHomework.map((hw) => {
                  const sub = childHwSubmissions.find((s) => s.homeworkId === hw.id);
                  return (
                    <div key={hw.id} className="p-6 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-slate-900">{hw.title}</div>
                          <div className="text-slate-500">
                            {hw.batchName} · Due: <span className="font-mono">{hw.dueDate}</span> · Max Marks: {hw.maxMarks}
                          </div>
                        </div>
                        <span className="font-mono uppercase font-semibold text-[#1E40AF]">
                          {sub ? sub.status : 'Pending Submission'}
                        </span>
                      </div>
                      <p className="text-slate-700">{hw.instructions}</p>
                      {sub && (
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                          <div>
                            <strong>Submitted Notes:</strong> {sub.notes}
                          </div>
                          {sub.status === 'reviewed' && (
                            <div className="text-emerald-800 font-medium">
                              Marks: {sub.marksObtained}/{hw.maxMarks} · Grade: {sub.grade} · {sub.teacherComment}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'exams' && (
        <div className="space-y-6">
          {renderChildSwitcherBanner()}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Exam Results &amp; Certificates</h2>
              {selectedChild && childExamResults.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setPrintableDoc({
                      type: 'report_card',
                      studentName: selectedChild.displayName,
                      results: childExamResults,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1E40AF] text-white rounded-lg cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Print Report Card</span>
                </button>
              )}
            </div>
            {childExamResults.length === 0 ? (
              <div className="p-8 text-xs text-slate-500">No published exam results yet.</div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-3 px-6">Exam</th>
                    <th className="py-3 px-6">Subject</th>
                    <th className="py-3 px-6 text-right">Marks</th>
                    <th className="py-3 px-6 text-center">Grade</th>
                    <th className="py-3 px-6">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {childExamResults.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 px-6 font-semibold">{r.examTitle}</td>
                      <td className="py-3 px-6">{r.subjectName}</td>
                      <td className="py-3 px-6 text-right font-mono tabular-nums">
                        {r.marksObtained}/{r.maxMarks}
                      </td>
                      <td className="py-3 px-6 text-center font-bold">{r.grade}</td>
                      <td className="py-3 px-6 text-slate-600">{r.remarks}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {childCertificates.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Earned Certificates</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {childCertificates.map((cert) => (
                  <div
                    key={cert.id}
                    className="p-4 border border-amber-300 bg-amber-50/30 rounded-xl flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-xs font-mono text-amber-800">{cert.certificateNumber}</div>
                      <div className="text-sm font-bold text-slate-900">{cert.courseTitle}</div>
                      <div className="text-xs text-slate-600">
                        Grade {cert.grade} · {cert.completionDate}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPrintableDoc({ type: 'certificate', cert })}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1E40AF] text-white rounded-lg cursor-pointer"
                    >
                      <Award className="w-3.5 h-3.5" />
                      <span>Print</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'teacher-reports' && (
        <div className="space-y-6">
          {renderChildSwitcherBanner()}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Comprehensive Teacher Academic Report</h2>
                <p className="text-xs text-slate-500">
                  Live aggregated report across attendance, Audio Sabak, homework, and exams
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadChildReportCsv}
                disabled={!selectedChild}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1E40AF] text-white rounded-lg disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download CSV Report</span>
              </button>
            </div>

            {selectedChild && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Attendance Rate</div>
                  <div className="text-xl font-bold font-mono text-[#1E40AF]">{attendancePct}%</div>
                </div>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Approved Audio Sabaks</div>
                  <div className="text-xl font-bold font-mono text-emerald-700">
                    {childAudioSubmissions.filter((a) => a.status === 'approved').length}
                  </div>
                </div>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Graded Homework</div>
                  <div className="text-xl font-bold font-mono text-slate-900">
                    {childHwSubmissions.filter((h) => h.status === 'reviewed').length}
                  </div>
                </div>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Teacher Remarks</div>
                  <div className="text-xl font-bold font-mono text-slate-900">{childRemarks.length}</div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'remarks' && (
        <div className="space-y-6">
          {renderChildSwitcherBanner()}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">Teacher Appreciation &amp; Warnings</h2>
            </div>
            {childRemarks.length === 0 ? (
              <div className="p-8 text-xs text-slate-500">No remarks recorded yet.</div>
            ) : (
              <div className="divide-y divide-slate-200">
                {childRemarks.map((r) => (
                  <div key={r.id} className="p-5 flex items-start justify-between gap-4 text-xs">
                    <div>
                      <div className="font-bold uppercase text-[10px] text-slate-500 mb-0.5">
                        {r.type} · Ustadh/Ustadha {r.teacherName}
                      </div>
                      <div className="text-sm font-bold text-slate-900">{r.title}</div>
                      <p className="text-slate-700 mt-1">{r.reason}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'live-schedule' && (() => {
        const upcomingSessions = childSessions.filter((s) => s.status === 'live' || s.status === 'scheduled');
        const completedSessions = childSessions.filter((s) => s.status === 'completed');

        return (
          <div className="space-y-6">
            {renderChildSwitcherBanner()}

            {joiningSession && (
              <div className="space-y-2">
                <div className="flex items-center justify-between bg-slate-900 text-white px-4 py-2.5 rounded-xl text-xs">
                  <span>
                    Guardian Observation View: <strong>{joiningSession.title}</strong> ({joiningSession.batchName})
                  </span>
                  <button
                    type="button"
                    onClick={() => setJoiningSession(null)}
                    className="px-3 py-1 bg-white/15 hover:bg-white/25 rounded-lg cursor-pointer"
                  >
                    Close Zoom Stage
                  </button>
                </div>
                <ZoomLiveClassroom
                  session={joiningSession}
                  currentUser={parent}
                  canHost={false}
                />
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200">
                <h2 className="text-base font-bold text-slate-900">
                  Active &amp; Upcoming Live Zoom Class Schedule ({upcomingSessions.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Scheduled Zoom classes and weekly timetable for your child&apos;s batch
                </p>
              </div>
              {upcomingSessions.length === 0 && childTimetable.length === 0 ? (
                <div className="p-8 text-xs text-slate-500">
                  No upcoming classes scheduled yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {upcomingSessions.map((s) => (
                    <div key={s.id} className="p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="space-y-1">
                        <div className="text-sm font-bold text-slate-900">
                          {s.title} {s.subjectName ? `· ${s.subjectName}` : ''}
                        </div>
                        <div className="text-slate-600">
                          {s.batchName} · {s.teacherName} · {s.scheduledDate} at {s.scheduledTime} ({s.durationMinutes}m)
                        </div>
                        {s.instructions && (
                          <div className="text-slate-500">Instructions: {s.instructions}</div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="text-right font-mono">
                          <div className={`uppercase font-bold ${s.status === 'live' ? 'text-red-700' : 'text-[#1E40AF]'}`}>
                            {s.status}
                          </div>
                          <div className="text-slate-500">Zoom #{s.zoomMeetingNumber}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setJoiningSession(s)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1E40AF] text-white font-semibold rounded-lg hover:bg-[#1D4ED8] cursor-pointer"
                        >
                          <Video className="w-3.5 h-3.5" />
                          <span>{s.status === 'live' ? 'Join Live (Parent View)' : 'Open Zoom Stage'}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                  {childTimetable.map((t) => (
                    <div key={t.id} className="p-5 flex flex-wrap items-center justify-between gap-3 text-xs bg-slate-50/50">
                      <div>
                        <div className="font-bold text-slate-900">
                          {t.dayOfWeek} · {t.subjectName}
                        </div>
                        <div className="text-slate-600">
                          {t.batchName} · {t.teacherName}
                        </div>
                      </div>
                      <div className="font-mono text-slate-700">
                        {t.startTime} – {t.endTime}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Completed Class History &amp; Cloud Recordings ({completedSessions.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Review finished Zoom classes and watch synced cloud recordings
                  </p>
                </div>
                {recordingSyncNotice && (
                  <span className="text-xs font-medium text-[#1E40AF]">{recordingSyncNotice}</span>
                )}
              </div>
              {completedSessions.length === 0 ? (
                <div className="p-6 text-xs text-slate-500">No completed live classes recorded yet.</div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {completedSessions.map((s) => {
                    const localSync = syncedRecordingMap[s.id];
                    const recUrl = localSync?.recordingUrl || s.recordingUrl || '';
                    const recFiles = localSync?.recordingFiles?.length ? localSync.recordingFiles : s.recordingFiles || [];
                    const recStatus = localSync?.recordingStatus || s.recordingStatus || 'none';
                    const childJoined = selectedChild ? Boolean(s.attendeeUids?.includes(selectedChild.uid)) : false;

                    return (
                      <div key={s.id} className="p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="space-y-1">
                          <div className="font-bold text-slate-900 text-sm">{s.title}</div>
                          <div className="text-slate-600">
                            {s.batchName} · {s.teacherName} · {s.scheduledDate} {s.scheduledTime} ({s.completedDurationMinutes || s.durationMinutes}m)
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            Recording: <strong className="uppercase text-slate-800">{recStatus}</strong>
                            {selectedChild ? ` · Student Attended: ${childJoined ? 'Yes' : 'Not logged'}` : ''}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {recUrl && isSafeAcademyUrl(recUrl) && (
                            <a
                              href={recUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3.5 py-2 bg-emerald-700 text-white font-semibold rounded-lg hover:bg-emerald-800"
                            >
                              Watch Cloud Recording
                            </a>
                          )}
                          {recFiles
                            .filter((rf) => isSafeAcademyUrl(rf.playUrl))
                            .map((rf, idx) => (
                              <a
                                key={`${s.id}-rf-${idx}`}
                                href={rf.playUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 font-medium"
                              >
                                {rf.fileType || 'Video'} #{idx + 1}
                              </a>
                            ))}
                          <button
                            type="button"
                            disabled={recordingSyncId === s.id}
                            onClick={async () => {
                              setRecordingSyncId(s.id);
                              setRecordingSyncNotice('');
                              try {
                                const res = await syncZoomSessionRecordings({
                                  session: s,
                                  canPersistToFirestore: false,
                                });
                                setSyncedRecordingMap((prev) => ({ ...prev, [s.id]: res }));
                                setRecordingSyncNotice(
                                  res.recordingUrl
                                    ? `Cloud recording ready for "${s.title}".`
                                    : `Recording status for "${s.title}": ${res.recordingStatus}.`
                                );
                              } catch (err) {
                                setRecordingSyncNotice(
                                  err instanceof Error ? err.message : 'Unable to check cloud recording.'
                                );
                              } finally {
                                setRecordingSyncId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 font-medium cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${recordingSyncId === s.id ? 'animate-spin' : ''}`} />
                            <span>{recordingSyncId === s.id ? 'Checking...' : 'Check Recording'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {activeTab === 'recorded-lessons' && (
        <div className="space-y-6">
          {renderChildSwitcherBanner()}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">Recorded Lessons Library</h2>
            <input
              type="text"
              value={videoSearch}
              onChange={(e) => setVideoSearch(e.target.value)}
              placeholder="Filter by chapter or title..."
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg w-64"
            />
          </div>
          {childRecordedLessons.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-xs text-slate-500">
              No recorded video lessons published for this course yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {childRecordedLessons.map((vid) => (
                <div key={vid.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="aspect-video bg-slate-950">
                    <video src={vid.videoUrl} controls className="w-full h-full" />
                  </div>
                  <div className="p-4 space-y-1 text-xs">
                    <div className="text-[#1E40AF] font-medium">
                      {vid.courseTitle} · {vid.chapterName}
                    </div>
                    <div className="text-sm font-bold text-slate-900">{vid.title}</div>
                    <p className="text-slate-600">{vid.description}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'fees' && (() => {
        const scopedFees = feeScopeFilter === 'all' || !selectedChild ? feeRecords : childFees;
        const displayedFees = scopedFees.filter((f) => {
          const eff = computeEffectiveFeeStatus(f, feeSettings.gracePeriodDays);
          if (feeStatusFilter === 'pending') {
            return !isFeeSettledStatus(eff) && eff !== 'rejected' && eff !== 'refunded';
          }
          if (feeStatusFilter === 'overdue') return eff === 'overdue';
          if (feeStatusFilter !== 'all') return eff === feeStatusFilter;
          return true;
        });
        const scopedInvoiced = scopedFees.reduce((sum, f) => sum + Number(f.totalAmountInr || 0), 0);
        const scopedPaid = scopedFees.reduce((sum, f) => sum + Number(f.paidAmountInr || 0), 0);
        const scopedDue = scopedFees
          .filter((f) => !isFeeSettledStatus(f.status) && f.status !== 'refunded')
          .reduce((sum, f) => sum + Math.max(0, Number(f.totalAmountInr || 0) - Number(f.paidAmountInr || 0)), 0);
        const scopedPendingCount = scopedFees.filter(
          (f) => !isFeeSettledStatus(f.status) && f.status !== 'refunded'
        ).length;

        return (
          <div className="space-y-6">
            {renderChildSwitcherBanner()}

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">Total Invoiced</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  ₹{scopedInvoiced.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">Total Paid</div>
                <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                  ₹{scopedPaid.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">Outstanding Due</div>
                <div className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-0.5">
                  ₹{scopedDue.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">Pending Invoices</div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#1E40AF] mt-0.5">
                  {scopedPendingCount}
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Admission, Monthly, Books &amp; Additional Fee Invoices
                  </h2>
                  <p className="text-xs text-slate-500">
                    Pay via Dynamic UPI QR (exact amount locked) or Razorpay Checkout and download official PDF receipts
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {childrenList.length > 0 && (
                    <div className="inline-flex border border-slate-200 rounded-lg overflow-hidden text-xs">
                      <button
                        type="button"
                        onClick={() => setFeeScopeFilter('selected')}
                        className={`px-3 py-1.5 font-medium cursor-pointer ${
                          feeScopeFilter === 'selected'
                            ? 'bg-[#1E40AF] text-white'
                            : 'bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Selected Child
                      </button>
                      <button
                        type="button"
                        onClick={() => setFeeScopeFilter('all')}
                        className={`px-3 py-1.5 font-medium cursor-pointer border-l border-slate-200 ${
                          feeScopeFilter === 'all'
                            ? 'bg-[#1E40AF] text-white'
                            : 'bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        All Children ({feeRecords.length})
                      </button>
                    </div>
                  )}
                  <div className="inline-flex flex-wrap border border-slate-200 rounded-lg overflow-hidden text-xs">
                    {(['all', 'pending', 'overdue', 'paid', 'verified', 'rejected', 'refunded'] as const).map((statusOpt, idx) => (
                      <button
                        key={statusOpt}
                        type="button"
                        onClick={() => setFeeStatusFilter(statusOpt)}
                        className={`px-3 py-1.5 font-medium capitalize cursor-pointer ${
                          idx > 0 ? 'border-l border-slate-200 ' : ''
                        }${
                          feeStatusFilter === statusOpt
                            ? 'bg-slate-900 text-white'
                            : 'bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {statusOpt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {displayedFees.length === 0 ? (
                <div className="p-8 text-xs text-slate-500">
                  {feeRecords.length === 0
                    ? 'No fee invoices issued for your linked students yet.'
                    : 'No fee invoices match the selected filter.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-3 px-6">Student</th>
                        <th className="py-3 px-6">Invoice &amp; Course</th>
                        <th className="py-3 px-6">Charges Breakdown</th>
                        <th className="py-3 px-6">Due Date</th>
                        <th className="py-3 px-6 text-right">Total / Balance</th>
                        <th className="py-3 px-6">Status</th>
                        <th className="py-3 px-6 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {displayedFees.map((fee) => {
                        const effectiveStatus = computeEffectiveFeeStatus(fee, feeSettings.gracePeriodDays);
                        const balance = Math.max(0, fee.totalAmountInr - (fee.paidAmountInr || 0));
                        const settled = isFeeSettledStatus(effectiveStatus);
                        const statusStyles =
                          effectiveStatus === 'verified'
                            ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                            : effectiveStatus === 'paid'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : effectiveStatus === 'rejected' || effectiveStatus === 'overdue'
                                ? 'bg-red-50 text-red-800 border-red-200'
                                : effectiveStatus === 'refunded'
                                  ? 'bg-slate-100 text-slate-700 border-slate-300'
                                  : effectiveStatus === 'payment_initiated' || effectiveStatus === 'partial'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-blue-50 text-blue-800 border-blue-200';
                        return (
                          <tr key={fee.id} className="hover:bg-slate-50/70">
                            <td className="py-3.5 px-6 font-semibold text-slate-900">
                              {fee.studentName}
                            </td>
                            <td className="py-3.5 px-6">
                              <div className="font-semibold text-slate-900">
                                {fee.billingMonth}{' '}
                                <span className="uppercase text-[11px] font-medium text-slate-500">
                                  ({fee.feeType})
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500">{fee.courseTitle}</div>
                              {(fee.transactionId || fee.upiTransactionRef || fee.razorpayPaymentId) && (
                                <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                                  Txn: {fee.transactionId || fee.upiTransactionRef || fee.razorpayPaymentId}
                                </div>
                              )}
                              {(fee.rejectionReason || fee.refundReason) && (
                                <div className="text-[11px] text-red-700 mt-0.5">
                                  {fee.rejectionReason || fee.refundReason}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-6 text-[11px] text-slate-600 font-mono tabular-nums">
                              <div>Base: ₹{fee.baseAmountInr.toLocaleString('en-IN')}</div>
                              {(fee.booksFeeInr || 0) > 0 && (
                                <div>Books: +₹{(fee.booksFeeInr || 0).toLocaleString('en-IN')}</div>
                              )}
                              {(fee.additionalFeeInr || 0) > 0 && (
                                <div>
                                  {fee.additionalFeeLabel || 'Addl'}: +₹{(fee.additionalFeeInr || 0).toLocaleString('en-IN')}
                                </div>
                              )}
                              {(fee.discountInr || 0) > 0 && (
                                <div className="text-emerald-700">
                                  Disc: -₹{fee.discountInr.toLocaleString('en-IN')}
                                </div>
                              )}
                              {(fee.lateFeeInr || 0) > 0 && (
                                <div className="text-amber-700">
                                  Late: +₹{fee.lateFeeInr.toLocaleString('en-IN')}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-6 font-mono text-slate-700">{fee.dueDate}</td>
                            <td className="py-3.5 px-6 text-right font-mono tabular-nums">
                              <div className="font-bold text-slate-900">
                                ₹{fee.totalAmountInr.toLocaleString('en-IN')}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {settled
                                  ? `Paid: ₹${(fee.paidAmountInr || 0).toLocaleString('en-IN')}`
                                  : effectiveStatus === 'refunded'
                                    ? 'Refunded'
                                    : `Due: ₹${balance.toLocaleString('en-IN')}`}
                              </div>
                            </td>
                            <td className="py-3.5 px-6">
                              <span
                                className={`inline-block px-2 py-0.5 text-[11px] font-semibold uppercase border rounded-md ${statusStyles}`}
                              >
                                {getFeeStatusLabel(effectiveStatus)}
                              </span>
                            </td>
                            <td className="py-3.5 px-6 text-right space-x-2 whitespace-nowrap">
                              {!settled && effectiveStatus !== 'refunded' && balance > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setPayingFee(fee)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1E40AF] hover:bg-[#1D4ED8] text-white rounded-lg cursor-pointer"
                                >
                                  <QrCode className="w-3.5 h-3.5" />
                                  <span>{effectiveStatus === 'rejected' ? 'Retry Payment' : 'Pay / QR'}</span>
                                </button>
                              )}
                              {(fee.paidAmountInr || 0) > 0 && effectiveStatus !== 'rejected' && (
                                <button
                                  type="button"
                                  onClick={() => setPrintableDoc({ type: 'receipt', fee })}
                                  className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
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
            </div>
          </div>
        );
      })()}

      {activeTab === 'payment-history' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Completed Payment History</h2>
              <p className="text-xs text-slate-500">
                Verified online UPI QR / Razorpay transactions and Academy Office receipts
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                downloadCsvReport(
                  'parent-payment-history.csv',
                  ['Receipt', 'Student', 'Course', 'Period', 'Type', 'Method', 'Transaction Ref', 'Paid Date', 'Paid INR', 'Status'],
                  feeRecords
                    .filter((f) => (f.paidAmountInr || 0) > 0)
                    .map((f) => [
                      f.receiptNumber || f.id,
                      f.studentName,
                      f.courseTitle,
                      f.billingMonth,
                      f.feeType,
                      f.paymentMethod || 'upi_qr',
                      f.transactionId || f.upiTransactionRef || f.razorpayPaymentId || 'N/A',
                      getDocTimestampMs(f.paidAt) ? new Date(getDocTimestampMs(f.paidAt)).toISOString().slice(0, 10) : f.dueDate,
                      f.paidAmountInr,
                      f.status,
                    ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
          {feeRecords.filter((f) => (f.paidAmountInr || 0) > 0).length === 0 ? (
            <div className="p-8 text-xs text-slate-500">No payments completed yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-3 px-6">Receipt #</th>
                    <th className="py-3 px-6">Student</th>
                    <th className="py-3 px-6">Billing Period</th>
                    <th className="py-3 px-6">Payment Date</th>
                    <th className="py-3 px-6">Method &amp; Txn ID</th>
                    <th className="py-3 px-6 text-right">Amount Paid</th>
                    <th className="py-3 px-6 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {feeRecords
                    .filter((f) => (f.paidAmountInr || 0) > 0)
                    .map((fee) => {
                      const paidMs = getDocTimestampMs(fee.paidAt || fee.verifiedAt || fee.updatedAt);
                      const paidDateStr = paidMs ? new Date(paidMs).toLocaleDateString('en-IN') : fee.dueDate;
                      const txnId = fee.transactionId || fee.upiTransactionRef || fee.razorpayPaymentId || '';
                      return (
                        <tr key={fee.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-6 font-mono font-semibold text-slate-900">
                            {fee.receiptNumber || fee.id}
                          </td>
                          <td className="py-3 px-6 font-semibold">{fee.studentName}</td>
                          <td className="py-3 px-6">
                            <div>
                              {fee.billingMonth}{' '}
                              <span className="uppercase text-[10px] text-slate-500">({fee.feeType})</span>
                            </div>
                            <div className="text-[11px] text-slate-500">{fee.courseTitle}</div>
                          </td>
                          <td className="py-3 px-6 font-mono text-slate-700">{paidDateStr}</td>
                          <td className="py-3 px-6">
                            <div className="uppercase font-medium text-slate-800">
                              {fee.paymentMethod || 'razorpay'}{' '}
                              · {getFeeStatusLabel(fee.status)}
                            </div>
                            {txnId && (
                              <div className="font-mono text-[11px] text-slate-500">{txnId}</div>
                            )}
                          </td>
                          <td className="py-3 px-6 text-right font-mono font-bold tabular-nums text-emerald-700">
                            ₹{fee.paidAmountInr.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-6 text-right">
                            <button
                              type="button"
                              onClick={() => setPrintableDoc({ type: 'receipt', fee })}
                              className="px-3 py-1.5 text-xs font-medium bg-[#1E40AF] hover:bg-[#1D4ED8] text-white rounded-lg cursor-pointer"
                            >
                              Download PDF
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'notifications' && (
        <div className="space-y-6">
          <NotificationsPanel
            notifications={sortedNotifications}
            onOpenLinkTab={(tabId) => setActiveTab(tabId)}
          />
          {announcements.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Academy Announcements</h3>
              {announcements.map((a) => (
                <div key={a.id} className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                  <div className="font-bold text-slate-900">{a.title}</div>
                  <p className="text-slate-600 mt-1">{a.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'contact-teacher' && (() => {
        const ptThreads = tickets.filter((t) => t.category === 'parent_teacher_message');
        const activeTeacherOpt =
          childTeachers.find((t) => t.uid === msgRecipientUid) || childTeachers[0] || null;

        return (
          <div className="space-y-6">
            {renderChildSwitcherBanner()}

            {policy.allowParentMessagingTeachers ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Message Child&apos;s Ustadh / Ustadha</h2>
                  <p className="text-slate-500 mt-0.5">
                    Send an inquiry, absence notice, or progress question directly to your child&apos;s assigned teacher.
                  </p>
                </div>

                {msgError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-800">{msgError}</div>
                )}
                {msgFeedback && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-900">
                    {msgFeedback}
                  </div>
                )}

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setMsgError('');
                    setMsgFeedback('');
                    const recipient = activeTeacherOpt;
                    if (!recipient) {
                      setMsgError('No teacher assigned to this child yet. Please use Academy Support instead.');
                      return;
                    }
                    setSendingTeacherMsg(true);
                    try {
                      await sendTeacherParentMessage({
                        sender: parent,
                        recipientUid: recipient.uid,
                        recipientName: recipient.name,
                        studentUid: selectedChild?.uid,
                        studentName: selectedChild?.displayName,
                        batchId: childBatches[0]?.id,
                        subject: msgSubject.trim(),
                        messageType: msgType,
                        message: msgBody.trim(),
                      });
                      setMsgSubject('');
                      setMsgBody('');
                      setMsgFeedback(`Message sent to ${recipient.name}.`);
                    } catch (err) {
                      setMsgError(err instanceof Error ? err.message : 'Unable to send message.');
                    } finally {
                      setSendingTeacherMsg(false);
                    }
                  }}
                  className="grid grid-cols-1 md:grid-cols-2 gap-3"
                >
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Teacher Recipient</label>
                    <select
                      value={activeTeacherOpt?.uid || ''}
                      onChange={(e) => setMsgRecipientUid(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      {childTeachers.length === 0 ? (
                        <option value="">No Teacher Assigned Yet</option>
                      ) : (
                        childTeachers.map((t) => (
                          <option key={t.uid} value={t.uid}>{t.name}</option>
                        ))
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Message Category</label>
                    <select
                      value={msgType}
                      onChange={(e) => setMsgType(e.target.value as ParentTeacherMessageType)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="general">General Inquiry</option>
                      <option value="absence_notice">Absence Notice</option>
                      <option value="progress_update">Learning / Sabak Progress</option>
                      <option value="schedule_note">Class Timing / Schedule</option>
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block font-medium text-slate-700 mb-1">Subject</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., Question regarding Tajweed homework or upcoming absence"
                      value={msgSubject}
                      onChange={(e) => setMsgSubject(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block font-medium text-slate-700 mb-1">Message</label>
                    <textarea
                      rows={3}
                      required
                      placeholder="Write your note for the Ustadh/Ustadha..."
                      value={msgBody}
                      onChange={(e) => setMsgBody(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <button
                      type="submit"
                      disabled={sendingTeacherMsg || childTeachers.length === 0}
                      className="px-5 py-2.5 font-semibold bg-[#1E40AF] text-white rounded-lg hover:bg-[#1D4ED8] disabled:opacity-50 cursor-pointer"
                    >
                      {sendingTeacherMsg ? 'Sending...' : 'Send Message to Teacher'}
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <div className="bg-white border border-amber-200 rounded-xl p-6 text-xs text-amber-900">
                Direct parent-to-teacher messaging is currently restricted by Academy Safeguarding Policy.
                Please use the Academy Support tab to reach the Academic Office.
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200">
                <h3 className="text-sm font-bold text-slate-900">
                  Teacher ↔ Parent Conversation Threads ({ptThreads.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Real-time updates initiated by teachers and replies between home and classroom
                </p>
              </div>
              {ptThreads.length === 0 ? (
                <div className="p-8 text-xs text-slate-500">No teacher-parent conversations yet.</div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {ptThreads.map((t) => (
                    <div key={t.id} className="p-5 space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-900 text-sm">{t.subject}</div>
                          <div className="text-slate-500">
                            From: <strong>{t.senderName}</strong> ({t.senderRole.replace(/_/g, ' ')})
                            {t.recipientName ? ` → ${t.recipientName}` : ''}
                            {t.studentName ? ` · Student: ${t.studentName}` : ''}
                            {t.messageType ? ` · ${t.messageType.replace(/_/g, ' ')}` : ''}
                          </div>
                        </div>
                        <span className="font-mono uppercase font-semibold text-[#1E40AF]">{t.status}</span>
                      </div>
                      <p className="text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
                        {t.message}
                      </p>
                      {t.replyText && (
                        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-emerald-950">
                          <strong>Reply:</strong> {t.replyText}
                        </div>
                      )}
                      {t.senderUid !== parent.uid && !t.replyText && (
                        <div className="flex gap-2">
                          <input
                            type="text"
                            placeholder="Write reply to teacher..."
                            value={replyMap[t.id] || ''}
                            onChange={(e) => setReplyMap((prev) => ({ ...prev, [t.id]: e.target.value }))}
                            className="flex-1 px-3 py-2 border border-slate-200 rounded-lg"
                          />
                          <button
                            type="button"
                            disabled={replyBusyId === t.id}
                            onClick={async () => {
                              const txt = (replyMap[t.id] || '').trim();
                              if (!txt) return;
                              setReplyBusyId(t.id);
                              try {
                                await replySupportThread({ ticket: t, replier: parent, replyText: txt });
                                setReplyMap((prev) => ({ ...prev, [t.id]: '' }));
                              } finally {
                                setReplyBusyId(null);
                              }
                            }}
                            className="px-4 py-2 bg-[#1E40AF] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                          >
                            Reply
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {activeTab === 'support' && (
        <SupportDeskPanel
          title="Academy Administration Support"
          defaultCategory="support"
          tickets={tickets.filter((t) => t.category === 'support')}
          onSubmitTicket={handleSubmitTicket}
        />
      )}

      {(activeTab === 'profile' || activeTab === 'settings') && (
        <ProfileSettingsPanel
          userProfile={parent}
          firebaseUser={firebaseUser}
          loginActivity={loginActivity}
          mode={activeTab === 'profile' ? 'profile' : 'settings'}
        />
      )}

      {payingFee && (
        <RazorpayFeeModal
          fee={payingFee}
          payer={parent}
          onClose={() => setPayingFee(null)}
          onSuccess={(receipt) => {
            setPayingFee(null);
            setPaymentToast(`Payment verified! Receipt #${receipt} issued and invoice marked paid.`);
          }}
          onViewReceipt={(receipt, paymentId, orderId) => {
            const settledFee: FeeRecord = {
              ...payingFee,
              paidAmountInr: payingFee.totalAmountInr,
              status: 'paid',
              paymentMethod: 'razorpay',
              receiptNumber: receipt,
              razorpayPaymentId: paymentId,
              razorpayOrderId: orderId,
            };
            setPayingFee(null);
            setPaymentToast(`Payment verified! Receipt #${receipt} issued and invoice marked paid.`);
            setPrintableDoc({ type: 'receipt', fee: settledFee });
          }}
        />
      )}

      {activeTab === 'library' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Islamic Books &amp; Curriculum Library</h2>
              <p className="text-xs text-slate-500">Read and print Qaida, Tajweed, Hadith, Duas, and Namaz study materials with your child</p>
            </div>
            <input
              type="search"
              value={libSearch}
              onChange={(e) => setLibSearch(e.target.value)}
              placeholder="Search books..."
              className="w-60 px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {effectiveLibrary
              .filter(
                (r) =>
                  r.title.toLowerCase().includes(libSearch.toLowerCase()) ||
                  r.courseTitle.toLowerCase().includes(libSearch.toLowerCase())
              )
              .map((res) => (
                <div key={res.id} className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 text-xs">
                  <div>
                    <div className="text-[11px] font-medium text-[#1E40AF]">{res.courseTitle}</div>
                    <div className="font-bold text-sm text-slate-900 mt-0.5">{res.title}</div>
                    <div className="text-slate-500 mt-0.5">{res.author}</div>
                    {res.summary && <p className="text-slate-600 mt-1.5">{res.summary}</p>}
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setReadingBook(res)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#1E40AF] text-white rounded-lg cursor-pointer font-medium"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Read / Print PDF</span>
                    </button>
                    {isSafeAcademyUrl(res.fileUrl) && (
                      <a
                        href={res.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download PDF</span>
                      </a>
                    )}
                  </div>
                </div>
              ))}
          </div>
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
