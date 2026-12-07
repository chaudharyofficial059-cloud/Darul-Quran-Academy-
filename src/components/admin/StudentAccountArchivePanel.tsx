import { useMemo, useState } from 'react';
import { Archive, Lock, Search, ShieldCheck, Trash2, Unlock, UserX } from 'lucide-react';
import {
  AdmissionApplication,
  CertificateRecord,
  FeeRecord,
  MadrasaBatch,
  MadrasaCourse,
  MadrasaUser,
  OfficialAward,
  OfficialMarksheet,
  StudentAccountArchiveStatus,
  StudentArchiveRecord,
  isStudentAccountDeactivated,
} from '../../types/madrasa';
import {
  adminSetUserActiveStatus,
  archiveAndSynchronizeStudentRecord,
  permanentlyDeleteStudentLoginAccount,
  updateStudentArchiveRecordStatus,
} from '../../services/madrasaService';

interface StudentAccountArchivePanelProps {
  mode: 'accounts' | 'archive';
  admin: MadrasaUser;
  students: MadrasaUser[];
  allUsers: MadrasaUser[];
  courses: MadrasaCourse[];
  batches: MadrasaBatch[];
  admissions: AdmissionApplication[];
  feeRecords: FeeRecord[];
  marksheets: OfficialMarksheet[];
  awards: OfficialAward[];
  certificates: CertificateRecord[];
  archiveRecords: StudentArchiveRecord[];
  onMessage: (msg: string, isError?: boolean) => void;
}

const ARCHIVE_STATUS_OPTIONS: StudentAccountArchiveStatus[] = [
  'Active',
  'Locked',
  'Completed',
  'Withdrawn',
  'Archived',
  'Login Account Deleted',
];

