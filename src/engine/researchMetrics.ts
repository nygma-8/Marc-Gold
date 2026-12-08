import { formatWeeklyLogMarkdownData } from './weeklyLogMarkdown.ts';
import type { CotAssessment } from './channelAndCot.ts';
import type {
  Dfii10Point,
  MonitorDashboardState,
  XauChartPoint,
} from '../types/macro.ts';

export interface Dfii10SummaryStats {
  count: number;
  latestPct: number | null;
  meanPct: number | null;
  stdDevBps: number | null;
  minPct: number | null;
  maxPct: number | null;
  latestZScore: number | null;
  percentileRank: number | null;
  periodChangeBps: number | null;
}

export interface XauWindowStats {
  barCount: number;
  windowReturnPct: number;
  highLowRangePct: number;
  realizedBarVolPct: number;
  sessionHigh: number;
  sessionLow: number;
}

export const COT_BASELINE_DEFAULTS = {
  managed_money_longs: 142000,
  managed_money_shorts: 104000,
  open_interest: 510000,
} as const;

export function isDefaultCotBaseline(cot?: CotAssessment | null): boolean {
  if (!cot) return true;
  return (
    cot.managed_money_longs === COT_BASELINE_DEFAULTS.managed_money_longs &&
    cot.managed_money_shorts === COT_BASELINE_DEFAULTS.managed_money_shorts &&
    cot.open_interest === COT_BASELINE_DEFAULTS.open_interest
  );
}

export function computeDfii10Stats(series: Dfii10Point[]): Dfii10SummaryStats {
  const valid = series
    .map((pt) => pt.value)
    .filter((val) => typeof val === 'number' && Number.isFinite(val));

  if (valid.length === 0) {
    return {
      count: 0,
      latestPct: null,
      meanPct: null,
      stdDevBps: null,
      minPct: null,
      maxPct: null,
      latestZScore: null,
      percentileRank: null,
      periodChangeBps: null,
    };
  }

  const count = valid.length;
  const firstPct = valid[0];
  const latestPct = valid[count - 1];
  const sum = valid.reduce((acc, v) => acc + v, 0);
  const meanRaw = sum / count;
  const variance = valid.reduce((acc, v) => acc + (v - meanRaw) ** 2, 0) / count;
  const stdDevPct = Math.sqrt(variance);
  const minPct = Math.min(...valid);
  const maxPct = Math.max(...valid);
  const latestZScore = stdDevPct > 1e-9 ? (latestPct - meanRaw) / stdDevPct : 0;
  const countLe = valid.filter((v) => v <= latestPct).length;
  const percentileRank = Math.round((countLe / count) * 100);
  const periodChangeBps = Number(((latestPct - firstPct) * 100).toFixed(1));

  return {
    count,
    latestPct: Number(latestPct.toFixed(2)),
    meanPct: Number(meanRaw.toFixed(2)),
    stdDevBps: Number((stdDevPct * 100).toFixed(1)),
    minPct: Number(minPct.toFixed(2)),
    maxPct: Number(maxPct.toFixed(2)),
    latestZScore: Number(latestZScore.toFixed(2)),
    percentileRank,
    periodChangeBps,
  };
}

