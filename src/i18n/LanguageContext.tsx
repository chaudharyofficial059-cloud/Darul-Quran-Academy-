import { ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { updateOwnUserProfile } from '../services/madrasaService';
import {
  APP_LANGUAGE_OPTIONS,
  AppLanguageCode,
  isRtlLanguage,
  normalizeAppLanguageCode,
} from '../types/madrasa';
import { DICTIONARIES, TranslationKey } from './translations';

const PUBLIC_LANGUAGE_STORAGE_KEY = 'dqa_public_language';

interface LanguageContextValue {
  language: AppLanguageCode;
  dir: 'rtl' | 'ltr';
  isRtl: boolean;
  setLanguage: (lang: AppLanguageCode, options?: { persistToUser?: boolean }) => Promise<void>;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function readInitialLanguage(): AppLanguageCode {
  if (typeof window === 'undefined') return 'en';
  try {
    const raw = window.localStorage.getItem(PUBLIC_LANGUAGE_STORAGE_KEY);
    if (raw) return normalizeAppLanguageCode(raw);
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function LanguageProvider({
  activeUserUid,
  activeUserPreferredLanguage,
  canPersistProfileLanguage = false,
  children,
}: {
  activeUserUid?: string | null;
  activeUserPreferredLanguage?: string | null;
  canPersistProfileLanguage?: boolean;
  children: ReactNode;
}) {
  const [language, setLanguageState] = useState<AppLanguageCode>(readInitialLanguage);
  const lastSyncedUidRef = useRef<string | null>(null);

  // Sync per-user preferred language only when signing in or switching account
  useEffect(() => {
    if (!activeUserUid) {
      lastSyncedUidRef.current = null;
      return;
    }
    if (lastSyncedUidRef.current !== activeUserUid) {
      lastSyncedUidRef.current = activeUserUid;
      if (activeUserPreferredLanguage) {
        const normalized = normalizeAppLanguageCode(activeUserPreferredLanguage);
        setLanguageState(normalized);
      }
    }
  }, [activeUserUid, activeUserPreferredLanguage]);

  const isRtl = isRtlLanguage(language);
  const dir: 'rtl' | 'ltr' = isRtl ? 'rtl' : 'ltr';

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dir = dir;
    document.documentElement.lang = language;
  }, [dir, language]);

  const setLanguage = useCallback(
    async (nextLang: AppLanguageCode, options?: { persistToUser?: boolean }) => {
      setLanguageState(nextLang);
      try {
        window.localStorage.setItem(PUBLIC_LANGUAGE_STORAGE_KEY, nextLang);
      } catch {
        // ignore storage errors
      }
      if (
        (options?.persistToUser ?? true) &&
        activeUserUid &&
        canPersistProfileLanguage
      ) {
        const option = APP_LANGUAGE_OPTIONS.find((o) => o.code === nextLang);
        await updateOwnUserProfile(activeUserUid, {
          preferredLanguage: option?.englishLabel || nextLang,
        }).catch(() => {});
      }
    },
    [activeUserUid, canPersistProfileLanguage]
  );

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>): string => {
      const dict = DICTIONARIES[language] || DICTIONARIES.en;
      let val = dict[key] ?? DICTIONARIES.en[key] ?? key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          val = val.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
        }
      }
      return val;
    },
    [language]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      dir,
      isRtl,
      setLanguage,
      t,
    }),
    [language, dir, isRtl, setLanguage, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      language: 'en',
      dir: 'ltr',
      isRtl: false,
      setLanguage: async () => {},
      t: (key) => DICTIONARIES.en[key] ?? key,
    };
  }
  return ctx;
}