export function StudentAccountArchivePanel({
  mode,
  admin,
  students,
  allUsers,
  courses,
  batches,
  admissions,
  feeRecords,
  marksheets,
  awards,
  certificates,
  archiveRecords,
  onMessage,
}: StudentAccountArchivePanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [busyUid, setBusyUid] = useState('');
  const [expandedArchiveId, setExpandedArchiveId] = useState<string | null>(null);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (!q) return true;
      return (
        s.displayName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.studentCode || '').toLowerCase().includes(q)
      );
    });
  }, [students, searchQuery]);

  const filteredArchives = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return archiveRecords.filter((rec) => {
      if (statusFilter && rec.accountStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        rec.studentName.toLowerCase().includes(q) ||
        rec.studentEmail.toLowerCase().includes(q) ||
        (rec.studentCode || '').toLowerCase().includes(q) ||
        (rec.parentName || '').toLowerCase().includes(q)
      );
    });
  }, [archiveRecords, searchQuery, statusFilter]);

  const handleToggleLock = async (student: MadrasaUser) => {
    const currentlyLocked = isStudentAccountDeactivated(student);
    const nextActive = currentlyLocked;
    setBusyUid(student.uid);
    try {
      await adminSetUserActiveStatus({
        admin,
        targetUser: student,
        nextActive,
        relatedAdmissions: admissions,
        relatedUsers: allUsers,
      });
      await archiveAndSynchronizeStudentRecord({
        admin,
        student: { ...student, isActive: nextActive },
        accountStatus: nextActive ? 'Active' : 'Locked',
        courses,
        batches,
        admissions,
        feeRecords,
        marksheets,
        awards,
        certificates,
        allUsers,
      });
      onMessage(
        nextActive
          ? `Unlocked student login for ${student.displayName}.`
          : `Temporarily locked student login for ${student.displayName}. Parent & sibling accounts remain active.`
      );
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Unable to update student account status.', true);
    } finally {
      setBusyUid('');
    }
  };

  const handleDeleteStudentLogin = async (student: MadrasaUser) => {
    const parentCount = (student.linkedParentUids || []).length;
    const confirmed = window.confirm(
      `PERMANENTLY DELETE STUDENT LOGIN FOR "${student.displayName}" (${student.email})?\n\n` +
        `• Student login access will be permanently deleted & revoked.\n` +
        `• Full academic, attendance, fee receipts, marksheets & award history WILL BE PRESERVED in Student Archive.\n` +
        `• Linked Parent account(s) (${parentCount}) and any sibling student accounts WILL REMAIN COMPLETELY ACTIVE.\n\n` +
        `This action cannot be undone.`
    );
    if (!confirmed) return;

    setBusyUid(student.uid);
    try {
      await permanentlyDeleteStudentLoginAccount({
        admin,
        student,
        courses,
        batches,
        admissions,
        feeRecords,
        marksheets,
        awards,
        certificates,
        allUsers,
      });
      onMessage(
        `Student login permanently deleted for ${student.displayName}. Full history preserved in Student Archive; Parent & siblings untouched.`
      );
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Failed to delete student login.', true);
    } finally {
      setBusyUid('');
    }
  };

  if (mode === 'accounts') {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-[#082B6B] flex items-center gap-2">
              <UserX className="w-4 h-4 text-[#0B4AA2]" />
              <span>Student Account Lifecycle Management ({filteredStudents.length})</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>
                Student account actions are strictly isolated — locking or deleting a student login NEVER deletes or locks their Parent or sibling accounts.
              </span>
            </p>
          </div>
          <div className="relative w-72 max-w-full">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-2.5" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student name, ID, email..."
              className="w-full ps-8 pe-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {filteredStudents.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-6">No active student accounts found.</p>
        ) : (
          <div className="space-y-3">
            {filteredStudents.map((stu) => {
              const locked = isStudentAccountDeactivated(stu);
              const linkedParents = allUsers.filter((u) => (stu.linkedParentUids || []).includes(u.uid));
              return (
                <div
                  key={stu.uid}
                  className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-slate-900">{stu.displayName}</span>
                      {stu.studentCode && (
                        <span className="font-mono text-[11px] font-bold text-[#0B4AA2]">
                          {stu.studentCode}
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          locked ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {locked ? 'Locked / Deactivated' : 'Active'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Login: {stu.email}
                      {linkedParents.length > 0
                        ? ` · Parent Safe: ${linkedParents.map((p) => p.displayName).join(', ')}`
                        : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyUid === stu.uid}
                      onClick={() => void handleToggleLock(stu)}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        locked
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-amber-50 border border-amber-300 text-amber-900 hover:bg-amber-100'
                      }`}
                    >
                      {locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                      <span>{locked ? 'Unlock Account' : 'Temporary Lock'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busyUid === stu.uid}
                      onClick={() =>
                        void archiveAndSynchronizeStudentRecord({
                          admin,
                          student: stu,
                          accountStatus: locked ? 'Locked' : 'Active',
                          courses,
                          batches,
                          admissions,
                          feeRecords,
                          marksheets,
                          awards,
                          certificates,
                          allUsers,
                        }).then(() => onMessage(`Synced ${stu.displayName}'s complete history to Student Archive.`))
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>Snapshot to Archive</span>
                    </button>

                    <button
                      type="button"
                      disabled={busyUid === stu.uid}
                      onClick={() => void handleDeleteStudentLogin(stu)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Student Login</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // mode === 'archive'
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-extrabold text-[#082B6B] flex items-center gap-2">
            <Archive className="w-4 h-4 text-[#0B4AA2]" />
            <span>Preserved Student Archive ({filteredArchives.length})</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Permanent historical record of student enrollments, attendance summaries, fee receipts, marksheets, awards, and certificates — preserved even after student login deletion.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-2.5" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search archived student name, code, email, parent..."
            className="w-full ps-8 pe-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="">All Archive Statuses</option>
          {ARCHIVE_STATUS_OPTIONS.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      {filteredArchives.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
          No archived student records match your filter yet.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredArchives.map((rec) => {
            const expanded = expandedArchiveId === rec.id;
            return (
              <div key={rec.id} className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-slate-900">{rec.studentName}</span>
                      {rec.studentCode && (
                        <span className="font-mono text-xs font-bold text-[#0B4AA2]">{rec.studentCode}</span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          rec.accountStatus === 'Login Account Deleted'
                            ? 'bg-red-100 text-red-800'
                            : rec.accountStatus === 'Completed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {rec.accountStatus}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Email: {rec.studentEmail} · Course: {rec.courseTitle || '—'} · Parent: {rec.parentName || '—'}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={rec.accountStatus}
                      onChange={(e) =>
                        void updateStudentArchiveRecordStatus({
                          admin,
                          archive: rec,
                          accountStatus: e.target.value as StudentAccountArchiveStatus,
                        }).then(() => onMessage(`Updated ${rec.studentName}'s archive status.`))
                      }
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      {ARCHIVE_STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setExpandedArchiveId(expanded ? null : rec.id)}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-[#0B4AA2] hover:bg-blue-50 cursor-pointer"
                    >
                      {expanded ? 'Hide History' : 'Inspect Full History'}
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 bg-white border border-slate-200 rounded-xl p-3.5 text-xs">
                    <div>
                      <div className="font-bold text-slate-800 mb-1">Attendance Summary</div>
                      <div>
                        Present: {rec.attendanceSummary.present} · Absent: {rec.attendanceSummary.absent} · Late:{' '}
                        {rec.attendanceSummary.late} ({rec.attendanceSummary.percentage}%)
                      </div>
                    </div>
                    <div>
                      <div className="font-bold text-slate-800 mb-1">
                        Fee Receipts ({rec.feeReceipts.length})
                      </div>
                      {rec.feeReceipts.slice(0, 4).map((f) => (
                        <div key={f.id} className="truncate">
                          {f.billingMonth}: ₹{f.paidAmountInr}/{f.totalAmountInr} ({f.status})
                        </div>
                      ))}
                    </div>
                    <div>
                      <div className="font-bold text-slate-800 mb-1">
                        Marksheets ({rec.marksheetsSummary.length}) &amp; Certs ({rec.certificatesSummary.length})
                      </div>
                      {rec.marksheetsSummary.map((m) => (
                        <div key={m.id}>
                          {m.examinationName}: {m.overallPercentage}% ({m.overallGrade})
                        </div>
                      ))}
                      {rec.awardsSummary.map((a) => (
                        <div key={a.id} className="text-emerald-700">
                          Award: {a.awardTitle} ({a.verifiedMetricValue})
                        </div>
                      ))}
                      {rec.certificatesSummary.map((c) => (
                        <div key={c.id} className="text-[#0B4AA2]">
                          Cert: {c.certificateNumber} ({c.grade})
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
