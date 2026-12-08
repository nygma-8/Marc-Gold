import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Code2, Copy, Mail, Send, Trash2 } from 'lucide-react';
import {
  deduplicateAlertsByCooldown,
  formatAlertJson,
  getTierLabel,
  getWebhookStatusDisplay,
  isAlertRuleTriggered,
} from '../engine/macroMonitor.ts';
import type {
  AlertConfig,
  AlertTier,
  MacroAlert,
  MacroSnapshot,
  SchedulerState,
} from '../types/macro.ts';

interface AlertsViewProps {
  alerts: MacroAlert[];
  scheduler: SchedulerState;
  defaultCooldownMinutes: number;
  snapshot?: MacroSnapshot;
  config?: AlertConfig;
  onTestWebhook: (webhookUrl: string) => Promise<{
    ok: boolean;
    mode: string;
    detail: string;
  }>;
  onSaveWebhook?: (webhookUrl: string) => Promise<{
    ok: boolean;
    detail: string;
  }>;
  onClearWebhook?: () => Promise<{
    ok: boolean;
    detail: string;
  }>;
  onClearAlerts: () => Promise<void>;
  onEmailAlert: (alert: MacroAlert) => void;
}

export function AlertsView({
  alerts,
  scheduler,
  defaultCooldownMinutes,
  snapshot,
  config,
  onTestWebhook,
  onSaveWebhook,
  onClearWebhook,
  onClearAlerts,
  onEmailAlert,
}: AlertsViewProps) {
  const [tierFilter, setTierFilter] = useState<'all' | AlertTier>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(alerts[0]?.id ?? null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [webhookInput, setWebhookInput] = useState('');
  const [webhookFeedback, setWebhookFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [savingWebhook, setSavingWebhook] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const deduplicatedAlerts = useMemo(
    () => deduplicateAlertsByCooldown(alerts, defaultCooldownMinutes),
    [alerts, defaultCooldownMinutes]
  );

  const filteredAlerts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return deduplicatedAlerts.filter((alert) => {
      if (tierFilter !== 'all' && alert.tier !== tierFilter) return false;
      if (!q) return true;
      return (
        alert.code.toLowerCase().includes(q) ||
        alert.cooldown_key.toLowerCase().includes(q) ||
        alert.title.toLowerCase().includes(q) ||
        alert.message.toLowerCase().includes(q)
      );
    });
  }, [deduplicatedAlerts, tierFilter, searchQuery]);

  const activeAlert =
    filteredAlerts.find((a) => a.id === selectedAlertId) || filteredAlerts[0] || null;
  const activeTriggered = activeAlert
    ? isAlertRuleTriggered(activeAlert, snapshot, config)
    : false;
  const activeWebhookBadge = activeAlert
    ? getWebhookStatusDisplay(activeAlert.webhook_status)
    : null;

  const activeSnapshot = (activeAlert?.payload?.snapshot ?? null) as Record<string, number> | null;
  const activeGuidance = (activeAlert?.payload?.analyst_guidance ?? null) as {
    macro_channel?: {
      regime?: string;
      gold_bias?: string;
      summary?: string;
      yield_delta_bps?: number;
      dxy_delta?: number;
    };
    cot_positioning?: {
      regime?: string;
      risk_profile?: string;
      summary?: string;
      net_managed_money?: number;
      net_pct_oi?: number;
    };
  } | null;

  const handleDispatchTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setTestingWebhook(true);
    setWebhookFeedback(null);
    try {
      const result = await onTestWebhook(webhookInput.trim());
      setWebhookFeedback({ ok: result.ok, text: result.detail });
    } finally {
      setTestingWebhook(false);
    }
  };

  const handleSaveOnly = async () => {
    if (!onSaveWebhook) return;
    setSavingWebhook(true);
    setWebhookFeedback(null);
    try {
      const result = await onSaveWebhook(webhookInput.trim());
      setWebhookFeedback({ ok: result.ok, text: result.detail });
    } finally {
      setSavingWebhook(false);
    }
  };

  const handleClearTarget = async () => {
    if (!onClearWebhook) return;
    setSavingWebhook(true);
    setWebhookFeedback(null);
    try {
      const result = await onClearWebhook();
      setWebhookInput('');
      setWebhookFeedback({ ok: result.ok, text: result.detail });
    } finally {
      setSavingWebhook(false);
    }
  };

  const handleCopyJson = async (alert: MacroAlert) => {
    try {
      await navigator.clipboard.writeText(formatAlertJson(alert));
      setCopiedId(alert.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard may be blocked in restricted contexts
    }
  };

  return (
    <div className="space-y-6">
      {/* Webhook Dispatcher Control Bar */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Webhook Dispatcher &amp; Operational Guardrails
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Scoping cooldowns ({defaultCooldownMinutes}m) by rule and bias direction. Cooldown timestamps are recorded only after a confirmed 2xx delivery; HTTP 429 Retry-After and 503 responses trigger automatic backoff retries.
            </p>
          </div>
          <div className="text-xs font-mono text-slate-600 tabular-nums text-right">
            <div>
              Target: {scheduler.webhook_configured ? scheduler.webhook_url_masked : 'Dry run (no URL configured)'}
            </div>
            <div className="text-slate-500 mt-0.5">
              Bearer auth token: {scheduler.webhook_auth_configured ? 'Configured (.env)' : 'Not set'}
            </div>
          </div>
        </div>

        <form onSubmit={handleDispatchTest} className="mt-4 flex flex-col sm:flex-row gap-2.5">
          <div className="flex-1 min-w-0">
            <label htmlFor="webhook-url-input" className="sr-only">
              Webhook Target URL (optional for dry run)
            </label>
            <input
              id="webhook-url-input"
              type="url"
              placeholder="https://discord.com/api/webhooks/... (leave blank to test saved target)"
              value={webhookInput}
              onChange={(e) => setWebhookInput(e.target.value)}
              className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onSaveWebhook && (
              <button
                type="button"
                onClick={handleSaveOnly}
                disabled={savingWebhook || testingWebhook || !webhookInput.trim()}
                className="inline-flex items-center justify-center px-3.5 py-2 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
              >
                <span>{savingWebhook ? 'Saving...' : 'Save URL'}</span>
              </button>
            )}
            <button
              type="submit"
              disabled={testingWebhook || savingWebhook}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>{testingWebhook ? 'Dispatching...' : 'Test Webhook'}</span>
            </button>
            {onClearWebhook && scheduler.webhook_configured && (
              <button
                type="button"
                onClick={handleClearTarget}
                disabled={savingWebhook || testingWebhook}
                className="inline-flex items-center justify-center px-3 py-2 text-sm font-medium text-slate-600 hover:text-red-700 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
              >
                <span>Disconnect</span>
              </button>
            )}
          </div>
        </form>

        <p className="mt-2.5 text-xs text-slate-500 leading-relaxed">
          Discord setup: open your Discord channel →{' '}
          <span className="font-medium text-slate-700">Edit Channel → Integrations → Webhooks → Copy Webhook URL</span>{' '}
          (starts with <span className="font-mono text-slate-700">https://discord.com/api/webhooks/</span>).
          {!scheduler.running &&
            ' Automated background updates also require starting the Scheduled Runner in Runner & Logs.'}
        </p>

        {webhookFeedback && (
          <p
            aria-live="polite"
            className={`mt-3 text-xs font-mono ${
              webhookFeedback.ok ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {webhookFeedback.text}
          </p>
        )}
      </section>

      {/* Filters & Alert Inspector Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg flex flex-col overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Filter alerts by tier"
              className="flex items-center gap-1 p-1 bg-slate-100 rounded-md"
            >
              {(['all', 1, 2, 3, 4] as const).map((tier) => (
                <button
                  key={String(tier)}
                  type="button"
                  onClick={() => setTierFilter(tier)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                    tierFilter === tier
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tier === 'all' ? 'All Tiers' : `Tier ${tier}`}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
              <label htmlFor="alert-search" className="sr-only">
                Search alerts
              </label>
              <input
                id="alert-search"
                type="search"
                placeholder="Filter code or bias..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full sm:w-48 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
              />
              {alerts.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAlerts}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 border border-slate-200 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          {filteredAlerts.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm text-slate-600">No alerts match the current filter.</p>
              <p className="text-xs text-slate-500 mt-1">
                Trigger a check or adjust the tier filter above.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
              {filteredAlerts.map((alert) => {
                const isSelected = activeAlert?.id === alert.id;
                const triggered = isAlertRuleTriggered(alert, snapshot, config);
                const webhookBadge = getWebhookStatusDisplay(alert.webhook_status);
                return (
                  <li key={alert.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedAlertId(alert.id)}
                      className={`w-full text-left px-5 py-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-600 ${
                        isSelected ? 'bg-amber-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs">
                        <span
                          className={
                            alert.tier === 1
                              ? 'font-semibold text-red-700'
                              : alert.tier === 2 || alert.tier === 4
                                ? 'font-semibold text-amber-700'
                                : 'font-semibold text-slate-800'
                          }
                        >
                          {getTierLabel(alert.tier)}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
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
                            className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-mono font-medium whitespace-nowrap ${webhookBadge.toneClass}`}
                          >
                            {webhookBadge.label}
                          </span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {new Date(alert.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                      </div>
                      <p className="text-sm font-medium text-slate-900 mt-1.5 break-words">
                        {alert.title}
                      </p>
                      <div className="mt-1 text-xs text-slate-600 font-mono tabular-nums break-all">
                        {alert.cooldown_key} · {alert.metric_value} (Trigger {alert.threshold_value})
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <figure className="mt-auto border-t border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <figcaption className="text-xs font-medium text-slate-700">
                XAU/USD Physical Gold Bullion Reference
              </figcaption>
              <a
                href="/assets/aistudio/Marco_Gold_fad292a4.pdf"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-mono text-amber-700 hover:text-amber-800 hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
              >
                Open Source PDF
              </a>
            </div>
            <img
              src="/assets/marco_gold_bars.png"
              alt="Stacked physical gold bullion bars from the attached Marco Gold document"
              className="w-full h-64 sm:h-72 object-cover object-center rounded-md border border-slate-200 bg-stone-100"
            />
          </figure>
        </section>

        {/* Human-Readable Alert Briefing & Analyst Breakdown (Raw JSON concealed behind toggle) */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-5">
          {activeAlert ? (
            <div className="flex flex-col h-full gap-5">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <span
                    className={`text-xs font-semibold ${
                      activeAlert.tier === 1
                        ? 'text-red-700'
                        : activeAlert.tier === 2 || activeAlert.tier === 4
                          ? 'text-amber-700'
                          : 'text-slate-800'
                    }`}
                  >
                    {getTierLabel(activeAlert.tier)} · {activeAlert.bias_direction.replace('_', ' ')}
                  </span>
                  <h3 className="font-display text-base font-semibold text-slate-900 mt-0.5">
                    {activeAlert.title}
                  </h3>
                  <p className="text-xs text-slate-500 font-mono mt-0.5 tabular-nums">
                    Observed {new Date(activeAlert.timestamp).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onEmailAlert(activeAlert)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                  >
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Email</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyJson(activeAlert)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{copiedId === activeAlert.id ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {/* Trigger Explanation & Delivery Status */}
              <div className="space-y-3 text-sm text-slate-700">
                <p className="leading-relaxed">{activeAlert.message}</p>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
                  <div>
                    <div className="text-slate-500">Observed Metric</div>
                    <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                      {activeAlert.metric_value}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Configured Trigger</div>
                    <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                      {activeAlert.threshold_value}
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-md bg-slate-50 border border-slate-200 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">Rule &amp; Webhook Status</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-mono font-semibold tracking-tight whitespace-nowrap ${
                          activeTriggered
                            ? 'bg-amber-50 text-amber-900 border-amber-300'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {activeTriggered ? 'TRIGGERED' : 'BELOW THRESHOLD'}
                      </span>
                      {activeWebhookBadge && (
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-mono font-medium whitespace-nowrap ${activeWebhookBadge.toneClass}`}
                        >
                          {activeWebhookBadge.label}
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-slate-600 font-mono leading-relaxed">
                    {activeAlert.webhook_detail || 'Dry-run evaluation'}
                  </p>
                </div>
              </div>

              {/* Snapshot Telemetry Grid */}
              {activeSnapshot && (
                <div className="pt-3 border-t border-slate-100 space-y-2.5">
                  <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                    Snapshot Readings at Trigger
                  </h4>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs font-mono tabular-nums">
                    <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                      <span className="text-slate-500">XAU/USD Spot</span>
                      <span className="font-semibold text-slate-900">
                        ${Number(activeSnapshot.xauusd_spot ?? 0).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                      <span className="text-slate-500">DFII10 Real</span>
                      <span className="font-semibold text-slate-900">
                        {Number(activeSnapshot.dfii10_pct ?? 0).toFixed(2)}%
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                      <span className="text-slate-500">USD (DXY)</span>
                      <span className="font-semibold text-slate-900">
                        {Number(activeSnapshot.dxy ?? 0).toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                      <span className="text-slate-500">Fed 25 / 50 bp</span>
                      <span className="font-semibold text-slate-900">
                        {Number(activeSnapshot.fed_25bps_prob_pct ?? 0).toFixed(0)}% /{' '}
                        {Number(activeSnapshot.fed_50bps_tail_pct ?? 0).toFixed(0)}%
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Support</span>
                      <span className="text-slate-800">
                        ${Number(activeSnapshot.xauusd_support ?? 0).toFixed(0)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Resistance</span>
                      <span className="text-slate-800">
                        ${Number(activeSnapshot.xauusd_resistance ?? 0).toFixed(0)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Cross-Asset Channel & COT Positioning Summary */}
              {(activeGuidance?.macro_channel || activeGuidance?.cot_positioning) && (
                <div className="pt-3 border-t border-slate-100 space-y-3 text-xs">
                  {activeGuidance.macro_channel && (
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">Macro Channel</span>
                        <span className="font-mono text-amber-800 font-medium">
                          {activeGuidance.macro_channel.gold_bias}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-600 leading-relaxed">
                        {activeGuidance.macro_channel.summary}
                      </p>
                    </div>
                  )}

                  {activeGuidance.cot_positioning && (
                    <div className="pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">CFTC COT Positioning</span>
                        <span className="font-mono text-slate-700 font-medium tabular-nums">
                          {Number(activeGuidance.cot_positioning.net_pct_oi ?? 0).toFixed(2)}% OI
                        </span>
                      </div>
                      <p className="mt-1 text-slate-600 leading-relaxed">
                        {activeGuidance.cot_positioning.summary}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Concealed Raw JSON Toggle */}
              <div className="mt-auto pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowRawJson((v) => !v)}
                  aria-expanded={showRawJson}
                  className="w-full inline-flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                >
                  <span className="inline-flex items-center gap-2">
                    <Code2 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <span>{showRawJson ? 'Hide Webhook JSON Payload' : 'Inspect Webhook JSON Payload'}</span>
                  </span>
                  {showRawJson ? (
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>

                {showRawJson && (
                  <pre className="mt-2.5 max-h-64 bg-slate-950 text-slate-100 p-3.5 rounded-md text-[11px] font-mono overflow-auto leading-relaxed">
                    {formatAlertJson(activeAlert)}
                  </pre>
                )}
              </div>
            </div>
          ) : (
            <div className="py-16 text-center text-sm text-slate-500">
              Select an alert to inspect its macro breakdown and delivery audit.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
