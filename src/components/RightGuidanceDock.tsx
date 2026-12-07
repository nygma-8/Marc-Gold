import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Bell,
  BookOpen,
  Compass,
  ListChecks,
  Newspaper,
  PanelRightClose,
  PanelRightOpen,
  Search,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ANALYSIS_RULES,
  INDICATOR_GUIDES,
  START_HERE_STEPS,
} from '../engine/navigatorPanel.ts';
import type { MacroAlert, MacroSnapshot, MonthlyCycleState } from '../types/macro.ts';
import type { NavSection } from './SidebarNav.tsx';

interface RightGuidanceDockProps {
  open: boolean;
  onToggleOpen: () => void;
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  snapshot: MacroSnapshot | null;
  alerts: MacroAlert[];
  monthlyCycle?: MonthlyCycleState;
}

type GuidanceLens = 'brief' | 'start' | 'indicators' | 'rules';

const LENS_OPTIONS: Array<{ id: GuidanceLens; label: string }> = [
  { id: 'brief', label: 'XAU Macro Brief' },
  { id: 'start', label: 'Where to Start' },
  { id: 'indicators', label: 'Indicator Rules' },
  { id: 'rules', label: 'Analysis Rules' },
];

const RAIL_LINKS: Array<{ id: NavSection; label: string; icon: typeof Activity }> = [
  { id: 'monitor', label: 'Markets', icon: Activity },
  { id: 'articles', label: 'News', icon: Newspaper },
  { id: 'minibot', label: 'Minibot', icon: Compass },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'playbook', label: 'Playbook', icon: BookOpen },
];

