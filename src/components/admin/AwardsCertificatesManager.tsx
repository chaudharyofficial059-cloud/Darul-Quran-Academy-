import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Eye, GraduationCap, ShieldAlert, Trash2 } from 'lucide-react';
import {
  AcademyBrandingSettings,
  CertificateRecord,
  MadrasaCourse,
  MadrasaUser,
  OfficialAward,
  VerifiedAwardCategory,
} from '../../types/madrasa';
import {
  VerifiedStudentMetrics,
  computeVerifiedStudentMetrics,
  deleteOfficialAward,
  issueStudentCertificate,
  saveOfficialAward,
} from '../../services/madrasaService';
import { PrintableDocPayload } from '../PrintableDocumentModal';

interface AwardsCertificatesManagerProps {
  admin: MadrasaUser;
  students: MadrasaUser[];
  teachers: MadrasaUser[];
  courses: MadrasaCourse[];
  awards: OfficialAward[];
  certificates: CertificateRecord[];
  branding: AcademyBrandingSettings;
  onOpenPreview: (doc: PrintableDocPayload) => void;
  onMessage: (msg: string, isError?: boolean) => void;
}

const AWARD_CATEGORY_META: Array<{
  category: VerifiedAwardCategory;
  defaultTitle: string;
  defaultCriteria: string;
  sourceLabel: string;
}> = [
  {
    category: 'tajweed_excellence',
    defaultTitle: 'Tajweed Excellence Award',
    defaultCriteria: 'Awarded based on verified teacher Tajweed scores in reviewed Audio Sabak submissions.',
    sourceLabel: 'Reviewed Audio Sabak Tajweed Scores',
  },
  {
    category: 'regular_attendance',
    defaultTitle: 'Regular Attendance Award',
    defaultCriteria: 'Awarded for consistent attendance verified in official Madrasa class registers.',
    sourceLabel: 'Official Class Attendance Register',
  },
  {
    category: 'approved_audio_sabaks',
    defaultTitle: 'Approved Audio Sabak Consistency Award',
    defaultCriteria: 'Awarded based on teacher-approved Quran & Qaida recitation submissions.',
    sourceLabel: 'Approved Audio Sabak Submissions',
  },
  {
    category: 'homework_completion',
    defaultTitle: 'Homework Completion Award',
    defaultCriteria: 'Awarded based on submitted and teacher-graded Madrasa homework assignments.',
    sourceLabel: 'Graded Homework Records',
  },
  {
    category: 'outstanding_performance',
    defaultTitle: 'Outstanding Academic Performance Award',
    defaultCriteria: 'Awarded based on verified Official Marksheet & Exam performance percentage.',
    sourceLabel: 'Published Marksheets & Exam Results',
  },
  {
    category: 'course_achievement',
    defaultTitle: 'Course Milestone Achievement Award',
    defaultCriteria: 'Awarded based on verified completed lessons in Student Progress tracking.',
    sourceLabel: 'Verified Course Progress Tracker',
  },
];

function resolveVerifiedMetricForCategory(
  category: VerifiedAwardCategory,
  metrics: VerifiedStudentMetrics | null
): { value: string; hasRecord: boolean } {
  if (!metrics) return { value: '', hasRecord: false };
  switch (category) {
    case 'tajweed_excellence':
      return {
        value: metrics.avgTajweedScore > 0 ? `${metrics.avgTajweedScore}% Avg Tajweed Score` : '',
        hasRecord: metrics.avgTajweedScore > 0,
      };
    case 'regular_attendance':
      return {
        value:
          metrics.attendanceTotal > 0
            ? `${metrics.attendanceRatePct}% (${metrics.attendancePresent}/${metrics.attendanceTotal} classes)`
            : '',
        hasRecord: metrics.attendanceTotal > 0 && metrics.attendancePresent > 0,
      };
    case 'approved_audio_sabaks':
      return {
        value:
          metrics.audioApproved > 0
            ? `${metrics.audioApproved} Approved Audio Sabak(s)`
            : '',
        hasRecord: metrics.audioApproved > 0,
      };
    case 'homework_completion':
      return {
        value:
          metrics.homeworkGraded > 0
            ? `${metrics.homeworkGraded} Graded Homework(s)`
            : '',
        hasRecord: metrics.homeworkGraded > 0,
      };
    case 'outstanding_performance':
      return {
        value:
          metrics.examCount > 0 && metrics.avgExamPct > 0
            ? `${metrics.avgExamPct}% Across ${metrics.examCount} Evaluation(s)`
            : '',
        hasRecord: metrics.examCount > 0 && metrics.avgExamPct > 0,
      };
    case 'course_achievement':
      return {
        value:
          metrics.completedLessonsCount > 0
            ? `${metrics.completedLessonsCount}/${metrics.totalLessonsCount} Lessons (${metrics.progressOverallPct}%)`
            : '',
        hasRecord: metrics.completedLessonsCount > 0,
      };
    default:
      return { value: '', hasRecord: false };
  }
}

