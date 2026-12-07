import { ReactNode, createContext, useContext, useState } from 'react';
import { Bell, ChevronDown, LogOut, Menu, ShieldCheck, X } from 'lucide-react';
import { LanguageSwitcherCompact, useLanguage } from '../i18n/LanguageContext';
import { MadrasaNotification, MadrasaUser, PortalType, ROLE_LABELS } from '../types/madrasa';
import { SidebarMosqueSilhouette } from './PortalArtwork';

export interface PortalSwitcherConfig {
  activePortal: PortalType;
  onSwitchPortal: (portal: PortalType) => void;
  previewOptions: Array<{ uid: string; label: string }>;
  selectedPreviewUid: string;
  onSelectPreviewUid: (uid: string) => void;
}

export const PortalSwitcherContext = createContext<PortalSwitcherConfig | null>(null);

export interface NavGroup {
  groupLabel?: string;
  items: Array<{
    id: string;
    label: string;
    icon: ReactNode;
    badgeCount?: number;
  }>;
}

interface PortalShellProps {
  portal: PortalType;
  user: MadrasaUser;
  navGroups: NavGroup[];
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  notifications: MadrasaNotification[];
  onSignOut: () => void;
  onOpenNotifications: () => void;
  onMarkAllRead?: () => Promise<void> | void;
  children: ReactNode;
}

const PORTAL_THEMES: Record<
  PortalType,
  {
    shellBg: string;
    sidebarBg: string;
    sidebarBorder: string;
    activeItem: string;
    hoverItem: string;
    profilePillBg: string;
    portalTitle: string;
  }
> = {
  student: {
    shellBg: 'bg-gradient-to-br from-[#04183B] via-[#082B66] to-[#0C4496]',
    sidebarBg: 'bg-gradient-to-b from-[#04183B] via-[#08285E] to-[#0B3980]',
    sidebarBorder: 'border-white/10',
    activeItem:
      'bg-[#F6D58E] text-slate-950 font-bold shadow-[0_3px_12px_rgba(246,213,142,0.28)]',
    hoverItem: 'text-blue-100/90 hover:bg-white/10 hover:text-white',
    profilePillBg: 'bg-white/12 hover:bg-white/20 border-white/20 text-white',
    portalTitle: 'Student Portal',
  },
  teacher: {
    shellBg: 'bg-gradient-to-br from-[#02251B] via-[#054434] to-[#076148]',
    sidebarBg: 'bg-gradient-to-b from-[#02251B] via-[#054231] to-[#065842]',
    sidebarBorder: 'border-white/10',
    activeItem:
      'bg-[#F6D58E] text-slate-950 font-bold shadow-[0_3px_12px_rgba(246,213,142,0.28)]',
    hoverItem: 'text-emerald-100/90 hover:bg-white/10 hover:text-white',
    profilePillBg: 'bg-white/12 hover:bg-white/20 border-white/20 text-white',
    portalTitle: 'Teacher Portal',
  },
  parent: {
    shellBg: 'bg-gradient-to-br from-[#072B75] via-[#0E4AB8] to-[#1360D4]',
    sidebarBg: 'bg-gradient-to-b from-[#072B75] via-[#0C42A3] to-[#1155C4]',
    sidebarBorder: 'border-white/12',
    activeItem:
      'bg-[#F6D58E] text-slate-950 font-bold shadow-[0_3px_12px_rgba(246,213,142,0.28)]',
    hoverItem: 'text-blue-50/90 hover:bg-white/12 hover:text-white',
    profilePillBg: 'bg-white/14 hover:bg-white/22 border-white/25 text-white',
    portalTitle: 'Parent Portal',
  },
  admin: {
    shellBg: 'bg-gradient-to-br from-[#21043D] via-[#3A0965] to-[#541C9C]',
    sidebarBg: 'bg-gradient-to-b from-[#21043D] via-[#34075C] to-[#4A1484]',
    sidebarBorder: 'border-white/12',
    activeItem:
      'bg-[#F6D58E] text-slate-950 font-bold shadow-[0_3px_12px_rgba(246,213,142,0.28)]',
    hoverItem: 'text-purple-100/90 hover:bg-white/10 hover:text-white',
    profilePillBg: 'bg-[#1D0B38]/85 hover:bg-[#2B1052] border-[#F6D58E]/35 text-white',
    portalTitle: 'Administration Portal',
  },
};

