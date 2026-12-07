import type { MacroSnapshot, MonthlyEventEvaluation } from '../types/macro.ts';
import { classifyMacroChannel, evaluateCotPositioning } from './channelAndCot.ts';
import { formatMonthLabel, RECURRING_MONTHLY_CATALYSTS } from './monthlyCycle.ts';
import { renderNavigatorPanel } from './navigatorPanel.ts';

export type DigestTimeframe = '10y' | '5y' | 'current' | '2026';

export interface TimeframeDigestEntry {
  key: DigestTimeframe;
  commandTag: string;
  shortLabel: string;
  label: string;
  scaleScore: number;
  scale: string;
  regimeTag: string;
  indexNote: string;
  goldSummary: string;
  fedSummary: string;
  sources: string[];
}

export interface TriggeringArticle {
  id: string;
  publisher: string;
  title: string;
  date: string;
  timeframes: DigestTimeframe[];
  summary: string;
  verifyChecklist: string;
}

export const TIMEFRAME_SUMMARIES: Record<DigestTimeframe, TimeframeDigestEntry> = {
  '10y': {
    key: '10y',
    commandTag: 'DIGEST 10Y',
    shortLabel: '10-Year (2016–2026)',
    label: '10-Year Window (~2016–2026)',
    scaleScore: 8.5,
    scale: '8.5 / 10 (Secular Expansion Regime)',
    regimeTag: 'Secular Expansion Regime',
    indexNote:
      'Quadrupled from ~$1,250/oz (2016) to ~$5,589–$5,595/oz peak (late Jan 2026), before pulling back into the ~$3,500s–$3,700s range.',
    goldSummary:
      'Over the past decade, gold evolved from a modest inflation/crisis hedge into a core structural reserve asset as sovereign debt grew, real yields shifted, and central banks steadily diversified reserves.',
    fedSummary:
      'Spanned zero-bound/pandemic easing, aggressive post-pandemic tightening, 2024–2025 rate-cut expectations, and 2026 hawkish repricing under Chair Kevin Warsh—showing markets price expected policy trajectories ahead of actual moves.',
    sources: [
      'Al Jazeera (Feb 8, 2026) — Gold price & global reserve trends',
      'Federal Reserve — FOMC statements, dot plots & FRED (DFII10)',
      'World Gold Council & Bloomberg / Yahoo Finance',
    ],
  },
  '5y': {
    key: '5y',
    commandTag: 'DIGEST 5Y',
    shortLabel: '5-Year (2021–2026)',
    label: '5-Year Window (~2021–2026)',
    scaleScore: 7.5,
    scale: '7.5 / 10 (High-Volatility Structural Bull + Repricing)',
    regimeTag: 'High-Volatility Structural Bull + Repricing',
    indexNote:
      'Captures the post-2020 inflation/rate-hike shock, accelerated central bank buying starting ~2022, the 2024–2025 surge past $3,000–$4,000/oz, and the 2026 peak-and-pullback swing.',
    goldSummary:
      'Five-year action shows how structural buyers (central banks and long-term funds) can lift gold even during tighter rate phases, while sharp shifts in rate expectations and energy/inflation shocks spark fast corrections.',
    fedSummary:
      'Higher policy rates raised the opportunity cost of holding non-yielding bullion vs. bonds and cash, yet heavy central bank accumulation buffered dips before 2026 rate-hike fears reasserted pressure.',
    sources: [
      'Federal Reserve — FEDS Notes on gold vs. Treasury reserves (Sept 3, 2026)',
      'Invesco EMEA — What’s driving the gold price? (Nov 25, 2026)',
      'CFTC Disaggregated COT & CME FedWatch',
    ],
  },
  '2026': {
    key: '2026',
    commandTag: 'DIGEST 2026',
    shortLabel: 'Current Year & Month',
    label: 'Current Year (2026) & Active Month',
    scaleScore: 5.5,
    scale: '5.5 / 10 (Contested Repricing / Tug-of-War)',
    regimeTag: 'Contested Repricing / Tug-of-War',
    indexNote:
      'Peaked near ~$5,589/oz in late Jan 2026, unwound sharply, and traded around ~$3,783.30 (+0.33%) on the live Yahoo Finance quote strip alongside recurring monthly macro catalysts.',
    goldSummary:
      "Rate expectations and inflation pressure remain key cross-currents as investors weigh holding cash/bonds against real assets like gold and silver miners ahead of the Fed's December meeting.",
    fedSummary:
      'Markets are focused on U.S. Federal Reserve officials preparing for their December meeting and rate-hike outlook as inflation remains stubborn.',
    sources: [
      'Yahoo Finance — Gold quote (3,783.30, +0.33%) & "3 Gold Stocks To Watch In December 2026" (Dec 6, 2026)',
      'Yahoo Finance — "Fresnillo And 2 Other Silver Stocks To Watch" (Dec 6, 2026)',
      'Gold Fundamental Analyst Playbook & Monitoring Blueprint (Dec 6, 2026)',
    ],
  },
  current: {
    key: 'current',
    commandTag: 'DIGEST CURRENT',
    shortLabel: 'Current Month / Year',
    label: `Current Year (${new Date().getUTCFullYear()}) & Active Month (${formatMonthLabel()})`,
    scaleScore: 5.5,
    scale: '5.5 / 10 (Contested Repricing / Tug-of-War)',
    regimeTag: 'Contested Repricing / Tug-of-War',
    indexNote: `Evaluates ${new Date().getUTCFullYear()} cycle swings alongside ${formatMonthLabel()}'s recurring macro releases (NFP, CPI, Core PCE, ISM PMIs, FOMC, and weekly CFTC COT).`,
    goldSummary:
      'Gold balances central-bank/safe-haven demand against 10Y TIPS real yields and DXY; energy/geopolitical shocks lift gold most reliably when real yields remain capped.',
    fedSummary:
      "Tracks the active FOMC policy rate path, forward dot-plot projections, and each month's labor and inflation prints to gauge whether rate-hike pressure or easing expectations dominate.",
    sources: [
      'Federal Reserve (federalreserve.gov) & FRED 10Y TIPS Real Yield (DFII10)',
      'BLS (NFP, CPI, PPI), BEA (Core PCE, GDP), CME FedWatch & CFTC COT',
      'Yahoo Finance — Live Gold quote strip & daily sector coverage',
    ],
  },
};

