import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '../src/App.tsx';
import { AlertsView } from '../src/components/AlertsView.tsx';
import { DailyArticlesView } from '../src/components/DailyArticlesView.tsx';
import { GmailDeliveryModal } from '../src/components/GmailDeliveryModal.tsx';
import { LiveXauChart } from '../src/components/LiveXauChart.tsx';
import { MinibotView } from '../src/components/MinibotView.tsx';
import { MonitorView } from '../src/components/MonitorView.tsx';
import { NavigatorView } from '../src/components/NavigatorView.tsx';
import { PlaybookView } from '../src/components/PlaybookView.tsx';
import { RightGuidanceDock } from '../src/components/RightGuidanceDock.tsx';
import { RunnerView } from '../src/components/RunnerView.tsx';
import { SidebarNav } from '../src/components/SidebarNav.tsx';
import { ThresholdsView } from '../src/components/ThresholdsView.tsx';
import { TopBar } from '../src/components/TopBar.tsx';
import { TopNotificationBell } from '../src/components/TopNotificationBell.tsx';
import { DEFAULT_ALERT_CONFIG, evaluateMacroSnapshot } from '../src/engine/macroMonitor.ts';
import {
  buildFallbackXauChart,
  normalizeXauChartSeriesFromYahoo,
} from '../src/server/marketFeeds.ts';
import { parseRssItems } from '../src/server/newsFeeds.ts';
import type { ConfigSource, MacroAlert, MacroSnapshot, MonitorDashboardState } from '../src/types/macro.ts';

function buildFixtureState(): MonitorDashboardState {
  const snapshot: MacroSnapshot = {
    timestamp: '2026-12-07T02:00:00.000Z',
    dfii10_pct: 2.95,
    dfii10_prev_pct: 2.89,
    dfii10_move_bps: 6.0,
    dfii10_observation_date: '2026-12-03',
    dxy: 104.9,
    dxy_prev: 104.7,
    fed_25bps_prob_pct: 91.0,
    fed_25bps_prev_prob_pct: 90.0,
    fed_50bps_tail_pct: 5.0,
    xauusd_spot: 3794.0,
    xauusd_support: 3630.0,
    xauusd_resistance: 3820.0,
    event_name: 'FOMC & CPI Watch',
    event_surprise_z: 0.1,
    is_fallback: false,
    stale_feeds: [],
    feeds: [
      {
        key: 'dfii10',
        label: '10Y TIPS Real Yield (DFII10)',
        adapter: 'FRED CSV',
        status: 'live',
        is_fallback: false,
        last_updated: '2026-12-07T02:00:00.000Z',
        note: 'Verified FRED observation',
      },
      {
        key: 'dxy',
        label: 'US Dollar Index (DXY)',
        adapter: 'Yahoo DX-Y.NYB',
        status: 'live',
        is_fallback: false,
        last_updated: '2026-12-07T02:00:00.000Z',
        note: 'Verified DXY spot',
      },
      {
        key: 'xauusd',
        label: 'XAU/USD Spot',
        adapter: 'Yahoo GC=F',
        status: 'live',
        is_fallback: false,
        last_updated: '2026-12-07T02:00:00.000Z',
        note: 'Verified gold quote',
      },
    ],
  };

  const alerts: MacroAlert[] = evaluateMacroSnapshot(snapshot, DEFAULT_ALERT_CONFIG).map(
    (cand, idx) => ({
      ...cand,
      id: `alert-${idx + 1}`,
      cooldown_suppressed: false,
      cooldown_remaining_seconds: 0,
      webhook_status: 'dry_run',
      webhook_attempts: 0,
      webhook_detail: 'Dry-run evaluation',
    })
  );
  const config_sources = Object.fromEntries(
    Object.keys(DEFAULT_ALERT_CONFIG).map((k) => [k, 'default'])
  ) as Record<keyof typeof DEFAULT_ALERT_CONFIG, ConfigSource>;

  return {
    snapshot,
    config: DEFAULT_ALERT_CONFIG,
    config_sources,
    dfii10_series: [
      { date: '2026-12-01', value: 2.86 },
      { date: '2026-12-02', value: 2.89 },
      { date: '2026-12-03', value: 2.95 },
    ],
    alerts,
    cooldowns: {},
    run_logs: [
      {
        id: 'run-1',
        timestamp: '2026-12-07T02:00:00.000Z',
        mode: 'once',
        dfii10_status: 'live',
        is_fallback: false,
        alerts_emitted: alerts.length,
        alerts_suppressed: 0,
        duration_ms: 42,
        summary: 'Live cycle completed cleanly.',
      },
    ],
    scheduler: {
      running: false,
      interval_seconds: 300,
      last_run_at: '2026-12-07T02:00:00.000Z',
      next_run_at: null,
      lock_active: false,
      webhook_configured: false,
      webhook_url_masked: 'Not configured',
      webhook_auth_configured: false,
      dxy_feed_configured: false,
      xau_feed_configured: false,
      market_key_configured: false,
      fred_key_configured: false,
      auto_post_daily_articles: false,
    },
  };
}

