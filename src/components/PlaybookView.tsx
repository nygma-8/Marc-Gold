import { useEffect, useState } from 'react';
import { BookOpen, Download, ExternalLink, Play, RotateCcw } from 'lucide-react';
import { formatWeeklyLogMarkdown } from '../engine/researchMetrics.ts';
import { triggerTextDownload } from '../lib/downloadFile.ts';
import type { MacroSnapshot, SnapshotInputOverride } from '../types/macro.ts';

interface PlaybookViewProps {
  snapshot?: MacroSnapshot;
  onSimulateScenario: (override: SnapshotInputOverride) => Promise<void>;
}

interface EventMatrixRow {
  id: string;
  scenario: string;
  yieldAndDxy: string;
  xauBias: string;
  executionRule: string;
  override: SnapshotInputOverride;
}

const EVENT_MATRIX: EventMatrixRow[] = [
  {
    id: 'dovish-cool',
    scenario: '1. Dovish 25 bps Hike + Cool/In-Line CPI',
    yieldAndDxy: 'Real yields ease below ~2.85%; DXY fades off ~105.00 resistance.',
    xauBias: 'Bullish Breakout: Eyes ~$3,785 then ~$3,880 if ~$3,706 holds.',
    executionRule: 'Buy pullbacks to reclaimed support; avoid chasing initial headline spikes.',
    override: {
      dfii10_pct: 2.81,
      dfii10_prev_pct: 2.95,
      dxy: 103.4,
      fed_25bps_prob_pct: 82.0,
      fed_25bps_prev_prob_pct: 91.0,
      fed_50bps_tail_pct: 2.0,
      xauusd_spot: 3745.0,
      xauusd_support: 3706.0,
      xauusd_resistance: 3785.0,
      event_name: 'FOMC Dovish 25 bps + Cool CPI',
      event_surprise_z: -0.25,
      mark_market_feeds_live: true,
    },
  },
  {
    id: 'dovish-hot',
    scenario: '2. Dovish 25 bps Hike + Hot CPI',
    yieldAndDxy: 'Sticky real yields near ~2.90%+; two-way DXY chop.',
    xauBias: 'Choppy / Range: Whiplash across ~$3,600–$3,785 band.',
    executionRule: 'Reduce position size; wait for post-release NY session close confirmation.',
    override: {
      dfii10_pct: 2.92,
      dfii10_prev_pct: 2.89,
      dxy: 104.85,
      fed_25bps_prob_pct: 89.0,
      fed_25bps_prev_prob_pct: 91.0,
      fed_50bps_tail_pct: 6.5,
      xauusd_spot: 3680.0,
      xauusd_support: 3630.0,
      xauusd_resistance: 3712.0,
      event_name: 'FOMC Dovish 25 bps + Hot CPI',
      event_surprise_z: 0.24,
      mark_market_feeds_live: true,
    },
  },
  {
    id: 'hawkish-hot',
    scenario: '3. Hawkish / 50 bps Tail + Hot CPI',
    yieldAndDxy: 'Real yields push toward/above ~3.00%; DXY breaks above ~105.00–105.30.',
    xauBias: 'Bearish Pressure: Tests ~$3,550–$3,570 and ~$3,425 low.',
    executionRule: 'Align with yield/DXY trend only on confirmed breakdown; use strict stops.',
    override: {
      dfii10_pct: 3.02,
      dfii10_prev_pct: 2.89,
      dxy: 105.25,
      fed_25bps_prob_pct: 76.0,
      fed_25bps_prev_prob_pct: 91.0,
      fed_50bps_tail_pct: 18.0,
      xauusd_spot: 3560.0,
      xauusd_support: 3630.0,
      xauusd_resistance: 3712.0,
      event_name: 'FOMC 50 bps Tail + Hot CPI',
      event_surprise_z: 0.45,
      mark_market_feeds_live: true,
    },
  },
  {
    id: 'hawkish-cool',
    scenario: '4. Hawkish Hike + Cool CPI',
    yieldAndDxy: 'Hawkish Fed guidance vs. cooling inflation keeps DXY two-way.',
    xauBias: 'Two-Way Reversal: Sweeps around ~$3,630–$3,795 range.',
    executionRule: 'Fade extremes only after liquidity sweep and structural reclaim.',
    override: {
      dfii10_pct: 2.89,
      dfii10_prev_pct: 2.89,
      dxy: 104.55,
      fed_25bps_prob_pct: 92.0,
      fed_25bps_prev_prob_pct: 91.0,
      fed_50bps_tail_pct: 8.0,
      xauusd_spot: 3632.0,
      xauusd_support: 3630.0,
      xauusd_resistance: 3712.0,
      event_name: 'FOMC Hawkish Guidance + Cool CPI',
      event_surprise_z: -0.22,
      mark_market_feeds_live: true,
    },
  },
];

