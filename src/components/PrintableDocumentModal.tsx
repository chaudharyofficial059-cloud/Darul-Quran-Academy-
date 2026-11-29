import { Printer, X } from 'lucide-react';
import {
  AdmissionApplication,
  CertificateRecord,
  ExamResult,
  FeeRecord,
} from '../types/madrasa';

export type PrintableDocPayload =
  | { type: 'receipt'; fee: FeeRecord }
  | { type: 'admission'; admission: AdmissionApplication }
  | { type: 'certificate'; cert: CertificateRecord }
  | { type: 'report_card'; studentName: string; results: ExamResult[] };

interface PrintableDocumentModalProps {
  doc: PrintableDocPayload;
  onClose: () => void;
}

export function PrintableDocumentModal({ doc, onClose }: PrintableDocumentModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full shadow-2xl overflow-hidden my-8">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between no-print">
          <span className="text-sm font-semibold text-slate-900">Print / Save as PDF</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F2547] hover:bg-[#163668] rounded-lg cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Download PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
              aria-label="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-8 print-only-container space-y-6 bg-white">
          {/* Academy Official Header */}
          <div className="border-b-2 border-amber-600/60 pb-4 flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold tracking-wider text-amber-700">
                OFFICIAL ACADEMY DOCUMENT
              </div>
              <h2 className="text-xl font-bold text-[#0F2547]">DARUL QURAN ACADEMY</h2>
              <div className="font-arabic text-base text-slate-700">دار القرآن أكاديمي</div>
            </div>
            <div className="w-12 h-12 rounded-lg bg-[#0F2547] text-amber-300 flex items-center justify-center font-arabic text-2xl font-bold">
              اقرأ
            </div>
          </div>

          {doc.type === 'receipt' && (
            <div className="space-y-4 text-sm">
              <div className="flex justify-between items-center">
                <h3 className="text-base font-bold text-slate-900">FEE PAYMENT RECEIPT</h3>
                <span className="font-mono text-xs font-semibold text-slate-700">
                  #{doc.fee.receiptNumber || doc.fee.id}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs">
                <div>
                  <div className="text-slate-500">Student Name</div>
                  <div className="font-semibold text-slate-900">{doc.fee.studentName}</div>
                </div>
                <div>
                  <div className="text-slate-500">Course</div>
                  <div className="font-semibold text-slate-900">{doc.fee.courseTitle}</div>
                </div>
                <div>
                  <div className="text-slate-500">Billing Period</div>
                  <div className="font-semibold text-slate-900">{doc.fee.billingMonth}</div>
                </div>
                <div>
                  <div className="text-slate-500">Payment Method</div>
                  <div className="font-semibold text-slate-900 uppercase">
                    {doc.fee.paymentMethod || 'Pending'}
                  </div>
                </div>
              </div>
              <table className="w-full text-xs border-collapse border border-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="p-2.5 text-left border-b border-slate-200">Description</th>
                    <th className="p-2.5 text-right border-b border-slate-200">Amount (INR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="p-2.5">Base Fee ({doc.fee.feeType})</td>
                    <td className="p-2.5 text-right font-mono tabular-nums">
                      ₹{doc.fee.baseAmountInr.toLocaleString('en-IN')}
                    </td>
                  </tr>
                  <tr>
                    <td className="p-2.5">Scholarship / Discount</td>
                    <td className="p-2.5 text-right font-mono tabular-nums">
                      -₹{doc.fee.discountInr.toLocaleString('en-IN')}
                    </td>
                  </tr>
                  <tr>
                    <td className="p-2.5">Late Fee</td>
                    <td className="p-2.5 text-right font-mono tabular-nums">
                      ₹{doc.fee.lateFeeInr.toLocaleString('en-IN')}
                    </td>
                  </tr>
                  <tr className="bg-slate-50 font-bold">
                    <td className="p-2.5">Total Paid</td>
                    <td className="p-2.5 text-right font-mono tabular-nums">
                      ₹{doc.fee.paidAmountInr.toLocaleString('en-IN')}
                    </td>
                  </tr>
                </tbody>
              </table>
              {doc.fee.razorpayPaymentId && (
                <div className="text-[11px] font-mono text-slate-500">
                  Razorpay Payment ID: {doc.fee.razorpayPaymentId}
                </div>
              )}
            </div>
          )}

          {doc.type === 'admission' && (
            <div className="space-y-4 text-xs">
              <div className="flex justify-between items-center">
                <h3 className="text-base font-bold text-slate-900">ADMISSION RECORD</h3>
                <span className="font-mono font-semibold text-slate-700">
                  {doc.admission.applicationNumber}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 border border-slate-200 rounded-lg p-4">
                <div>
                  <span className="text-slate-500">Student Full Name:</span>{' '}
                  <strong>{doc.admission.studentName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Arabic Name:</span>{' '}
                  <strong className="font-arabic">{doc.admission.arabicName || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Gender:</span>{' '}
                  <strong className="capitalize">{doc.admission.gender}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Date of Birth:</span>{' '}
                  <strong>{doc.admission.dateOfBirth || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Parent / Guardian:</span>{' '}
                  <strong>{doc.admission.parentName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Mobile / WhatsApp:</span>{' '}
                  <strong className="font-mono">{doc.admission.mobile}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Course:</span>{' '}
                  <strong>{doc.admission.courseTitle}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Status:</span>{' '}
                  <strong className="uppercase">{doc.admission.status}</strong>
                </div>
                {doc.admission.assignedStudentCode && (
                  <div className="col-span-2">
                    <span className="text-slate-500">Assigned Student ID:</span>{' '}
                    <strong className="font-mono">{doc.admission.assignedStudentCode}</strong>
                  </div>
                )}
              </div>
            </div>
          )}

          {doc.type === 'certificate' && (
            <div className="border-4 border-double border-amber-500 rounded-xl p-8 text-center space-y-5 bg-amber-50/20">
              <div className="font-arabic text-2xl text-amber-800">
                بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
              </div>
              <div className="text-xs font-semibold tracking-widest text-amber-700">
                CERTIFICATE OF COMPLETION
              </div>
              <p className="text-sm text-slate-600">This certifies that</p>
              <h3 className="text-2xl font-bold text-[#0F2547]">{doc.cert.studentName}</h3>
              <p className="text-sm text-slate-700 max-w-md mx-auto leading-relaxed">
                has successfully completed the prescribed Islamic Madrasa studies in{' '}
                <strong>{doc.cert.courseTitle}</strong> with Grade <strong>{doc.cert.grade}</strong>.
              </p>
              <div className="pt-4 border-t border-amber-200 flex items-center justify-between text-xs text-slate-600">
                <span>Completion Date: {doc.cert.completionDate}</span>
                <span className="font-mono font-semibold">
                  Verify Code: {doc.cert.certificateNumber}
                </span>
              </div>
            </div>
          )}

          {doc.type === 'report_card' && (
            <div className="space-y-4 text-xs">
              <h3 className="text-base font-bold text-slate-900">
                STUDENT EXAM REPORT CARD — {doc.studentName}
              </h3>
              <table className="w-full border-collapse border border-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="p-2.5 text-left border-b border-slate-200">Exam / Subject</th>
                    <th className="p-2.5 text-right border-b border-slate-200">Marks</th>
                    <th className="p-2.5 text-center border-b border-slate-200">Grade</th>
                    <th className="p-2.5 text-left border-b border-slate-200">Teacher Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {doc.results.map((r) => (
                    <tr key={r.id}>
                      <td className="p-2.5 font-medium">
                        {r.examTitle} · {r.subjectName}
                      </td>
                      <td className="p-2.5 text-right font-mono tabular-nums">
                        {r.marksObtained} / {r.maxMarks}
                      </td>
                      <td className="p-2.5 text-center font-bold">{r.grade}</td>
                      <td className="p-2.5 text-slate-600">{r.remarks}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
