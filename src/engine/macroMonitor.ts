import type {
  AlertConfig,
  AlertTier,
  BiasDirection,
  MacroAlert,
  MacroSnapshot,
} from '../types/macro.ts';

export const DEFAULT_ALERT_CONFIG: AlertConfig = {
  real_yield_move_bps_trigger: 10.0,
  real_yield_high_level_pct: 2.95,
  dxy_upper_break: 105.0,
  dxy_lower_break: 103.5,
  fed_prob_shift_pct_trigger: 10.0,
  fed_50bps_tail_trigger_pct: 10.0,
  event_surprise_trigger: 0.2,
  xau_default_support: 3630.0,
  xau_default_resistance: 3712.0,
  default_cooldown_minutes: 30,
  request_timeout_sec: 10.0,
};

export const CONFIG_KEYS: (keyof AlertConfig)[] = [
  'real_yield_move_bps_trigger',
  'real_yield_high_level_pct',
  'dxy_upper_break',
  'dxy_lower_break',
  'fed_prob_shift_pct_trigger',
  'fed_50bps_tail_trigger_pct',
  'event_surprise_trigger',
  'xau_default_support',
  'xau_default_resistance',
  'default_cooldown_minutes',
  'request_timeout_sec',
];

export type ConfigValidationResult =
  | { ok: true; config: AlertConfig }
  | { ok: false; errors: Record<string, string>; message: string };

export function validateAlertConfig(raw: unknown): ConfigValidationResult {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {
      ok: false,
      errors: { _root: 'Configuration must be a JSON object.' },
      message: 'ConfigError: Configuration must be a JSON object.',
    };
  }

  const record = raw as Record<string, unknown>;
  const errors: Record<string, string> = {};

  for (const key of Object.keys(record)) {
    if (!CONFIG_KEYS.includes(key as keyof AlertConfig)) {
      errors[key] = `Unknown configuration key "${key}".`;
    }
  }

  const parsed: AlertConfig = { ...DEFAULT_ALERT_CONFIG };

  for (const key of CONFIG_KEYS) {
    if (!(key in record)) {
      continue;
    }
    const value = record[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      errors[key] = 'Must be a finite number (no NaN, Infinity, or strings).';
      continue;
    }
    if (value < 0) {
      errors[key] = 'Must be non-negative (>= 0).';
      continue;
    }
    if (
      (key === 'fed_prob_shift_pct_trigger' || key === 'fed_50bps_tail_trigger_pct') &&
      value > 100
    ) {
      errors[key] = 'Percentage cannot exceed 100.';
      continue;
    }
    if (key === 'request_timeout_sec' && value <= 0) {
      errors[key] = 'Request timeout must be greater than 0 seconds.';
      continue;
    }
    if (key === 'default_cooldown_minutes' && value < 1) {
      errors[key] = 'Cooldown must be at least 1 minute.';
      continue;
    }
    parsed[key] = value;
  }

  if (
    !errors.dxy_lower_break &&
    !errors.dxy_upper_break &&
    parsed.dxy_lower_break >= parsed.dxy_upper_break
  ) {
    errors.dxy_lower_break = 'DXY lower break must be strictly less than DXY upper break.';
    errors.dxy_upper_break = 'DXY upper break must be strictly greater than DXY lower break.';
  }

  if (
    !errors.xau_default_support &&
    !errors.xau_default_resistance &&
    parsed.xau_default_support >= parsed.xau_default_resistance
  ) {
    errors.xau_default_support = 'Default support must be strictly less than default resistance.';
    errors.xau_default_resistance = 'Default resistance must be strictly greater than default support.';
  }

  const errorKeys = Object.keys(errors);
  if (errorKeys.length > 0) {
    return {
      ok: false,
      errors,
      message: `ConfigError: ${errors[errorKeys[0]]}`,
    };
  }

  return { ok: true, config: parsed };
}

export interface RawAlertCandidate {
  tier: AlertTier;
  code: string;
  bias_direction: BiasDirection;
  cooldown_key: string;
  title: string;
  message: string;
  metric_label: string;
  metric_value: string;
  threshold_value: string;
  is_fallback: boolean;
  timestamp: string;
  payload: Record<string, unknown>;
}

