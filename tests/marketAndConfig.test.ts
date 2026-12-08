import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_ALERT_CONFIG,
  evaluateMacroSnapshot,
  validateAlertConfig,
} from '../src/engine/macroMonitor.ts';
import {
  classifyMacroChannel,
  evaluateCotPositioning,
} from '../src/engine/channelAndCot.ts';
import {
  buildDigestWebhookPayload,
  filterVideosByMaxDuration,
  LIVE_AND_SHORT_GOLD_VIDEOS,
  renderDigestText,
} from '../src/engine/minibotDigest.ts';
import {
  evaluateMonthlyNews,
  getActiveMonthChecklist,
  RECURRING_MONTHLY_CATALYSTS,
} from '../src/engine/monthlyCycle.ts';
import {
  getNavigatorData,
  renderNavigatorPanel,
} from '../src/engine/navigatorPanel.ts';
import { parseFredCsv } from '../src/server/fredAdapter.ts';
import {
  computeDfii10Stats,
  computeXauWindowStats,
  formatDfii10Csv,
  formatResearchPacketJson,
  formatWeeklyLogMarkdown,
  isDefaultCotBaseline,
} from '../src/engine/researchMetrics.ts';
import {
  computeFedProbabilitiesFromRates,
  fetchDxyQuote,
  fetchXauUsdQuote,
} from '../src/server/marketFeeds.ts';
import { classifyDomainArticle, parseRssItems } from '../src/server/newsFeeds.ts';
import type { MacroSnapshot, MonitorDashboardState } from '../src/types/macro.ts';

test('validateAlertConfig accepts valid thresholds and rejects invalid bounds', () => {
  const valid = validateAlertConfig({
    ...DEFAULT_ALERT_CONFIG,
    dxy_upper_break: 105.5,
    xau_default_support: 3610.0,
    default_cooldown_minutes: 45,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.config.dxy_upper_break, 105.5);
    assert.equal(valid.config.xau_default_support, 3610.0);
    assert.equal(valid.config.default_cooldown_minutes, 45);
  }

  const badDxy = validateAlertConfig({
    ...DEFAULT_ALERT_CONFIG,
    dxy_lower_break: 106.0,
    dxy_upper_break: 105.0,
  });
  assert.equal(badDxy.ok, false);

  const badXau = validateAlertConfig({
    ...DEFAULT_ALERT_CONFIG,
    xau_default_support: 3800.0,
    xau_default_resistance: 3700.0,
  });
  assert.equal(badXau.ok, false);

  const badPct = validateAlertConfig({
    ...DEFAULT_ALERT_CONFIG,
    fed_50bps_tail_trigger_pct: 120,
  });
  assert.equal(badPct.ok, false);
});

test('evaluateMacroSnapshot scopes cooldown keys by rule and bias direction', () => {
  const snapshot: MacroSnapshot = {
    timestamp: '2026-12-06T00:00:00.000Z',
    dfii10_pct: 3.02,
    dfii10_prev_pct: 2.89,
    dfii10_move_bps: 13.0,
    dfii10_observation_date: '2026-12-06',
    dxy: 105.25,
    fed_25bps_prob_pct: 76.0,
    fed_25bps_prev_prob_pct: 91.0,
    fed_50bps_tail_pct: 18.0,
    xauusd_spot: 3560.0,
    xauusd_support: 3630.0,
    xauusd_resistance: 3712.0,
    event_name: 'CPI Surprise',
    event_surprise_z: 0.45,
    is_fallback: false,
    stale_feeds: [],
    feeds: [],
  };

  const alerts = evaluateMacroSnapshot(snapshot, DEFAULT_ALERT_CONFIG);
  const codes = alerts.map((a) => a.cooldown_key);
  assert.ok(codes.includes('REAL_YIELD_MOVE:BEARISH_GOLD'));
  assert.ok(codes.includes('REAL_YIELD_HIGH_LEVEL:BEARISH_GOLD'));
  assert.ok(codes.includes('DXY_UPPER_BREAK:BEARISH_GOLD'));
  assert.ok(codes.includes('XAU_SUPPORT_TEST:BEARISH_GOLD'));
  assert.ok(codes.includes('FED_PROB_SHIFT:DOVISH'));
  assert.ok(codes.includes('FED_50BPS_TAIL:HAWKISH'));
  assert.ok(codes.includes('MACRO_EVENT_SURPRISE:HAWKISH'));
});

