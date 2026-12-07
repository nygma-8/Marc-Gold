import { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Code2, Compass, Copy, ListChecks } from 'lucide-react';
import {
  ANALYSIS_RULES,
  INDICATOR_GUIDES,
  type NavigatorSection,
  renderNavigatorPanel,
  START_HERE_STEPS,
} from '../engine/navigatorPanel.ts';
import type { NavSection } from './SidebarNav.tsx';

interface NavigatorViewProps {
  onNavigate: (section: NavSection) => void;
}

const SECTION_TABS: { id: NavigatorSection; label: string }[] = [
  { id: 'all', label: 'All Sections' },
  { id: 'start', label: '1. Where to Start' },
  { id: 'indicators', label: '2. Indicators' },
  { id: 'analysis', label: '3. Analysis' },
];

const STEP_DESTINATIONS: Record<number, { section: NavSection; label: string }> = {
  1: { section: 'minibot', label: 'Open Active Digest' },
  2: { section: 'monitor', label: 'Inspect DFII10 & DXY' },
  3: { section: 'minibot', label: 'Open Monthly Cycle' },
  4: { section: 'alerts', label: 'Check Alerts & Webhooks' },
};

export function NavigatorView({ onNavigate }: NavigatorViewProps) {
  const [section, setSection] = useState<NavigatorSection>('all');
  const [copied, setCopied] = useState(false);
  const [showCliPanel, setShowCliPanel] = useState(false);

  const renderedCli = useMemo(() => renderNavigatorPanel(section), [section]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(renderedCli);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Section Selector */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Compass className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Gold Macro Monitor · Start Here &amp; Navigator Panel
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Guided 4-step workflow, indicator reading rules, and macro synthesis checklist before acting on signals.
              </p>
            </div>
          </div>

          <div
            role="group"
            aria-label="Filter Navigator Panel sections"
            className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md"
          >
            {SECTION_TABS.map((tab) => {
              const active = section === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSection(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 1. Where to Start */}
      {(section === 'all' || section === 'start') && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2.5">
            <ListChecks className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                1. Where to Start
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Follow steps 1–4 in sequence before evaluating individual intraday price moves.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
            {START_HERE_STEPS.map((step, index) => {
              const dest = STEP_DESTINATIONS[step.step_number];
              const topRowBorder = index >= 2 ? 'md:border-t md:border-slate-200' : '';
              return (
                <div key={step.step_number} className={`p-5 flex flex-col justify-between gap-4 ${topRowBorder}`}>
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-mono font-semibold text-amber-800 uppercase tracking-wider tabular-nums">
                        Step {step.step_number}
                      </span>
                    </div>
                    <h3 className="mt-1 font-display text-sm font-semibold text-slate-900">
                      {step.title}
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{step.goal}</p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <code className="text-xs font-mono text-slate-700 break-all">
                      {step.command_or_action}
                    </code>
                    {dest && (
                      <button
                        type="button"
                        onClick={() => onNavigate(dest.section)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 hover:text-amber-950 hover:underline whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded"
                      >
                        <span>{dest.label}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. How to Read the Indicators */}
      {(section === 'all' || section === 'indicators') && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2.5">
            <BookOpen className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                2. How to Read the Indicators
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Core metrics tracked by MARC Gold, bullish vs. bearish interpretation, and common traps.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-6">Indicator</th>
                  <th className="py-2.5 px-4">What It Measures</th>
                  <th className="py-2.5 px-4">How to Read</th>
                  <th className="py-2.5 px-6">Watch Out For</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {INDICATOR_GUIDES.map((ind) => (
                  <tr key={ind.name} className="align-top hover:bg-slate-50/60">
                    <td className="py-3.5 px-6 font-medium text-slate-900 whitespace-nowrap">
                      {ind.name}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-700 leading-relaxed">
                      {ind.what_it_measures}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-800 leading-relaxed">
                      {ind.how_to_read}
                    </td>
                    <td className="py-3.5 px-6 text-xs text-amber-900 leading-relaxed">
                      {ind.watch_out_for}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 3. How to Read the Analysis + Optional CLI Preview */}
      {(section === 'all' || section === 'analysis') && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                3. How to Read the Analysis
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Core interpretation rules pairing rates, dollar direction, and COT positioning.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCliPanel((v) => !v)}
                aria-expanded={showCliPanel}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
              >
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{showCliPanel ? 'Hide CLI Text' : 'Inspect CLI Text'}</span>
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{copied ? 'Copied Panel' : 'Copy CLI Panel'}</span>
              </button>
            </div>
          </div>

          <ul className="space-y-2 text-sm text-slate-700">
            {ANALYSIS_RULES.map((rule) => (
              <li key={rule} className="flex items-start gap-2.5">
                <span className="font-mono text-amber-700 font-semibold" aria-hidden="true">
                  *
                </span>
                <span>{rule}</span>
              </li>
            ))}
          </ul>

          {showCliPanel && (
            <pre className="bg-slate-950 text-slate-100 p-4 rounded-md text-xs font-mono overflow-x-auto leading-relaxed">
              {renderedCli}
            </pre>
          )}
        </section>
      )}
    </div>
  );
}
