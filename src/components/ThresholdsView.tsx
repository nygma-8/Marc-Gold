import { useEffect, useState } from 'react';
import { Copy, RotateCcw, Save } from 'lucide-react';
import { validateAlertConfig } from '../engine/macroMonitor.ts';
import type { AlertConfig, ConfigSource, SchedulerState } from '../types/macro.ts';

interface ThresholdsViewProps {
  config: AlertConfig;
  sources: Record<keyof AlertConfig, ConfigSource>;
  scheduler: SchedulerState;
  onSaveConfig: (nextConfig: AlertConfig) => Promise<{
    ok: boolean;
    error?: string;
    errors?: Record<string, string>;
  }>;
  onResetConfig: () => Promise<void>;
}

const FIELD_META: {
  key: keyof AlertConfig;
  label: string;
  envVar: string;
  unit: string;
  step: string;
  description: string;
}[] = [
  {
    key: 'real_yield_move_bps_trigger',
    label: '10Y Real Yield Daily Move Trigger',
    envVar: 'MACRO_REAL_YIELD_MOVE_BPS',
    unit: 'bps',
    step: '0.5',
    description: 'Tier 1 trigger when |DFII10 daily change| meets or exceeds this basis-point move.',
  },
  {
    key: 'real_yield_high_level_pct',
    label: '10Y Real Yield High Regime Level',
    envVar: 'MACRO_REAL_YIELD_HIGH_PCT',
    unit: '%',
    step: '0.05',
    description: 'Tier 1 trigger when DFII10 equals or exceeds this restrictive yield percentage.',
  },
  {
    key: 'dxy_upper_break',
    label: 'DXY Upper Breakout Threshold',
    envVar: 'MACRO_DXY_UPPER_BREAK',
    unit: 'index',
    step: '0.1',
    description: 'Tier 1 trigger when US Dollar Index breaks above this level (must exceed lower break).',
  },
  {
    key: 'dxy_lower_break',
    label: 'DXY Lower Breakdown Threshold',
    envVar: 'MACRO_DXY_LOWER_BREAK',
    unit: 'index',
    step: '0.1',
    description: 'Tier 1 trigger when US Dollar Index breaks below this level.',
  },
  {
    key: 'fed_prob_shift_pct_trigger',
    label: 'Fed 25 bps Probability Shift Trigger',
    envVar: 'MACRO_FED_PROB_SHIFT_PCT',
    unit: 'pp (0–100)',
    step: '0.5',
    description: 'Tier 2 policy repricing trigger when implied 25 bps probability shifts by at least this many pp.',
  },
  {
    key: 'fed_50bps_tail_trigger_pct',
    label: 'Fed 50 bps Tail Probability Trigger',
    envVar: 'MACRO_FED_50BPS_TAIL_PCT',
    unit: '% (0–100)',
    step: '0.5',
    description: 'Tier 2 tail-risk trigger when 50 bps hike/move probability reaches this percentage.',
  },
  {
    key: 'event_surprise_trigger',
    label: 'Macro Event Surprise Trigger',
    envVar: 'MACRO_EVENT_SURPRISE_TRIGGER',
    unit: 'σ',
    step: '0.05',
    description: 'Tier 3 event shock trigger when normalized macro release surprise exceeds this threshold.',
  },
  {
    key: 'xau_default_support',
    label: 'XAU/USD Default Support',
    envVar: 'config/thresholds.json',
    unit: 'USD/oz',
    step: '1',
    description: 'Baseline technical support boundary for XAU/USD when no override is supplied.',
  },
  {
    key: 'xau_default_resistance',
    label: 'XAU/USD Default Resistance',
    envVar: 'config/thresholds.json',
    unit: 'USD/oz',
    step: '1',
    description: 'Baseline technical resistance boundary for XAU/USD (must exceed default support).',
  },
  {
    key: 'default_cooldown_minutes',
    label: 'Per-Rule Cooldown Window',
    envVar: 'config/thresholds.json',
    unit: 'minutes',
    step: '1',
    description: 'Cooldown period per rule and bias direction after a confirmed 2xx delivery.',
  },
  {
    key: 'request_timeout_sec',
    label: 'HTTP Feed & Webhook Timeout',
    envVar: 'config/thresholds.json',
    unit: 'seconds',
    step: '0.5',
    description: 'Timeout applied to FRED CSV, DXY/XAU feed fetches, and webhook dispatches.',
  },
];