export const TRIGGERING_ARTICLES: TriggeringArticle[] = [
  {
    id: 'yahoo-gold-stocks-dec2026',
    publisher: 'Yahoo Finance',
    title: '3 Gold Stocks To Watch In December 2026',
    date: 'Dec 6, 2026',
    timeframes: ['2026'],
    summary:
      'Covers December 2026 gold sector positioning as spot futures hover near $3,783.30/oz ahead of the Dec 9 FOMC decision.',
    verifyChecklist: 'Compare live GC=F / XAU/USD quote against 10Y TIPS real yield (FRED DFII10).',
  },
  {
    id: 'yahoo-fresnillo-silver-dec2026',
    publisher: 'Yahoo Finance',
    title: 'Fresnillo And 2 Other Silver Stocks To Watch',
    date: 'Dec 6, 2026',
    timeframes: ['2026'],
    summary:
      'Reviews precious-metals miner momentum alongside gold and silver cross-currents entering the late-2026 Fed rate window.',
    verifyChecklist: 'Check XAU/XAG ratio and real-yield sensitivity before extrapolating miner beta.',
  },
  {
    id: 'aljazeera-2026',
    publisher: 'Al Jazeera',
    title: 'Understanding the value of gold: Prices, global reserves, and market trends',
    date: 'Feb 8, 2026',
    timeframes: ['10y', '5y'],
    summary:
      'Covers gold’s 10-year climb from ~$1,250/oz in 2016 to near $5,600/oz in late January 2026 and global official reserve context.',
    verifyChecklist: 'Cross-check official central bank tonnage against World Gold Council & IMF COFER.',
  },
  {
    id: 'fed-feds-note-2026',
    publisher: 'Federal Reserve',
    title: "Why Gold Didn't Actually Overtake Treasury Securities as the World's Favorite Reserve Asset",
    date: 'Sept 3, 2026',
    timeframes: ['10y', '5y', '2026'],
    summary:
      'Official Federal Reserve FEDS Note comparing official-sector gold accumulation and reserve holdings against U.S. Treasury securities.',
    verifyChecklist: 'Primary official release (federalreserve.gov); verify valuation vs. volume effects.',
  },
  {
    id: 'kitco-reuters-2026',
    publisher: 'Kitco / Reuters',
    title: "Wall St Week Ahead: Fed interest rate outlook set to test US stock market's rebound",
    date: 'Dec 4, 2026',
    timeframes: ['2026'],
    summary:
      'Highlights market focus on Fed Chair Kevin Warsh’s remarks, the FOMC dot plot for 2027 rate hikes, and the Dec 10 CPI release.',
    verifyChecklist: 'Confirm implied probabilities via CME FedWatch / 30D Fed Funds futures and FOMC SEP.',
  },
  {
    id: 'invesco-2026',
    publisher: 'Invesco EMEA',
    title: "What's driving the gold price?",
    date: 'Nov 25, 2026',
    timeframes: ['5y', '2026'],
    summary:
      'Breaks down 2026 volatility across geopolitical tensions, Middle East energy/inflation pressures, Warsh repricing, and central bank/ETP dip buying.',
    verifyChecklist: 'Verify Western ETP net flows vs. 10Y TIPS real yield (FRED DFII10).',
  },
  {
    id: 'stonex-2026',
    publisher: 'StoneX',
    title: "Gold Defies a Hawkish Fed as December's Strongest Window Nears",
    date: 'Dec 2–3, 2026',
    timeframes: ['2026'],
    summary:
      'Analyzes market-implied 2027 rate-hike pricing, USD/yield pressure, December seasonality, and futures positioning entering the FOMC window.',
    verifyChecklist: 'Cross-check CFTC Disaggregated COT Managed Money net positioning.',
  },
  {
    id: 'markets-2026',
    publisher: 'Markets.com',
    title: 'Geopolitical Risk & Gold Prices',
    date: 'Nov 9, 2026',
    timeframes: ['2026'],
    summary:
      'Details the 2026 transmission chain from Strait of Hormuz / oil spikes to inflation expectations, Fed rate moves, and gold’s price path.',
    verifyChecklist: 'Check whether crude oil shocks are lifting 10Y real yields or keeping them capped.',
  },
];

