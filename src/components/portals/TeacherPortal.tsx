import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Bell,
  BookMarked,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Download,
  Edit2,
  Film,
  FileSpreadsheet,
  GraduationCap,
  Headphones,
  LayoutDashboard,
  MessageSquare,
  MessageSquareHeart,
  Mic,
  Paperclip,
  PenTool,
  RefreshCw,
  Settings,
  Trash2,
  TrendingUp,
  Upload,
  User as UserIcon,
  Users,
  Video,
  XCircle,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../../firebase';
import {
  attachSessionRecording,
  cancelLiveClassSession,
  createZoomLiveSession,
  deleteAudioLessonPermanently,
  deleteRecordedLessonPermanently,
  deleteSessionRecordingPermanently,
  deleteSupportAttachmentPermanently,
  deleteSupportMessagePermanently,
  downloadCsvReport,
  editLiveClassSession,
  endZoomLiveSession,
  formatSessionDateTime,
  gradeHomeworkSubmission,
  isPlaceholderZoomMeetingId,
  isSafeAcademyUrl,
  markAllNotificationsRead,
  markBatchAttendance,
  notifyBatchLiveClassStarted,
  recordLoginActivity,
  registerLiveSessionForSmsReminder,
  removeTeacherSignatureAsset,
  repairLiveSessionRoom,
  replySupportThread,
  resolveSessionTargetRecipients,
  reviewAudioSubmission,
  sanitizeId,
  sendInAppNotification,
  sendManualClassSmsReminder,
  sendSupportMessageWithAttachment,
  subscribeAcademyBranding,
  subscribeCollectionAll,
  subscribeGradeConfiguration,
  subscribeOfficialMarksheets,
  subscribeWhere,
  syncZoomSessionRecordings,
  toggleSessionRecordingPublished,
  uploadAcademyFile,
  uploadAudioBlob,
  uploadSessionRecordingBlob,
  uploadTeacherSignatureAsset,
} from '../../services/madrasaService';
import {
  AcademyBrandingSettings,
  AttendanceRecord,
  AttendanceStatus,
  AudioLesson,
  AudioSubmission,
  DEFAULT_ACADEMY_BRANDING,
  DEFAULT_GRADE_CONFIGURATION,
  ExamResult,
  FeeRecord,
  GradeConfiguration,
  HomeworkAssignment,
  HomeworkSubmission,
  INITIAL_LIBRARY_RESOURCES,
  LibraryResource,
  LoginActivityEntry,
  MadrasaBatch,
  MadrasaCourse,
  MadrasaExam,
  MadrasaLiveSession,
  MadrasaNotification,
  MadrasaSubject,
  MadrasaUser,
  OfficialMarksheet,
  ParentTeacherMessageType,
  RecordedLesson,
  StudentProgressRecord,
  SupportMessage,
  TeacherRemark,
  TimetableEntry,
  getFeeStatusLabel,
  isFeeSettledStatus,
  isStudentAccountDeactivated,
} from '../../types/madrasa';
import { AudioPlayer, AudioRecorder } from '../AudioPlayer';
import { BookReaderModal } from '../BookReaderModal';
import { PWAInstallBanner } from '../PWAInstallBanner';
import { HeroCurvedGoldWave, TeacherHeroArtwork } from '../PortalArtwork';
import { NavGroup, PortalShell } from '../PortalShell';
import { PrintableDocPayload, PrintableDocumentModal } from '../PrintableDocumentModal';
import { RecordedLecturePlayer } from '../RecordedLecturePlayer';
import { NotificationsPanel, ProfileSettingsPanel } from '../SharedAccountPanels';
import { ZoomLiveClassroom } from '../ZoomLiveClassroom';
import { useLanguage } from '../../i18n/LanguageContext';
import { MarksheetManager } from '../admin/MarksheetManager';

interface TeacherPortalProps {
  teacher: MadrasaUser;
  firebaseUser: User;
  courses: MadrasaCourse[];
  onSignOut: () => void;
}

