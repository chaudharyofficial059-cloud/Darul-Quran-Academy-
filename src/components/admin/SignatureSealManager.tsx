import { useState } from 'react';
import { Award, CheckCircle2, PenTool, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { AcademyBrandingSettings, MadrasaUser } from '../../types/madrasa';
import {
  deleteStoredMediaAsset,
  removeTeacherSignatureAsset,
  saveAcademyBranding,
  uploadBrandingAsset,
  uploadTeacherSignatureAsset,
} from '../../services/madrasaService';
import { DefaultRoundAcademySealSvg } from '../PrintableDocumentModal';

interface SignatureSealManagerProps {
  mode: 'teacher_signatures' | 'principal_signature' | 'academy_seal';
  admin: MadrasaUser;
  teachers: MadrasaUser[];
  branding: AcademyBrandingSettings;
  onMessage: (msg: string, isError?: boolean) => void;
}

export function SignatureSealManager({
  mode,
  admin,
  teachers,
  branding,
  onMessage,
}: SignatureSealManagerProps) {
  const [busyId, setBusyId] = useState('');
  const [principalTitle, setPrincipalTitle] = useState(
    branding.principalNameTitle || 'Principal / Academy Registrar'
  );

  const handleTeacherUpload = async (teacher: MadrasaUser, file?: File | null) => {
    if (!file) return;
    setBusyId(teacher.uid);
    try {
      await uploadTeacherSignatureAsset({ actor: admin, teacher, file });
      onMessage(`Signature PNG saved to ${teacher.displayName}'s profile (transparency preserved).`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Unable to upload teacher signature.', true);
    } finally {
      setBusyId('');
    }
  };

  const handleTeacherRemove = async (teacher: MadrasaUser) => {
    setBusyId(teacher.uid);
    try {
      await removeTeacherSignatureAsset({ actor: admin, teacher });
      onMessage(`Removed signature for ${teacher.displayName}.`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Unable to remove signature.', true);
    } finally {
      setBusyId('');
    }
  };

  const handleBrandingUpload = async (kind: 'principal_signature' | 'academy_seal', file?: File | null) => {
    if (!file) return;
    setBusyId(kind);
    try {
      await uploadBrandingAsset({
        admin,
        kind,
        file,
        currentBranding: branding,
      });
      onMessage(
        kind === 'principal_signature'
          ? 'Principal / Registrar signature updated across official academy documents.'
          : 'Official Round Academy Seal updated across marksheets, awards, and certificates.'
      );
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Upload failed.', true);
    } finally {
      setBusyId('');
    }
  };

  if (mode === 'teacher_signatures') {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div>
          <h3 className="text-base font-extrabold text-[#082B6B] flex items-center gap-2">
            <PenTool className="w-4 h-4 text-[#0B4AA2]" />
            Teacher Signature Management (Transparent PNG Supported)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload, edit, or remove authorized teacher signatures. Only uploaded authorized signatures appear when selected on marksheets, awards, and certificates.
          </p>
        </div>

        {teachers.length === 0 ? (
          <p className="text-xs text-slate-500">No teachers found.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {teachers.map((t) => (
              <div
                key={t.uid}
                className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-slate-900">{t.displayName}</div>
                    <div className="text-xs text-slate-500">{t.email}</div>
                  </div>
                  {t.signatureUrl ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                      <CheckCircle2 className="w-3 h-3" /> Authorized PNG
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-semibold">
                      Not Uploaded
                    </span>
                  )}
                </div>

                <div className="h-20 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center p-2">
                  {t.signatureUrl ? (
                    <img
                      src={t.signatureUrl}
                      alt={`${t.displayName} Signature`}
                      className="max-h-16 w-auto object-contain"
                    />
                  ) : (
                    <span className="text-xs text-slate-400">No signature uploaded</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B4AA2] text-white text-xs font-semibold hover:opacity-95 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {busyId === t.uid
                        ? 'Uploading...'
                        : t.signatureUrl
                          ? 'Replace Signature PNG'
                          : 'Upload Signature PNG'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/webp,image/jpeg"
                      disabled={busyId === t.uid}
                      onChange={(e) => {
                        void handleTeacherUpload(t, e.target.files?.[0]);
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                  {t.signatureUrl && (
                    <button
                      type="button"
                      disabled={busyId === t.uid}
                      onClick={() => {
                        if (window.confirm(`Remove ${t.displayName}'s uploaded signature?`)) {
                          void handleTeacherRemove(t);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (mode === 'principal_signature') {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4 max-w-2xl">
        <div>
          <h3 className="text-base font-extrabold text-[#082B6B] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#059669]" />
            Principal / Academy Registrar Signature Management
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload a transparent PNG signature for the Principal / Academy Registrar. This appears separately from teacher signatures on Marksheets, Awards, and Certificates.
          </p>
        </div>

        <div className="h-28 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center p-4">
          {branding.principalSignatureUrl ? (
            <img
              src={branding.principalSignatureUrl}
              alt="Principal Signature"
              className="max-h-20 w-auto object-contain"
            />
          ) : (
            <span className="text-xs text-slate-400">No Principal Signature set</span>
          )}
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-700">
            Principal / Registrar Designation Title
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={principalTitle}
              onChange={(e) => setPrincipalTitle(e.target.value)}
              className="flex-1 min-w-[200px] px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <button
              type="button"
              onClick={() =>
                void saveAcademyBranding({
                  admin,
                  updates: { principalNameTitle: principalTitle.trim() || 'Principal / Academy Registrar' },
                }).then(() => onMessage('Updated Principal designation title.'))
              }
              className="px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
            >
              Save Title
            </button>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B4AA2] text-white text-xs font-bold hover:opacity-95 cursor-pointer">
          <Upload className="w-4 h-4" />
          <span>{busyId === 'principal_signature' ? 'Uploading PNG...' : 'Upload / Update Principal Signature PNG'}</span>
          <input
            type="file"
            accept="image/png,image/webp,image/jpeg"
            disabled={busyId === 'principal_signature'}
            onChange={(e) => {
              void handleBrandingUpload('principal_signature', e.target.files?.[0]);
              e.target.value = '';
            }}
            className="sr-only"
          />
        </label>
      </div>
    );
  }

  // mode === 'academy_seal'
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4 max-w-2xl">
      <div>
        <h3 className="text-base font-extrabold text-[#082B6B] flex items-center gap-2">
          <Award className="w-4 h-4 text-[#C59B27]" />
          Official Round Academy Seal / Stamp Management
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Upload a transparent PNG round Academy Seal or use the official built-in DARUL QURAN ACADEMY round vector seal across Marksheets, Awards, and Certificates.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 flex flex-col items-center justify-center gap-3">
        <DefaultRoundAcademySealSvg sealUrl={branding.academySealUrl} />
        <div className="text-xs font-semibold text-slate-700">
          {branding.academySealUrl ? 'Custom Uploaded Round Academy Seal Active' : 'Official Built-In Vector Academy Seal Active'}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B4AA2] text-white text-xs font-bold hover:opacity-95 cursor-pointer">
          <Upload className="w-4 h-4" />
          <span>{busyId === 'academy_seal' ? 'Uploading Seal...' : 'Upload / Replace Seal PNG'}</span>
          <input
            type="file"
            accept="image/png,image/webp,image/jpeg"
            disabled={busyId === 'academy_seal'}
            onChange={(e) => {
              void handleBrandingUpload('academy_seal', e.target.files?.[0]);
              e.target.value = '';
            }}
            className="sr-only"
          />
        </label>

        {branding.academySealUrl && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Revert to the built-in official Darul Quran Academy vector seal?')) {
                void (async () => {
                  await deleteStoredMediaAsset(
                    branding.academySealUrl,
                    branding.academySealStoragePath
                  );
                  await saveAcademyBranding({
                    admin,
                    updates: { academySealUrl: '', academySealStoragePath: '' },
                  });
                  onMessage('Reverted to built-in official Round Academy Seal.');
                })();
              }
            }}
            className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Reset to Default Vector Seal
          </button>
        )}
      </div>
    </div>
  );
}
