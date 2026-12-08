import { useEffect, useState } from 'react';
import { AlertTriangle, BookOpen, CheckCircle2, Download, Play, RotateCcw } from 'lucide-react';
import { Dfii10Chart } from './Dfii10Chart.tsx';
import { classifyMacroChannel, evaluateCotPositioning } from '../engine/channelAndCot.ts';
import {
  deduplicateAlertsByCooldown,
  getTierLabel,
  getWebhookStatusDisplay,
  isAlertRuleTriggered,
} from '../engine/macroMonitor.ts';
import {
  formatDfii10Csv,
  formatResearchPacketJson,
  isDefaultCotBaseline,
} from '../engine/researchMetrics.ts';
import { triggerTextDownload } from '../lib/downloadFile.ts';
import type {
  AlertTier,
  MonitorDashboardState,
  SnapshotInputOverride,
} from '../types/macro.ts';

interface MonitorViewProps {
  state: MonitorDashboardState;
  isRunning: boolean;
  onEvaluateCustom: (override: SnapshotInputOverride, bypassCooldown: boolean) => Promise<void>;
  onResetRun: () => Promise<void>;
  onNavigateToAlerts: () => void;
}

function tierTextStyle(tier: AlertTier): string {
  switch (tier) {
    case 1:
      return 'text-red-700 font-semibold';
    case 2:
      return 'text-amber-700 font-semibold';
    case 3:
      return 'text-slate-800 font-semibold';
    case 4:
      return 'text-amber-800 font-semibold';
  }
}