export function TeacherPortal({ teacher, firebaseUser, courses, onSignOut }: TeacherPortalProps) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState('dashboard');

  const [batches, setBatches] = useState<MadrasaBatch[]>([]);
  const [assignedStudents, setAssignedStudents] = useState<MadrasaUser[]>([]);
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
  const [remarks, setRemarks] = useState<TeacherRemark[]>([]);
  const [notifications, setNotifications] = useState<MadrasaNotification[]>([]);
  const [messagesReceived, setMessagesReceived] = useState<SupportMessage[]>([]);
  const [messagesSent, setMessagesSent] = useState<SupportMessage[]>([]);
  const [loginActivity, setLoginActivity] = useState<LoginActivityEntry[]>([]);
  const [timetables, setTimetables] = useState<TimetableEntry[]>([]);
  const [feeRecords, setFeeRecords] = useState<FeeRecord[]>([]);
  const [library, setLibrary] = useState<LibraryResource[]>([]);
  const [subjects, setSubjects] = useState<MadrasaSubject[]>([]);
  const [officialMarksheets, setOfficialMarksheets] = useState<OfficialMarksheet[]>([]);
  const [gradeConfig, setGradeConfig] = useState<GradeConfiguration>(DEFAULT_GRADE_CONFIGURATION);
  const [academyBranding, setAcademyBranding] = useState<AcademyBrandingSettings>(DEFAULT_ACADEMY_BRANDING);
  const [printableDoc, setPrintableDoc] = useState<PrintableDocPayload | null>(null);
  const [uploadingSignature, setUploadingSignature] = useState(false);
  const [readingBook, setReadingBook] = useState<LibraryResource | null>(null);
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');

  const patchedSessionIdsRef = useRef<Set<string>>(new Set());
  const smsSyncedSigRef = useRef<string>('');
  const isSandboxPreview = teacher.displayName.endsWith(' (Preview)');
  const [zoomApiConfigured, setZoomApiConfigured] = useState<boolean>(false);
  const [smsGatewayReady, setSmsGatewayReady] = useState<boolean | null>(null);
  const [smsProviderName, setSmsProviderName] = useState<string>('none');
  const [sendingSmsSessionId, setSendingSmsSessionId] = useState<string | null>(null);

  // Live Class Schedule Form
  const [sessionBatchId, setSessionBatchId] = useState('');
  const [sessionSubjectName, setSessionSubjectName] = useState('');
  const [sessionTitle, setSessionTitle] = useState('');
  const [sessionInstructions, setSessionInstructions] = useState('');
  const [sessionDate, setSessionDate] = useState(new Date().toISOString().slice(0, 10));
  const [sessionTime, setSessionTime] = useState('18:00');
  const [sessionDuration, setSessionDuration] = useState(45);
  const [sessionTargetMode, setSessionTargetMode] = useState<'batch' | 'selected'>('batch');
  const [sessionTargetStudentUids, setSessionTargetStudentUids] = useState<string[]>([]);
  const [sessionMeetingUrl, setSessionMeetingUrl] = useState('');
  const [sessionPasscode, setSessionPasscode] = useState('');
  const [useZoomApiCreate, setUseZoomApiCreate] = useState(true);
  const [reuseBatchRoom, setReuseBatchRoom] = useState(false);
  const [creatingSession, setCreatingSession] = useState(false);
  const [editingSession, setEditingSession] = useState<MadrasaLiveSession | null>(null);
  const [activeZoomSession, setActiveZoomSession] = useState<MadrasaLiveSession | null>(null);
  const [previewRecordingSession, setPreviewRecordingSession] = useState<MadrasaLiveSession | null>(null);
  const [startingBatchId, setStartingBatchId] = useState<string | null>(null);
  const [endingSessionId, setEndingSessionId] = useState<string | null>(null);
  const [cancellingSessionId, setCancellingSessionId] = useState<string | null>(null);
  const [syncingRecordingId, setSyncingRecordingId] = useState<string | null>(null);
  const [uploadingSessionRecId, setUploadingSessionRecId] = useState<string | null>(null);
  const [uploadingSessionRecProgress, setUploadingSessionRecProgress] = useState(0);
  const [togglingRecPublishId, setTogglingRecPublishId] = useState<string | null>(null);
  const [smsBannerDismissed, setSmsBannerDismissed] = useState(() => {
    try {
      return localStorage.getItem('dqa_hide_sms_warning') === '1';
    } catch {
      return false;
    }
  });
  const [sessionRecordingMap, setSessionRecordingMap] = useState<Record<string, string>>({});
  const [sessionDurationMap, setSessionDurationMap] = useState<Record<string, number>>({});
  const [studentBatchFilter, setStudentBatchFilter] = useState('all');

  // Audio Lesson Upload Form
  const [audioCourseId, setAudioCourseId] = useState(courses[0]?.id || 'noorani-qaida-foundation');
  const [audioBatchId, setAudioBatchId] = useState('');
  const [audioLessonTitle, setAudioLessonTitle] = useState('');
  const [audioSurah, setAudioSurah] = useState('');
  const [audioDesc, setAudioDesc] = useState('');
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioFileKey, setAudioFileKey] = useState(0);
  const [audioLessonBlob, setAudioLessonBlob] = useState<{ blob: Blob; duration: number } | null>(null);
  const [uploadingAudio, setUploadingAudio] = useState(false);

  // Recorded Video Lesson Form
  const [vidCourseId, setVidCourseId] = useState(courses[0]?.id || 'noorani-qaida-foundation');
  const [vidChapter, setVidChapter] = useState('Chapter 1');
  const [vidTitle, setVidTitle] = useState('');
  const [vidDesc, setVidDesc] = useState('');
  const [vidUrl, setVidUrl] = useState('');
  const [vidFile, setVidFile] = useState<File | null>(null);
  const [vidFileKey, setVidFileKey] = useState(0);
  const [vidDuration, setVidDuration] = useState(25);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [vidUploadProgress, setVidUploadProgress] = useState(0);

  // Audio Review State
  const [reviewFeedbackMap, setReviewFeedbackMap] = useState<Record<string, string>>({});
  const [reviewScoreMap, setReviewScoreMap] = useState<Record<string, number>>({});
  const [voiceFeedbackMap, setVoiceFeedbackMap] = useState<Record<string, Blob>>({});
  const [reviewingSubId, setReviewingSubId] = useState<string | null>(null);
  const [audioSubFilter, setAudioSubFilter] = useState<'all' | 'pending_review'>('all');

  // Homework Creation & Grading State
  const [hwBatchId, setHwBatchId] = useState('');
  const [hwTitle, setHwTitle] = useState('');
  const [hwInstructions, setHwInstructions] = useState('');
  const [hwDueDate, setHwDueDate] = useState(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
  const [hwMaxMarks, setHwMaxMarks] = useState(20);
  const [hwFile, setHwFile] = useState<File | null>(null);
  const [hwFileKey, setHwFileKey] = useState(0);
  const [gradingHwSubId, setGradingHwSubId] = useState<string | null>(null);
  const [hwMarksMap, setHwMarksMap] = useState<Record<string, number>>({});
  const [hwCommentMap, setHwCommentMap] = useState<Record<string, string>>({});

  // Library Upload State
  const [libTitle, setLibTitle] = useState('');
  const [libAuthor, setLibAuthor] = useState(teacher.displayName);
  const [libCourseId, setLibCourseId] = useState(courses[0]?.id || 'noorani-qaida-foundation');
  const [libFile, setLibFile] = useState<File | null>(null);
  const [libFileKey, setLibFileKey] = useState(0);
  const [uploadingLib, setUploadingLib] = useState(false);
  const [libSearch, setLibSearch] = useState('');

  // Attendance Marking & Reporting State
  const [attBatchId, setAttBatchId] = useState('');
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [attStatusMap, setAttStatusMap] = useState<Record<string, AttendanceStatus>>({});
  const [attSavedMsg, setAttSavedMsg] = useState('');
  const [attReportPeriod, setAttReportPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  // Progress & Exams & Remarks
  const [progStudentUid, setProgStudentUid] = useState('');
  const [progLesson, setProgLesson] = useState('');
  const [progCompleted, setProgCompleted] = useState(1);
  const [progSurah, setProgSurah] = useState('Al-Fatihah');
  const [progAccuracy, setProgAccuracy] = useState(88);
  const [progTajweed, setProgTajweed] = useState(85);
  const [progNotes, setProgNotes] = useState('');

  const [examBatchId, setExamBatchId] = useState('');
  const [examTitle, setExamTitle] = useState('');
  const [examSubject, setExamSubject] = useState('Tajweed & Nazra');
  const [examDate, setExamDate] = useState(new Date().toISOString().slice(0, 10));
  const [examMaxMarks, setExamMaxMarks] = useState(100);
  const [resExamId, setResExamId] = useState('');
  const [resStudentUid, setResStudentUid] = useState('');
  const [resMarks, setResMarks] = useState(85);
  const [resRemarks, setResRemarks] = useState('');

  const [remStudentUid, setRemStudentUid] = useState('');
  const [remType, setRemType] = useState<'appreciation' | 'warning' | 'guidance'>('appreciation');
  const [remTitle, setRemTitle] = useState('');
  const [remReason, setRemReason] = useState('');

  // Parent Communication State
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});
  const [replyBusyId, setReplyBusyId] = useState<string | null>(null);
  const [msgStudentUid, setMsgStudentUid] = useState('');
  const [msgParentUid, setMsgParentUid] = useState('');
  const [msgType, setMsgType] = useState<ParentTeacherMessageType>('progress_report');
  const [msgSubject, setMsgSubject] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [msgAttachmentFile, setMsgAttachmentFile] = useState<File | null>(null);
  const [sendingMsg, setSendingMsg] = useState(false);

  const parentMessages = useMemo(() => {
    const byId = new Map<string, SupportMessage>();
    for (const m of messagesReceived) byId.set(m.id, m);
    for (const m of messagesSent) byId.set(m.id, m);
    return Array.from(byId.values()).sort((a, b) => {
      const aOpen = a.status === 'open' ? 0 : 1;
      const bOpen = b.status === 'open' ? 0 : 1;
      return aOpen - bOpen;
    });
  }, [messagesReceived, messagesSent]);

  const isApprovedTeacherOrAdmin =
    teacher.approvalStatus === 'approved' ||
    teacher.role === 'admin' ||
    teacher.role === 'super_admin';

  useEffect(() => {
    void recordLoginActivity(teacher);
    const unsubs = [
      subscribeWhere<MadrasaBatch>('batches', 'teacherUid', '==', teacher.uid, setBatches),
      subscribeWhere<MadrasaUser>('users', 'assignedTeacherUid', '==', teacher.uid, setAssignedStudents),
      subscribeWhere<MadrasaLiveSession>('live_sessions', 'teacherUid', '==', teacher.uid, setLiveSessions),
      subscribeWhere<AttendanceRecord>('attendance', 'teacherUid', '==', teacher.uid, setAttendance),
      subscribeWhere<AudioLesson>('audio_lessons', 'teacherUid', '==', teacher.uid, setAudioLessons),
      subscribeWhere<AudioSubmission>('audio_submissions', 'teacherUid', '==', teacher.uid, setAudioSubmissions),
      subscribeWhere<RecordedLesson>('recorded_lessons', 'teacherUid', '==', teacher.uid, setRecordedLessons),
      subscribeWhere<HomeworkAssignment>('homework', 'teacherUid', '==', teacher.uid, setHomework),
      subscribeWhere<HomeworkSubmission>('homework_submissions', 'teacherUid', '==', teacher.uid, setHwSubmissions),
      subscribeWhere<MadrasaExam>('exams', 'teacherUid', '==', teacher.uid, setExams),
      subscribeWhere<ExamResult>('exam_results', 'recordedByUid', '==', teacher.uid, setExamResults),
      subscribeWhere<StudentProgressRecord>('student_progress', 'teacherUid', '==', teacher.uid, setProgressRecords),
      subscribeWhere<TeacherRemark>('teacher_remarks', 'teacherUid', '==', teacher.uid, setRemarks),
      subscribeWhere<MadrasaNotification>('notifications', 'targetUid', '==', teacher.uid, setNotifications),
      subscribeWhere<SupportMessage>('support_tickets', 'recipientUid', '==', teacher.uid, setMessagesReceived),
      subscribeWhere<SupportMessage>('support_tickets', 'senderUid', '==', teacher.uid, setMessagesSent),
      subscribeWhere<LoginActivityEntry>('login_activity', 'uid', '==', teacher.uid, setLoginActivity),
      subscribeWhere<TimetableEntry>('timetables', 'teacherUid', '==', teacher.uid, setTimetables),
      subscribeCollectionAll<MadrasaSubject>('subjects', setSubjects),
      subscribeOfficialMarksheets({ teacherUid: teacher.uid }, setOfficialMarksheets),
      subscribeGradeConfiguration(setGradeConfig),
      subscribeAcademyBranding(setAcademyBranding),
      ...(isApprovedTeacherOrAdmin
        ? [subscribeWhere<FeeRecord>('fee_records', 'teacherUid', '==', teacher.uid, setFeeRecords)]
        : []),
    ];
    return () => unsubs.forEach((u) => u());
  }, [teacher.uid, isApprovedTeacherOrAdmin]);

  useEffect(() => {
    let active = true;
    const checkZoomApi = async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) return;
        const res = await fetch('/api/integrations/status', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok && active) {
          const data = (await res.json()) as {
            zoomApiConfigured?: boolean;
            smsConfigured?: boolean;
            smsProvider?: string;
          };
          setZoomApiConfigured(Boolean(data.zoomApiConfigured));
          setSmsGatewayReady(Boolean(data.smsConfigured));
          setSmsProviderName(String(data.smsProvider || 'none'));
        }
      } catch {
        // Ignore offline/function-only environments
      }
    };
    void checkZoomApi();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!attBatchId || !attDate) return;
    const existingForDate = attendance.filter(
      (a) => a.batchId === attBatchId && a.date === attDate
    );
    if (existingForDate.length === 0) {
      setAttStatusMap({});
      return;
    }
    const nextMap: Record<string, AttendanceStatus> = {};
    for (const rec of existingForDate) {
      nextMap[rec.studentUid] = rec.status;
    }
    setAttStatusMap(nextMap);
  }, [attBatchId, attDate, attendance]);

  useEffect(() => {
    if (!isApprovedTeacherOrAdmin || batches.length === 0 || liveSessions.length === 0) return;
    for (const sess of liveSessions) {
      if (
        sess.teacherUid !== teacher.uid ||
        Array.isArray(sess.allowedStudentUids) ||
        patchedSessionIdsRef.current.has(sess.id)
      ) {
        continue;
      }
      const batch = batches.find((b) => b.id === sess.batchId);
      if (!batch) continue;
      const { allowedStudentUids, linkedParentUids } = resolveSessionTargetRecipients({
        batch,
        students: assignedStudents,
        targetStudentUids: sess.targetStudentUids,
      });
      if (allowedStudentUids.length === 0 && linkedParentUids.length === 0) continue;
      patchedSessionIdsRef.current.add(sess.id);
      void updateDoc(doc(db, 'live_sessions', sess.id), {
        allowedStudentUids,
        linkedParentUids,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }

    // Register scheduled sessions with the backend 30-min automated SMS scheduler
    const scheduled = liveSessions.filter((s) => s.status === 'scheduled');
    if (scheduled.length > 0) {
      const sig = `${scheduled.map((s) => `${s.id}:${s.scheduledDate}:${s.scheduledTime}:${s.reminderSent30Min}`).join('|')}::${assignedStudents.length}`;
      if (smsSyncedSigRef.current !== sig) {
        smsSyncedSigRef.current = sig;
        void (async () => {
          for (const s of scheduled) {
            const syncRes = await registerLiveSessionForSmsReminder(s, assignedStudents);
            if (syncRes?.reminderSent30Min && !s.reminderSent30Min) {
              await updateDoc(doc(db, 'live_sessions', s.id), {
                reminderSent30Min: true,
                ...(syncRes.reminderSentAt ? { reminderSentAt: syncRes.reminderSentAt } : {}),
                updatedAt: serverTimestamp(),
              }).catch(() => {});
            }
          }
        })();
      }
    }
  }, [batches, assignedStudents, liveSessions, teacher.uid, isApprovedTeacherOrAdmin]);

  const libCourseIds = useMemo(() => courses.slice(0, 10).map((c) => c.id), [courses]);
  const libCourseIdsKey = libCourseIds.join(',');

  useEffect(() => {
    if (libCourseIds.length === 0) return;
    return subscribeWhere<LibraryResource>('library_resources', 'courseId', 'in', libCourseIds, setLibrary);
  }, [libCourseIdsKey]);

  const effectiveLibrary = useMemo(() => {
    const byId = new Map<string, LibraryResource>();
    for (const b of INITIAL_LIBRARY_RESOURCES) byId.set(b.id, { ...b, uploadedByUid: 'academy-catalog' });
    for (const b of library) byId.set(b.id, b);
    return Array.from(byId.values());
  }, [library]);

  useEffect(() => {
    if (batches.length > 0) {
      if (!sessionBatchId) setSessionBatchId(batches[0].id);
      if (!audioBatchId) setAudioBatchId(batches[0].id);
      if (!hwBatchId) setHwBatchId(batches[0].id);
      if (!attBatchId) setAttBatchId(batches[0].id);
      if (!examBatchId) setExamBatchId(batches[0].id);
    }
  }, [batches]);

  const pendingAudioCount = audioSubmissions.filter((s) => s.status === 'pending_review').length;
  const pendingHwCount = hwSubmissions.filter((s) => s.status === 'submitted').length;
  const openParentInboxCount = parentMessages.filter(
    (m) => m.status === 'open' && m.recipientUid === teacher.uid
  ).length;

  const navGroups: NavGroup[] = [
    {
      groupLabel: t('navGroupOverview'),
      items: [
        { id: 'dashboard', label: t('dashboard'), icon: <LayoutDashboard className="w-4 h-4" /> },
        { id: 'profile', label: t('myProfile'), icon: <UserIcon className="w-4 h-4" /> },
        { id: 'classes', label: t('navMyClasses'), icon: <Calendar className="w-4 h-4" /> },
        { id: 'students', label: t('navMyStudents'), icon: <Users className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: t('navGroupClassesLessons'),
      items: [
        { id: 'live-classes', label: t('navLiveVideoSabak'), icon: <Video className="w-4 h-4" /> },
        { id: 'audio-lessons', label: t('navAudioLessons'), icon: <Headphones className="w-4 h-4" /> },
        { id: 'recorded-lessons', label: t('navRecordedLessons'), icon: <Film className="w-4 h-4" /> },
        { id: 'audio-submissions', label: t('navStudentAudioSubs'), icon: <Mic className="w-4 h-4" />, badgeCount: pendingAudioCount },
        { id: 'library', label: t('navBooksLibraryShort'), icon: <BookMarked className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: t('navGroupAcademicTracking'),
      items: [
        { id: 'homework', label: t('navHomeworkShort'), icon: <ClipboardList className="w-4 h-4" />, badgeCount: pendingHwCount },
        { id: 'attendance', label: t('navAttendance'), icon: <ClipboardCheck className="w-4 h-4" /> },
        { id: 'progress', label: t('navLearningProgress'), icon: <TrendingUp className="w-4 h-4" /> },
        { id: 'exams', label: t('navExamsResults'), icon: <GraduationCap className="w-4 h-4" /> },
        { id: 'marksheets', label: t('navDraftMarksheets'), icon: <FileSpreadsheet className="w-4 h-4" /> },
        { id: 'remarks', label: t('navTeacherRemarks'), icon: <MessageSquareHeart className="w-4 h-4" /> },
        { id: 'reports', label: t('navTeacherReports'), icon: <BarChart3 className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: t('navGroupFeesComm'),
      items: [
        {
          id: 'parent-messages',
          label: t('navContactTeacherShort'),
          icon: <MessageSquare className="w-4 h-4" />,
          badgeCount: openParentInboxCount,
        },
        { id: 'notifications', label: t('notifications'), icon: <Bell className="w-4 h-4" />, badgeCount: notifications.filter((n) => !n.isRead).length },
        { id: 'settings', label: t('settings'), icon: <Settings className="w-4 h-4" /> },
      ],
    },
  ];

  // If teacher is pending admin approval, render clean safeguarding lock screen
  if (teacher.approvalStatus !== 'approved') {
    return (
      <PortalShell
        portal="teacher"
        user={teacher}
        navGroups={[{ items: [{ id: 'dashboard', label: 'Approval Status', icon: <LayoutDashboard className="w-4 h-4" /> }] }]}
        activeTab="dashboard"
        onSelectTab={() => {}}
        notifications={notifications}
        onOpenNotifications={() => {}}
        onSignOut={onSignOut}
      >
        <div className="bg-white border border-amber-200 rounded-xl p-8 max-w-xl space-y-3">
          <h2 className="text-lg font-bold text-slate-900">Teacher Account Pending Admin Approval</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            For student safeguarding and academic verification, all teacher accounts must be reviewed
            and approved by the Academy Administrator before accessing student profiles or classes.
          </p>
          <div className="text-xs font-mono text-amber-800">
            Current Status: {teacher.approvalStatus.toUpperCase()}
          </div>
        </div>
      </PortalShell>
    );
  }

  const handleScheduleOrEditLiveSession = async (e: FormEvent, startNowOverride = false) => {
    e.preventDefault();
    if (creatingSession) return;
    const batch = batches.find((b) => b.id === sessionBatchId);
    if (!batch) return;
    if (!sessionTitle.trim()) {
      setActionError('Please enter a class topic.');
      return;
    }
    const targetIds = sessionTargetMode === 'selected' ? sessionTargetStudentUids : undefined;
    if (sessionTargetMode === 'selected' && (!targetIds || targetIds.length === 0)) {
      setActionError('Select at least one student when targeting Specific Students.');
      return;
    }
    setCreatingSession(true);
    setActionError('');
    try {
      if (editingSession) {
        await editLiveClassSession({
          session: editingSession,
          batch,
          students: assignedStudents,
          title: sessionTitle.trim(),
          subjectName: sessionSubjectName.trim() || undefined,
          instructions: sessionInstructions.trim() || undefined,
          scheduledDate: sessionDate,
          scheduledTime: sessionTime,
          durationMinutes: sessionDuration,
          targetStudentUids: targetIds,
        });
        setActionNotice(`Updated live class "${sessionTitle.trim()}".`);
        setEditingSession(null);
      } else {
        const now = new Date();
        const effDate = startNowOverride ? now.toISOString().slice(0, 10) : sessionDate;
        const effTime = startNowOverride ? now.toTimeString().slice(0, 5) : sessionTime;
        const result = await createZoomLiveSession({
          teacher,
          batch,
          students: assignedStudents,
          title: sessionTitle.trim(),
          subjectName: sessionSubjectName.trim() || undefined,
          instructions: sessionInstructions.trim() || undefined,
          scheduledDate: effDate,
          scheduledTime: effTime,
          durationMinutes: sessionDuration,
          startNow: startNowOverride,
          useZoomApi: useZoomApiCreate && zoomApiConfigured,
          reuseBatchRoom,
          manualMeetingUrl: sessionMeetingUrl.trim() || undefined,
          manualPasscode: sessionPasscode.trim() || undefined,
          targetStudentUids: targetIds,
        });
        if (startNowOverride) {
          setActiveZoomSession(result.session);
        }
        setActionNotice(
          `${startNowOverride ? 'Started' : 'Scheduled'} "${result.session.title}"${
            result.usedZoomApi ? ' (Real Zoom Meeting created)' : ` (Zoom #${result.session.zoomMeetingNumber})`
          }${result.apiNotice ? ` — ${result.apiNotice}` : ''} and notified ${
            result.session.allowedStudentUids?.length || 0
          } student(s) & parents.`
        );
      }
      setSessionTitle('');
      setSessionSubjectName('');
      setSessionInstructions('');
      setSessionMeetingUrl('');
      setSessionPasscode('');
      setSessionTargetMode('batch');
      setSessionTargetStudentUids([]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save live Zoom class.');
    } finally {
      setCreatingSession(false);
    }
  };

  const handleManualSessionRecordingUpload = async (session: MadrasaLiveSession, file: File) => {
    setUploadingSessionRecId(session.id);
    setUploadingSessionRecProgress(0);
    setActionError('');
    try {
      const uploaded = await uploadSessionRecordingBlob(
        session.id,
        file,
        file.name,
        (pct) => setUploadingSessionRecProgress(pct)
      );
      const isAudioFile =
        file.type.startsWith('audio/') || /\.(mp3|m4a|wav|aac|ogg)$/i.test(file.name);
      await attachSessionRecording({
        sessionId: session.id,
        ...(isAudioFile ? { recordingAudioUrl: uploaded.downloadUrl } : { recordingUrl: uploaded.downloadUrl }),
        recordingSource: 'manual_upload',
        recordingSizeBytes: uploaded.sizeBytes,
        recordingPublished: true,
        statusNote: `Uploaded manually (${file.name}).`,
      });
      setActionNotice(`Class recording attached to "${session.title}" and published to Students.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to upload class recording.');
    } finally {
      setUploadingSessionRecId(null);
      setUploadingSessionRecProgress(0);
    }
  };

  const handleInstantGoLive = async (batch: MadrasaBatch) => {
    setStartingBatchId(batch.id);
    setActionError('');
    try {
      const existingLive = liveSessions.find((s) => s.batchId === batch.id && s.status === 'live');
      if (existingLive) {
        let readySession = existingLive;
        if (isPlaceholderZoomMeetingId(existingLive.zoomMeetingNumber)) {
          readySession = await repairLiveSessionRoom(
            existingLive,
            useZoomApiCreate && zoomApiConfigured
          );
        }
        const batchStudents = assignedStudents.filter(
          (s) => batch.studentUids.includes(s.uid) || s.assignedBatchIds?.includes(batch.id)
        );
        await notifyBatchLiveClassStarted({
          session: readySession,
          batch,
          students: batchStudents,
        });
        setActiveZoomSession(readySession);
        setActiveTab('live-classes');
        setActionNotice(`Opened active Live Sabak for ${batch.name}.`);
      } else {
        const now = new Date();
        const res = await createZoomLiveSession({
          teacher,
          batch,
          students: assignedStudents,
          title: `${batch.courseTitle} — Live Sabak`,
          scheduledDate: now.toISOString().slice(0, 10),
          scheduledTime: now.toTimeString().slice(0, 5),
          durationMinutes: 45,
          startNow: true,
          useZoomApi: useZoomApiCreate && zoomApiConfigured,
          reuseBatchRoom: true,
        });
        setActiveZoomSession(res.session);
        setActiveTab('live-classes');
        setActionNotice(
          `Live Zoom Sabak opened for ${batch.name}${res.usedZoomApi ? ' via Zoom API' : ''}. Students & parents notified.`
        );
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to launch live Zoom session.');
    } finally {
      setStartingBatchId(null);
    }
  };

  const handleUploadAudioLesson = async (e: FormEvent) => {
    e.preventDefault();
    if (!audioFile && !audioLessonBlob) {
      setActionError('Record your Sabak voice lesson using the microphone OR select an audio file.');
      return;
    }
    setUploadingAudio(true);
    setActionError('');
    try {
      const targetBatch = batches.find((b) => b.id === audioBatchId) || batches[0] || null;
      const course =
        courses.find((c) => c.id === (targetBatch?.courseId || audioCourseId)) || courses[0];

      const uploaded = audioLessonBlob
        ? await uploadAudioBlob(`academy/audio_lessons`, audioLessonBlob.blob)
        : await uploadAcademyFile(`academy/audio_lessons`, audioFile!);

      const id = sanitizeId(`al-${Date.now()}`);
      await setDoc(doc(db, 'audio_lessons', id), {
        id,
        courseId: course.id,
        courseTitle: course.title,
        batchId: targetBatch?.id || 'general',
        teacherUid: teacher.uid,
        teacherName: teacher.displayName,
        title: audioLessonTitle.trim(),
        surahOrLesson: audioSurah.trim(),
        description: audioDesc.trim(),
        audioUrl: uploaded.downloadUrl,
        storagePath: uploaded.storagePath,
        durationSeconds: audioLessonBlob?.duration || 180,
        createdAt: serverTimestamp(),
      });

      if (targetBatch) {
        const batchStudents = assignedStudents.filter(
          (s) => targetBatch.studentUids.includes(s.uid) || s.assignedBatchIds?.includes(targetBatch.id)
        );
        const notifyIds = Array.from(
          new Set([...targetBatch.studentUids, ...batchStudents.map((s) => s.uid)])
        );
        for (const sUid of notifyIds) {
          await sendInAppNotification({
            targetUid: sUid,
            title: 'New Teacher Audio Sabak Lesson',
            message: `${teacher.displayName} published "${audioLessonTitle}" (${audioSurah}). Listen & practice in Audio Sabak.`,
            category: 'audio',
            linkTab: 'audio-sabak',
          });
        }
      }

      setAudioLessonTitle('');
      setAudioSurah('');
      setAudioDesc('');
      setAudioFile(null);
      setAudioFileKey((k) => k + 1);
      setAudioLessonBlob(null);
      setActionNotice('Audio sabak lesson published and students notified.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to upload audio lesson.');
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleUploadRecordedVideo = async (e: FormEvent) => {
    e.preventDefault();
    if (uploadingVideo) return;
    if (!vidFile && !vidUrl.trim()) {
      setActionError('Please select a video file to upload or enter a hosted MP4 video URL.');
      return;
    }
    setUploadingVideo(true);
    setVidUploadProgress(0);
    setActionError('');
    try {
      const course = courses.find((c) => c.id === vidCourseId) || courses[0];
      let finalUrl = vidUrl.trim();
      let storagePath = '';
      if (vidFile) {
        const up = await uploadAcademyFile(`academy/recorded_lessons`, vidFile, (pct) =>
          setVidUploadProgress(pct)
        );
        finalUrl = up.downloadUrl;
        storagePath = up.storagePath;
      }
      if (!finalUrl) {
        throw new Error('Unable to resolve uploaded video URL.');
      }
      const id = sanitizeId(`vid-${Date.now()}`);
      await setDoc(doc(db, 'recorded_lessons', id), {
        id,
        courseId: course.id,
        courseTitle: course.title,
        chapterName: vidChapter.trim(),
        title: vidTitle.trim(),
        description: vidDesc.trim(),
        teacherUid: teacher.uid,
        teacherName: teacher.displayName,
        videoUrl: finalUrl,
        ...(storagePath ? { storagePath } : {}),
        durationMinutes: vidDuration,
        isPublished: true,
        createdAt: serverTimestamp(),
      });
      setVidTitle('');
      setVidDesc('');
      setVidUrl('');
      setVidFile(null);
      setVidFileKey((k) => k + 1);
      setActionNotice('Recorded video lesson published.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to publish recorded video.');
    } finally {
      setUploadingVideo(false);
      setVidUploadProgress(0);
    }
  };

  const handleSaveAttendance = async () => {
    const batch = batches.find((b) => b.id === attBatchId);
    if (!batch) return;
    setActionError('');
    try {
      const studentsInBatch = assignedStudents.filter(
        (s) => batch.studentUids.includes(s.uid) || s.assignedBatchIds?.includes(batch.id)
      );
      await markBatchAttendance({
        teacher,
        batch,
        date: attDate,
        entries: studentsInBatch.map((s) => ({
          studentUid: s.uid,
          studentName: s.displayName,
          parentUid: s.linkedParentUids?.[0],
          linkedParentUids: s.linkedParentUids,
          status: attStatusMap[s.uid] || 'present',
        })),
      });
      setAttSavedMsg(`Attendance saved for ${studentsInBatch.length} students on ${attDate}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save attendance.');
    }
  };

  const handleCreateHomework = async (e: FormEvent) => {
    e.preventDefault();
    const batch = batches.find((b) => b.id === hwBatchId);
    if (!batch) return;
    setActionError('');
    try {
      let attachmentUrl: string | undefined;
      if (hwFile) {
        const uploaded = await uploadAcademyFile(`academy/homework`, hwFile);
        attachmentUrl = uploaded.downloadUrl;
      }
      const id = sanitizeId(`hw-${Date.now()}`);
      await setDoc(doc(db, 'homework', id), {
        id,
        courseId: batch.courseId,
        courseTitle: batch.courseTitle,
        batchId: batch.id,
        batchName: batch.name,
        teacherUid: teacher.uid,
        teacherName: teacher.displayName,
        title: hwTitle,
        instructions: hwInstructions,
        dueDate: hwDueDate,
        maxMarks: hwMaxMarks,
        ...(attachmentUrl ? { attachmentUrl } : {}),
        createdAt: serverTimestamp(),
      });
      for (const sUid of batch.studentUids) {
        await sendInAppNotification({
          targetUid: sUid,
          title: 'New Homework Assigned',
          message: `${hwTitle} (Due ${hwDueDate})`,
          category: 'homework',
          linkTab: 'homework',
        });
      }
      setHwTitle('');
      setHwInstructions('');
      setHwFile(null);
      setHwFileKey((k) => k + 1);
      setActionNotice('Homework assigned and batch students notified.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to assign homework.');
    }
  };

  const handleSaveProgress = async (e: FormEvent) => {
    e.preventDefault();
    const stu = assignedStudents.find((s) => s.uid === progStudentUid);
    if (!stu) return;
    const course = courses.find((c) => c.id === stu.currentCourseId) || courses[0];
    if (!course) return;
    setActionError('');
    try {
      const id = sanitizeId(`prog-${stu.uid.slice(0, 20)}-${course.id.slice(0, 20)}`);
      await setDoc(doc(db, 'student_progress', id), {
        id,
        studentUid: stu.uid,
        studentName: stu.displayName,
        ...(stu.linkedParentUids?.length ? { linkedParentUids: stu.linkedParentUids } : {}),
        courseId: course.id,
        courseTitle: course.title,
        teacherUid: teacher.uid,
        currentLesson: progLesson,
        completedLessonsCount: progCompleted,
        totalLessonsCount: course.totalLessons || 30,
        memorizationSurah: progSurah,
        memorizationPages: Math.round(progCompleted / 2),
        readingAccuracyPct: progAccuracy,
        tajweedScorePct: progTajweed,
        revisionNotes: progNotes,
        overallPct: Math.min(100, Math.round((progCompleted / (course.totalLessons || 30)) * 100)),
        updatedAt: serverTimestamp(),
      });
      setActionNotice(`Progress saved for ${stu.displayName}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save student progress.');
    }
  };

  const handleRecordRemark = async (e: FormEvent) => {
    e.preventDefault();
    const stu = assignedStudents.find((s) => s.uid === remStudentUid);
    if (!stu) return;
    setActionError('');
    try {
      const id = sanitizeId(`rem-${Date.now()}`);
      await setDoc(doc(db, 'teacher_remarks', id), {
        id,
        studentUid: stu.uid,
        studentName: stu.displayName,
        ...(stu.linkedParentUids?.length ? { linkedParentUids: stu.linkedParentUids } : {}),
        teacherUid: teacher.uid,
        teacherName: teacher.displayName,
        batchId: batches[0]?.id || 'general',
        type: remType,
        title: remTitle,
        reason: remReason,
        createdAt: serverTimestamp(),
      });
      await sendInAppNotification({
        targetUid: stu.uid,
        title: `Teacher ${remType === 'warning' ? 'Warning' : 'Appreciation'}: ${remTitle}`,
        message: remReason,
        category: 'remark',
      });
      for (const pUid of stu.linkedParentUids || []) {
        await sendInAppNotification({
          targetUid: pUid,
          title: `Teacher Remark for ${stu.displayName}`,
          message: `[${remType.toUpperCase()}] ${remTitle}: ${remReason}`,
          category: 'remark',
          linkTab: 'remarks',
        });
      }
      setRemTitle('');
      setRemReason('');
      setActionNotice(`Saved ${remType} remark for ${stu.displayName} and notified student & parents.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to record teacher remark.');
    }
  };

  return (
    <PortalShell
      portal="teacher"
      user={teacher}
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
      {isSandboxPreview && (
        <div className="mb-4 px-4 py-3 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-950 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <strong>Admin Sandbox Preview Mode:</strong> You are previewing the Teacher Portal using the Admin account. Create and approve a Teacher account, and assign batches in Admin Portal → People &amp; Batches to manage live students and sessions.
          </div>
        </div>
      )}
      {(actionError || actionNotice) && (
        <div
          className={`mb-4 px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            actionError
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {actionError ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{actionError || actionNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setActionError('');
              setActionNotice('');
            }}
            className="font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
      {activeTab === 'dashboard' && (() => {
        const todayStr = new Date().toISOString().slice(0, 10);
        const todaysSessions = liveSessions.filter(
          (s) => s.status !== 'cancelled' && (s.status === 'live' || s.scheduledDate === todayStr)
        );
        const activeLive = liveSessions.find((s) => s.status === 'live') || null;
        const todaysAtt = attendance.filter((a) => a.date === todayStr);
        const todayPresent = todaysAtt.filter((a) => a.status === 'present' || a.status === 'late').length;
        const todayAbsent = todaysAtt.filter((a) => a.status === 'absent').length;
        const overallAttRatePct =
          attendance.length > 0
            ? Math.round(
                (attendance.filter((a) => a.status === 'present' || a.status === 'late').length /
                  attendance.length) *
                  100
              )
            : 100;
        const recentActivities = [
          ...liveSessions.slice(0, 2).map((s) => ({
            id: `ls-${s.id}`,
            title: s.status === 'live' ? `Live Class Active: ${s.title}` : `Class: ${s.title}`,
            sub: `${s.scheduledDate} · ${s.scheduledTime} · ${s.batchName}`,
            kind: 'live' as const,
            tab: 'live-classes',
          })),
          ...audioLessons.slice(0, 2).map((l) => ({
            id: `al-${l.id}`,
            title: `Audio Lesson: ${l.title}`,
            sub: `${l.courseTitle} · ${l.surahOrLesson || 'Sabak Audio'}`,
            kind: 'audio' as const,
            tab: 'audio-lessons',
          })),
          ...homework.slice(0, 2).map((h) => ({
            id: `hw-${h.id}`,
            title: `Homework Assigned: ${h.title}`,
            sub: `${h.batchName} · Due ${h.dueDate}`,
            kind: 'homework' as const,
            tab: 'homework',
          })),
        ].slice(0, 4);

        return (
          <div className="space-y-6">
            <PWAInstallBanner compact portalLabel="Teacher Portal" />

            {/* Hero Banner */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#043628] via-[#06523D] to-[#0B6A50] text-white p-5 sm:p-7 border border-[#E3B857]/40 shadow-sm flex items-center justify-between gap-4">
              <HeroCurvedGoldWave />
              <div className="relative z-10 max-w-xl space-y-2.5">
                <div className="font-arabic text-base sm:text-lg text-[#F6D58E] leading-snug">
                  السَّلَامُ عَلَيْكُمْ، {teacher.displayName}
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
                  Teacher Panel
                </h2>
                <p className="text-xs sm:text-sm text-emerald-100/95 font-medium">
                  Teach with Wisdom, Inspire with Knowledge · {batches.length} Groups · {assignedStudents.length} Students
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={startingBatchId !== null}
                    onClick={() => {
                      if (batches[0]) {
                        void handleInstantGoLive(batches[0]);
                      } else {
                        setActiveTab('live-classes');
                      }
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold bg-[#F6D58E] hover:bg-[#FBE2A8] text-slate-950 shadow-sm whitespace-nowrap cursor-pointer disabled:opacity-60 transition-colors"
                  >
                    <span>Start New Class</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  {activeLive && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveZoomSession(activeLive);
                          setActiveTab('live-classes');
                        }}
                        className="px-4 py-2.5 text-xs font-bold bg-emerald-300 hover:bg-emerald-200 text-slate-950 rounded-full whitespace-nowrap cursor-pointer"
                      >
                        Join Live Class
                      </button>
                      <button
                        type="button"
                        disabled={endingSessionId === activeLive.id}
                        onClick={async () => {
                          setEndingSessionId(activeLive.id);
                          setActionError('');
                          try {
                            await endZoomLiveSession({
                              session: activeLive,
                              completedDurationMinutes: activeLive.durationMinutes,
                            });
                            if (activeZoomSession?.id === activeLive.id) setActiveZoomSession(null);
                            setActionNotice(`Ended live class "${activeLive.title}".`);
                          } catch (err) {
                            setActionError(err instanceof Error ? err.message : 'Unable to end live class.');
                          } finally {
                            setEndingSessionId(null);
                          }
                        }}
                        className="px-4 py-2.5 text-xs font-bold bg-red-600 hover:bg-red-700 text-white rounded-full whitespace-nowrap cursor-pointer disabled:opacity-60"
                      >
                        {endingSessionId === activeLive.id ? 'Ending...' : 'End Class'}
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div className="hidden sm:flex items-center justify-end h-40 md:h-44 shrink-0 relative z-10">
                <TeacherHeroArtwork />
              </div>
            </div>

            {/* My Classes 4 Vibrant Gradient Cards */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-slate-900">
                  <GraduationCap className="w-5 h-5 text-[#064E3B]" />
                  <h3 className="text-sm sm:text-base font-bold tracking-tight">My Classes</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('live-classes')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#064E3B] bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <span>View All</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-b from-[#07664B] to-[#044734] text-white shadow-sm flex flex-col items-center text-center gap-1.5">
                  <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center mb-1">
                    <Users className="w-5 h-5 text-white" />
                  </span>
                  <div className="text-xs font-medium text-emerald-100">Total Students</div>
                  <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums">
                    {assignedStudents.length}
                  </div>
                  <div className="text-[11px] text-emerald-100/80">{batches.length} Assigned Groups</div>
                </div>

                <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-b from-[#1B6EF3] to-[#0D46B5] text-white shadow-sm flex flex-col items-center text-center gap-1.5">
                  <span className="w-10 h-10 rounded-xl bg-white/18 flex items-center justify-center mb-1">
                    <Video className="w-5 h-5 text-white" />
                  </span>
                  <div className="text-xs font-medium text-blue-100">Live Classes</div>
                  <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums">
                    {todaysSessions.length} Today
                  </div>
                  <div className="text-[11px] text-blue-100/80">
                    {liveSessions.filter((s) => s.status !== 'cancelled').length} total scheduled
                  </div>
                </div>

                <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-b from-[#20AD52] to-[#137C37] text-white shadow-sm flex flex-col items-center text-center gap-1.5">
                  <span className="w-10 h-10 rounded-xl bg-white/18 flex items-center justify-center mb-1">
                    <BookOpen className="w-5 h-5 text-white" />
                  </span>
                  <div className="text-xs font-medium text-emerald-50">Lessons</div>
                  <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums">
                    {audioLessons.length + recordedLessons.length}
                  </div>
                  <div className="text-[11px] text-emerald-50/85">
                    {pendingAudioCount} Audio · {pendingHwCount} HW pending
                  </div>
                </div>

                <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-b from-[#7D3FE8] to-[#571FB8] text-white shadow-sm flex flex-col items-center text-center gap-1.5">
                  <span className="w-10 h-10 rounded-xl bg-white/18 flex items-center justify-center mb-1">
                    <TrendingUp className="w-5 h-5 text-white" />
                  </span>
                  <div className="text-xs font-medium text-purple-100">Attendance</div>
                  <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums">
                    {overallAttRatePct}%
                  </div>
                  <div className="text-[11px] text-purple-100/85">
                    Today: {todayPresent}P / {todayAbsent}A
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom 2-Column Split: Recent Activity + Quick Actions */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 bg-white border border-slate-200/90 academy-card rounded-2xl p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">Recent Activity</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('live-classes')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#064E3B] hover:underline cursor-pointer"
                  >
                    <span>View All</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                {recentActivities.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3">
                    No classes, lessons, or assignments recorded yet. Use Quick Actions to get started.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {recentActivities.map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => setActiveTab(act.tab)}
                        className="w-full text-left flex items-center gap-3.5 p-3 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-slate-100/80 transition-colors cursor-pointer"
                      >
                        <span
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            act.kind === 'live'
                              ? 'bg-blue-100 text-blue-700'
                              : act.kind === 'audio'
                                ? 'bg-indigo-100 text-indigo-700'
                                : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {act.kind === 'live' ? (
                            <Video className="w-4 h-4" />
                          ) : act.kind === 'audio' ? (
                            <Headphones className="w-4 h-4" />
                          ) : (
                            <ClipboardList className="w-4 h-4" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                            {act.title}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">{act.sub}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 bg-white border border-slate-200/90 academy-card rounded-2xl p-5 space-y-3.5">
                <h3 className="text-sm sm:text-base font-bold text-slate-900">Quick Actions</h3>
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('live-classes')}
                    className="w-full flex items-center gap-3.5 px-4 py-3 rounded-xl border border-slate-200 bg-white hover:bg-blue-50/60 transition-colors text-left cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-full bg-[#1B6EF3] text-white flex items-center justify-center shrink-0">
                      <Video className="w-4 h-4" />
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-slate-900">Start Live Class</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('audio-lessons')}
                    className="w-full flex items-center gap-3.5 px-4 py-3 rounded-xl border border-slate-200 bg-white hover:bg-emerald-50/60 transition-colors text-left cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-full bg-[#16A34A] text-white flex items-center justify-center shrink-0">
                      <Mic className="w-4 h-4" />
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-slate-900">Add Audio Lesson</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('recorded-lessons')}
                    className="w-full flex items-center gap-3.5 px-4 py-3 rounded-xl border border-slate-200 bg-white hover:bg-purple-50/60 transition-colors text-left cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-full bg-[#7C3AED] text-white flex items-center justify-center shrink-0">
                      <Upload className="w-4 h-4" />
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-slate-900">Upload Recorded Lesson</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('audio-submissions')}
                    className="w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-amber-50/80 border border-amber-200/80 hover:bg-amber-100/70 transition-colors text-xs font-bold text-amber-950 cursor-pointer"
                  >
                    <span>Review Student Audio Sabak</span>
                    <span className="px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 font-mono tabular-nums">
                      {pendingAudioCount}
                    </span>
                  </button>
                </div>
              </div>
            </div>

          {batches.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Assigned Groups &amp; Quick Launch Live Zoom</h3>
                  <p className="text-xs text-slate-500">
                    Start live video class for any group and alert your students &amp; parents immediately
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('live-classes')}
                  className="text-xs font-semibold text-[#064E3B] hover:underline cursor-pointer"
                >
                  Manage All Classes →
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {batches.map((b) => {
                  const isLive = liveSessions.some((s) => s.batchId === b.id && s.status === 'live');
                  const groupStudents = assignedStudents.filter(
                    (s) => b.studentUids.includes(s.uid) || s.assignedBatchIds?.includes(b.id)
                  );
                  return (
                    <div
                      key={b.id}
                      className="border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="font-bold text-slate-900 truncate">{b.name}</div>
                        <div className="text-slate-500">
                          {b.courseTitle} · {b.timingLabel} · Zoom #{b.zoomMeetingNumber}
                        </div>
                        <div className="text-[11px] text-emerald-800 truncate">
                          {groupStudents.length} Student(s){groupStudents.length > 0 ? `: ${groupStudents.slice(0, 3).map((s) => s.displayName).join(', ')}${groupStudents.length > 3 ? '…' : ''}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={startingBatchId === b.id}
                        onClick={() => void handleInstantGoLive(b)}
                        className="px-3.5 py-2 bg-[#064E3B] hover:bg-[#065F46] text-white font-semibold rounded-lg cursor-pointer shrink-0 disabled:opacity-60"
                      >
                        {startingBatchId === b.id
                          ? 'Starting...'
                          : isLive
                            ? 'Open Live Room'
                            : 'Go Live Now'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Parent Messages Inbox */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Parent Communication Inbox</h3>
              <button
                type="button"
                onClick={() => setActiveTab('parent-messages')}
                className="text-xs font-semibold text-[#064E3B] hover:underline cursor-pointer"
              >
                Open Full Messaging →
              </button>
            </div>
            {parentMessages.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">No messages from parents yet.</div>
            ) : (
              <div className="divide-y divide-slate-200">
                {parentMessages.slice(0, 5).map((msg) => (
                  <div key={msg.id} className="p-4 text-xs space-y-2">
                    <div className="flex flex-wrap justify-between gap-2 font-bold text-slate-900">
                      <span>
                        {msg.subject} — {msg.senderUid === teacher.uid ? `To ${msg.recipientName || 'Parent'}` : `From ${msg.senderName}`}
                        {msg.studentName ? ` (${msg.studentName})` : ''}
                      </span>
                      <span className="uppercase font-mono text-emerald-700">
                        {msg.messageType ? `${msg.messageType.replace('_', ' ')} · ` : ''}{msg.status}
                      </span>
                    </div>
                    <p className="text-slate-600">{msg.message}</p>
                    {msg.replyText ? (
                      <div className="bg-emerald-50 p-2.5 rounded text-emerald-900">
                        Reply: {msg.replyText}
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Write reply..."
                          value={replyMap[msg.id] || ''}
                          onChange={(e) => setReplyMap((p) => ({ ...p, [msg.id]: e.target.value }))}
                          className="flex-1 px-3 py-1.5 border border-slate-200 rounded-lg"
                        />
                        <button
                          type="button"
                          disabled={replyBusyId === msg.id}
                          onClick={async () => {
                            setReplyBusyId(msg.id);
                            setActionError('');
                            try {
                              await replySupportThread({
                                ticket: msg,
                                replier: teacher,
                                replyText: replyMap[msg.id] || 'Received, JazakAllahu Khairan.',
                              });
                              setReplyMap((p) => ({ ...p, [msg.id]: '' }));
                              setActionNotice('Reply sent.');
                            } catch (err) {
                              setActionError(err instanceof Error ? err.message : 'Unable to send reply.');
                            } finally {
                              setReplyBusyId(null);
                            }
                          }}
                          className="px-3 py-1.5 bg-[#064E3B] text-white rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          {replyBusyId === msg.id ? 'Sending...' : 'Reply'}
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

      {(activeTab === 'profile' || activeTab === 'settings') && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <PenTool className="w-4 h-4 text-[#064E3B]" />
                  <span>Authorized Teacher Signature (PNG with Transparent Background)</span>
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  Upload your clean signature PNG to display on draft marksheets prepared for your students.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 font-semibold bg-[#064E3B] text-white rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingSignature ? 'Uploading...' : teacher.signatureUrl ? 'Replace Signature PNG' : 'Upload Signature PNG'}</span>
                  <input
                    type="file"
                    accept="image/png,image/webp,image/jpeg"
                    disabled={uploadingSignature}
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setUploadingSignature(true);
                      setActionError('');
                      try {
                        await uploadTeacherSignatureAsset({ actor: teacher, teacher, file });
                        setActionNotice('Your official teacher signature PNG has been saved.');
                      } catch (err) {
                        setActionError(err instanceof Error ? err.message : 'Unable to upload signature.');
                      } finally {
                        setUploadingSignature(false);
                      }
                    }}
                  />
                </label>
                {teacher.signatureUrl && (
                  <button
                    type="button"
                    disabled={uploadingSignature}
                    onClick={async () => {
                      if (!window.confirm('Remove your saved teacher signature?')) return;
                      setUploadingSignature(true);
                      try {
                        await removeTeacherSignatureAsset({ actor: teacher, teacher });
                        setActionNotice('Teacher signature removed.');
                      } catch (err) {
                        setActionError(err instanceof Error ? err.message : 'Unable to remove signature.');
                      } finally {
                        setUploadingSignature(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3 py-2 border border-red-200 text-red-700 rounded-lg hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            </div>
            {teacher.signatureUrl ? (
              <div className="p-4 rounded-xl border border-slate-200 bg-[linear-gradient(45deg,#f8fafc_25%,transparent_25%,transparent_75%,#f8fafc_75%),linear-gradient(45deg,#f8fafc_25%,transparent_25%,transparent_75%,#f8fafc_75%)] bg-[length:16px_16px] bg-[position:0_0,8px_8px] flex items-center justify-center min-h-[84px]">
                <img src={teacher.signatureUrl} alt="Teacher Signature Preview" className="max-h-16 object-contain" />
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500 text-center">
                No teacher signature uploaded yet.
              </div>
            )}
          </div>
          <ProfileSettingsPanel
            userProfile={teacher}
            firebaseUser={firebaseUser}
            loginActivity={loginActivity}
            mode={activeTab === 'profile' ? 'profile' : 'settings'}
          />
        </div>
      )}

      {activeTab === 'classes' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">My Assigned Batches</h2>
            {batches.length === 0 ? (
              <p className="text-xs text-slate-500">No batches assigned to you yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {batches.map((b) => (
                  <div key={b.id} className="border border-slate-200 rounded-xl p-4 text-xs space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900">{b.name}</div>
                        <div>Course: {b.courseTitle}</div>
                      </div>
                      <button
                        type="button"
                        disabled={startingBatchId === b.id}
                        onClick={() => void handleInstantGoLive(b)}
                        className="px-3 py-1.5 bg-[#064E3B] text-white font-semibold rounded-lg cursor-pointer shrink-0"
                      >
                        {startingBatchId === b.id ? 'Starting...' : 'Go Live'}
                      </button>
                    </div>
                    <div>Group: <span className="capitalize font-semibold">{b.studentGenderGroup}</span></div>
                    <div>Timing: {b.timingLabel} · {b.language}</div>
                    <div className="font-mono text-slate-500">
                      Students: {b.studentUids.length} · Zoom #{b.zoomMeetingNumber}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">Weekly Teaching Timetable</h3>
            </div>
            {timetables.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">No weekly timetable slots published for your batches yet.</div>
            ) : (
              <div className="divide-y divide-slate-200">
                {timetables.map((t) => (
                  <div key={t.id} className="px-6 py-3 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-[#064E3B] mr-2">{t.dayOfWeek}</span>
                      <span className="font-semibold text-slate-900">{t.subjectName}</span>
                      <span className="text-slate-500 ml-2">({t.batchName})</span>
                    </div>
                    <span className="font-mono text-slate-700">{t.startTime} – {t.endTime}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'students' && (() => {
        const selectedGroup = batches.find((b) => b.id === studentBatchFilter) || null;
        const filteredStudents = selectedGroup
          ? assignedStudents.filter(
              (s) => selectedGroup.studentUids.includes(s.uid) || s.assignedBatchIds?.includes(selectedGroup.id)
            )
          : assignedStudents;
        return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">My Assigned Students ({filteredStudents.length})</h2>
            <select
              value={studentBatchFilter}
              onChange={(e) => setStudentBatchFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">All Assigned Groups ({batches.length})</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
          {filteredStudents.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No students assigned in this group yet.</div>
          ) : (
            <>
              <div className="lg:hidden divide-y divide-slate-200">
                {filteredStudents.map((s) => {
                  const stuCourse = courses.find((c) => c.id === s.currentCourseId);
                  const stuAtt = attendance.filter((a) => a.studentUid === s.uid);
                  const stuPresent = stuAtt.filter((a) => a.status === 'present' || a.status === 'late').length;
                  const stuFees = feeRecords.filter((f) => f.studentUid === s.uid);
                  const stuPendingFee = stuFees.find((f) => !isFeeSettledStatus(f.status) && f.status !== 'refunded');
                  const latestFee = stuPendingFee || stuFees[0] || null;
                  const stuDeactivated = isStudentAccountDeactivated(s);
                  return (
                    <div key={s.uid} className="p-4 space-y-2 text-xs">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900">{s.displayName}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {s.studentCode || '—'} · <span className="capitalize">{s.gender}</span> ·{' '}
                            <span className="capitalize">{s.approvalStatus}</span>
                          </div>
                        </div>
                        {stuDeactivated && (
                          <span className="px-2 py-0.5 text-[10px] font-bold uppercase bg-red-100 text-red-800 border border-red-200 rounded">
                            Deactivated
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                        <div>
                          <div className="text-slate-500">Program</div>
                          <div className="font-medium text-slate-900">{stuCourse?.title || s.currentCourseId || '—'}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">Attendance</div>
                          <div className="font-mono font-semibold text-slate-900">
                            {stuAtt.length === 0 ? '0 classes' : `${stuPresent}/${stuAtt.length} P`}
                          </div>
                        </div>
                        <div className="col-span-2">
                          <div className="text-slate-500">Linked Parents</div>
                          <div className="text-slate-700">
                            {s.linkedParentNames?.length
                              ? s.linkedParentNames.join(', ')
                              : s.linkedParentUids?.length
                                ? `${s.linkedParentUids.length} Parent Linked`
                                : 'No Parent Linked'}
                          </div>
                        </div>
                      </div>
                      <div>
                        {latestFee ? (
                          <span
                            className={`inline-block px-2 py-0.5 text-[11px] font-semibold uppercase border rounded ${
                              isFeeSettledStatus(latestFee.status)
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : latestFee.status === 'rejected'
                                  ? 'bg-red-50 text-red-800 border-red-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            Fee: {getFeeStatusLabel(latestFee.status)} ({stuFees.length})
                          </span>
                        ) : (
                          <span className="text-slate-400">No Invoice</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-3 px-6">Student ID</th>
                      <th className="py-3 px-6">Name &amp; Status</th>
                      <th className="py-3 px-6">Program</th>
                      <th className="py-3 px-6">Linked Parents</th>
                      <th className="py-3 px-6">Attendance</th>
                      <th className="py-3 px-6">Fee Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredStudents.map((s) => {
                      const stuCourse = courses.find((c) => c.id === s.currentCourseId);
                      const stuAtt = attendance.filter((a) => a.studentUid === s.uid);
                      const stuPresent = stuAtt.filter((a) => a.status === 'present' || a.status === 'late').length;
                      const stuFees = feeRecords.filter((f) => f.studentUid === s.uid);
                      const stuPendingFee = stuFees.find((f) => !isFeeSettledStatus(f.status) && f.status !== 'refunded');
                      const latestFee = stuPendingFee || stuFees[0] || null;
                      const stuDeactivated = isStudentAccountDeactivated(s);
                      return (
                        <tr key={s.uid}>
                          <td className="py-3 px-6 font-mono">{s.studentCode || '—'}</td>
                          <td className="py-3 px-6">
                            <div className="font-semibold text-slate-900 flex items-center gap-2">
                              <span>{s.displayName}</span>
                              {stuDeactivated && (
                                <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase bg-red-100 text-red-800 border border-red-200 rounded">
                                  Deactivated
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 capitalize">
                              {s.gender} · {s.approvalStatus}
                            </div>
                          </td>
                          <td className="py-3 px-6">{stuCourse?.title || s.currentCourseId || '—'}</td>
                          <td className="py-3 px-6 text-slate-600">
                            {s.linkedParentNames?.length
                              ? s.linkedParentNames.join(', ')
                              : s.linkedParentUids?.length
                                ? `${s.linkedParentUids.length} Parent Linked`
                                : 'No Parent Linked'}
                          </td>
                          <td className="py-3 px-6 font-mono">
                            {stuAtt.length === 0 ? '0 classes' : `${stuPresent}/${stuAtt.length} P`}
                          </td>
                          <td className="py-3 px-6">
                            {latestFee ? (
                              <span
                                className={`inline-block px-2 py-0.5 text-[11px] font-semibold uppercase border rounded ${
                                  isFeeSettledStatus(latestFee.status)
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : latestFee.status === 'rejected'
                                      ? 'bg-red-50 text-red-800 border-red-200'
                                      : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                              >
                                {getFeeStatusLabel(latestFee.status)} ({stuFees.length})
                              </span>
                            ) : (
                              <span className="text-slate-400">No Invoice</span>
                            )}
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
        );
      })()}

      {activeTab === 'live-classes' && (() => {
        const selectedSessionBatch = batches.find((b) => b.id === sessionBatchId) || null;
        const studentsInSessionBatch = selectedSessionBatch
          ? assignedStudents.filter(
              (s) => selectedSessionBatch.studentUids.includes(s.uid) || s.assignedBatchIds?.includes(selectedSessionBatch.id)
            )
          : [];
        return (
        <div className="space-y-6">
          {activeZoomSession && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#064E3B]">
                  Active Zoom Video Classroom: {activeZoomSession.title}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveZoomSession(null)}
                  className="text-slate-500 hover:text-slate-800 underline cursor-pointer"
                >
                  Hide Stage
                </button>
              </div>
              <ZoomLiveClassroom
                session={activeZoomSession}
                currentUser={teacher}
                canHost={true}
                theme="emerald"
                onSessionUpdated={(updated) => setActiveZoomSession(updated)}
              />
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {editingSession ? `Edit Live Class: ${editingSession.title}` : 'Schedule or Start Live Zoom Class'}
                </h2>
                <p className="text-xs text-slate-500">
                  {zoomApiConfigured
                    ? 'Zoom Server-to-Server OAuth active — auto-creates Zoom classrooms with screen sharing, Whiteboard, and built-in Browser Video + Audio Recording.'
                    : 'Create Zoom classrooms using Zoom API, pasted Zoom links, or assigned recurring batch rooms — plus built-in Browser Video + Audio Recording.'}
                </p>
                {smsGatewayReady === false && !smsBannerDismissed && (
                  <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 mt-2 flex items-center justify-between gap-2">
                    <span>
                      SMS reminders optional: configure <code className="font-mono">TWILIO_*</code>,{' '}
                      <code className="font-mono">FAST2SMS_API_KEY</code>, or <code className="font-mono">MSG91_*</code> in Secrets to enable automatic 30-min SMS reminders.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSmsBannerDismissed(true);
                        try {
                          localStorage.setItem('dqa_hide_sms_warning', '1');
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
                {smsGatewayReady === true && (
                  <p className="text-[11px] text-emerald-800 mt-1">
                    Automatic 30-minute SMS reminders active via <strong className="uppercase">{smsProviderName}</strong> (includes direct Zoom Join Link).
                  </p>
                )}
              </div>
              {editingSession && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingSession(null);
                    setSessionTitle('');
                    setSessionSubjectName('');
                    setSessionInstructions('');
                    setSessionTargetMode('batch');
                    setSessionTargetStudentUids([]);
                  }}
                  className="text-xs font-semibold text-slate-600 underline cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>
            {batches.length === 0 ? (
              <p className="text-xs text-slate-500">
                No batches assigned to you yet. Ask Admin to assign you to a batch first.
              </p>
            ) : (
              <form onSubmit={(e) => void handleScheduleOrEditLiveSession(e, false)} className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-medium text-slate-700 mb-1">Assigned Batch / Group</label>
                    <select
                      value={sessionBatchId}
                      disabled={Boolean(editingSession)}
                      onChange={(e) => {
                        setSessionBatchId(e.target.value);
                        setSessionTargetStudentUids([]);
                      }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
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
                      placeholder="Subject / Kitaab (e.g. Tajweed)"
                      value={sessionSubjectName}
                      onChange={(e) => setSessionSubjectName(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-medium text-slate-700 mb-1">Class Topic *</label>
                    <input
                      type="text"
                      required
                      placeholder="Class Topic (e.g. Surah Al-Mulk 1-10)"
                      value={sessionTitle}
                      onChange={(e) => setSessionTitle(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Class Date</label>
                    <input
                      type="date"
                      value={sessionDate}
                      onChange={(e) => setSessionDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Start Time</label>
                    <input
                      type="time"
                      value={sessionTime}
                      onChange={(e) => setSessionTime(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Duration (Min)</label>
                    <input
                      type="number"
                      min={10}
                      max={240}
                      value={sessionDuration}
                      onChange={(e) => setSessionDuration(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block font-medium text-slate-700 mb-1">Student Audience</label>
                    <select
                      value={sessionTargetMode}
                      onChange={(e) => setSessionTargetMode(e.target.value as 'batch' | 'selected')}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="batch">Audience: Entire Assigned Group</option>
                      <option value="selected">Audience: Specific Selected Students</option>
                    </select>
                  </div>
                </div>

                {!editingSession && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Custom Zoom Link or 11-Digit Meeting ID (Optional)
                      </label>
                      <input
                        type="text"
                        placeholder="https://zoom.us/j/... or 11-digit Meeting ID"
                        value={sessionMeetingUrl}
                        onChange={(e) => setSessionMeetingUrl(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Meeting Passcode (Optional)</label>
                      <input
                        type="text"
                        placeholder="e.g. 786012"
                        value={sessionPasscode}
                        onChange={(e) => setSessionPasscode(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                      />
                    </div>
                  </div>
                )}

                {sessionTargetMode === 'selected' && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                    <div className="font-semibold text-slate-700">
                      Select Target Students ({sessionTargetStudentUids.length} selected):
                    </div>
                    {studentsInSessionBatch.length === 0 ? (
                      <div className="text-slate-500">No students enrolled in this group yet.</div>
                    ) : (
                      <div className="flex flex-wrap gap-3">
                        {studentsInSessionBatch.map((s) => (
                          <label key={s.uid} className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={sessionTargetStudentUids.includes(s.uid)}
                              onChange={(e) =>
                                setSessionTargetStudentUids((prev) =>
                                  e.target.checked ? [...prev, s.uid] : prev.filter((id) => id !== s.uid)
                                )
                              }
                            />
                            <span>{s.displayName}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Preparation Instructions (Optional)</label>
                  <textarea
                    rows={2}
                    placeholder="Optional class instructions / verses to prepare..."
                    value={sessionInstructions}
                    onChange={(e) => setSessionInstructions(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>

                {!editingSession && (
                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    {zoomApiConfigured && (
                      <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={useZoomApiCreate}
                          onChange={(e) => setUseZoomApiCreate(e.target.checked)}
                        />
                        <span>Auto-create Unique Zoom Meeting via Server-to-Server API</span>
                      </label>
                    )}
                    <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={reuseBatchRoom}
                        onChange={(e) => setReuseBatchRoom(e.target.checked)}
                      />
                      <span>Use Batch&apos;s Recurring Room ID (only if no link/API)</span>
                    </label>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={batches.length === 0 || creatingSession}
                    className="w-full sm:w-auto px-5 py-2 font-semibold bg-[#064E3B] text-white rounded-lg cursor-pointer disabled:opacity-60"
                  >
                    {creatingSession
                      ? 'Saving...'
                      : editingSession
                        ? 'Save Class Changes'
                        : 'Schedule Live Class & Notify'}
                  </button>
                  {!editingSession && (
                    <button
                      type="button"
                      disabled={batches.length === 0 || creatingSession}
                      onClick={(e) => void handleScheduleOrEditLiveSession(e as unknown as FormEvent, true)}
                      className="w-full sm:w-auto px-4 py-2 font-semibold bg-amber-400 text-slate-950 rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      Start Instant Live Class
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>

          {previewRecordingSession && (
            <RecordedLecturePlayer
              session={previewRecordingSession}
              onClose={() => setPreviewRecordingSession(null)}
            />
          )}

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {liveSessions.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">
                No live classes scheduled yet. Schedule one above or click Go Live Now on a group.
              </div>
            ) : (
              liveSessions.map((s) => {
                const targetBatch = batches.find((b) => b.id === s.batchId) || null;
                const attendeeNames = (s.attendeeUids || []).map(
                  (uid) => assignedStudents.find((stu) => stu.uid === uid)?.displayName || uid.slice(0, 8)
                );
                const hasPlayableRecording = Boolean(
                  s.recordingUrl ||
                    s.recordingAudioUrl ||
                    (s.recordingFiles && s.recordingFiles.some((rf) => Boolean(rf.playUrl || rf.downloadUrl)))
                );
                const recBadgeLabel =
                  s.recordingStatus === 'completed' || hasPlayableRecording
                    ? 'RECORDING READY'
                    : s.recordingStatus === 'no_cloud_recording'
                      ? 'NO CLOUD RECORDING'
                      : s.recordingStatus === 'processing'
                        ? 'PROCESSING'
                        : 'NOT RECORDED';
                const recBadgeCls =
                  s.recordingStatus === 'completed' || hasPlayableRecording
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : s.recordingStatus === 'no_cloud_recording'
                      ? 'bg-slate-100 text-slate-700 border border-slate-200'
                      : s.recordingStatus === 'processing'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-slate-50 text-slate-500 border border-slate-200';
                const isPublished = s.recordingPublished !== false;

                return (
                  <div key={s.id} className="p-4 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 text-xs">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="font-bold text-slate-900 flex flex-wrap items-center gap-2">
                        <span>{s.title}</span>
                        {s.subjectName && <span className="text-emerald-800 font-medium">({s.subjectName})</span>}
                        {s.status === 'live' && (
                          <span className="px-2 py-0.5 text-[10px] font-bold uppercase bg-red-600 text-white rounded">
                            LIVE
                          </span>
                        )}
                        {s.status === 'completed' && (
                          <span className="px-2 py-0.5 text-[10px] font-bold uppercase bg-slate-100 text-slate-700 rounded">
                            COMPLETED
                          </span>
                        )}
                        {s.status === 'cancelled' && (
                          <span className="px-2 py-0.5 text-[10px] font-bold uppercase bg-slate-200 text-slate-700 rounded">
                            CANCELLED
                          </span>
                        )}
                        {s.status === 'completed' && (
                          <span className={`px-2 py-0.5 text-[10px] font-semibold uppercase rounded ${recBadgeCls}`}>
                            {recBadgeLabel}
                          </span>
                        )}
                      </div>
                      <div className="text-slate-500 flex flex-wrap items-center gap-2">
                        <span className="tabular-nums">
                          {s.batchName} · {formatSessionDateTime(s.scheduledDate, s.scheduledTime)} · {s.durationMinutes}m · Zoom #{s.zoomMeetingNumber}
                          {s.targetStudentUids?.length ? ` · ${s.targetStudentUids.length} Targeted Student(s)` : ' · Whole Group'}
                          {typeof s.completedDurationMinutes === 'number' ? ` · ${s.completedDurationMinutes}m completed` : ''}
                        </span>
                        {s.status === 'scheduled' && (
                          <span
                            className={`px-2 py-0.5 text-[10px] font-semibold rounded ${
                              s.reminderSent30Min
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {s.reminderSent30Min ? 'SMS Reminder Sent' : 'Auto SMS 30m Before'}
                          </span>
                        )}
                      </div>
                      {s.instructions && <p className="text-slate-600">{s.instructions}</p>}
                      {s.cancelledReason && (
                        <div className="text-red-700">Cancellation reason: {s.cancelledReason}</div>
                      )}
                      {s.recordingStatusNote && (
                        <div className="text-[11px] text-slate-600">{s.recordingStatusNote}</div>
                      )}
                      {attendeeNames.length > 0 && (
                        <div className="text-emerald-800">
                          Joined Attendees ({attendeeNames.length}): {attendeeNames.join(', ')}
                        </div>
                      )}
                      {uploadingSessionRecId === s.id && (
                        <div className="w-full max-w-xs space-y-1 pt-1">
                          <div className="text-[11px] font-medium text-[#064E3B] tabular-nums">
                            Uploading recording... {uploadingSessionRecProgress}%
                          </div>
                          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#064E3B] transition-all"
                              style={{ width: `${uploadingSessionRecProgress}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto lg:justify-end">
                      {s.status !== 'cancelled' && s.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={async () => {
                            setActionError('');
                            try {
                              let targetSession = s;
                              if (isPlaceholderZoomMeetingId(s.zoomMeetingNumber)) {
                                targetSession = await repairLiveSessionRoom(
                                  s,
                                  useZoomApiCreate && zoomApiConfigured
                                );
                              }
                              const patchPayload = !Array.isArray(targetSession.allowedStudentUids) && targetBatch
                                ? resolveSessionTargetRecipients({
                                    batch: targetBatch,
                                    students: assignedStudents,
                                    targetStudentUids: targetSession.targetStudentUids,
                                  })
                                : null;
                              const updatedSession: MadrasaLiveSession = {
                                ...targetSession,
                                status: 'live',
                                ...(patchPayload ? patchPayload : {}),
                              };
                              await updateDoc(doc(db, 'live_sessions', targetSession.id), {
                                status: 'live',
                                ...(!targetSession.startedAt ? { startedAt: serverTimestamp() } : {}),
                                ...(patchPayload ? patchPayload : {}),
                                updatedAt: serverTimestamp(),
                              });
                              const batchStudents = assignedStudents.filter(
                                (stu) =>
                                  targetBatch?.studentUids.includes(stu.uid) ||
                                  stu.assignedBatchIds?.includes(targetSession.batchId)
                              );
                              await notifyBatchLiveClassStarted({
                                session: updatedSession,
                                batch: targetBatch,
                                students: batchStudents,
                              });
                              setActiveZoomSession(updatedSession);
                              setActionNotice(`"${targetSession.title}" is LIVE. Students & parents notified.`);
                            } catch (err) {
                              setActionError(err instanceof Error ? err.message : 'Unable to start live class.');
                            }
                          }}
                          className="w-full sm:w-auto px-3.5 py-2 bg-[#064E3B] text-white font-semibold rounded-lg cursor-pointer text-center"
                        >
                          Start / Open Zoom
                        </button>
                      )}
                      {s.status === 'scheduled' && (
                        <>
                          <button
                            type="button"
                            disabled={sendingSmsSessionId === s.id}
                            onClick={async () => {
                              setSendingSmsSessionId(s.id);
                              setActionError('');
                              try {
                                const smsRes = await sendManualClassSmsReminder(s, assignedStudents);
                                setActionNotice(
                                  `Sent ${smsRes.sentCount} SMS reminder(s) via ${smsRes.provider.toUpperCase()} for "${s.title}"${
                                    smsRes.skippedNoPhoneCount > 0
                                      ? ` (${smsRes.skippedNoPhoneCount} skipped — missing mobile number)`
                                      : ''
                                  }.`
                                );
                              } catch (err) {
                                setActionError(
                                  err instanceof Error ? err.message : 'Unable to send SMS reminder.'
                                );
                              } finally {
                                setSendingSmsSessionId(null);
                              }
                            }}
                            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 border border-amber-300 bg-amber-50 text-amber-900 font-medium rounded-lg hover:bg-amber-100 cursor-pointer disabled:opacity-60"
                          >
                            <Bell className="w-3 h-3" />
                            <span>
                              {sendingSmsSessionId === s.id ? 'Sending SMS...' : 'Send SMS Reminder'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSession(s);
                              setSessionBatchId(s.batchId);
                              setSessionTitle(s.title);
                              setSessionSubjectName(s.subjectName || '');
                              setSessionInstructions(s.instructions || '');
                              setSessionDate(s.scheduledDate);
                              setSessionTime(s.scheduledTime);
                              setSessionDuration(s.durationMinutes);
                              if (s.targetStudentUids && s.targetStudentUids.length > 0) {
                                setSessionTargetMode('selected');
                                setSessionTargetStudentUids(s.targetStudentUids);
                              } else {
                                setSessionTargetMode('batch');
                                setSessionTargetStudentUids([]);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            <Edit2 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            disabled={cancellingSessionId === s.id}
                            onClick={async () => {
                              setCancellingSessionId(s.id);
                              setActionError('');
                              try {
                                await cancelLiveClassSession({ session: s });
                                setActionNotice(`Cancelled "${s.title}" and notified students & parents.`);
                              } catch (err) {
                                setActionError(err instanceof Error ? err.message : 'Unable to cancel live class.');
                              } finally {
                                setCancellingSessionId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-red-200 text-red-700 rounded-lg hover:bg-red-50 cursor-pointer"
                          >
                            <XCircle className="w-3 h-3" />
                            <span>Cancel</span>
                          </button>
                        </>
                      )}
                      {targetBatch &&
                        assignedStudents.some(
                          (stu) => targetBatch.studentUids.includes(stu.uid) || stu.assignedBatchIds?.includes(targetBatch.id)
                        ) &&
                        s.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={async () => {
                              setActionError('');
                              try {
                                const batchStudents = assignedStudents.filter(
                                  (stu) => targetBatch.studentUids.includes(stu.uid) || stu.assignedBatchIds?.includes(targetBatch.id)
                                );
                                await markBatchAttendance({
                                  teacher,
                                  batch: targetBatch,
                                  date: s.scheduledDate || new Date().toISOString().slice(0, 10),
                                  entries: batchStudents.map((stu) => ({
                                    studentUid: stu.uid,
                                    studentName: stu.displayName,
                                    parentUid: stu.linkedParentUids?.[0],
                                    linkedParentUids: stu.linkedParentUids,
                                    status: 'present',
                                  })),
                                });
                                setActionNotice(`Marked ${batchStudents.length} student(s) present for ${s.batchName}.`);
                              } catch (err) {
                                setActionError(err instanceof Error ? err.message : 'Unable to mark batch attendance.');
                              }
                            }}
                            className="px-3 py-1.5 border border-emerald-300 text-emerald-800 rounded-lg hover:bg-emerald-50 cursor-pointer"
                          >
                            Mark Present
                          </button>
                        )}
                      {s.status === 'live' && (
                        <>
                          <input
                            type="url"
                            placeholder="Optional recording URL..."
                            value={sessionRecordingMap[s.id] || ''}
                            onChange={(e) =>
                              setSessionRecordingMap((p) => ({ ...p, [s.id]: e.target.value }))
                            }
                            className="px-2.5 py-1.5 border border-slate-200 rounded-lg w-40"
                          />
                          <input
                            type="number"
                            min={5}
                            max={240}
                            placeholder="Mins"
                            value={sessionDurationMap[s.id] ?? s.durationMinutes}
                            onChange={(e) =>
                              setSessionDurationMap((p) => ({ ...p, [s.id]: Number(e.target.value) }))
                            }
                            className="px-2 py-1.5 border border-slate-200 rounded-lg w-16 font-mono"
                          />
                          <button
                            type="button"
                            disabled={endingSessionId === s.id}
                            onClick={async () => {
                              setEndingSessionId(s.id);
                              setActionError('');
                              try {
                                await endZoomLiveSession({
                                  session: s,
                                  completedDurationMinutes: sessionDurationMap[s.id] ?? s.durationMinutes,
                                });
                                if (sessionRecordingMap[s.id]?.trim()) {
                                  await attachSessionRecording({
                                    sessionId: s.id,
                                    recordingUrl: sessionRecordingMap[s.id].trim(),
                                    recordingSource: 'manual_upload',
                                    recordingPublished: true,
                                  });
                                }
                                if (activeZoomSession?.id === s.id) setActiveZoomSession(null);
                                setActionNotice(`Ended "${s.title}". You can record, sync Zoom Cloud, or upload a class recording below.`);
                              } catch (err) {
                                setActionError(err instanceof Error ? err.message : 'Unable to end live session.');
                              } finally {
                                setEndingSessionId(null);
                              }
                            }}
                            className="px-3 py-1.5 border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50"
                          >
                            {endingSessionId === s.id ? 'Ending...' : 'End Class'}
                          </button>
                        </>
                      )}
                      {s.status === 'completed' && (
                        <>
                          {hasPlayableRecording && (
                            <>
                              <button
                                type="button"
                                onClick={() => setPreviewRecordingSession(s)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#064E3B] text-white font-semibold rounded-lg hover:bg-[#053d2e] cursor-pointer"
                              >
                                <Video className="w-3.5 h-3.5" />
                                <span>Watch Recording</span>
                              </button>
                              <button
                                type="button"
                                disabled={togglingRecPublishId === s.id}
                                onClick={async () => {
                                  setTogglingRecPublishId(s.id);
                                  try {
                                    await toggleSessionRecordingPublished(s.id, !isPublished);
                                    setActionNotice(
                                      !isPublished
                                        ? `Published recording for "${s.title}" to Students.`
                                        : `Hid recording for "${s.title}" from Students.`
                                    );
                                  } catch (err) {
                                    setActionError(err instanceof Error ? err.message : 'Unable to toggle visibility.');
                                  } finally {
                                    setTogglingRecPublishId(null);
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
                          <label className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer font-medium">
                            <Upload className="w-3 h-3" />
                            <span>
                              {uploadingSessionRecId === s.id
                                ? `${uploadingSessionRecProgress}%`
                                : hasPlayableRecording
                                  ? 'Replace Video/Audio'
                                  : 'Upload Recording'}
                            </span>
                            <input
                              type="file"
                              accept="video/*,audio/*,.mp4,.webm,.m4a,.mp3,.wav"
                              disabled={uploadingSessionRecId === s.id}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) void handleManualSessionRecordingUpload(s, file);
                                e.target.value = '';
                              }}
                              className="sr-only"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={syncingRecordingId === s.id}
                            onClick={async () => {
                              setSyncingRecordingId(s.id);
                              setActionError('');
                              try {
                                const synced = await syncZoomSessionRecordings({
                                  session: s,
                                  canPersistToFirestore: true,
                                });
                                setActionNotice(
                                  synced.recordingUrl || synced.recordingAudioUrl
                                    ? `Cloud recording synced for "${s.title}".`
                                    : synced.statusNote || `Recording status for "${s.title}": ${synced.recordingStatus}.`
                                );
                              } catch (err) {
                                setActionError(err instanceof Error ? err.message : 'Unable to sync Zoom cloud recordings.');
                              } finally {
                                setSyncingRecordingId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 border border-emerald-200 text-emerald-800 rounded-lg hover:bg-emerald-50 cursor-pointer"
                          >
                            <RefreshCw className={`w-3 h-3 ${syncingRecordingId === s.id ? 'animate-spin' : ''}`} />
                            <span>{syncingRecordingId === s.id ? 'Syncing...' : 'Sync Zoom'}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
        );
      })()}

      {activeTab === 'audio-lessons' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Record or Upload Teacher Audio Sabak Lesson</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Students in your batch can listen to this Sabak directly in their Student Portal and send back their own recorded recitation.
              </p>
            </div>
            <form onSubmit={(e) => void handleUploadAudioLesson(e)} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Target Batch</label>
                <select
                  value={audioBatchId}
                  onChange={(e) => {
                    setAudioBatchId(e.target.value);
                    const b = batches.find((x) => x.id === e.target.value);
                    if (b) setAudioCourseId(b.courseId);
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Select Batch (or Course-wide)...</option>
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.studentUids.length} {b.studentUids.length === 1 ? 'student' : 'students'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Course</label>
                <select
                  value={audioCourseId}
                  onChange={(e) => setAudioCourseId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Lesson Title *</label>
                <input
                  type="text"
                  required
                  placeholder="Lesson Title (e.g. Sabak 5: Surah Al-Mulk 1-5)"
                  value={audioLessonTitle}
                  onChange={(e) => setAudioLessonTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Surah / Qaida Reference *</label>
                <input
                  type="text"
                  required
                  placeholder="Surah / Qaida Lesson Reference"
                  value={audioSurah}
                  onChange={(e) => setAudioSurah(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <AudioRecorder
                  label="Record Sabak Directly with Microphone (or Upload File Below)"
                  onAudioReady={(blob, dur) => {
                    setAudioLessonBlob({ blob, duration: dur });
                    setAudioFile(null);
                  }}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Or Choose Pre-recorded Audio File (MP3/WAV/M4A)</label>
                <input
                  key={audioFileKey}
                  type="file"
                  accept="audio/*"
                  onChange={(e) => {
                    setAudioFile(e.target.files?.[0] || null);
                    if (e.target.files?.[0]) setAudioLessonBlob(null);
                  }}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Listening &amp; Tajweed Instructions</label>
                <textarea
                  rows={2}
                  placeholder="Listening & Tajweed instructions for students..."
                  value={audioDesc}
                  onChange={(e) => setAudioDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={uploadingAudio || (!audioFile && !audioLessonBlob)}
                className="sm:w-fit px-5 py-2 font-semibold bg-[#064E3B] text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                {uploadingAudio ? 'Publishing Sabak...' : 'Publish Audio Sabak to Students'}
              </button>
            </form>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {audioLessons.map((l) => (
              <div key={l.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">{l.title}</div>
                    <div className="text-xs text-slate-500">
                      {l.surahOrLesson} · {l.courseTitle}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm(`Permanently delete audio lesson "${l.title}" from storage and database?`)) return;
                      try {
                        await deleteAudioLessonPermanently({ actor: teacher, lesson: l });
                        setActionNotice(`Deleted audio lesson "${l.title}".`);
                      } catch (err) {
                        setActionError(err instanceof Error ? err.message : 'Unable to delete audio lesson.');
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>
                </div>
                <AudioPlayer src={l.audioUrl} knownDuration={l.durationSeconds} />
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'recorded-lessons' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">Publish Recorded Video Lesson</h2>
            <form onSubmit={(e) => void handleUploadRecordedVideo(e)} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Course</label>
                <select
                  value={vidCourseId}
                  onChange={(e) => setVidCourseId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Chapter / Unit Name *</label>
                <input
                  type="text"
                  required
                  placeholder="Chapter Name (e.g. Chapter 2: Madd Rules)"
                  value={vidChapter}
                  onChange={(e) => setVidChapter(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Lesson Title *</label>
                <input
                  type="text"
                  required
                  placeholder="Lesson Title"
                  value={vidTitle}
                  onChange={(e) => setVidTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Duration (Minutes)</label>
                <input
                  type="number"
                  min={1}
                  placeholder="Duration (min)"
                  value={vidDuration}
                  onChange={(e) => setVidDuration(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Upload Video File (MP4 / WebM)</label>
                <input
                  key={vidFileKey}
                  type="file"
                  accept="video/*"
                  onChange={(e) => setVidFile(e.target.files?.[0] || null)}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Or Hosted Video URL</label>
                <input
                  type="url"
                  placeholder="https://... (MP4 or hosted video link)"
                  value={vidUrl}
                  onChange={(e) => setVidUrl(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Lesson Summary</label>
                <textarea
                  rows={2}
                  placeholder="Lesson summary..."
                  value={vidDesc}
                  onChange={(e) => setVidDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={uploadingVideo}
                className="sm:w-fit px-5 py-2 font-semibold bg-[#064E3B] text-white rounded-lg cursor-pointer disabled:opacity-60"
              >
                {uploadingVideo
                  ? vidUploadProgress > 0
                    ? `Publishing... ${vidUploadProgress}%`
                    : 'Publishing...'
                  : 'Publish Recorded Lesson'}
              </button>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">Recorded Live Classes &amp; Past Lectures</h3>
              <p className="text-xs text-slate-500">
                Manage recordings captured from your live classes (In-App Recorder, Zoom Cloud, or manual uploads)
              </p>
            </div>
            {previewRecordingSession && (
              <div className="p-4 border-b border-slate-200 bg-slate-50">
                <RecordedLecturePlayer
                  session={previewRecordingSession}
                  onClose={() => setPreviewRecordingSession(null)}
                />
              </div>
            )}
            {liveSessions.filter((s) => s.status === 'completed' || s.recordingUrl || s.recordingAudioUrl).length === 0 ? (
              <div className="p-6 text-xs text-slate-500">
                Completed live classes will appear here so you can attach or preview recordings.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {liveSessions
                  .filter((s) => s.status === 'completed' || s.recordingUrl || s.recordingAudioUrl)
                  .map((s) => {
                    const hasPlayable = Boolean(
                      s.recordingUrl ||
                        s.recordingAudioUrl ||
                        (s.recordingFiles && s.recordingFiles.some((rf) => Boolean(rf.playUrl || rf.downloadUrl)))
                    );
                    const isPublished = s.recordingPublished !== false;
                    return (
                      <div key={`rec-lib-${s.id}`} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="space-y-1 min-w-0">
                          <div className="font-bold text-slate-900">
                            {s.title} {s.subjectName ? `· ${s.subjectName}` : ''}
                          </div>
                          <div className="text-slate-500 tabular-nums">
                            {s.batchName} · {formatSessionDateTime(s.scheduledDate, s.scheduledTime)} ·{' '}
                            {s.recordingSource ? s.recordingSource.replace(/_/g, ' ') : 'No recording yet'}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {hasPlayable && (
                            <>
                              <button
                                type="button"
                                onClick={() => setPreviewRecordingSession(s)}
                                className="px-3 py-1.5 bg-[#064E3B] text-white font-semibold rounded-lg cursor-pointer"
                              >
                                Watch / Listen
                              </button>
                              <button
                                type="button"
                                disabled={togglingRecPublishId === s.id}
                                onClick={async () => {
                                  setTogglingRecPublishId(s.id);
                                  try {
                                    await toggleSessionRecordingPublished(s.id, !isPublished);
                                  } finally {
                                    setTogglingRecPublishId(null);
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
                          <label className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer font-medium">
                            <Upload className="w-3 h-3" />
                            <span>
                              {uploadingSessionRecId === s.id
                                ? `${uploadingSessionRecProgress}%`
                                : hasPlayable
                                  ? 'Replace File'
                                  : 'Upload Video/Audio'}
                            </span>
                            <input
                              type="file"
                              accept="video/*,audio/*,.mp4,.webm,.m4a,.mp3,.wav"
                              disabled={uploadingSessionRecId === s.id}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) void handleManualSessionRecordingUpload(s, file);
                                e.target.value = '';
                              }}
                              className="sr-only"
                            />
                          </label>
                          {hasPlayable && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (!window.confirm(`Permanently delete recording for "${s.title}"?`)) return;
                                try {
                                  await deleteSessionRecordingPermanently({ actor: teacher, session: s });
                                  setActionNotice(`Recording deleted for "${s.title}".`);
                                } catch (err) {
                                  setActionError(err instanceof Error ? err.message : 'Unable to delete recording.');
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-red-200 text-red-700 rounded-lg hover:bg-red-50 cursor-pointer font-medium"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete Recording</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {recordedLessons.map((v) => (
              <div key={v.id} className="bg-white border border-slate-200 rounded-xl p-4 text-xs space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900 text-sm">{v.title}</div>
                    <div className="text-slate-500">{v.courseTitle} · {v.chapterName} · {v.durationMinutes} min</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm(`Permanently delete video lesson "${v.title}" from storage and database?`)) return;
                      try {
                        await deleteRecordedLessonPermanently({ actor: teacher, lesson: v });
                        setActionNotice(`Deleted video "${v.title}".`);
                      } catch (err) {
                        setActionError(err instanceof Error ? err.message : 'Unable to delete video.');
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>
                </div>
                <video src={v.videoUrl} controls className="w-full rounded-lg max-h-56 bg-slate-950" />
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'audio-submissions' && (() => {
        const filteredSubs =
          audioSubFilter === 'pending_review'
            ? audioSubmissions.filter((s) => s.status === 'pending_review')
            : audioSubmissions;
        return (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Student Recorded Sabak Submissions</h2>
                <p className="text-xs text-slate-500">
                  Listen to student recitations sent from the Student Portal and reply with Tajweed marks &amp; voice corrections.
                </p>
              </div>
              <div className="inline-flex border border-slate-200 rounded-lg overflow-hidden text-xs">
                <button
                  type="button"
                  onClick={() => setAudioSubFilter('all')}
                  className={`px-3 py-1.5 font-medium cursor-pointer ${
                    audioSubFilter === 'all' ? 'bg-[#064E3B] text-white' : 'bg-white text-slate-700'
                  }`}
                >
                  All ({audioSubmissions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAudioSubFilter('pending_review')}
                  className={`px-3 py-1.5 font-medium cursor-pointer border-l border-slate-200 ${
                    audioSubFilter === 'pending_review' ? 'bg-[#064E3B] text-white' : 'bg-white text-slate-700'
                  }`}
                >
                  Pending ({pendingAudioCount})
                </button>
              </div>
            </div>

            {filteredSubs.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                No student audio recitations in this view yet.
              </div>
            ) : (
              filteredSubs.map((sub) => (
                <div key={sub.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold text-slate-900 text-sm">
                        {sub.studentName} — {sub.title}
                      </div>
                      <div className="text-slate-500">{sub.surahOrAyah} · {sub.courseTitle}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-mono font-semibold uppercase ${
                        sub.status === 'approved'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : sub.status === 're_record_requested'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-blue-50 text-blue-800 border border-blue-200'
                      }`}
                    >
                      {sub.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <AudioPlayer
                    src={sub.studentAudioUrl}
                    title="Student Quran Recitation"
                    knownDuration={sub.durationSeconds}
                  />

                  {(sub.status === 'approved' || sub.status === 're_record_requested') && (
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-3.5 text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-emerald-950">Saved Review Summary</span>
                        {typeof sub.tajweedScore === 'number' && (
                          <span className="font-mono font-bold tabular-nums text-emerald-900">
                            Score: {sub.tajweedScore}/100
                          </span>
                        )}
                      </div>
                      {sub.teacherFeedback && (
                        <p className="text-slate-800">{sub.teacherFeedback}</p>
                      )}
                      {sub.teacherFeedbackAudioUrl && (
                        <AudioPlayer
                          src={sub.teacherFeedbackAudioUrl}
                          title="Saved Teacher Voice Feedback"
                        />
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                    <div className="sm:col-span-3">
                      <label className="block font-medium text-slate-700 mb-1">
                        Teacher Remarks / Tajweed Feedback
                      </label>
                      <input
                        type="text"
                        placeholder="Tajweed corrections & feedback..."
                        value={reviewFeedbackMap[sub.id] ?? sub.teacherFeedback ?? ''}
                        onChange={(e) =>
                          setReviewFeedbackMap((p) => ({ ...p, [sub.id]: e.target.value }))
                        }
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Marks / Score (out of 100)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        placeholder="Score /100"
                        value={reviewScoreMap[sub.id] ?? sub.tajweedScore ?? 90}
                        onChange={(e) =>
                          setReviewScoreMap((p) => ({ ...p, [sub.id]: Number(e.target.value) }))
                        }
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  <AudioRecorder
                    label="Optional Teacher Voice Feedback"
                    onAudioReady={(blob) =>
                      setVoiceFeedbackMap((p) => ({ ...p, [sub.id]: blob }))
                    }
                  />

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={reviewingSubId === sub.id}
                      onClick={async () => {
                        setReviewingSubId(sub.id);
                        setActionError('');
                        try {
                          let fbUrl: string | undefined;
                          if (voiceFeedbackMap[sub.id]) {
                            const up = await uploadAudioBlob(
                              `academy/teacher_feedback`,
                              voiceFeedbackMap[sub.id]
                            );
                            fbUrl = up.downloadUrl;
                          }
                          await reviewAudioSubmission({
                            submission: sub,
                            status: 'approved',
                            teacherFeedback:
                              reviewFeedbackMap[sub.id] ?? sub.teacherFeedback ?? 'MashaAllah, recitation approved.',
                            tajweedScore: reviewScoreMap[sub.id] ?? sub.tajweedScore ?? 90,
                            teacherFeedbackAudioUrl: fbUrl || sub.teacherFeedbackAudioUrl,
                          });
                          setActionNotice(
                            sub.status === 'pending_review'
                              ? `Approved ${sub.studentName}'s Sabak and notified student & parent.`
                              : `Updated feedback for ${sub.studentName}'s Sabak.`
                          );
                        } catch (err) {
                          setActionError(err instanceof Error ? err.message : 'Unable to save Sabak review.');
                        } finally {
                          setReviewingSubId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#064E3B] text-white rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {reviewingSubId === sub.id
                          ? 'Saving...'
                          : sub.status === 'pending_review'
                            ? 'Approve Sabak'
                            : 'Update Feedback'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={reviewingSubId === sub.id}
                      onClick={async () => {
                        setReviewingSubId(sub.id);
                        setActionError('');
                        try {
                          let fbUrl: string | undefined;
                          if (voiceFeedbackMap[sub.id]) {
                            const up = await uploadAudioBlob(
                              `academy/teacher_feedback`,
                              voiceFeedbackMap[sub.id]
                            );
                            fbUrl = up.downloadUrl;
                          }
                          await reviewAudioSubmission({
                            submission: sub,
                            status: 're_record_requested',
                            teacherFeedback:
                              reviewFeedbackMap[sub.id] ?? sub.teacherFeedback ?? 'Please review Makharij and re-record.',
                            tajweedScore: reviewScoreMap[sub.id] ?? sub.tajweedScore ?? 65,
                            teacherFeedbackAudioUrl: fbUrl || sub.teacherFeedbackAudioUrl,
                          });
                          setActionNotice(`Requested re-recording from ${sub.studentName} and sent feedback.`);
                        } catch (err) {
                          setActionError(err instanceof Error ? err.message : 'Unable to send re-recording request.');
                        } finally {
                          setReviewingSubId(null);
                        }
                      }}
                      className="px-4 py-2 text-xs font-medium bg-amber-100 text-amber-900 rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      Request Re-recording
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        );
      })()}

      {activeTab === 'homework' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">Assign Homework</h2>
            <form onSubmit={(e) => void handleCreateHomework(e)} className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <select
                value={hwBatchId}
                onChange={(e) => setHwBatchId(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Homework Title"
                value={hwTitle}
                onChange={(e) => setHwTitle(e.target.value)}
                className="sm:col-span-2 px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                type="date"
                value={hwDueDate}
                onChange={(e) => setHwDueDate(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <textarea
                rows={2}
                required
                placeholder="Homework instructions..."
                value={hwInstructions}
                onChange={(e) => setHwInstructions(e.target.value)}
                className="sm:col-span-3 px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                type="number"
                min={5}
                value={hwMaxMarks}
                onChange={(e) => setHwMaxMarks(Number(e.target.value))}
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
              <input
                key={hwFileKey}
                type="file"
                onChange={(e) => setHwFile(e.target.files?.[0] || null)}
                className="sm:col-span-2 px-3 py-1.5 border border-slate-200 rounded-lg text-xs"
              />
              <button
                type="submit"
                disabled={batches.length === 0}
                className="sm:col-span-2 sm:w-fit px-5 py-2 font-semibold bg-[#064E3B] text-white rounded-lg cursor-pointer"
              >
                Assign Homework
              </button>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Student Homework Submissions ({hwSubmissions.length})</h3>
            {hwSubmissions.map((sub) => (
              <div key={sub.id} className="border border-slate-200 rounded-lg p-4 text-xs space-y-2">
                <div className="flex justify-between font-bold">
                  <span>{sub.studentName} — {sub.homeworkTitle}</span>
                  <span className="uppercase font-mono">{sub.status}</span>
                </div>
                <p className="text-slate-600">{sub.notes}</p>
                {sub.fileUrl && isSafeAcademyUrl(sub.fileUrl) && (
                  <a href={sub.fileUrl} target="_blank" rel="noreferrer" className="text-emerald-700 underline">
                    Download Attachment ({sub.fileName})
                  </a>
                )}
                {sub.status === 'submitted' ? (
                  <div className="flex flex-wrap gap-2 pt-2">
                    <input
                      type="number"
                      placeholder="Marks"
                      value={hwMarksMap[sub.id] ?? 18}
                      onChange={(e) => setHwMarksMap((p) => ({ ...p, [sub.id]: Number(e.target.value) }))}
                      className="w-24 px-2 py-1.5 border border-slate-200 rounded-lg font-mono"
                    />
                    <input
                      type="text"
                      placeholder="Teacher comment..."
                      value={hwCommentMap[sub.id] || ''}
                      onChange={(e) => setHwCommentMap((p) => ({ ...p, [sub.id]: e.target.value }))}
                      className="flex-1 px-3 py-1.5 border border-slate-200 rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={gradingHwSubId === sub.id}
                      onClick={async () => {
                        setGradingHwSubId(sub.id);
                        setActionError('');
                        try {
                          const score = hwMarksMap[sub.id] ?? 18;
                          await gradeHomeworkSubmission({
                            submission: sub,
                            marksObtained: score,
                            grade: score >= 16 ? 'A' : 'B',
                            teacherComment: hwCommentMap[sub.id] || 'Good work, BarakAllahu Feek.',
                          });
                          setActionNotice(`Graded homework for ${sub.studentName}.`);
                        } catch (err) {
                          setActionError(err instanceof Error ? err.message : 'Unable to save homework grade.');
                        } finally {
                          setGradingHwSubId(null);
                        }
                      }}
                      className="px-3 py-1.5 bg-[#064E3B] text-white rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {gradingHwSubId === sub.id ? 'Saving...' : 'Save Grade'}
                    </button>
                  </div>
                ) : (
                  <div className="text-emerald-800 font-medium">
                    Graded: {sub.marksObtained} ({sub.grade}) — {sub.teacherComment}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'attendance' && (() => {
        const selectedAttBatch = batches.find((b) => b.id === attBatchId) || null;
        const batchStudents = selectedAttBatch
          ? assignedStudents.filter(
              (s) => selectedAttBatch.studentUids.includes(s.uid) || s.assignedBatchIds?.includes(selectedAttBatch.id)
            )
          : [];
        const sessionsOnDate = liveSessions.filter(
          (ls) => ls.batchId === attBatchId && ls.scheduledDate === attDate && ls.status !== 'cancelled'
        );
        const nowTime = Date.now();
        const cutoffDays = attReportPeriod === 'daily' ? 1 : attReportPeriod === 'weekly' ? 7 : 30;
        const filteredAttReport = attendance.filter((a) => {
          if (attBatchId && a.batchId !== attBatchId) return false;
          const dMs = new Date(`${a.date}T00:00:00`).getTime();
          if (Number.isNaN(dMs)) return true;
          return nowTime - dMs <= cutoffDays * 86400000;
        });
        const reportPresent = filteredAttReport.filter((a) => a.status === 'present' || a.status === 'late').length;
        const reportAbsent = filteredAttReport.filter((a) => a.status === 'absent').length;

        return (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">Mark Daily Batch Attendance</h2>
              <div className="flex items-center gap-2 text-xs">
                <select
                  value={attBatchId}
                  onChange={(e) => setAttBatchId(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
                <input
                  type="date"
                  value={attDate}
                  onChange={(e) => setAttDate(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
              {batchStudents.length === 0 ? (
                <div className="p-6 text-xs text-slate-500">No students enrolled in this group yet.</div>
              ) : (
                batchStudents.map((stu) => {
                  const joinedZoom = sessionsOnDate.some((ls) => ls.attendeeUids?.includes(stu.uid));
                  return (
                    <div key={stu.uid} className="p-3 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="font-semibold text-slate-900 flex items-center gap-2">
                          <span>{stu.displayName}</span>
                          {joinedZoom && (
                            <span className="px-1.5 py-0.5 text-[10px] font-mono bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
                              Joined Zoom
                            </span>
                          )}
                        </div>
                        <div className="text-slate-500 font-mono">{stu.studentCode || stu.uid.slice(0, 8)}</div>
                      </div>
                      <select
                        value={attStatusMap[stu.uid] || 'present'}
                        onChange={(e) =>
                          setAttStatusMap((p) => ({
                            ...p,
                            [stu.uid]: e.target.value as AttendanceStatus,
                          }))
                        }
                        className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="present">Present</option>
                        <option value="absent">Absent</option>
                        <option value="late">Late</option>
                        <option value="leave">Leave</option>
                        <option value="excused">Excused</option>
                      </select>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs text-emerald-700 font-medium">{attSavedMsg}</span>
              <button
                type="button"
                disabled={batchStudents.length === 0}
                onClick={() => void handleSaveAttendance()}
                className="px-5 py-2 text-xs font-semibold bg-[#064E3B] text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                Save Attendance
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Batch Attendance Report</h3>
                <p className="text-xs text-slate-500">
                  Records: {filteredAttReport.length} · Present/Late: {reportPresent} · Absent: {reportAbsent}
                </p>
              </div>
              <div className="inline-flex border border-slate-200 rounded-lg overflow-hidden text-xs">
                {(['daily', 'weekly', 'monthly'] as const).map((period, idx) => (
                  <button
                    key={period}
                    type="button"
                    onClick={() => setAttReportPeriod(period)}
                    className={`px-3 py-1.5 capitalize font-medium cursor-pointer ${
                      idx > 0 ? 'border-l border-slate-200 ' : ''
                    }${attReportPeriod === period ? 'bg-[#064E3B] text-white' : 'bg-white text-slate-700'}`}
                  >
                    {period}
                  </button>
                ))}
              </div>
            </div>
            {filteredAttReport.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">No attendance history in this period.</div>
            ) : (
              <>
                <div className="lg:hidden divide-y divide-slate-200">
                  {filteredAttReport.slice(0, 40).map((r) => (
                    <div key={r.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">{r.studentName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {r.date} · {r.batchName}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 uppercase font-semibold text-[11px] shrink-0">
                        {r.status}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="py-2.5 px-6 whitespace-nowrap">Date</th>
                        <th className="py-2.5 px-6">Student</th>
                        <th className="py-2.5 px-6 whitespace-nowrap">Group</th>
                        <th className="py-2.5 px-6">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredAttReport.slice(0, 40).map((r) => (
                        <tr key={r.id}>
                          <td className="py-2.5 px-6 font-mono whitespace-nowrap">{r.date}</td>
                          <td className="py-2.5 px-6 font-semibold">{r.studentName}</td>
                          <td className="py-2.5 px-6 whitespace-nowrap">{r.batchName}</td>
                          <td className="py-2.5 px-6 uppercase font-semibold">{r.status}</td>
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
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">Update Student Learning Progress</h2>
            <form onSubmit={(e) => void handleSaveProgress(e)} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <select
                required
                value={progStudentUid}
                onChange={(e) => setProgStudentUid(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select Student...</option>
                {assignedStudents.map((s) => (
                  <option key={s.uid} value={s.uid}>{s.displayName}</option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Current Lesson (e.g. Takhti 7)"
                value={progLesson}
                onChange={(e) => setProgLesson(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                type="number"
                min={0}
                placeholder="Completed Lessons"
                value={progCompleted}
                onChange={(e) => setProgCompleted(Number(e.target.value))}
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
              <input
                type="text"
                placeholder="Memorization Surah"
                value={progSurah}
                onChange={(e) => setProgSurah(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                type="number"
                min={0}
                max={100}
                placeholder="Reading Accuracy %"
                value={progAccuracy}
                onChange={(e) => setProgAccuracy(Number(e.target.value))}
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
              <input
                type="number"
                min={0}
                max={100}
                placeholder="Tajweed Score %"
                value={progTajweed}
                onChange={(e) => setProgTajweed(Number(e.target.value))}
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
              <input
                type="text"
                placeholder="Revision notes..."
                value={progNotes}
                onChange={(e) => setProgNotes(e.target.value)}
                className="sm:col-span-3 px-3 py-2 border border-slate-200 rounded-lg"
              />
              <button
                type="submit"
                className="sm:w-fit px-5 py-2 font-semibold bg-[#064E3B] text-white rounded-lg cursor-pointer"
              >
                Save Progress Update
              </button>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {progressRecords.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">No student learning progress recorded yet.</div>
            ) : (
              <>
                <div className="lg:hidden divide-y divide-slate-200">
                  {progressRecords.map((p) => (
                    <div key={p.id} className="p-4 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900">{p.studentName}</div>
                          <div className="text-[11px] text-slate-500">Lesson: {p.currentLesson}</div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono font-bold shrink-0">
                          {p.overallPct}%
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                        <div>
                          <div className="text-slate-500">Tajweed Score</div>
                          <div className="font-mono font-semibold text-slate-900">{p.tajweedScorePct}%</div>
                        </div>
                        <div>
                          <div className="text-slate-500">Overall Completion</div>
                          <div className="font-mono font-bold text-emerald-700">{p.overallPct}%</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="py-3 px-5">Student</th>
                        <th className="py-3 px-5">Current Lesson</th>
                        <th className="py-3 px-5">Tajweed</th>
                        <th className="py-3 px-5 text-right">Overall</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {progressRecords.map((p) => (
                        <tr key={p.id}>
                          <td className="py-3 px-5 font-semibold">{p.studentName}</td>
                          <td className="py-3 px-5">{p.currentLesson}</td>
                          <td className="py-3 px-5 font-mono">{p.tajweedScorePct}%</td>
                          <td className="py-3 px-5 text-right font-mono font-bold">{p.overallPct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {activeTab === 'exams' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">Create Exam</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const batch = batches.find((b) => b.id === examBatchId);
                if (!batch) return;
                setActionError('');
                try {
                  const id = sanitizeId(`exm-${Date.now()}`);
                  await setDoc(doc(db, 'exams', id), {
                    id,
                    courseId: batch.courseId,
                    courseTitle: batch.courseTitle,
                    batchId: batch.id,
                    batchName: batch.name,
                    title: examTitle,
                    subjectName: examSubject,
                    examDate,
                    maxMarks: examMaxMarks,
                    passingMarks: Math.round(examMaxMarks * 0.4),
                    teacherUid: teacher.uid,
                    teacherName: teacher.displayName,
                    createdAt: serverTimestamp(),
                  });
                  setResExamId(id);
                  setExamTitle('');
                  setActionNotice('Exam created.');
                } catch (err) {
                  setActionError(err instanceof Error ? err.message : 'Unable to create exam.');
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
            >
              <select
                value={examBatchId}
                onChange={(e) => setExamBatchId(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Exam Title (e.g. Monthly Tajweed Test)"
                value={examTitle}
                onChange={(e) => setExamTitle(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                required
                value={examSubject}
                onChange={(e) => setExamSubject(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <div className="flex gap-2">
                <input
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="flex-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  type="number"
                  value={examMaxMarks}
                  onChange={(e) => setExamMaxMarks(Number(e.target.value))}
                  className="w-20 px-2 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <button
                type="submit"
                className="sm:w-fit px-5 py-2 font-semibold bg-[#064E3B] text-white rounded-lg cursor-pointer"
              >
                Create Exam
              </button>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Record Exam Result</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ex = exams.find((x) => x.id === (resExamId || exams[0]?.id));
                const stu = assignedStudents.find((s) => s.uid === resStudentUid);
                if (!ex || !stu) return;
                setActionError('');
                try {
                  const id = sanitizeId(`res-${ex.id.slice(0, 14)}-${stu.uid.slice(0, 14)}`);
                  const pct = Math.round((resMarks / ex.maxMarks) * 100);
                  const grade = pct >= 90 ? 'A+' : pct >= 80 ? 'A' : pct >= 70 ? 'B' : pct >= 50 ? 'C' : 'Needs Revision';
                  await setDoc(doc(db, 'exam_results', id), {
                    id,
                    examId: ex.id,
                    examTitle: ex.title,
                    subjectName: ex.subjectName,
                    courseId: ex.courseId,
                    batchId: ex.batchId,
                    studentUid: stu.uid,
                    studentName: stu.displayName,
                    ...(stu.linkedParentUids?.length ? { linkedParentUids: stu.linkedParentUids } : {}),
                    marksObtained: resMarks,
                    maxMarks: ex.maxMarks,
                    grade,
                    remarks: resRemarks || 'Reviewed by Ustadh/Ustadha.',
                    published: true,
                    recordedByUid: teacher.uid,
                    createdAt: serverTimestamp(),
                  });
                  await sendInAppNotification({
                    targetUid: stu.uid,
                    title: `Exam Result Published: ${ex.title}`,
                    message: `Marks: ${resMarks}/${ex.maxMarks} (Grade ${grade})`,
                    category: 'exam',
                    linkTab: 'exams',
                  });
                  for (const pUid of stu.linkedParentUids || []) {
                    await sendInAppNotification({
                      targetUid: pUid,
                      title: `Exam Result Published for ${stu.displayName}: ${ex.title}`,
                      message: `Marks: ${resMarks}/${ex.maxMarks} (Grade ${grade})`,
                      category: 'exam',
                      linkTab: 'exams',
                    });
                  }
                  setResRemarks('');
                  setActionNotice(`Published ${ex.title} result for ${stu.displayName}.`);
                } catch (err) {
                  setActionError(err instanceof Error ? err.message : 'Unable to record exam result.');
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
            >
              <select
                value={resExamId || exams[0]?.id || ''}
                onChange={(e) => setResExamId(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {exams.map((x) => (
                  <option key={x.id} value={x.id}>{x.title}</option>
                ))}
              </select>
              <select
                required
                value={resStudentUid}
                onChange={(e) => setResStudentUid(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select Student...</option>
                {assignedStudents.map((s) => (
                  <option key={s.uid} value={s.uid}>{s.displayName}</option>
                ))}
              </select>
              <input
                type="number"
                value={resMarks}
                onChange={(e) => setResMarks(Number(e.target.value))}
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
              <input
                type="text"
                placeholder="Remarks..."
                value={resRemarks}
                onChange={(e) => setResRemarks(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <button
                type="submit"
                className="sm:w-fit px-5 py-2 font-semibold bg-[#064E3B] text-white rounded-lg cursor-pointer"
              >
                Publish Result
              </button>
            </form>
          </div>
        </div>
      )}

      {activeTab === 'marksheets' && (
        <MarksheetManager
          mode="marksheets"
          actor={teacher}
          students={assignedStudents}
          teachers={[teacher]}
          courses={courses}
          batches={batches}
          subjects={subjects}
          marksheets={officialMarksheets}
          gradeConfig={gradeConfig}
          branding={academyBranding}
          onOpenPreview={(d) => setPrintableDoc(d)}
          onMessage={(msg, isErr) => {
            if (isErr) setActionError(msg);
            else setActionNotice(msg);
          }}
        />
      )}

      {activeTab === 'remarks' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">Add Positive Remark or Warning</h2>
            <form onSubmit={(e) => void handleRecordRemark(e)} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <select
                required
                value={remStudentUid}
                onChange={(e) => setRemStudentUid(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select Student...</option>
                {assignedStudents.map((s) => (
                  <option key={s.uid} value={s.uid}>{s.displayName}</option>
                ))}
              </select>
              <select
                value={remType}
                onChange={(e) => setRemType(e.target.value as typeof remType)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="appreciation">Positive Appreciation</option>
                <option value="guidance">Academic Guidance</option>
                <option value="warning">Formal Warning</option>
              </select>
              <input
                type="text"
                required
                placeholder="Title"
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <textarea
                rows={2}
                required
                placeholder="Reason / detailed feedback..."
                value={remReason}
                onChange={(e) => setRemReason(e.target.value)}
                className="sm:col-span-3 px-3 py-2 border border-slate-200 rounded-lg"
              />
              <button
                type="submit"
                className="sm:w-fit px-5 py-2 font-semibold bg-[#064E3B] text-white rounded-lg cursor-pointer"
              >
                Save Remark &amp; Notify
              </button>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {remarks.map((r) => (
              <div key={r.id} className="p-4 text-xs">
                <div className="font-bold text-slate-900">
                  [{r.type.toUpperCase()}] {r.studentName} — {r.title}
                </div>
                <p className="text-slate-600 mt-0.5">{r.reason}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'reports' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">Teacher Class &amp; Student Reports</h2>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() =>
                downloadCsvReport(
                  'teacher-attendance-report.csv',
                  ['Date', 'Batch', 'Student', 'Status', 'Notes'],
                  attendance.map((a) => [a.date, a.batchName, a.studentName, a.status, a.notes || ''])
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#064E3B] text-white rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Attendance CSV</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadCsvReport(
                  'teacher-progress-report.csv',
                  ['Student', 'Course', 'Current Lesson', 'Completed', 'Tajweed %', 'Overall %'],
                  progressRecords.map((p) => [
                    p.studentName,
                    p.courseTitle,
                    p.currentLesson,
                    p.completedLessonsCount,
                    p.tajweedScorePct,
                    p.overallPct,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Export Student Progress CSV</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadCsvReport(
                  'teacher-exam-results.csv',
                  ['Exam', 'Student', 'Marks', 'Max', 'Grade', 'Remarks'],
                  examResults.map((r) => [
                    r.examTitle,
                    r.studentName,
                    r.marksObtained,
                    r.maxMarks,
                    r.grade,
                    r.remarks,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Exam Results CSV</span>
            </button>
          </div>
        </div>
      )}

      {activeTab === 'library' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">Upload Course Book / Study PDF</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!libFile) return;
                setUploadingLib(true);
                setActionError('');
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
                    author: libAuthor.trim() || teacher.displayName,
                    fileUrl: up.downloadUrl,
                    storagePath: up.storagePath,
                    fileName: up.fileName,
                    sizeBytes: up.sizeBytes,
                    uploadedByUid: teacher.uid,
                    createdAt: serverTimestamp(),
                  });
                  setLibTitle('');
                  setLibFile(null);
                  setLibFileKey((k) => k + 1);
                  setActionNotice('Book uploaded to Islamic Library.');
                } catch (err) {
                  setActionError(err instanceof Error ? err.message : 'Unable to upload book PDF.');
                } finally {
                  setUploadingLib(false);
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
            >
              <input
                type="text"
                required
                placeholder="Book / Worksheet Title"
                value={libTitle}
                onChange={(e) => setLibTitle(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg"
              />
              <select
                value={libCourseId}
                onChange={(e) => setLibCourseId(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
              <input
                key={libFileKey}
                type="file"
                accept=".pdf,application/pdf"
                required
                onChange={(e) => setLibFile(e.target.files?.[0] || null)}
                className="px-3 py-1.5 border border-slate-200 rounded-lg"
              />
              <button
                type="submit"
                disabled={uploadingLib}
                className="sm:w-fit px-4 py-2 font-semibold bg-[#064E3B] text-white rounded-lg cursor-pointer"
              >
                {uploadingLib ? 'Uploading...' : 'Upload Book PDF'}
              </button>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h3 className="text-base font-bold text-slate-900">Islamic Books &amp; Curriculum Library</h3>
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
                      <div className="text-[11px] font-medium text-[#064E3B]">{res.courseTitle}</div>
                      <div className="font-bold text-sm text-slate-900 mt-0.5">{res.title}</div>
                      <div className="text-slate-500 mt-0.5">{res.author}</div>
                      {res.summary && <p className="text-slate-600 mt-1.5">{res.summary}</p>}
                    </div>
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setReadingBook(res)}
                        className="px-3 py-1.5 bg-[#064E3B] text-white rounded-lg cursor-pointer font-medium"
                      >
                        Read / Print PDF
                      </button>
                      {isSafeAcademyUrl(res.fileUrl) && (
                        <a
                          href={res.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Open PDF</span>
                        </a>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'parent-messages' && (() => {
        const selectedStudentForMsg = assignedStudents.find((s) => s.uid === msgStudentUid) || null;
        const selectedStudentDeactivated = selectedStudentForMsg
          ? isStudentAccountDeactivated(selectedStudentForMsg)
          : false;
        const availableParentOptions = selectedStudentForMsg
          ? (selectedStudentForMsg.linkedParentUids || []).map((pUid, idx) => ({
              uid: pUid,
              name: selectedStudentForMsg.linkedParentNames?.[idx] || `Parent of ${selectedStudentForMsg.displayName}`,
            }))
          : [];
        return (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Message Student&apos;s Parent / Guardian</h2>
              <p className="text-xs text-slate-500">
                Send structured academic updates, absence alerts, homework notices, or appreciation directly to linked parents.
              </p>
            </div>
            {selectedStudentDeactivated && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900 font-medium">
                This student&apos;s account has been deactivated by Admin. Parent-teacher messaging for{' '}
                <strong>{selectedStudentForMsg?.displayName}</strong> is currently locked.
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!selectedStudentForMsg) return;
                if (selectedStudentDeactivated) {
                  setActionError('This student account is deactivated by Admin. Messaging is locked.');
                  return;
                }
                const resolvedParentUid = msgParentUid || availableParentOptions[0]?.uid || '';
                const resolvedParentName =
                  availableParentOptions.find((p) => p.uid === resolvedParentUid)?.name ||
                  `Parent of ${selectedStudentForMsg.displayName}`;
                if (!resolvedParentUid) {
                  setActionError('Selected student does not have a linked parent account yet.');
                  return;
                }
                setSendingMsg(true);
                setActionError('');
                try {
                  await sendSupportMessageWithAttachment({
                    sender: teacher,
                    recipientUid: resolvedParentUid,
                    recipientName: resolvedParentName,
                    studentUid: selectedStudentForMsg.uid,
                    studentName: selectedStudentForMsg.displayName,
                    subject: msgSubject.trim(),
                    category: 'parent_teacher_message',
                    messageType: msgType,
                    message: msgBody.trim(),
                    attachmentFile: msgAttachmentFile,
                  });
                  setMsgSubject('');
                  setMsgBody('');
                  setMsgAttachmentFile(null);
                  setActionNotice(`Sent ${msgType.replace('_', ' ')} message to ${resolvedParentName}.`);
                } catch (err) {
                  setActionError(err instanceof Error ? err.message : 'Unable to send message to parent.');
                } finally {
                  setSendingMsg(false);
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs"
            >
              <select
                required
                value={msgStudentUid}
                onChange={(e) => {
                  setMsgStudentUid(e.target.value);
                  setMsgParentUid('');
                }}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select Assigned Student...</option>
                {assignedStudents.map((s) => (
                  <option key={s.uid} value={s.uid}>
                    {s.displayName} (
                    {isStudentAccountDeactivated(s)
                      ? 'Account Deactivated'
                      : s.linkedParentUids?.length
                        ? 'Parent Linked'
                        : 'No Parent Linked'}
                    )
                  </option>
                ))}
              </select>
              <select
                value={msgParentUid || availableParentOptions[0]?.uid || ''}
                onChange={(e) => setMsgParentUid(e.target.value)}
                disabled={availableParentOptions.length === 0 || selectedStudentDeactivated}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
              >
                {availableParentOptions.length === 0 ? (
                  <option value="">Select student with linked parent</option>
                ) : (
                  availableParentOptions.map((p) => (
                    <option key={p.uid} value={p.uid}>{p.name}</option>
                  ))
                )}
              </select>
              <select
                value={msgType}
                onChange={(e) => setMsgType(e.target.value as ParentTeacherMessageType)}
                disabled={selectedStudentDeactivated}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
              >
                <option value="progress_report">Progress Report</option>
                <option value="appreciation">Appreciation</option>
                <option value="absence_notice">Absence Notice</option>
                <option value="homework_info">Homework Information</option>
                <option value="behavioural_feedback">Behavioural Feedback</option>
                <option value="announcement">Class Announcement</option>
                <option value="general">General Message</option>
              </select>
              <input
                type="text"
                required
                disabled={selectedStudentDeactivated}
                placeholder="Subject (e.g. Excellent Tajweed in Today's Sabak)"
                value={msgSubject}
                onChange={(e) => setMsgSubject(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-100"
              />
              <textarea
                rows={3}
                required
                disabled={selectedStudentDeactivated}
                placeholder="Write clear feedback or instructions for the parent..."
                value={msgBody}
                onChange={(e) => setMsgBody(e.target.value)}
                className="sm:col-span-2 px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-100"
              />
              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer text-slate-700">
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>{msgAttachmentFile ? msgAttachmentFile.name : 'Attach File (Optional PDF/Image/Audio)'}</span>
                  <input
                    type="file"
                    disabled={selectedStudentDeactivated}
                    onChange={(e) => setMsgAttachmentFile(e.target.files?.[0] || null)}
                    className="sr-only"
                  />
                </label>
                <button
                  type="submit"
                  disabled={sendingMsg || availableParentOptions.length === 0 || selectedStudentDeactivated}
                  className="px-5 py-2 font-semibold bg-[#064E3B] text-white rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {selectedStudentDeactivated
                    ? 'Messaging Locked (Student Deactivated)'
                    : sendingMsg
                      ? 'Sending...'
                      : 'Send Message to Parent'}
                </button>
              </div>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">Parent ↔ Teacher Communication Threads ({parentMessages.length})</h3>
            </div>
            {parentMessages.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">No messages sent or received yet.</div>
            ) : (
              <div className="divide-y divide-slate-200">
                {parentMessages.map((msg) => {
                  const threadStudent = msg.studentUid
                    ? assignedStudents.find((s) => s.uid === msg.studentUid)
                    : undefined;
                  const threadLocked = threadStudent ? isStudentAccountDeactivated(threadStudent) : false;
                  return (
                  <div key={msg.id} className="p-5 text-xs space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 text-sm">{msg.subject}</div>
                        <div className="text-slate-500">
                          {msg.senderUid === teacher.uid
                            ? `Sent by You → ${msg.recipientName || 'Parent'}`
                            : `From ${msg.senderName} (${msg.senderRole})`}
                          {msg.studentName ? ` · Student: ${msg.studentName}` : ''}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                        {msg.messageType && (
                          <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded uppercase">
                            {msg.messageType.replace('_', ' ')}
                          </span>
                        )}
                        <span className="px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded uppercase font-semibold">
                          {msg.status}
                        </span>
                        {msg.senderUid === teacher.uid && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (!window.confirm('Delete this message? User accounts will remain untouched.')) return;
                              try {
                                await deleteSupportMessagePermanently({ actor: teacher, ticket: msg });
                                setActionNotice('Message deleted.');
                              } catch (err) {
                                setActionError(err instanceof Error ? err.message : 'Unable to delete message.');
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-red-700 border border-red-200 rounded hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-slate-700">{msg.message}</p>
                    {msg.attachmentUrl && (
                      <div className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-2 rounded-lg">
                        <Paperclip className="w-3.5 h-3.5 text-[#064E3B]" />
                        <a
                          href={msg.attachmentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[#064E3B] hover:underline"
                        >
                          {msg.attachmentName || 'View Attachment'}
                        </a>
                        {msg.senderUid === teacher.uid && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await deleteSupportAttachmentPermanently({ actor: teacher, ticket: msg });
                                setActionNotice('Attachment removed.');
                              } catch (err) {
                                setActionError(err instanceof Error ? err.message : 'Unable to remove attachment.');
                              }
                            }}
                            className="text-red-700 hover:underline ms-auto cursor-pointer"
                          >
                            Remove Attachment
                          </button>
                        )}
                      </div>
                    )}
                    {msg.replyText ? (
                      <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-lg text-emerald-950">
                        <strong>Reply:</strong> {msg.replyText}
                      </div>
                    ) : threadLocked ? (
                      <div className="bg-red-50 border border-red-200 p-2.5 rounded-lg text-[11px] font-medium text-red-800">
                        Replies disabled — student account deactivated by Admin.
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          placeholder="Write reply..."
                          value={replyMap[msg.id] || ''}
                          onChange={(e) => setReplyMap((p) => ({ ...p, [msg.id]: e.target.value }))}
                          className="flex-1 px-3 py-1.5 border border-slate-200 rounded-lg"
                        />
                        <button
                          type="button"
                          disabled={replyBusyId === msg.id}
                          onClick={async () => {
                            setReplyBusyId(msg.id);
                            setActionError('');
                            try {
                              await replySupportThread({
                                ticket: msg,
                                replier: teacher,
                                replyText: replyMap[msg.id] || 'Received, JazakAllahu Khairan.',
                              });
                              setReplyMap((p) => ({ ...p, [msg.id]: '' }));
                              setActionNotice('Reply sent.');
                            } catch (err) {
                              setActionError(err instanceof Error ? err.message : 'Unable to send reply.');
                            } finally {
                              setReplyBusyId(null);
                            }
                          }}
                          className="px-3.5 py-1.5 bg-[#064E3B] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          {replyBusyId === msg.id ? 'Sending...' : 'Send Reply'}
                        </button>
                      </div>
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

      {activeTab === 'notifications' && <NotificationsPanel notifications={notifications} />}
      {readingBook && (
        <BookReaderModal book={readingBook} onClose={() => setReadingBook(null)} />
      )}
      {printableDoc && (
        <PrintableDocumentModal
          doc={printableDoc}
          branding={academyBranding}
          onClose={() => setPrintableDoc(null)}
        />
      )}
    </PortalShell>
  );
}