const DATA_GAUNTLET = [
  {
    report: 'Non-Farm Payrolls (NFP)',
    metrics: 'Headline payrolls, Unemployment Rate, Average Hourly Earnings (MoM/YoY), prior revisions.',
    transmission: 'Strong job gains and firm wages support tighter Fed policy and DXY; weak payrolls ease hike urgency.',
  },
  {
    report: 'JOLTS & ADP',
    metrics: 'Job openings, quits rate, private employment changes.',
    transmission: 'Early labor temperature check ahead of NFP; cooling openings temper wage-inflation expectations.',
  },
  {
    report: 'CPI & Core PCE',
    metrics: 'Headline & Core MoM/YoY prints, shelter, services, energy pass-through.',
    transmission: 'Hot core keeps the Fed hawkish and lifts real yields; softer inflation lets DFII10 and DXY ease.',
  },
  {
    report: 'ISM PMI & Surveys',
    metrics: 'Manufacturing/Services PMI (above/below 50), Prices Paid index.',
    transmission: 'Rising Prices Paid signals upstream inflation; industrial demand also interacts with Gold/Silver ratio.',
  },
  {
    report: 'CFTC COT (Disaggregated)',
    metrics: 'Managed Money longs/shorts, Producer/Merchant hedges, Swap Dealers, Open Interest.',
    transmission: 'Fridays 3:30 p.m. ET. Extreme net longs raise liquidation risk; light positioning leaves upside squeeze room.',
  },
];

interface WeeklyLogState {
  weekOf: string;
  sundayChecked: boolean;
  sundayNotes: string;
  fedChecked: boolean;
  fedNotes: string;
  dailyChecked: boolean;
  dailyNotes: string;
  reactionChecked: boolean;
  reactionNotes: string;
  fridayChecked: boolean;
  fridayNotes: string;
  verdict: 'Bullish Accumulation' | 'Range-Bound' | 'Bearish Rate Pressure';
  thesis: string;
}

const DEFAULT_LOG: WeeklyLogState = {
  weekOf: '2026-12-06',
  sundayChecked: false,
  sundayNotes: 'Spot XAU/USD $3,653.40 | Sup/Res $3,630 / $3,712 | DFII10 2.89% | DXY 104.90',
  fedChecked: false,
  fedNotes: 'FOMC Dec 9 & CPI Dec 10 | 25 bps odds 91.0% / 50 bps tail 5.0%',
  dailyChecked: false,
  dailyNotes: '',
  reactionChecked: false,
  reactionNotes: '',
  fridayChecked: false,
  fridayNotes: '',
  verdict: 'Range-Bound',
  thesis: '',
};

const STORAGE_KEY = 'marc-gold-weekly-log-v1';

