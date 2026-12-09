import { useCallback, useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import QRCode from 'qrcode';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  FileText,
  KeyRound,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { auth, functions } from '../firebase';
import {
  buildDynamicUpiUri,
  checkServerFeePaymentStatus,
  getFeeSettingsOnce,
  markFeePaymentInitiated,
  requestServerDynamicUpiQr,
  submitUpiTransactionReference,
} from '../services/madrasaService';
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
  mode?: 'live' | 'test' | 'none';
  description: string;
}

interface RazorpayFailurePayload {
  error?: {
    code?: string;
    description?: string;
    reason?: string;
    metadata?: {
      order_id?: string;
      payment_id?: string;
    };
  };
}

interface RazorpayInstance {
  open: () => void;
  on?: (event: string, handler: (response: RazorpayFailurePayload) => void) => void;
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
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      if (existing.dataset.rzpFailed === '1') {
        existing.remove();
      } else {
        const onLoad = () => resolve(Boolean(window.Razorpay));
        const onErr = () => resolve(false);
        existing.addEventListener('load', onLoad, { once: true });
        existing.addEventListener('error', onErr, { once: true });
        setTimeout(() => resolve(Boolean(window.Razorpay)), 6000);
        return;
      }
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => {
      script.dataset.rzpFailed = '1';
      resolve(false);
    };
    document.body.appendChild(script);
  });
}

