import { FormEvent, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  Award,
  Bell,
  BookMarked,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Download,
  FileText,
  Film,
  GraduationCap,
  Headphones,
  HelpCircle,
  LayoutDashboard,
  Lock,
  LogOut,
  Mic,
  Play,
  Radio,
  RefreshCw,
  Settings,
  ShieldAlert,
  TrendingUp,
  User as UserIcon,
  Users,
  Video,
} from 'lucide-react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { OperationType, db, logFirestoreError } from '../../firebase';
import {
  computeEffectiveFeeStatus,
  formatSessionDateTime,
  isSafeAcademyUrl,
  markAllNotificationsRead,
  recordLoginActivity,
  recordStudentSessionJoin,
  sendInAppNotification,
  submitAudioRecitation,
  submitHomeworkWork,
  subscribeAcademyBranding,
  subscribeFeeSettings,
  subscribeOfficialAwards,
  subscribeOfficialMarksheets,
  subscribeWhere,
  syncZoomSessionRecordings,
  uploadAcademyFile,
  uploadAudioBlob,
} from '../../services/madrasaService';
import {
  AcademyBrandingSettings,
  AcademyFeeSettings,
  AttendanceRecord,
  AudioLesson,
  AudioSubmission,
  CertificateRecord,
  DEFAULT_ACADEMY_BRANDING,
  DEFAULT_FEE_SETTINGS,
  ExamResult,
  FeeRecord,
  HomeworkAssignment,
  HomeworkSubmission,
  INITIAL_LIBRARY_RESOURCES,
  LibraryResource,
  LoginActivityEntry,
  MadrasaAnnouncement,
  MadrasaBatch,
  MadrasaCourse,
  MadrasaExam,
  MadrasaLiveSession,
  MadrasaNotification,
  MadrasaUser,
  OfficialAward,
  OfficialMarksheet,
  QURAN_SURAHS,
  QuranReadingLog,
  RecordedLesson,
  StudentProgressRecord,
  SupportMessage,
  TeacherRemark,
  TimetableEntry,
  WatchProgress,
  getFeeStatusLabel,
  isFeeSettledStatus,
  isStudentAccountDeactivated,
} from '../../types/madrasa';
import { AudioPlayer, AudioRecorder } from '../AudioPlayer';
import { BookReaderModal } from '../BookReaderModal';
import { PWAInstallBanner } from '../PWAInstallBanner';
import { CircularProgressRing, HeroCurvedGoldWave, StudentHeroArtwork } from '../PortalArtwork';
import { NavGroup, PortalShell } from '../PortalShell';
import { PrintableDocumentModal, PrintableDocPayload } from '../PrintableDocumentModal';
import { RazorpayFeeModal } from '../RazorpayFeeModal';
import { RecordedLecturePlayer } from '../RecordedLecturePlayer';
import { NotificationsPanel, ProfileSettingsPanel, SupportDeskPanel } from '../SharedAccountPanels';
import { ZoomLiveClassroom } from '../ZoomLiveClassroom';
import { useLanguage } from '../../i18n/LanguageContext';

interface StudentPortalProps {
  student: MadrasaUser;
  firebaseUser: User;
  courses: MadrasaCourse[];
  onSignOut: () => void;
}