export function computeXauWindowStats(points: XauChartPoint[]): XauWindowStats {
  const valid = points.filter(
    (pt) => typeof pt.price === 'number' && Number.isFinite(pt.price) && pt.price > 0
  );

  if (valid.length === 0) {
    return {
      barCount: 0,
      windowReturnPct: 0,
      highLowRangePct: 0,
      realizedBarVolPct: 0,
      sessionHigh: 0,
      sessionLow: 0,
    };
  }

  let hi = -Infinity;
  let lo = Infinity;
  for (const pt of valid) {
    const h = pt.high !== undefined && Number.isFinite(pt.high) ? pt.high : pt.price;
    const l = pt.low !== undefined && Number.isFinite(pt.low) ? pt.low : pt.price;
    if (h > hi) hi = h;
    if (l < lo) lo = l;
  }

  const firstPrice = valid[0].price;
  const lastPrice = valid[valid.length - 1].price;
  const windowReturnPct = firstPrice > 0 ? ((lastPrice - firstPrice) / firstPrice) * 100 : 0;
  const highLowRangePct = lo > 0 ? ((hi - lo) / lo) * 100 : 0;

  const barReturns: number[] = [];
  for (let i = 1; i < valid.length; i++) {
    const prev = valid[i - 1].price;
    const curr = valid[i].price;
    if (prev > 0) {
      barReturns.push(((curr - prev) / prev) * 100);
    }
  }

  let realizedBarVolPct = 0;
  if (barReturns.length > 0) {
    const meanRet = barReturns.reduce((acc, r) => acc + r, 0) / barReturns.length;
    const variance =
      barReturns.reduce((acc, r) => acc + (r - meanRet) ** 2, 0) / barReturns.length;
    realizedBarVolPct = Math.sqrt(variance);
  }

  return {
    barCount: valid.length,
    windowReturnPct: Number(windowReturnPct.toFixed(2)),
    highLowRangePct: Number(highLowRangePct.toFixed(2)),
    realizedBarVolPct: Number(realizedBarVolPct.toFixed(2)),
    sessionHigh: Number(hi.toFixed(2)),
    sessionLow: Number(lo.toFixed(2)),
  };
}

export function formatDfii10Csv(series: Dfii10Point[]): string {
  const header = 'date,dfii10_pct';
  const rows = series.map((pt) => `${pt.date},${pt.value.toFixed(2)}`);
  return [header, ...rows].join('\n');
}

export function formatResearchPacketJson(state: MonitorDashboardState): string {
  const dfii10Stats = computeDfii10Stats(state.dfii10_series);
  const cotIsBaseline = isDefaultCotBaseline(state.snapshot.cot_positioning);

  const packet = {
    schema: 'marc-gold-research-packet-v1',
    exported_at_utc: new Date().toISOString(),
    research_notice:
      'Macroeconomic research export only. Verify fallback flags and primary statistical releases before drawing causal conclusions.',
    methodology: {
      real_yield_transmission:
        '10Y TIPS real yield (DFII10) proxies the opportunity cost of holding non-yielding bullion.',
      fed_futures_implied_move:
        'Implied Move (bps) = (100 - 30-Day Fed Funds Futures Price - EFFR) * 100.',
      channel_classifier_bounds: {
        rates_headwind: 'yield_delta_bps >= +5.0 OR dxy_delta >= +0.25',
        safe_haven_tailwind: 'yield_delta_bps <= -5.0 AND dxy_delta <= -0.25',
        mixed_tug_of_war: 'All intermediate cross-asset combinations',
      },
      cot_crowding_bounds: {
        formula: 'Net % OI = ((Managed Money Longs - Managed Money Shorts) / Open Interest) * 100',
        crowded_long: '>= 25.0% of Open Interest',
        light_or_short: '<= 10.0% of Open Interest',
        data_provenance: cotIsBaseline
          ? 'static_baseline_placeholder (requires manual CFTC weekly update in Evaluator)'
          : 'custom_evaluated_cot_input',
      },
    },
    primary_sources: [
      {
        series: 'DFII10 (10-Year Treasury Inflation-Indexed Security, Constant Maturity)',
        provider: 'Federal Reserve Board / FRED',
        url: 'https://fred.stlouisfed.org/series/DFII10',
      },
      {
        series: 'DFF (Effective Federal Funds Rate)',
        provider: 'Federal Reserve Bank of New York / FRED',
        url: 'https://fred.stlouisfed.org/series/DFF',
      },
      {
        series: 'GC=F (COMEX Gold Futures) & DX-Y.NYB (ICE US Dollar Index) & ZQ=F',
        provider: 'Yahoo Finance Market Quotes',
        url: 'https://finance.yahoo.com/quote/GC=F/',
      },
      {
        series: 'Disaggregated Commitments of Traders (Futures Only)',
        provider: 'U.S. Commodity Futures Trading Commission (CFTC)',
        url: 'https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm',
      },
    ],
    dfii10_statistics: dfii10Stats,
    snapshot: state.snapshot,
    thresholds: state.config,
    dfii10_series: state.dfii10_series,
  };

  return JSON.stringify(packet, null, 2);
}

export const formatWeeklyLogMarkdown = formatWeeklyLogMarkdownData;