test('Tier 1 & 5: DESIGN.md tokens stay aligned with src/index.css and index.html', () => {
  const designDoc = fs.readFileSync(path.resolve('DESIGN.md'), 'utf8');
  const css = fs.readFileSync(path.resolve('src/index.css'), 'utf8');
  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');

  for (const token of ['#f8fafc', '#ffffff', '#0f172a', '#b45309', '#e2e8f0']) {
    assert.ok(designDoc.includes(token), `DESIGN.md must anchor ${token}`);
    assert.ok(css.includes(token), `src/index.css must define ${token}`);
  }
  assert.ok(html.includes('Plus+Jakarta+Sans') && html.includes('Public+Sans') && html.includes('JetBrains+Mono'));
  assert.ok(html.includes('MARC Gold'));
});

test('Tier 3: Mobile SidebarNav drawer and TopBar trigger meet drawer & 44px touch invariants', () => {
  const topBarHtml = renderToStaticMarkup(
    React.createElement(TopBar, {
      activeSection: 'monitor',
      lastRunAt: '2026-12-07T02:00:00.000Z',
      isRunning: false,
      mobileNavOpen: true,
      onRunCheck: () => {},
      onOpenMobileNav: () => {},
    })
  );

  assert.match(topBarHtml, /aria-controls="mobile-sidebar-drawer"/);
  assert.match(topBarHtml, /aria-expanded="true"/);
  assert.match(topBarHtml, /min-h-\[44px\] min-w-\[44px\]/);
  assert.match(topBarHtml, /sticky top-0/);

  const sidebarClosedHtml = renderToStaticMarkup(
    React.createElement(SidebarNav, {
      activeSection: 'monitor',
      onSelect: () => {},
      alertCount: 2,
      mobileOpen: false,
      onCloseMobile: () => {},
    })
  );
  assert.doesNotMatch(sidebarClosedHtml, /id="mobile-sidebar-drawer"/);

  const sidebarOpenHtml = renderToStaticMarkup(
    React.createElement(SidebarNav, {
      activeSection: 'articles',
      onSelect: () => {},
      alertCount: 3,
      mobileOpen: true,
      onCloseMobile: () => {},
    })
  );
  assert.match(sidebarOpenHtml, /id="mobile-sidebar-drawer"/);
  assert.match(sidebarOpenHtml, /role="dialog"/);
  assert.match(sidebarOpenHtml, /aria-modal="true"/);
  assert.match(sidebarOpenHtml, /touch-pan-y/);
  assert.match(sidebarOpenHtml, /Swipe left or tap outside to dismiss/);
});

