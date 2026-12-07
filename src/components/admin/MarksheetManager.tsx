import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Eye,
  FilePlus2,
  Printer,
  Save,
  Settings2,
  Trash2,
} from 'lucide-react';
import {
  AcademyBrandingSettings,
  GradeConfiguration,
  GradeRule,
  MadrasaBatch,
  MadrasaCourse,
  MadrasaSubject,
  MadrasaUser,
  MarksheetSubjectEntry,
  OfficialMarksheet,
  computeMarksheetSubjectRow,
  recalculateMarksheetTotals,
} from '../../types/madrasa';
import {
  createOrUpdateAcademySubject,
  deleteAcademySubject,
  deleteOfficialMarksheet,
  publishOfficialMarksheet,
  saveGradeConfiguration,
  saveOfficialMarksheetDraft,
} from '../../services/madrasaService';
import { PrintableDocPayload } from '../PrintableDocumentModal';

interface MarksheetManagerProps {
  mode: 'marksheets' | 'subjects' | 'grades';
  actor: MadrasaUser;
  students: MadrasaUser[];
  teachers: MadrasaUser[];
  courses: MadrasaCourse[];
  batches: MadrasaBatch[];
  subjects: MadrasaSubject[];
  marksheets: OfficialMarksheet[];
  gradeConfig: GradeConfiguration;
  branding: AcademyBrandingSettings;
  onOpenPreview: (doc: PrintableDocPayload) => void;
  onMessage: (msg: string, isError?: boolean) => void;
}

