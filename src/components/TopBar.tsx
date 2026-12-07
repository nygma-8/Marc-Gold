import { Menu, RefreshCw } from 'lucide-react';
import type { NotificationRecord } from '../types/macro.ts';
import type { NavSection } from './SidebarNav.tsx';
import { TopNotificationBell } from './TopNotificationBell.tsx';

interface TopBarProps {
  activeSection: NavSection;
  lastRunAt: string | null;
  isRunning: boolean;
  mobileNavOpen: boolean;
  onRunCheck: () => void;
  onOpenMobileNav: () => void;
  onSelectNotification?: (item: NotificationRecord) => void;
}

const SECTION_TITLES: Record<NavSection, string> = {
  monitor: 'Macro Monitor',
  navigator: 'Start Here & Navigator',
  articles: 'Daily Articles',
  minibot: 'Gold & Fed Minibot',
  alerts: 'Alerts & Webhooks',
  thresholds: 'Thresholds & Env',
  playbook: 'Playbook & Matrix',
  runner: 'Runner & Logs',
};

function formatShortTime(iso: string | null): string {
  if (!iso) return 'Not run yet';
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return iso;
  }
}

export function TopBar({
  activeSection,
  lastRunAt,
  isRunning,
  mobileNavOpen,
  onRunCheck,
  onOpenMobileNav,
  onSelectNotification,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-3 sm:px-8 flex items-center justify-between gap-2 sm:gap-6 shrink-0">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-expanded={mobileNavOpen}
          aria-controls="mobile-sidebar-drawer"
          className="lg:hidden min-h-[44px] min-w-[44px] -ml-1.5 flex items-center justify-center text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" aria-hidden="true" />
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden sm:inline text-slate-500 whitespace-nowrap shrink-0">
            MARC Gold
          </span>
          <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
          <h1 className="font-display font-semibold text-slate-900 truncate">
            {SECTION_TITLES[activeSection]}
          </h1>
          <span className="hidden md:inline text-slate-300" aria-hidden="true">·</span>
          <span className="hidden md:inline text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">
            Last check {formatShortTime(lastRunAt)}
          </span>
        </nav>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <TopNotificationBell
          refreshKey={lastRunAt}
          onSelectNotification={onSelectNotification}
        />

        <button
          type="button"
          onClick={onRunCheck}
          disabled={isRunning}
          className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 focus-visible:ring-offset-2"
        >
          <RefreshCw
            className={`w-4 h-4 ${isRunning ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{isRunning ? 'Checking...' : 'Run Check'}</span>
        </button>
      </div>
    </header>
  );
}