export function RightGuidanceDock({
  open,
  onToggleOpen,
  activeSection,
  onNavigate,
  snapshot,
  alerts,
  monthlyCycle,
}: RightGuidanceDockProps) {
  const [lens, setLens] = useState<GuidanceLens>('brief');
  const [query, setQuery] = useState('');
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onToggleOpen();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onToggleOpen]);

  const filteredIndicators = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return INDICATOR_GUIDES;
    return INDICATOR_GUIDES.filter(
      (ind) =>
        ind.name.toLowerCase().includes(q) ||
        ind.what_it_measures.toLowerCase().includes(q) ||
        ind.how_to_read.toLowerCase().includes(q) ||
        ind.watch_out_for.toLowerCase().includes(q)
    );
  }, [query]);

  const filteredRules = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ANALYSIS_RULES;
    return ANALYSIS_RULES.filter((rule) => rule.toLowerCase().includes(q));
  }, [query]);

  const latestAlert = alerts[0] ?? null;

  return (
    <div className="flex shrink-0 lg:border-l lg:border-slate-200 lg:bg-white">
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              key="guidance-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.18 }}
              onClick={onToggleOpen}
              aria-hidden="true"
              className="2xl:hidden fixed inset-0 top-16 z-30 bg-slate-900/25"
            />
            <motion.aside
              key="guidance-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Desk Guidance & Live Macro Brief"
              initial={{ x: shouldReduceMotion ? 0 : '100%' }}
              animate={{ x: 0 }}
              exit={{ x: shouldReduceMotion ? 0 : '100%' }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: 0.22, ease: [0.16, 1, 0.3, 1] }
              }
              className="fixed right-0 lg:right-14 top-16 bottom-0 z-40 w-[360px] max-w-[92vw] lg:max-w-[calc(100vw-3.5rem)] shadow-2xl border-l border-slate-200 bg-white flex flex-col justify-between 2xl:static 2xl:z-auto 2xl:shadow-none 2xl:border-l-0 2xl:border-r 2xl:h-[calc(100vh-4rem)] 2xl:sticky 2xl:top-16"
            >
              {/* Header */}
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-display text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap">
                    Desk Guide
                  </span>
                  <span className="text-xs font-mono text-amber-800 font-medium">MARC</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('navigator');
                      if (typeof window !== 'undefined' && window.innerWidth < 1536) {
                        onToggleOpen();
                      }
                    }}
                    title="Open full Start Here / Guide view"
                    aria-label="Open full Start Here and Guide view"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                  >
                    <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={onToggleOpen}
                    title="Collapse Desk Guide panel"
                    aria-label="Collapse Desk Guide panel"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                  >
                    <PanelRightClose className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

          {/* Scrollable Guidance Content */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 text-sm leading-relaxed text-slate-700">
            {lens === 'brief' && (
              <>
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Macro pressure
                  </p>
                  <p className="mt-1.5 text-[13px] text-slate-800">
                    The dollar index stands at{' '}
                    <strong className="font-mono tabular-nums text-slate-900">
                      {snapshot ? snapshot.dxy.toFixed(2) : '—'}
                    </strong>
                    , while the 10-year TIPS real yield (DFII10) is{' '}
                    <strong className="font-mono tabular-nums text-slate-900">
                      {snapshot ? `${snapshot.dfii10_pct.toFixed(2)}%` : '—'}
                    </strong>{' '}
                    ({snapshot ? `${snapshot.dfii10_move_bps >= 0 ? '+' : ''}${snapshot.dfii10_move_bps.toFixed(1)} bps` : '—'}).{' '}
                    {snapshot?.macro_channel?.summary ??
                      'Higher real yields increase the opportunity cost of holding non-yielding gold.'}{' '}
                    <button
                      type="button"
                      onClick={() => onNavigate('monitor')}
                      className="text-slate-900 font-medium underline underline-offset-2 hover:text-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded"
                    >
                      Inspect Monitor
                    </button>
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-100">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Positioning &amp; monthly cycle
                  </p>
                  <p className="mt-1.5 text-[13px] text-slate-800">
                    CFTC Managed Money stands at{' '}
                    <strong className="font-mono tabular-nums text-slate-900">
                      {snapshot?.cot_positioning
                        ? `${snapshot.cot_positioning.net_managed_money >= 0 ? '+' : ''}${snapshot.cot_positioning.net_managed_money.toLocaleString()} net`
                        : '—'}
                    </strong>{' '}
                    ({snapshot?.cot_positioning ? `${snapshot.cot_positioning.net_pct_oi.toFixed(2)}% OI` : '—'}).{' '}
                    Active window:{' '}
                    <strong className="text-slate-900">
                      {monthlyCycle?.active_month ?? 'Current Month'}
                    </strong>{' '}
                    with{' '}
                    <strong className="font-mono tabular-nums text-slate-900">
                      {monthlyCycle?.logged_events.length ?? 0}
                    </strong>{' '}
                    logged catalyst trigger(s).{' '}
                    <button
                      type="button"
                      onClick={() => onNavigate('minibot')}
                      className="text-slate-900 font-medium underline underline-offset-2 hover:text-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded"
                    >
                      Open Minibot
                    </button>
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-100">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Price &amp; alert guardrail
                  </p>
                  <p className="mt-1.5 text-[13px] text-slate-800">
                    Spot XAU/USD is{' '}
                    <strong className="font-mono tabular-nums text-slate-900">
                      {snapshot ? `$${snapshot.xauusd_spot.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}
                    </strong>{' '}
                    against support{' '}
                    <strong className="font-mono tabular-nums">
                      ${snapshot ? snapshot.xauusd_support.toFixed(0) : '—'}
                    </strong>{' '}
                    and resistance{' '}
                    <strong className="font-mono tabular-nums">
                      ${snapshot ? snapshot.xauusd_resistance.toFixed(0) : '—'}
                    </strong>
                    .{' '}
                    {latestAlert
                      ? `Latest signal: ${latestAlert.title}.`
                      : 'No active Tier 1–4 triggers fired yet.'}{' '}
                    <button
                      type="button"
                      onClick={() => onNavigate('alerts')}
                      className="text-slate-900 font-medium underline underline-offset-2 hover:text-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded"
                    >
                      Review Alerts
                    </button>
                  </p>
                </div>

                {snapshot?.is_fallback && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-950">
                    <span className="font-semibold">Integrity Warning:</span>{' '}
                    Stale fallback active on {snapshot.stale_feeds.join(', ')}. Verify live data before acting.
                  </div>
                )}
              </>
            )}

            {lens === 'start' && (
              <ol className="space-y-4">
                {START_HERE_STEPS.map((step) => (
                  <li key={step.step_number} className="pb-3.5 border-b border-slate-100 last:border-b-0">
                    <div className="text-xs font-mono font-semibold text-amber-800">
                      Step {step.step_number}
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-slate-900">{step.title}</div>
                    <p className="mt-1 text-xs text-slate-600">{step.goal}</p>
                    <code className="mt-1.5 block text-[11px] font-mono text-slate-500 break-all">
                      {step.command_or_action}
                    </code>
                  </li>
                ))}
              </ol>
            )}

            {lens === 'indicators' && (
              <div className="space-y-4">
                {filteredIndicators.length === 0 ? (
                  <p className="text-xs text-slate-500">No indicator guides match "{query}".</p>
                ) : (
                  filteredIndicators.map((ind) => (
                    <div key={ind.name} className="pb-3.5 border-b border-slate-100 last:border-b-0">
                      <div className="text-xs font-semibold text-slate-900">{ind.name}</div>
                      <p className="mt-1 text-xs text-slate-600">{ind.how_to_read}</p>
                      <p className="mt-1 text-xs text-amber-900">
                        <span className="font-medium">Trap:</span> {ind.watch_out_for}
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}

            {lens === 'rules' && (
              <ul className="space-y-3">
                {filteredRules.length === 0 ? (
                  <p className="text-xs text-slate-500">No analysis rules match "{query}".</p>
                ) : (
                  filteredRules.map((rule, idx) => (
                    <li key={rule} className="pb-3 border-b border-slate-100 last:border-b-0 text-xs text-slate-700">
                      <span className="font-mono font-semibold text-amber-800 mr-1.5">
                        0{idx + 1}.
                      </span>
                      {rule}
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>

          {/* Bottom Guidance Query & Lens Selector Box */}
          <div className="p-4 border-t border-slate-200 bg-slate-50/70 shrink-0 space-y-2.5">
            <div className="rounded-lg border border-amber-500/80 bg-white p-2.5 shadow-sm">
              <div className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                <label htmlFor="desk-guide-filter" className="sr-only">
                  Filter desk guidance rules
                </label>
                <input
                  id="desk-guide-filter"
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (e.target.value.trim() && (lens === 'brief' || lens === 'start')) {
                      setLens('indicators');
                    }
                  }}
                  placeholder="Filter indicators or analysis rules..."
                  className="w-full text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
              </div>

              <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                <label htmlFor="desk-guide-lens" className="sr-only">
                  Select Desk Guide lens
                </label>
                <select
                  id="desk-guide-lens"
                  value={lens}
                  onChange={(e) => setLens(e.target.value as GuidanceLens)}
                  className="text-xs font-medium text-slate-700 bg-transparent focus:outline-none cursor-pointer"
                >
                  {LENS_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('navigator');
                    if (typeof window !== 'undefined' && window.innerWidth < 1536) {
                      onToggleOpen();
                    }
                  }}
                  className="text-[11px] font-medium text-amber-800 hover:text-amber-950 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded"
                >
                  Full Guide →
                </button>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug">
              Research guidance sourced strictly from local MARC Gold rules &amp; active feeds.
            </p>
          </div>
          </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Slim Right Utility Icon Rail (desktop lg+) */}
      <nav
        aria-label="Quick desk utilities"
        className="hidden lg:flex w-14 flex-col items-center py-3 gap-2 bg-white h-[calc(100vh-4rem)] sticky top-16"
      >
        <button
          type="button"
          onClick={onToggleOpen}
          aria-expanded={open}
          aria-label={open ? 'Hide Desk Guide panel' : 'Show Desk Guide panel'}
          className={`w-10 py-2 flex flex-col items-center justify-center gap-1 rounded-md text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
            open
              ? 'bg-amber-50 text-amber-800'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          {open ? (
            <PanelRightOpen className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ListChecks className="w-4 h-4" aria-hidden="true" />
          )}
          <span>Guide</span>
        </button>

        <div className="w-6 border-t border-slate-200 my-1" aria-hidden="true" />

        {RAIL_LINKS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`w-10 py-2 flex flex-col items-center justify-center gap-1 rounded-md text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