export function StudentPortal({ student, firebaseUser, courses, onSignOut }: StudentPortalProps) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState('dashboard');
  const isReadOnlyPreview = student.uid !== firebaseUser.uid;

  const [batches, setBatches] = useState<MadrasaBatch[]>([]);
  const [timetables, setTimetables] = useState<TimetableEntry[]>([]);
  const [liveSessions, setLiveSessions] = useState<MadrasaLiveSession[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [audioLessons, setAudioLessons] = useState<AudioLesson[]>([]);
  const [audioSubmissions, setAudioSubmissions] = useState<AudioSubmission[]>([]);
  const [recordedLessons, setRecordedLessons] = useState<RecordedLesson[]>([]);
  const [watchProgress, setWatchProgress] = useState<WatchProgress[]>([]);
  const [homework, setHomework] = useState<HomeworkAssignment[]>([]);
  const [hwSubmissions, setHwSubmissions] = useState<HomeworkSubmission[]>([]);
  const [exams, setExams] = useState<MadrasaExam[]>([]);
  const [examResults, setExamResults] = useState<ExamResult[]>([]);
  const [progressRecords, setProgressRecords] = useState<StudentProgressRecord[]>([]);
  const [remarks, setRemarks] = useState<TeacherRemark[]>([]);
  const [feeRecords, setFeeRecords] = useState<FeeRecord[]>([]);
  const [notifications, setNotifications] = useState<MadrasaNotification[]>([]);
  const [announcements, setAnnouncements] = useState<MadrasaAnnouncement[]>([]);
  const [library, setLibrary] = useState<LibraryResource[]>([]);
  const [certificates, setCertificates] = useState<CertificateRecord[]>([]);
  const [officialMarksheets, setOfficialMarksheets] = useState<OfficialMarksheet[]>([]);
  const [officialAwards, setOfficialAwards] = useState<OfficialAward[]>([]);
  const [academyBranding, setAcademyBranding] = useState<AcademyBrandingSettings>(DEFAULT_ACADEMY_BRANDING);
  const [tickets, setTickets] = useState<SupportMessage[]>([]);
  const [loginActivity, setLoginActivity] = useState<LoginActivityEntry[]>([]);

  // Quran Reading State
  const [quranLog, setQuranLog] = useState<QuranReadingLog>({
    uid: student.uid,
    currentSurahNumber: 1,
    currentSurahName: 'Al-Fatihah',
    currentAyah: 1,
    completedJuz: 0,
    dailyGoalPages: 2,
    tajweedFocusRule: 'Makharij & Ghunnah',
    notes: '',
  });
  const [quranSavedMsg, setQuranSavedMsg] = useState('');
  const [quranSaveError, setQuranSaveError] = useState(false);

  // Audio Submission Form
  const [selectedAudioBatchId, setSelectedAudioBatchId] = useState('');
  const [audioTitle, setAudioTitle] = useState('');
  const [audioSurah, setAudioSurah] = useState('Surah Al-Fatihah (1:1-7)');
  const [recordedBlob, setRecordedBlob] = useState<{ blob: Blob; duration: number } | null>(null);
  const [submittingAudio, setSubmittingAudio] = useState(false);
  const [audioSuccessMsg, setAudioSuccessMsg] = useState('');
  const [audioError, setAudioError] = useState('');

  // Video & Library Filters
  const [videoSearch, setVideoSearch] = useState('');
  const [activeVideo, setActiveVideo] = useState<RecordedLesson | null>(null);
  const [libSearch, setLibSearch] = useState('');
  const [readingBook, setReadingBook] = useState<LibraryResource | null>(null);

  // Homework submission state
  const [hwNotesMap, setHwNotesMap] = useState<Record<string, string>>({});
  const [hwFileMap, setHwFileMap] = useState<Record<string, File | null>>({});
  const [hwFileKeyMap, setHwFileKeyMap] = useState<Record<string, number>>({});
  const [submittingHwId, setSubmittingHwId] = useState<string | null>(null);
  const [hwErrorMap, setHwErrorMap] = useState<Record<string, string>>({});

  // Modals & Live Recording Sync
  const [selectedSession, setSelectedSession] = useState<MadrasaLiveSession | null>(null);
  const [activeRecordedSession, setActiveRecordedSession] = useState<MadrasaLiveSession | null>(null);
  const [activeRecordedAudioOnly, setActiveRecordedAudioOnly] = useState(false);
  const [recordingSyncId, setRecordingSyncId] = useState<string | null>(null);
  const [recordingSyncNotice, setRecordingSyncNotice] = useState('');
  const [syncedRecordingMap, setSyncedRecordingMap] = useState<
    Record<
      string,
      {
        recordingStatus: string;
        recordingUrl: string;
        recordingAudioUrl?: string;
        recordingFiles: NonNullable<MadrasaLiveSession['recordingFiles']>;
        statusNote?: string;
      }
    >
  >({});
  const [checkoutFee, setCheckoutFee] = useState<FeeRecord | null>(null);
  const [printableDoc, setPrintableDoc] = useState<PrintableDocPayload | null>(null);
  const [feeSettings, setFeeSettings] = useState<AcademyFeeSettings>(DEFAULT_FEE_SETTINGS);

  useEffect(() => {
    void recordLoginActivity(student);
    const unsubs = [
      subscribeFeeSettings(setFeeSettings),
      subscribeWhere<MadrasaBatch>('batches', 'studentUids', 'array-contains', student.uid, setBatches),
      subscribeWhere<TimetableEntry>('timetables', 'dayOfWeek', 'in', ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], setTimetables),
      subscribeWhere<MadrasaLiveSession>('live_sessions', 'allowedStudentUids', 'array-contains', student.uid, setLiveSessions),
      subscribeWhere<AttendanceRecord>('attendance', 'studentUid', '==', student.uid, setAttendance),
      subscribeWhere<AudioSubmission>('audio_submissions', 'studentUid', '==', student.uid, setAudioSubmissions),
      subscribeWhere<RecordedLesson>('recorded_lessons', 'isPublished', '==', true, setRecordedLessons),
      subscribeWhere<WatchProgress>('watch_progress', 'studentUid', '==', student.uid, setWatchProgress),
      subscribeWhere<HomeworkSubmission>('homework_submissions', 'studentUid', '==', student.uid, setHwSubmissions),
      subscribeWhere<ExamResult>('exam_results', 'studentUid', '==', student.uid, setExamResults),
      subscribeWhere<StudentProgressRecord>('student_progress', 'studentUid', '==', student.uid, setProgressRecords),
      subscribeWhere<TeacherRemark>('teacher_remarks', 'studentUid', '==', student.uid, setRemarks),
      subscribeWhere<FeeRecord>('fee_records', 'studentUid', '==', student.uid, setFeeRecords),
      subscribeWhere<MadrasaNotification>('notifications', 'targetUid', '==', student.uid, setNotifications),
      subscribeWhere<MadrasaAnnouncement>('announcements', 'targetAudience', 'in', ['all', 'students', 'teachers', 'parents'], setAnnouncements),
      subscribeWhere<CertificateRecord>('certificates', 'studentUid', '==', student.uid, setCertificates),
      subscribeOfficialMarksheets({ studentUid: student.uid }, setOfficialMarksheets),
      subscribeOfficialAwards({ studentUid: student.uid }, setOfficialAwards),
      subscribeAcademyBranding(setAcademyBranding),
      subscribeWhere<SupportMessage>('support_tickets', 'senderUid', '==', student.uid, setTickets),
      subscribeWhere<LoginActivityEntry>('login_activity', 'uid', '==', student.uid, setLoginActivity),
      onSnapshot(
        doc(db, 'quran_progress', student.uid),
        (snap) => {
          if (snap.exists()) setQuranLog(snap.data() as QuranReadingLog);
        },
        (err) => {
          logFirestoreError(err, OperationType.GET, `quran_progress/${student.uid}`);
        }
      ),
    ];
    return () => unsubs.forEach((u) => u());
  }, [student.uid]);

  const myBatchIds = useMemo(() => {
    const ids = new Set(batches.map((b) => b.id));
    for (const bId of student.assignedBatchIds || []) {
      if (bId) ids.add(bId);
    }
    return ids;
  }, [batches, student.assignedBatchIds]);
  const myCourseIds = useMemo(() => {
    const ids = new Set(batches.map((b) => b.courseId));
    if (student.currentCourseId) ids.add(student.currentCourseId);
    return ids;
  }, [batches, student.currentCourseId]);

  const queryCourseIds = useMemo(() => {
    const ids = Array.from(myCourseIds);
    if (ids.length > 0) return ids.slice(0, 10);
    return courses.slice(0, 10).map((c) => c.id);
  }, [myCourseIds, courses]);

  const queryCourseIdsKey = queryCourseIds.join(',');

  useEffect(() => {
    if (queryCourseIds.length === 0) return;
    const unsubs = [
      subscribeWhere<AudioLesson>('audio_lessons', 'courseId', 'in', queryCourseIds, setAudioLessons),
      subscribeWhere<HomeworkAssignment>('homework', 'courseId', 'in', queryCourseIds, setHomework),
      subscribeWhere<MadrasaExam>('exams', 'courseId', 'in', queryCourseIds, setExams),
      subscribeWhere<LibraryResource>('library_resources', 'courseId', 'in', queryCourseIds, setLibrary),
    ];
    return () => unsubs.forEach((u) => u());
  }, [queryCourseIdsKey]);

  const primaryBatch = batches[0] || null;
  const currentCourse =
    courses.find((c) => c.id === (primaryBatch?.courseId || student.currentCourseId)) || courses[0];

  const mySessions = useMemo(
    () =>
      liveSessions
        .filter((s) => {
          if (s.status === 'cancelled') return false;
          if (s.targetStudentUids && s.targetStudentUids.length > 0) {
            return s.targetStudentUids.includes(student.uid);
          }
          return (
            myBatchIds.has(s.batchId) ||
            Boolean(s.allowedStudentUids?.includes(student.uid))
          );
        })
        .sort((a, b) => {
          const rank = (st: MadrasaLiveSession['status']) =>
            st === 'live' ? 0 : st === 'scheduled' ? 1 : 2;
          return rank(a.status) - rank(b.status);
        }),
    [liveSessions, myBatchIds, student.uid]
  );

  const activeLiveSession = useMemo(
    () => mySessions.find((s) => s.status === 'live') || null,
    [mySessions]
  );

  const myAudioLessons = useMemo(
    () =>
      audioLessons.filter(
        (a) =>
          myBatchIds.has(a.batchId) ||
          (Boolean(student.assignedTeacherUid) && a.teacherUid === student.assignedTeacherUid) ||
          myCourseIds.has(a.courseId) ||
          myBatchIds.size === 0
      ),
    [audioLessons, myBatchIds, myCourseIds, student.assignedTeacherUid]
  );

  const selectedAudioBatch = useMemo(
    () => batches.find((b) => b.id === selectedAudioBatchId) || primaryBatch,
    [batches, selectedAudioBatchId, primaryBatch]
  );

  const resolvedTeacherUid = useMemo(() => {
    const candidates = [
      selectedAudioBatch?.teacherUid,
      student.assignedTeacherUid,
      mySessions.find((s) => Boolean(s.teacherUid))?.teacherUid,
      myAudioLessons.find((a) => Boolean(a.teacherUid))?.teacherUid,
      progressRecords.find((p) => Boolean(p.teacherUid) && p.teacherUid !== student.uid)?.teacherUid,
    ];
    return candidates.find((id): id is string => Boolean(id && id !== student.uid)) || '';
  }, [selectedAudioBatch, student.assignedTeacherUid, student.uid, mySessions, myAudioLessons, progressRecords]);

  const resolvedTeacherName = useMemo(() => {
    if (selectedAudioBatch?.teacherName) return selectedAudioBatch.teacherName;
    const fromSess = mySessions.find((s) => s.teacherUid === resolvedTeacherUid)?.teacherName;
    if (fromSess) return fromSess;
    const fromAudio = myAudioLessons.find((a) => a.teacherUid === resolvedTeacherUid)?.teacherName;
    if (fromAudio) return fromAudio;
    return resolvedTeacherUid ? 'Assigned Ustadh / Ustadha' : '';
  }, [selectedAudioBatch, mySessions, myAudioLessons, resolvedTeacherUid]);
  const myVideos = useMemo(
    () =>
      recordedLessons.filter(
        (v) =>
          v.isPublished &&
          (myCourseIds.has(v.courseId) || myCourseIds.size === 0) &&
          (v.title.toLowerCase().includes(videoSearch.toLowerCase()) ||
            v.chapterName.toLowerCase().includes(videoSearch.toLowerCase()))
      ),
    [recordedLessons, myCourseIds, videoSearch]
  );
  const myHomework = useMemo(
    () => homework.filter((h) => myBatchIds.has(h.batchId) || myCourseIds.has(h.courseId)),
    [homework, myBatchIds, myCourseIds]
  );
  const effectiveLibrary = useMemo(() => {
    const byId = new Map<string, LibraryResource>();
    for (const b of INITIAL_LIBRARY_RESOURCES) byId.set(b.id, { ...b, uploadedByUid: 'academy-catalog' });
    for (const b of library) byId.set(b.id, b);
    return Array.from(byId.values());
  }, [library]);
  const submittedHwIds = useMemo(() => new Set(hwSubmissions.map((s) => s.homeworkId)), [hwSubmissions]);
  const pendingHwCount = myHomework.filter((h) => !submittedHwIds.has(h.id)).length;

  const attendancePct = useMemo(() => {
    if (attendance.length === 0) return 100;
    const presentCount = attendance.filter((a) => a.status === 'present' || a.status === 'late').length;
    return Math.round((presentCount / attendance.length) * 100);
  }, [attendance]);

  const myProgress = progressRecords[0] || null;
  const pendingFeeTotal = feeRecords
    .filter((f) => !isFeeSettledStatus(f.status) && f.status !== 'refunded')
    .reduce((sum, f) => sum + Math.max(0, f.totalAmountInr - (f.paidAmountInr || 0)), 0);

  const navGroups: NavGroup[] = [
    {
      groupLabel: t('navGroupOverview'),
      items: [
        { id: 'dashboard', label: t('dashboard'), icon: <LayoutDashboard className="w-4 h-4" /> },
        { id: 'profile', label: t('myProfile'), icon: <UserIcon className="w-4 h-4" /> },
        { id: 'classes', label: t('navMyClasses'), icon: <Calendar className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: t('navGroupClassesLessons'),
      items: [
        { id: 'live-sabak', label: t('navLiveVideoSabak'), icon: <Video className="w-4 h-4" /> },
        { id: 'audio-sabak', label: t('navAudioSabak'), icon: <Headphones className="w-4 h-4" /> },
        { id: 'submit-audio', label: t('navSubmitAudio'), icon: <Mic className="w-4 h-4" /> },
        { id: 'recorded-lessons', label: t('navRecordedLessons'), icon: <Film className="w-4 h-4" /> },
        { id: 'quran-reading', label: t('quranReadingLogTitle'), icon: <BookOpen className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: t('navGroupAcademicTracking'),
      items: [
        { id: 'homework', label: t('navHomeworkShort'), icon: <ClipboardList className="w-4 h-4" />, badgeCount: pendingHwCount },
        { id: 'attendance', label: t('navAttendance'), icon: <CheckCircle2 className="w-4 h-4" /> },
        { id: 'progress', label: t('navMyProgress'), icon: <TrendingUp className="w-4 h-4" /> },
        { id: 'exams', label: t('navExamsResults'), icon: <GraduationCap className="w-4 h-4" /> },
        { id: 'library', label: t('navBooksLibraryShort'), icon: <BookMarked className="w-4 h-4" /> },
        { id: 'certificates', label: t('earnedCertificatesHeading'), icon: <Award className="w-4 h-4" /> },
        { id: 'rewards', label: t('officialAwardsHeading'), icon: <Award className="w-4 h-4" /> },
      ],
    },
    {
      groupLabel: t('navGroupFeesComm'),
      items: [
        {
          id: 'notifications',
          label: t('notifications'),
          icon: <Bell className="w-4 h-4" />,
          badgeCount: notifications.filter((n) => !n.isRead).length,
        },
        { id: 'fees', label: t('navFeeReceipts'), icon: <CreditCard className="w-4 h-4" /> },
        { id: 'support', label: t('navSupport'), icon: <HelpCircle className="w-4 h-4" /> },
        { id: 'settings', label: t('settings'), icon: <Settings className="w-4 h-4" /> },
      ],
    },
  ];

  const handleAudioSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!recordedBlob) return;
    if (student.uid !== firebaseUser.uid) {
      setAudioError('Admin Sandbox Preview is read-only when inspecting another student account.');
      return;
    }
    if (!resolvedTeacherUid) {
      setAudioError(
        'Your account is not assigned to an Ustadh/Ustadha or batch yet. Please ask Admin to assign your batch first.'
      );
      return;
    }
    setSubmittingAudio(true);
    setAudioSuccessMsg('');
    setAudioError('');
    try {
      const uploaded = await uploadAudioBlob(`submissions/${student.uid}`, recordedBlob.blob);
      await submitAudioRecitation({
        student,
        courseId: selectedAudioBatch?.courseId || currentCourse?.id || 'noorani-qaida-foundation',
        courseTitle: selectedAudioBatch?.courseTitle || currentCourse?.title || 'Quran Course',
        batchId: selectedAudioBatch?.id || student.assignedBatchIds?.[0] || 'general',
        teacherUid: resolvedTeacherUid,
        title: audioTitle || 'Daily Audio Sabak',
        surahOrAyah: audioSurah,
        audioUrl: uploaded.downloadUrl,
        storagePath: uploaded.storagePath,
        durationSeconds: recordedBlob.duration,
      });
      setAudioTitle('');
      setRecordedBlob(null);
      setAudioSuccessMsg(
        `Your recitation was sent to ${resolvedTeacherName || 'your Ustadh/Ustadha'} for Tajweed review.`
      );
    } catch (err) {
      setAudioError(err instanceof Error ? err.message : 'Unable to upload audio recitation. Please retry.');
    } finally {
      setSubmittingAudio(false);
    }
  };

  const handleSaveQuranLog = async (e: FormEvent) => {
    e.preventDefault();
    if (student.uid !== firebaseUser.uid) {
      setQuranSaveError(true);
      setQuranSavedMsg('Admin Sandbox Preview is read-only for another student’s Quran bookmark.');
      return;
    }
    try {
      await setDoc(doc(db, 'quran_progress', student.uid), {
        ...quranLog,
        uid: student.uid,
        updatedAt: serverTimestamp(),
      });
      setQuranSaveError(false);
      setQuranSavedMsg('Quran reading bookmark & daily goal saved.');
    } catch (err) {
      setQuranSaveError(true);
      setQuranSavedMsg(err instanceof Error ? err.message : 'Unable to save Quran bookmark.');
    }
  };

  const handleHomeworkSubmit = async (hw: HomeworkAssignment) => {
    if (student.uid !== firebaseUser.uid) {
      setHwErrorMap((p) => ({
        ...p,
        [hw.id]: 'Admin Sandbox Preview is read-only when inspecting another student account.',
      }));
      return;
    }
    setSubmittingHwId(hw.id);
    setHwErrorMap((p) => ({ ...p, [hw.id]: '' }));
    try {
      let fileUrl: string | undefined;
      let fileName: string | undefined;
      const f = hwFileMap[hw.id];
      if (f) {
        const uploaded = await uploadAcademyFile(`submissions/${student.uid}`, f);
        fileUrl = uploaded.downloadUrl;
        fileName = uploaded.fileName;
      }
      await submitHomeworkWork({
        student,
        homework: hw,
        notes: hwNotesMap[hw.id] || 'Completed assignment.',
        fileUrl,
        fileName,
      });
      setHwNotesMap((prev) => ({ ...prev, [hw.id]: '' }));
      setHwFileMap((prev) => ({ ...prev, [hw.id]: null }));
      setHwFileKeyMap((prev) => ({ ...prev, [hw.id]: (prev[hw.id] || 0) + 1 }));
    } catch (err) {
      setHwErrorMap((prev) => ({
        ...prev,
        [hw.id]: err instanceof Error ? err.message : 'Unable to submit homework.',
      }));
    } finally {
      setSubmittingHwId(null);
    }
  };

  const handleSaveWatchProgress = async (video: RecordedLesson, seconds: number, completed: boolean) => {
    if (student.uid !== firebaseUser.uid) return;
    const id = `${student.uid}_${video.id}`;
    await setDoc(doc(db, 'watch_progress', id), {
      id,
      studentUid: student.uid,
      videoId: video.id,
      lastPositionSeconds: Math.round(seconds),
      completed,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  };

  const admissionFeeRecord = useMemo(
    () =>
      (student.admissionFeeId ? feeRecords.find((f) => f.id === student.admissionFeeId) : undefined) ||
      feeRecords.find((f) => f.feeType === 'admission') ||
      null,
    [feeRecords, student.admissionFeeId]
  );

  const admissionFeeUnsettled = Boolean(
    admissionFeeRecord &&
      admissionFeeRecord.totalAmountInr > 0 &&
      !isFeeSettledStatus(admissionFeeRecord.status)
  );

  if (!isReadOnlyPreview && isStudentAccountDeactivated(student)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6 overflow-x-hidden">
        <div className="bg-white border-2 border-red-200 rounded-2xl max-w-md w-full p-6 sm:p-8 text-center space-y-4 shadow-lg">
          <div className="w-12 h-12 rounded-full bg-red-100 text-red-700 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold uppercase tracking-wider">
            <Lock className="w-3 h-3" />
            <span>Student Portal Locked</span>
          </div>
          <h1 className="text-lg font-bold text-slate-900">Account Deactivated by Admin</h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Your DARUL QURAN ACADEMY student account ({student.email}) has been deactivated by
            Administration. All classes, Sabak recordings, and portal tools are locked until Admin
            reactivates your account.
          </p>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );
  }

  const isActivationLocked =
    !isReadOnlyPreview &&
    !student.isDemo &&
    (student.studentActivated === false ||
      (admissionFeeUnsettled && student.studentActivated !== true) ||
      (!student.studentCode &&
        !student.admissionId &&
        (!student.assignedBatchIds || student.assignedBatchIds.length === 0) &&
        student.studentActivated !== true));

  if (isActivationLocked) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                Student Portal Activation Required
              </div>
              <h1 className="text-lg font-bold text-slate-900 mt-0.5">
                Welcome, {student.displayName}
              </h1>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                {admissionFeeUnsettled
                  ? `Your admission has been approved, and the Admission Fee (₹${(admissionFeeRecord?.totalAmountInr || 0).toLocaleString('en-IN')}) must be paid and verified before live classes, recordings, and assignments unlock.`
                  : 'Your Admission Fee is verified! Please ask your parent/guardian to click "Activate Child Account & Generate Student Link" in the Parent Portal to unlock your Student Portal.'}
              </p>
            </div>
          </div>

          {admissionFeeRecord && (
            <div className="border border-slate-200 bg-slate-50 rounded-xl p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Course</span>
                <span className="font-semibold text-slate-900">{admissionFeeRecord.courseTitle}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Admission Fee</span>
                <span className="font-mono font-bold tabular-nums text-slate-900">
                  ₹{admissionFeeRecord.totalAmountInr.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Payment Status</span>
                <span className="font-semibold uppercase text-slate-800">
                  {getFeeStatusLabel(admissionFeeRecord.status)}
                </span>
              </div>
              {admissionFeeRecord.status === 'payment_initiated' && (
                <p className="text-[11px] text-blue-800 bg-blue-50 border border-blue-200 rounded-lg p-2.5 mt-2">
                  UPI Reference <strong className="font-mono">{admissionFeeRecord.upiTransactionRef}</strong> is awaiting verification by the Academy Office. Access unlocks as soon as Admin confirms it.
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {admissionFeeUnsettled && admissionFeeRecord ? (
              <button
                type="button"
                onClick={() => setCheckoutFee(admissionFeeRecord)}
                className="px-4 py-2.5 text-xs font-semibold bg-[#0F2547] hover:bg-[#163668] text-white rounded-lg cursor-pointer"
              >
                {admissionFeeRecord.status === 'payment_initiated'
                  ? 'View Dynamic UPI QR / Reference'
                  : `Pay Admission Fee (₹${admissionFeeRecord.totalAmountInr.toLocaleString('en-IN')})`}
              </button>
            ) : (
              <a
                href="/parent"
                className="px-4 py-2.5 text-xs font-semibold bg-[#0F2547] hover:bg-[#163668] text-white rounded-lg"
              >
                Go to Parent Portal
              </a>
            )}
            <button
              type="button"
              onClick={onSignOut}
              className="px-4 py-2.5 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>

        {checkoutFee && (
          <RazorpayFeeModal
            fee={checkoutFee}
            payer={student}
            onClose={() => setCheckoutFee(null)}
            onSuccess={() => setCheckoutFee(null)}
          />
        )}
      </div>
    );
  }

  return (
    <PortalShell
      portal="student"
      user={student}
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
      {student.displayName.endsWith(' (Preview)') && (
        <div className="mb-5 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
          <div>
            <strong>Admin Sandbox Preview Mode:</strong> You are viewing the Student Portal using your Admin account ({student.email}). Assign a test batch or switch to a real Student login to see student-specific live classes and Sabak records.
          </div>
        </div>
      )}

      {activeTab === 'dashboard' && (() => {
        const spotlightSession = activeLiveSession || mySessions[0] || null;
        const isLiveNow = spotlightSession?.status === 'live';
        const completedLessonsCount = myProgress?.completedLessonsCount || 0;
        const totalLessonsCount = myProgress?.totalLessonsCount || 30;
        const computedProgressPct =
          myProgress?.overallPct ??
          (totalLessonsCount > 0 ? Math.round((completedLessonsCount / totalLessonsCount) * 100) : 0);
        const presentAttCount = attendance.filter(
          (a) => a.status === 'present' || a.status === 'late'
        ).length;
        const totalAttCount = attendance.length;

        return (
          <div className="space-y-6">
            <PWAInstallBanner compact portalLabel="Student Portal" />

            {/* Hero Banner */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#07214E] via-[#0B3C6E] to-[#0D5B6B] text-white p-5 sm:p-7 border border-[#E3B857]/40 shadow-sm flex items-center justify-between gap-4">
              <HeroCurvedGoldWave />
              <div className="relative z-10 max-w-lg space-y-2.5">
                <div className="font-arabic text-base sm:text-lg text-[#F6D58E] leading-snug">
                  السَّلَامُ عَلَيْكُمْ وَرَحْمَةُ اللَّهِ، {student.displayName}
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
                  Assalamu Alaikum!
                </h2>
                <p className="text-xs sm:text-sm text-blue-100/95 font-medium">
                  Keep Learning, Grow in Deen · {currentCourse?.title || 'Online Madrasa'}
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (spotlightSession) setSelectedSession(spotlightSession);
                      setActiveTab(activeLiveSession ? 'live-sabak' : 'submit-audio');
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold bg-[#F6D58E] hover:bg-[#FBE2A8] text-slate-950 shadow-sm whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <span>{activeLiveSession ? 'Join Live Class' : 'Continue Learning'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('live-sabak')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold bg-white/12 hover:bg-white/22 border border-white/20 text-white whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <Video className="w-3.5 h-3.5" />
                    <span>Live Classroom</span>
                  </button>
                </div>
              </div>
              <div className="hidden sm:flex items-center justify-end h-40 md:h-44 shrink-0 relative z-10">
                <StudentHeroArtwork />
              </div>
            </div>

            {/* Live Class Alert Strip (when live or scheduled) */}
            {spotlightSession && (
              <div
                className={`rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 border academy-card ${
                  isLiveNow
                    ? 'bg-emerald-50/90 border-emerald-400'
                    : 'bg-white border-blue-200/80'
                }`}
              >
                <div className="flex items-start gap-3">
                  <Radio
                    className={`mt-0.5 w-4 h-4 shrink-0 ${
                      isLiveNow ? 'text-red-600' : 'text-[#0B4AA2]'
                    }`}
                  />
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-xs font-bold uppercase tracking-wide ${
                          isLiveNow ? 'text-red-700' : 'text-[#0F2547]'
                        }`}
                      >
                        {isLiveNow ? 'LIVE CLASS IN PROGRESS' : 'UPCOMING LIVE CLASS'}
                      </span>
                      <span className="px-2 py-0.5 text-[10px] font-mono font-bold uppercase rounded bg-slate-100 border border-slate-200 text-slate-700">
                        {isLiveNow
                          ? 'In Progress'
                          : `${spotlightSession.scheduledDate} · ${spotlightSession.scheduledTime}`}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-slate-900">{spotlightSession.title}</div>
                    <div className="text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-1">
                      <span>
                        <strong>Teacher:</strong>{' '}
                        {spotlightSession.teacherName || resolvedTeacherName || 'Assigned Ustadh'}
                      </span>
                      <span>
                        <strong>Group:</strong>{' '}
                        {spotlightSession.batchName || primaryBatch?.name || 'Enrolled Batch'}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSession(spotlightSession);
                    setActiveTab('live-sabak');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold bg-[#0B2D6B] hover:bg-[#082252] text-white rounded-xl cursor-pointer shrink-0"
                >
                  <Video className="w-4 h-4" />
                  <span>{isLiveNow ? 'JOIN LIVE CLASS' : 'OPEN CLASSROOM'}</span>
                </button>
              </div>
            )}

            {/* My Learning Options (5 Vibrant Gradient Tiles) */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-slate-900">
                <BookOpen className="w-4 h-4 text-[#0B4AA2]" />
                <h3 className="text-sm sm:text-base font-bold tracking-tight">My Learning Options</h3>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-3.5">
                <button
                  type="button"
                  onClick={() => {
                    if (spotlightSession) setSelectedSession(spotlightSession);
                    setActiveTab('live-sabak');
                  }}
                  className="relative group rounded-2xl p-4 sm:p-5 bg-gradient-to-b from-[#156BF7] to-[#0B41AB] text-white shadow-sm hover:shadow-md transition-all flex flex-col items-center justify-center text-center gap-2.5 min-h-[126px] cursor-pointer"
                >
                  {activeLiveSession && (
                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-red-600 text-[10px] font-bold uppercase tracking-wider text-white shadow-xs">
                      LIVE
                    </span>
                  )}
                  <span className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center">
                    <Video className="w-6 h-6 text-white" />
                  </span>
                  <div>
                    <div className="text-xs sm:text-sm font-bold leading-tight">Live Video Sabak</div>
                    <div className="text-[11px] text-blue-100 mt-0.5">(Zoom)</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('quran-reader')}
                  className="rounded-2xl p-4 sm:p-5 bg-gradient-to-b from-[#21AF53] to-[#137C37] text-white shadow-sm hover:shadow-md transition-all flex flex-col items-center justify-center text-center gap-2.5 min-h-[126px] cursor-pointer"
                >
                  <span className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center">
                    <BookOpen className="w-6 h-6 text-white" />
                  </span>
                  <div className="text-xs sm:text-sm font-bold leading-tight">Read Sabak</div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('submit-audio')}
                  className="rounded-2xl p-4 sm:p-5 bg-gradient-to-b from-[#7E41E8] to-[#5620B6] text-white shadow-sm hover:shadow-md transition-all flex flex-col items-center justify-center text-center gap-2.5 min-h-[126px] cursor-pointer"
                >
                  <span className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center">
                    <Mic className="w-6 h-6 text-white" />
                  </span>
                  <div className="text-xs sm:text-sm font-bold leading-tight">Send Audio Sabak</div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('recorded-lessons')}
                  className="rounded-2xl p-4 sm:p-5 bg-gradient-to-b from-[#FA7B17] to-[#DC530A] text-white shadow-sm hover:shadow-md transition-all flex flex-col items-center justify-center text-center gap-2.5 min-h-[126px] cursor-pointer"
                >
                  <span className="w-11 h-11 rounded-full bg-white text-[#EA580C] flex items-center justify-center shadow-xs">
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </span>
                  <div className="text-xs sm:text-sm font-bold leading-tight">Recorded Sabak</div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('library')}
                  className="col-span-2 sm:col-span-1 rounded-2xl p-4 sm:p-5 bg-gradient-to-b from-[#109B8E] to-[#0E6E66] text-white shadow-sm hover:shadow-md transition-all flex flex-col items-center justify-center text-center gap-2.5 min-h-[126px] cursor-pointer"
                >
                  <span className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center">
                    <BookMarked className="w-6 h-6 text-white" />
                  </span>
                  <div className="text-xs sm:text-sm font-bold leading-tight">Books &amp; Library</div>
                </button>
              </div>
            </div>

            {/* Bottom 3-Card Summary Row: My Progress | Next Class | Your Attendance */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* My Progress */}
              <div className="bg-white border border-slate-200/90 academy-card rounded-2xl p-5 flex flex-col justify-between gap-3">
                <h3 className="text-sm font-bold text-[#0B2D6B]">My Progress</h3>
                <div className="flex items-center gap-4">
                  <CircularProgressRing percentage={computedProgressPct} />
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs font-semibold text-slate-800">Lessons Completed</div>
                    <div className="text-xs font-mono tabular-nums text-slate-500">
                      {completedLessonsCount} / {totalLessonsCount} Sabak
                    </div>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setActiveTab('progress')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B4AA2] hover:underline cursor-pointer"
                  >
                    <span>View Details</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Next Class */}
              <div className="bg-white border border-slate-200/90 academy-card rounded-2xl p-5 flex flex-col justify-between gap-4">
                <h3 className="text-sm font-bold text-[#0B2D6B]">Next Class</h3>
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-xl bg-[#EEF4FF] border border-blue-200/80 text-[#0B4AA2] flex items-center justify-center shrink-0">
                    <Calendar className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate">
                      {spotlightSession
                        ? `${spotlightSession.scheduledDate} · ${spotlightSession.scheduledTime}`
                        : primaryBatch?.timingLabel || 'Schedule Pending'}
                    </div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">
                      {spotlightSession?.title || currentCourse?.title || 'Live Sabak Session'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (spotlightSession) setSelectedSession(spotlightSession);
                    setActiveTab('live-sabak');
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B2D6B] hover:bg-[#082252] text-white text-xs font-bold cursor-pointer transition-colors"
                >
                  <span>Join Class</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Your Attendance */}
              <div className="bg-white border border-slate-200/90 academy-card rounded-2xl p-5 flex flex-col justify-between gap-3">
                <h3 className="text-sm font-bold text-[#0B2D6B]">Your Attendance</h3>
                <div className="flex items-center justify-center gap-3 py-1">
                  <span className="w-10 h-10 rounded-full bg-[#16A34A] text-white flex items-center justify-center shadow-xs shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </span>
                  <span className="px-4 py-1.5 rounded-xl bg-[#0B2D6B] text-white font-mono tabular-nums font-bold text-base">
                    {presentAttCount} / {totalAttCount}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>Overall: {attendancePct}% · Homework: {pendingHwCount}</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('attendance')}
                    className="font-semibold text-[#0B4AA2] hover:underline cursor-pointer shrink-0"
                  >
                    History →
                  </button>
                </div>
              </div>
            </div>

            {/* Connected Ustadh, Batch, Parent & Fee Summary */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
                <div className="text-slate-500 font-medium">Assigned Ustadh / Ustadha</div>
                <div className="text-sm font-bold text-slate-900">
                  {student.assignedTeacherName || resolvedTeacherName || 'Pending Batch Placement'}
                </div>
                <div className="text-slate-600">{currentCourse?.title || 'Enrolled Course'}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
                <div className="text-slate-500 font-medium">My Class Batch &amp; Fee Balance</div>
                <div className="text-sm font-bold text-slate-900">
                  {primaryBatch?.name || (batches.length > 0 ? batches[0].name : 'No Batch Assigned')}
                </div>
                <div className="text-slate-600 flex items-center justify-between gap-2">
                  <span className="truncate">
                    {primaryBatch ? primaryBatch.timingLabel : 'Ask Admin to enroll'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('fees')}
                    className="font-mono font-bold text-[#0B4AA2] hover:underline cursor-pointer shrink-0"
                  >
                    ₹{pendingFeeTotal.toLocaleString('en-IN')} due
                  </button>
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1">
                <div className="text-slate-500 font-medium flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#0F2547]" />
                  <span>Linked Parent / Guardian</span>
                </div>
                <div className="text-sm font-bold text-slate-900">
                  {student.linkedParentNames && student.linkedParentNames.length > 0
                    ? student.linkedParentNames.join(', ')
                    : student.linkedParentUids && student.linkedParentUids.length > 0
                      ? `${student.linkedParentUids.length} Linked Parent Account(s)`
                      : 'Not Linked Yet'}
                </div>
                <div className="text-slate-600">
                  Attendance, Sabak reviews &amp; fee updates sync automatically.
                </div>
              </div>
            </div>

          {/* Upcoming Classes + Teacher Remarks */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Today &amp; Upcoming Live Classes</h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('live-sabak')}
                  className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  Open Classroom →
                </button>
              </div>
              {mySessions.length === 0 ? (
                <div className="p-6 text-xs text-slate-500">
                  No live Zoom sessions scheduled for your batch yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {mySessions.slice(0, 4).map((s) => (
                    <div key={s.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="font-semibold text-slate-900">{s.title}</div>
                        <div className="text-slate-500">
                          {s.scheduledDate} · {s.scheduledTime} · {s.teacherName}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSession(s);
                          setActiveTab('live-sabak');
                        }}
                        className="px-3 py-1.5 bg-[#0F2547] text-white rounded-lg cursor-pointer shrink-0"
                      >
                        {s.status === 'live' ? 'Join Live' : 'Open'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h3 className="text-sm font-bold text-slate-900">Teacher Remarks &amp; Announcements</h3>
              </div>
              <div className="divide-y divide-slate-200">
                {remarks.length === 0 && announcements.length === 0 ? (
                  <div className="p-6 text-xs text-slate-500">No teacher remarks or announcements yet.</div>
                ) : (
                  <>
                    {remarks.slice(0, 3).map((r) => (
                      <div key={r.id} className="p-4 text-xs">
                        <div className="font-semibold text-slate-900">
                          [{r.type.toUpperCase()}] {r.title}
                        </div>
                        <p className="text-slate-600 mt-0.5">{r.reason}</p>
                        <div className="text-slate-400 mt-1">By {r.teacherName}</div>
                      </div>
                    ))}
                    {announcements
                      .filter((a) => a.targetAudience === 'all' || a.targetAudience === 'students')
                      .slice(0, 2)
                      .map((a) => (
                        <div key={a.id} className="p-4 text-xs bg-amber-50/40">
                          <div className="font-semibold text-amber-900">{a.title}</div>
                          <p className="text-slate-700 mt-0.5">{a.body}</p>
                        </div>
                      ))}
                  </>
                )}
              </div>
            </div>
          </div>
          </div>
        );
      })()}

      {activeTab === 'profile' && (
        <ProfileSettingsPanel
          userProfile={student}
          firebaseUser={firebaseUser}
          loginActivity={loginActivity}
          mode="profile"
        />
      )}

      {activeTab === 'settings' && (
        <ProfileSettingsPanel
          userProfile={student}
          firebaseUser={firebaseUser}
          loginActivity={loginActivity}
          mode="settings"
        />
      )}

      {activeTab === 'classes' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">My Assigned Batches</h2>
            {batches.length === 0 ? (
              <p className="text-xs text-slate-500">
                You are not assigned to a batch yet. Administration will assign your batch shortly.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {batches.map((b) => (
                  <div key={b.id} className="border border-slate-200 rounded-lg p-4 space-y-1 text-xs">
                    <div className="font-bold text-slate-900 text-sm">{b.name}</div>
                    <div className="text-slate-600">Course: {b.courseTitle}</div>
                    <div className="text-slate-600">Instructor: {b.teacherName}</div>
                    <div className="text-slate-600">Timing: {b.timingLabel} · {b.language}</div>
                    <div className="font-mono text-slate-500">Zoom #{b.zoomMeetingNumber}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">Weekly Class Timetable</h3>
            </div>
            <div className="divide-y divide-slate-200">
              {timetables.filter((t) => myBatchIds.has(t.batchId)).length === 0 ? (
                <div className="p-6 text-xs text-slate-500">No timetable entries published yet.</div>
              ) : (
                timetables
                  .filter((t) => myBatchIds.has(t.batchId))
                  .map((t) => (
                    <div key={t.id} className="px-6 py-3 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold text-[#0F2547] mr-2">{t.dayOfWeek}</span>
                        <span className="font-medium text-slate-900">{t.subjectName}</span>
                        <span className="text-slate-500 ml-2">({t.batchName})</span>
                      </div>
                      <span className="font-mono text-slate-700">
                        {t.startTime} – {t.endTime}
                      </span>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'live-sabak' && (() => {
        const activeOrUpcomingSessions = mySessions.filter((s) => s.status === 'live' || s.status === 'scheduled');
        const completedSessions = mySessions.filter((s) => s.status === 'completed');
        const currentFocusSession = selectedSession || activeOrUpcomingSessions[0] || mySessions[0] || null;

        return (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 font-bold text-sm text-slate-900">
                  Authorized Live Sessions ({activeOrUpcomingSessions.length})
                </div>
                {activeOrUpcomingSessions.length === 0 ? (
                  <div className="p-6 text-xs text-slate-500">No active or upcoming live classes scheduled yet.</div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {activeOrUpcomingSessions.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelectedSession(s)}
                        className={`w-full text-left p-4 text-xs cursor-pointer ${
                          currentFocusSession?.id === s.id
                            ? 'bg-blue-50'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">{s.title}</span>
                          <span className={`font-mono uppercase font-bold ${s.status === 'live' ? 'text-red-700' : 'text-[#0F2547]'}`}>
                            {s.status}
                          </span>
                        </div>
                      <div className="text-slate-500 mt-0.5 tabular-nums">
                        {formatSessionDateTime(s.scheduledDate, s.scheduledTime)} · {s.teacherName}
                      </div>
                        {s.subjectName && (
                          <div className="text-slate-600 mt-0.5">Subject: {s.subjectName}</div>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="lg:col-span-8 space-y-4">
                {currentFocusSession ? (
                  <>
                    {currentFocusSession.instructions && (
                      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-xs text-slate-800">
                        <strong>Teacher Class Instructions:</strong> {currentFocusSession.instructions}
                      </div>
                    )}
                    <ZoomLiveClassroom
                      session={currentFocusSession}
                      currentUser={student}
                      canHost={false}
                      onJoined={(sess) => void recordStudentSessionJoin({ session: sess, studentUid: student.uid })}
                    />
                  </>
                ) : (
                  <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
                    Your teacher will schedule live Zoom classes for your batch here.
                  </div>
                )}
              </div>
            </div>

            {activeRecordedSession && (
              <RecordedLecturePlayer
                session={activeRecordedSession}
                initialMode={activeRecordedAudioOnly ? 'audio' : 'video'}
                onClose={() => setActiveRecordedSession(null)}
              />
            )}

            {/* Completed Live Classes & Recordings */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Completed Live Classes &amp; Recorded Lectures ({completedSessions.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Watch class video or listen audio-only for any recorded session in your batch
                  </p>
                </div>
                {recordingSyncNotice && (
                  <span className="text-xs font-medium text-[#0F2547]">{recordingSyncNotice}</span>
                )}
              </div>
              {completedSessions.length === 0 ? (
                <div className="p-6 text-xs text-slate-500">No completed live sessions recorded yet.</div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {completedSessions.map((s) => {
                    const localSync = syncedRecordingMap[s.id];
                    const recUrl = localSync?.recordingUrl || s.recordingUrl || '';
                    const recAudioUrl = localSync?.recordingAudioUrl || s.recordingAudioUrl || '';
                    const recFiles = localSync?.recordingFiles?.length ? localSync.recordingFiles : s.recordingFiles || [];
                    const recStatus = localSync?.recordingStatus || s.recordingStatus || 'none';
                    const isPublished = s.recordingPublished !== false;
                    const hasPlayable =
                      isPublished &&
                      Boolean(
                        (recUrl && isSafeAcademyUrl(recUrl)) ||
                          (recAudioUrl && isSafeAcademyUrl(recAudioUrl)) ||
                          recFiles.some((rf) => isSafeAcademyUrl(rf.playUrl) || isSafeAcademyUrl(rf.downloadUrl))
                      );
                    const mergedSession: MadrasaLiveSession = {
                      ...s,
                      ...(recUrl ? { recordingUrl: recUrl } : {}),
                      ...(recAudioUrl ? { recordingAudioUrl: recAudioUrl } : {}),
                      ...(recFiles.length ? { recordingFiles: recFiles } : {}),
                    };

                    return (
                      <div key={s.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                        <div className="space-y-1">
                          <div className="font-bold text-slate-900 text-sm">
                            {s.title} {s.subjectName ? `· ${s.subjectName}` : ''}
                          </div>
                          <div className="text-slate-600 tabular-nums">
                            {s.batchName} · {s.teacherName} · {formatSessionDateTime(s.scheduledDate, s.scheduledTime)} ({s.completedDurationMinutes || s.durationMinutes}m)
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            Recording:{' '}
                            <strong className="uppercase text-slate-800">
                              {!isPublished && (recUrl || recAudioUrl)
                                ? 'HIDDEN BY TEACHER'
                                : recStatus === 'no_cloud_recording'
                                  ? 'NO CLOUD RECORDING'
                                  : recStatus.replace(/_/g, ' ')}
                            </strong>
                            {s.attendeeUids?.includes(student.uid) ? ' · Joined' : ''}
                          </div>
                          {(localSync?.statusNote || s.recordingStatusNote) && (
                            <div className="text-[11px] text-slate-500">
                              {localSync?.statusNote || s.recordingStatusNote}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end">
                          {hasPlayable && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveRecordedAudioOnly(false);
                                  setActiveRecordedSession(mergedSession);
                                }}
                                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#064E3B] text-white font-semibold rounded-lg hover:bg-[#053d2e] cursor-pointer w-full sm:w-auto"
                              >
                                <Video className="w-3.5 h-3.5" />
                                <span>Watch Recording</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveRecordedAudioOnly(true);
                                  setActiveRecordedSession(mergedSession);
                                }}
                                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-slate-300 bg-white text-slate-800 font-medium rounded-lg hover:bg-slate-50 cursor-pointer w-full sm:w-auto"
                              >
                                <Headphones className="w-3.5 h-3.5" />
                                <span>Listen Audio</span>
                              </button>
                            </>
                          )}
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
                                  res.recordingUrl || res.recordingAudioUrl
                                    ? `Cloud recording ready for "${s.title}".`
                                    : res.statusNote || `Recording status for "${s.title}": ${res.recordingStatus}.`
                                );
                              } catch (err) {
                                setRecordingSyncNotice(
                                  err instanceof Error ? err.message : 'Unable to check Zoom cloud recording.'
                                );
                              } finally {
                                setRecordingSyncId(null);
                              }
                            }}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 font-medium cursor-pointer disabled:opacity-50 w-full sm:w-auto"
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

      {activeTab === 'audio-sabak' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">Teacher Audio Sabak Lessons</h2>
            {myAudioLessons.length === 0 ? (
              <p className="text-xs text-slate-500">No audio lessons uploaded for your course yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {myAudioLessons.map((lesson) => (
                  <div key={lesson.id} className="border border-slate-200 rounded-xl p-4 space-y-3">
                    <div>
                      <div className="text-xs text-slate-500">
                        {lesson.courseTitle} · {lesson.teacherName}
                      </div>
                      <div className="text-sm font-bold text-slate-900">{lesson.title}</div>
                      <div className="text-xs text-amber-800">{lesson.surahOrLesson}</div>
                      <p className="text-xs text-slate-600 mt-1">{lesson.description}</p>
                    </div>
                    <AudioPlayer src={lesson.audioUrl} title={lesson.title} knownDuration={lesson.durationSeconds} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">My Recitation History &amp; Teacher Corrections</h3>
            {audioSubmissions.length === 0 ? (
              <p className="text-xs text-slate-500">You have not submitted any Quran recitations yet.</p>
            ) : (
              <div className="space-y-4">
                {audioSubmissions.map((sub) => (
                  <div key={sub.id} className="border border-slate-200 rounded-xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-bold text-slate-900 text-sm">{sub.title}</span>
                        <span className="text-slate-500 ml-2">{sub.surahOrAyah}</span>
                      </div>
                      <span className="font-mono font-semibold uppercase text-amber-800">
                        {sub.status.replace(/_/g, ' ')}
                        {typeof sub.tajweedScore === 'number' ? ` · ${sub.tajweedScore}/100` : ''}
                      </span>
                    </div>
                    <AudioPlayer src={sub.studentAudioUrl} title="Your Recitation" knownDuration={sub.durationSeconds} />
                    {sub.teacherFeedback && (
                      <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-950 space-y-2">
                        <div>
                          <strong>Teacher Feedback:</strong> {sub.teacherFeedback}
                        </div>
                        {sub.teacherFeedbackAudioUrl && (
                          <AudioPlayer src={sub.teacherFeedbackAudioUrl} title="Teacher Voice Correction" />
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'submit-audio' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">Record &amp; Send Quran Sabak to Ustadh</h2>
              <p className="text-xs text-slate-500">
                Record your recitation directly with your microphone or upload an audio file. It goes straight to your Ustadh&apos;s Teacher Portal.
              </p>
            </div>

            {resolvedTeacherUid ? (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
                <div>
                  Sending Sabak directly to:{' '}
                  <strong>{resolvedTeacherName}</strong>
                  {selectedAudioBatch ? ` · Batch: ${selectedAudioBatch.name}` : ''}
                </div>
                <span className="font-mono text-[11px] text-emerald-700 font-semibold">CONNECTED</span>
              </div>
            ) : (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Your account is not assigned to a Teacher / Batch yet. Please ask Academy Admin to assign you to a batch so your recorded Sabak reaches your Ustadh.
                </span>
              </div>
            )}

            {isReadOnlyPreview && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                <strong>Read-Only Admin Preview:</strong> Submitting audio sabaks is disabled while inspecting another student&apos;s portal.
              </div>
            )}

            <form onSubmit={(e) => void handleAudioSubmit(e)} className="space-y-4">
              {batches.length > 1 && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Select Batch / Ustadh
                  </label>
                  <select
                    disabled={isReadOnlyPreview}
                    value={selectedAudioBatch?.id || ''}
                    onChange={(e) => setSelectedAudioBatchId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:opacity-60"
                  >
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} — {b.teacherName} ({b.courseTitle})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Lesson / Sabak Title</label>
                <input
                  type="text"
                  required
                  disabled={isReadOnlyPreview}
                  value={audioTitle}
                  onChange={(e) => setAudioTitle(e.target.value)}
                  placeholder="e.g., Surah Al-Mulk Ayah 1-10 Sabak"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-100 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Surah / Qaida Lesson</label>
                <input
                  type="text"
                  required
                  disabled={isReadOnlyPreview}
                  value={audioSurah}
                  onChange={(e) => setAudioSurah(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-100 disabled:opacity-60"
                />
              </div>

              <AudioRecorder
                onAudioReady={(blob, dur) => setRecordedBlob({ blob, duration: dur })}
              />

              {audioSuccessMsg && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
                  {audioSuccessMsg}
                </div>
              )}
              {audioError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{audioError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isReadOnlyPreview || !recordedBlob || submittingAudio || !resolvedTeacherUid}
                className="px-5 py-2.5 text-xs font-semibold bg-[#0F2547] hover:bg-[#163668] disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg cursor-pointer"
              >
                {isReadOnlyPreview
                  ? 'Read-Only Preview'
                  : submittingAudio
                    ? 'Sending Audio Sabak...'
                    : 'Send Audio Sabak to Teacher'}
              </button>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              My Sent Audio Sabaks &amp; Teacher Feedback ({audioSubmissions.length})
            </h3>
            {audioSubmissions.length === 0 ? (
              <p className="text-xs text-slate-500">No recitations sent yet.</p>
            ) : (
              <div className="space-y-3">
                {audioSubmissions.map((sub) => (
                  <div key={sub.id} className="border border-slate-200 rounded-xl p-4 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 text-sm">{sub.title}</div>
                        <div className="text-slate-500">{sub.surahOrAyah}</div>
                      </div>
                      <span className="font-mono font-semibold uppercase text-amber-800">
                        {sub.status.replace(/_/g, ' ')}
                        {typeof sub.tajweedScore === 'number' ? ` · ${sub.tajweedScore}/100` : ''}
                      </span>
                    </div>
                    <AudioPlayer src={sub.studentAudioUrl} title="Your Sent Recitation" knownDuration={sub.durationSeconds} />
                    {sub.teacherFeedback && (
                      <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-emerald-950 space-y-2">
                        <div>
                          <strong>Ustadh Feedback:</strong> {sub.teacherFeedback}
                        </div>
                        {sub.teacherFeedbackAudioUrl && (
                          <AudioPlayer src={sub.teacherFeedbackAudioUrl} title="Ustadh Voice Correction" />
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'recorded-lessons' && (() => {
        const recordedLiveClasses = mySessions.filter((s) => {
          if (s.recordingPublished === false) return false;
          const localSync = syncedRecordingMap[s.id];
          const recUrl = localSync?.recordingUrl || s.recordingUrl || '';
          const recAudio = localSync?.recordingAudioUrl || s.recordingAudioUrl || '';
          const recFiles = localSync?.recordingFiles?.length ? localSync.recordingFiles : s.recordingFiles || [];
          const hasMedia = Boolean(
            (recUrl && isSafeAcademyUrl(recUrl)) ||
              (recAudio && isSafeAcademyUrl(recAudio)) ||
              recFiles.some((rf) => isSafeAcademyUrl(rf.playUrl) || isSafeAcademyUrl(rf.downloadUrl))
          );
          if (!hasMedia) return false;
          const q = videoSearch.trim().toLowerCase();
          if (!q) return true;
          return (
            s.title.toLowerCase().includes(q) ||
            (s.subjectName || '').toLowerCase().includes(q) ||
            s.teacherName.toLowerCase().includes(q) ||
            s.batchName.toLowerCase().includes(q)
          );
        });

        return (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Recorded Classes &amp; Past Lectures</h2>
              <p className="text-xs text-slate-500">
                Watch recorded live classes and course lessons with speed &amp; audio-only controls
              </p>
            </div>
            <input
              type="search"
              value={videoSearch}
              onChange={(e) => setVideoSearch(e.target.value)}
              placeholder="Search class, Surah, or chapter..."
              className="w-full sm:w-64 px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>

          {activeRecordedSession && (
            <RecordedLecturePlayer
              session={activeRecordedSession}
              initialMode={activeRecordedAudioOnly ? 'audio' : 'video'}
              onClose={() => setActiveRecordedSession(null)}
            />
          )}

          {recordedLiveClasses.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Recorded Live Classes ({recordedLiveClasses.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {recordedLiveClasses.map((s) => (
                  <div key={`student-rec-${s.id}`} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {s.batchName} · {formatSessionDateTime(s.scheduledDate, s.scheduledTime)}
                      </div>
                      <h4 className="text-sm font-bold text-slate-900">
                        {s.title}
                        {s.subjectName ? ` · ${s.subjectName}` : ''}
                      </h4>
                      <div className="text-slate-600">Ustadh / Ustadha: {s.teacherName}</div>
                      <div className="text-slate-500 font-mono tabular-nums">
                        Duration: {s.completedDurationMinutes || s.durationMinutes} min
                      </div>
                    </div>
                    <div className="pt-3 border-t border-slate-200 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveRecordedAudioOnly(false);
                          setActiveRecordedSession(s);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#064E3B] text-white font-semibold rounded-lg cursor-pointer"
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>Watch Video</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveRecordedAudioOnly(true);
                          setActiveRecordedSession(s);
                        }}
                        className="inline-flex items-center justify-center gap-1 px-3 py-2 border border-slate-300 text-slate-700 font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        <Headphones className="w-3.5 h-3.5" />
                        <span>Audio</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeVideo && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900">{activeVideo.title}</h3>
                <button
                  type="button"
                  onClick={() => void handleSaveWatchProgress(activeVideo, activeVideo.durationMinutes * 60, true)}
                  className="px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded-lg cursor-pointer"
                >
                  Mark Lesson Completed
                </button>
              </div>
              <video
                src={activeVideo.videoUrl}
                controls
                onPause={(e) =>
                  void handleSaveWatchProgress(activeVideo, (e.target as HTMLVideoElement).currentTime, false)
                }
                className="w-full max-h-[460px] rounded-lg bg-slate-950"
              />
              <p className="text-xs text-slate-600">{activeVideo.description}</p>
            </div>
          )}

          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Course Chapter Library</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {myVideos.length === 0 ? (
                <div className="col-span-full bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                  No recorded course lessons match your filter yet.
                </div>
              ) : (
                myVideos.map((v) => {
                  const wp = watchProgress.find((w) => w.videoId === v.id);
                  return (
                    <div key={v.id} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
                      <div>
                        <div className="text-[11px] text-slate-500">
                          {v.courseTitle} · {v.chapterName}
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 mt-0.5">{v.title}</h3>
                        <p className="text-xs text-slate-600 mt-1">{v.description}</p>
                      </div>
                      <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs">
                        <span className="text-slate-500 font-mono">
                          {v.durationMinutes}m · {wp?.completed ? 'Completed' : wp ? `Resumed @ ${wp.lastPositionSeconds}s` : 'New'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveVideo(v)}
                          className="px-3 py-1.5 bg-[#0F2547] text-white rounded-lg cursor-pointer"
                        >
                          Watch
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
        );
      })()}

      {activeTab === 'quran-reading' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Quran Reading &amp; Tajweed Learning Tracker</h2>
              <p className="text-xs text-slate-500">
                Track your daily Surah, Ayah bookmark, Juz completion, and Tajweed practice focus
              </p>
            </div>
            <div className="font-arabic text-2xl text-amber-800">
              بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
            </div>
          </div>

          <form onSubmit={(e) => void handleSaveQuranLog(e)} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Current Surah</label>
              <select
                disabled={isReadOnlyPreview}
                value={quranLog.currentSurahNumber}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  const found = QURAN_SURAHS.find((s) => s.number === num);
                  setQuranLog((prev) => ({
                    ...prev,
                    currentSurahNumber: num,
                    currentSurahName: found?.name || prev.currentSurahName,
                  }));
                }}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:opacity-60"
              >
                {QURAN_SURAHS.map((s) => (
                  <option key={s.number} value={s.number}>
                    {s.number}. {s.name} ({s.arabic}) — {s.ayahs} Ayahs
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Current Ayah Bookmark</label>
              <input
                type="number"
                min={1}
                disabled={isReadOnlyPreview}
                value={quranLog.currentAyah}
                onChange={(e) => setQuranLog((p) => ({ ...p, currentAyah: Number(e.target.value) }))}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono disabled:bg-slate-100 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Completed Juz (0–30)</label>
              <input
                type="number"
                min={0}
                max={30}
                disabled={isReadOnlyPreview}
                value={quranLog.completedJuz}
                onChange={(e) => setQuranLog((p) => ({ ...p, completedJuz: Number(e.target.value) }))}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono disabled:bg-slate-100 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Daily Goal (Pages)</label>
              <input
                type="number"
                min={1}
                max={40}
                disabled={isReadOnlyPreview}
                value={quranLog.dailyGoalPages}
                onChange={(e) => setQuranLog((p) => ({ ...p, dailyGoalPages: Number(e.target.value) }))}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono disabled:bg-slate-100 disabled:opacity-60"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Current Tajweed Rule Focus</label>
              <input
                type="text"
                disabled={isReadOnlyPreview}
                value={quranLog.tajweedFocusRule}
                onChange={(e) => setQuranLog((p) => ({ ...p, tajweedFocusRule: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-100 disabled:opacity-60"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">Personal Revision Notes</label>
              <textarea
                rows={2}
                disabled={isReadOnlyPreview}
                value={quranLog.notes}
                onChange={(e) => setQuranLog((p) => ({ ...p, notes: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-100 disabled:opacity-60"
              />
            </div>
            <div className="sm:col-span-3 flex items-center justify-between gap-3">
              <span className={`text-xs font-medium ${quranSaveError ? 'text-red-700' : 'text-emerald-700'}`}>
                {quranSavedMsg}
              </span>
              <button
                type="submit"
                disabled={isReadOnlyPreview}
                className="px-5 py-2 text-xs font-semibold bg-[#0B4AA2] hover:bg-[#08367A] text-white rounded-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isReadOnlyPreview ? 'Read-Only Preview' : 'Save Quran Bookmark'}
              </button>
            </div>
          </form>
        </div>
      )}

      {activeTab === 'homework' && (
        <div className="space-y-4">
          {myHomework.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
              No homework assignments posted for your batch yet.
            </div>
          ) : (
            myHomework.map((hw) => {
              const sub = hwSubmissions.find((s) => s.homeworkId === hw.id);
              return (
                <div key={hw.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs text-slate-500">
                        {hw.courseTitle} · Due {hw.dueDate} · Max Marks: {hw.maxMarks}
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">{hw.title}</h3>
                    </div>
                    <span className="text-xs font-mono font-semibold uppercase text-amber-800">
                      {sub ? sub.status : 'Pending'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{hw.instructions}</p>
                  {hw.attachmentUrl && isSafeAcademyUrl(hw.attachmentUrl) && (
                    <a
                      href={hw.attachmentUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] hover:underline"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Teacher Worksheet</span>
                    </a>
                  )}
                  {hwErrorMap[hw.id] && (
                    <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                      {hwErrorMap[hw.id]}
                    </div>
                  )}

                  {sub ? (
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                      <div>
                        <strong>Your Submission:</strong> {sub.notes}
                      </div>
                      {sub.status === 'reviewed' && (
                        <div className="text-emerald-800 font-medium">
                          Marks: {sub.marksObtained}/{hw.maxMarks} ({sub.grade}) — {sub.teacherComment}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2 pt-2 border-t border-slate-200">
                      {isReadOnlyPreview && (
                        <div className="inline-block px-2 py-0.5 bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-900 rounded">
                          Read-Only Admin Preview — Homework submission disabled
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-3">
                        <input
                          type="text"
                          disabled={isReadOnlyPreview}
                          placeholder={isReadOnlyPreview ? 'Read-Only Preview' : 'Write submission notes...'}
                          value={hwNotesMap[hw.id] || ''}
                          onChange={(e) =>
                            setHwNotesMap((prev) => ({ ...prev, [hw.id]: e.target.value }))
                          }
                          className="w-full sm:flex-1 sm:min-w-[200px] px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-100 disabled:opacity-60"
                        />
                        <input
                          key={hwFileKeyMap[hw.id] || 0}
                          type="file"
                          disabled={isReadOnlyPreview}
                          onChange={(e) =>
                            setHwFileMap((prev) => ({
                              ...prev,
                              [hw.id]: e.target.files?.[0] || null,
                            }))
                          }
                          className="text-xs disabled:opacity-50"
                        />
                        <button
                          type="button"
                          disabled={isReadOnlyPreview || submittingHwId === hw.id}
                          onClick={() => void handleHomeworkSubmit(hw)}
                          className="px-4 py-2 text-xs font-semibold bg-[#0F2547] text-white rounded-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {isReadOnlyPreview
                            ? 'Read-Only Preview'
                            : submittingHwId === hw.id
                              ? 'Submitting...'
                              : 'Submit Homework'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {activeTab === 'attendance' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">My Attendance Record</h2>
            <span className="font-mono font-bold text-sm text-[#0F2547]">{attendancePct}% Overall</span>
          </div>
          {attendance.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No attendance marked yet.</div>
          ) : (
            <>
              <div className="lg:hidden divide-y divide-slate-200">
                {attendance.map((a) => (
                  <div key={a.id} className="p-4 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900">{a.date}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 uppercase font-bold text-[11px]">
                        {a.status}
                      </span>
                    </div>
                    <div className="font-medium text-slate-700">{a.batchName}</div>
                    {a.notes && <div className="text-slate-500">{a.notes}</div>}
                  </div>
                ))}
              </div>
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-3 px-6">Date</th>
                      <th className="py-3 px-6">Batch</th>
                      <th className="py-3 px-6">Status</th>
                      <th className="py-3 px-6">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {attendance.map((a) => (
                      <tr key={a.id}>
                        <td className="py-3 px-6 font-mono">{a.date}</td>
                        <td className="py-3 px-6">{a.batchName}</td>
                        <td className="py-3 px-6 uppercase font-semibold">{a.status}</td>
                        <td className="py-3 px-6 text-slate-500">{a.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === 'progress' && (
        <div className="space-y-4">
          {progressRecords.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
              Your structured progress report will appear once classes begin.
            </div>
          ) : (
            progressRecords.map((p) => (
              <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{p.courseTitle}</h3>
                    <p className="text-xs text-slate-500">Current Lesson: {p.currentLesson}</p>
                  </div>
                  <span className="text-xl font-bold font-mono text-[#0F2547]">{p.overallPct}%</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <div className="text-slate-500">Lessons Completed</div>
                    <div className="font-mono font-bold text-slate-900">
                      {p.completedLessonsCount} / {p.totalLessonsCount}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <div className="text-slate-500">Memorization Surah</div>
                    <div className="font-bold text-slate-900">{p.memorizationSurah}</div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <div className="text-slate-500">Reading Accuracy</div>
                    <div className="font-mono font-bold text-slate-900">{p.readingAccuracyPct}%</div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <div className="text-slate-500">Tajweed Score</div>
                    <div className="font-mono font-bold text-slate-900">{p.tajweedScorePct}%</div>
                  </div>
                </div>
                <div className="text-xs text-slate-600">
                  <strong>Revision Notes:</strong> {p.revisionNotes}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'exams' && (
        <div className="space-y-6">
          {officialMarksheets.filter((m) => m.status === 'published').length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 bg-[#082B6B]/5">
                <h2 className="text-base font-bold text-[#082B6B]">Official Published Student Marksheets</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Verified academic marksheets approved and published by Darul Quran Academy Administration.
                </p>
              </div>
              <div className="divide-y divide-slate-200">
                {officialMarksheets
                  .filter((m) => m.status === 'published')
                  .map((ms) => (
                    <div key={ms.id} className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="font-mono font-bold text-[#082B6B]">{ms.marksheetNumber}</div>
                        <div className="font-bold text-slate-900 text-sm">{ms.examinationName}</div>
                        <div className="text-slate-600">
                          {ms.courseTitle} · {ms.subjects.length} Subjects · Marks: {ms.overallObtainedMarks}/{ms.overallTotalMarks} ({ms.overallPercentage}%) · Grade <strong>{ms.overallGrade}</strong> · {ms.overallPassed ? 'PASS' : 'NEEDS IMPROVEMENT'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPrintableDoc({ type: 'official_marksheet', marksheet: ms })}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0B4AA2] hover:bg-[#08367A] text-white rounded-lg cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>View / Download PDF</span>
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Exams &amp; Published Results</h2>
              {examResults.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setPrintableDoc({
                      type: 'report_card',
                      studentName: student.displayName,
                      results: examResults,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0B4AA2] hover:bg-[#08367A] text-white rounded-lg cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Download Marksheet PDF</span>
                </button>
              )}
            </div>

            {examResults.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No exam results published yet. Upcoming exams: {exams.filter((e) => myBatchIds.has(e.batchId)).length}.
              </div>
            ) : (
              <>
                <div className="lg:hidden divide-y divide-slate-200">
                  {examResults.map((r) => (
                    <div key={r.id} className="p-4 space-y-1.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900">{r.examTitle}</div>
                          <div className="text-slate-500">{r.subjectName}</div>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <div className="font-bold text-slate-900">{r.marksObtained}/{r.maxMarks}</div>
                          <div className="text-[11px] font-bold text-[#0F2547]">Grade {r.grade}</div>
                        </div>
                      </div>
                      {r.remarks && <div className="text-slate-600">{r.remarks}</div>}
                    </div>
                  ))}
                </div>
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="py-3 px-6">Exam</th>
                        <th className="py-3 px-6">Subject</th>
                        <th className="py-3 px-6 text-right">Marks</th>
                        <th className="py-3 px-6">Grade</th>
                        <th className="py-3 px-6">Remarks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {examResults.map((r) => (
                        <tr key={r.id}>
                          <td className="py-3 px-6 font-semibold">{r.examTitle}</td>
                          <td className="py-3 px-6">{r.subjectName}</td>
                          <td className="py-3 px-6 text-right font-mono">
                            {r.marksObtained}/{r.maxMarks}
                          </td>
                          <td className="py-3 px-6 font-bold">{r.grade}</td>
                          <td className="py-3 px-6 text-slate-600">{r.remarks}</td>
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

      {activeTab === 'library' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-base font-bold text-slate-900">Islamic Books &amp; Study Library</h2>
            <input
              type="search"
              value={libSearch}
              onChange={(e) => setLibSearch(e.target.value)}
              placeholder="Filter books..."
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
                    <div className="text-[11px] font-medium text-[#1D4ED8]">{res.courseTitle}</div>
                    <div className="font-bold text-sm text-slate-900 mt-0.5">{res.title}</div>
                    <div className="text-slate-500 mt-0.5">{res.author}</div>
                    {res.summary && <p className="text-slate-600 mt-1.5">{res.summary}</p>}
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setReadingBook(res)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0F2547] text-white rounded-lg cursor-pointer font-medium"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Read / Print PDF</span>
                    </button>
                    {isSafeAcademyUrl(res.fileUrl) && (
                      <a
                        href={res.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 shrink-0"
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

      {activeTab === 'certificates' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">My Academy Certificates</h2>
          {certificates.length === 0 ? (
            <p className="text-xs text-slate-500">
              Completed course certificates issued by Administration will appear here.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {certificates.map((cert) => (
                <div key={cert.id} className="border border-amber-300 bg-amber-50/30 rounded-xl p-5 flex items-center justify-between gap-4">
                  <div className="text-xs space-y-1">
                    <div className="font-mono font-bold text-amber-800">{cert.certificateNumber}</div>
                    <div className="text-sm font-bold text-slate-900">{cert.courseTitle}</div>
                    <div className="text-slate-600">
                      Grade {cert.grade} · Completed {cert.completionDate}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPrintableDoc({ type: 'certificate', cert })}
                    className="px-3.5 py-2 text-xs font-semibold bg-[#0B4AA2] hover:bg-[#08367A] text-white rounded-lg cursor-pointer shrink-0"
                  >
                    Download Award PDF
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'rewards' && (() => {
        const approvedAudioCount = audioSubmissions.filter((s) => s.status === 'approved').length;
        const scoredAudio = audioSubmissions.filter((s) => typeof s.tajweedScore === 'number');
        const avgTajweed =
          scoredAudio.length > 0
            ? Math.round(scoredAudio.reduce((acc, s) => acc + (s.tajweedScore || 0), 0) / scoredAudio.length)
            : myProgress?.tajweedScorePct || 0;
        const reviewedHwCount = hwSubmissions.filter((h) => h.status === 'reviewed').length;
        const attendedLiveCount = mySessions.filter((s) => s.attendeeUids?.includes(student.uid)).length;

        const milestones = [
          {
            title: 'Approved Audio Sabaks',
            metric: `${approvedAudioCount}`,
            detail: 'Tajweed recitations approved by your Ustadh/Ustadha',
            earned: approvedAudioCount >= 1,
          },
          {
            title: 'Tajweed Excellence',
            metric: `${avgTajweed}%`,
            detail: 'Average Tajweed evaluation score (Target: 80%+)',
            earned: avgTajweed >= 80 && (scoredAudio.length > 0 || (myProgress?.tajweedScorePct || 0) > 0),
          },
          {
            title: 'Regular Attendance',
            metric: `${attendancePct}%`,
            detail: `${attendance.length} attendance records logged`,
            earned: attendance.length > 0 && attendancePct >= 85,
          },
          {
            title: 'Homework Dedication',
            metric: `${reviewedHwCount}`,
            detail: 'Graded homework assignments completed',
            earned: reviewedHwCount >= 1,
          },
          {
            title: 'Live Classroom Participation',
            metric: `${attendedLiveCount}`,
            detail: 'Live Zoom sessions joined',
            earned: attendedLiveCount >= 1,
          },
          {
            title: 'Academy Certificates',
            metric: `${certificates.length}`,
            detail: 'Official completion certificates awarded',
            earned: certificates.length >= 1,
          },
        ];

        return (
          <div className="space-y-6">
            {officialAwards.filter((a) => a.status === 'published').length > 0 && (
              <div className="bg-white border border-amber-300 rounded-xl p-6 space-y-4">
                <div>
                  <h2 className="text-base font-bold text-[#082B6B]">Official Academy Achievement Awards</h2>
                  <p className="text-xs text-slate-600">
                    Authorized academic awards issued from verified Darul Quran Academy records.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {officialAwards
                    .filter((a) => a.status === 'published')
                    .map((aw) => (
                      <div key={aw.id} className="border border-amber-300 bg-amber-50/40 rounded-xl p-4 flex items-center justify-between gap-3 text-xs">
                        <div className="space-y-1">
                          <div className="font-mono font-bold text-amber-800">{aw.awardNumber}</div>
                          <div className="font-bold text-sm text-slate-900">{aw.awardTitle}</div>
                          <div className="text-slate-600">{aw.verifiedMetricSource}: <strong>{aw.verifiedMetricValue}</strong> · {aw.awardDate}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPrintableDoc({ type: 'official_award', award: aw })}
                          className="px-3.5 py-2 font-semibold bg-[#0B4AA2] hover:bg-[#08367A] text-white rounded-lg cursor-pointer shrink-0"
                        >
                          View / PDF
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            )}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Rewards &amp; Academic Milestones</h2>
                  <p className="text-xs text-slate-500">
                    Real milestones computed from your approved Sabaks, live class joins, attendance, homework reviews, and certificates
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setPrintableDoc({
                      type: 'award_summary',
                      studentName: student.displayName,
                      studentCode: student.studentCode,
                      courseTitle:
                        courses.find((c) => c.id === student.currentCourseId)?.title ||
                        'Islamic Madrasa Program',
                      milestones,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0B4AA2] hover:bg-[#08367A] text-white rounded-lg cursor-pointer shrink-0"
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>Download Award PDF</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {milestones.map((m) => (
                  <div
                    key={m.title}
                    className={`border rounded-xl p-4 space-y-2 text-xs ${
                      m.earned ? 'bg-amber-50/40 border-amber-300' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">{m.title}</span>
                      <span
                        className={`font-mono font-bold uppercase text-[11px] ${
                          m.earned ? 'text-amber-800' : 'text-slate-500'
                        }`}
                      >
                        {m.earned ? 'Achieved' : 'In Progress'}
                      </span>
                    </div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-[#0F2547]">
                      {m.metric}
                    </div>
                    <div className="text-slate-600">{m.detail}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {activeTab === 'notifications' && <NotificationsPanel notifications={notifications} />}

      {activeTab === 'fees' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">Fee Invoices &amp; Payment Receipts</h2>
          </div>
          {feeRecords.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No fee invoices issued yet.</div>
          ) : (
            <>
              <div className="lg:hidden divide-y divide-slate-200">
                {feeRecords.map((f) => {
                  const settled = isFeeSettledStatus(f.status);
                  const effectiveStatus = computeEffectiveFeeStatus(f, feeSettings.gracePeriodDays);
                  const txRef = f.transactionId || f.upiTransactionRef || f.razorpayPaymentId || f.receiptNumber;
                  return (
                    <div key={f.id} className="p-4 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900">
                            {f.billingMonth} (<span className="capitalize">{f.feeType}</span>)
                          </div>
                          <div className="text-slate-600">{f.courseTitle}</div>
                          <div className="text-[11px] text-slate-500 tabular-nums">Due: {f.dueDate}</div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono font-bold text-slate-900">
                            ₹{f.totalAmountInr.toLocaleString('en-IN')}
                          </div>
                          <span className="inline-block mt-1 px-2 py-0.5 text-[10px] font-semibold uppercase border rounded bg-slate-50 border-slate-200 text-slate-800">
                            {getFeeStatusLabel(effectiveStatus)}
                          </span>
                        </div>
                      </div>
                      {txRef && (
                        <div className="font-mono text-[11px] text-slate-500 break-all">Txn: {txRef}</div>
                      )}
                      {!settled && f.status !== 'refunded' ? (
                        <button
                          type="button"
                          onClick={() => setCheckoutFee(f)}
                          className="w-full px-3 py-2 bg-[#0F2547] text-white font-semibold rounded-lg cursor-pointer"
                        >
                          {f.status === 'rejected' ? 'Retry Payment' : 'Pay via UPI QR / Online'}
                        </button>
                      ) : (f.paidAmountInr || 0) > 0 ? (
                        <button
                          type="button"
                          onClick={() => setPrintableDoc({ type: 'receipt', fee: f })}
                          className="w-full px-3 py-2 border border-slate-200 font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          Receipt PDF
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-3 px-6">Month / Type</th>
                      <th className="py-3 px-6">Course &amp; Due Date</th>
                      <th className="py-3 px-6 text-right">Amount</th>
                      <th className="py-3 px-6">Status &amp; Transaction ID</th>
                      <th className="py-3 px-6 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {feeRecords.map((f) => {
                      const settled = isFeeSettledStatus(f.status);
                      const effectiveStatus = computeEffectiveFeeStatus(f, feeSettings.gracePeriodDays);
                      const txRef = f.transactionId || f.upiTransactionRef || f.razorpayPaymentId || f.receiptNumber;
                      return (
                        <tr key={f.id}>
                          <td className="py-3 px-6 font-medium">
                            {f.billingMonth} (<span className="capitalize">{f.feeType}</span>)
                          </td>
                          <td className="py-3 px-6">
                            <div>{f.courseTitle}</div>
                            <div className="text-[11px] text-slate-500 tabular-nums">Due: {f.dueDate}</div>
                            {((f.booksFeeInr || 0) > 0 || (f.additionalFeeInr || 0) > 0) && (
                              <div className="text-[11px] text-slate-500">
                                Tuition ₹{f.baseAmountInr}
                                {(f.booksFeeInr || 0) > 0 ? ` + Books ₹${f.booksFeeInr}` : ''}
                                {(f.additionalFeeInr || 0) > 0 ? ` + ${f.additionalFeeLabel || 'Addl'} ₹${f.additionalFeeInr}` : ''}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-6 text-right font-mono tabular-nums">
                            ₹{f.totalAmountInr.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-6">
                            <span
                              className={`inline-block px-2 py-0.5 text-[11px] font-semibold uppercase border rounded ${
                                settled
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : effectiveStatus === 'overdue'
                                    ? 'bg-red-50 text-red-800 border-red-200'
                                    : f.status === 'rejected'
                                      ? 'bg-red-50 text-red-800 border-red-200'
                                      : f.status === 'refunded'
                                        ? 'bg-slate-100 text-slate-700 border-slate-300'
                                        : f.status === 'payment_initiated'
                                          ? 'bg-blue-50 text-blue-800 border-blue-200'
                                          : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              {getFeeStatusLabel(effectiveStatus)}
                            </span>
                            {txRef && (
                              <div className="font-mono text-[11px] text-slate-500 mt-0.5">{txRef}</div>
                            )}
                          </td>
                          <td className="py-3 px-6 text-right space-x-2">
                            {!settled && f.status !== 'refunded' ? (
                              <button
                                type="button"
                                onClick={() => setCheckoutFee(f)}
                                className="px-3 py-1.5 bg-[#0F2547] text-white rounded-lg cursor-pointer"
                              >
                                {f.status === 'rejected' ? 'Retry Payment' : 'Pay via UPI QR / Online'}
                              </button>
                            ) : (f.paidAmountInr || 0) > 0 ? (
                              <button
                                type="button"
                                onClick={() => setPrintableDoc({ type: 'receipt', fee: f })}
                                className="px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                              >
                                Receipt PDF
                              </button>
                            ) : null}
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

      {activeTab === 'support' && (
        <SupportDeskPanel
          tickets={tickets}
          onSubmitTicket={async (input) => {
            if (student.uid !== firebaseUser.uid) {
              throw new Error('Admin Sandbox Preview is read-only when inspecting another student account.');
            }
            const id = `tkt-${Date.now()}`;
            await setDoc(doc(db, 'support_tickets', id), {
              id,
              senderUid: student.uid,
              senderName: student.displayName,
              senderRole: student.role,
              subject: input.subject,
              category: 'support',
              message: input.message,
              status: 'open',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            await sendInAppNotification({
              targetUid: primaryBatch?.teacherUid || student.uid,
              title: 'Support Inquiry Submitted',
              message: `${student.displayName}: ${input.subject}`,
              category: 'announcement',
            });
          }}
        />
      )}

      {checkoutFee && (
        <RazorpayFeeModal
          fee={checkoutFee}
          payer={student}
          onClose={() => setCheckoutFee(null)}
          onSuccess={() => setCheckoutFee(null)}
        />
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