test('parseFredCsv skips missing dot rows and parses valid numbers', () => {
  const csv = ['DATE,DFII10', '2026-12-02,2.93', '2026-12-03,.', '2026-12-04,2.89'].join('\n');
  const points = parseFredCsv(csv);
  assert.equal(points.length, 2);
  assert.equal(points[0].value, 2.93);
  assert.equal(points[1].value, 2.89);
});

test('fetchDxyQuote and fetchXauUsdQuote parse live JSON/text and fall back cleanly', async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ status: 'ok', data: { dxy: 104.92 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    const dxyLive = await fetchDxyQuote({
      fallbackDxy: 104.0,
      feedUrl: 'https://feed.example/dxy',
      apiKey: 'secret-token',
    });
    assert.equal(dxyLive.isFallback, false);
    assert.equal(dxyLive.price, 104.92);

    globalThis.fetch = (async () =>
      new Response('3653.45\n', { status: 200 })) as typeof fetch;

    const xauLive = await fetchXauUsdQuote({
      fallbackXau: 3600.0,
      feedUrl: 'https://feed.example/xau',
    });
    assert.equal(xauLive.isFallback, false);
    assert.equal(xauLive.price, 3653.45);

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ price: 12.5 }), { status: 200 })) as typeof fetch;

    const dxyOutOfRange = await fetchDxyQuote({
      fallbackDxy: 104.9,
      feedUrl: 'https://feed.example/dxy',
    });
    assert.equal(dxyOutOfRange.isFallback, true);
    assert.equal(dxyOutOfRange.price, 104.9);

    globalThis.fetch = (async () => new Response('Unavailable', { status: 503 })) as typeof fetch;

    const xauError = await fetchXauUsdQuote({
      fallbackXau: 3653.4,
      feedUrl: 'https://feed.example/xau',
    });
    assert.equal(xauError.isFallback, true);
    assert.equal(xauError.price, 3653.4);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('renderDigestText and buildDigestWebhookPayload cover 10y, 5y, and 2026', () => {
  const envStatus = {
    ALERT_WEBHOOK_URL: true,
    ALERT_WEBHOOK_AUTH_TOKEN: false,
    MONITOR_INTERVAL_SECONDS: true,
    FRED_API_KEY: false,
  };

  const out10y = renderDigestText('10y', envStatus);
  assert.ok(out10y.includes('10-Year Window'));
  assert.ok(out10y.includes('8.5 / 10'));
  assert.ok(out10y.includes('ALERT_WEBHOOK_URL'));
  assert.ok(!out10y.split('\n').at(-1)?.includes('FRED_API_KEY'));

  const out5y = renderDigestText('5y', envStatus);
  assert.ok(out5y.includes('7.5 / 10'));

  const out2026 = renderDigestText('2026', envStatus);
  assert.ok(out2026.includes('5.5 / 10'));

  const payload = buildDigestWebhookPayload('2026', out2026, {
    timestamp: '2026-12-06T00:00:00.000Z',
    dfii10_pct: 2.89,
    dfii10_prev_pct: 2.95,
    dfii10_move_bps: -6.0,
    dfii10_observation_date: '2026-12-04',
    dxy: 104.9,
    fed_25bps_prob_pct: 91.0,
    fed_25bps_prev_prob_pct: 91.0,
    fed_50bps_tail_pct: 5.0,
    xauusd_spot: 3653.4,
    xauusd_support: 3630.0,
    xauusd_resistance: 3712.0,
    event_name: 'FOMC',
    event_surprise_z: 0,
    is_fallback: false,
    stale_feeds: [],
    feeds: [],
  });
  assert.equal(payload.rule_id, 'MINIBOT_DIGEST_2026');

  const dryRunOut = renderDigestText('2026', { ALERT_WEBHOOK_URL: false }, {
    timestamp: '2026-12-06T00:00:00.000Z',
    dfii10_pct: 2.95,
    dfii10_prev_pct: 2.91,
    dfii10_move_bps: 4.0,
    dfii10_observation_date: '2026-12-03',
    dxy: 104.95,
    fed_25bps_prob_pct: 90.0,
    fed_25bps_prev_prob_pct: 84.0,
    fed_50bps_tail_pct: 10.0,
    xauusd_spot: 3783.3,
    xauusd_change_pct: 0.33,
    xauusd_support: 3630.0,
    xauusd_resistance: 3712.0,
    event_name: 'FOMC',
    event_surprise_z: 0,
    is_fallback: false,
    stale_feeds: [],
    feeds: [],
  });
  assert.ok(dryRunOut.includes('$3,783.30 (+0.33%)'));
  assert.ok(dryRunOut.includes('Dry-run preview'));
});

