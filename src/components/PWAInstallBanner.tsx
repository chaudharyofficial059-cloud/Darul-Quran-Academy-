import { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallBannerProps {
  compact?: boolean;
  portalLabel?: string;
}

export function PWAInstallBanner({ compact = false, portalLabel }: PWAInstallBannerProps) {
  const { canNativePrompt, isInstalled, isIos, isOnline, promptInstall } = usePWAInstall();
  const [showInstructions, setShowInstructions] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  return (
    <>
      {!isOnline && (
        <div className="bg-amber-900 text-amber-50 px-4 py-2 text-xs flex items-center justify-center gap-2 no-print">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>
            You are currently offline. Cached screens remain visible; Live Zoom Sabak and database updates require an active internet connection.
          </span>
        </div>
      )}

      {!isInstalled && !dismissed && (
        <div
          className={`${
            compact
              ? 'bg-gradient-to-r from-[#082B6B] to-[#0B4AA2] text-white border border-emerald-400/40 rounded-xl p-4'
              : 'bg-[#082B6B] text-white border-b border-emerald-500/35 px-4 sm:px-6 py-2.5'
          } no-print`}
        >
          <div
            className={`${
              compact ? '' : 'max-w-7xl mx-auto'
            } flex flex-wrap items-center justify-between gap-3`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <img
                src="/pwa-192x192.png"
                alt="Darul Quran App Icon"
                className="w-10 h-10 rounded-xl object-cover border border-white/30 bg-white shrink-0 shadow-sm"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-white">
                  Install DARUL QURAN ACADEMY App{portalLabel ? ` (${portalLabel})` : ''}
                </div>
                <div className="text-[11px] text-blue-100">
                  Add to your Android or iPhone Home Screen for fast 1-tap launch like a native mobile app.
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {canNativePrompt ? (
                <button
                  type="button"
                  onClick={() => void promptInstall()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-white rounded-lg cursor-pointer shadow-sm"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Install Academy App</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowInstructions((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-white rounded-lg cursor-pointer shadow-sm"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isIos ? 'Add to iPhone Home Screen' : 'Install on Mobile'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setDismissed(true)}
                className="p-1.5 text-blue-200 hover:text-white cursor-pointer"
                aria-label="Dismiss install banner"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {showInstructions && (
            <div
              className={`${
                compact ? 'mt-3' : 'max-w-7xl mx-auto mt-2.5'
              } bg-white/10 border border-white/15 rounded-lg p-3 text-[11px] text-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3`}
            >
              <div>
                <div className="font-semibold text-emerald-300 mb-0.5">Android (Chrome / Edge)</div>
                <div>
                  Tap the browser menu (<strong>⋮</strong>) at the top-right and choose{' '}
                  <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </div>
              </div>
              <div>
                <div className="font-semibold text-emerald-300 mb-0.5">iPhone / iPad (Safari)</div>
                <div>
                  Tap the Safari <strong>Share</strong> icon (square with arrow), scroll down, and tap{' '}
                  <strong>Add to Home Screen</strong>.
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
