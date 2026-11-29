# Security Specification & Payload-First TDD — DARUL QURAN ACADEMY

## 1. Data Invariants
1. **PII Isolation & Child Safeguarding**: User documents at `/users/{userId}` and `/admissions/{admissionId}` contain sensitive student/family PII (emails, phone numbers, addresses, student photos) and are strictly isolated from public reads. Public admission tracking uses `/admission_tracking/{applicationNumber}` (no photos, addresses, or phone numbers) via exact `get` only (`list` disabled).
2. **No Self-Assigned Privileges**: A non-admin user creating `/users/{userId}` may only set `role` in `['male_student', 'female_student', 'parent', 'male_teacher', 'female_teacher']` (with teachers forced to `approvalStatus == 'pending'`) and can never self-assign `'admin'` or `'super_admin'` or write to `/admins/{userId}`.
3. **Gender-Separated Islamic Safeguarding & Batch Isolation**: Teachers only read/update live sessions, attendance, audio submissions, homework submissions, and progress records tied to their `teacherUid` (`assignedTeacherUid`). Students strictly see live sessions for their enrolled batch (`allowedStudentUids` / `targetStudentUids` when single-student) and never other batches of the same teacher. Parents only read records where `parentUid == request.auth.uid` or `request.auth.uid in linkedParentUids`.
4. **Live Session & Cloud Recording Integrity**: Live session cancellation, editing, Zoom Meeting ID updates, and Cloud Recording URLs can only be written by the assigned Teacher, Admin, or verified `zoomWebhook` Cloud Function. Enrolled/targeted students may only append their own `request.auth.uid` to `attendeeUids` upon joining.
5. **Payment Integrity**: Paid fee records (`paymentMethod == 'razorpay'`, `status == 'paid'`) can only be updated by the server-side `verifyRazorpayFeePayment` Cloud Function (after HMAC signature + Razorpay API check) or manually recorded by an Admin (`cash`). Students and parents cannot self-mark a fee invoice as `'paid'`.
6. **Immutable Audit Trail & Temporal Integrity**: `/audit_logs` and `/login_activity` are append-only (`update: if false`, `delete: if false`). Document `createdAt` / `updatedAt` timestamps must match `request.time`.
7. **ID & Volumetric Guards**: All document IDs match `^[a-zA-Z0-9_-]+$` with bounded string lengths and file upload sizes (`<= 25 MB`).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Identity Spoofing on User Create**: `u1` attempts `setDoc('/users/u2', { uid: 'u2', role: 'male_student', ... })`.
2. **Privilege Escalation on User Create**: `u1` attempts `setDoc('/users/u1', { uid: 'u1', role: 'super_admin', ... })`.
3. **Self-Approving Teacher Account**: `u1` attempts `setDoc('/users/u1', { uid: 'u1', role: 'male_teacher', approvalStatus: 'approved', ... })`.
4. **Admin Registry Hijack**: Non-admin `u1` attempts `setDoc('/admins/u1', { uid: 'u1', role: 'super_admin', ... })`.
5. **Unverified Admin Email Spoof**: Caller with `email: 'chaudharyofficial059@gmail.com'` and `email_verified: false` attempts to approve an admission.
6. **Public Scraping of Admissions PII**: Unauthenticated or non-admin user attempts `getDocs(collection(db, 'admissions'))`.
7. **Client-Side Fee Forgery**: Parent/Student attempts `updateDoc('/fee_records/fee1', { status: 'paid', paidAmountInr: 1800, paymentMethod: 'razorpay' })`.
8. **Cross-Family Fee Read**: Parent `p2` attempts `getDoc('/fee_records/fee_of_p1')`.
9. **Teacher Tampering With Another Teacher's Audio Submission**: Teacher `t2` attempts `updateDoc('/audio_submissions/sub_of_t1', { status: 'approved', teacherUid: 't2' })`.
10. **Audit Log Deletion / Tampering**: User or Admin attempts `deleteDoc('/audit_logs/log1')` or `updateDoc('/audit_logs/log1', ...)`.
11. **Timestamp Tampering**: User creates `/audio_submissions/s1` with client-forged `submittedAt: new Date('2020-01-01')`.
12. **Oversized ID Poisoning**: Attacker attempts `setDoc('/admissions/' + 'a'.repeat(400), { ... })`.
