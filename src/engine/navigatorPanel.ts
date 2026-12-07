export type NavigatorSection = 'all' | 'start' | 'indicators' | 'analysis';

export interface NavigatorStep {
  step_number: number;
  title: string;
  goal: string;
  command_or_action: string;
}

export interface IndicatorGuide {
  name: string;
  what_it_measures: string;
  how_to_read: string;
  watch_out_for: string;
}

export const START_HERE_STEPS: NavigatorStep[] = [
  {
    step_number: 1,
    title: 'Check the Active Digest & Regime',
    goal: 'Get the big-picture baseline for the current month/year before looking at individual charts.',
    command_or_action: 'Run: python -m src.minibot_digest --timeframe current',
  },
  {
    step_number: 2,
    title: 'Check Rates & Dollar First (DFII10 & DXY)',
    goal: 'See whether real yields or the U.S. dollar are pressuring or supporting non-yielding gold.',
    command_or_action:
      'Compare 10Y TIPS real yield direction (in bps) and DXY movement alongside spot gold.',
  },
  {
    step_number: 3,
    title: 'Check Positioning & Monthly Catalysts',
    goal: 'See if futures positioning is crowded or light and log any new monthly macro print or headline.',
    command_or_action: 'Run: python -m src.monthly_cycle --list-active (or --log ... for new data)',
  },
  {
    step_number: 4,
    title: 'Verify Before Sending Live Alerts',
    goal: 'Confirm dry-run output looks right before posting payloads to your webhook endpoint.',
    command_or_action: 'Run with --post-webhook only after ALERT_WEBHOOK_URL is set and verified.',
  },
];

export const INDICATOR_GUIDES: IndicatorGuide[] = [
  {
    name: '10-Year TIPS Real Yield (DFII10)',
    what_it_measures:
      'Yield above expected inflation (opportunity cost of holding non-yielding gold).',
    how_to_read:
      'Rising real yields pressure gold; falling or capped real yields ease valuation drag.',
    watch_out_for:
      'A spike in crude oil can push inflation expectations and yields around—watch actual yield direction.',
  },
  {
    name: 'U.S. Dollar Index (DXY) & FX',
    what_it_measures: 'Strength of the U.S. dollar against major trading currencies.',
    how_to_read:
      'Stronger DXY makes dollar-priced gold more expensive overseas; softer DXY supports bullion.',
    watch_out_for: 'Short-lived post-release spikes that fade before the session close.',
  },
  {
    name: 'Macro Channel Regime',
    what_it_measures: 'Whether rates/USD or capped-yield safe-haven flows are leading.',
    how_to_read:
      'RATES_HEADWIND = yields/USD dragging; SAFE_HAVEN_TAILWIND = easing yields/USD; MIXED_TUG_OF_WAR = two-way.',
    watch_out_for:
      'Assuming geopolitical or energy news automatically lifts gold when yields or DXY are rising.',
  },
  {
    name: 'CFTC COT Positioning (Managed Money)',
    what_it_measures: 'Net futures positioning (Longs minus Shorts) relative to Open Interest.',
    how_to_read:
      'CROWDED_LONG = higher pullback/liquidation risk on hawkish news; LIGHT_OR_WASHED_OUT = room for squeeze if yields ease.',
    watch_out_for:
      'Treating positioning alone as a timing signal without yield or price confirmation.',
  },
  {
    name: 'Monthly Macro Releases (NFP, CPI, PCE, ISM, FOMC)',
    what_it_measures: 'Recurring monthly labor, inflation, growth, and central-bank signals.',
    how_to_read:
      'Hotter inflation/stronger labor often keeps policy tighter; softer data or dovish guidance can ease rate drag.',
    watch_out_for:
      'Reacting to headline numbers in isolation without checking revisions, wages, and yield reaction.',
  },
];

export const ANALYSIS_RULES: string[] = [
  'Start with the regime & channel before zooming into short-term noise.',
  'Weigh rates/USD against safe-haven and physical/ETF demand rather than single headlines.',
  'Treat signals as structured context—confirm price structure and risk rules before acting.',
];

export function renderNavigatorPanel(section: NavigatorSection = 'all'): string {
  const mode = section.trim().toLowerCase() as NavigatorSection;
  const lines: string[] = ['=== GOLD MACRO MONITOR | NAVIGATOR PANEL ==='];

  if (mode === 'all' || mode === 'start') {
    lines.push('');
    lines.push('[1. WHERE TO START]');
    for (const step of START_HERE_STEPS) {
      lines.push(`  Step ${step.step_number} — ${step.title}: ${step.goal}`);
      lines.push(`    -> ${step.command_or_action}`);
    }
  }

  if (mode === 'all' || mode === 'indicators') {
    lines.push('');
    lines.push('[2. HOW TO READ THE INDICATORS]');
    for (const ind of INDICATOR_GUIDES) {
      lines.push(`  * ${ind.name}`);
      lines.push(`    Measures : ${ind.what_it_measures}`);
      lines.push(`    How to read: ${ind.how_to_read}`);
      lines.push(`    Watch out: ${ind.watch_out_for}`);
    }
  }

  if (mode === 'all' || mode === 'analysis') {
    lines.push('');
    lines.push('[3. HOW TO READ THE ANALYSIS]');
    for (const rule of ANALYSIS_RULES) {
      lines.push(`  * ${rule}`);
    }
  }

  return lines.join('\n');
}

export function getNavigatorData() {
  return {
    start_steps: START_HERE_STEPS,
    indicators: INDICATOR_GUIDES,
    analysis_rules: ANALYSIS_RULES,
  };
}