export function AwardsCertificatesManager({
  admin,
  students,
  teachers,
  courses,
  awards,
  certificates,
  branding,
  onOpenPreview,
  onMessage,
}: AwardsCertificatesManagerProps) {
  const [subTab, setSubTab] = useState<'awards' | 'certificates'>('awards');

  // --- Official Verified Award Form ---
  const [awardStudentUid, setAwardStudentUid] = useState(students[0]?.uid || '');
  const [awardCategory, setAwardCategory] = useState<VerifiedAwardCategory>('regular_attendance');
  const [metrics, setMetrics] = useState<VerifiedStudentMetrics | null>(null);
  const [loadingMetrics, setLoadingMetrics] = useState(false);

  const meta = AWARD_CATEGORY_META.find((m) => m.category === awardCategory) || AWARD_CATEGORY_META[0];
  const [awardTitle, setAwardTitle] = useState(meta.defaultTitle);
  const [awardDesc, setAwardDesc] = useState(
    'In recognition of verified dedication, adab, and excellence in Darul Quran Academy studies.'
  );
  const [awardCriteria, setAwardCriteria] = useState(meta.defaultCriteria);
  const [awardDate, setAwardDate] = useState(new Date().toISOString().slice(0, 10));
  const [awardTeacherUid, setAwardTeacherUid] = useState('');
  const [savingAward, setSavingAward] = useState(false);

  // --- Completion Certificate Form ---
  const [certStudentUid, setCertStudentUid] = useState(students[0]?.uid || '');
  const [certCourseId, setCertCourseId] = useState(courses[0]?.id || '');
  const [certGrade, setCertGrade] = useState('A+ (Mumtaz)');
  const [certDate, setCertDate] = useState(new Date().toISOString().slice(0, 10));
  const [certTeacherUid, setCertTeacherUid] = useState('');
  const [issuingCert, setIssuingCert] = useState(false);

  useEffect(() => {
    if (!awardStudentUid) {
      setMetrics(null);
      return;
    }
    let cancelled = false;
    setLoadingMetrics(true);
    void computeVerifiedStudentMetrics(awardStudentUid)
      .then((res) => {
        if (!cancelled) setMetrics(res);
      })
      .finally(() => {
        if (!cancelled) setLoadingMetrics(false);
      });
    return () => {
      cancelled = true;
    };
  }, [awardStudentUid]);

  const handleCategoryChange = (cat: VerifiedAwardCategory) => {
    setAwardCategory(cat);
    const nextMeta = AWARD_CATEGORY_META.find((m) => m.category === cat);
    if (nextMeta) {
      setAwardTitle(nextMeta.defaultTitle);
      setAwardCriteria(nextMeta.defaultCriteria);
    }
  };

  const verifiedMetric = resolveVerifiedMetricForCategory(awardCategory, metrics);
  const selectedAwardStudent = students.find((s) => s.uid === awardStudentUid);
  const selectedAwardTeacher = teachers.find((t) => t.uid === awardTeacherUid);

  const handleSaveAward = async (publish: boolean) => {
    if (!selectedAwardStudent) {
      onMessage('Please select a student.', true);
      return;
    }
    if (!verifiedMetric.hasRecord) {
      onMessage(
        `Cannot issue "${awardTitle}": Student has zero verified records in ${meta.sourceLabel}. Awards never use unverified data.`,
        true
      );
      return;
    }
    setSavingAward(true);
    try {
      const course = courses.find((c) => c.id === selectedAwardStudent.currentCourseId);
      const saved = await saveOfficialAward({
        admin,
        award: {
          studentUid: selectedAwardStudent.uid,
          studentName: selectedAwardStudent.displayName,
          studentCode: selectedAwardStudent.studentCode,
          parentUid: selectedAwardStudent.linkedParentUids?.[0],
          linkedParentUids: selectedAwardStudent.linkedParentUids || [],
          courseId: course?.id || selectedAwardStudent.currentCourseId,
          courseTitle: course?.title || selectedAwardStudent.currentCourseId,
          category: awardCategory,
          awardTitle: awardTitle.trim() || meta.defaultTitle,
          description: awardDesc.trim(),
          achievementCriteria: awardCriteria.trim(),
          verifiedMetricValue: verifiedMetric.value,
          verifiedMetricSource: meta.sourceLabel,
          awardDate,
          teacherUid: selectedAwardTeacher?.uid || '',
          teacherName: selectedAwardTeacher?.displayName || '',
          teacherSignatureUrl: selectedAwardTeacher?.signatureUrl || '',
          principalSignatureUrl: branding.principalSignatureUrl,
          academySealUrl: branding.academySealUrl,
          status: publish ? 'published' : 'draft',
        },
      });
      onMessage(
        `${publish ? 'Published' : 'Saved draft'} official award ${saved.awardNumber} for ${saved.studentName}.`
      );
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Unable to save award.', true);
    } finally {
      setSavingAward(false);
    }
  };

  const handleIssueCert = async () => {
    const stu = students.find((s) => s.uid === certStudentUid);
    const crs = courses.find((c) => c.id === certCourseId);
    const tchr = teachers.find((t) => t.uid === certTeacherUid);
    if (!stu || !crs) {
      onMessage('Please select both Student and Course.', true);
      return;
    }
    if (!certGrade.trim() || !certDate) {
      onMessage('Final grade and completion date are required.', true);
      return;
    }
    setIssuingCert(true);
    try {
      const cert = await issueStudentCertificate({
        admin,
        student: stu,
        course: crs,
        grade: certGrade.trim(),
        completionDate: certDate,
        teacherUid: tchr?.uid,
        teacherName: tchr?.displayName,
        teacherSignatureUrl: tchr?.signatureUrl,
        principalSignatureUrl: branding.principalSignatureUrl,
        academySealUrl: branding.academySealUrl,
      });
      onMessage(`Issued official Certificate of Completion ${cert.certificateNumber} to ${stu.displayName}.`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Unable to issue certificate.', true);
    } finally {
      setIssuingCert(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubTab('awards')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            subTab === 'awards'
              ? 'bg-[#0B4AA2] text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Award className="w-4 h-4" />
          <span>Academic Rewards &amp; Verified Awards ({awards.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('certificates')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            subTab === 'certificates'
              ? 'bg-[#059669] text-white shadow-xs'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          <span>Certificate of Completion ({certificates.length})</span>
        </button>
      </div>

      {subTab === 'awards' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div>
              <h3 className="text-base font-extrabold text-[#082B6B]">
                Issue Verified Academic Award
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Awards verify real attendance, approved audio sabaks, graded homework, and exam performance from Firestore. Unverified awards are blocked.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Student</label>
                <select
                  value={awardStudentUid}
                  onChange={(e) => setAwardStudentUid(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select Student...</option>
                  {students.map((s) => (
                    <option key={s.uid} value={s.uid}>
                      {s.displayName} {s.studentCode ? `(${s.studentCode})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Verified Achievement Category</label>
                <select
                  value={awardCategory}
                  onChange={(e) => handleCategoryChange(e.target.value as VerifiedAwardCategory)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {AWARD_CATEGORY_META.map((m) => (
                    <option key={m.category} value={m.category}>
                      {m.defaultTitle}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Award Date</label>
                <input
                  type="date"
                  value={awardDate}
                  onChange={(e) => setAwardDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {/* Live Verified Metric Check */}
            <div
              className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                loadingMetrics
                  ? 'bg-slate-50 border-slate-200 text-slate-600'
                  : verifiedMetric.hasRecord
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-amber-50 border-amber-300 text-amber-900'
              }`}
            >
              <div className="flex items-center gap-2">
                {verifiedMetric.hasRecord ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <span>
                  {loadingMetrics
                    ? 'Verifying academy records...'
                    : verifiedMetric.hasRecord
                      ? `Verified ${meta.sourceLabel}: ${verifiedMetric.value}`
                      : `No verified records found for "${meta.sourceLabel}" for this student yet.`}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Award Title</label>
                <input
                  type="text"
                  value={awardTitle}
                  onChange={(e) => setAwardTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Authorized Teacher Signature
                </label>
                <select
                  value={awardTeacherUid}
                  onChange={(e) => setAwardTeacherUid(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">No Teacher Signature Selected</option>
                  {teachers.map((t) => (
                    <option key={t.uid} value={t.uid}>
                      {t.displayName} {t.signatureUrl ? '✓' : '(No PNG uploaded)'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={awardDesc}
                  onChange={(e) => setAwardDesc(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Achievement Criteria</label>
                <textarea
                  rows={2}
                  value={awardCriteria}
                  onChange={(e) => setAwardCriteria(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={savingAward || !verifiedMetric.hasRecord}
                onClick={() => void handleSaveAward(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Save Draft Award
              </button>
              <button
                type="button"
                disabled={savingAward || !verifiedMetric.hasRecord}
                onClick={() => void handleSaveAward(true)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#0B4AA2] to-[#059669] text-white text-xs font-bold hover:opacity-95 cursor-pointer disabled:opacity-50"
              >
                {savingAward ? 'Saving...' : 'Publish Verified Award'}
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
            <h4 className="text-sm font-bold text-slate-900">Issued &amp; Draft Official Awards ({awards.length})</h4>
            {awards.length === 0 ? (
              <p className="text-xs text-slate-500">No awards created yet.</p>
            ) : (
              <div className="space-y-2">
                {awards.map((aw) => (
                  <div
                    key={aw.id}
                    className="border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60"
                  >
                    <div>
                      <div className="font-bold text-sm text-slate-900">
                        {aw.studentName} · {aw.awardTitle}
                      </div>
                      <div className="text-xs text-slate-600">
                        {aw.awardNumber} · Verified: <strong>{aw.verifiedMetricValue}</strong> · Date: {aw.awardDate}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenPreview({ type: 'official_award', award: aw })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 text-[#0B4AA2] border border-blue-200 text-xs font-semibold cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Preview / PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Delete award ${aw.awardNumber}? This action cannot be undone.`)) {
                            void deleteOfficialAward({ admin, award: aw }).then(() =>
                              onMessage(`Deleted award ${aw.awardNumber}.`)
                            );
                          }
                        }}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                        aria-label="Delete award"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'certificates' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div>
              <h3 className="text-base font-extrabold text-[#082B6B]">
                Issue Official Certificate of Completion
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Completion certificates require Admin authorization and use the unified Darul Quran Academy design, Round Seal, Principal signature, and selected Teacher signature.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Student</label>
                <select
                  value={certStudentUid}
                  onChange={(e) => {
                    setCertStudentUid(e.target.value);
                    const found = students.find((s) => s.uid === e.target.value);
                    if (found?.currentCourseId) setCertCourseId(found.currentCourseId);
                    if (found?.assignedTeacherUid) setCertTeacherUid(found.assignedTeacherUid);
                  }}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select Student...</option>
                  {students.map((s) => (
                    <option key={s.uid} value={s.uid}>
                      {s.displayName} {s.studentCode ? `(${s.studentCode})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Completed Course</label>
                <select
                  value={certCourseId}
                  onChange={(e) => setCertCourseId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Final Grade</label>
                <input
                  type="text"
                  value={certGrade}
                  onChange={(e) => setCertGrade(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Completion Date</label>
                <input
                  type="date"
                  value={certDate}
                  onChange={(e) => setCertDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Authorized Teacher Signature
                </label>
                <select
                  value={certTeacherUid}
                  onChange={(e) => setCertTeacherUid(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">No Teacher Signature Selected</option>
                  {teachers.map((t) => (
                    <option key={t.uid} value={t.uid}>
                      {t.displayName} {t.signatureUrl ? '✓' : '(No PNG)'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="button"
              disabled={issuingCert}
              onClick={() => void handleIssueCert()}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#0B4AA2] to-[#059669] text-white text-xs font-bold hover:opacity-95 cursor-pointer disabled:opacity-60"
            >
              {issuingCert ? 'Issuing Certificate...' : 'Approve & Issue Completion Certificate'}
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
            <h4 className="text-sm font-bold text-slate-900">Issued Certificates ({certificates.length})</h4>
            {certificates.length === 0 ? (
              <p className="text-xs text-slate-500">No certificates issued yet.</p>
            ) : (
              <div className="space-y-2">
                {certificates.map((c) => (
                  <div
                    key={c.id}
                    className="border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60"
                  >
                    <div>
                      <div className="font-bold text-sm text-slate-900">
                        {c.studentName} · {c.courseTitle}
                      </div>
                      <div className="text-xs text-slate-600">
                        {c.certificateNumber} · Grade: {c.grade} · Completed: {c.completionDate}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenPreview({ type: 'certificate', cert: c })}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 text-[#0B4AA2] border border-blue-200 text-xs font-semibold cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview / PDF</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
