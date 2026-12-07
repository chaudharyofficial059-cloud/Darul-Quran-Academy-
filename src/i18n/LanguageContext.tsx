import { ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Globe } from 'lucide-react';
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