export function evaluateMacroSnapshot(
  snapshot: MacroSnapshot,
  config: AlertConfig
): RawAlertCandidate[] {
  const candidates: RawAlertCandidate[] = [];
  const ts = snapshot.timestamp;

  const pushAlert = (params: {
    tier: AlertTier;
    code: string;
    bias_direction: BiasDirection;
    title: string;
    message: string;
    metric_label: string;
    metric_value: string;
    threshold_value: string;
    is_fallback: boolean;
  }) => {
    const cooldown_key = `${params.code}:${params.bias_direction}`;
    candidates.push({
      ...params,
      cooldown_key,
      timestamp: ts,
      payload: {
        schema: 'marc-gold.alert.v1',
        tier: params.tier,
        code: params.code,
        bias_direction: params.bias_direction,
        cooldown_key,
        title: params.title,
        message: params.message,
        metric: params.metric_value,
        threshold: params.threshold_value,
        is_fallback: params.is_fallback,
        stale_feeds: snapshot.stale_feeds,
        observed_at: ts,
        snapshot: {
          dfii10_pct: snapshot.dfii10_pct,
          dfii10_move_bps: snapshot.dfii10_move_bps,
          dxy: snapshot.dxy,
          fed_25bps_prob_pct: snapshot.fed_25bps_prob_pct,
          fed_50bps_tail_pct: snapshot.fed_50bps_tail_pct,
          xauusd_spot: snapshot.xauusd_spot,
          xauusd_support: snapshot.xauusd_support,
          xauusd_resistance: snapshot.xauusd_resistance,
        },
      },
    });
  };

  // Tier 1 (Regime Shift): Real yield move (bps)
  if (Math.abs(snapshot.dfii10_move_bps) >= config.real_yield_move_bps_trigger) {
    const isUp = snapshot.dfii10_move_bps >= 0;
    const dir = isUp ? 'surge' : 'drop';
    pushAlert({
      tier: 1,
      code: 'REAL_YIELD_MOVE',
      bias_direction: isUp ? 'BEARISH_GOLD' : 'BULLISH_GOLD',
      title: `10Y Real Yield ${dir} (${snapshot.dfii10_move_bps > 0 ? '+' : ''}${snapshot.dfii10_move_bps.toFixed(1)} bps)`,
      message: `DFII10 moved ${snapshot.dfii10_move_bps.toFixed(1)} bps from ${snapshot.dfii10_prev_pct.toFixed(2)}% to ${snapshot.dfii10_pct.toFixed(2)}%, crossing the ±${config.real_yield_move_bps_trigger.toFixed(1)} bps regime threshold.`,
      metric_label: 'DFII10 Move',
      metric_value: `${snapshot.dfii10_move_bps > 0 ? '+' : ''}${snapshot.dfii10_move_bps.toFixed(1)} bps`,
      threshold_value: `±${config.real_yield_move_bps_trigger.toFixed(1)} bps`,
      is_fallback: snapshot.is_fallback,
    });
  }

  // Tier 1 (Regime Shift): High real yield level
  if (snapshot.dfii10_pct >= config.real_yield_high_level_pct) {
    pushAlert({
      tier: 1,
      code: 'REAL_YIELD_HIGH_LEVEL',
      bias_direction: 'BEARISH_GOLD',
      title: `10Y Real Yield at high regime (${snapshot.dfii10_pct.toFixed(2)}%)`,
      message: `DFII10 at ${snapshot.dfii10_pct.toFixed(2)}% equals or exceeds the ${config.real_yield_high_level_pct.toFixed(2)}% restrictive threshold. Recalculate scorecard and verify NY close.`,
      metric_label: 'DFII10 Level',
      metric_value: `${snapshot.dfii10_pct.toFixed(2)}%`,
      threshold_value: `>= ${config.real_yield_high_level_pct.toFixed(2)}%`,
      is_fallback: snapshot.is_fallback,
    });
  }

  // Tier 1 (Regime Shift): DXY technical boundary breaks
  if (snapshot.dxy >= config.dxy_upper_break) {
    pushAlert({
      tier: 1,
      code: 'DXY_UPPER_BREAK',
      bias_direction: 'BEARISH_GOLD',
      title: `DXY broke upper boundary (${snapshot.dxy.toFixed(2)})`,
      message: `US Dollar Index (${snapshot.dxy.toFixed(2)}) broke above ${config.dxy_upper_break.toFixed(2)} resistance, tightening overseas local-currency gold cost.`,
      metric_label: 'DXY Spot',
      metric_value: snapshot.dxy.toFixed(2),
      threshold_value: `>= ${config.dxy_upper_break.toFixed(2)}`,
      is_fallback: snapshot.is_fallback,
    });
  } else if (snapshot.dxy <= config.dxy_lower_break) {
    pushAlert({
      tier: 1,
      code: 'DXY_LOWER_BREAK',
      bias_direction: 'BULLISH_GOLD',
      title: `DXY broke lower boundary (${snapshot.dxy.toFixed(2)})`,
      message: `US Dollar Index (${snapshot.dxy.toFixed(2)}) fell below ${config.dxy_lower_break.toFixed(2)} support, easing dollar valuation drag on XAU/USD.`,
      metric_label: 'DXY Spot',
      metric_value: snapshot.dxy.toFixed(2),
      threshold_value: `<= ${config.dxy_lower_break.toFixed(2)}`,
      is_fallback: snapshot.is_fallback,
    });
  }

  // Tier 1 (Regime Shift): XAU/USD key technical boundaries
  if (snapshot.xauusd_spot <= snapshot.xauusd_support) {
    pushAlert({
      tier: 1,
      code: 'XAU_SUPPORT_TEST',
      bias_direction: 'BEARISH_GOLD',
      title: `XAU/USD testing support ($${snapshot.xauusd_spot.toFixed(2)})`,
      message: `Spot Gold ($${snapshot.xauusd_spot.toFixed(2)}) reached or breached monitored support ($${snapshot.xauusd_support.toFixed(2)}). Verify session close before acting.`,
      metric_label: 'XAU/USD Spot',
      metric_value: `$${snapshot.xauusd_spot.toFixed(2)}`,
      threshold_value: `<= $${snapshot.xauusd_support.toFixed(2)}`,
      is_fallback: snapshot.is_fallback,
    });
  } else if (snapshot.xauusd_spot >= snapshot.xauusd_resistance) {
    pushAlert({
      tier: 1,
      code: 'XAU_RESISTANCE_BREAK',
      bias_direction: 'BULLISH_GOLD',
      title: `XAU/USD broke resistance ($${snapshot.xauusd_spot.toFixed(2)})`,
      message: `Spot Gold ($${snapshot.xauusd_spot.toFixed(2)}) broke above monitored resistance ($${snapshot.xauusd_resistance.toFixed(2)}). Watch for confirmed NY close hold.`,
      metric_label: 'XAU/USD Spot',
      metric_value: `$${snapshot.xauusd_spot.toFixed(2)}`,
      threshold_value: `>= $${snapshot.xauusd_resistance.toFixed(2)}`,
      is_fallback: snapshot.is_fallback,
    });
  }

  // Tier 2 (Policy Repricing): Fed 25 bps probability shift
  const fedShift = snapshot.fed_25bps_prob_pct - snapshot.fed_25bps_prev_prob_pct;
  if (Math.abs(fedShift) >= config.fed_prob_shift_pct_trigger) {
    const isHawkish = fedShift > 0;
    pushAlert({
      tier: 2,
      code: 'FED_PROB_SHIFT',
      bias_direction: isHawkish ? 'HAWKISH' : 'DOVISH',
      title: `Fed 25 bps probability repriced (${fedShift > 0 ? '+' : ''}${fedShift.toFixed(1)} pp)`,
      message: `Implied 25 bps probability shifted from ${snapshot.fed_25bps_prev_prob_pct.toFixed(1)}% to ${snapshot.fed_25bps_prob_pct.toFixed(1)}% (${isHawkish ? 'hawkish' : 'dovish'} repricing).`,
      metric_label: 'Fed 25 bps Shift',
      metric_value: `${fedShift > 0 ? '+' : ''}${fedShift.toFixed(1)} pp`,
      threshold_value: `±${config.fed_prob_shift_pct_trigger.toFixed(1)} pp`,
      is_fallback: snapshot.is_fallback,
    });
  }

  // Tier 2 (Policy Repricing): Fed 50 bps tail probability
  if (snapshot.fed_50bps_tail_pct >= config.fed_50bps_tail_trigger_pct) {
    pushAlert({
      tier: 2,
      code: 'FED_50BPS_TAIL',
      bias_direction: 'HAWKISH',
      title: `Fed 50 bps tail probability elevated (${snapshot.fed_50bps_tail_pct.toFixed(1)}%)`,
      message: `Implied 50 bps tail probability reached ${snapshot.fed_50bps_tail_pct.toFixed(1)}%, crossing the ${config.fed_50bps_tail_trigger_pct.toFixed(1)}% hawkish repricing trigger.`,
      metric_label: '50 bps Tail',
      metric_value: `${snapshot.fed_50bps_tail_pct.toFixed(1)}%`,
      threshold_value: `>= ${config.fed_50bps_tail_trigger_pct.toFixed(1)}%`,
      is_fallback: snapshot.is_fallback,
    });
  }

  // Tier 3 (Event / Shock): Macro release surprise
  if (Math.abs(snapshot.event_surprise_z) >= config.event_surprise_trigger) {
    const isHot = snapshot.event_surprise_z > 0;
    pushAlert({
      tier: 3,
      code: 'MACRO_EVENT_SURPRISE',
      bias_direction: isHot ? 'HAWKISH' : 'DOVISH',
      title: `Event shock: ${snapshot.event_name || 'Scheduled Print'}`,
      message: `Release surprise (${snapshot.event_surprise_z > 0 ? '+' : ''}${snapshot.event_surprise_z.toFixed(2)}σ) exceeded ±${config.event_surprise_trigger.toFixed(2)}σ. Pause entries for 15–30 minutes and log actual vs. consensus.`,
      metric_label: 'Event Surprise',
      metric_value: `${snapshot.event_surprise_z > 0 ? '+' : ''}${snapshot.event_surprise_z.toFixed(2)}σ`,
      threshold_value: `±${config.event_surprise_trigger.toFixed(2)}σ`,
      is_fallback: snapshot.is_fallback,
    });
  }

  // Tier 4 (Data / Feed Error): Fallback / unverified context
  if (snapshot.is_fallback || snapshot.stale_feeds.length > 0) {
    const staleList = snapshot.stale_feeds.join(', ') || 'market feeds';
    pushAlert({
      tier: 4,
      code: 'DATA_FEED_STALE',
      bias_direction: 'NEUTRAL',
      title: 'Unverified / Stale Data Feed (DATA_FEED_STALE)',
      message: `Fallback prior values used for: ${staleList}. Treat as unverified context and do not act until confirmed against primary official sources.`,
      metric_label: 'Feed Integrity',
      metric_value: `${snapshot.stale_feeds.length} stale feed(s)`,
      threshold_value: '0 fallback feeds',
      is_fallback: true,
    });
  }

  return candidates;
}

