import { useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { AlertCircle, CheckCircle2, CreditCard, FileText, KeyRound, ShieldCheck, X } from 'lucide-react';
import { FUNCTIONS_REGION, auth, functions } from '../firebase';
import { markFeePaymentInitiated } from '../services/madrasaService';
import { FeeRecord, MadrasaUser, isFeeSettledStatus } from '../types/madrasa';

interface RazorpayFeeModalProps {
  fee: FeeRecord;
  payer: MadrasaUser;
  onClose: () => void;
  onSuccess: (receiptNumber: string) => void;
  onViewReceipt?: (receiptNumber: string, paymentId: string, orderId: string) => void;
}

interface CreateFeeOrderResponse {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
  description: string;
}

interface RazorpayInstance {
  open: () => void;
  on?: (event: string, handler: (response: { error?: { description?: string; reason?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function RazorpayFeeModal({
  fee,
  payer,
  onClose,
  onSuccess,
  onViewReceipt,
}: RazorpayFeeModalProps) {
  const [status, setStatus] = useState<
    'ready' | 'processing' | 'verifying' | 'verified' | 'not_configured' | 'error'
  >('ready');
  const [detailMessage, setDetailMessage] = useState('');
  const [verifiedInfo, setVerifiedInfo] = useState<{
    receiptNumber: string;
    paymentId: string;
    orderId: string;
    serverSettled: boolean;
  } | null>(null);

  const dueAmount = Math.max(0, fee.totalAmountInr - (fee.paidAmountInr || 0));

  const createOrderFromServerOrFunction = async (): Promise<CreateFeeOrderResponse> => {
    const idToken = await auth.currentUser?.getIdToken();
    if (idToken) {
      try {
        const apiRes = await fetch('/api/razorpay/order', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ feeId: fee.id }),
        });
        const json = (await apiRes.json().catch(() => ({}))) as Partial<CreateFeeOrderResponse> & {
          error?: string;
          code?: string;
        };
        if (apiRes.ok && json.orderId && json.keyId) {
          return {
            orderId: json.orderId,
            amount: Number(json.amount || Math.round(dueAmount * 100)),
            currency: json.currency || 'INR',
            keyId: json.keyId,
            description: json.description || `${fee.courseTitle} — ${fee.billingMonth}`,
          };
        }
        if (apiRes.status === 400 || apiRes.status === 401 || apiRes.status === 403 || apiRes.status === 409) {
          throw new Error(json.error || 'Unable to initiate payment for this invoice.');
        }
        if (apiRes.status === 412 || json.code === 'failed-precondition') {
          throw new Error(json.error || 'INTEGRATION_NOT_CONFIGURED: Razorpay secrets missing on server.');
        }
      } catch (apiErr) {
        const msg = apiErr instanceof Error ? apiErr.message : '';
        if (
          msg.includes('not authorized') ||
          msg.includes('already been paid') ||
          msg.includes('payable balance')
        ) {
          throw apiErr;
        }
        // Fall through to Cloud Function fallback if local server keys aren't set or route unreachable
      }
    }

    const createOrder = httpsCallable<{ feeId: string }, CreateFeeOrderResponse>(
      functions,
      'createRazorpayFeeOrder'
    );
    const res = await createOrder({ feeId: fee.id });
    return res.data;
  };

  const verifyPaymentFromFunctionOrServer = async (payload: {
    feeId: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }): Promise<{ verified: boolean; receiptNumber: string; serverSettled: boolean }> => {
    try {
      const verifyFn = httpsCallable<
        {
          feeId: string;
          razorpayOrderId: string;
          razorpayPaymentId: string;
          razorpaySignature: string;
        },
        { verified: boolean; receiptNumber: string }
      >(functions, 'verifyRazorpayFeePayment');
      const verifiedRes = await verifyFn(payload);
      return { ...verifiedRes.data, serverSettled: true };
    } catch (fnErr) {
      const fnObj = fnErr as { code?: string; message?: string };
      const code = String(fnObj?.code || '');
      const msg = String(fnObj?.message || '');
      const shouldFallbackToServer =
        code.includes('not-found') ||
        code.includes('unavailable') ||
        code.includes('internal') ||
        code.includes('failed-precondition') ||
        msg.toLowerCase().includes('failed to fetch') ||
        msg.toLowerCase().includes('cors');

      if (!shouldFallbackToServer) {
        throw fnErr;
      }

      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw fnErr;

      const apiRes = await fetch('/api/razorpay/verify', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const json = (await apiRes.json().catch(() => ({}))) as {
        verified?: boolean;
        receiptNumber?: string;
        serverSettled?: boolean;
        error?: string;
      };
      if (!apiRes.ok || !json.verified || !json.receiptNumber) {
        throw new Error(json.error || 'Payment signature verification failed on server.');
      }
      return {
        verified: true,
        receiptNumber: json.receiptNumber,
        serverSettled: Boolean(json.serverSettled),
      };
    }
  };

  const handlePay = async () => {
    if (isFeeSettledStatus(fee.status) || fee.status === 'refunded') {
      setStatus('error');
      setDetailMessage(`This invoice is already ${fee.status}.`);
      return;
    }
    setStatus('processing');
    setDetailMessage('');

    try {
      await markFeePaymentInitiated(fee.id).catch(() => {});
      const { orderId, amount, currency, keyId, description } =
        await createOrderFromServerOrFunction();

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        throw new Error('Unable to load Razorpay Checkout script.');
      }

      const rzp = new window.Razorpay({
        key: keyId,
        amount,
        currency,
        name: 'DARUL QURAN ACADEMY',
        description,
        order_id: orderId,
        prefill: {
          name: payer.displayName,
          email: payer.email,
          contact: payer.phone || '',
        },
        notes: {
          feeId: fee.id,
          studentUid: fee.studentUid,
          payerUid: payer.uid,
        },
        theme: {
          color: '#1E40AF',
        },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          setStatus('verifying');
          try {
            const verifiedRes = await verifyPaymentFromFunctionOrServer({
              feeId: fee.id,
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
            setVerifiedInfo({
              receiptNumber: verifiedRes.receiptNumber,
              paymentId: response.razorpay_payment_id,
              orderId: response.razorpay_order_id,
              serverSettled: verifiedRes.serverSettled,
            });
            setStatus('verified');
          } catch (verifyErr) {
            setStatus('error');
            setDetailMessage(
              verifyErr instanceof Error ? verifyErr.message : 'Payment signature verification failed.'
            );
          }
        },
        modal: {
          ondismiss: () => setStatus((prev) => (prev === 'processing' ? 'ready' : prev)),
        },
      });

      rzp.on?.('payment.failed', (failureResp) => {
        setStatus('error');
        setDetailMessage(
          failureResp?.error?.description ||
            failureResp?.error?.reason ||
            'Payment was declined or cancelled by the payment provider.'
        );
      });

      rzp.open();
    } catch (err) {
      const errObj = err as { code?: string; message?: string };
      const code = String(errObj?.code || '');
      const msg = String(errObj?.message || 'Unable to create Razorpay order.');

      if (
        code.includes('failed-precondition') ||
        code.includes('not-found') ||
        code.includes('unavailable') ||
        code.includes('internal') ||
        msg.includes('INTEGRATION_NOT_CONFIGURED') ||
        msg.toLowerCase().includes('failed to fetch') ||
        msg.toLowerCase().includes('cors')
      ) {
        setStatus('not_configured');
        setDetailMessage(`${code ? `[${code}] ` : ''}${msg}`);
      } else {
        setStatus('error');
        setDetailMessage(msg);
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500">DARUL QURAN ACADEMY</div>
            <h3 className="text-base font-bold text-slate-900">
              {status === 'verified' ? 'Payment Verified & Settled' : 'Online Fee Payment'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              if (status === 'verified' && verifiedInfo) {
                onSuccess(verifiedInfo.receiptNumber);
              } else {
                onClose();
              }
            }}
            className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label="Close payment modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {status === 'verified' && verifiedInfo ? (
            <div className="space-y-4">
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-sm text-emerald-950">
                    {verifiedInfo.serverSettled
                      ? 'Invoice Marked Paid'
                      : 'Razorpay Payment Verified'}
                  </div>
                  <p className="text-emerald-900 leading-relaxed">
                    Razorpay HMAC-SHA256 signature &amp; capture status verified on the server. Receipt{' '}
                    <span className="font-mono font-bold">#{verifiedInfo.receiptNumber}</span> has been
                    issued for {fee.studentName}.
                    {!verifiedInfo.serverSettled &&
                      ' Note: If the invoice badge has not switched to Paid yet, share Payment ID with Academy Office or deploy Cloud Functions for automatic non-admin database settlement.'}
                  </p>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Receipt Number</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {verifiedInfo.receiptNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Razorpay Payment ID</span>
                  <span className="font-mono text-slate-800">{verifiedInfo.paymentId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Amount Paid</span>
                  <span className="font-mono font-bold text-emerald-700">
                    ₹{dueAmount.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                {onViewReceipt && (
                  <button
                    type="button"
                    onClick={() =>
                      onViewReceipt(
                        verifiedInfo.receiptNumber,
                        verifiedInfo.paymentId,
                        verifiedInfo.orderId
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#1E40AF] border border-blue-200 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>View Receipt PDF</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSuccess(verifiedInfo.receiptNumber)}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1E40AF] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Student</span>
                  <span className="font-semibold text-slate-900">{fee.studentName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Course</span>
                  <span className="text-slate-800">{fee.courseTitle}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Billing Period</span>
                  <span className="text-slate-800">
                    {fee.billingMonth} <span className="uppercase text-slate-500">({fee.feeType})</span>
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Base Fee</span>
                  <span className="font-mono tabular-nums text-slate-800">
                    ₹{fee.baseAmountInr.toLocaleString('en-IN')}
                  </span>
                </div>
                {(fee.discountInr || 0) > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Scholarship / Discount</span>
                    <span className="font-mono tabular-nums">
                      -₹{fee.discountInr.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
                {(fee.lateFeeInr || 0) > 0 && (
                  <div className="flex justify-between text-amber-700">
                    <span>Late Fee</span>
                    <span className="font-mono tabular-nums">
                      +₹{fee.lateFeeInr.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
                {(fee.paidAmountInr || 0) > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Already Paid</span>
                    <span className="font-mono tabular-nums">
                      -₹{fee.paidAmountInr.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
                <div className="flex justify-between pt-2 border-t border-slate-200 text-sm">
                  <span className="font-medium text-slate-700">Payable Balance</span>
                  <span className="font-mono font-bold tabular-nums text-slate-900">
                    ₹{dueAmount.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {status === 'not_configured' && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-amber-900">
                    <KeyRound className="w-4 h-4 shrink-0" />
                    <span>Razorpay Gateway Not Configured</span>
                  </div>
                  <p className="text-slate-700 leading-relaxed">
                    Online payments are never simulated. Configure{' '}
                    <code className="font-mono">RAZORPAY_KEY_ID</code> and{' '}
                    <code className="font-mono">RAZORPAY_KEY_SECRET</code> in your server environment Secrets (or Cloud Functions{' '}
                    <code className="font-mono">{FUNCTIONS_REGION}</code>) or ask the Academy Office to
                    record a Cash payment.
                  </p>
                  <p className="font-mono text-[11px] text-amber-900 break-words">{detailMessage}</p>
                </div>
              )}

              {status === 'error' && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 text-xs text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{detailMessage}</span>
                </div>
              )}

              <div className="flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  HMAC-SHA256 signature &amp; Razorpay API status verified server-side before receipt issuance.
                </span>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={status === 'verifying'}
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={status === 'processing' || status === 'verifying' || dueAmount <= 0}
                  onClick={() => void handlePay()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1E40AF] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>
                    {status === 'verifying'
                      ? 'Verifying Signature...'
                      : status === 'processing'
                        ? 'Initiating Order...'
                        : 'Pay via Razorpay'}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