export const LIVE_VERIFICATION_PLATFORMS = [
  { name: 'Federal Reserve / FRED', scope: 'FOMC statements, dot plot, EFFR (DFF) & DFII10', domain: 'fred.stlouisfed.org' },
  { name: 'Bureau of Labor Statistics', scope: 'CPI, NFP payrolls, Unemployment & AHE', domain: 'bls.gov' },
  { name: 'CME FedWatch / 30D Futures', scope: '30-day Fed Funds futures & 2027 rate probabilities', domain: 'cmegroup.com' },
  { name: 'CFTC Commitments of Traders', scope: 'Disaggregated Managed Money net longs/shorts', domain: 'cftc.gov' },
  { name: 'World Gold Council', scope: 'Central bank reserve demand & ETP flows', domain: 'gold.org' },
  { name: 'Bloomberg / Yahoo Finance', scope: 'Spot XAU/USD (GC=F), DXY (DX-Y.NYB) & crude', domain: 'finance.yahoo.com' },
];

export function formatLiveDigestEntry(
  timeframe: DigestTimeframe,
  snapshot?: MacroSnapshot
): TimeframeDigestEntry {
  const base = TIMEFRAME_SUMMARIES[timeframe];
  if ((timeframe !== '2026' && timeframe !== 'current') || !snapshot) {
    return base;
  }

  const priceFormatted = snapshot.xauusd_spot.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const chg = snapshot.xauusd_change_pct;
  const chgText =
    typeof chg === 'number' && Number.isFinite(chg)
      ? ` (${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%)`
      : '';

  return {
    ...base,
    indexNote: `Peaked near ~$5,589/oz in late Jan 2026, unwound sharply, and traded around ~$${priceFormatted}${chgText} on the live Yahoo Finance quote strip.`,
    sources: [
      `Yahoo Finance — Gold quote (${priceFormatted}${chgText ? `, ${chgText.slice(2, -1)}` : ''}) & "3 Gold Stocks To Watch In December 2026" (Dec 6, 2026)`,
      base.sources[1],
      base.sources[2],
    ],
  };
}

export interface GoldVideoItem {
  title: string;
  channel: string;
  type: 'live' | 'short_video' | 'video';
  duration_minutes: number | null;
  published_date?: string;
  url: string;
}