export function getTierLabel(tier: AlertTier): string {
  switch (tier) {
    case 1:
      return 'Tier 1 · Regime Shift';
    case 2:
      return 'Tier 2 · Policy Repricing';
    case 3:
      return 'Tier 3 · Event / Shock';
    case 4:
      return 'Tier 4 · Data / Feed Error';
  }
}

export function formatAlertJson(alert: MacroAlert): string {
  return JSON.stringify(alert.payload, null, 2);
}

function parseComparableNumber(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  if (!cleaned) return null;
  const parsed = Number(cleaned[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

export function isAlertRuleTriggered(
  alert: MacroAlert,
  snapshot?: MacroSnapshot,
  config?: AlertConfig
): boolean {
  if (snapshot && config) {
    const activeKeys = new Set(
      evaluateMacroSnapshot(snapshot, config).map((cand) => cand.cooldown_key)
    );
    return activeKeys.has(alert.cooldown_key);
  }

  const metricNum = parseComparableNumber(alert.metric_value);
  const thresholdNum = parseComparableNumber(alert.threshold_value);
  if (metricNum !== null && thresholdNum !== null) {
    const thr = alert.threshold_value.trim();
    if (thr.startsWith('>=')) return metricNum >= thresholdNum;
    if (thr.startsWith('<=')) return metricNum <= thresholdNum;
    if (thr.startsWith('±')) return Math.abs(metricNum) >= Math.abs(thresholdNum);
  }

  return true;
}

export function getWebhookStatusDisplay(status: MacroAlert['webhook_status']): {
  label: string;
  toneClass: string;
} {
  switch (status) {
    case 'delivered':
      return {
        label: 'Webhook: Delivered',
        toneClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'failed':
      return {
        label: 'Webhook: Failed',
        toneClass: 'bg-red-50 text-red-700 border-red-200',
      };
    case 'suppressed':
      return {
        label: 'Webhook: Skipped',
        toneClass: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'dry_run':
    default:
      return {
        label: 'Webhook: Dry Run',
        toneClass: 'bg-slate-100 text-slate-700 border-slate-200',
      };
  }
}

export function deduplicateAlertsByCooldown(
  alerts: MacroAlert[],
  cooldownMinutes: number,
  options?: { uniqueKeysOnly?: boolean }
): MacroAlert[] {
  const cooldownMs = Math.max(1, cooldownMinutes) * 60 * 1000;
  const keptTimestampsByKey = new Map<string, number[]>();
  const kept: MacroAlert[] = [];

  for (const alert of alerts) {
    const key = alert.cooldown_key || `${alert.code}:${alert.bias_direction}`;
    const parsedTs = new Date(alert.timestamp).getTime();
    const ts = Number.isFinite(parsedTs) ? parsedTs : 0;
    const prevTimestamps = keptTimestampsByKey.get(key) ?? [];

    if (options?.uniqueKeysOnly && prevTimestamps.length > 0) {
      continue;
    }

    const withinCooldown = prevTimestamps.some((keptTs) => Math.abs(keptTs - ts) < cooldownMs);
    if (withinCooldown) {
      continue;
    }

    prevTimestamps.push(ts);
    keptTimestampsByKey.set(key, prevTimestamps);
    kept.push(alert);
  }

  return kept;
}