export function MarksheetManager({
  mode,
  actor,
  students,
  teachers,
  courses,
  batches,
  subjects,
  marksheets,
  gradeConfig,
  branding,
  onOpenPreview,
  onMessage,
}: MarksheetManagerProps) {
  const isAdmin = actor.role === 'admin' || actor.role === 'super_admin';

  // --- Draft Marksheet Editor State (Blank Template by default) ---
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [marksheetNumber, setMarksheetNumber] = useState<string>('');
  const [studentUid, setStudentUid] = useState<string>(students[0]?.uid || '');
  const [courseId, setCourseId] = useState<string>(courses[0]?.id || '');
  const [examinationName, setExaminationName] = useState<string>('Term Examination');
  const [academicSession, setAcademicSession] = useState<string>('2026–2027');
  const [issueDate, setIssueDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [selectedTeacherUid, setSelectedTeacherUid] = useState<string>('');
  const [overallRemarks, setOverallRemarks] = useState<string>('');
  const [rows, setRows] = useState<MarksheetSubjectEntry[]>([]);
  const [saving, setSaving] = useState(false);

  // Quick Add Subject/Book row form
  const [newSubjName, setNewSubjName] = useState('');
  const [newBookName, setNewBookName] = useState('');
  const [newRowExam, setNewRowExam] = useState('');
  const [newTotalMarks, setNewTotalMarks] = useState('100');
  const [newPassingMarks, setNewPassingMarks] = useState('40');
  const [newObtainedMarks, setNewObtainedMarks] = useState('0');
  const [newRemarks, setNewRemarks] = useState('');

  // Custom Catalog Subject & Book Editor (Admin)
  const [catalogSubjId, setCatalogSubjId] = useState<string | undefined>(undefined);
  const [catalogName, setCatalogName] = useState('');
  const [catalogArabic, setCatalogArabic] = useState('');
  const [catalogBook, setCatalogBook] = useState('');
  const [catalogCourseId, setCatalogCourseId] = useState(courses[0]?.id || '');
  const [catalogTotalMarks, setCatalogTotalMarks] = useState('100');
  const [catalogPassingMarks, setCatalogPassingMarks] = useState('40');
  const [savingCatalog, setSavingCatalog] = useState(false);

  // Grade Config Editor
  const [editRules, setEditRules] = useState<GradeRule[]>(gradeConfig.rules);
  const [editPassPct, setEditPassPct] = useState<string>(
    String(gradeConfig.overallPassingPercentage ?? 40)
  );
  const [savingGrades, setSavingGrades] = useState(false);

  // Filters
  const [searchFilter, setSearchFilter] = useState('');

  const selectedStudent = useMemo(
    () => students.find((s) => s.uid === studentUid) || students[0],
    [students, studentUid]
  );

  const selectedTeacher = useMemo(
    () => teachers.find((t) => t.uid === selectedTeacherUid),
    [teachers, selectedTeacherUid]
  );

  const calculated = useMemo(() => {
    try {
      return recalculateMarksheetTotals(rows, gradeConfig);
    } catch {
      return {
        recalculatedSubjects: rows,
        overallTotalMarks: rows.reduce((s, r) => s + Number(r.totalMarks || 0), 0),
        overallObtainedMarks: rows.reduce((s, r) => s + Number(r.obtainedMarks || 0), 0),
        overallPercentage: 0,
        overallGrade: '—',
        overallPassed: false,
      };
    }
  }, [rows, gradeConfig]);

  const handleResetBlankTemplate = () => {
    setEditingId(undefined);
    setMarksheetNumber('');
    setStudentUid(students[0]?.uid || '');
    setCourseId(students[0]?.currentCourseId || courses[0]?.id || '');
    setExaminationName('');
    setAcademicSession('2026–2027');
    setIssueDate(new Date().toISOString().slice(0, 10));
    setSelectedTeacherUid('');
    setOverallRemarks('');
    setRows([]);
    onMessage('Initialized blank official marksheet template.');
  };

  const handleLoadMarksheetToEditor = (ms: OfficialMarksheet) => {
    setEditingId(ms.id);
    setMarksheetNumber(ms.marksheetNumber);
    setStudentUid(ms.studentUid);
    setCourseId(ms.courseId);
    setExaminationName(ms.examinationName);
    setAcademicSession(ms.academicSession || '2026–2027');
    setIssueDate(ms.issueDate || new Date().toISOString().slice(0, 10));
    setSelectedTeacherUid(ms.teacherUid || '');
    setOverallRemarks(ms.overallRemarks || '');
    setRows(ms.subjects || []);
  };

  const handleAddSubjectRow = () => {
    const cleanSubj = newSubjName.trim();
    if (!cleanSubj) {
      onMessage('Please enter a Subject name before adding.', true);
      return;
    }
    const tot = Math.max(1, Number(newTotalMarks) || 100);
    const pass = Math.max(0, Math.min(tot, Number(newPassingMarks) || 0));
    const obt = Math.max(0, Number(newObtainedMarks) || 0);
    if (obt > tot) {
      onMessage(`Invalid marks: Obtained marks (${obt}) cannot exceed Total marks (${tot}).`, true);
      return;
    }

    try {
      const computed = computeMarksheetSubjectRow(
        {
          id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          subjectName: cleanSubj,
          bookName: newBookName.trim(),
          examinationName: newRowExam.trim() || examinationName.trim() || 'Term Examination',
          totalMarks: tot,
          passingMarks: pass,
          obtainedMarks: obt,
          teacherRemarks: newRemarks.trim(),
        },
        gradeConfig
      );
      setRows((prev) => [...prev, computed]);
      setNewSubjName('');
      setNewBookName('');
      setNewRowExam('');
      setNewObtainedMarks('0');
      setNewRemarks('');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Unable to add subject row.', true);
    }
  };

  const handleQuickAddFromCatalog = (subj: MadrasaSubject) => {
    const tot = Math.max(1, subj.defaultTotalMarks || 100);
    const pass = Math.max(0, Math.min(tot, subj.defaultPassingMarks || 40));
    const computed = computeMarksheetSubjectRow(
      {
        id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        subjectName: subj.name,
        bookName: subj.bookName || '',
        examinationName: examinationName.trim() || 'Term Examination',
        totalMarks: tot,
        passingMarks: pass,
        obtainedMarks: 0,
        teacherRemarks: '',
      },
      gradeConfig
    );
    setRows((prev) => [...prev, computed]);
  };

  const handleUpdateRow = (
    idx: number,
    patch: Partial<Pick<MarksheetSubjectEntry, 'subjectName' | 'bookName' | 'examinationName' | 'totalMarks' | 'passingMarks' | 'obtainedMarks' | 'teacherRemarks'>>
  ) => {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const merged = { ...row, ...patch };
        const tot = Math.max(0, Number(merged.totalMarks) || 0);
        const obt = Math.max(0, Number(merged.obtainedMarks) || 0);
        if (tot > 0 && obt > tot) {
          onMessage(`Obtained marks (${obt}) cannot exceed Total marks (${tot}) for ${merged.subjectName}.`, true);
          return row;
        }
        try {
          return computeMarksheetSubjectRow(
            {
              id: merged.id,
              subjectName: merged.subjectName,
              bookName: merged.bookName,
              examinationName: merged.examinationName,
              totalMarks: tot,
              passingMarks: Math.max(0, Math.min(tot, Number(merged.passingMarks) || 0)),
              obtainedMarks: obt,
              teacherRemarks: merged.teacherRemarks,
            },
            gradeConfig
          );
        } catch {
          return merged;
        }
      })
    );
  };

  const handleMoveRow = (idx: number, dir: -1 | 1) => {
    setRows((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const buildCurrentMarksheetPayload = (statusOverride?: 'draft' | 'published'): OfficialMarksheet => {
    const stu = selectedStudent;
    const course = courses.find((c) => c.id === (courseId || stu?.currentCourseId));
    const batch = batches.find((b) => stu?.assignedBatchIds?.includes(b.id));
    const teacher = selectedTeacher;

    return {
      id: editingId || `draft-${Date.now()}`,
      marksheetNumber: marksheetNumber || `DQA-MS-${new Date().getFullYear()}-DRAFT`,
      studentUid: stu?.uid || '',
      studentName: stu?.displayName || 'Student',
      studentCode: stu?.studentCode,
      parentUid: stu?.linkedParentUids?.[0],
      linkedParentUids: stu?.linkedParentUids || [],
      courseId: course?.id || courseId || '',
      courseTitle: course?.title || stu?.currentCourseId || 'Islamic Madrasa',
      batchId: batch?.id,
      batchName: batch?.name,
      examinationName: examinationName.trim() || 'Official Examination',
      academicSession: academicSession.trim(),
      issueDate,
      subjects: calculated.recalculatedSubjects,
      overallTotalMarks: calculated.overallTotalMarks,
      overallObtainedMarks: calculated.overallObtainedMarks,
      overallPercentage: calculated.overallPercentage,
      overallGrade: calculated.overallGrade,
      overallPassed: calculated.overallPassed,
      teacherUid: teacher?.uid || stu?.assignedTeacherUid || '',
      teacherName: teacher?.displayName || stu?.assignedTeacherName || '',
      teacherSignatureUrl: teacher?.signatureUrl || '',
      principalSignatureUrl: branding.principalSignatureUrl,
      academySealUrl: branding.academySealUrl,
      overallRemarks: overallRemarks.trim(),
      status: statusOverride || 'draft',
      createdByUid: actor.uid,
      createdByName: actor.displayName,
    };
  };

  const handleSaveDraft = async () => {
    if (!selectedStudent) {
      onMessage('Please select a student first.', true);
      return;
    }
    setSaving(true);
    try {
      for (const r of rows) {
        if (r.obtainedMarks > r.totalMarks) {
          throw new Error(`Invalid marks for ${r.subjectName}: obtained cannot exceed total marks.`);
        }
      }
      const saved = await saveOfficialMarksheetDraft({
        actor,
        marksheet: {
          ...buildCurrentMarksheetPayload('draft'),
          ...(editingId ? { id: editingId } : { id: undefined }),
        },
        gradeConfig,
      });
      setEditingId(saved.id);
      setMarksheetNumber(saved.marksheetNumber);
      onMessage(`Saved marksheet draft ${saved.marksheetNumber}. You can edit or preview before publishing.`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Unable to save marksheet draft.', true);
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!isAdmin) {
      onMessage('Only Admin can publish final marksheets.', true);
      return;
    }
    if (!selectedStudent) {
      onMessage('Please select a student first.', true);
      return;
    }
    if (rows.length === 0) {
      onMessage('Add at least one subject and marks before publishing.', true);
      return;
    }
    setSaving(true);
    try {
      const draftSaved = await saveOfficialMarksheetDraft({
        actor,
        marksheet: {
          ...buildCurrentMarksheetPayload('draft'),
          ...(editingId ? { id: editingId } : { id: undefined }),
        },
        gradeConfig,
      });
      const published = await publishOfficialMarksheet({
        admin: actor,
        marksheet: draftSaved,
        gradeConfig,
        branding,
      });
      setEditingId(published.id);
      setMarksheetNumber(published.marksheetNumber);
      onMessage(`Published marksheet ${published.marksheetNumber}. Parent & Student can now view and download PDF.`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Unable to publish marksheet.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCatalogSubject = async () => {
    if (!catalogName.trim()) {
      onMessage('Subject name is required.', true);
      return;
    }
    setSavingCatalog(true);
    try {
      await createOrUpdateAcademySubject({
        admin: actor,
        subject: {
          ...(catalogSubjId ? { id: catalogSubjId } : {}),
          name: catalogName,
          arabicName: catalogArabic,
          bookName: catalogBook,
          courseId: catalogCourseId,
          defaultTotalMarks: Math.max(1, Number(catalogTotalMarks) || 100),
          defaultPassingMarks: Math.max(0, Number(catalogPassingMarks) || 40),
        },
      });
      setCatalogSubjId(undefined);
      setCatalogName('');
      setCatalogArabic('');
      setCatalogBook('');
      onMessage('Subject & Book catalog updated.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Unable to save subject.', true);
    } finally {
      setSavingCatalog(false);
    }
  };

  const handleSaveGrades = async () => {
    setSavingGrades(true);
    try {
      const updatedCount = await saveGradeConfiguration({
        admin: actor,
        config: {
          rules: editRules,
          overallPassingPercentage: Math.max(0, Math.min(100, Number(editPassPct) || 40)),
        },
        recalculateDraftMarksheets: true,
      });
      onMessage(
        `Saved Grade Configuration and automatically recalculated ${updatedCount} draft marksheet(s).`
      );
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Unable to save grade rules.', true);
    } finally {
      setSavingGrades(false);
    }
  };

  const filteredMarksheets = marksheets.filter((ms) => {
    const q = searchFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      ms.studentName.toLowerCase().includes(q) ||
      ms.marksheetNumber.toLowerCase().includes(q) ||
      ms.examinationName.toLowerCase().includes(q) ||
      ms.courseTitle.toLowerCase().includes(q)
    );
  });

  if (mode === 'grades') {
    return (
      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-[#0B4AA2]" />
                Admin Grade Configuration &amp; Passing Criteria
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Configure grade names, percentage bounds, descriptions, and minimum passing percentage. Draft marksheets recalculate automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setEditRules((prev) => [
                  ...prev,
                  {
                    id: `grade-${Date.now()}`,
                    gradeName: 'New',
                    minPercentage: 0,
                    maxPercentage: 0,
                    description: 'Custom Grade',
                    isPassing: true,
                  },
                ])
              }
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-[#0B4AA2] border border-blue-200 hover:bg-blue-100 cursor-pointer"
            >
              + Add Grade Rule
            </button>
          </div>

          <div className="max-w-xs">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Minimum Overall Passing Percentage (%)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              value={editPassPct}
              onChange={(e) => setEditPassPct(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="p-2.5 text-start">Grade Name</th>
                  <th className="p-2.5 text-start">Min %</th>
                  <th className="p-2.5 text-start">Max %</th>
                  <th className="p-2.5 text-start">Description</th>
                  <th className="p-2.5 text-center">Passing?</th>
                  <th className="p-2.5 text-end">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {editRules.map((rule, idx) => (
                  <tr key={rule.id}>
                    <td className="p-2">
                      <input
                        type="text"
                        value={rule.gradeName}
                        onChange={(e) =>
                          setEditRules((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, gradeName: e.target.value } : r))
                          )
                        }
                        className="w-20 px-2 py-1 border border-slate-300 rounded text-xs font-bold"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={rule.minPercentage}
                        onChange={(e) =>
                          setEditRules((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, minPercentage: Number(e.target.value) } : r))
                          )
                        }
                        className="w-20 px-2 py-1 border border-slate-300 rounded text-xs font-mono"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={rule.maxPercentage}
                        onChange={(e) =>
                          setEditRules((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, maxPercentage: Number(e.target.value) } : r))
                          )
                        }
                        className="w-20 px-2 py-1 border border-slate-300 rounded text-xs font-mono"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="text"
                        value={rule.description}
                        onChange={(e) =>
                          setEditRules((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, description: e.target.value } : r))
                          )
                        }
                        className="w-full min-w-[160px] px-2 py-1 border border-slate-300 rounded text-xs"
                      />
                    </td>
                    <td className="p-2 text-center">
                      <input
                        type="checkbox"
                        checked={rule.isPassing}
                        onChange={(e) =>
                          setEditRules((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, isPassing: e.target.checked } : r))
                          )
                        }
                        className="w-4 h-4 accent-emerald-600"
                      />
                    </td>
                    <td className="p-2 text-end">
                      <button
                        type="button"
                        onClick={() => setEditRules((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                        aria-label="Remove grade rule"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button
            type="button"
            disabled={savingGrades}
            onClick={() => void handleSaveGrades()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0B4AA2] to-[#059669] text-white text-xs font-bold shadow-xs hover:opacity-95 cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{savingGrades ? 'Saving & Recalculating...' : 'Save Grade Rules & Recalculate Drafts'}</span>
          </button>
        </div>
      </div>
    );
  }

  if (mode === 'subjects') {
    return (
      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#0B4AA2]" />
            Custom Subject &amp; Book Catalog Management
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Name *</label>
              <input
                type="text"
                value={catalogName}
                onChange={(e) => setCatalogName(e.target.value)}
                placeholder="e.g., Tajweed, Makhraj, Hifz, Hadith"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Book Name</label>
              <input
                type="text"
                value={catalogBook}
                onChange={(e) => setCatalogBook(e.target.value)}
                placeholder="e.g., Noorani Qaida / Juz Amma"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Arabic Title (Optional)</label>
              <input
                type="text"
                value={catalogArabic}
                onChange={(e) => setCatalogArabic(e.target.value)}
                placeholder="التجويد"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-arabic"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Course</label>
              <select
                value={catalogCourseId}
                onChange={(e) => setCatalogCourseId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">All Courses</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Default Total Marks</label>
              <input
                type="number"
                min={1}
                value={catalogTotalMarks}
                onChange={(e) => setCatalogTotalMarks(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Default Passing Marks</label>
              <input
                type="number"
                min={0}
                value={catalogPassingMarks}
                onChange={(e) => setCatalogPassingMarks(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={savingCatalog}
              onClick={() => void handleSaveCatalogSubject()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B4AA2] text-white text-xs font-bold hover:opacity-95 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{catalogSubjId ? 'Update Subject & Book' : 'Create Subject & Book'}</span>
            </button>
            {catalogSubjId && (
              <button
                type="button"
                onClick={() => {
                  setCatalogSubjId(undefined);
                  setCatalogName('');
                  setCatalogArabic('');
                  setCatalogBook('');
                }}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <h4 className="text-sm font-bold text-slate-900 mb-3">
            Configured Academy Subjects &amp; Books ({subjects.length})
          </h4>
          {subjects.length === 0 ? (
            <p className="text-xs text-slate-500">
              No subjects configured yet. Create any subject &amp; book above — nothing is permanently hardcoded.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {subjects.map((s) => (
                <div
                  key={s.id}
                  className="border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-2 bg-slate-50/70"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-slate-900 truncate">{s.name}</div>
                    <div className="text-xs text-slate-600 truncate">
                      Book: {s.bookName || '—'} · Total: {s.defaultTotalMarks ?? 100} / Pass: {s.defaultPassingMarks ?? 40}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setCatalogSubjId(s.id);
                        setCatalogName(s.name);
                        setCatalogArabic(s.arabicName || '');
                        setCatalogBook(s.bookName || '');
                        setCatalogCourseId(s.courseId || '');
                        setCatalogTotalMarks(String(s.defaultTotalMarks ?? 100));
                        setCatalogPassingMarks(String(s.defaultPassingMarks ?? 40));
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-[#0B4AA2] hover:bg-blue-50 cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void deleteAcademySubject({ admin: actor, subject: s });
                      }}
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                      aria-label="Delete subject"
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
    );
  }

  // Default: mode === 'marksheets'
  return (
    <div className="space-y-5">
      {/* Toolbar Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-[#082B6B]">
              Official Student Marksheet Editor (Blank Template Ready)
            </h3>
            <p className="text-xs text-slate-500">
              Manually enter subjects, books, total marks, passing marks, obtained marks, teacher remarks, and select an authorized teacher signature before publishing.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleResetBlankTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Create New Marksheet</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenPreview({ type: 'official_marksheet', marksheet: buildCurrentMarksheetPayload() })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#0B4AA2] border border-blue-200 text-xs font-semibold cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview Marksheet</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenPreview({ type: 'official_marksheet', marksheet: buildCurrentMarksheetPayload() })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Download PDF / Print</span>
            </button>
          </div>
        </div>

        {/* Student, Course, Examination, Signature Selection */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Student</label>
            <select
              value={studentUid}
              onChange={(e) => {
                setStudentUid(e.target.value);
                const found = students.find((s) => s.uid === e.target.value);
                if (found?.currentCourseId) setCourseId(found.currentCourseId);
                if (found?.assignedTeacherUid) setSelectedTeacherUid(found.assignedTeacherUid);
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
            <label className="block text-xs font-semibold text-slate-700 mb-1">Course</label>
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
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
            <label className="block text-xs font-semibold text-slate-700 mb-1">Examination Name</label>
            <input
              type="text"
              value={examinationName}
              onChange={(e) => setExaminationName(e.target.value)}
              placeholder="e.g., Mid-Term Evaluation 2026"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Academic Session</label>
            <input
              type="text"
              value={academicSession}
              onChange={(e) => setAcademicSession(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Issue Date</label>
            <input
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Authorized Teacher Signature
            </label>
            <select
              value={selectedTeacherUid}
              onChange={(e) => setSelectedTeacherUid(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">No Teacher Signature Selected</option>
              {teachers.map((t) => (
                <option key={t.uid} value={t.uid}>
                  {t.displayName} {t.signatureUrl ? '✓ (Signature Ready)' : '(No PNG Uploaded)'}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Quick Catalog Picker */}
        {subjects.length > 0 && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div className="text-[11px] font-bold text-slate-700 mb-2">
              Quick Insert Saved Subject &amp; Book:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {subjects.map((subj) => (
                <button
                  key={subj.id}
                  type="button"
                  onClick={() => handleQuickAddFromCatalog(subj)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#0B4AA2] text-xs font-medium text-slate-800 cursor-pointer"
                >
                  + {subj.name} {subj.bookName ? `(${subj.bookName})` : ''}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Manual Subject + Book + Marks Row Adder */}
        <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-3.5 space-y-2.5">
          <div className="text-xs font-bold text-[#082B6B]">
            Add Subject &amp; Book Row to Marksheet
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <input
              type="text"
              value={newSubjName}
              onChange={(e) => setNewSubjName(e.target.value)}
              placeholder="Subject Name (e.g., Tajweed)"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={newBookName}
              onChange={(e) => setNewBookName(e.target.value)}
              placeholder="Book Name (e.g., Noorani Qaida)"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={newRowExam}
              onChange={(e) => setNewRowExam(e.target.value)}
              placeholder="Exam Name (optional)"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={newRemarks}
              onChange={(e) => setNewRemarks(e.target.value)}
              placeholder="Teacher Remarks"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-600 shrink-0">Total:</span>
              <input
                type="number"
                min={1}
                value={newTotalMarks}
                onChange={(e) => setNewTotalMarks(e.target.value)}
                className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-600 shrink-0">Pass:</span>
              <input
                type="number"
                min={0}
                value={newPassingMarks}
                onChange={(e) => setNewPassingMarks(e.target.value)}
                className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-600 shrink-0">Obtained:</span>
              <input
                type="number"
                min={0}
                value={newObtainedMarks}
                onChange={(e) => setNewObtainedMarks(e.target.value)}
                className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-mono font-bold text-[#0B4AA2]"
              />
            </div>
            <button
              type="button"
              onClick={handleAddSubjectRow}
              className="px-3 py-1.5 rounded-lg bg-[#0B4AA2] text-white text-xs font-bold hover:opacity-95 cursor-pointer"
            >
              + Add Subject &amp; Book
            </button>
          </div>
        </div>

        {/* Editable Rows Table */}
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[#082B6B] text-white">
              <tr>
                <th className="p-2 text-start">Order</th>
                <th className="p-2 text-start">Subject</th>
                <th className="p-2 text-start">Book</th>
                <th className="p-2 text-start">Total</th>
                <th className="p-2 text-start">Pass</th>
                <th className="p-2 text-start">Obtained</th>
                <th className="p-2 text-center">% · Grade</th>
                <th className="p-2 text-start">Teacher Remarks</th>
                <th className="p-2 text-end">Delete</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {calculated.recalculatedSubjects.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-6 text-center text-slate-500">
                    Blank Template — Add subjects &amp; enter obtained marks above.
                  </td>
                </tr>
              ) : (
                calculated.recalculatedSubjects.map((row, idx) => (
                  <tr key={row.id}>
                    <td className="p-2 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveRow(idx, -1)}
                        className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                        aria-label="Move up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === rows.length - 1}
                        onClick={() => handleMoveRow(idx, 1)}
                        className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                        aria-label="Move down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </td>
                    <td className="p-2">
                      <input
                        type="text"
                        value={row.subjectName}
                        onChange={(e) => handleUpdateRow(idx, { subjectName: e.target.value })}
                        className="w-36 px-2 py-1 border border-slate-200 rounded"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="text"
                        value={row.bookName}
                        onChange={(e) => handleUpdateRow(idx, { bookName: e.target.value })}
                        className="w-36 px-2 py-1 border border-slate-200 rounded"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        min={1}
                        value={row.totalMarks}
                        onChange={(e) => handleUpdateRow(idx, { totalMarks: Number(e.target.value) })}
                        className="w-16 px-2 py-1 border border-slate-200 rounded font-mono"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        min={0}
                        value={row.passingMarks}
                        onChange={(e) => handleUpdateRow(idx, { passingMarks: Number(e.target.value) })}
                        className="w-16 px-2 py-1 border border-slate-200 rounded font-mono"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        min={0}
                        max={row.totalMarks}
                        value={row.obtainedMarks}
                        onChange={(e) => handleUpdateRow(idx, { obtainedMarks: Number(e.target.value) })}
                        className="w-16 px-2 py-1 border border-blue-300 rounded font-mono font-bold text-[#0B4AA2]"
                      />
                    </td>
                    <td className="p-2 text-center whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded font-bold ${
                          row.passed ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {row.percentage}% · {row.grade} ({row.passed ? 'PASS' : 'FAIL'})
                      </span>
                    </td>
                    <td className="p-2">
                      <input
                        type="text"
                        value={row.teacherRemarks}
                        onChange={(e) => handleUpdateRow(idx, { teacherRemarks: e.target.value })}
                        className="w-40 px-2 py-1 border border-slate-200 rounded"
                      />
                    </td>
                    <td className="p-2 text-end">
                      <button
                        type="button"
                        onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                        aria-label="Remove row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Overall Summary + Overall Remarks + Action Buttons */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center bg-slate-50 border border-slate-200 rounded-xl p-3.5">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Overall Teacher / Principal Remarks
            </label>
            <input
              type="text"
              value={overallRemarks}
              onChange={(e) => setOverallRemarks(e.target.value)}
              placeholder="e.g., MashaAllah excellent Tajweed discipline and attendance."
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-2.5 text-xs">
            <div className="text-slate-500">Overall Calculated Result</div>
            <div className="font-extrabold text-sm text-[#082B6B]">
              {calculated.overallObtainedMarks} / {calculated.overallTotalMarks} ({calculated.overallPercentage}%) ·{' '}
              <span className={calculated.overallPassed ? 'text-emerald-700' : 'text-red-700'}>
                {calculated.overallGrade} · {rows.length === 0 ? 'DRAFT' : calculated.overallPassed ? 'PASS' : 'FAIL'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveDraft()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B4AA2] text-white text-xs font-bold hover:opacity-95 cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save as Draft'}</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              disabled={saving || rows.length === 0}
              onClick={() => void handlePublish()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Publish Marksheet</span>
            </button>
          )}
        </div>
      </div>

      {/* Saved Drafts & Published Marksheets List */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-900">
            Saved &amp; Published Official Marksheets ({filteredMarksheets.length})
          </h4>
          <input
            type="search"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="Search student, exam, marksheet no..."
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-64 max-w-full"
          />
        </div>

        {filteredMarksheets.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">No saved marksheets yet.</p>
        ) : (
          <div className="space-y-2.5">
            {filteredMarksheets.map((ms) => (
              <div
                key={ms.id}
                className="border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-slate-900">{ms.studentName}</span>
                    <span className="font-mono text-[11px] text-[#0B4AA2] font-semibold">
                      {ms.marksheetNumber}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        ms.status === 'published'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {ms.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {ms.examinationName} · {ms.courseTitle} · Marks: {ms.overallObtainedMarks}/
                    {ms.overallTotalMarks} ({ms.overallPercentage}% · Grade {ms.overallGrade})
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleLoadMarksheetToEditor(ms)}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    Edit Marks
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPreview({ type: 'official_marksheet', marksheet: ms })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-xs font-semibold text-[#0B4AA2] hover:bg-blue-100 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview / PDF</span>
                  </button>
                  {isAdmin && ms.status === 'draft' && (
                    <button
                      type="button"
                      onClick={() =>
                        void publishOfficialMarksheet({
                          admin: actor,
                          marksheet: ms,
                          gradeConfig,
                          branding,
                        })
                          .then(() => onMessage(`Published ${ms.marksheetNumber}.`))
                          .catch((err) => onMessage(err instanceof Error ? err.message : 'Publish failed.', true))
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
                    >
                      Publish
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Delete marksheet ${ms.marksheetNumber}? This action cannot be undone.`)) {
                          void deleteOfficialMarksheet({ admin: actor, marksheet: ms }).then(() =>
                            onMessage(`Deleted ${ms.marksheetNumber}.`)
                          );
                        }
                      }}
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                      aria-label="Delete marksheet"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
