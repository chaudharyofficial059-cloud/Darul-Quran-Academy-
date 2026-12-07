import { ArrowLeft, Printer, ShieldCheck } from 'lucide-react';
import { SafeguardingPolicy } from '../types/madrasa';

export type LegalPolicySection = 'privacy' | 'terms' | 'refund';

interface PrivacyPolicyViewProps {
  policy: SafeguardingPolicy;
  section?: LegalPolicySection;
  onNavigateRoute: (path: string) => void;
}

export function PrivacyPolicyView({
  policy,
  section = 'privacy',
  onNavigateRoute,
}: PrivacyPolicyViewProps) {
  const originUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://darulquranacademy.org';

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-slate-900 flex flex-col">
      {/* Top Institutional Navigation */}
      <header className="bg-[#082B6B] text-white border-b border-amber-400/35">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigateRoute('/');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <img
              src="/darul-quran-logo.png"
              alt="Darul Quran Academy"
              className="w-9 h-8 rounded-lg bg-white p-0.5 object-contain border border-amber-300/60 shrink-0"
            />
            <span className="font-display text-sm sm:text-base font-bold tracking-wide text-white">
              DARUL QURAN ACADEMY
            </span>
          </a>

          <nav className="hidden sm:flex items-center gap-6 text-xs font-medium text-blue-100">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                onNavigateRoute('/');
              }}
              className="hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
            >
              Academy Home
            </a>
            <a
              href="/privacy-policy"
              onClick={(e) => {
                e.preventDefault();
                onNavigateRoute('/privacy-policy');
              }}
              className={`hover:text-amber-300 transition-colors whitespace-nowrap shrink-0 ${
                section === 'privacy' ? 'text-amber-300 font-semibold' : ''
              }`}
            >
              Privacy Policy
            </a>
            <a
              href="/terms-and-conditions"
              onClick={(e) => {
                e.preventDefault();
                onNavigateRoute('/terms-and-conditions');
              }}
              className={`hover:text-amber-300 transition-colors whitespace-nowrap shrink-0 ${
                section === 'terms' ? 'text-amber-300 font-semibold' : ''
              }`}
            >
              Terms &amp; Conditions
            </a>
            <a
              href="/refund-policy"
              onClick={(e) => {
                e.preventDefault();
                onNavigateRoute('/refund-policy');
              }}
              className={`hover:text-amber-300 transition-colors whitespace-nowrap shrink-0 ${
                section === 'refund' ? 'text-amber-300 font-semibold' : ''
              }`}
            >
              Refund Policy
            </a>
          </nav>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-[#F6D58E] hover:bg-amber-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Policy</span>
          </button>
        </div>
      </header>

      {/* Main Editorial Content */}
      <main className="flex-1 py-10 px-6">
        <article className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 shadow-xs space-y-8">
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-4">
            <button
              type="button"
              onClick={() => onNavigateRoute('/privacy-policy')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                section === 'privacy'
                  ? 'bg-[#082B6B] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => onNavigateRoute('/terms-and-conditions')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                section === 'terms'
                  ? 'bg-[#082B6B] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Terms &amp; Conditions
            </button>
            <button
              type="button"
              onClick={() => onNavigateRoute('/refund-policy')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                section === 'refund'
                  ? 'bg-[#082B6B] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Refund &amp; Cancellation Policy
            </button>
          </div>

          {section === 'privacy' && (
            <>
              <div className="space-y-3 border-b border-slate-200 pb-6">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>Darul Quran Academy · دار القرآن أكاديمي</span>
                  <span aria-hidden="true">·</span>
                  <span>Online Islamic Madrasa</span>
                  <span aria-hidden="true">·</span>
                  <span>Effective December 2026</span>
                </div>
                <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#082B6B] tracking-tight text-balance">
                  Privacy Policy &amp; Child Safeguarding Disclosure
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
                  This Privacy Policy explains how <strong>DARUL QURAN ACADEMY</strong> collects, uses,
                  protects, and manages personal data across our official online Islamic Madrasa website and portals.
                </p>
              </div>

              <section className="space-y-2.5">
                <h2 className="text-lg font-bold text-slate-900">1. Organization &amp; Platform Scope</h2>
                <p className="text-sm text-slate-700 leading-relaxed">
                  <strong>DARUL QURAN ACADEMY</strong> (accessible at{' '}
                  <span className="font-mono text-xs text-slate-800">{originUrl}</span>) operates online
                  educational web portals for Parents/Guardians, Students, Teachers, and Academy Administration
                  to deliver structured Noorani Qaida, Nazra Quran, Tajweed, Hifz-ul-Quran, and Islamic Studies classes.
                </p>
              </section>

              <section className="space-y-2.5 border-t border-slate-100 pt-6">
                <h2 className="text-lg font-bold text-slate-900">2. Information We Collect</h2>
                <ul className="list-disc pl-5 space-y-2 text-sm text-slate-700 leading-relaxed">
                  <li>
                    <strong>Parent &amp; Guardian Account Details:</strong> Full name, email address,
                    phone number, WhatsApp number, and residential address submitted during registration
                    or admission application.
                  </li>
                  <li>
                    <strong>Student Academic &amp; Admission Records:</strong> Student name, Arabic name,
                    date of birth, gender (for separate male/female batch allocation), course enrollment,
                    previous Quran experience, optional student photograph, and optional ID/certificate
                    document.
                  </li>
                  <li>
                    <strong>Learning Activity &amp; Audio Submissions:</strong> Attendance records, daily
                    sabak progress, teacher remarks, homework files, and optional audio sabak
                    recitations recorded inside the Student Portal.
                  </li>
                  <li>
                    <strong>Fee &amp; Payment References:</strong> Fee invoices, receipt numbers, and
                    payment confirmation IDs. Online card, netbanking, or UPI transactions are processed
                    directly by <strong>Razorpay</strong>; Darul Quran Academy never stores card
                    numbers, CVV codes, bank passwords, or UPI PINs.
                  </li>
                </ul>
              </section>

              <section className="space-y-2.5 border-t border-slate-100 pt-6">
                <h2 className="text-lg font-bold text-slate-900">3. How We Use Your Information</h2>
                <ul className="list-disc pl-5 space-y-2 text-sm text-slate-700 leading-relaxed">
                  <li>Verifying and processing student admissions and assigning gender-separated batches.</li>
                  <li>Enabling live Zoom video classrooms, recorded lessons, and parent-teacher progress tracking.</li>
                  <li>Issuing official fee receipts, admission forms, marksheets, and completion certificates.</li>
                  <li>Sending essential class reminders, attendance alerts, and fee notifications to parents.</li>
                </ul>
                <p className="text-sm text-slate-700 leading-relaxed pt-1">
                  We <strong>never sell, rent, or trade</strong> parent or student personal data to third
                  parties, and our portals contain <strong>no third-party advertising networks</strong>.
                </p>
              </section>

              <section className="space-y-2.5 border-t border-slate-100 pt-6">
                <h2 className="text-lg font-bold text-slate-900">
                  4. Children&apos;s Privacy &amp; Islamic Safeguarding
                </h2>
                <p className="text-sm text-slate-700 leading-relaxed">
                  Student portal access is strictly parent-first and admin-activated. Direct unverified
                  student sign-ups are locked. Student photographs and admission documents are private to
                  authorized Academy Administration and are never displayed on public pages. Male and
                  female batches and teacher assignments remain strictly separated in accordance with
                  Academy safeguarding standards.
                </p>
              </section>

              <section className="space-y-2.5 border-t border-slate-100 pt-6">
                <h2 className="text-lg font-bold text-slate-900">5. Trusted Service Providers</h2>
                <ul className="list-disc pl-5 space-y-2 text-sm text-slate-700 leading-relaxed">
                  <li>
                    <strong>Google Firebase (Authentication &amp; Cloud Firestore):</strong> Secure login
                    authentication and role-isolated encrypted cloud data storage.
                  </li>
                  <li>
                    <strong>Zoom Video Communications:</strong> Live interactive classroom sessions and
                    authorized cloud class recordings.
                  </li>
                  <li>
                    <strong>Razorpay:</strong> PCI-DSS compliant online fee and admission payment
                    processing.
                  </li>
                </ul>
              </section>
            </>
          )}

          {section === 'terms' && (
            <>
              <div className="space-y-3 border-b border-slate-200 pb-6">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>Darul Quran Academy · دار القرآن أكاديمي</span>
                  <span aria-hidden="true">·</span>
                  <span>Online Islamic Madrasa</span>
                  <span aria-hidden="true">·</span>
                  <span>Effective December 2026</span>
                </div>
                <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#082B6B] tracking-tight text-balance">
                  Terms &amp; Conditions
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
                  These Terms &amp; Conditions govern admissions, online classes, portal usage, and fee
                  payments at <strong>DARUL QURAN ACADEMY</strong>.
                </p>
              </div>

              <section className="space-y-2.5">
                <h2 className="text-lg font-bold text-slate-900">1. Admissions &amp; Account Activation</h2>
                <p className="text-sm text-slate-700 leading-relaxed">
                  All student admissions must be submitted with truthful guardian and student information
                  and verified Parent/Guardian consent. Student portal access is activated by Academy
                  Administration after admission approval and payment of applicable admission fees.
                </p>
              </section>

              <section className="space-y-2.5 border-t border-slate-100 pt-6">
                <h2 className="text-lg font-bold text-slate-900">2. Tuition Fees &amp; Online Payments</h2>
                <p className="text-sm text-slate-700 leading-relaxed">
                  Course fees, admission fees, and monthly tuition fees are billed in Indian Rupees (INR)
                  as displayed on our Courses section and official fee invoices. Payments are processed
                  securely via Razorpay (UPI, Cards, NetBanking) or authorized Academy receipts.
                </p>
              </section>

              <section className="space-y-2.5 border-t border-slate-100 pt-6">
                <h2 className="text-lg font-bold text-slate-900">3. Classroom Safeguarding &amp; Conduct</h2>
                <ul className="list-disc pl-5 space-y-2 text-sm text-slate-700 leading-relaxed">
                  <li>
                    Account credentials are strictly personal and may not be shared across portals or with
                    unauthorized third parties.
                  </li>
                  <li>
                    Students and parents must maintain Islamic adab (respectful conduct) during live
                    Zoom sessions and inside parent-teacher messaging.
                  </li>
                  <li>
                    Academy study guides, audio sabaks, marksheets, and recorded classes are solely for
                    enrolled student learning and may not be redistributed commercially.
                  </li>
                </ul>
              </section>
            </>
          )}

          {section === 'refund' && (
            <>
              <div className="space-y-3 border-b border-slate-200 pb-6">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>Darul Quran Academy · دار القرآن أكاديمي</span>
                  <span aria-hidden="true">·</span>
                  <span>Online Islamic Madrasa</span>
                  <span aria-hidden="true">·</span>
                  <span>Effective December 2026</span>
                </div>
                <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#082B6B] tracking-tight text-balance">
                  Fee Refund &amp; Cancellation Policy
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
                  This policy describes fee cancellation, duplicate payment resolution, and refund timelines
                  for online tuition and admission payments made to <strong>DARUL QURAN ACADEMY</strong>.
                </p>
              </div>

              <section className="space-y-2.5">
                <h2 className="text-lg font-bold text-slate-900">1. Duplicate or Failed Transaction Refunds</h2>
                <p className="text-sm text-slate-700 leading-relaxed">
                  If an online payment via Razorpay is debited multiple times for the same invoice or
                  deducted during a failed session without confirmation, parents should share the
                  transaction reference with Academy Administration within 7 days. Verified duplicate
                  payments are refunded 100% to the original payment method within <strong>5–7 business days</strong>.
                </p>
              </section>

              <section className="space-y-2.5 border-t border-slate-100 pt-6">
                <h2 className="text-lg font-bold text-slate-900">2. Admission &amp; Monthly Tuition Cancellation</h2>
                <ul className="list-disc pl-5 space-y-2 text-sm text-slate-700 leading-relaxed">
                  <li>
                    <strong>Before Batch Commencement:</strong> If an approved admission is cancelled by the
                    Parent/Guardian prior to the first live class or Student Portal activation, paid
                    tuition fees may be refunded upon written request to Administration.
                  </li>
                  <li>
                    <strong>Monthly Tuition Cancellation:</strong> Families may withdraw from future
                    monthly billing cycles at any time by notifying Academy Administration before the next
                    billing date (no future monthly charges will apply).
                  </li>
                  <li>
                    <strong>Refund Processing Mode:</strong> Approved refunds are credited exclusively to the
                    original UPI ID, bank account, or card used via Razorpay within 5–7 working days.
                  </li>
                </ul>
              </section>
            </>
          )}

          <section className="space-y-2.5 border-t border-slate-100 pt-6">
            <h2 className="text-lg font-bold text-slate-900">
              {section === 'privacy'
                ? '6. Data Retention, Security & Contact Administration'
                : 'Contact Academy Administration'}
            </h2>
            <p className="text-sm text-slate-700 leading-relaxed">
              {section === 'privacy'
                ? 'All portal communications are encrypted in transit over HTTPS/TLS. Parents and account holders may request correction, export, or permanent deletion of their personal and student records at any time by contacting Academy Administration:'
                : 'For admission assistance, fee invoices, refund requests, or policy queries, please contact our Administration desk:'}
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-800 space-y-1">
              <div>
                <strong>Academy Administration:</strong> DARUL QURAN ACADEMY
              </div>
              <div>
                <strong>Email:</strong>{' '}
                <a
                  href={`mailto:${policy.contactEmail}`}
                  className="text-[#0B4AA2] underline font-medium"
                >
                  {policy.contactEmail}
                </a>
              </div>
              <div>
                <strong>Phone / WhatsApp:</strong> {policy.contactPhone}
              </div>
            </div>
          </section>

          <div className="border-t border-slate-200 pt-6 flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => onNavigateRoute('/')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Academy Home</span>
            </button>
            <div className="flex items-center gap-2 text-xs text-emerald-800 font-medium">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Darul Quran Academy Safeguarding &amp; Compliance</span>
            </div>
          </div>
        </article>
      </main>
    </div>
  );
}
