import { ReactNode, createContext, useContext, useState } from 'react';
import { Bell, LogOut, Menu, ShieldCheck, X } from 'lucide-react';
import { MadrasaNotification, MadrasaUser, PortalType, ROLE_LABELS } from '../types/madrasa';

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
    sidebarBg: string;
    sidebarBorder: string;
    activeItem: string;
    hoverItem: string;
    accentBtn: string;
    headerAccent: string;
    portalTitle: string;
  }
> = {
  student: {
    sidebarBg: 'bg-gradient-to-b from-[#0A1931] via-[#0F2547] to-[#133262]',
    sidebarBorder: 'border-blue-900/50',
    activeItem: 'bg-amber-500/20 text-amber-200 border border-amber-400/30',
    hoverItem: 'text-slate-200 hover:bg-white/10 hover:text-white',
    accentBtn: 'bg-[#0F2547] hover:bg-[#163668] text-white',
    headerAccent: 'text-[#0F2547]',
    portalTitle: 'Student Portal',
  },
  teacher: {
    sidebarBg: 'bg-gradient-to-b from-[#043629] via-[#064E3B] to-[#065F46]',
    sidebarBorder: 'border-emerald-900/50',
    activeItem: 'bg-amber-500/20 text-amber-200 border border-amber-400/30',
    hoverItem: 'text-emerald-100 hover:bg-white/10 hover:text-white',
    accentBtn: 'bg-[#064E3B] hover:bg-[#047857] text-white',
    headerAccent: 'text-[#064E3B]',
    portalTitle: 'Teacher Portal',
  },
  parent: {
    sidebarBg: 'bg-gradient-to-b from-[#172554] via-[#1E3A8A] to-[#1D4ED8]',
    sidebarBorder: 'border-blue-800/50',
    activeItem: 'bg-amber-400/20 text-amber-100 border border-amber-300/30',
    hoverItem: 'text-blue-100 hover:bg-white/10 hover:text-white',
    accentBtn: 'bg-[#1E40AF] hover:bg-[#1D4ED8] text-white',
    headerAccent: 'text-[#1E40AF]',
    portalTitle: 'Parent Portal',
  },
  admin: {
    sidebarBg: 'bg-gradient-to-b from-[#2E064F] via-[#3B0764] to-[#4C1D95]',
    sidebarBorder: 'border-purple-900/50',
    activeItem: 'bg-amber-500/20 text-amber-200 border border-amber-400/30',
    hoverItem: 'text-purple-100 hover:bg-white/10 hover:text-white',
    accentBtn: 'bg-[#4C1D95] hover:bg-[#5B21B6] text-white',
    headerAccent: 'text-[#3B0764]',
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
  const theme = PORTAL_THEMES[portal];
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const activeItemLabel =
    navGroups.flatMap((g) => g.items).find((i) => i.id === activeTab)?.label || 'Dashboard';

  const sidebarContent = (
    <div className={`flex flex-col h-full text-white ${theme.sidebarBg}`}>
      {/* Brand Crest */}
      <div className={`px-5 py-5 border-b ${theme.sidebarBorder} flex items-center justify-between gap-3`}>
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-400/40 flex items-center justify-center shrink-0">
              <span className="font-arabic text-lg font-bold text-amber-300 leading-none">
                اقرأ
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold tracking-wider text-amber-300 truncate">
                DARUL QURAN
              </div>
              <div className="font-arabic text-xs text-white/80 truncate">
                دار القرآن أكاديمي
              </div>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-white/70 hover:text-white cursor-pointer"
          aria-label="Close sidebar"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Portal Identity */}
      <div className={`px-5 py-3 border-b ${theme.sidebarBorder} bg-black/15`}>
        <div className="text-[11px] font-medium text-amber-300/90">{theme.portalTitle}</div>
        <div className="text-sm font-semibold text-white truncate">{user.displayName}</div>
        <div className="text-[11px] text-white/70 truncate">
          {ROLE_LABELS[user.role]}
          {user.studentCode ? ` · ${user.studentCode}` : ''}
        </div>
      </div>

      {/* Scrollable Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navGroups.map((group, gIdx) => (
          <div key={gIdx}>
            {group.groupLabel && (
              <div className="px-3 mb-1.5 text-[11px] font-semibold text-amber-200/70">
                {group.groupLabel}
              </div>
            )}
            <ul className="space-y-0.5">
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
                      className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        isActive ? theme.activeItem : theme.hoverItem
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="shrink-0 opacity-90">{item.icon}</span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                        <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-semibold shrink-0">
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

      {/* Sign Out Footer */}
      <div className={`p-3 border-t ${theme.sidebarBorder}`}>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-white transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-68 shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="w-72 h-full shadow-2xl">{sidebarContent}</div>
          <div
            className="flex-1 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-8 h-16 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-xs text-slate-500 truncate">
                DARUL QURAN ACADEMY · {theme.portalTitle}
              </div>
              <h1 className={`text-base sm:text-lg font-bold truncate ${theme.headerAccent}`}>
                {activeItemLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenNotifications}
              className="relative inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Notifications</span>
              {unreadCount > 0 && (
                <span className="font-mono tabular-nums text-[11px] font-bold text-amber-700">
                  ({unreadCount})
                </span>
              )}
            </button>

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
                className="hidden sm:inline-flex items-center px-2.5 py-2 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                title="Mark all notifications as read"
              >
                {markingAllRead ? 'Marking...' : 'Mark all read'}
              </button>
            )}

            <button
              type="button"
              onClick={() => onSelectTab('profile')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${theme.accentBtn}`}
            >
              {user.displayName.split(' ')[0]}
            </button>
          </div>
        </header>

        {portalSwitcher && (
          <div className="bg-slate-900 text-white border-b border-amber-500/30 px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2.5 no-print">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-300 mr-1">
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

        <main className="flex-1 p-4 sm:p-8 max-w-[1400px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
