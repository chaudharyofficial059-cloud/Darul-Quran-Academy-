import { FormEvent, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowRight,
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
  Paperclip,
  Printer,
  QrCode,
  Radio,
  Receipt,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Star,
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
  sendSupportMessageWithAttachment,
  submitAdmissionApplication,
  subscribeAcademyBranding,
  subscribeFeeSettings,
  subscribeOfficialAwards,
  subscribeOfficialMarksheets,
  subscribeWhere,
  syncZoomSessionRecordings,
  uploadAcademyFile,
} from '../../services/madrasaService';
import {
  AcademyBrandingSettings,
  AcademyFeeSettings,
  AdmissionApplication,
  AttendanceRecord,
  AudioSubmission,
  CertificateRecord,
  DEFAULT_ACADEMY_BRANDING,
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
  OfficialAward,
  OfficialMarksheet,
  ParentTeacherMessageType,
  RecordedLesson,
  SafeguardingPolicy,
  StudentProgressRecord,
  SupportMessage,
  TeacherRemark,
  TimetableEntry,
  getFeeStatusLabel,
  isFeeSettledStatus,
  isStudentAccountDeactivated,
} from '../../types/madrasa';
import { AudioPlayer } from '../AudioPlayer';
import { BookReaderModal } from '../BookReaderModal';
import { PWAInstallBanner } from '../PWAInstallBanner';
import { HeroCurvedGoldWave, ParentHeroArtwork } from '../PortalArtwork';
import { NavGroup, PortalShell } from '../PortalShell';
import { PrintableDocumentModal, PrintableDocPayload } from '../PrintableDocumentModal';
import { RazorpayFeeModal } from '../RazorpayFeeModal';
import { NotificationsPanel, ProfileSettingsPanel, SupportDeskPanel } from '../SharedAccountPanels';
import { ZoomLiveClassroom } from '../ZoomLiveClassroom';
import { useLanguage } from '../../i18n/LanguageContext';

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
  const { t } = useLanguage();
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
  const [officialMarksheets, setOfficialMarksheets] = useState<OfficialMarksheet[]>([]);
  const [officialAwards, setOfficialAwards] = useState<OfficialAward[]>([]);
  const [academyBranding, setAcademyBranding] = useState<AcademyBrandingSettings>(DEFAULT_ACADEMY_BRANDING);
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
  const [msgAttachmentFile, setMsgAttachmentFile] = useState<File | null>(null);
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
      subscribeOfficialMarksheets({ parentUid: parent.uid }, setOfficialMarksheets),
      subscribeOfficialAwards({ parentUid: parent.uid }, setOfficialAwards),
      subscribeAcademyBranding(setAcademyBranding),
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

  const findMatchedAdmForChild = (child?: MadrasaUser | null) =>
    child
      ? myAdmissions.find(
          (a) =>
            (child.admissionId && a.id === child.admissionId) ||
            (child.studentCode && a.assignedStudentCode === child.studentCode) ||
            a.email.toLowerCase() === child.email.toLowerCase()
        ) || null
      : null;

  const isChildDeactivatedByAdmin = (
    child?: MadrasaUser | null,
    adm?: AdmissionApplication | null
  ): boolean => {
    const matchedAdm = adm || findMatchedAdmForChild(child);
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
    return isStudentAccountDeactivated(matchedChild) || isStudentAccountDeactivated(matchedAdm);
  };

  const selectedChildDeactivated = Boolean(
    selectedChild && isChildDeactivatedByAdmin(selectedChild, null)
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

  const childOfficialMarksheets = useMemo(
    () =>
      officialMarksheets.filter(
        (m) => m.status === 'published' && (!selectedChild || m.studentUid === selectedChild.uid)
      ),
    [officialMarksheets, selectedChild]
  );

  const childOfficialAwards = useMemo(
    () =>
      officialAwards.filter(
        (a) => a.status === 'published' && (!selectedChild || a.studentUid === selectedChild.uid)
      ),
    [officialAwards, selectedChild]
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
      groupLabel: t('navGroupOverview'),
      items: [
        { id: 'dashboard', label: t('dashboard'), icon: <LayoutDashboard className="w-4 h-4" /> },
        {
          id: 'admissions',
          label: t('navChildAdmission'),
          icon: <UserPlus className="w-4 h-4" />,
          badgeCount: pendingAdmCount,
        },
        { id: 'children', label: t('navMyChildren'), icon: <Users className="w-4 h-4" />, badgeCount: childrenList.length },
        { id: 'child-profile', label: t('navChildProfile'), icon: <UserCheck className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: t('navGroupAcademicTracking'),
      items: [
        { id: 'attendance', label: t('navAttendance'), icon: <ClipboardCheck className="w-4 h-4" /> },
        { id: 'progress', label: t('navLearningProgress'), icon: <TrendingUp className="w-4 h-4" /> },
        { id: 'lesson-history', label: t('navLessonHistory'), icon: <Headphones className="w-4 h-4" /> },
        { id: 'homework', label: t('navHomeworkShort'), icon: <ClipboardList className="w-4 h-4" />, badgeCount: pendingChildHomeworkCount },
        { id: 'exams', label: t('navExamsResults'), icon: <GraduationCap className="w-4 h-4" /> },
        { id: 'teacher-reports', label: t('navTeacherReports'), icon: <BarChart3 className="w-4 h-4" /> },
        { id: 'remarks', label: t('navTeacherRemarks'), icon: <MessageSquareHeart className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: t('navGroupClassesLessons'),
      items: [
        { id: 'live-schedule', label: t('navLiveClassSchedule'), icon: <Video className="w-4 h-4" /> },
        { id: 'recorded-lessons', label: t('navRecordedLessons'), icon: <Film className="w-4 h-4" /> },
        { id: 'library', label: t('navBooksLibraryShort'), icon: <BookMarked className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: t('navGroupFeesComm'),
      items: [
        {
          id: 'fees',
          label: t('navFeeReceipts'),
          icon: <CreditCard className="w-4 h-4" />,
          badgeCount: feeRecords.filter((f) => !isFeeSettledStatus(f.status) && f.status !== 'refunded').length,
        },
        { id: 'payment-history', label: t('navPaymentHistory'), icon: <Receipt className="w-4 h-4" /> },
        { id: 'notifications', label: t('notifications'), icon: <Bell className="w-4 h-4" />, badgeCount: unreadNotifCount },
        { id: 'contact-teacher', label: t('navContactTeacherShort'), icon: <MessageSquare className="w-4 h-4" /> },
        { id: 'support', label: t('navSupport'), icon: <HelpCircle className="w-4 h-4" /> },
        { id: 'settings', label: t('settings'), icon: <Settings className="w-4 h-4" /> },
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
              <div className="font-bold text-sm text-amber-950 mb-1">{t('noChildrenLinkedTitle')}</div>
              <p className="leading-relaxed">
                {t('noChildrenLinkedBody')} ({parent.email})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('admissions')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#1E40AF] text-white rounded-lg hover:bg-[#1D4ED8] cursor-pointer shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{t('applyChildAdmissionBtn')}</span>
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
            <div className="text-[11px] text-slate-500">{t('monitoringStudent')}</div>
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
          <label className="text-xs text-slate-500">{t('switchChild')}:</label>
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
    deactivated: boolean;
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

    const deactivated = Boolean(
      isStudentAccountDeactivated(matchedChild) || isStudentAccountDeactivated(matchedAdm)
    );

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
          deactivated,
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
          deactivated,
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
        deactivated,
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
          deactivated,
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
          deactivated,
          adm: null,
          child: matchedChild,
          admissionFee,
          feeAmountInr: Math.max(0, admissionFee.totalAmountInr - (admissionFee.paidAmountInr || 0)),
          feePaid: false,
        };
      }
      return {
        stage: 'activated',
        deactivated,
        adm: null,
        child: matchedChild,
        admissionFee,
        feeAmountInr: 0,
        feePaid: true,
      };
    }

    return {
      stage: 'not_approved',
      deactivated,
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

    if (access.deactivated) {
      return (
        <div className="bg-red-50 border-2 border-red-300 rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-600 text-white text-[11px] font-bold uppercase tracking-wider">
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>{t('accountDeactivated')}</span>
              </div>
              <h3 className="text-base font-bold text-red-950">
                {childName ? `${childName} — ${t('portalLinkLocked')}` : t('studentPortalLinkLocked')}
              </h3>
              <p className="text-xs text-red-800 leading-relaxed">
                {t('accountDeactivatedDesc')}
              </p>
              {(childCode || childEmail) && (
                <div className="text-[11px] font-mono text-red-900/80 break-all">
                  {childCode ? `${childCode} · ` : ''}{childEmail}
                </div>
              )}
            </div>
            <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-100 border border-red-300 text-red-800 text-xs font-bold shrink-0">
              <Lock className="w-3.5 h-3.5" />
              <span>{t('portalLinkLocked')}</span>
            </div>
          </div>
        </div>
      );
    }

    if (access.stage !== 'activated') {
      const admFee = access.admissionFee;
      const inlineQr = admFee ? inlineQrByFeeId[admFee.id] : undefined;
      return (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                <Lock className="w-3.5 h-3.5 text-amber-700" />
                <span>{t('studentPortalAccessLockedBadge')}</span>
              </div>
              <h3 className="text-base font-bold text-slate-900 mt-0.5">
                {childName ? `${childName} — ${t('activationStatusLabel')}` : t('childPortalActivationTitle')}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {access.stage === 'not_approved'
                  ? t('notApprovedHint')
                  : access.stage === 'payment_required'
                    ? `${t('paymentRequiredHint')} (₹${access.feeAmountInr.toLocaleString('en-IN')})`
                    : t('readyToActivateHint')}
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
                    ? t('activatingAccount')
                    : t('activateAccountBtn')}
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
                <span>{access.adm ? t('viewApplicationStatus') : t('submitChildAdmission')}</span>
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
                  {t('admissionFeeDueLabel')} <span className="font-mono tabular-nums">₹{access.feeAmountInr.toLocaleString('en-IN')}</span>
                </div>
                <p className="text-slate-600 leading-relaxed">
                  {t('scanDynamicQrDesc')} (₹{access.feeAmountInr})
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPayingFee(admFee)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1E40AF] hover:bg-[#1D4ED8] text-white font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>{t('payFeeSubmitUtr')}</span>
                  </button>
                  {inlineQr?.uri && (
                    <a
                      href={inlineQr.uri}
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{t('openUpiApp')}</span>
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
      <div className="relative overflow-hidden bg-[#072B75] bg-gradient-to-br from-[#072B75] via-[#0F4EC2] to-[#0B6678] text-white rounded-2xl p-5 border border-[#E3B857]/50 shadow-sm space-y-4">
        <HeroCurvedGoldWave />
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#F6D58E]">
              <Smartphone className="w-3.5 h-3.5" />
              <span>{t('activatedStudentPortalLabel')}</span>
            </div>
            <h3 className="text-base sm:text-lg font-bold text-white mt-0.5">
              {childName ? `${childName} — ${t('dedicatedStudentLogin')}` : t('dedicatedStudentLogin')}
            </h3>
            <p className="text-xs text-blue-100 mt-0.5">
              {t('activatedPortalInstructions')}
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
              <span>{t('openStudentPortal')}</span>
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
                  ? t('portalLinkCopied')
                  : t('copyStudentPortalLink')}
              </span>
            </button>
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="bg-white/10 border border-white/15 rounded-lg p-3">
            <div className="text-blue-200 text-[11px]">{t('studentNameAndId')}</div>
            <div className="font-bold text-white mt-0.5">{childName}</div>
            <div className="font-mono text-[11px] text-amber-300 mt-0.5">
              {childCode || 'ID'}
            </div>
          </div>
          <div className="bg-white/10 border border-white/15 rounded-lg p-3">
            <div className="text-blue-200 text-[11px]">{t('studentLoginEmail')}</div>
            <div className="font-mono font-semibold text-white mt-0.5 break-all">{childEmail}</div>
            <div className="text-[11px] text-blue-200 mt-0.5">
              {t('separateStudentLoginHint')}
            </div>
          </div>
          <div className="bg-white/10 border border-white/15 rounded-lg p-3">
            <div className="text-blue-200 text-[11px]">{t('studentPortalUrl')}</div>
            <div className="font-mono text-[11px] text-amber-200 mt-0.5 break-all">
              {studentPortalUrl}
            </div>
            <div className="text-[11px] text-blue-200 mt-0.5">
              {t('installStudentBannerHint')}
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
            {t('dismiss')}
          </button>
        </div>
      )}

      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <PWAInstallBanner compact portalLabel={t('portalParentTitle')} />

          {/* Royal Blue Hero Banner */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#072B75] via-[#0F4EC2] to-[#1868DF] text-white p-5 sm:p-7 border border-[#E3B857]/40 shadow-sm flex items-center justify-between gap-4">
            <HeroCurvedGoldWave />
            <div className="relative z-10 max-w-xl space-y-2.5">
              <div className="font-arabic text-base sm:text-lg text-[#F6D58E] leading-snug">
                {t('assalamuAlaikum')} {parent.displayName}
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
                {t('parentDashboardTitle')}
              </h2>
              <p className="text-xs sm:text-sm text-blue-100/95 font-medium">
                {t('parentDashboardSubtitle')} · {t('linkedChildrenCount')}: {childrenList.length}
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('admissions')}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold bg-[#F6D58E] hover:bg-[#FBE2A8] text-slate-950 shadow-sm whitespace-nowrap cursor-pointer transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{t('applyChildAdmissionBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('fees')}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold bg-white/15 border border-white/25 text-white hover:bg-white/25 whitespace-nowrap cursor-pointer transition-colors"
                >
                  {t('feesDueBtn')}: ₹{unpaidFeesTotal.toLocaleString('en-IN')}
                </button>
              </div>
            </div>
            <div className="hidden sm:flex items-center justify-end h-40 md:h-44 shrink-0 relative z-10">
              <ParentHeroArtwork />
            </div>
          </div>

          {renderChildSwitcherBanner()}
          {renderMyChildPortalCard()}

          {childSessions.some((s) => s.status === 'live') && (
            <div className="bg-emerald-50/90 border border-emerald-400 academy-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-2.5">
                <Radio className="mt-0.5 w-4 h-4 text-red-600 shrink-0" />
                <div>
                  <div className="font-bold uppercase text-red-700">{t('liveZoomInProgress')}</div>
                  <div className="font-semibold text-slate-900">
                    {childSessions.find((s) => s.status === 'live')?.title} ·{' '}
                    {childSessions.find((s) => s.status === 'live')?.teacherName}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('live-schedule')}
                className="px-4 py-2 bg-[#0B4AA2] hover:bg-[#08367A] text-white font-semibold rounded-xl cursor-pointer"
              >
                {t('viewLiveSchedule')}
              </button>
            </div>
          )}

          {/* My Child's Overview */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-[#0B2D6B]">
              <BookOpen className="w-4 h-4 text-[#0E4AB8]" />
              <h3 className="text-sm sm:text-base font-bold tracking-tight">{t('myChildOverview')}</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {/* Child Profile Card */}
              <div className="bg-white border border-slate-200/90 academy-card rounded-2xl p-4 flex items-center gap-3.5">
                <div className="w-14 h-14 rounded-full bg-[#EEF4FF] border-2 border-[#0E4AB8]/30 overflow-hidden flex items-center justify-center shrink-0">
                  {selectedChild?.photoURL ? (
                    <img
                      src={selectedChild.photoURL}
                      alt={selectedChild.displayName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src="/darul-quran-logo.png"
                      alt="Child Crest"
                      className="w-10 h-10 object-contain"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="text-sm font-bold text-[#0B2D6B] truncate">
                    {selectedChild?.displayName || t('noChildLinked')}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {childCourse?.title || selectedChild?.studentCode || t('applyAdmissionShort')}
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab(selectedChild ? 'children' : 'admissions')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#1565F5] hover:bg-[#0E4AB8] text-white text-[11px] font-bold cursor-pointer transition-colors"
                  >
                    <span>{selectedChild ? t('viewDetails') : t('applyNowBtn')}</span>
                    <ArrowRight className="w-3 h-3 rtl:rotate-180" />
                  </button>
                </div>
              </div>

              {/* Pastel Blue Attendance */}
              <div className="bg-[#EEF4FF] border border-blue-200/80 rounded-2xl p-4 flex flex-col items-center justify-center text-center gap-1">
                <span className="w-10 h-10 rounded-xl bg-[#DCE8FF] text-[#1565F5] flex items-center justify-center mb-1">
                  <Calendar className="w-5 h-5" />
                </span>
                <div className="text-xs font-semibold text-slate-700">{t('attendanceLabel')}</div>
                <div className="text-2xl font-extrabold font-mono tabular-nums text-[#0B2D6B]">
                  {attendancePct}%
                </div>
              </div>

              {/* Pastel Green Lessons Completed */}
              <div className="bg-[#EAFBF0] border border-emerald-200/80 rounded-2xl p-4 flex flex-col items-center justify-center text-center gap-1">
                <span className="w-10 h-10 rounded-xl bg-[#D1F5DF] text-[#15803D] flex items-center justify-center mb-1">
                  <BookOpen className="w-5 h-5" />
                </span>
                <div className="text-xs font-semibold text-slate-700">{t('lessonsCompleted')}</div>
                <div className="text-2xl font-extrabold font-mono tabular-nums text-[#0B2D6B]">
                  {childProgress[0]?.completedLessonsCount ?? 0}
                </div>
              </div>

              {/* Pastel Cream Teacher Remarks */}
              <div className="bg-[#FFF9E6] border border-amber-200/80 rounded-2xl p-4 flex flex-col items-center justify-center text-center gap-1">
                <span className="w-10 h-10 rounded-xl bg-[#FDEEC2] text-[#D97706] flex items-center justify-center mb-1">
                  <Star className="w-5 h-5 fill-current" />
                </span>
                <div className="text-xs font-semibold text-slate-700">{t('teacherRemarksTitle')}</div>
                <div className="text-lg font-extrabold text-[#0B2D6B] capitalize truncate max-w-full">
                  {childRemarks[0]?.type
                    ? childRemarks[0].type === 'appreciation'
                      ? t('excellentRemark')
                      : childRemarks[0].type
                    : `${childRemarks.length} ${t('notesCountSuffix')}`}
                </div>
              </div>
            </div>
          </div>

          {/* Quick Access (4 Pastel Tiles) */}
          <div className="space-y-3">
            <h3 className="text-sm sm:text-base font-bold text-[#0B2D6B] tracking-tight">{t('quickAccess')}</h3>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <button
                type="button"
                onClick={() => setActiveTab('progress')}
                className="rounded-2xl p-5 bg-[#EAFBF0] hover:bg-[#DDF7E7] border border-emerald-200/70 transition-colors flex flex-col items-center text-center gap-2.5 cursor-pointer"
              >
                <span className="w-12 h-12 rounded-xl bg-[#16A34A] text-white flex items-center justify-center shadow-xs">
                  <BookOpen className="w-6 h-6" />
                </span>
                <div className="text-xs sm:text-sm font-bold text-[#0B2D6B]">{t('myChildProgressCard')}</div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('fees')}
                className="rounded-2xl p-5 bg-[#EEF4FF] hover:bg-[#E1ECFF] border border-blue-200/70 transition-colors flex flex-col items-center text-center gap-2.5 cursor-pointer"
              >
                <span className="w-12 h-12 rounded-xl bg-[#1565F5] text-white flex items-center justify-center shadow-xs">
                  <CreditCard className="w-6 h-6" />
                </span>
                <div className="text-xs sm:text-sm font-bold text-[#0B2D6B]">{t('feeReceiptsCard')}</div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('teacher-reports')}
                className="rounded-2xl p-5 bg-[#F4EEFF] hover:bg-[#EBE1FF] border border-purple-200/70 transition-colors flex flex-col items-center text-center gap-2.5 cursor-pointer"
              >
                <span className="w-12 h-12 rounded-xl bg-[#7C3AED] text-white flex items-center justify-center shadow-xs">
                  <FileText className="w-6 h-6" />
                </span>
                <div className="text-xs sm:text-sm font-bold text-[#0B2D6B]">{t('teacherReportsCard')}</div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('recorded-lessons')}
                className="rounded-2xl p-5 bg-[#FFF7E6] hover:bg-[#FFEFD1] border border-amber-200/70 transition-colors flex flex-col items-center text-center gap-2.5 cursor-pointer"
              >
                <span className="w-12 h-12 rounded-xl bg-[#F59E0B] text-white flex items-center justify-center shadow-xs">
                  <Film className="w-6 h-6" />
                </span>
                <div className="text-xs sm:text-sm font-bold text-[#0B2D6B]">{t('recordedLessonsCard')}</div>
              </button>
            </div>
          </div>

          {selectedChild && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="space-y-1">
                <div className="text-slate-500 font-medium">
                  {t('assignedTeacherBatchFor')} {selectedChild.displayName}
                </div>
                <div className="text-sm font-bold text-slate-900">
                  {selectedChild.assignedTeacherName || childTeachers[0]?.name || t('teacherPlacementPending')}{' '}
                  {childBatches[0] ? `· ${childBatches[0].name}` : ''}
                </div>
                <div className="text-slate-600">
                  {childBatches[0]
                    ? `${childBatches[0].courseTitle} · ${childBatches[0].timingLabel} · Zoom #${childBatches[0].zoomMeetingNumber}`
                    : childCourse?.title || t('enrolledCourseLabel')}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selectedChildDeactivated ? (
                  <button
                    type="button"
                    disabled
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-100 border border-red-300 text-red-800 font-semibold rounded-lg opacity-80 cursor-not-allowed"
                    title={t('messagingDisabledDeactivated')}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>{t('messagingDisabledDeactivated')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (childTeachers[0]) setMsgRecipientUid(childTeachers[0].uid);
                      setActiveTab('contact-teacher');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1E40AF] text-white font-semibold rounded-lg hover:bg-[#1D4ED8] cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>{t('messageTeacherBtn')}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Current Course & Progress */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">{t('currentLearningSummary')}</h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('progress')}
                  className="text-xs text-[#1E40AF] font-medium hover:underline cursor-pointer"
                >
                  {t('fullProgressBtn')}
                </button>
              </div>
              {childProgress.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {t('progressMetricsHint')}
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
                      {t('currentLessonLabel')} <strong>{p.currentLesson}</strong> · {t('memorizationLabel')}{' '}
                      <strong>{p.memorizationSurah}</strong> · {t('tajweedLabel')} {p.tajweedScorePct}%
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Recent Teacher Remarks & Announcements */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">{t('recentRemarksNotices')}</h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('remarks')}
                  className="text-xs text-[#1E40AF] font-medium hover:underline cursor-pointer"
                >
                  {t('allRemarksBtn')}
                </button>
              </div>
              {childRemarks.length === 0 && announcements.length === 0 ? (
                <p className="text-xs text-slate-500">{t('noRemarksNoticesYet')}</p>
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
                  {t('childOnlineAdmissionTitle')}
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  {t('childOnlineAdmissionDesc')}
                </p>
              </div>
              <div className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                <div className="text-slate-500">{t('currentAdmissionFee')}</div>
                <div className="font-mono font-bold tabular-nums text-slate-900">
                  ₹{feeSettings.admissionFeeInr.toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            {editingCorrectionAdm && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                <div>
                  {t('editingAppNotice')}{' '}
                  <span className="font-mono font-bold">
                    {editingCorrectionAdm.applicationNumber}
                  </span>{' '}
                  {t('forCorrectionNotice')}
                </div>
                <button
                  type="button"
                  onClick={() => setEditingCorrectionAdm(null)}
                  className="px-2.5 py-1 bg-white border border-amber-300 rounded font-medium cursor-pointer"
                >
                  {t('cancelEditBtn')}
                </button>
              </div>
            )}

            {admError && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 text-xs text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">{t('admissionSubFailed')}</div>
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
                      {t('admissionSavedBanner')}
                    </div>
                    <div>
                      {t('applicationNumber')}{' '}
                      <span className="font-mono font-bold">{admSuccess.applicationNumber}</span> ·{' '}
                      <strong>{admSuccess.studentName}</strong> ·{' '}
                      <strong>{admSuccess.courseTitle}</strong> · {t('status')}:{' '}
                      <strong>{t('pendingAdminConfirm')}</strong>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPrintableDoc({ type: 'admission', admission: admSuccess })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-emerald-300 rounded-lg font-medium hover:bg-emerald-100 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{t('downloadFormPdf')}</span>
                </button>
              </div>
            )}

            <form
              onSubmit={(e) => void handleParentAdmissionSubmit(e)}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs"
            >
              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('childFullNameLabel')}</label>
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
                <label className="block font-medium text-slate-700 mb-1">{t('arabicNameOptionalLabel')}</label>
                <input
                  type="text"
                  value={admArabicName}
                  onChange={(e) => setAdmArabicName(e.target.value)}
                  placeholder="زيد أحمد"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-arabic"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('dobLabel')}</label>
                <input
                  type="date"
                  required
                  value={admDob}
                  onChange={(e) => setAdmDob(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('studentGenderLabel')}</label>
                <select
                  value={admGender}
                  onChange={(e) => {
                    const g = e.target.value as GenderType;
                    setAdmGender(g);
                    if (policy.enforceGenderSeparation) setAdmTeacherPref(g);
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="male">{t('boyOption')}</option>
                  <option value="female">{t('girlOption')}</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('parentNameLabel')}</label>
                <input
                  type="text"
                  required
                  value={admParentName}
                  onChange={(e) => setAdmParentName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('mobileNumberLabel')}</label>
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
                <label className="block font-medium text-slate-700 mb-1">{t('whatsappNumberLabel')}</label>
                <input
                  type="tel"
                  value={admWhatsapp}
                  onChange={(e) => setAdmWhatsapp(e.target.value)}
                  placeholder="+91 98XXXXXXXX"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {t('childStudentEmailLabel')}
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
                <label className="block font-medium text-slate-700 mb-1">{t('courseSelectionLabel')}</label>
                <select
                  value={admCourseId}
                  onChange={(e) => setAdmCourseId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {displayCourses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} (₹{c.admissionFeeInr} · ₹{c.monthlyFeeInr}/mo)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('preferredLanguageLabel')}</label>
                <select
                  value={admLanguage}
                  onChange={(e) => setAdmLanguage(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="English">English</option>
                  <option value="Urdu">اردو (Urdu)</option>
                  <option value="Arabic">العربية (Arabic)</option>
                  <option value="Hindi">हिन्दी (Hindi)</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('preferredTimingLabel')}</label>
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
                  {t('teacherPreferenceLabel')} {policy.enforceGenderSeparation ? t('safeguardingLocked') : ''}
                </label>
                <select
                  disabled={policy.enforceGenderSeparation}
                  value={policy.enforceGenderSeparation ? admGender : admTeacherPref}
                  onChange={(e) => setAdmTeacherPref(e.target.value as GenderType)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
                >
                  <option value="male">{t('maleTeacherOption')}</option>
                  <option value="female">{t('femaleTeacherOption')}</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('quranExperienceLabel')}</label>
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
                <label className="block font-medium text-slate-700 mb-1">{t('previousEducationLabel')}</label>
                <input
                  type="text"
                  value={admPrevEd}
                  onChange={(e) => setAdmPrevEd(e.target.value)}
                  placeholder="School grade / previous madrasa"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">{t('fullAddressLabel')}</label>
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
                  {t('studentPhotoLabel')}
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
                    {admPhotoFile.name} ({Math.max(1, Math.round(admPhotoFile.size / 1024))} KB)
                  </p>
                )}
              </div>

              <div className="md:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  {t('idCertificateLabel')}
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
                    {admDocFile.name} ({Math.max(1, Math.round(admDocFile.size / 1024))} KB)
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
                    {t('parentConsentText')}
                  </span>
                </label>
              </div>

              {admError && (
                <div className="md:col-span-2 lg:col-span-3 p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 text-xs text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">{t('admissionSubFailed')}</div>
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
                      ? t('uploadingDocsBtn')
                      : editingCorrectionAdm
                        ? t('resubmitCorrectedBtn')
                        : t('confirmSubmitAdmBtn')}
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
                  {t('mySubmittedAdmissions')} ({myAdmissions.length})
                </h3>
                <p className="text-xs text-slate-500">
                  {t('mySubmittedAdmSub')}
                </p>
              </div>
            </div>
            {myAdmissions.length === 0 ? (
              <div className="p-8 text-xs text-slate-500">
                {t('noSubmittedAdmYet')}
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
                                ? t('pendingAdminConfirm')
                                : adm.status === 'approved'
                                  ? t('confirmedApproved')
                                  : adm.status.replace('_', ' ')}
                            </span>
                            {adm.assignedStudentCode && (
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-bold">
                                {adm.assignedStudentCode}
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
                            {t('courseLabel')} <strong>{adm.courseTitle}</strong> ·{' '}
                            <span className="capitalize">{adm.gender}</span> · {adm.email}
                          </div>
                          {(adm.adminNotes || adm.cancelledReason) && (
                            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700">
                              <strong>{t('adminNoteLabel')}</strong> {adm.cancelledReason || adm.adminNotes}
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
                                <span>{t('uploadedPhoto')}</span>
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
                                <span>{t('uploadedDocument')}</span>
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
                            <span>{t('downloadFormPdf')}</span>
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
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-600 text-white font-semibold rounded-lg hover:bg-amber-700 cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>{t('resubmitCorrection')}</span>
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
                                {t('step2PayAdmFee')} (₹{access.feeAmountInr.toLocaleString('en-IN')})
                              </span>
                              <span className="px-2 py-0.5 text-[10px] font-semibold uppercase bg-amber-100 text-amber-900 rounded">
                                {getFeeStatusLabel(admFee.status)}
                              </span>
                            </div>
                            <p className="text-slate-600 leading-relaxed">
                              {t('scanDynamicQrDesc')} (₹{access.feeAmountInr.toLocaleString('en-IN')})
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setPayingFee(admFee)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#1E40AF] text-white font-semibold rounded-lg hover:bg-[#1D4ED8] cursor-pointer whitespace-nowrap"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                <span>{t('payFeeSubmitUtr')} (₹{access.feeAmountInr.toLocaleString('en-IN')})</span>
                              </button>
                              {inlineQr?.uri && (
                                <a
                                  href={inlineQr.uri}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 text-white font-semibold rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>{t('openUpiApp')}</span>
                                </a>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {access.deactivated && (
                        <div className="p-3.5 bg-red-50 border border-red-300 rounded-xl flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-0.5 min-w-0 flex-1">
                            <div className="inline-flex items-center gap-1.5 font-bold text-red-900">
                              <ShieldAlert className="w-4 h-4 shrink-0" />
                              <span>{t('accountDeactivated')} · {t('portalLinkLocked')}</span>
                            </div>
                            <p className="text-red-800">
                              {t('accountDeactivatedDesc')}
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-100 border border-red-300 text-red-800 font-bold rounded-lg shrink-0">
                            <Lock className="w-3.5 h-3.5" />
                            <span>{t('portalLinkLocked')}</span>
                          </span>
                        </div>
                      )}

                      {!access.deactivated && access.stage === 'ready_to_activate' && (
                        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="font-bold text-emerald-950">
                              {t('paymentVerifiedReady')}
                            </div>
                            <p className="text-emerald-900">
                              {t('readyToActivateHint')}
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
                                ? t('activatingAccount')
                                : t('activateAccountBtn')}
                            </span>
                          </button>
                        </div>
                      )}

                      {!access.deactivated && access.stage === 'activated' && (
                        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="font-bold text-emerald-950">
                              {t('studentActivatedSignInAt')} ({adm.email})
                            </div>
                            <div className="font-mono text-[11px] text-emerald-800 break-all">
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
                              <span>{t('openStudentPortal')}</span>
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
                              <span>{copiedChildUid === adm.id ? t('linkCopied') : t('copyStudentLink')}</span>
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
                {t('approvedAwaitingSignIn')}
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
                .map((a) => {
                  const admDeactivated = isChildDeactivatedByAdmin(null, a);
                  return (
                    <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-emerald-200/70">
                      <div>
                        <strong>{a.studentName}</strong> ·{' '}
                        <span className="font-mono font-bold">{a.assignedStudentCode}</span> ·{' '}
                        {a.courseTitle} · <span className="font-mono">{a.email}</span>
                      </div>
                      {admDeactivated ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-red-100 border border-red-300 text-red-800 rounded-md font-bold">
                          <Lock className="w-3 h-3" />
                          <span>{t('accountDeactivated')} · {t('portalLinkLocked')}</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setActiveTab('fees')}
                          className="px-3 py-1 bg-emerald-700 text-white rounded-md font-medium cursor-pointer"
                        >
                          {t('viewAdmissionFee')}
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {childrenList.map((child) => {
              const cCourse = courses.find((c) => c.id === child.currentCourseId);
              const isSelected = selectedChild?.uid === child.uid;
              const access = resolveAdmissionAccess(null, child);
              const childDeactivated = access.deactivated;
              return (
                <div
                  key={child.uid}
                  className={`bg-white border rounded-xl p-4 sm:p-5 space-y-3 ${
                    childDeactivated
                      ? 'border-red-300 bg-red-50/20'
                      : isSelected
                        ? 'border-[#1E40AF] ring-1 ring-[#1E40AF]/20'
                        : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-slate-900">{child.displayName}</h3>
                      {child.arabicName && (
                        <div className="font-arabic text-sm text-slate-600">{child.arabicName}</div>
                      )}
                      <div className="text-xs font-mono text-slate-500 mt-0.5">
                        {child.studentCode || child.uid.slice(0, 12)} ·{' '}
                        <span className="capitalize">{child.gender}</span>
                      </div>
                    </div>
                    {childDeactivated ? (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-red-600 text-white rounded-lg">
                          <ShieldAlert className="w-3 h-3" />
                          <span>{t('accountDeactivated')}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedChildUid(child.uid);
                            setActiveTab('child-profile');
                          }}
                          className="px-2.5 py-1 text-xs font-medium border border-slate-300 text-slate-700 bg-white rounded-lg cursor-pointer"
                        >
                          {t('viewProfile')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedChildUid(child.uid);
                          setActiveTab('child-profile');
                        }}
                        className="px-3 py-1.5 text-xs font-medium bg-[#1E40AF] text-white rounded-lg cursor-pointer shrink-0"
                      >
                        {isSelected ? t('activeChild') : t('selectChild')}
                      </button>
                    )}
                  </div>
                  <div className="pt-3 border-t border-slate-200 text-xs text-slate-600 space-y-2">
                    <div>
                      {t('courseLabel')} <strong className="text-slate-900">{cCourse?.title || t('pendingPlacement')}</strong>
                    </div>
                    <div>
                      {t('languageLabel')} <strong>{child.preferredLanguage || 'English'}</strong> · {t('batchesLabel')}{' '}
                      <strong className="font-mono">{child.assignedBatchIds?.length || 0}</strong>
                    </div>
                    {childDeactivated ? (
                      <div className="bg-red-50 border border-red-300 rounded-lg p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="inline-flex items-center gap-1.5 font-bold text-red-900">
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('portalLinkLocked')}</span>
                          </div>
                          <span className="px-2 py-0.5 text-[10px] font-bold uppercase bg-red-100 border border-red-300 text-red-800 rounded">
                            {t('accountDeactivated')}
                          </span>
                        </div>
                        <p className="text-[11px] text-red-800 leading-relaxed">
                          {t('accountDeactivatedDesc')}
                        </p>
                        <button
                          type="button"
                          disabled
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-red-100 border border-red-300 text-red-800 rounded-lg font-semibold cursor-not-allowed opacity-85"
                        >
                          <Lock className="w-3 h-3" />
                          <span>{t('portalLinkLocked')}</span>
                        </button>
                      </div>
                    ) : access.stage === 'activated' ? (
                      <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-[#1E40AF]">{t('childStudentPortalAccess')}</div>
                          <div className="text-[11px] text-slate-600 font-mono break-all">{child.email}</div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <a
                            href="/student"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#1E40AF] text-white rounded-lg font-medium hover:bg-[#1D4ED8] whitespace-nowrap"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>{t('openStudentPortal')}</span>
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
                            <span>{copiedChildUid === child.uid ? t('linkCopied') : t('copyStudentLink')}</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-amber-900">
                            {access.stage === 'payment_required'
                              ? `${t('admissionFeeDueLabel')} (₹${access.feeAmountInr.toLocaleString('en-IN')})`
                              : access.stage === 'ready_to_activate'
                                ? t('paymentVerifiedReady')
                                : t('studentPortalAccessLockedBadge')}
                          </div>
                          <div className="text-[11px] text-amber-800">
                            {t('notApprovedHint')}
                          </div>
                        </div>
                        {access.stage === 'payment_required' && access.admissionFee && (
                          <button
                            type="button"
                            onClick={() => setPayingFee(access.admissionFee)}
                            className="px-2.5 py-1.5 bg-[#1E40AF] text-white rounded-lg font-medium cursor-pointer whitespace-nowrap"
                          >
                            {t('payViaUpiQr')}
                          </button>
                        )}
                        {access.stage === 'ready_to_activate' && access.adm && (
                          <button
                            type="button"
                            disabled={activatingAdmId === access.adm.id}
                            onClick={() => void handleActivateStudentPortal(access.adm!, child)}
                            className="px-2.5 py-1.5 bg-emerald-700 text-white rounded-lg font-medium cursor-pointer disabled:opacity-60 whitespace-nowrap"
                          >
                            {activatingAdmId === access.adm.id ? t('activatingAccount') : t('activateAccountShort')}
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
                  <div className="text-slate-500">{t('arabicNameOptionalLabel')}</div>
                  <div className="font-semibold font-arabic text-sm">{selectedChild.arabicName || '—'}</div>
                </div>
                <div>
                  <div className="text-slate-500">{t('enrolledProgram')}</div>
                  <div className="font-semibold">{childCourse?.title || t('pendingPlacement')}</div>
                </div>
                <div>
                  <div className="text-slate-500">{t('dobLabel')}</div>
                  <div className="font-semibold">{selectedChild.dateOfBirth || '—'}</div>
                </div>
                <div>
                  <div className="text-slate-500">{t('preferredLanguageLabel')}</div>
                  <div className="font-semibold">{selectedChild.preferredLanguage || 'English'}</div>
                </div>
                <div>
                  <div className="text-slate-500">{t('emailAddressLabel')}</div>
                  <div className="font-semibold">{selectedChild.email}</div>
                </div>
                <div>
                  <div className="text-slate-500">{t('accountStatusLabel')}</div>
                  <div className={`font-semibold uppercase ${selectedChildDeactivated ? 'text-red-700' : 'text-emerald-700'}`}>
                    {selectedChildDeactivated ? t('accountDeactivated') : t('activeStatus')}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">{t('assignedTeacherLabel')}</div>
                  <div className="font-semibold">
                    {selectedChild.assignedTeacherName || childTeachers[0]?.name || t('pendingBatchPlacement')}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">{t('assignedBatchTimingLabel')}</div>
                  <div className="font-semibold">
                    {childBatches.length > 0
                      ? childBatches.map((b) => `${b.name} (${b.timingLabel})`).join(', ')
                      : t('pendingBatchPlacement')}
                  </div>
                </div>
              </div>

              {(() => {
                const profileAccess = resolveAdmissionAccess(null, selectedChild);
                if (profileAccess.deactivated) {
                  return (
                    <div className="bg-red-50 border border-red-300 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 font-bold text-red-900">
                          <Lock className="w-4 h-4 shrink-0" />
                          <span>{t('portalLinkLocked')} · {t('accountDeactivated')}</span>
                        </div>
                        <p className="text-red-800">
                          {t('accountDeactivatedDesc')}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-100 border border-red-300 text-red-800 font-bold rounded-lg shrink-0">
                        <Lock className="w-3.5 h-3.5" />
                        <span>{t('portalLinkLocked')}</span>
                      </span>
                    </div>
                  );
                }
                if (profileAccess.stage === 'activated') {
                  return (
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 font-bold text-[#1E40AF]">
                          <Link2 className="w-4 h-4" />
                          <span>{t('studentMobileLoginLink')}</span>
                        </div>
                        <p className="text-slate-600">
                          {t('activatedPortalInstructions')}{' '}
                          <span className="font-mono font-semibold text-slate-900">{selectedChild.email}</span>{' '}
                          (<span className="font-mono">{selectedChild.studentCode || t('feeStatusPending')}</span>)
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
                          <span>{t('openStudentPortal')}</span>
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
                          <span>{copiedChildUid === selectedChild.uid ? t('linkCopied') : t('copyStudentPortalLink')}</span>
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
                        <span>{t('studentPortalActivationLocked')}</span>
                      </div>
                      <p className="text-amber-800">
                        {profileAccess.stage === 'payment_required'
                          ? `${t('paymentRequiredHint')} (₹${profileAccess.feeAmountInr.toLocaleString('en-IN')})`
                          : t('paymentVerifiedReady')}
                      </p>
                    </div>
                    {profileAccess.stage === 'payment_required' && profileAccess.admissionFee && (
                      <button
                        type="button"
                        onClick={() => setPayingFee(profileAccess.admissionFee)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1E40AF] text-white font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>{t('payAdmissionFee')}</span>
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
                          {activatingAdmId === profileAccess.adm.id ? t('activatingAccount') : t('activateAccountShort')}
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
                  <h2 className="text-base font-bold text-slate-900">{t('childAttendanceRecordTitle')}</h2>
                  <p className="text-xs text-slate-500">
                    {t('periodRateLabel')} <span className="font-mono font-bold text-[#1E40AF]">{periodPct}%</span> ({periodPresent} {t('present')} · {periodAbsent} {t('absent')} / {filteredAttendance.length}) · {t('overallLabel')} {attendancePct}%
                  </p>
                </div>
                <div className="inline-flex border border-slate-200 rounded-lg overflow-hidden text-xs">
                  {(['daily', 'weekly', 'monthly'] as const).map((periodOpt, idx) => (
                    <button
                      key={periodOpt}
                      type="button"
                      onClick={() => setAttReportPeriod(periodOpt)}
                      className={`px-3 py-1.5 font-medium capitalize cursor-pointer ${
                        idx > 0 ? 'border-s border-slate-200 ' : ''
                      }${
                        attReportPeriod === periodOpt
                          ? 'bg-[#1E40AF] text-white'
                          : 'bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {t(periodOpt)}
                    </button>
                  ))}
                </div>
              </div>
              {filteredAttendance.length === 0 ? (
                <div className="p-8 text-xs text-slate-500">
                  {t('noAttendanceInWindow')}
                </div>
              ) : (
                <>
                  <div className="lg:hidden divide-y divide-slate-200">
                    {filteredAttendance.map((a) => (
                      <div key={a.id} className="p-4 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-slate-900">{a.date}</span>
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 uppercase font-bold text-[11px]">
                            {a.status}
                          </span>
                        </div>
                        <div className="font-medium text-slate-700">{a.batchName}</div>
                        {a.notes && <div className="text-slate-500">{a.notes}</div>}
                        {a.status === 'absent' && (
                          selectedChildDeactivated ? (
                            <button
                              type="button"
                              disabled
                              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-red-50 border border-red-200 text-red-800 rounded-lg font-medium opacity-80 cursor-not-allowed"
                            >
                              <Lock className="w-3 h-3" />
                              <span>{t('messagingDisabledDeactivated')}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                const targetTeacher =
                                  childTeachers.find((tch) => tch.uid === a.teacherUid)?.uid ||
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
                              className="w-full px-3 py-1.5 bg-amber-50 border border-amber-300 text-amber-900 rounded-lg font-medium hover:bg-amber-100 cursor-pointer"
                            >
                              {t('msgTeacherAbsence')}
                            </button>
                          )
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="hidden lg:block overflow-x-auto">
                    <table className="w-full text-start text-xs border-collapse">
                      <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="py-3 px-6">{t('date')}</th>
                          <th className="py-3 px-6">{t('batchCol')}</th>
                          <th className="py-3 px-6">{t('status')}</th>
                          <th className="py-3 px-6">{t('notesCol')}</th>
                          <th className="py-3 px-6 text-end">{t('followUpCol')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {filteredAttendance.map((a) => (
                          <tr key={a.id}>
                            <td className="py-3 px-6 font-mono">{a.date}</td>
                            <td className="py-3 px-6 font-medium">{a.batchName}</td>
                            <td className="py-3 px-6 uppercase font-semibold">{a.status}</td>
                            <td className="py-3 px-6 text-slate-500">{a.notes || '—'}</td>
                            <td className="py-3 px-6 text-end">
                              {a.status === 'absent' ? (
                                selectedChildDeactivated ? (
                                  <button
                                    type="button"
                                    disabled
                                    className="inline-flex items-center gap-1 px-3 py-1 bg-red-50 border border-red-200 text-red-800 rounded-lg font-medium opacity-80 cursor-not-allowed"
                                  >
                                    <Lock className="w-3 h-3" />
                                    <span>{t('messagingDisabledDeactivated')}</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const targetTeacher =
                                        childTeachers.find((tch) => tch.uid === a.teacherUid)?.uid ||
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
                                    {t('msgTeacherAbsence')}
                                  </button>
                                )
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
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
              {t('noLearningProgressYet')}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {childProgress.map((p) => (
                <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="flex justify-between items-start">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{p.courseTitle}</h3>
                      <div className="text-xs text-slate-500">{t('currentLessonLabel')} {p.currentLesson}</div>
                    </div>
                    <span className="text-lg font-bold font-mono text-[#1E40AF]">{p.overallPct}%</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-[#1E40AF]" style={{ width: `${p.overallPct}%` }} />
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-200">
                    <div>
                      <div className="text-slate-500">{t('lessonsCompleted')}</div>
                      <div className="font-mono font-bold">
                        {p.completedLessonsCount} / {p.totalLessonsCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">{t('memorizationSurah')}</div>
                      <div className="font-semibold">{p.memorizationSurah}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">{t('readingAccuracy')}</div>
                      <div className="font-mono font-bold">{p.readingAccuracyPct}%</div>
                    </div>
                    <div>
                      <div className="text-slate-500">{t('tajweedScore')}</div>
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
              <h2 className="text-base font-bold text-slate-900">{t('audioSabakHistoryTitle')}</h2>
              <p className="text-xs text-slate-500">{t('audioSabakHistoryDesc')}</p>
            </div>
            {childAudioSubmissions.length === 0 ? (
              <div className="p-8 text-xs text-slate-500">{t('noAudioSubsYet')}</div>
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
                    <AudioPlayer src={sub.studentAudioUrl} title={t('studentRecitationTitle')} knownDuration={sub.durationSeconds} />
                    {sub.teacherFeedback && (
                      <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
                        <strong>{t('teacherFeedbackLabel')}</strong> {sub.teacherFeedback}
                      </div>
                    )}
                    {sub.teacherFeedbackAudioUrl && (
                      <AudioPlayer src={sub.teacherFeedbackAudioUrl} title={t('teacherVoiceCorrection')} />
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
              <h2 className="text-base font-bold text-slate-900">{t('homeworkEvaluationsTitle')}</h2>
            </div>
            {childHomework.length === 0 ? (
              <div className="p-8 text-xs text-slate-500">{t('noHomeworkAssigned')}</div>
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
                            {hw.batchName} · {t('dueLabel')} <span className="font-mono">{hw.dueDate}</span> · {t('maxMarksLabel')} {hw.maxMarks}
                          </div>
                        </div>
                        <span className="font-mono uppercase font-semibold text-[#1E40AF]">
                          {sub ? sub.status : t('pendingSubmission')}
                        </span>
                      </div>
                      <p className="text-slate-700">{hw.instructions}</p>
                      {sub && (
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                          <div>
                            <strong>{t('submittedNotes')}:</strong> {sub.notes}
                          </div>
                          {sub.status === 'reviewed' && (
                            <div className="text-emerald-800 font-medium">
                              {t('marksLabel')}: {sub.marksObtained}/{hw.maxMarks} · {t('gradeLabel')}: {sub.grade} · {sub.teacherComment}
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
          {childOfficialMarksheets.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 bg-[#082B6B]/5">
                <h2 className="text-base font-bold text-[#082B6B]">{t('officialMarksheetsHeading')}</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {t('officialMarksheetsSubheading')}
                </p>
              </div>
              <div className="divide-y divide-slate-200">
                {childOfficialMarksheets.map((ms) => (
                  <div key={ms.id} className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-mono font-bold text-[#082B6B]">{ms.marksheetNumber}</div>
                      <div className="font-bold text-slate-900 text-sm">
                        {ms.studentName} · {ms.examinationName}
                      </div>
                      <div className="text-slate-600">
                        {ms.courseTitle} · {ms.subjects.length} {t('subjectCol')} · {t('marksLabel')}: {ms.overallObtainedMarks}/{ms.overallTotalMarks} ({ms.overallPercentage}%) · {t('gradeLabel')} <strong>{ms.overallGrade}</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPrintableDoc({ type: 'official_marksheet', marksheet: ms })}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0B4AA2] hover:bg-[#08367A] text-white rounded-lg cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{t('viewDownloadMarksheet')}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">{t('examResultsCertificatesTitle')}</h2>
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0B4AA2] hover:bg-[#08367A] text-white rounded-lg cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{t('downloadMarksheetPdf')}</span>
                </button>
              )}
            </div>
            {childExamResults.length === 0 ? (
              <div className="p-8 text-xs text-slate-500">{t('noExamResultsYet')}</div>
            ) : (
              <>
                <div className="lg:hidden divide-y divide-slate-200">
                  {childExamResults.map((r) => (
                    <div key={r.id} className="p-4 space-y-1.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900">{r.examTitle}</div>
                          <div className="text-slate-500">{r.subjectName}</div>
                        </div>
                        <div className="text-end font-mono shrink-0">
                          <div className="font-bold text-slate-900">
                            {r.marksObtained}/{r.maxMarks}
                          </div>
                          <div className="text-[11px] font-bold text-[#1E40AF]">{t('gradeLabel')} {r.grade}</div>
                        </div>
                      </div>
                      {r.remarks && <div className="text-slate-600">{r.remarks}</div>}
                    </div>
                  ))}
                </div>
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-start text-xs border-collapse">
                    <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="py-3 px-6">{t('examCol')}</th>
                        <th className="py-3 px-6">{t('subjectCol')}</th>
                        <th className="py-3 px-6 text-end">{t('marksLabel')}</th>
                        <th className="py-3 px-6 text-center">{t('gradeLabel')}</th>
                        <th className="py-3 px-6">{t('remarks')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {childExamResults.map((r) => (
                        <tr key={r.id}>
                          <td className="py-3 px-6 font-semibold">{r.examTitle}</td>
                          <td className="py-3 px-6">{r.subjectName}</td>
                          <td className="py-3 px-6 text-end font-mono tabular-nums">
                            {r.marksObtained}/{r.maxMarks}
                          </td>
                          <td className="py-3 px-6 text-center font-bold">{r.grade}</td>
                          <td className="py-3 px-6 text-slate-600">{r.remarks}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {childOfficialAwards.length > 0 && (
            <div className="bg-white border border-amber-300 rounded-xl p-6 space-y-3">
              <h3 className="text-sm font-bold text-[#082B6B]">{t('officialAwardsHeading')}</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {childOfficialAwards.map((aw) => (
                  <div
                    key={aw.id}
                    className="p-4 border border-amber-300 bg-amber-50/40 rounded-xl flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-xs font-mono text-amber-800">{aw.awardNumber}</div>
                      <div className="text-sm font-bold text-slate-900">{aw.awardTitle}</div>
                      <div className="text-xs text-slate-600">
                        {aw.verifiedMetricSource}: <strong>{aw.verifiedMetricValue}</strong> · {aw.awardDate}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPrintableDoc({ type: 'official_award', award: aw })}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0B4AA2] hover:bg-[#08367A] text-white rounded-lg cursor-pointer shrink-0"
                    >
                      <Award className="w-3.5 h-3.5" />
                      <span>{t('awardPdfBtn')}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {childCertificates.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">{t('earnedCertificatesHeading')}</h3>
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
                        {t('gradeLabel')} {cert.grade} · {cert.completionDate}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPrintableDoc({ type: 'certificate', cert })}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0B4AA2] hover:bg-[#08367A] text-white rounded-lg cursor-pointer"
                    >
                      <Award className="w-3.5 h-3.5" />
                      <span>{t('downloadAwardPdf')}</span>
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
                <h2 className="text-base font-bold text-slate-900">{t('comprehensiveTeacherReport')}</h2>
                <p className="text-xs text-slate-500">
                  {t('comprehensiveReportSubheading')}
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadChildReportCsv}
                disabled={!selectedChild}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1E40AF] text-white rounded-lg disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t('downloadCsvReport')}</span>
              </button>
            </div>

            {selectedChild && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">{t('attendanceRate')}</div>
                  <div className="text-xl font-bold font-mono text-[#1E40AF]">{attendancePct}%</div>
                </div>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">{t('approvedAudioSabaks')}</div>
                  <div className="text-xl font-bold font-mono text-emerald-700">
                    {childAudioSubmissions.filter((a) => a.status === 'approved').length}
                  </div>
                </div>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">{t('gradedHomework')}</div>
                  <div className="text-xl font-bold font-mono text-slate-900">
                    {childHwSubmissions.filter((h) => h.status === 'reviewed').length}
                  </div>
                </div>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">{t('teacherRemarksTitle')}</div>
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
              <h2 className="text-base font-bold text-slate-900">{t('teacherAppreciationWarnings')}</h2>
            </div>
            {childRemarks.length === 0 ? (
              <div className="p-8 text-xs text-slate-500">{t('noRemarksYet')}</div>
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
                    {t('closeZoomStage')}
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
                  {t('activeUpcomingLiveClasses')} ({upcomingSessions.length})
                </h2>
                <p className="text-xs text-slate-500">
                  {t('scheduledZoomTimetableDesc')}
                </p>
              </div>
              {upcomingSessions.length === 0 && childTimetable.length === 0 ? (
                <div className="p-8 text-xs text-slate-500">
                  {t('noUpcomingScheduledYet')}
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
                          {s.batchName} · {s.teacherName} · {s.scheduledDate} · {s.scheduledTime} ({s.durationMinutes}m)
                        </div>
                        {s.instructions && (
                          <div className="text-slate-500">{s.instructions}</div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="text-end font-mono">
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
                          <span>{s.status === 'live' ? t('joinLiveParentView') : t('openZoomStage')}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                  {childTimetable.map((tt) => (
                    <div key={tt.id} className="p-5 flex flex-wrap items-center justify-between gap-3 text-xs bg-slate-50/50">
                      <div>
                        <div className="font-bold text-slate-900">
                          {tt.dayOfWeek} · {tt.subjectName}
                        </div>
                        <div className="text-slate-600">
                          {tt.batchName} · {tt.teacherName}
                        </div>
                      </div>
                      <div className="font-mono text-slate-700">
                        {tt.startTime} – {tt.endTime}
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
                    {t('completedClassRecordings')} ({completedSessions.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    {t('completedClassRecordingsDesc')}
                  </p>
                </div>
                {recordingSyncNotice && (
                  <span className="text-xs font-medium text-[#1E40AF]">{recordingSyncNotice}</span>
                )}
              </div>
              {completedSessions.length === 0 ? (
                <div className="p-6 text-xs text-slate-500">{t('noCompletedLiveYet')}</div>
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
                            <strong className="uppercase text-slate-800">{recStatus}</strong>
                            {selectedChild ? ` · ${childJoined ? '✓' : '—'}` : ''}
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
                              {t('watchCloudRecording')}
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
                            <span>{recordingSyncId === s.id ? t('checkingRecording') : t('checkRecordingBtn')}</span>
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
            <h2 className="text-base font-bold text-slate-900">{t('recordedLessonsLibraryTitle')}</h2>
            <input
              type="text"
              value={videoSearch}
              onChange={(e) => setVideoSearch(e.target.value)}
              placeholder={t('filterVideosPlaceholder')}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg w-64"
            />
          </div>
          {childRecordedLessons.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-xs text-slate-500">
              {t('noRecordedVideosCourseYet')}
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
                <div className="text-xs text-slate-500">{t('totalInvoicedLabel')}</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  ₹{scopedInvoiced.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">{t('totalPaidLabel')}</div>
                <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                  ₹{scopedPaid.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">{t('outstandingDueLabel')}</div>
                <div className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-0.5">
                  ₹{scopedDue.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-xs text-slate-500">{t('pendingInvoicesLabel')}</div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#1E40AF] mt-0.5">
                  {scopedPendingCount}
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {t('feeInvoicesHeading')}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {t('feeInvoicesDesc')}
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
                        {t('selectedChildBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setFeeScopeFilter('all')}
                        className={`px-3 py-1.5 font-medium cursor-pointer border-s border-slate-200 ${
                          feeScopeFilter === 'all'
                            ? 'bg-[#1E40AF] text-white'
                            : 'bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {t('allChildrenBtn')} ({feeRecords.length})
                      </button>
                    </div>
                  )}
                  <div className="inline-flex flex-wrap border border-slate-200 rounded-lg overflow-hidden text-xs">
                    {(['all', 'pending', 'overdue', 'paid', 'verified', 'rejected', 'refunded'] as const).map((statusOpt, idx) => {
                      const statusLabel =
                        statusOpt === 'all'
                          ? t('filterAll')
                          : statusOpt === 'pending'
                            ? t('feeStatusPending')
                            : statusOpt === 'overdue'
                              ? t('feeStatusOverdue')
                              : statusOpt === 'paid'
                                ? t('feeStatusPaid')
                                : statusOpt === 'verified'
                                  ? t('feeStatusVerified')
                                  : statusOpt === 'rejected'
                                    ? t('feeStatusRejected')
                                    : t('feeStatusRefunded');
                      return (
                        <button
                          key={statusOpt}
                          type="button"
                          onClick={() => setFeeStatusFilter(statusOpt)}
                          className={`px-3 py-1.5 font-medium cursor-pointer ${
                            idx > 0 ? 'border-s border-slate-200 ' : ''
                          }${
                            feeStatusFilter === statusOpt
                              ? 'bg-slate-900 text-white'
                              : 'bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {statusLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {displayedFees.length === 0 ? (
                <div className="p-8 text-xs text-slate-500">
                  {feeRecords.length === 0
                    ? t('noFeeInvoicesIssued')
                    : t('noMatchingFeeInvoices')}
                </div>
              ) : (
                <>
                  <div className="lg:hidden divide-y divide-slate-200">
                    {displayedFees.map((fee) => {
                      const effectiveStatus = computeEffectiveFeeStatus(fee, feeSettings.gracePeriodDays);
                      const balance = Math.max(0, fee.totalAmountInr - (fee.paidAmountInr || 0));
                      const settled = isFeeSettledStatus(effectiveStatus);
                      return (
                        <div key={fee.id} className="p-4 space-y-2.5 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900">{fee.studentName}</div>
                              <div className="text-slate-700">
                                {fee.billingMonth} (<span className="uppercase">{fee.feeType}</span>)
                              </div>
                              <div className="text-[11px] text-slate-500">{fee.courseTitle}</div>
                              <div className="text-[11px] font-mono text-slate-500">{t('dueLabel')} {fee.dueDate}</div>
                            </div>
                            <div className="text-end shrink-0">
                              <div className="font-mono font-bold text-slate-900">
                                ₹{fee.totalAmountInr.toLocaleString('en-IN')}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500">
                                {settled ? t('feeStatusPaid') : `${t('dueLabel')} ₹${balance.toLocaleString('en-IN')}`}
                              </div>
                              <span className="inline-block mt-1 px-2 py-0.5 text-[10px] font-semibold uppercase border rounded bg-slate-50 border-slate-200 text-slate-800">
                                {getFeeStatusLabel(effectiveStatus)}
                              </span>
                            </div>
                          </div>
                          {(fee.transactionId || fee.upiTransactionRef || fee.razorpayPaymentId) && (
                            <div className="text-[11px] font-mono text-slate-500 break-all">
                              Txn: {fee.transactionId || fee.upiTransactionRef || fee.razorpayPaymentId}
                            </div>
                          )}
                          <div className="flex flex-wrap gap-2 pt-1">
                            {!settled && effectiveStatus !== 'refunded' && balance > 0 && (
                              <button
                                type="button"
                                onClick={() => setPayingFee(fee)}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#1E40AF] hover:bg-[#1D4ED8] text-white rounded-lg cursor-pointer"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                <span>{effectiveStatus === 'rejected' ? t('retryPaymentBtn') : t('payQrBtn')}</span>
                              </button>
                            )}
                            {(fee.paidAmountInr || 0) > 0 && effectiveStatus !== 'rejected' && (
                              <button
                                type="button"
                                onClick={() => setPrintableDoc({ type: 'receipt', fee })}
                                className="flex-1 px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                              >
                                {t('downloadReceiptPdf')}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="hidden lg:block overflow-x-auto">
                    <table className="w-full text-start text-xs border-collapse">
                      <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="py-3 px-6">{t('studentCol')}</th>
                          <th className="py-3 px-6">{t('invoiceCourseCol')}</th>
                          <th className="py-3 px-6">{t('chargesBreakdownCol')}</th>
                          <th className="py-3 px-6">{t('dueDateCol')}</th>
                          <th className="py-3 px-6 text-end">{t('totalBalanceCol')}</th>
                          <th className="py-3 px-6">{t('status')}</th>
                          <th className="py-3 px-6 text-end">{t('actionCol')}</th>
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
                              <td className="py-3.5 px-6 text-end font-mono tabular-nums">
                                <div className="font-bold text-slate-900">
                                  ₹{fee.totalAmountInr.toLocaleString('en-IN')}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {settled
                                    ? `${t('feeStatusPaid')}: ₹${(fee.paidAmountInr || 0).toLocaleString('en-IN')}`
                                    : effectiveStatus === 'refunded'
                                      ? t('feeStatusRefunded')
                                      : `${t('dueLabel')} ₹${balance.toLocaleString('en-IN')}`}
                                </div>
                              </td>
                              <td className="py-3.5 px-6">
                                <span
                                  className={`inline-block px-2 py-0.5 text-[11px] font-semibold uppercase border rounded-md ${statusStyles}`}
                                >
                                  {getFeeStatusLabel(effectiveStatus)}
                                </span>
                              </td>
                              <td className="py-3.5 px-6 text-end whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  {!settled && effectiveStatus !== 'refunded' && balance > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => setPayingFee(fee)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1E40AF] hover:bg-[#1D4ED8] text-white rounded-lg cursor-pointer"
                                    >
                                      <QrCode className="w-3.5 h-3.5" />
                                      <span>{effectiveStatus === 'rejected' ? t('retryPaymentBtn') : t('payQrBtn')}</span>
                                    </button>
                                  )}
                                  {(fee.paidAmountInr || 0) > 0 && effectiveStatus !== 'rejected' && (
                                    <button
                                      type="button"
                                      onClick={() => setPrintableDoc({ type: 'receipt', fee })}
                                      className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                                    >
                                      {t('downloadReceiptPdf')}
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
                </>
              )}
            </div>
          </div>
        );
      })()}

      {activeTab === 'payment-history' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">{t('completedPaymentHistoryTitle')}</h2>
              <p className="text-xs text-slate-500">
                {t('completedPaymentHistoryDesc')}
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
              <span>{t('exportCsvBtn')}</span>
            </button>
          </div>
          {feeRecords.filter((f) => (f.paidAmountInr || 0) > 0).length === 0 ? (
            <div className="p-8 text-xs text-slate-500">{t('noPaymentsCompletedYet')}</div>
          ) : (
            <>
              <div className="lg:hidden divide-y divide-slate-200">
                {feeRecords
                  .filter((f) => (f.paidAmountInr || 0) > 0)
                  .map((fee) => {
                    const paidMs = getDocTimestampMs(fee.paidAt || fee.verifiedAt || fee.updatedAt);
                    const paidDateStr = paidMs ? new Date(paidMs).toLocaleDateString('en-IN') : fee.dueDate;
                    const txnId = fee.transactionId || fee.upiTransactionRef || fee.razorpayPaymentId || '';
                    return (
                      <div key={fee.id} className="p-4 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-mono font-semibold text-slate-900 break-all">
                              {fee.receiptNumber || fee.id}
                            </div>
                            <div className="font-bold text-slate-800">{fee.studentName}</div>
                            <div className="text-slate-600">
                              {fee.billingMonth} ({fee.feeType}) · {paidDateStr}
                            </div>
                          </div>
                          <div className="text-end shrink-0">
                            <div className="font-mono font-bold text-emerald-700">
                              ₹{fee.paidAmountInr.toLocaleString('en-IN')}
                            </div>
                            <div className="text-[10px] uppercase font-medium text-slate-600">
                              {getFeeStatusLabel(fee.status)}
                            </div>
                          </div>
                        </div>
                        {txnId && <div className="font-mono text-[11px] text-slate-500 break-all">{txnId}</div>}
                        <button
                          type="button"
                          onClick={() => setPrintableDoc({ type: 'receipt', fee })}
                          className="w-full px-3 py-2 text-xs font-medium bg-[#1E40AF] hover:bg-[#1D4ED8] text-white rounded-lg cursor-pointer"
                        >
                          {t('downloadPdf')}
                        </button>
                      </div>
                    );
                  })}
              </div>
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-start text-xs border-collapse">
                  <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-3 px-6">{t('receiptNumCol')}</th>
                      <th className="py-3 px-6">{t('studentCol')}</th>
                      <th className="py-3 px-6">{t('billingPeriodCol')}</th>
                      <th className="py-3 px-6">{t('paymentDateCol')}</th>
                      <th className="py-3 px-6">{t('methodTxnCol')}</th>
                      <th className="py-3 px-6 text-end">{t('amountPaidCol')}</th>
                      <th className="py-3 px-6 text-end">{t('receiptCol')}</th>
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
                            <td className="py-3 px-6 text-end font-mono font-bold tabular-nums text-emerald-700">
                              ₹{fee.paidAmountInr.toLocaleString('en-IN')}
                            </td>
                            <td className="py-3 px-6 text-end">
                              <button
                                type="button"
                                onClick={() => setPrintableDoc({ type: 'receipt', fee })}
                                className="px-3 py-1.5 text-xs font-medium bg-[#1E40AF] hover:bg-[#1D4ED8] text-white rounded-lg cursor-pointer"
                              >
                                {t('downloadPdf')}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </>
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
              <h3 className="text-sm font-bold text-slate-900">{t('recentAnnouncements')}</h3>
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
        const ptThreads = tickets.filter((tk) => tk.category === 'parent_teacher_message');
        const activeTeacherOpt =
          childTeachers.find((tch) => tch.uid === msgRecipientUid) || childTeachers[0] || null;

        return (
          <div className="space-y-6">
            {renderChildSwitcherBanner()}

            {policy.allowParentMessagingTeachers ? (
              <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4 text-xs">
                <div>
                  <h2 className="text-base font-bold text-slate-900">{t('messageTeacherHeading')}</h2>
                  <p className="text-slate-500 mt-0.5">
                    {t('messageTeacherSubheading')}
                  </p>
                </div>

                {selectedChildDeactivated && (
                  <div className="p-3.5 bg-red-50 border-2 border-red-300 rounded-xl flex items-start gap-2.5 text-red-900">
                    <Lock className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">{t('messagingDisabledLocked')}</div>
                      <p className="text-red-800 mt-0.5 leading-relaxed">
                        {t('accountDeactivatedDesc')}
                      </p>
                    </div>
                  </div>
                )}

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
                    if (selectedChildDeactivated) {
                      setMsgError(t('messagingDisabledLocked'));
                      return;
                    }
                    setMsgError('');
                    setMsgFeedback('');
                    const recipient = activeTeacherOpt;
                    if (!recipient) {
                      setMsgError(t('noTeacherAssignedYet'));
                      return;
                    }
                    setSendingTeacherMsg(true);
                    try {
                      await sendSupportMessageWithAttachment({
                        sender: parent,
                        recipientUid: recipient.uid,
                        recipientName: recipient.name,
                        studentUid: selectedChild?.uid,
                        studentName: selectedChild?.displayName,
                        subject: msgSubject.trim(),
                        category: 'parent_teacher_message',
                        messageType: msgType,
                        message: msgBody.trim(),
                        attachmentFile: msgAttachmentFile,
                      });
                      setMsgSubject('');
                      setMsgBody('');
                      setMsgAttachmentFile(null);
                      setMsgFeedback(`${t('messageSentSuccess')} (${recipient.name})`);
                    } catch (err) {
                      setMsgError(err instanceof Error ? err.message : 'Unable to send message.');
                    } finally {
                      setSendingTeacherMsg(false);
                    }
                  }}
                  className="grid grid-cols-1 md:grid-cols-2 gap-3"
                >
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">{t('teacherRecipientLabel')}</label>
                    <select
                      value={activeTeacherOpt?.uid || ''}
                      disabled={selectedChildDeactivated}
                      onChange={(e) => setMsgRecipientUid(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:opacity-60"
                    >
                      {childTeachers.length === 0 ? (
                        <option value="">{t('noTeacherAssignedYet')}</option>
                      ) : (
                        childTeachers.map((tch) => (
                          <option key={tch.uid} value={tch.uid}>{tch.name}</option>
                        ))
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">{t('messageCategoryLabel')}</label>
                    <select
                      value={msgType}
                      disabled={selectedChildDeactivated}
                      onChange={(e) => setMsgType(e.target.value as ParentTeacherMessageType)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:opacity-60"
                    >
                      <option value="general">{t('catGeneralInquiry')}</option>
                      <option value="absence_notice">{t('catAbsenceNotice')}</option>
                      <option value="progress_report">{t('catLearningProgress')}</option>
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block font-medium text-slate-700 mb-1">{t('subjectFieldLabel')}</label>
                    <input
                      type="text"
                      required
                      disabled={selectedChildDeactivated}
                      placeholder={t('writeSubjectPlaceholder')}
                      value={msgSubject}
                      onChange={(e) => setMsgSubject(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-100 disabled:opacity-60"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block font-medium text-slate-700 mb-1">{t('messageFieldLabel')}</label>
                    <textarea
                      rows={3}
                      required
                      disabled={selectedChildDeactivated}
                      placeholder={t('writeTeacherNotePlaceholder')}
                      value={msgBody}
                      onChange={(e) => setMsgBody(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-100 disabled:opacity-60"
                    />
                  </div>
                  <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer text-slate-700">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>{msgAttachmentFile ? msgAttachmentFile.name : t('attachFile')}</span>
                      <input
                        type="file"
                        disabled={selectedChildDeactivated}
                        onChange={(e) => setMsgAttachmentFile(e.target.files?.[0] || null)}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={selectedChildDeactivated || sendingTeacherMsg || childTeachers.length === 0}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 font-semibold bg-[#1E40AF] text-white rounded-lg hover:bg-[#1D4ED8] disabled:bg-slate-400 disabled:opacity-70 cursor-pointer disabled:cursor-not-allowed"
                    >
                      {selectedChildDeactivated && <Lock className="w-3.5 h-3.5" />}
                      <span>
                        {selectedChildDeactivated
                          ? t('messagingLockedBtn')
                          : sendingTeacherMsg
                            ? t('sending')
                            : t('sendMessageToTeacherBtn')}
                      </span>
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <div className="bg-white border border-amber-200 rounded-xl p-6 text-xs text-amber-900">
                {t('messagingRestrictedPolicy')}
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200">
                <h3 className="text-sm font-bold text-slate-900">
                  {t('conversationThreadsTitle')} ({ptThreads.length})
                </h3>
                <p className="text-xs text-slate-500">
                  {t('conversationsDesc')}
                </p>
              </div>
              {ptThreads.length === 0 ? (
                <div className="p-8 text-xs text-slate-500">{t('noConversationsYet')}</div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {ptThreads.map((thread) => {
                    const threadChild = thread.studentUid
                      ? childrenList.find((c) => c.uid === thread.studentUid) || null
                      : selectedChild;
                    const threadLocked = Boolean(
                      (threadChild && isChildDeactivatedByAdmin(threadChild, null)) ||
                        (selectedChildDeactivated && (!thread.studentUid || thread.studentUid === selectedChild?.uid))
                    );
                    return (
                      <div key={thread.id} className="p-5 space-y-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-slate-900 text-sm">{thread.subject}</div>
                            <div className="text-slate-500">
                              {t('fromLabel')} <strong>{thread.senderName}</strong> ({thread.senderRole.replace(/_/g, ' ')})
                              {thread.recipientName ? ` → ${thread.recipientName}` : ''}
                              {thread.studentName ? ` · ${t('studentCol')}: ${thread.studentName}` : ''}
                              {thread.messageType ? ` · ${thread.messageType.replace(/_/g, ' ')}` : ''}
                            </div>
                          </div>
                          <span className="font-mono uppercase font-semibold text-[#1E40AF]">{thread.status}</span>
                        </div>
                        <p className="text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
                          {thread.message}
                        </p>
                        {thread.attachmentUrl && (
                          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-2 rounded-lg">
                            <Paperclip className="w-3.5 h-3.5 text-[#1E40AF]" />
                            <a
                              href={thread.attachmentUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-[#1E40AF] hover:underline"
                            >
                              {thread.attachmentName || t('viewAttachment')}
                            </a>
                          </div>
                        )}
                        {thread.replyText && (
                          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-emerald-950">
                            <strong>{t('reply')}:</strong> {thread.replyText}
                          </div>
                        )}
                        {thread.senderUid !== parent.uid && !thread.replyText && (
                          threadLocked ? (
                            <div className="flex items-center gap-2 p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-800 text-[11px] font-medium">
                              <Lock className="w-3.5 h-3.5 shrink-0" />
                              <span>{t('repliesDisabledDeactivated')}</span>
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              <input
                                type="text"
                                placeholder={t('writeReplyPlaceholder')}
                                value={replyMap[thread.id] || ''}
                                onChange={(e) => setReplyMap((prev) => ({ ...prev, [thread.id]: e.target.value }))}
                                className="w-full sm:flex-1 sm:min-w-[200px] px-3 py-2 border border-slate-200 rounded-lg"
                              />
                              <button
                                type="button"
                                disabled={replyBusyId === thread.id}
                                onClick={async () => {
                                  const txt = (replyMap[thread.id] || '').trim();
                                  if (!txt) return;
                                  setReplyBusyId(thread.id);
                                  setMsgError('');
                                  try {
                                    await replySupportThread({ ticket: thread, replier: parent, replyText: txt });
                                    setReplyMap((prev) => ({ ...prev, [thread.id]: '' }));
                                  } catch (err) {
                                    setMsgError(err instanceof Error ? err.message : 'Unable to send reply.');
                                  } finally {
                                    setReplyBusyId(null);
                                  }
                                }}
                                className="px-4 py-2 bg-[#1E40AF] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                              >
                                {t('reply')}
                              </button>
                            </div>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {activeTab === 'support' && (
        <SupportDeskPanel
          title={t('academySupportTitle')}
          defaultCategory="support"
          tickets={tickets.filter((tk) => tk.category === 'support')}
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
              <h2 className="text-base font-bold text-slate-900">{t('libraryTitle')}</h2>
              <p className="text-xs text-slate-500">{t('librarySubheading')}</p>
            </div>
            <input
              type="search"
              value={libSearch}
              onChange={(e) => setLibSearch(e.target.value)}
              placeholder={t('searchBooksPlaceholder')}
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
                      <span>{t('readPrintPdf')}</span>
                    </button>
                    {isSafeAcademyUrl(res.fileUrl) && (
                      <a
                        href={res.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{t('downloadPdf')}</span>
                      </a>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {printableDoc && (
        <PrintableDocumentModal
          doc={printableDoc}
          branding={academyBranding}
          onClose={() => setPrintableDoc(null)}
        />
      )}
      {readingBook && (
        <BookReaderModal book={readingBook} onClose={() => setReadingBook(null)} />
      )}
    </PortalShell>
  );
}