function sanitizePrefillPhone(raw?: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length >= 11 && digits.length <= 15) return `+${digits}`;
  return '';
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

  const [qrState, setQrState] = useState<{
    loading: boolean;
    qrDataUrl: string;
    upiUri: string;
    upiId: string;
    payeeName: string;
    razorpayQrId?: string;
    razorpayQrImageUrl?: string;
  }>({
    loading: true,
    qrDataUrl: '',
    upiUri: '',
    upiId: '',
    payeeName: 'Darul Quran Academy',
  });
  const [paymentMode, setPaymentMode] = useState<'live' | 'test' | 'none'>('none');
  const [utrInput, setUtrInput] = useState(fee.upiTransactionRef || '');
  const [utrSubmitting, setUtrSubmitting] = useState(false);
  const [utrSubmittedMsg, setUtrSubmittedMsg] = useState('');
  const [checkingStatus, setCheckingStatus] = useState(false);

  const dueAmount = Math.max(0, fee.totalAmountInr - (fee.paidAmountInr || 0));

  const loadDynamicQr = useCallback(async () => {
    if (dueAmount <= 0 || isFeeSettledStatus(fee.status)) {
      setQrState((prev) => ({ ...prev, loading: false }));
      return;
    }
    setQrState((prev) => ({ ...prev, loading: true }));
    try {
      const serverQr = await requestServerDynamicUpiQr(fee.id);
      setQrState({
        loading: false,
        qrDataUrl: serverQr.qrDataUrl,
        upiUri: serverQr.upiUri,
        upiId: serverQr.upiId,
        payeeName: serverQr.payeeName,
        razorpayQrId: serverQr.razorpayQrId,
        razorpayQrImageUrl: serverQr.razorpayQrImageUrl,
      });
    } catch {
      // Client fallback still uses Admin Fee Settings (no hardcoded private secrets, strictly standard UPI URI)
      const settings = await getFeeSettingsOnce();
      const upiUri = buildDynamicUpiUri({
        upiId: settings.upiId,
        payeeName: settings.upiPayeeName,
        amountInr: dueAmount,
        feeId: fee.id,
        note: `DQA ${fee.feeType} - ${fee.studentName}`,
      });
      const dataUrl = await QRCode.toDataURL(upiUri, { width: 240, margin: 2 }).catch(() => '');
      setQrState({
        loading: false,
        qrDataUrl: dataUrl,
        upiUri,
        upiId: settings.upiId,
        payeeName: settings.upiPayeeName,
      });
    }
  }, [dueAmount, fee.feeType, fee.id, fee.status, fee.studentName]);

  useEffect(() => {
    void loadDynamicQr();
    void loadRazorpayScript();
    let cancelled = false;
    void (async () => {
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (!idToken) return;
        const res = await fetch('/api/integrations/status', {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          razorpayConfigured?: boolean;
          razorpayMode?: 'live' | 'test' | 'none';
        };
        if (!cancelled && json.razorpayConfigured && json.razorpayMode && json.razorpayMode !== 'none') {
          setPaymentMode(json.razorpayMode);
        }
      } catch {
        // ignore status check error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadDynamicQr]);

  const handleCheckQrStatus = async () => {
    setCheckingStatus(true);
    setDetailMessage('');
    try {
      let checkRes = await checkServerFeePaymentStatus(fee.id);
      if (!checkRes.paid && fee.razorpayQrId) {
        try {
          const checkFn = httpsCallable<
            { feeId: string },
            { paid: boolean; receiptNumber?: string; transactionId?: string }
          >(functions, 'checkRazorpayQrPaymentStatus');
          const fnRes = await checkFn({ feeId: fee.id });
          if (fnRes.data.paid) {
            checkRes = {
              feeId: fee.id,
              paid: true,
              status: 'paid',
              receiptNumber: fnRes.data.receiptNumber,
              transactionId: fnRes.data.transactionId,
            };
          }
        } catch {
          // Optional Cloud Function fallback ignored if unprovisioned
        }
      }

      if (checkRes.paid) {
        const receipt = checkRes.receiptNumber || `DQA-RCPT-${Date.now().toString().slice(-6)}`;
        const settled = checkRes.status === 'paid' || checkRes.status === 'verified';
        setVerifiedInfo({
          receiptNumber: receipt,
          paymentId: checkRes.transactionId || checkRes.paymentId || 'VERIFIED',
          orderId: fee.razorpayOrderId || fee.razorpayQrId || fee.id,
          serverSettled: settled,
        });
        setStatus('verified');
      } else {
        setDetailMessage(
          'Payment is still awaiting confirmation. If you already transferred via UPI, submit your 12-digit UTR reference below for Admin verification.'
        );
      }
    } catch (err) {
      setDetailMessage(err instanceof Error ? err.message : 'Unable to check payment status right now.');
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleSubmitUtr = async () => {
    setUtrSubmitting(true);
    setDetailMessage('');
    setUtrSubmittedMsg('');
    try {
      await submitUpiTransactionReference({
        fee,
        upiTransactionRef: utrInput,
        payer,
      });
      setUtrSubmittedMsg(
        `UTR Reference ${utrInput.trim()} saved! Academy Admin has been notified to verify your payment and issue receipt.`
      );
    } catch (err) {
      setDetailMessage(err instanceof Error ? err.message : 'Failed to submit UPI UTR reference.');
    } finally {
      setUtrSubmitting(false);
    }
  };

  const reportFailureToServer = async (failureResp: RazorpayFailurePayload, fallbackOrderId?: string) => {
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) return;
      await fetch('/api/razorpay/failure', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          feeId: fee.id,
          razorpayOrderId: failureResp?.error?.metadata?.order_id || fallbackOrderId,
          razorpayPaymentId: failureResp?.error?.metadata?.payment_id,
          code: failureResp?.error?.code,
          description: failureResp?.error?.description,
          reason: failureResp?.error?.reason,
        }),
      });
    } catch {
      // Best-effort audit logging
    }
  };

  const createOrderFromServerOrFunction = async (): Promise<CreateFeeOrderResponse> => {
    let idToken = await auth.currentUser?.getIdToken();
    if (idToken) {
      let shouldFallbackToFunction = false;
      try {
        let apiRes = await fetch('/api/razorpay/order', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ feeId: fee.id }),
        });
        if (apiRes.status === 401 && auth.currentUser) {
          idToken = await auth.currentUser.getIdToken(true);
          apiRes = await fetch('/api/razorpay/order', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${idToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ feeId: fee.id }),
          });
        }
        const contentType = apiRes.headers.get('content-type') || '';
        const isJson = contentType.includes('application/json');
        const json = (isJson ? await apiRes.json().catch(() => ({})) : {}) as Partial<CreateFeeOrderResponse> & {
          error?: string;
          code?: string;
          alreadyPaid?: boolean;
        };
        if (apiRes.ok && json.orderId && json.keyId) {
          const detectedMode: 'live' | 'test' | 'none' =
            json.mode ||
            (json.keyId.startsWith('rzp_live_')
              ? 'live'
              : json.keyId.startsWith('rzp_test_')
                ? 'test'
                : 'none');
          return {
            orderId: json.orderId,
            amount: Number(json.amount || Math.round(dueAmount * 100)),
            currency: json.currency || 'INR',
            keyId: json.keyId,
            mode: detectedMode,
            description: json.description || `${fee.courseTitle} — ${fee.billingMonth}`,
          };
        }
        if (apiRes.status === 412 || json.code === 'failed-precondition') {
          throw new Error(json.error || 'INTEGRATION_NOT_CONFIGURED: Razorpay secrets missing on server.');
        }
        if (apiRes.status === 404 && !isJson) {
          shouldFallbackToFunction = true;
        } else if (json.error) {
          throw new Error(json.error);
        } else {
          throw new Error(`Unable to initiate payment order (HTTP ${apiRes.status}).`);
        }
      } catch (apiErr) {
        if (!shouldFallbackToFunction && apiErr instanceof Error && !apiErr.message.toLowerCase().includes('failed to fetch')) {
          throw apiErr;
        }
      }
    }

    const createOrder = httpsCallable<{ feeId: string }, CreateFeeOrderResponse>(
      functions,
      'createRazorpayFeeOrder'
    );
    const res = await createOrder({ feeId: fee.id });
    const detectedMode: 'live' | 'test' | 'none' =
      res.data.keyId?.startsWith('rzp_live_')
        ? 'live'
        : res.data.keyId?.startsWith('rzp_test_')
          ? 'test'
          : 'none';
    return { ...res.data, mode: detectedMode };
  };

  const verifyPaymentFromFunctionOrServer = async (payload: {
    feeId: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }): Promise<{
    verified: boolean;
    receiptNumber: string;
    serverSettled: boolean;
    settlementWarning?: string;
  }> => {
    let idToken = await auth.currentUser?.getIdToken();
    let serverVerifiedResult: {
      verified: boolean;
      receiptNumber: string;
      serverSettled: boolean;
      settlementWarning?: string;
    } | null = null;

    if (idToken) {
      try {
        let apiRes = await fetch('/api/razorpay/verify', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });
        if (apiRes.status === 401 && auth.currentUser) {
          idToken = await auth.currentUser.getIdToken(true);
          apiRes = await fetch('/api/razorpay/verify', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${idToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
          });
        }
        const contentType = apiRes.headers.get('content-type') || '';
        const isJson = contentType.includes('application/json');
        const json = (isJson ? await apiRes.json().catch(() => ({})) : {}) as {
          verified?: boolean;
          receiptNumber?: string;
          serverSettled?: boolean;
          settlementWarning?: string;
          error?: string;
        };
        if (apiRes.ok && json.verified && json.receiptNumber) {
          serverVerifiedResult = {
            verified: true,
            receiptNumber: json.receiptNumber,
            serverSettled: Boolean(json.serverSettled),
            settlementWarning: json.settlementWarning,
          };
          if (serverVerifiedResult.serverSettled) {
            return serverVerifiedResult;
          }
        } else if (apiRes.status !== 404 || isJson) {
          throw new Error(json.error || `Payment verification failed (HTTP ${apiRes.status}).`);
        }
      } catch (srvErr) {
        const msg = srvErr instanceof Error ? srvErr.message : '';
        if (msg && !msg.toLowerCase().includes('failed to fetch')) {
          throw srvErr;
        }
      }
    }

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
      if (serverVerifiedResult) {
        return serverVerifiedResult;
      }
      throw fnErr;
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
      const { orderId, amount, currency, keyId, mode, description } =
        await createOrderFromServerOrFunction();
      if (mode) {
        setPaymentMode(mode);
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        throw new Error('Unable to load Razorpay Checkout script. Please check internet access and retry.');
      }

      const cleanPhone = sanitizePrefillPhone(payer.phone);
      const rzp = new window.Razorpay({
        key: keyId,
        amount,
        currency,
        name: 'DARUL QURAN ACADEMY',
        description,
        order_id: orderId,
        prefill: {
          name: payer.displayName || 'Parent / Student',
          email: payer.email || '',
          ...(cleanPhone ? { contact: cleanPhone } : {}),
        },
        notes: {
          feeId: fee.id,
          studentUid: fee.studentUid,
          payerUid: payer.uid,
          paymentType: 'one_time',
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
            if (verifiedRes.settlementWarning) {
              setDetailMessage(verifiedRes.settlementWarning);
            }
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
        void reportFailureToServer(failureResp, orderId);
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
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full overflow-hidden shadow-xl my-6">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div>
              <div className="text-xs text-slate-500">DARUL QURAN ACADEMY</div>
              <h3 className="text-base font-bold text-slate-900">
                {status === 'verified'
                  ? verifiedInfo?.serverSettled
                    ? 'Payment Verified & Settled'
                    : 'Payment Verified — Syncing Ledger'
                  : 'One-Time Online & Dynamic QR Fee Payment'}
              </h3>
            </div>
            {paymentMode !== 'none' && (
              <span
                className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded border ${
                  paymentMode === 'live'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {paymentMode === 'live' ? 'Live Mode' : 'Test Mode'}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              if (status === 'verified' && verifiedInfo?.serverSettled) {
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

        <div className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {status === 'verified' && verifiedInfo ? (
            <div className="space-y-4">
              <div
                className={`p-4 border rounded-xl flex items-start gap-3 ${
                  verifiedInfo.serverSettled
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-amber-50 border-amber-200'
                }`}
              >
                {verifiedInfo.serverSettled ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1 text-xs">
                  <div
                    className={`font-bold text-sm ${
                      verifiedInfo.serverSettled ? 'text-emerald-950' : 'text-amber-950'
                    }`}
                  >
                    {verifiedInfo.serverSettled
                      ? 'Invoice Marked Paid'
                      : 'Verified with Razorpay — Database Sync Pending'}
                  </div>
                  <p
                    className={`leading-relaxed ${
                      verifiedInfo.serverSettled ? 'text-emerald-900' : 'text-amber-900'
                    }`}
                  >
                    {verifiedInfo.serverSettled ? (
                      <>
                        Server verification complete. Receipt{' '}
                        <span className="font-mono font-bold">#{verifiedInfo.receiptNumber}</span> has been
                        issued for {fee.studentName}.
                      </>
                    ) : (
                      <>
                        {detailMessage || (
                          <>
                            Payment verified with Razorpay (Transaction ID:{' '}
                            <span className="font-mono font-bold">{verifiedInfo.paymentId}</span>). Your reference has been saved to this invoice — click &quot;Sync Ledger Status&quot; or ask Academy Office to finalize the receipt.
                          </>
                        )}
                      </>
                    )}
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
                  <span className="text-slate-500">Transaction ID</span>
                  <span className="font-mono text-slate-800">{verifiedInfo.paymentId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Amount Paid</span>
                  <span className="font-mono font-bold tabular-nums text-emerald-700">
                    ₹{dueAmount.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                {!verifiedInfo.serverSettled && (
                  <button
                    type="button"
                    disabled={checkingStatus}
                    onClick={() => void handleCheckQrStatus()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-amber-950 border border-amber-300 bg-amber-50 hover:bg-amber-100 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingStatus ? 'animate-spin' : ''}`} />
                    <span>{checkingStatus ? 'Syncing...' : 'Sync Ledger Status'}</span>
                  </button>
                )}
                {verifiedInfo.serverSettled && onViewReceipt && (
                  <button
                    type="button"
                    onClick={() =>
                      onViewReceipt(
                        verifiedInfo.receiptNumber,
                        verifiedInfo.paymentId,
                        verifiedInfo.orderId
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#1E40AF] border border-blue-200 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>View Receipt PDF</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (verifiedInfo.serverSettled) {
                      onSuccess(verifiedInfo.receiptNumber);
                    } else {
                      onClose();
                    }
                  }}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1E40AF] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                >
                  {verifiedInfo.serverSettled ? 'Done' : 'Close'}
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
                  <span className="text-slate-500">Billing / Fee Type</span>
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
                {(fee.booksFeeInr || 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Books &amp; Study Material</span>
                    <span className="font-mono tabular-nums text-slate-800">
                      +₹{(fee.booksFeeInr || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
                {(fee.additionalFeeInr || 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">{fee.additionalFeeLabel || 'Additional Fee'}</span>
                    <span className="font-mono tabular-nums text-slate-800">
                      +₹{(fee.additionalFeeInr || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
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
                  <span className="font-semibold text-slate-800">Locked Payable Amount</span>
                  <span className="font-mono font-bold tabular-nums text-slate-950">
                    ₹{dueAmount.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {/* Dynamic Amount-Locked UPI QR Code Section */}
              {dueAmount > 0 && (
                <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                      <QrCode className="w-4 h-4 text-[#1E40AF]" />
                      <span>Scan Dynamic UPI QR (Exact ₹{dueAmount.toLocaleString('en-IN')} Auto-Filled)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCheckQrStatus()}
                      disabled={checkingStatus}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#1E40AF] bg-white border border-blue-200 rounded-md hover:bg-blue-50 cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3 h-3 ${checkingStatus ? 'animate-spin' : ''}`} />
                      <span>{checkingStatus ? 'Checking...' : 'Check Status'}</span>
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <div className="w-44 h-44 bg-white border border-slate-200 rounded-lg p-2 flex items-center justify-center shrink-0">
                      {qrState.loading ? (
                        <div className="text-xs text-slate-500 text-center">Generating QR...</div>
                      ) : qrState.razorpayQrImageUrl || qrState.qrDataUrl ? (
                        <img
                          src={qrState.razorpayQrImageUrl || qrState.qrDataUrl}
                          alt={`UPI QR code for ₹${dueAmount}`}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <div className="text-xs text-red-600 text-center">QR unavailable</div>
                      )}
                    </div>

                    <div className="flex-1 space-y-2.5 text-xs w-full">
                      <div className="space-y-0.5">
                        <div className="text-slate-500">Payee</div>
                        <div className="font-semibold text-slate-900">{qrState.payeeName}</div>
                      </div>
                      <div className="space-y-0.5">
                        <div className="text-slate-500">UPI ID</div>
                        <div className="font-mono text-slate-800 break-all">{qrState.upiId}</div>
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        Amount ₹{dueAmount.toLocaleString('en-IN')} is pre-filled and locked inside the QR. Do not modify the amount in your UPI app.
                      </p>
                      {qrState.upiUri && (
                        <a
                          href={qrState.upiUri}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open UPI App (₹{dueAmount.toLocaleString('en-IN')})</span>
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-blue-200/70 space-y-2">
                    <label className="block text-[11px] font-medium text-slate-700">
                      Paid via UPI QR? Enter your 12-digit UPI UTR / Transaction Reference for Admin verification:
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={utrInput}
                        onChange={(e) => setUtrInput(e.target.value)}
                        placeholder="e.g., 432198765432"
                        className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-[#1E40AF]"
                      />
                      <button
                        type="button"
                        disabled={utrSubmitting || utrInput.trim().length < 6}
                        onClick={() => void handleSubmitUtr()}
                        className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        {utrSubmitting ? 'Submitting...' : 'Submit UTR Reference'}
                      </button>
                    </div>
                    {utrSubmittedMsg && (
                      <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] text-emerald-900">
                        {utrSubmittedMsg}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {status === 'not_configured' && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-amber-900">
                    <KeyRound className="w-4 h-4 shrink-0" />
                    <span>Razorpay Checkout Keys Not Configured</span>
                  </div>
                  <p className="text-slate-700 leading-relaxed">
                    Use the Dynamic UPI QR code above and submit your UTR reference for Admin verification, or configure{' '}
                    <code className="font-mono">RAZORPAY_KEY_ID</code> &amp;{' '}
                    <code className="font-mono">RAZORPAY_KEY_SECRET</code> in server environment Secrets (and click Publish if you updated Secrets for the live site).
                  </p>
                  <p className="font-mono text-[11px] text-amber-900 break-words">{detailMessage}</p>
                </div>
              )}

              {detailMessage && status !== 'not_configured' && (
                <div
                  className={`p-3 border rounded-lg flex items-start gap-2 text-xs ${
                    status === 'error'
                      ? 'bg-red-50 border-red-200 text-red-800'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{detailMessage}</span>
                </div>
              )}

              <div className="flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  Student Portal activation stays locked until payment is server-verified via Razorpay or verified by Admin.
                </span>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={status === 'verifying'}
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={status === 'processing' || status === 'verifying' || dueAmount <= 0}
                  onClick={() => void handlePay()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1E40AF] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>
                    {status === 'verifying'
                      ? 'Verifying Signature...'
                      : status === 'processing'
                        ? 'Initiating Order...'
                        : 'Pay via Razorpay Checkout'}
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