test('Tier 3 & 4: RightGuidanceDock opens across mobile & desktop without hidden ancestor', () => {
  const state = buildFixtureState();
  const dockHtml = renderToStaticMarkup(
    React.createElement(RightGuidanceDock, {
      open: true,
      onToggleOpen: () => {},
      activeSection: 'articles',
      onNavigate: () => {},
      snapshot: state.snapshot,
      alerts: state.alerts,
      monthlyCycle: state.monthly_cycle,
    })
  );

  // Outer wrapper must not start with "hidden lg:flex" (which breaks mobile Desk Guide CTA)
  assert.match(dockHtml, /^<div class="flex shrink-0/);
  assert.match(dockHtml, /role="dialog"/);
  assert.match(dockHtml, /Desk Guide/);
  assert.match(dockHtml, /<nav aria-label="Quick desk utilities" class="hidden lg:flex/);
});

test('Tier 4: All views render domain copy cleanly with zero Lorem Ipsum, zero exposed raw dumps by default, and proper landmarks', async () => {
  const state = buildFixtureState();

  const appHtml = renderToStaticMarkup(React.createElement(App));
  assert.match(appHtml, /href="#main-content"/);
  assert.match(appHtml, /<main id="main-content"/);
  assert.match(appHtml, /overflow-x-hidden/);

  const monitorHtml = renderToStaticMarkup(
    React.createElement(MonitorView, {
      state,
      isRunning: false,
      onEvaluateCustom: async () => {},
      onResetRun: async () => {},
      onNavigateToAlerts: () => {},
    })
  );
  assert.match(monitorHtml, /sm:border-r xl:border-b-0/);

  const modalHtml = renderToStaticMarkup(
    React.createElement(GmailDeliveryModal, {
      draft: {
        to: 'desk@example.com',
        subject: 'MARC Gold Check',
        body: 'Digest body',
        contextLabel: 'Test',
      },
      gmailUser: null,
      hasToken: false,
      onGoogleSignIn: async () => {},
      onSignOut: async () => {},
      onConfirmSend: async () => ({ ok: true, detail: 'sent' }),
      onClose: () => {},
    })
  );
  assert.match(modalHtml, /max-h-\[90vh\] overflow-y-auto/);
  assert.match(modalHtml, /min-h-\[44px\] min-w-\[44px\]/);

  const bellSource = fs.readFileSync(path.resolve('src/components/TopNotificationBell.tsx'), 'utf8');
  assert.match(bellSource, /inset-x-3/);
  assert.match(bellSource, /min-h-\[44px\] min-w-\[44px\]/);

  const viewsHtml = [
    monitorHtml,
    renderToStaticMarkup(
      React.createElement(NavigatorView, {
        onNavigate: () => {},
      })
    ),
    renderToStaticMarkup(
      React.createElement(DailyArticlesView, {
        scheduler: state.scheduler,
        snapshot: state.snapshot,
        onEmailDailyDigest: () => {},
        onToggleAutoPost: async () => {},
        onOpenGuidance: () => {},
      })
    ),
    renderToStaticMarkup(
      React.createElement(MinibotView, {
        scheduler: state.scheduler,
        snapshot: state.snapshot,
        onPostDigest: async () => ({ ok: true, mode: 'dry_run', detail: 'ok' }),
        onEmailDigest: () => {},
      })
    ),
    renderToStaticMarkup(
      React.createElement(AlertsView, {
        alerts: state.alerts,
        scheduler: state.scheduler,
        defaultCooldownMinutes: 30,
        onTestWebhook: async () => ({ ok: true, mode: 'dry_run', detail: 'ok' }),
        onClearAlerts: async () => {},
        onEmailAlert: () => {},
      })
    ),
    renderToStaticMarkup(
      React.createElement(ThresholdsView, {
        config: state.config,
        sources: state.config_sources,
        scheduler: state.scheduler,
        onSaveConfig: async () => ({ ok: true }),
        onResetConfig: async () => {},
      })
    ),
    renderToStaticMarkup(
      React.createElement(PlaybookView, {
        onSimulateScenario: async () => {},
      })
    ),
    renderToStaticMarkup(
      React.createElement(RunnerView, {
        scheduler: state.scheduler,
        runLogs: state.run_logs,
        isRunning: false,
        onRunOnce: async () => {},
        onToggleScheduler: async () => {},
      })
    ),
    modalHtml,
    renderToStaticMarkup(
      React.createElement(TopNotificationBell, {
        refreshKey: null,
      })
    ),
  ];

  const combined = viewsHtml.join('\n');
  assert.doesNotMatch(combined, /lorem ipsum/i);
  assert.match(combined, /10Y TIPS Real Yield \(DFII10\)/);
  assert.match(combined, /US Dollar Index \(DXY\)/);
  assert.match(combined, /XAU\/USD/);

  // AlertsView & MinibotView & NavigatorView conceal raw CLI/JSON behind explicit toggle buttons by default
  assert.match(combined, /Inspect Webhook JSON Payload/);
  assert.match(combined, /Inspect CLI Digest Preview/);
  assert.match(combined, /Inspect CLI Text/);
  assert.doesNotMatch(combined, /<pre class="[^"]*">[^<]*"cooldown_key"/);

  // Every <img> tag includes a non-empty alt attribute
  const imgTags = combined.match(/<img\b[^>]*>/g) ?? [];
  assert.ok(imgTags.length >= 1, 'Expected visual gold bullion assets in views');
  for (const tag of imgTags) {
    assert.match(tag, /alt="[^"]+"/);
  }
});

test('Data-Source Status stacks Adapter and Notes under Feed with 3 responsive headers', () => {
  const state = buildFixtureState();
  const html = renderToStaticMarkup(
    React.createElement(MonitorView, {
      state,
      isRunning: false,
      onEvaluateCustom: async () => {},
      onResetRun: async () => {},
      onNavigateToAlerts: () => {},
    })
  );

  assert.match(html, /<th[^>]*>Feed<\/th>/);
  assert.match(html, /<th[^>]*>Integrity Status<\/th>/);
  assert.match(html, /<th[^>]*>Observation \/ Updated<\/th>/);
  assert.doesNotMatch(html, /<th[^>]*>Adapter<\/th>/);
  assert.doesNotMatch(html, /<th[^>]*>Notes<\/th>/);
  assert.match(html, /FRED CSV/);
  assert.match(html, /Verified FRED observation/);
});

test('Alert evaluations decouple TRIGGERED/BELOW THRESHOLD from Webhook status and deduplicate within 30m cooldown', () => {
  const state = buildFixtureState();
  const baseAlert = state.alerts[0];
  assert.ok(baseAlert, 'Fixture should produce at least one alert');

  const duplicateOlderAlert: MacroAlert = {
    ...baseAlert,
    id: 'duplicate-older-1',
    timestamp: new Date(new Date(baseAlert.timestamp).getTime() - 15 * 60 * 1000).toISOString(),
    webhook_status: 'failed',
    webhook_detail: 'HTTP 401',
  };
  const failedButTriggeredLatest: MacroAlert = {
    ...baseAlert,
    id: 'latest-failed-webhook-1',
    webhook_status: 'failed',
    webhook_detail: 'HTTP 401',
  };

  // Also test a rule whose metric is now below threshold against current snapshot/config
  const staleThresholdAlert: MacroAlert = {
    ...baseAlert,
    id: 'below-threshold-1',
    code: 'DXY_UPPER_BREAK',
    bias_direction: 'BEARISH_GOLD',
    cooldown_key: 'DXY_UPPER_BREAK:BEARISH_GOLD',
    title: 'DXY broke upper boundary (105.20)',
    metric_label: 'DXY Spot',
    metric_value: '105.20',
    threshold_value: '>= 105.00',
    webhook_status: 'dry_run',
  };

  const customState: MonitorDashboardState = {
    ...state,
    alerts: [failedButTriggeredLatest, duplicateOlderAlert, staleThresholdAlert],
  };

  const monitorHtml = renderToStaticMarkup(
    React.createElement(MonitorView, {
      state: customState,
      isRunning: false,
      onEvaluateCustom: async () => {},
      onResetRun: async () => {},
      onNavigateToAlerts: () => {},
    })
  );

  assert.match(monitorHtml, />TRIGGERED<\/span>/);
  assert.match(monitorHtml, />BELOW THRESHOLD<\/span>/);
  assert.match(monitorHtml, />Webhook: Failed<\/span>/);
  assert.match(monitorHtml, />Webhook: Dry Run<\/span>/);
  assert.match(monitorHtml, /break-all/);
  assert.match(monitorHtml, /justify-start sm:justify-end/);
  assert.doesNotMatch(monitorHtml, /· failed<\/span>/);

  // Deduplication prevents back-to-back duplicate entries for the same cooldown_key
  const triggeredOccurrences = monitorHtml.match(
    new RegExp(failedButTriggeredLatest.cooldown_key, 'g')
  );
  assert.equal(triggeredOccurrences?.length, 1);

  // Resolved DATA_FEED_STALE does not show in MonitorView Recent Alert Evaluations when feeds are verified
  const resolvedStaleState: MonitorDashboardState = {
    ...customState,
    snapshot: { ...customState.snapshot, is_fallback: false },
    alerts: [
      {
        ...baseAlert,
        id: 'stale-resolved-1',
        tier: 4,
        code: 'DATA_FEED_STALE',
        bias_direction: 'NEUTRAL',
        cooldown_key: 'DATA_FEED_STALE:NEUTRAL',
        title: 'Unverified / Stale Data Feed (DATA_FEED_STALE)',
        metric_label: 'Feed Integrity',
        metric_value: '2 stale feed(s)',
        threshold_value: '0 fallback feeds',
      },
      ...customState.alerts,
    ],
  };
  const resolvedMonitorHtml = renderToStaticMarkup(
    React.createElement(MonitorView, {
      state: resolvedStaleState,
      isRunning: false,
      onEvaluateCustom: async () => {},
      onResetRun: async () => {},
      onNavigateToAlerts: () => {},
    })
  );
  assert.doesNotMatch(resolvedMonitorHtml, /DATA_FEED_STALE:NEUTRAL/);

  const alertsHtml = renderToStaticMarkup(
    React.createElement(AlertsView, {
      alerts: customState.alerts,
      scheduler: customState.scheduler,
      defaultCooldownMinutes: 30,
      snapshot: customState.snapshot,
      config: customState.config,
      onTestWebhook: async () => ({ ok: true, mode: 'dry_run', detail: 'ok' }),
      onClearAlerts: async () => {},
      onEmailAlert: () => {},
    })
  );
  assert.match(alertsHtml, />TRIGGERED<\/span>/);
  assert.match(alertsHtml, />Webhook: Failed<\/span>/);
});

test('Market Snapshot Evaluator groups all 15 exact input IDs under 3 subheaders', () => {
  const state = buildFixtureState();
  const html = renderToStaticMarkup(
    React.createElement(MonitorView, {
      state,
      isRunning: false,
      onEvaluateCustom: async () => {},
      onResetRun: async () => {},
      onNavigateToAlerts: () => {},
    })
  );

  assert.match(html, /Rates &amp; Fed Policy/);
  assert.match(html, /Spot &amp; DXY Levels/);
  assert.match(html, /CFTC COT Positioning/);

  const expectedIds = [
    'eval-dfii10',
    'eval-dfii10-prev',
    'eval-fed25',
    'eval-fed25-prev',
    'eval-fed50',
    'eval-surprise',
    'eval-xau',
    'eval-xau-sup',
    'eval-xau-res',
    'eval-dxy',
    'eval-dxy-prev',
    'eval-event-name',
    'eval-mm-longs',
    'eval-mm-shorts',
    'eval-open-interest',
  ];
  for (const id of expectedIds) {
    assert.ok(html.includes(`id="${id}"`), `Missing evaluator input id="${id}"`);
  }
  assert.match(html, /Test \+14 bps Yield Shock/);
  assert.match(html, /Test DXY Upper Break/);
  assert.match(html, /Test Gold Support/);
  assert.match(html, /Reset to Feeds/);
  assert.match(html, /Evaluate Snapshot/);
});

test('Console hygiene & webhook safety: favicon data URI, lazy Firebase Auth, and webpage URL rejection', () => {
  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  const appSource = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const authSource = fs.readFileSync(path.resolve('src/lib/gmailAuth.ts'), 'utf8');
  const serverSource = fs.readFileSync(path.resolve('server.ts'), 'utf8');

  assert.match(html, /<link[^>]*rel="icon"[^>]*data:image\/svg\+xml/);
  assert.match(appSource, /if \(!emailDraft\) return;\s*const unsubscribe = initGmailAuth\(/);
  assert.match(authSource, /function getLazyFirebaseAuth\(/);
  assert.match(serverSource, /isMisconfiguredWebpageUrl/);
  assert.match(serverSource, /WEBHOOK_CONFIG_FILE/);
  assert.match(serverSource, /\/api\/webhook\/save/);
  assert.match(serverSource, /rawEnvDiscordUrl/);
});

test('Live news feed parser extracts RSS media images and DailyArticlesView aligns thumbnails with live feeds', () => {
  const sampleXml = `
    <rss><channel>
      <item>
        <title>Gold rallies above $3,800 ahead of FOMC</title>
        <link>https://finance.yahoo.com/news/gold-fomc-test.html</link>
        <description>Spot gold climbed as real yields eased.</description>
        <media:content url="https://s.yimg.com/uu/api/res/1.2/gold-live.jpg" medium="image" />
        <pubDate>Mon, 07 Dec 2026 12:00:00 GMT</pubDate>
      </item>
      <item>
        <title>Tracking pixel should be ignored</title>
        <link>https://finance.yahoo.com/news/pixel-test.html</link>
        <description>&lt;img src="https://ads.example.com/1x1-pixel.gif" /&gt;Summary text</description>
      </item>
    </channel></rss>
  `;
  const parsed = parseRssItems(sampleXml, 'Yahoo Finance', 'finance.yahoo.com');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].image_url, 'https://s.yimg.com/uu/api/res/1.2/gold-live.jpg');
  assert.equal(parsed[1].image_url, undefined);

  const viewSource = fs.readFileSync(path.resolve('src/components/DailyArticlesView.tsx'), 'utf8');
  assert.match(viewSource, /buildLiveSparklinePath/);
  assert.match(viewSource, /article\.image_url/);
  assert.match(viewSource, /<LiveXauChart/);
  assert.doesNotMatch(viewSource, /M0 48 L24 44 L48 49/);
});

test('LiveXauChart renders timeframes, spot/delta readout, and news-to-price follow-along context cleanly', () => {
  const state = buildFixtureState();
  const sampleYahooPayload = JSON.stringify({
    chart: {
      result: [
        {
          meta: {
            regularMarketPrice: 3794.0,
            regularMarketTime: 1796608800,
          },
          timestamp: [
            1796587200, // 00:00 bucket
            1796590800, // 01:00 bucket
            1796601600, // 04:00 bucket
            1796605200, // 05:00 bucket
          ],
          indicators: {
            quote: [
              {
                open: [3769.0, 3770.5, 3777.0, 3785.0],
                close: [3770.5, 3776.25, 3785.0, 3794.0],
                high: [3775.0, 3779.0, 3788.0, 3796.5],
                low: [3768.0, 3772.0, 3780.0, 3789.0],
              },
            ],
          },
        },
      ],
    },
  });

  const normalized4h = normalizeXauChartSeriesFromYahoo(sampleYahooPayload, '4H', 'GC=F');
  assert.equal(normalized4h.points.length, 2);
  assert.equal(normalized4h.points[0].open, 3769.0);
  assert.equal(normalized4h.points[1].open, 3777.0);
  assert.equal(normalized4h.spot, 3794.0);
  assert.equal(normalized4h.prevClose, 3776.25);
  assert.equal(normalized4h.delta, 17.75);

  const fallback = buildFallbackXauChart({
    timeframe: '15m',
    fallbackSpot: 3780.5,
    support: 3630,
    resistance: 3820,
    reason: 'Simulated offline fallback',
  });
  assert.equal(fallback.is_fallback, true);
  assert.equal(fallback.points.length, 12);

  const chartHtml = renderToStaticMarkup(
    React.createElement(LiveXauChart, {
      snapshot: state.snapshot,
      wireFetchedAt: '2026-12-07T02:00:00.000Z',
      articles: [
        {
          id: 'art-1',
          publisher: 'Yahoo Finance',
          domain: 'finance.yahoo.com',
          title: 'Gold holds near $3,794 ahead of FOMC decision',
          url: 'https://finance.yahoo.com/news/gold-fomc.html',
          summary: 'Spot gold held steady as real yields paused.',
          published_at: '2026-12-07T01:45:00.000Z',
          subtopics: ['Gold & Bullion'],
          relevance_score: 0.9,
          posted_to_webhook: false,
          posted_at: null,
        },
      ],
      initialChartData: {
        ok: true,
        symbol: 'GC=F',
        timeframe: '1H',
        spot: 3794.0,
        prev_close: 3770.5,
        delta: 23.5,
        delta_pct: 0.62,
        support: 3630,
        resistance: 3820,
        is_fallback: false,
        fetched_at: '2026-12-07T02:00:00.000Z',
        note: 'Live Yahoo Finance GC=F (1H · 4 bars)',
        points: normalized4h.points,
      },
    })
  );

  assert.match(chartHtml, /Live XAU\/USD Chart \(GC=F\)/);
  assert.match(chartHtml, /Live GC=F/);
  assert.match(chartHtml, /animate-ping/);
  assert.match(chartHtml, /Next poll \d+s/);
  assert.match(chartHtml, /aria-pressed="true"[^>]*>Area<\/button>/);
  assert.match(chartHtml, /aria-pressed="false"[^>]*>Candles<\/button>/);
  assert.match(chartHtml, /aria-pressed="true"[^>]*>1H<\/button>/);
  for (const tf of ['15m', '1H', '4H', '1D']) {
    assert.ok(chartHtml.includes(`>${tf}</button>`), `Missing timeframe button ${tf}`);
  }
  assert.match(chartHtml, /Hi \$3796\.50/);
  assert.match(chartHtml, /Lo \$3768\.00/);
  assert.match(chartHtml, /aria-live="polite"/);
  assert.match(chartHtml, /3,794\.00/);
  assert.match(chartHtml, /Wire Sync:/);
  assert.match(chartHtml, /Gold holds near \$3,794 ahead of FOMC decision/);
  assert.match(chartHtml, /Bar σ/);
});

test('Economist research upgrades: Dfii10Chart statistics, COT provenance, methodology guide, and Playbook live sync + sources', () => {
  const state = buildFixtureState();
  const monitorHtml = renderToStaticMarkup(
    React.createElement(MonitorView, {
      state,
      isRunning: false,
      onEvaluateCustom: async () => {},
      onResetRun: async () => {},
      onNavigateToAlerts: () => {},
    })
  );

  assert.match(monitorHtml, /DFII10 window statistical distribution/);
  assert.match(monitorHtml, /Window n=3 · Mean 2\.90%/);
  assert.match(monitorHtml, /\(Baseline Input — Manual Update\)/);
  assert.match(monitorHtml, /Economic Transmission &amp; Methodology Reference/);
  assert.match(monitorHtml, /Export DFII10 CSV/);
  assert.match(monitorHtml, /Export Research JSON/);

  const playbookLiveHtml = renderToStaticMarkup(
    React.createElement(PlaybookView, {
      snapshot: state.snapshot,
      onSimulateScenario: async () => {},
    })
  );
  assert.match(playbookLiveHtml, /Active Observation Date/);
  assert.match(playbookLiveHtml, /2026-12-03/);
  assert.match(playbookLiveHtml, /Export Log \(\.md\)/);
  assert.match(playbookLiveHtml, /Primary Research Sources &amp; Methodological Limits/);
  assert.match(playbookLiveHtml, /https:\/\/fred\.stlouisfed\.org\/series\/DFII10/);
});