export function PortalShell({
  portal,
  user,
  navGroups,
  activeTab,
  onSelectTab,
  notifications,
  onSignOut,
  onOpenNotifications,
  onMarkAllRead,
  children,
}: PortalShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const portalSwitcher = useContext(PortalSwitcherContext);
  const { t, dir } = useLanguage();
  const theme = PORTAL_THEMES[portal];
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const localizedPortalTitle =
    portal === 'student'
      ? t('portalStudentTitle')
      : portal === 'teacher'
        ? t('portalTeacherTitle')
        : portal === 'parent'
          ? t('portalParentTitle')
          : t('portalAdminTitle');

  const activeItemLabel =
    navGroups.flatMap((g) => g.items).find((i) => i.id === activeTab)?.label || t('dashboard');

  const displayFirstName = user.displayName?.split(' ')[0] || 'Member';

  const sidebarContent = (
    <div className={`flex flex-col h-full text-white ${theme.sidebarBg} relative overflow-hidden`}>
      {/* Centered Gold-Crest Brand */}
      <div className={`px-4 pt-5 pb-3.5 border-b ${theme.sidebarBorder} flex items-center justify-between gap-2 relative z-10`}>
        <div className="flex-1 flex flex-col items-center text-center">
          <div className="relative p-1.5 rounded-2xl bg-gradient-to-b from-[#F6D58E]/35 to-white/10 border border-[#F6D58E]/50 shadow-md">
            <img
              src="/darul-quran-logo.png"
              alt="Darul Quran Academy"
              className="w-12 h-12 rounded-xl bg-white p-0.5 object-contain"
            />
          </div>
          <div className="font-arabic text-lg text-[#F6D58E] leading-none mt-2">أقرأ</div>
          <div className="text-[10px] font-bold tracking-[0.16em] text-white/90 uppercase mt-0.5 truncate max-w-full">
            {localizedPortalTitle}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden self-start p-1.5 text-white/75 hover:text-white cursor-pointer"
          aria-label="Close sidebar"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Scrollable Navigation */}
      <nav className="flex-1 overflow-y-auto portal-sidebar-scroll px-3 py-3 space-y-4 relative z-10">
        {navGroups.map((group, gIdx) => (
          <div key={gIdx}>
            {group.groupLabel && (
              <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#F6D58E]/75">
                {group.groupLabel}
              </div>
            )}
            <ul className="space-y-1">
              {group.items.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                        isActive ? theme.activeItem : theme.hoverItem
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className={`shrink-0 ${isActive ? 'text-slate-950' : 'opacity-90'}`}>
                          {item.icon}
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                        <span
                          className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-md font-bold shrink-0 ${
                            isActive
                              ? 'bg-slate-950 text-[#F6D58E]'
                              : 'bg-[#F6D58E] text-slate-950'
                          }`}
                        >
                          {item.badgeCount}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Bottom Mosque Silhouette + Sign Out */}
      <div className="relative pt-12 pb-3 px-3 border-t border-white/10 shrink-0">
        <div className="absolute inset-x-0 bottom-0 pointer-events-none">
          <SidebarMosqueSilhouette portal={portal} />
        </div>
        <div className="relative z-10 space-y-2">
          <div className="px-2 py-1 rounded-lg bg-slate-950/35 backdrop-blur-[2px] border border-white/10 text-[11px]">
            <div className="font-semibold text-white truncate">{user.displayName}</div>
            <div className="text-[10px] text-[#F6D58E]/90 truncate">
              {ROLE_LABELS[user.role]}
              {user.studentCode ? ` · ${user.studentCode}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-950/55 hover:bg-slate-950/75 border border-white/20 text-white backdrop-blur-xs transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t('signOut')}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div dir={dir} className={`dqa-app-shell h-[100dvh] w-full overflow-hidden flex ${theme.shellBg}`}>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-[100dvh] no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="w-72 h-full shadow-2xl">{sidebarContent}</div>
          <div
            className="flex-1 bg-slate-950/65 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Right Column: Top Header + Curved Light Canvas */}
      <div className="flex-1 min-w-0 min-h-0 w-full flex flex-col">
        {/* Top Dark Academy Header Bar */}
        <header className="shrink-0 z-30 px-3.5 sm:px-7 h-16 sm:h-[72px] flex items-center justify-between gap-2 sm:gap-4 text-white no-print">
          <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ms-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="min-w-0 flex items-center gap-2.5 sm:gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-arabic text-xl sm:text-2xl text-[#F6D58E] leading-none shrink-0">
                    أقرأ
                  </span>
                  <span className="text-xs sm:text-sm font-extrabold tracking-[0.12em] sm:tracking-[0.16em] text-white uppercase truncate">
                    DARUL QURAN ACADEMY
                  </span>
                </div>
                {activeTab !== 'dashboard' && (
                  <div className="text-[11px] font-medium text-[#F6D58E]/90 truncate mt-0.5">
                    {activeItemLabel}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Header Actions: Language Switcher + Notification Bell + Welcome Pill */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div className="hidden md:block">
              <LanguageSwitcherCompact variant="dark" />
            </div>
            {unreadCount > 0 && onMarkAllRead && (
              <button
                type="button"
                disabled={markingAllRead}
                onClick={async () => {
                  setMarkingAllRead(true);
                  try {
                    await onMarkAllRead();
                  } finally {
                    setMarkingAllRead(false);
                  }
                }}
                className="hidden lg:inline-flex items-center px-2.5 py-1.5 text-[11px] font-medium text-white/90 bg-white/10 hover:bg-white/20 border border-white/15 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                title={t('markAllRead')}
              >
                {markingAllRead ? t('marking') : t('markAllRead')}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenNotifications}
              className="relative inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white transition-colors shrink-0 cursor-pointer"
              aria-label={t('notifications')}
              title={t('notifications')}
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white font-mono tabular-nums text-[10px] font-bold flex items-center justify-center border border-slate-900">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('profile')}
              className={`inline-flex items-center gap-2 ps-1.5 pe-2.5 py-1 rounded-full border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${theme.profilePillBg}`}
              title={t('myProfile')}
            >
              {portal === 'admin' ? (
                <span className="w-7 h-7 rounded-full bg-[#F6D58E] text-slate-950 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </span>
              ) : user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName}
                  className="w-7 h-7 rounded-full object-cover border border-[#F6D58E]/70 shrink-0"
                />
              ) : (
                <span className="w-7 h-7 rounded-full bg-[#F6D58E] text-slate-950 font-bold text-xs flex items-center justify-center shrink-0">
                  {displayFirstName.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="hidden sm:inline text-start leading-tight">
                {portal === 'admin' ? (
                  <span className="font-semibold">{t('adminPanel')}</span>
                ) : (
                  <>
                    <span className="block text-[10px] text-white/75 leading-none">{t('welcome')}</span>
                    <span className="block text-xs font-semibold text-white leading-tight">
                      {displayFirstName}
                    </span>
                  </>
                )}
              </span>
              <span className="sm:hidden font-semibold">
                {portal === 'admin' ? t('adminPanel') : displayFirstName}
              </span>
              <ChevronDown className="w-3.5 h-3.5 opacity-80 shrink-0" />
            </button>
          </div>
        </header>

        {/* Mobile compact language bar */}
        <div className="md:hidden shrink-0 px-3.5 pb-2 flex justify-end no-print">
          <LanguageSwitcherCompact variant="dark" />
        </div>

        {/* Curved Gold-Trimmed Light Canvas */}
        <div className="dqa-app-scroll flex-1 min-w-0 min-h-0 w-full bg-[#F4F7FC] rounded-t-[24px] lg:rounded-ss-[32px] lg:rounded-se-none border-t-2 lg:border-s-2 border-[#E3B857]/80 shadow-[inset_0_2px_10px_rgba(15,23,42,0.04)] flex flex-col overflow-y-auto overflow-x-hidden overscroll-y-contain">
          {portalSwitcher && (
            <div className="bg-slate-900 text-white border-b border-amber-500/30 px-4 sm:px-7 py-2.5 flex flex-wrap items-center justify-between gap-2.5 no-print">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-300 me-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Admin Inspector (Preview):</span>
                </span>
                {(
                  [
                    { id: 'admin', label: 'Admin Portal', activeClass: 'bg-purple-600 text-white border-purple-400' },
                    { id: 'teacher', label: 'Inspect Teacher', activeClass: 'bg-emerald-600 text-white border-emerald-400' },
                    { id: 'student', label: 'Inspect Student', activeClass: 'bg-blue-700 text-white border-blue-400' },
                    { id: 'parent', label: 'Inspect Parent', activeClass: 'bg-sky-600 text-white border-sky-400' },
                  ] as const
                ).map((p) => {
                  const isCurrent = portalSwitcher.activePortal === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => portalSwitcher.onSwitchPortal(p.id)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                        isCurrent
                          ? p.activeClass
                          : 'bg-white/10 text-slate-200 border-white/15 hover:bg-white/20'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
                {portalSwitcher.activePortal !== 'admin' && (
                  <div className="flex items-center gap-2">
                    <span className="text-slate-300">Viewing as:</span>
                    <select
                      value={portalSwitcher.selectedPreviewUid}
                      onChange={(e) => portalSwitcher.onSelectPreviewUid(e.target.value)}
                      className="px-2.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-white text-[11px]"
                    >
                      <option value="">Select a provisioned Teacher/Parent/Student...</option>
                      {portalSwitcher.previewOptions.map((opt) => (
                        <option key={opt.uid} value={opt.uid}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <span className="hidden md:inline text-slate-400 font-mono">
                  Admin: {user.email}
                </span>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-400/15 border border-amber-400/30 text-amber-200 hover:bg-amber-400/25 font-semibold cursor-pointer"
                  title="Sign out to log in with a separate Student, Teacher, or Parent email"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Sign Out to Test Separate Login</span>
                </button>
              </div>
            </div>
          )}

          <main className="flex-1 min-w-0 w-full overflow-x-hidden px-3.5 pt-4 pb-8 sm:p-7 max-w-[1400px] mx-auto">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