test('computeFedProbabilitiesFromRates derives 25/50 bps probabilities from implied move', () => {
  const res = computeFedProbabilitiesFromRates({
    futureRatePct: 4.165,
    prevFutureRatePct: 4.18,
    effrPct: 3.89,
  });
  assert.equal(res.impliedMoveBps, 27.5);
  assert.equal(res.prob50TailPct, 10.0);
  assert.equal(res.prob25Pct, 90.0);
  assert.equal(res.prevProb25Pct, 84.0);
});

test('parseRssItems and classifyDomainArticle keep macro/gold news and reject retail promos', () => {
  const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel>
      <item>
        <title><![CDATA[Jobs report shakes up 2027 Fed rate bets]]></title>
        <link>https://www.thestreet.com/economy/jobs-report-fed-bets</link>
        <pubDate>Sat, 05 Dec 2026 15:47:00 GMT</pubDate>
        <description>Nonfarm payrolls and Treasury yields moved gold prices.</description>
      </item>
      <item>
        <title>Walmart's 18K gold-plated birthstone ring is 48% off</title>
        <link>https://www.thestreet.com/deals/gold-plated-ring</link>
        <pubDate>Sun, 06 Dec 2026 06:00:00 GMT</pubDate>
        <description>Holiday jewelry sale.</description>
      </item>
    </channel></rss>`;

  const parsed = parseRssItems(sampleXml, 'TheStreet', 'thestreet.com');
  assert.equal(parsed.length, 2);

  const macroMatch = classifyDomainArticle(parsed[0].title, parsed[0].summary);
  assert.equal(macroMatch.matched, true);
  assert.ok(macroMatch.subtopics.includes('Fed & Real Yields'));
  assert.ok(macroMatch.subtopics.includes('Inflation & Labor'));

  const retailPromo = classifyDomainArticle(parsed[1].title, parsed[1].summary);
  assert.equal(retailPromo.matched, false);
});

test('filterVideosByMaxDuration filters by duration and live stream flag', () => {
  const all30 = filterVideosByMaxDuration(LIVE_AND_SHORT_GOLD_VIDEOS, 30.0, true);
  assert.equal(all30.length, 7);

  const shortNoLive = filterVideosByMaxDuration(LIVE_AND_SHORT_GOLD_VIDEOS, 5.0, false);
  assert.equal(shortNoLive.length, 3);
  assert.ok(shortNoLive.every((v) => v.duration_minutes !== null && v.duration_minutes <= 5.0));

  assert.throws(() => filterVideosByMaxDuration(LIVE_AND_SHORT_GOLD_VIDEOS, -1));
});

test('classifyMacroChannel identifies RATES_HEADWIND, SAFE_HAVEN_TAILWIND, and MIXED_TUG_OF_WAR', () => {
  const brentHeadwind = classifyMacroChannel({
    prevRealYieldPct: 2.85,
    currRealYieldPct: 2.95,
    prevDxy: 104.5,
    currDxy: 104.6,
    prevBrent: 72.0,
    currBrent: 74.0,
  });
  assert.equal(brentHeadwind.regime, 'RATES_HEADWIND');
  assert.equal(brentHeadwind.gold_bias, 'Bearish Pressure');
  assert.ok(brentHeadwind.summary.includes('rates channel overriding safe-haven bid'));

  const tailwind = classifyMacroChannel({
    prevRealYieldPct: 2.95,
    currRealYieldPct: 2.88,
    prevDxy: 105.2,
    currDxy: 104.8,
  });
  assert.equal(tailwind.regime, 'SAFE_HAVEN_TAILWIND');
  assert.equal(tailwind.gold_bias, 'Bullish Support');

  const mixed = classifyMacroChannel({
    prevRealYieldPct: 2.95,
    currRealYieldPct: 2.89,
    prevDxy: 104.8,
    currDxy: 104.9,
  });
  assert.equal(mixed.regime, 'MIXED_TUG_OF_WAR');
});

test('evaluateCotPositioning evaluates crowded, light, balanced, and invalid inputs', () => {
  const crowded = evaluateCotPositioning({
    managedMoneyLongs: 210000,
    managedMoneyShorts: 45000,
    openInterest: 500000,
  });
  assert.equal(crowded.regime, 'CROWDED_LONG');
  assert.equal(crowded.net_pct_oi, 33);

  const light = evaluateCotPositioning({
    managedMoneyLongs: 142000,
    managedMoneyShorts: 104000,
    openInterest: 510000,
  });
  assert.equal(light.regime, 'LIGHT_OR_SHORT');
  assert.equal(light.risk_profile, 'Upside Squeeze Room');

  assert.throws(() =>
    evaluateCotPositioning({
      managedMoneyLongs: -5,
      managedMoneyShorts: 1000,
      openInterest: 50000,
    })
  );
});

test('evaluateMonthlyNews, getActiveMonthChecklist, and renderDigestText support evergreen monthly cycle', () => {
  const dt = new Date('2026-12-06T12:00:00Z');
  const checklist = getActiveMonthChecklist(dt);
  assert.equal(checklist.active_month, 'December 2026');
  assert.equal(RECURRING_MONTHLY_CATALYSTS.length, 6);

  const dovish = evaluateMonthlyNews({
    eventCategory: 'NFP',
    headline: 'Monthly payrolls missed consensus while wage growth cooled',
    actualVsConsensus: 'weak miss',
    realYieldReactionBps: -6.0,
    dxyReaction: -0.3,
    sourceUrl: 'https://www.bls.gov/',
    asOfUtc: dt,
  });
  assert.equal(dovish.policy_tilt, 'DOVISH_SUPPORT');
  assert.equal(dovish.month_label, 'December 2026');

  const currentDigest = renderDigestText(
    'current',
    { ALERT_WEBHOOK_URL: true },
    undefined,
    {
      activeMonth: 'December 2026',
      monthlyEvents: [dovish],
    }
  );
  assert.ok(currentDigest.includes('Monthly Cycle : December 2026 (6 recurring catalyst tracks active)'));
  assert.ok(currentDigest.includes('Logged Monthly Triggers:'));
  assert.ok(currentDigest.includes('[DOVISH_SUPPORT] Monthly payrolls missed consensus while wage growth cooled'));
});

test('renderNavigatorPanel, getNavigatorData, and withNavigator digest option work cleanly', () => {
  const data = getNavigatorData();
  assert.equal(data.start_steps.length, 4);
  assert.equal(data.indicators.length, 5);
  assert.equal(data.analysis_rules.length, 3);

  const full = renderNavigatorPanel('all');
  assert.ok(full.includes('[1. WHERE TO START]'));
  assert.ok(full.includes('[2. HOW TO READ THE INDICATORS]'));
  assert.ok(full.includes('[3. HOW TO READ THE ANALYSIS]'));

  const withNavDigest = renderDigestText(
    'current',
    { ALERT_WEBHOOK_URL: false },
    undefined,
    { withNavigator: true }
  );
  assert.ok(withNavDigest.includes('[1. WHERE TO START]'));
  assert.ok(!withNavDigest.includes('[2. HOW TO READ THE INDICATORS]'));
});

test('researchMetrics computes empirical DFII10 & XAU stats and formats CSV/JSON/Markdown exports cleanly', () => {
  const emptyStats = computeDfii10Stats([]);
  assert.equal(emptyStats.count, 0);
  assert.equal(emptyStats.latestZScore, null);

  const singleStats = computeDfii10Stats([{ date: '2026-12-01', value: 2.9 }]);
  assert.equal(singleStats.count, 1);
  assert.equal(singleStats.stdDevBps, 0);
  assert.equal(singleStats.latestZScore, 0);
  assert.equal(singleStats.percentileRank, 100);

  const seriesStats = computeDfii10Stats([
    { date: '2026-12-01', value: 2.8 },
    { date: '2026-12-02', value: 2.9 },
    { date: '2026-12-03', value: 3.0 },
  ]);
  assert.equal(seriesStats.count, 3);
  assert.equal(seriesStats.meanPct, 2.9);
  assert.equal(seriesStats.minPct, 2.8);
  assert.equal(seriesStats.maxPct, 3.0);
  assert.equal(seriesStats.periodChangeBps, 20.0);
  assert.equal(seriesStats.percentileRank, 100);
  assert.ok((seriesStats.latestZScore ?? 0) > 1.0);

  const xauStats = computeXauWindowStats([
    { timestamp: '2026-12-07T00:00:00Z', price: 3700, high: 3720, low: 3690 },
    { timestamp: '2026-12-07T01:00:00Z', price: 3737, high: 3750, low: 3700 },
    { timestamp: '2026-12-07T02:00:00Z', price: 3700, high: 3740, low: 3685 },
  ]);
  assert.equal(xauStats.barCount, 3);
  assert.equal(xauStats.windowReturnPct, 0);
  assert.equal(xauStats.sessionHigh, 3750);
  assert.equal(xauStats.sessionLow, 3685);
  assert.ok(xauStats.highLowRangePct > 1.7);
  assert.ok(xauStats.realizedBarVolPct > 0.9);

  assert.equal(
    isDefaultCotBaseline(
      evaluateCotPositioning({
        managedMoneyLongs: 142000,
        managedMoneyShorts: 104000,
        openInterest: 510000,
      })
    ),
    true
  );
  assert.equal(
    isDefaultCotBaseline(
      evaluateCotPositioning({
        managedMoneyLongs: 190000,
        managedMoneyShorts: 60000,
        openInterest: 510000,
      })
    ),
    false
  );

  const csv = formatDfii10Csv([{ date: '2026-12-03', value: 2.95 }]);
  assert.equal(csv, 'date,dfii10_pct\n2026-12-03,2.95');

  const md = formatWeeklyLogMarkdown({
    weekOf: '2026-12-08',
    sundayChecked: true,
    sundayNotes: 'XAU $3,794',
    fedChecked: false,
    fedNotes: '',
    dailyChecked: false,
    dailyNotes: '',
    reactionChecked: false,
    reactionNotes: '',
    fridayChecked: false,
    fridayNotes: '',
    verdict: 'Range-Bound',
    thesis: 'Watching DFII10 at 2.95%',
  });
  assert.ok(md.includes('# MARC Gold Weekly Macro Research Log — Week of 2026-12-08'));
  assert.ok(md.includes('[x] **Sunday Baseline:** XAU $3,794'));
  assert.ok(md.includes('https://fred.stlouisfed.org/series/DFII10'));

  const mockState: MonitorDashboardState = {
    snapshot: {
      timestamp: '2026-12-08T00:00:00.000Z',
      dfii10_pct: 2.95,
      dfii10_prev_pct: 2.89,
      dfii10_move_bps: 6.0,
      dfii10_observation_date: '2026-12-03',
      dxy: 104.9,
      fed_25bps_prob_pct: 91.0,
      fed_25bps_prev_prob_pct: 90.0,
      fed_50bps_tail_pct: 5.0,
      xauusd_spot: 3794.0,
      xauusd_support: 3630.0,
      xauusd_resistance: 3820.0,
      event_name: 'FOMC',
      event_surprise_z: 0,
      is_fallback: false,
      stale_feeds: [],
      feeds: [],
    },
    dfii10_series: [{ date: '2026-12-03', value: 2.95 }],
    config: DEFAULT_ALERT_CONFIG,
    config_sources: Object.fromEntries(
      Object.keys(DEFAULT_ALERT_CONFIG).map((k) => [k, 'default'])
    ) as MonitorDashboardState['config_sources'],
    alerts: [],
    cooldowns: {},
    run_logs: [],
    scheduler: {
      running: false,
      interval_seconds: 300,
      last_run_at: null,
      next_run_at: null,
      lock_active: false,
      webhook_configured: false,
      webhook_url_masked: 'Not configured',
      webhook_auth_configured: false,
      dxy_feed_configured: false,
      xau_feed_configured: false,
      fred_key_configured: false,
      market_key_configured: false,
    },
  };
  const packet = JSON.parse(formatResearchPacketJson(mockState));
  assert.equal(packet.schema, 'marc-gold-research-packet-v1');
  assert.equal(packet.dfii10_statistics.count, 1);
  assert.ok(Array.isArray(packet.primary_sources) && packet.primary_sources.length >= 4);
});