export function ThresholdsView({
  config,
  sources,
  scheduler,
  onSaveConfig,
  onResetConfig,
}: ThresholdsViewProps) {
  const [draft, setDraft] = useState<Record<keyof AlertConfig, string>>({
    real_yield_move_bps_trigger: String(config.real_yield_move_bps_trigger),
    real_yield_high_level_pct: String(config.real_yield_high_level_pct),
    dxy_upper_break: String(config.dxy_upper_break),
    dxy_lower_break: String(config.dxy_lower_break),
    fed_prob_shift_pct_trigger: String(config.fed_prob_shift_pct_trigger),
    fed_50bps_tail_trigger_pct: String(config.fed_50bps_tail_trigger_pct),
    event_surprise_trigger: String(config.event_surprise_trigger),
    xau_default_support: String(config.xau_default_support),
    xau_default_resistance: String(config.xau_default_resistance),
    default_cooldown_minutes: String(config.default_cooldown_minutes),
    request_timeout_sec: String(config.request_timeout_sec),
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [statusMessage, setStatusMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState<'json' | 'env' | null>(null);

  useEffect(() => {
    setDraft({
      real_yield_move_bps_trigger: String(config.real_yield_move_bps_trigger),
      real_yield_high_level_pct: String(config.real_yield_high_level_pct),
      dxy_upper_break: String(config.dxy_upper_break),
      dxy_lower_break: String(config.dxy_lower_break),
      fed_prob_shift_pct_trigger: String(config.fed_prob_shift_pct_trigger),
      fed_50bps_tail_trigger_pct: String(config.fed_50bps_tail_trigger_pct),
      event_surprise_trigger: String(config.event_surprise_trigger),
      xau_default_support: String(config.xau_default_support),
      xau_default_resistance: String(config.xau_default_resistance),
      default_cooldown_minutes: String(config.default_cooldown_minutes),
      request_timeout_sec: String(config.request_timeout_sec),
    });
  }, [config]);

  const buildNumericPayload = (): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const field of FIELD_META) {
      const raw = draft[field.key].trim();
      out[field.key] = raw === '' ? NaN : Number(raw);
    }
    return out;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    const payload = buildNumericPayload();
    const clientCheck = validateAlertConfig(payload);
    if (!clientCheck.ok) {
      setFieldErrors(clientCheck.errors);
      setStatusMessage({ ok: false, text: clientCheck.message });
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      const res = await onSaveConfig(clientCheck.config);
      if (!res.ok) {
        setFieldErrors(res.errors || {});
        setStatusMessage({ ok: false, text: res.error || 'Configuration rejected.' });
      } else {
        setStatusMessage({
          ok: true,
          text: 'Saved thresholds to config/thresholds.json and re-evaluated snapshot.',
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const jsonPreview = JSON.stringify(config, null, 2);
  const envPreview = [
    `ALERT_WEBHOOK_URL=`,
    `ALERT_WEBHOOK_AUTH_TOKEN=`,
    `MONITOR_INTERVAL_SECONDS=${scheduler.interval_seconds}`,
    `STATE_DIR=state`,
    `LOG_DIR=logs`,
    `CONFIG_PATH=config/thresholds.json`,
    `FRED_API_KEY=`,
    `MARKET_DATA_API_KEY=`,
    `DXY_FEED_URL=`,
    `XAU_USD_FEED_URL=`,
  ].join('\n');

  const copySnippet = async (kind: 'json' | 'env', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSnippet(kind);
      setTimeout(() => setCopiedSnippet(null), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="space-y-6">
      {/* Server-side Environment Status (read-only boolean indicators, never secrets) */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Environment Feed & Auth Binding Status
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Loaded server-side from .env / OS environment (OS environment variables take precedence without being overwritten).
        </p>

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 text-xs">
          <div>
            <div className="text-slate-500">DXY_FEED_URL</div>
            <div className="mt-1 font-mono font-medium text-emerald-700">
              {scheduler.dxy_feed_configured ? 'Custom Endpoint' : 'Yahoo DX-Y.NYB'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">XAU_USD_FEED_URL</div>
            <div className="mt-1 font-mono font-medium text-emerald-700">
              {scheduler.xau_feed_configured ? 'Custom Endpoint' : 'Yahoo GC=F'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">MARKET_DATA_API_KEY</div>
            <div className={`mt-1 font-mono font-medium ${scheduler.market_key_configured ? 'text-emerald-700' : 'text-slate-600'}`}>
              {scheduler.market_key_configured ? 'Present (server)' : 'Not set'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">FRED_API_KEY</div>
            <div className={`mt-1 font-mono font-medium ${scheduler.fred_key_configured ? 'text-emerald-700' : 'text-slate-600'}`}>
              {scheduler.fred_key_configured ? 'Present (server)' : 'Public CSV mode'}
            </div>
          </div>
          <div>
            <div className="text-slate-500">ALERT_WEBHOOK_AUTH_TOKEN</div>
            <div className={`mt-1 font-mono font-medium ${scheduler.webhook_auth_configured ? 'text-emerald-700' : 'text-slate-600'}`}>
              {scheduler.webhook_auth_configured ? 'Present (server)' : 'Not set'}
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Alert Thresholds & Runtime Configuration
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Precedence: OS / .env Override &gt; config/thresholds.json &gt; Dataclass Default. Invalid values trigger ConfigError.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              setFieldErrors({});
              setStatusMessage(null);
              await onResetConfig();
              setStatusMessage({ ok: true, text: 'Restored default thresholds.' });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Defaults</span>
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-5 space-y-5">
          <div className="divide-y divide-slate-100">
            {FIELD_META.map((field) => {
              const err = fieldErrors[field.key];
              const sourceLabel = sources[field.key];
              return (
                <div
                  key={field.key}
                  className="py-4 first:pt-0 grid grid-cols-1 md:grid-cols-12 gap-4 items-start"
                >
                  <div className="md:col-span-7">
                    <label
                      htmlFor={`cfg-${field.key}`}
                      className="block text-sm font-medium text-slate-900"
                    >
                      {field.label}
                    </label>
                    <p className="text-xs text-slate-500 mt-0.5">{field.description}</p>
                    <p className="text-xs font-mono text-slate-400 mt-1">
                      {field.envVar} · source: {sourceLabel}
                    </p>
                  </div>

                  <div className="md:col-span-5">
                    <div className="flex items-center gap-2">
                      <input
                        id={`cfg-${field.key}`}
                        type="number"
                        step={field.step}
                        value={draft[field.key]}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                        }
                        aria-invalid={Boolean(err)}
                        className={`w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                          err ? 'border-red-500' : 'border-slate-300'
                        }`}
                      />
                      <span className="text-xs font-mono text-slate-500 whitespace-nowrap shrink-0 w-20">
                        {field.unit}
                      </span>
                    </div>
                    {err && (
                      <p role="alert" className="text-xs text-red-700 mt-1 font-medium">
                        {err}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div aria-live="polite" className="text-xs font-medium">
              {statusMessage && (
                <span className={statusMessage.ok ? 'text-emerald-700' : 'text-red-700'}>
                  {statusMessage.text}
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{saving ? 'Validating & Saving...' : 'Save Thresholds'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Exportable JSON & .env representations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              config/thresholds.json
            </h3>
            <button
              type="button"
              onClick={() => copySnippet('json', jsonPreview)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{copiedSnippet === 'json' ? 'Copied' : 'Copy JSON'}</span>
            </button>
          </div>
          <pre className="mt-3 bg-slate-950 text-slate-100 p-4 rounded-md text-xs font-mono overflow-x-auto leading-relaxed">
            {jsonPreview}
          </pre>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              .env Template
            </h3>
            <button
              type="button"
              onClick={() => copySnippet('env', envPreview)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{copiedSnippet === 'env' ? 'Copied' : 'Copy .env'}</span>
            </button>
          </div>
          <pre className="mt-3 bg-slate-950 text-slate-100 p-4 rounded-md text-xs font-mono overflow-x-auto leading-relaxed">
            {envPreview}
          </pre>
        </section>
      </div>
    </div>
  );
}
