import { useEffect } from 'react';
import {
  Activity,
  Bell,
  BookOpen,
  Clock,
  Compass,
  ListChecks,
  Newspaper,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

export type NavSection =
  | 'monitor'
  | 'navigator'
  | 'articles'
  | 'minibot'
  | 'alerts'
  | 'thresholds'
  | 'playbook'
  | 'runner';

interface SidebarNavProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  alertCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: {
  id: NavSection;
  label: string;
  icon: typeof Activity;
}[] = [
  { id: 'monitor', label: 'Macro Monitor', icon: Activity },
  { id: 'navigator', label: 'Start Here / Guide', icon: ListChecks },
  { id: 'articles', label: 'Daily Articles', icon: Newspaper },
  { id: 'minibot', label: 'Gold & Fed Minibot', icon: Compass },
  { id: 'alerts', label: 'Alerts & Webhooks', icon: Bell },
  { id: 'thresholds', label: 'Thresholds & Env', icon: SlidersHorizontal },
  { id: 'playbook', label: 'Playbook & Matrix', icon: BookOpen },
  { id: 'runner', label: 'Runner & Logs', icon: Clock },
];

export function SidebarNav({
  activeSection,
  onSelect,
  alertCount,
  mobileOpen,
  onCloseMobile,
}: SidebarNavProps) {
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    if (!mobileOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseMobile();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileOpen, onCloseMobile]);

  const navContent = (
    <div className="flex h-full w-full flex-col justify-between bg-white border-r border-slate-200 overflow-y-auto overscroll-contain">
      <div>
        <div className="flex items-center justify-between px-5 sm:px-6 h-16 border-b border-slate-200 shrink-0">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            MARC Gold
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Primary navigation" className="p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item.id);
                  onCloseMobile();
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'alerts' && alertCount > 0 && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isActive ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {alertCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-slate-200 space-y-3 shrink-0">
        <div className="relative h-20 rounded-md overflow-hidden border border-slate-200 bg-slate-950">
          <img
            src="/assets/aistudio/image_988b1e60.png"
            alt="Fine gold 999.9 bullion bars"
            className="h-full w-full object-cover object-right opacity-90"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/55 to-transparent"
          />
          <div className="absolute inset-0 p-2.5 flex flex-col justify-end">
            <span className="text-[10px] font-mono uppercase tracking-wider text-amber-300">
              XAU/USD Desk
            </span>
            <span className="text-xs font-semibold text-white">Physical &amp; Macro Coverage</span>
          </div>
        </div>

        <div className="text-xs leading-relaxed text-slate-500">
          <p className="font-medium text-slate-700">Research tooling only</p>
          <p className="mt-0.5">
            Not trading or financial advice. Never act on data flagged stale (Tier 4 / fallback).
          </p>
        </div>

        <p className="lg:hidden text-[11px] text-slate-500">
          Swipe left or tap outside to dismiss
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 w-64 lg:sticky lg:top-0 lg:h-screen">
        {navContent}
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              key="mobile-nav-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.2 }}
              onClick={onCloseMobile}
              aria-hidden="true"
              className="fixed inset-0 z-40 bg-slate-900/45 backdrop-blur-[1px] lg:hidden"
            />

            <motion.aside
              key="mobile-nav-drawer"
              id="mobile-sidebar-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Main navigation"
              initial={{ x: shouldReduceMotion ? 0 : '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: shouldReduceMotion ? 0 : '-100%' }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: 0.24, ease: [0.16, 1, 0.3, 1] }
              }
              drag="x"
              dragDirectionLock
              dragConstraints={{ left: -320, right: 0 }}
              dragElastic={{ left: 0.15, right: 0 }}
              dragSnapToOrigin
              onDragEnd={(_event, info) => {
                if (info.offset.x < -72 || info.velocity.x < -350) {
                  onCloseMobile();
                }
              }}
              className="fixed inset-y-0 left-0 z-50 flex h-full w-72 max-w-[85vw] shadow-2xl lg:hidden touch-pan-y"
            >
              {navContent}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