export function LanguageSwitcherCompact({
  variant = 'dark',
}: {
  variant?: 'dark' | 'light';
}) {
  const { language, setLanguage } = useLanguage();

  return (
    <div
      className={`inline-flex items-center gap-1 rounded-full p-0.5 border text-[11px] font-semibold shrink-0 ${
        variant === 'dark'
          ? 'bg-white/12 border-white/25 text-white'
          : 'bg-slate-100 border-slate-200 text-slate-800'
      }`}
      role="group"
      aria-label="Language Selector"
    >
      <Globe className="w-3.5 h-3.5 ms-1.5 opacity-80 shrink-0 hidden sm:block" />
      {APP_LANGUAGE_OPTIONS.map((opt) => {
        const active = language === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            onClick={() => void setLanguage(opt.code)}
            className={`px-2 py-1 rounded-full transition-colors cursor-pointer whitespace-nowrap ${
              active
                ? variant === 'dark'
                  ? 'bg-[#F6D58E] text-slate-950 font-bold shadow-xs'
                  : 'bg-[#082B6B] text-white font-bold shadow-xs'
                : variant === 'dark'
                  ? 'text-white/85 hover:text-white hover:bg-white/10'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white'
            }`}
          >
            {opt.nativeLabel}
          </button>
        );
      })}
    </div>
  );
}

export function LanguageSidebarButton({
  onSelect,
}: {
  onSelect?: () => void;
}) {
  const { language, setLanguage } = useLanguage();
  const [expanded, setExpanded] = useState(false);
  const activeOption =
    APP_LANGUAGE_OPTIONS.find((opt) => opt.code === language) || APP_LANGUAGE_OPTIONS[0];

  return (
    <div className="pt-2 border-t border-white/10">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer border ${
          expanded
            ? 'bg-white/15 border-[#F6D58E]/50 text-white'
            : 'bg-white/8 border-white/15 text-white/95 hover:bg-white/15 hover:text-white'
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <Globe className="w-4 h-4 text-[#F6D58E] shrink-0" />
          <span className="truncate">Language</span>
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#F6D58E] text-slate-950">
            {activeOption.nativeLabel}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-white/80 transition-transform duration-200 ${
              expanded ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>

      {expanded && (
        <div className="mt-1.5 ms-2 ps-2 border-s border-white/15 space-y-1">
          {APP_LANGUAGE_OPTIONS.map((opt) => {
            const active = language === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => {
                  void setLanguage(opt.code);
                  setExpanded(false);
                  onSelect?.();
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#F6D58E] text-slate-950 font-bold shadow-xs'
                    : 'text-white/85 hover:bg-white/10 hover:text-white font-medium'
                }`}
              >
                <span className="truncate">
                  {opt.nativeLabel}
                  {opt.code !== 'en' ? (
                    <span className={`ms-1.5 text-[10px] ${active ? 'text-slate-700' : 'text-white/60'}`}>
                      ({opt.englishLabel})
                    </span>
                  ) : null}
                </span>
                {active && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function LanguageDropdownButton() {
  const { language, setLanguage } = useLanguage();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeOption =
    APP_LANGUAGE_OPTIONS.find((opt) => opt.code === language) || APP_LANGUAGE_OPTIONS[0];

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/12 hover:bg-white/20 border border-white/25 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
      >
        <Globe className="w-3.5 h-3.5 text-[#F6D58E] shrink-0" />
        <span>Language</span>
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F6D58E] text-slate-950">
          {activeOption.nativeLabel}
        </span>
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute end-0 mt-1.5 w-48 rounded-xl bg-slate-900 border border-white/15 shadow-xl py-1.5 z-50">
          {APP_LANGUAGE_OPTIONS.map((opt) => {
            const active = language === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => {
                  void setLanguage(opt.code);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2 text-xs text-start transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#F6D58E] text-slate-950 font-bold'
                    : 'text-white/90 hover:bg-white/10 font-medium'
                }`}
              >
                <span className="truncate">
                  {opt.nativeLabel}
                  {opt.code !== 'en' ? (
                    <span className={`ms-1.5 text-[10px] ${active ? 'text-slate-700' : 'text-white/60'}`}>
                      ({opt.englishLabel})
                    </span>
                  ) : null}
                </span>
                {active && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