export function PlaybookView({ snapshot, onSimulateScenario }: PlaybookViewProps) {
  const [runningScenarioId, setRunningScenarioId] = useState<string | null>(null);
  const [log, setLog] = useState<WeeklyLogState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return { ...DEFAULT_LOG, ...(JSON.parse(saved) as Partial<WeeklyLogState>) };
    } catch {
      // Ignore storage read errors
    }
    return DEFAULT_LOG;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(log));
    } catch {
      // Ignore storage write errors
    }
  }, [log]);

  const handleRunScenario = async (row: EventMatrixRow) => {
    setRunningScenarioId(row.id);
    try {
      await onSimulateScenario(row.override);
    } finally {
      setRunningScenarioId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cycle Context Strip */}
      <section className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            {snapshot ? 'Active Observation Date' : 'Reference Date'}
          </div>
          <div className="mt-1.5 font-display text-base font-semibold text-slate-900">
            {snapshot ? snapshot.dfii10_observation_date : 'December 6, 2026'}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            {snapshot ? 'XAU/USD Spot & Zones' : '2026 Cycle Context'}
          </div>
          <div className="mt-1.5 font-mono text-base font-semibold text-slate-900 tabular-nums">
            {snapshot
              ? `$${snapshot.xauusd_spot.toLocaleString('en-US', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })} ($${snapshot.xauusd_support.toFixed(0)}–$${snapshot.xauusd_resistance.toFixed(0)})`
              : '~$5,589 Peak → ~$3,650–$3,795'}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">10Y TIPS Yield (DFII10)</div>
          <div className="mt-1.5 font-mono text-base font-semibold text-slate-900 tabular-nums">
            {snapshot
              ? `${snapshot.dfii10_pct.toFixed(2)}% (${snapshot.dfii10_move_bps >= 0 ? '+' : ''}${snapshot.dfii10_move_bps.toFixed(1)} bps)`
              : '2.95% (Dec 3) / 2.89% (Dec 4)'}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            {snapshot ? 'Active Macro Context' : 'Immediate Catalysts'}
          </div>
          <div className="mt-1.5 font-display text-base font-semibold text-amber-800">
            {snapshot ? snapshot.event_name : 'FOMC Dec 9 & CPI Dec 10'}
          </div>
        </div>
      </section>

      {/* Dec 9–10 Event Matrix with Interactive Scenario Simulation */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              FOMC (Dec 9) + CPI (Dec 10) Event Matrix
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Implied Move (bps) = (Implied Future Rate − Current Effective Rate) × 100. Load any scenario directly into the Monitor evaluator.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-6">Scenario</th>
                <th className="py-2.5 px-4">10Y Real Yield &amp; DXY Path</th>
                <th className="py-2.5 px-4">XAU/USD Bias &amp; Key Zones</th>
                <th className="py-2.5 px-4">Execution &amp; Risk Rule</th>
                <th className="py-2.5 px-6 text-right">Evaluate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {EVENT_MATRIX.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/60 align-top">
                  <td className="py-3.5 px-6 font-medium text-slate-900">{row.scenario}</td>
                  <td className="py-3.5 px-4 text-xs text-slate-700 leading-relaxed">{row.yieldAndDxy}</td>
                  <td className="py-3.5 px-4 text-xs text-slate-800 leading-relaxed">{row.xauBias}</td>
                  <td className="py-3.5 px-4 text-xs text-slate-600 leading-relaxed">{row.executionRule}</td>
                  <td className="py-3.5 px-6 text-right">
                    <button
                      type="button"
                      onClick={() => handleRunScenario(row)}
                      disabled={runningScenarioId === row.id}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{runningScenarioId === row.id ? 'Running...' : 'Simulate'}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Transmission Channels + Data Gauntlet */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <BookOpen className="w-4 h-4 text-amber-700" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Four Primary Transmission Channels
            </h2>
          </div>

          <dl className="space-y-3 text-xs leading-relaxed text-slate-600">
            <div>
              <dt className="font-semibold text-slate-900">10-Year TIPS Real Yield (DFII10)</dt>
              <dd className="mt-0.5">
                Measures yield above expected inflation. Rising real yields increase opportunity cost for non-yielding bullion and pressure Western ETFs.
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900">Federal Reserve Policy &amp; Rate Trajectory</dt>
              <dd className="mt-0.5">
                Prices move ahead of decisions via FOMC target range, dot plot, and 30-day Fed Funds futures. 2027 forward guidance matters as much as the immediate move.
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900">U.S. GDP &amp; Growth Regime</dt>
              <dd className="mt-0.5">
                Strong growth with sticky inflation supports firmer rates and USD; slowing growth alongside stubborn inflation creates stagflationary tension.
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900">DXY &amp; Key FX Crosses</dt>
              <dd className="mt-0.5">
                DXY strength (~104.90–105.30 zone) raises overseas local-currency gold cost. Watch USD/JPY (~160+) and USD/CNY for currency stress and Asian demand shifts.
              </dd>
            </div>
          </dl>

          <div className="bg-amber-50/70 border border-amber-200 rounded-md p-3.5 text-xs text-amber-950 leading-relaxed">
            <span className="font-semibold">Rates vs. Safe-Haven Flows:</span> Energy chokepoint shocks do not automatically lift gold. If higher crude lifts inflation expectations and yields, the rates channel can overpower safe-haven demand.
          </div>
        </section>

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Labor, Inflation &amp; Positioning Data Gauntlet
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pair NFP payrolls with Average Hourly Earnings and prior revisions when payrolls and unemployment diverge.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {DATA_GAUNTLET.map((item) => (
              <div key={item.report} className="p-4 px-6">
                <div className="font-medium text-sm text-slate-900">{item.report}</div>
                <div className="text-xs text-slate-500 mt-0.5">{item.metrics}</div>
                <div className="text-xs text-slate-700 mt-1">{item.transmission}</div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Weekly Gold Macro Log Template (persisted locally) */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Weekly Gold Macro Log
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Saved automatically in browser storage. Cross-check against federalreserve.gov, FRED DFII10, bls.gov, bea.gov, cmegroup.com, cftc.gov, and gold.org.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <label htmlFor="weekly-log-date" className="text-xs font-medium text-slate-600">
              Week of
            </label>
            <input
              id="weekly-log-date"
              type="date"
              value={log.weekOf}
              onChange={(e) => setLog((prev) => ({ ...prev, weekOf: e.target.value }))}
              className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            />
            <button
              type="button"
              onClick={() =>
                triggerTextDownload(
                  `marc-gold-weekly-log-${log.weekOf}.md`,
                  formatWeeklyLogMarkdown(log),
                  'text/markdown;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export Log (.md)</span>
            </button>
            <button
              type="button"
              onClick={() => setLog(DEFAULT_LOG)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Log</span>
            </button>
          </div>
        </div>

        <div className="mt-5 space-y-4">
          {[
            {
              key: 'sunday' as const,
              checkField: 'sundayChecked' as const,
              noteField: 'sundayNotes' as const,
              label: 'Sunday Baseline (Spot XAU/USD, Support/Resistance, 10Y Real Yield, DXY, Brent)',
            },
            {
              key: 'fed' as const,
              checkField: 'fedChecked' as const,
              noteField: 'fedNotes' as const,
              label: 'Fed & Calendar (Next FOMC Hold/Hike/Cut odds, 8:30 a.m. / 2:00 p.m. ET events & consensus)',
            },
            {
              key: 'daily' as const,
              checkField: 'dailyChecked' as const,
              noteField: 'dailyNotes' as const,
              label: 'Daily Session Check (Overnight 10Y real yield direction, Geopolitics vs. Rates, XAU/XAG)',
            },
            {
              key: 'reaction' as const,
              checkField: 'reactionChecked' as const,
              noteField: 'reactionNotes' as const,
              label: 'Release Reaction 15–30m+ (Actual vs. consensus, DXY & 10Y yield held or faded through NY close)',
            },
            {
              key: 'friday' as const,
              checkField: 'fridayChecked' as const,
              noteField: 'fridayNotes' as const,
              label: 'Friday Audit 3:30 p.m. ET (CFTC Managed Money Net, w/w delta, Open Interest, GLD/GLDM flows)',
            },
          ].map((item) => (
            <div key={item.key} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
              <label className="md:col-span-5 flex items-start gap-2.5 text-xs font-medium text-slate-800 cursor-pointer pt-1.5">
                <input
                  type="checkbox"
                  checked={log[item.checkField]}
                  onChange={(e) =>
                    setLog((prev) => ({ ...prev, [item.checkField]: e.target.checked }))
                  }
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-amber-700 focus:ring-amber-600"
                />
                <span>{item.label}</span>
              </label>
              <div className="md:col-span-7">
                <input
                  type="text"
                  aria-label={item.label}
                  value={log[item.noteField]}
                  onChange={(e) =>
                    setLog((prev) => ({ ...prev, [item.noteField]: e.target.value }))
                  }
                  placeholder="Enter session observations..."
                  className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                />
              </div>
            </div>
          ))}

          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <div className="md:col-span-5">
              <label htmlFor="weekly-verdict" className="block text-xs font-medium text-slate-800 mb-1">
                Weekly Verdict
              </label>
              <select
                id="weekly-verdict"
                value={log.verdict}
                onChange={(e) =>
                  setLog((prev) => ({
                    ...prev,
                    verdict: e.target.value as WeeklyLogState['verdict'],
                  }))
                }
                className="w-full px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
              >
                <option value="Bullish Accumulation">Bullish Accumulation</option>
                <option value="Range-Bound">Range-Bound</option>
                <option value="Bearish Rate Pressure">Bearish Rate Pressure</option>
              </select>
            </div>
            <div className="md:col-span-7">
              <label htmlFor="weekly-thesis" className="block text-xs font-medium text-slate-800 mb-1">
                Weekly Thesis Summary
              </label>
              <input
                id="weekly-thesis"
                type="text"
                value={log.thesis}
                onChange={(e) => setLog((prev) => ({ ...prev, thesis: e.target.value }))}
                placeholder="Summarize dominant macro driver and key XAU/USD trigger levels..."
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Primary Research Sources & Methodological Scope */}
      <section
        aria-label="Primary research sources and methodological limits"
        className="bg-white border border-slate-200 rounded-lg p-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-100">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Primary Research Sources &amp; Methodological Limits
          </h2>
          <span className="text-xs font-mono text-slate-500">
            Reproducible Economic Desk Citations
          </span>
        </div>
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed text-slate-600">
          <div className="space-y-1.5">
            <div className="font-semibold text-slate-900">Official Data Citations</div>
            <ul className="space-y-1">
              {[
                { label: 'FRED DFII10 — 10Y TIPS Real Yield', url: 'https://fred.stlouisfed.org/series/DFII10' },
                { label: 'FRED DFF — Effective Federal Funds Rate', url: 'https://fred.stlouisfed.org/series/DFF' },
                { label: 'Federal Reserve FOMC Calendar & Statements', url: 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm' },
                { label: 'CFTC Disaggregated Commitments of Traders', url: 'https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm' },
                { label: 'BLS (CPI / NFP) & BEA (PCE / GDP) & World Gold Council', url: 'https://www.gold.org/' },
              ].map((src) => (
                <li key={src.label}>
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-amber-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded"
                  >
                    <span>{src.label}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-1.5">
            <div className="font-semibold text-slate-900">Methodological Assumptions &amp; Scope</div>
            <p>
              Event-matrix scenarios above represent simplified linear sensitivity baselines (holding cross-asset risk premia constant). Real-world gold regimes shift non-linearly during sovereign credit stress, central-bank reserve reallocation, or inflation-expectation de-anchoring.
            </p>
            <p>
              CFTC COT values default to a static reference baseline unless manually updated from weekly CFTC Friday releases in the Monitor Snapshot Evaluator.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