export const LIVE_AND_SHORT_GOLD_VIDEOS: GoldVideoItem[] = [
  {
    title: 'Yahoo Finance 24/7 Stream: Daily Market Coverage & more',
    channel: 'Yahoo Finance',
    type: 'live',
    duration_minutes: null,
    url: 'https://www.youtube.com/watch?v=KQp-e_XQnDE',
  },
  {
    title: 'Gold & Silver Urgent Update – Gold Price Analysis | What Trump Told Kevin Warsh #gold',
    channel: 'Click & Learn',
    type: 'short_video',
    duration_minutes: 1.42,
    published_date: '2026-12-05',
    url: 'https://www.youtube.com/watch?v=7j0Dxh0QyM0',
  },
  {
    title: 'XAUUSD Gold Technical Analysis 7 to 11 December 2026',
    channel: 'Sangam Agarwal forex',
    type: 'video',
    duration_minutes: 10.28,
    published_date: '2026-12-05',
    url: 'https://www.youtube.com/watch?v=wMOWv40BOTI',
  },
  {
    title: 'Gold price forecast 2026: What Wall Street sees',
    channel: 'Yahoo Finance',
    type: 'video',
    duration_minutes: 10.45,
    published_date: '2026-03-10',
    url: 'https://www.youtube.com/watch?v=sSn4OeE38rY',
  },
  {
    title: 'Gold and Silver Price Today: December 6, 2026 | Gold Surges, Silver Next? | Money Insider',
    channel: 'Money Insider',
    type: 'video',
    duration_minutes: 3.53,
    published_date: '2026-12-06',
    url: 'https://www.youtube.com/watch?v=TCDRs5sEcpM',
  },
  {
    title: 'If You’re Waiting for Gold to Fall Further, WATCH THIS',
    channel: 'TNB Reports',
    type: 'video',
    duration_minutes: 29.35,
    published_date: '2026-12-04',
    url: 'https://www.youtube.com/watch?v=AAD4xn63L3A',
  },
  {
    title: 'Gold Price in December: 7 Dates That Could Shake Gold #gold',
    channel: 'Click & Learn',
    type: 'short_video',
    duration_minutes: 1.12,
    published_date: '2026-12-01',
    url: 'https://www.youtube.com/watch?v=9_P4PLNPW6w',
  },
];

export function filterVideosByMaxDuration(
  videos: GoldVideoItem[],
  maxMinutes = 30.0,
  includeLive = true
): GoldVideoItem[] {
  if (maxMinutes < 0 || !Number.isFinite(maxMinutes)) {
    throw new Error('maxMinutes must be non-negative.');
  }
  return videos.filter((item) => {
    if (item.type === 'live' || item.duration_minutes === null) {
      return includeLive;
    }
    return item.duration_minutes <= maxMinutes;
  });
}