export function MonitorView({
  state,
  isRunning,
  onEvaluateCustom,
  onResetRun,
  onNavigateToAlerts,
}: MonitorViewProps) {
  const { snapshot, config, dfii10_series, alerts } = state;

  const [dfii10Pct, setDfii10Pct] = useState(snapshot.dfii10_pct.toString());
  const [dfii10PrevPct, setDfii10PrevPct] = useState(snapshot.dfii10_prev_pct.toString());
  const [dxy, setDxy] = useState(snapshot.dxy.toString());
  const [dxyPrev, setDxyPrev] = useState((snapshot.dxy_prev ?? snapshot.dxy).toString());
  const [fed25, setFed25] = useState(snapshot.fed_25bps_prob_pct.toString());
  const [fed25Prev, setFed25Prev] = useState(snapshot.fed_25bps_prev_prob_pct.toString());
  const [fed50, setFed50] = useState(snapshot.fed_50bps_tail_pct.toString());
  const [xauSpot, setXauSpot] = useState(snapshot.xauusd_spot.toString());
  const [xauSupport, setXauSupport] = useState(snapshot.xauusd_support.toString());
  const [xauResistance, setXauResistance] = useState(snapshot.xauusd_resistance.toString());
  const [mmLongs, setMmLongs] = useState(
    (snapshot.cot_positioning?.managed_money_longs ?? 142000).toString()
  );
  const [mmShorts, setMmShorts] = useState(
    (snapshot.cot_positioning?.managed_money_shorts ?? 104000).toString()
  );
  const [openInterest, setOpenInterest] = useState(
    (snapshot.cot_positioning?.open_interest ?? 510000).toString()
  );
  const [eventName, setEventName] = useState(snapshot.event_name);
  const [eventSurprise, setEventSurprise] = useState(snapshot.event_surprise_z.toString());
  const [markMarketLive, setMarkMarketLive] = useState(false);

  useEffect(() => {
    setDfii10Pct(snapshot.dfii10_pct.toFixed(2));
    setDfii10PrevPct(snapshot.dfii10_prev_pct.toFixed(2));
    setDxy(snapshot.dxy.toFixed(2));
    setDxyPrev((snapshot.dxy_prev ?? snapshot.dxy).toFixed(2));
    setFed25(snapshot.fed_25bps_prob_pct.toFixed(1));
    setFed25Prev(snapshot.fed_25bps_prev_prob_pct.toFixed(1));
    setFed50(snapshot.fed_50bps_tail_pct.toFixed(1));
    setXauSpot(snapshot.xauusd_spot.toFixed(2));
    setXauSupport(snapshot.xauusd_support.toFixed(2));
    setXauResistance(snapshot.xauusd_resistance.toFixed(2));
    if (snapshot.cot_positioning) {
      setMmLongs(snapshot.cot_positioning.managed_money_longs.toString());
      setMmShorts(snapshot.cot_positioning.managed_money_shorts.toString());
      setOpenInterest(snapshot.cot_positioning.open_interest.toString());
    }
    setEventName(snapshot.event_name);
    setEventSurprise(snapshot.event_surprise_z.toFixed(2));
  }, [snapshot]);

  const visibleAlerts = snapshot.is_fallback
    ? alerts
    : alerts.filter((alert) => alert.code !== 'DATA_FEED_STALE');
  const latestAlerts = deduplicateAlertsByCooldown(visibleAlerts, config.default_cooldown_minutes, {
    uniqueKeysOnly: true,
  }).slice(0, 6);
  const fedShift = snapshot.fed_25bps_prob_pct - snapshot.fed_25bps_prev_prob_pct;
  const activeChannel =
    snapshot.macro_channel ??
    classifyMacroChannel({
      prevRealYieldPct: snapshot.dfii10_prev_pct,
      currRealYieldPct: snapshot.dfii10_pct,
      prevDxy: snapshot.dxy_prev ?? snapshot.dxy,
      currDxy: snapshot.dxy,
    });
  const activeCot =
    snapshot.cot_positioning ??
    evaluateCotPositioning({
      managedMoneyLongs: 142000,
      managedMoneyShorts: 104000,
      openInterest: 510000,
    });
  const cotIsBaseline = isDefaultCotBaseline(activeCot);

  const handleSubmitEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = (val: string, fallback: number) => {
      const parsed = Number(val);
      return Number.isFinite(parsed) ? parsed : fallback;
    };

    await onEvaluateCustom(
      {
        dfii10_pct: num(dfii10Pct, snapshot.dfii10_pct),
        dfii10_prev_pct: num(dfii10PrevPct, snapshot.dfii10_prev_pct),
        dxy: num(dxy, snapshot.dxy),
        dxy_prev: num(dxyPrev, snapshot.dxy_prev ?? snapshot.dxy),
        fed_25bps_prob_pct: num(fed25, snapshot.fed_25bps_prob_pct),
        fed_25bps_prev_prob_pct: num(fed25Prev, snapshot.fed_25bps_prev_prob_pct),
        fed_50bps_tail_pct: num(fed50, snapshot.fed_50bps_tail_pct),
        xauusd_spot: num(xauSpot, snapshot.xauusd_spot),
        xauusd_support: num(xauSupport, snapshot.xauusd_support),
        xauusd_resistance: num(xauResistance, snapshot.xauusd_resistance),
        managed_money_longs: num(mmLongs, activeCot.managed_money_longs),
        managed_money_shorts: num(mmShorts, activeCot.managed_money_shorts),
        open_interest: Math.max(1, num(openInterest, activeCot.open_interest)),
        event_name: eventName.trim() || 'Scheduled Print',
        event_surprise_z: num(eventSurprise, snapshot.event_surprise_z),
        mark_market_feeds_live: markMarketLive,
      },
      true
    );
  };

  const applyPreset = async (preset: 'yield_shock' | 'dxy_breakout' | 'xau_support') => {
    if (preset === 'yield_shock') {
      const nextYield = Number((snapshot.dfii10_prev_pct + 0.14).toFixed(2));
      setDfii10Pct(nextYield.toFixed(2));
      setMarkMarketLive(true);
      await onEvaluateCustom(
        {
          dfii10_pct: nextYield,
          dfii10_prev_pct: snapshot.dfii10_prev_pct,
          mark_market_feeds_live: true,
        },
        true
      );
    } else if (preset === 'dxy_breakout') {
      const nextDxy = Number((config.dxy_upper_break + 0.3).toFixed(2));
      setDxy(nextDxy.toFixed(2));
      setMarkMarketLive(true);
      await onEvaluateCustom(
        {
          dxy: nextDxy,
          mark_market_feeds_live: true,
        },
        true
      );
    } else {
      const nextGold = Number((snapshot.xauusd_support - 15.0).toFixed(2));
      setXauSpot(nextGold.toFixed(2));
      setMarkMarketLive(true);
      await onEvaluateCustom(
        {
          xauusd_spot: nextGold,
          mark_market_feeds_live: true,
        },
        true
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Data integrity notice */}
      {snapshot.is_fallback ? (
        <div
          role="status"
          aria-live="polite"
          className="bg-amber-50 border border-amber-200 rounded-lg px-5 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" aria-hidden="true" />
            <div className="text-sm text-amber-950 leading-snug">
              <span className="font-semibold">Tier 4 Unverified / Stale Fallback Active</span>
              <span className="mx-2 text-amber-400" aria-hidden="true">·</span>
              <span className="text-amber-900">
                Fallback prior values active for {snapshot.stale_feeds.join(', ')}. Treat as unverified context until confirmed against primary sources or live feeds.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onResetRun}
            disabled={isRunning}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry Live Feeds</span>
          </button>
        </div>
      ) : (
        <div
          role="status"
          aria-live="polite"
          className="bg-emerald-50 border border-emerald-200 rounded-lg px-5 py-3.5 flex items-center gap-3 text-sm text-emerald-950"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>
            <span className="font-semibold">All active evaluation inputs verified</span>
            <span className="mx-2 text-emerald-400" aria-hidden="true">·</span>
            <span>Research tooling only. Not trading or financial advice.</span>
          </span>
        </div>
      )}

      {/* 4-Column Key Metric Strip */}
      <section
        aria-label="Key macro metrics"
        className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 overflow-hidden"
      >
        <div className="p-5 min-w-0 border-b border-slate-200 sm:border-r xl:border-b-0">
          <div className="text-xs font-medium text-slate-500 truncate">10Y TIPS Real Yield (DFII10)</div>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums whitespace-nowrap">
              {snapshot.dfii10_pct.toFixed(2)}%
            </span>
            <span
              className={`font-mono text-xs font-medium tabular-nums whitespace-nowrap ${
                Math.abs(snapshot.dfii10_move_bps) >= config.real_yield_move_bps_trigger
                  ? 'text-red-700'
                  : 'text-slate-600'
              }`}
            >
              {snapshot.dfii10_move_bps >= 0 ? '+' : ''}
              {snapshot.dfii10_move_bps.toFixed(1)} bps
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500 font-mono tabular-nums">
            {snapshot.dfii10_observation_date} · High {config.real_yield_high_level_pct.toFixed(2)}%
          </div>
        </div>

        <div className="p-5 min-w-0 border-b border-slate-200 xl:border-b-0 xl:border-r">
          <div className="text-xs font-medium text-slate-500 truncate">US Dollar Index (DXY)</div>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums whitespace-nowrap">
              {snapshot.dxy.toFixed(2)}
            </span>
            <span className="font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
              {snapshot.dxy >= config.dxy_upper_break
                ? 'Upper Break'
                : snapshot.dxy <= config.dxy_lower_break
                  ? 'Lower Break'
                  : 'In Band'}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500 font-mono tabular-nums">
            Band {config.dxy_lower_break.toFixed(1)} – {config.dxy_upper_break.toFixed(1)}
          </div>
        </div>

        <div className="p-5 min-w-0 border-b border-slate-200 sm:border-b-0 sm:border-r">
          <div className="text-xs font-medium text-slate-500 truncate">Fed Hike Probabilities</div>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums whitespace-nowrap">
              {snapshot.fed_25bps_prob_pct.toFixed(1)}%
            </span>
            <span className="font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
              25 bps ({fedShift >= 0 ? '+' : ''}
              {fedShift.toFixed(1)} pp)
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500 font-mono tabular-nums">
            50 bps tail {snapshot.fed_50bps_tail_pct.toFixed(1)}% · Trigger {config.fed_50bps_tail_trigger_pct.toFixed(1)}%
          </div>
        </div>

        <div className="p-5 min-w-0">
          <div className="text-xs font-medium text-slate-500 truncate">XAU/USD Spot &amp; Levels</div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums whitespace-nowrap">
              ${snapshot.xauusd_spot.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500 font-mono tabular-nums">
            Sup ${snapshot.xauusd_support.toFixed(0)} · Res ${snapshot.xauusd_resistance.toFixed(0)}
          </div>
        </div>
      </section>

      {/* Cross-Asset Channel & CFTC Disaggregated COT */}
      <section
        aria-label="Macro channel classification and CFTC COT positioning"
        className="bg-white border border-slate-200 rounded-lg overflow-hidden"
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                Cross-Asset Channel Classifier
              </h2>
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  activeChannel.regime === 'RATES_HEADWIND'
                    ? 'text-red-700'
                    : activeChannel.regime === 'SAFE_HAVEN_TAILWIND'
                      ? 'text-emerald-700'
                      : 'text-amber-800'
                }`}
              >
                {activeChannel.regime} · {activeChannel.gold_bias}
              </span>
            </div>
            <p className="mt-2 text-sm text-slate-700 leading-relaxed">{activeChannel.summary}</p>
            <div className="mt-2.5 text-xs font-mono text-slate-500 tabular-nums">
              DFII10 delta {activeChannel.yield_delta_bps >= 0 ? '+' : ''}
              {activeChannel.yield_delta_bps.toFixed(2)} bps · DXY delta{' '}
              {activeChannel.dxy_delta >= 0 ? '+' : ''}
              {activeChannel.dxy_delta.toFixed(3)}
            </div>
          </div>

          <div className="p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                  CFTC Disaggregated COT Positioning
                </h2>
                <span className="text-[11px] font-mono text-slate-500">
                  {cotIsBaseline ? '(Baseline Input — Manual Update)' : '(Evaluated COT Input)'}
                </span>
              </div>
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  activeCot.regime === 'CROWDED_LONG'
                    ? 'text-red-700'
                    : activeCot.regime === 'LIGHT_OR_SHORT'
                      ? 'text-emerald-700'
                      : 'text-slate-700'
                }`}
              >
                {activeCot.regime} · {activeCot.risk_profile}
              </span>
            </div>
            <p className="mt-2 text-sm text-slate-700 leading-relaxed">{activeCot.summary}</p>
            <div className="mt-2.5 text-xs font-mono text-slate-500 tabular-nums">
              Net MM {activeCot.net_managed_money >= 0 ? '+' : ''}
              {activeCot.net_managed_money.toLocaleString()} ({activeCot.net_pct_oi.toFixed(2)}% OI) ·
              L/S {activeCot.long_short_ratio.toFixed(2)} · OI {activeCot.open_interest.toLocaleString()}
            </div>
          </div>
        </div>

        <details className="border-t border-slate-200 bg-slate-50/70 px-5 py-3 text-xs text-slate-700">
          <summary className="cursor-pointer font-medium text-slate-800 inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded">
            <BookOpen className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
            <span>Economic Transmission &amp; Methodology Reference</span>
          </summary>
          <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs leading-relaxed text-slate-600">
            <div>
              <span className="font-semibold text-slate-900">Real Yield Opportunity Cost:</span>{' '}
              Gold earns no interest. Rising 10Y TIPS real yields (DFII10) raise the risk-free real return foregone by holding bullion.
            </div>
            <div>
              <span className="font-semibold text-slate-900">Fed Futures Implied Move:</span>{' '}
              <span className="font-mono text-slate-800">(100 − ZQ=F − EFFR) × 100</span> converts CME 30-day Fed Funds pricing into expected basis-point shifts.
            </div>
            <div>
              <span className="font-semibold text-slate-900">Channel Classifier Rules:</span>{' '}
              <span className="font-mono text-slate-800">RATES_HEADWIND</span> when ΔDFII10 ≥ +5 bps or ΔDXY ≥ +0.25; <span className="font-mono text-slate-800">SAFE_HAVEN_TAILWIND</span> when ΔDFII10 ≤ −5 bps and ΔDXY ≤ −0.25.
            </div>
            <div>
              <span className="font-semibold text-slate-900">COT Crowding &amp; Provenance:</span>{' '}
              Net % OI = (MM Longs − MM Shorts) / OI × 100 (≥25% crowded liquidation risk; ≤10% light squeeze room). Default 142k / 104k / 510k is a static reference baseline until updated from weekly cftc.gov reports.
            </div>
          </div>
        </details>
      </section>

      {/* Main 2-Column Split: DFII10 Trajectory + Latest Alert Evaluations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7">
          <Dfii10Chart
            series={dfii10_series}
            highLevelThreshold={config.real_yield_high_level_pct}
            currentPct={snapshot.dfii10_pct}
            moveBps={snapshot.dfii10_move_bps}
            isFallback={snapshot.feeds.find((f) => f.key === 'dfii10')?.is_fallback ?? false}
          />
        </div>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Recent Alert Evaluations
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Direction-scoped cooldowns ({config.default_cooldown_minutes}m) across Tier 1–4 rules
                </p>
              </div>
              <button
                type="button"
                onClick={onNavigateToAlerts}
                className="text-xs font-medium text-amber-700 hover:text-amber-900 hover:underline whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded"
              >
                View all ({alerts.length})
              </button>
            </div>

            {latestAlerts.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-sm text-slate-600">No Tier 1–4 alerts triggered yet.</p>
                <p className="text-xs text-slate-500 mt-1">
                  Run a check or test a threshold scenario below.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 mt-2" aria-live="polite">
                {latestAlerts.map((alert) => {
                  const triggered = isAlertRuleTriggered(alert, snapshot, config);
                  const webhookBadge = getWebhookStatusDisplay(alert.webhook_status);
                  return (
                    <li key={alert.id} className="py-3 min-w-0">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs">
                        <span className={tierTextStyle(alert.tier)}>
                          {getTierLabel(alert.tier)}
                        </span>
                        <div className="flex flex-wrap items-center justify-start sm:justify-end gap-1.5">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-mono font-semibold tracking-tight whitespace-nowrap ${
                              triggered
                                ? 'bg-amber-50 text-amber-900 border-amber-300'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {triggered ? 'TRIGGERED' : 'BELOW THRESHOLD'}
                          </span>
                          <span
                            title={alert.webhook_detail}
                            className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-mono font-medium whitespace-nowrap ${webhookBadge.toneClass}`}
                          >
                            {webhookBadge.label}
                          </span>
                        </div>
                      </div>
                      <p className="text-sm font-medium text-slate-900 mt-1.5 break-words">
                        {alert.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs text-slate-600 font-mono tabular-nums min-w-0">
                        <span className="min-w-0 break-words">
                          {alert.metric_label}: {alert.metric_value}
                        </span>
                        <span className="shrink-0">Trigger {alert.threshold_value}</span>
                      </div>
                      <div className="mt-1 text-[11px] font-mono text-slate-500 break-all">
                        {alert.cooldown_key}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>

      {/* Data-Source Status Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Data-Source Status
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              FRED DFII10 CSV, DXY_FEED_URL, XAU_USD_FEED_URL, and fallback integrity state
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                triggerTextDownload(
                  `marc-gold-dfii10-${snapshot.dfii10_observation_date || 'series'}.csv`,
                  formatDfii10Csv(dfii10_series),
                  'text/csv;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export DFII10 CSV</span>
            </button>
            <button
              type="button"
              onClick={() =>
                triggerTextDownload(
                  `marc-gold-research-packet-${snapshot.dfii10_observation_date || 'snapshot'}.json`,
                  formatResearchPacketJson(state),
                  'application/json;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export Research JSON</span>
            </button>
          </div>
        </div>
        <div className="w-full">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4 sm:px-6">Feed</th>
                <th className="py-2.5 px-3 sm:px-4 whitespace-nowrap">Integrity Status</th>
                <th className="py-2.5 px-4 sm:px-6 text-right whitespace-nowrap">
                  Observation / Updated
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {snapshot.feeds.map((feed) => (
                <tr key={feed.key} className="hover:bg-slate-50/60">
                  <td className="py-3 px-4 sm:px-6 align-top min-w-0">
                    <div className="font-medium text-slate-900">{feed.label}</div>
                    <div className="mt-0.5 text-xs text-slate-600 break-words">
                      <span className="font-medium text-slate-700">{feed.adapter}</span>
                      {feed.note && (
                        <>
                          <span className="mx-1.5 text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span>{feed.note}</span>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-3 sm:px-4 align-top whitespace-nowrap">
                    {feed.status === 'live' ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 font-medium">
                        Live feed
                      </span>
                    ) : feed.status === 'manual' ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-xs text-slate-700 font-medium">
                        Manual verified
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-xs text-amber-800 font-medium">
                        Stale fallback
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 sm:px-6 align-top text-right font-mono text-xs text-slate-600 tabular-nums sm:whitespace-nowrap">
                    {feed.last_updated.slice(0, 19).replace('T', ' ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Interactive Snapshot Evaluator & Scenario Runner */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Market Snapshot Evaluator
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Submit verified market observations or test threshold triggers against the Tier 1–4 rule engine.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => applyPreset('yield_shock')}
              disabled={isRunning}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              Test +14 bps Yield Shock
            </button>
            <button
              type="button"
              onClick={() => applyPreset('dxy_breakout')}
              disabled={isRunning}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              Test DXY Upper Break
            </button>
            <button
              type="button"
              onClick={() => applyPreset('xau_support')}
              disabled={isRunning}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              Test Gold Support
            </button>
            <button
              type="button"
              onClick={onResetRun}
              disabled={isRunning}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset to Feeds</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmitEvaluation} className="mt-5 space-y-5">
          <fieldset className="space-y-3">
            <legend className="w-full text-xs font-semibold uppercase tracking-wider text-slate-600 pb-1.5 border-b border-slate-100">
              Rates &amp; Fed Policy
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
              <div>
                <label htmlFor="eval-dfii10" className="block text-xs font-medium text-slate-700 mb-1">
                  DFII10 Current (%)
                </label>
                <input
                  id="eval-dfii10"
                  type="number"
                  step="0.01"
                  value={dfii10Pct}
                  onChange={(e) => setDfii10Pct(e.target.value)}
                  className="w-full h-9 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                />
              </div>

              <div>
                <label htmlFor="eval-dfii10-prev" className="block text-xs font-medium text-slate-700 mb-1">
                  DFII10 Prior (%)
                </label>
                <input
                  id="eval-dfii10-prev"
                  type="number"
                  step="0.01"
                  value={dfii10PrevPct}
                  onChange={(e) => setDfii10PrevPct(e.target.value)}
                  className="w-full h-9 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                />
              </div>

              <div>
                <label htmlFor="eval-fed25" className="block text-xs font-medium text-slate-700 mb-1">
                  Fed 25 bps Prob (%)
                </label>
                <input
                  id="eval-fed25"
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={fed25}
                  onChange={(e) => setFed25(e.target.value)}
                  className="w-full h-9 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                />
              </div>

              <div>
                <label htmlFor="eval-fed25-prev" className="block text-xs font-medium text-slate-700 mb-1">
                  Fed 25 bps Prior (%)
                </label>
                <input
                  id="eval-fed25-prev"
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={fed25Prev}
                  onChange={(e) => setFed25Prev(e.target.value)}
                  className="w-full h-9 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                />
              </div>

              <div>
                <label htmlFor="eval-fed50" className="block text-xs font-medium text-slate-700 mb-1">
                  Fed 50 bps Tail (%)
                </label>
                <input
                  id="eval-fed50"
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={fed50}
                  onChange={(e) => setFed50(e.target.value)}
                  className="w-full h-9 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                />
              </div>

              <div>
                <label htmlFor="eval-surprise" className="block text-xs font-medium text-slate-700 mb-1">
                  Event Surprise (σ)
                </label>
                <input
                  id="eval-surprise"
                  type="number"
                  step="0.05"
                  value={eventSurprise}
                  onChange={(e) => setEventSurprise(e.target.value)}
                  className="w-full h-9 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                />
              </div>
            </div>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="w-full text-xs font-semibold uppercase tracking-wider text-slate-600 pb-1.5 border-b border-slate-100">
              Spot &amp; DXY Levels
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
              <div>
                <label htmlFor="eval-xau" className="block text-xs font-medium text-slate-700 mb-1">
                  XAU/USD Spot ($)
                </label>
                <input
                  id="eval-xau"
                  type="number"
                  step="0.1"
                  value={xauSpot}
                  onChange={(e) => setXauSpot(e.target.value)}
                  className="w-full h-9 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                />
              </div>

              <div>
                <label htmlFor="eval-xau-sup" className="block text-xs font-medium text-slate-700 mb-1">
                  XAU/USD Support ($)
                </label>
                <input
                  id="eval-xau-sup"
                  type="number"
                  step="1"
                  value={xauSupport}
                  onChange={(e) => setXauSupport(e.target.value)}
                  className="w-full h-9 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                />
              </div>

              <div>
                <label htmlFor="eval-xau-res" className="block text-xs font-medium text-slate-700 mb-1">
                  XAU/USD Resistance ($)
                </label>
                <input
                  id="eval-xau-res"
                  type="number"
                  step="1"
                  value={xauResistance}
                  onChange={(e) => setXauResistance(e.target.value)}
                  className="w-full h-9 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                />
              </div>

              <div>
                <label htmlFor="eval-dxy" className="block text-xs font-medium text-slate-700 mb-1">
                  DXY Spot
                </label>
                <input
                  id="eval-dxy"
                  type="number"
                  step="0.01"
                  value={dxy}
                  onChange={(e) => setDxy(e.target.value)}
                  className="w-full h-9 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                />
              </div>

              <div>
                <label htmlFor="eval-dxy-prev" className="block text-xs font-medium text-slate-700 mb-1">
                  DXY Prior Close
                </label>
                <input
                  id="eval-dxy-prev"
                  type="number"
                  step="0.01"
                  value={dxyPrev}
                  onChange={(e) => setDxyPrev(e.target.value)}
                  className="w-full h-9 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                />
              </div>

              <div>
                <label htmlFor="eval-event-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Macro Release Context
                </label>
                <input
                  id="eval-event-name"
                  type="text"
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  className="w-full h-9 px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                />
              </div>
            </div>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="w-full text-xs font-semibold uppercase tracking-wider text-slate-600 pb-1.5 border-b border-slate-100">
              CFTC COT Positioning
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
              <div>
                <label htmlFor="eval-mm-longs" className="block text-xs font-medium text-slate-700 mb-1">
                  COT MM Longs
                </label>
                <input
                  id="eval-mm-longs"
                  type="number"
                  step="100"
                  min="0"
                  value={mmLongs}
                  onChange={(e) => setMmLongs(e.target.value)}
                  className="w-full h-9 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                />
              </div>

              <div>
                <label htmlFor="eval-mm-shorts" className="block text-xs font-medium text-slate-700 mb-1">
                  COT MM Shorts
                </label>
                <input
                  id="eval-mm-shorts"
                  type="number"
                  step="100"
                  min="0"
                  value={mmShorts}
                  onChange={(e) => setMmShorts(e.target.value)}
                  className="w-full h-9 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                />
              </div>

              <div>
                <label htmlFor="eval-open-interest" className="block text-xs font-medium text-slate-700 mb-1">
                  COT Open Interest
                </label>
                <input
                  id="eval-open-interest"
                  type="number"
                  step="1000"
                  min="1"
                  value={openInterest}
                  onChange={(e) => setOpenInterest(e.target.value)}
                  className="w-full h-9 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                />
              </div>
            </div>
          </fieldset>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
            <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={markMarketLive}
                onChange={(e) => setMarkMarketLive(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-amber-700 focus:ring-amber-600"
              />
              <span>Mark DXY, Fed probabilities, and XAU/USD inputs as verified (clears Tier 4 stale flag)</span>
            </label>

            <button
              type="submit"
              disabled={isRunning}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 focus-visible:ring-offset-2"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              <span>Evaluate Snapshot</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
