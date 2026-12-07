import type {
  MonthlyEventEvaluation,
  MonthlyPolicyTilt,
  RecurringMonthlyCatalyst,
} from '../types/macro.ts';

export const RECURRING_MONTHLY_CATALYSTS: RecurringMonthlyCatalyst[] = [
  {
    category: 'Labor (JOLTS, ADP, Monthly NFP & Unemployment)',
    cadence: 'First week of every month (plus monthly JOLTS/ADP)',
    gold_transmission:
      'Weak payrolls/wages ease Fed tightening pressure; strong hiring/wages lift real yields & DXY.',
  },
  {
    category: 'Inflation (Monthly CPI, PPI & Core PCE)',
    cadence: 'Mid-month (CPI/PPI) & late-month (Core PCE)',
    gold_transmission:
      'Hot core/services prints keep the Fed hawkish; cooling inflation lets real yields & DXY ease.',
  },
  {
    category: 'Growth & Surveys (ISM Manufacturing/Services PMI, Retail Sales, GDP)',
    cadence: 'Monthly (first business days for ISM; mid/late month for Retail Sales & GDP)',
    gold_transmission:
      'Rising ISM Prices Paid signals upstream inflation; slowing growth + sticky inflation creates stagflationary tension.',
  },
  {
    category: 'Federal Reserve Policy (Scheduled FOMC Decisions, SEP Dot Plots & Minutes)',
    cadence: '8 scheduled meetings per year (~every 6 weeks) + inter-meeting Fed speak',
    gold_transmission:
      'Forward rate path and 12–24 month dot-plot projections drive 2Y/10Y TIPS real yields and USD.',
  },
  {
    category: 'Positioning & Physical Flows (CFTC Disaggregated COT & Gold ETF Flows)',
    cadence: 'Weekly (Fridays 3:30 p.m. ET for COT) & monthly central-bank/WGC updates',
    gold_transmission:
      'Crowded Managed Money net longs raise liquidation risk; light positioning + central bank buying cushions dips.',
  },
  {
    category: 'Unscheduled Shocks (Energy Chokepoints, Tariffs, Sovereign/Geopolitical News)',
    cadence: 'Continuous / event-driven any day of the month',
    gold_transmission:
      'Bullish when real yields stay capped; headwind if oil spikes push inflation expectations and yields higher.',
  },
];

export function formatMonthLabel(date = new Date()): string {
  return date.toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function evaluateMonthlyNews(input: {
  eventCategory: string;
  headline: string;
  actualVsConsensus: string;
  realYieldReactionBps: number;
  dxyReaction: number;
  sourceUrl?: string;
  asOfUtc?: Date;
}): MonthlyEventEvaluation {
  const dt = input.asOfUtc ?? new Date();
  const monthLabel = formatMonthLabel(dt);
  const surprise = input.actualVsConsensus.trim().toLowerCase();

  let tilt: MonthlyPolicyTilt;
  let implication: string;

  if (input.realYieldReactionBps >= 4.0 || input.dxyReaction >= 0.2) {
    tilt = 'HAWKISH_PRESSURE';
    implication = `[${monthLabel}] ${input.eventCategory} (${surprise}) pushed real yields/DXY firmer; rates channel creates headwind for non-yielding gold.`;
  } else if (input.realYieldReactionBps <= -4.0 && input.dxyReaction <= -0.15) {
    tilt = 'DOVISH_SUPPORT';
    implication = `[${monthLabel}] ${input.eventCategory} (${surprise}) eased real yields and DXY; lower opportunity cost supports XAU/USD.`;
  } else if (surprise.includes('hot') || surprise.includes('shock')) {
    tilt = 'STAGFLATION_MIXED';
    implication = `[${monthLabel}] ${input.eventCategory} (${surprise}) created two-way inflation vs. growth tension; confirm whether 10Y real yields stay capped before chasing.`;
  } else {
    tilt = 'NEUTRAL';
    implication = `[${monthLabel}] ${input.eventCategory} (${surprise}) produced muted yield/DXY follow-through; await session close confirmation.`;
  }

  return {
    recorded_at_utc: dt.toISOString(),
    month_label: monthLabel,
    event_category: input.eventCategory.trim() || 'Macro Release',
    headline: input.headline.trim(),
    actual_vs_consensus: input.actualVsConsensus.trim() || 'inline',
    real_yield_reaction_bps: Number(input.realYieldReactionBps.toFixed(2)),
    dxy_reaction: Number(input.dxyReaction.toFixed(3)),
    policy_tilt: tilt,
    gold_implication: implication,
    source_url: (input.sourceUrl ?? '').trim(),
  };
}

export function getActiveMonthChecklist(asOfUtc = new Date()): {
  active_month: string;
  recurring_catalysts: RecurringMonthlyCatalyst[];
} {
  return {
    active_month: formatMonthLabel(asOfUtc),
    recurring_catalysts: RECURRING_MONTHLY_CATALYSTS,
  };
}