export function renderDigestText(
  timeframe: DigestTimeframe,
  envStatus: Record<string, boolean>,
  snapshot?: MacroSnapshot,
  videoOptions?: {
    maxVideoMinutes?: number;
    includeLiveVideos?: boolean;
    videos?: GoldVideoItem[];
    activeMonth?: string;
    monthlyEvents?: MonthlyEventEvaluation[];
    withNavigator?: boolean;
  }
): string {
  const item = formatLiveDigestEntry(timeframe, snapshot);
  const webhookActive = Boolean(envStatus.ALERT_WEBHOOK_URL);
  const configuredKeys = Object.entries(envStatus)
    .filter(([, present]) => present)
    .map(([key]) => key)
    .join(', ');

  const envLine = webhookActive
    ? configuredKeys || 'none detected'
    : 'Dry-run preview (set ALERT_WEBHOOK_URL, ALERT_WEBHOOK_AUTH_TOKEN, MONITOR_INTERVAL_SECONDS, STATE_DIR, LOG_DIR, CONFIG_PATH, FRED_API_KEY in your .env or AI Studio modal when ready to dispatch)';

  const maxMinutes = videoOptions?.maxVideoMinutes ?? 30;
  const includeLive = videoOptions?.includeLiveVideos ?? true;
  const selectedVideos = filterVideosByMaxDuration(
    videoOptions?.videos ?? LIVE_AND_SHORT_GOLD_VIDEOS,
    maxMinutes,
    includeLive
  );

  const videoLines =
    selectedVideos.length > 0
      ? selectedVideos.map((vid) => {
          const durLabel =
            vid.type === 'live' || vid.duration_minutes === null
              ? 'LIVE'
              : `${vid.duration_minutes.toFixed(1)}m`;
          return `  - [${durLabel}] ${vid.title} (${vid.channel}) — ${vid.url}`;
        })
      : ['  - None matching filter'];

  const channelInfo =
    snapshot?.macro_channel ??
    classifyMacroChannel({
      prevRealYieldPct: snapshot?.dfii10_prev_pct ?? 2.95,
      currRealYieldPct: snapshot?.dfii10_pct ?? 2.89,
      prevDxy: snapshot?.dxy_prev ?? 105.2,
      currDxy: snapshot?.dxy ?? 104.9,
    });
  const cotInfo =
    snapshot?.cot_positioning ??
    evaluateCotPositioning({
      managedMoneyLongs: 142000,
      managedMoneyShorts: 104000,
      openInterest: 510000,
    });

  const activeMonth = videoOptions?.activeMonth ?? formatMonthLabel();
  const activeEvents = (videoOptions?.monthlyEvents ?? []).filter(
    (ev) => !ev.month_label || ev.month_label === activeMonth
  );

  const lines = [
    `=== GOLD & FED MINIBOT DIGEST | ${item.label} ===`,
    `Scale / Index : ${item.scale}`,
    `Price Context : ${item.indexNote}`,
    `Macro Channel : ${channelInfo.regime} (${channelInfo.gold_bias}) — ${channelInfo.summary}`,
    `CFTC COT      : ${cotInfo.regime} (${cotInfo.risk_profile}) — ${cotInfo.summary}`,
    `Monthly Cycle : ${activeMonth} (${RECURRING_MONTHLY_CATALYSTS.length} recurring catalyst tracks active)`,
    `Fundamentals  : ${item.goldSummary}`,
    `Fed Policy Arc: ${item.fedSummary}`,
    ...(activeEvents.length > 0
      ? [
          'Logged Monthly Triggers:',
          ...activeEvents.map((ev) => `  - [${ev.policy_tilt}] ${ev.headline}`),
        ]
      : []),
    'Citations     :',
    ...item.sources.map((src) => `  - ${src}`),
    `Videos (<= ${maxMinutes}m) :`,
    ...videoLines,
    `Env Vars Set  : ${envLine}`,
  ];

  const baseText = lines.join('\n');
  if (videoOptions?.withNavigator) {
    return `${baseText}\n\n${renderNavigatorPanel('start')}`;
  }
  return baseText;
}

export function buildDigestWebhookPayload(
  timeframe: DigestTimeframe,
  digestText: string,
  snapshot: MacroSnapshot,
  maxVideoMinutes = 30
): Record<string, unknown> {
  const item = TIMEFRAME_SUMMARIES[timeframe];
  const nowIso = new Date().toISOString();
  const stamp = nowIso.replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const channelInfo =
    snapshot.macro_channel ??
    classifyMacroChannel({
      prevRealYieldPct: snapshot.dfii10_prev_pct,
      currRealYieldPct: snapshot.dfii10_pct,
      prevDxy: snapshot.dxy_prev ?? 105.2,
      currDxy: snapshot.dxy,
    });
  const cotInfo =
    snapshot.cot_positioning ??
    evaluateCotPositioning({
      managedMoneyLongs: 142000,
      managedMoneyShorts: 104000,
      openInterest: 510000,
    });

  return {
    schema_version: '1.0',
    alert_id: `minibot-digest-${timeframe}-${stamp}`,
    generated_at_utc: nowIso,
    tier: 'Tier 1',
    rule_id: `MINIBOT_DIGEST_${timeframe.toUpperCase()}`,
    market_context: {
      symbol: 'XAU/USD',
      spot_price: snapshot.xauusd_spot,
      support_zone: snapshot.xauusd_support,
      resistance_zone: snapshot.xauusd_resistance,
      real_yield_10y_pct: snapshot.dfii10_pct,
      dxy: snapshot.dxy,
      fed_25bps_prob_pct: snapshot.fed_25bps_prob_pct,
      fed_50bps_prob_pct: snapshot.fed_50bps_tail_pct,
    },
    trigger: {
      metric: 'timeframe_digest',
      previous_value: null,
      current_value: timeframe,
      threshold: `<= ${maxVideoMinutes}m`,
    },
    analyst_guidance: {
      bias_impact: item.scale,
      recommended_action: digestText,
      cooldown_minutes: 0,
      macro_channel: channelInfo,
      cot_positioning: cotInfo,
    },
  };
}
