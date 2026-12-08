import express from 'express';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import {
  CONFIG_KEYS,
  DEFAULT_ALERT_CONFIG,
  deduplicateAlertsByCooldown,
  evaluateMacroSnapshot,
  validateAlertConfig,
} from './src/engine/macroMonitor.ts';
import {
  classifyMacroChannel,
  evaluateCotPositioning,
} from './src/engine/channelAndCot.ts';
import {
  buildDigestWebhookPayload,
  type DigestTimeframe,
  renderDigestText,
  TIMEFRAME_SUMMARIES,
} from './src/engine/minibotDigest.ts';
import {
  evaluateMonthlyNews,
  getActiveMonthChecklist,
  RECURRING_MONTHLY_CATALYSTS,
} from './src/engine/monthlyCycle.ts';
import {
  getNavigatorData,
  type NavigatorSection,
  renderNavigatorPanel,
} from './src/engine/navigatorPanel.ts';
import { fetchFredDfii10 } from './src/server/fredAdapter.ts';
import {
  buildFallbackXauChart,
  fetchDxyQuote,
  fetchLiveFedProbabilities,
  fetchPublicDxyQuote,
  fetchPublicXauUsdQuote,
  fetchXauChartSeries,
  fetchXauUsdQuote,
  isSafeFeedUrl,
} from './src/server/marketFeeds.ts';
import {
  buildDailyArticlesWebhookPayload,
  fetchDailyDomainArticles,
} from './src/server/newsFeeds.ts';
import type {
  AlertConfig,
  ConfigSource,
  DailyArticle,
  DailyArticlesResponse,
  FeedStatusItem,
  MacroAlert,
  MacroSnapshot,
  MonitorDashboardState,
  MonthlyCycleState,
  MonthlyEventEvaluation,
  NotificationRecord,
  RunLogEntry,
  SnapshotInputOverride,
  XauChartResponse,
  XauChartTimeframe,
} from './src/types/macro.ts';

dotenv.config();

const PORT = 3000;
const ROOT_DIR = process.cwd();
const STATE_DIR = path.resolve(ROOT_DIR, process.env.STATE_DIR || process.env.MACRO_STATE_DIR || 'state');
const LOG_DIR = path.resolve(ROOT_DIR, process.env.LOG_DIR || process.env.MACRO_LOG_DIR || 'logs');
const CONFIG_PATH = path.resolve(
  ROOT_DIR,
  process.env.CONFIG_PATH || process.env.MACRO_CONFIG_PATH || 'config/thresholds.json'
);
const STATE_FILE = path.join(STATE_DIR, 'monitor_state.json');
const LOCK_FILE = path.join(STATE_DIR, 'runner.lock');
const LOG_FILE = path.join(LOG_DIR, 'runner_events.json');
const DELIVERIES_LOG_FILE = path.join(LOG_DIR, 'alert_deliveries.jsonl');
const POSTED_ARTICLES_FILE = path.join(STATE_DIR, 'posted_articles.json');
const MONTHLY_EVENTS_FILE = path.join(STATE_DIR, 'monthly_events.json');
const NOTIFICATIONS_FILE = path.join(STATE_DIR, 'notifications.json');
const WEBHOOK_CONFIG_FILE = path.join(STATE_DIR, 'webhook_config.json');

const ENV_MAP: Partial<Record<keyof AlertConfig, string>> = {
  real_yield_move_bps_trigger: 'MACRO_REAL_YIELD_MOVE_BPS',
  real_yield_high_level_pct: 'MACRO_REAL_YIELD_HIGH_PCT',
  dxy_upper_break: 'MACRO_DXY_UPPER_BREAK',
  dxy_lower_break: 'MACRO_DXY_LOWER_BREAK',
  fed_prob_shift_pct_trigger: 'MACRO_FED_PROB_SHIFT_PCT',
  fed_50bps_tail_trigger_pct: 'MACRO_FED_50BPS_TAIL_PCT',
  event_surprise_trigger: 'MACRO_EVENT_SURPRISE_TRIGGER',
};

function ensureDirs(): void {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.mkdirSync(LOG_DIR, { recursive: true });
  } catch {
    // Non-fatal if filesystem is read-only
  }
}

function atomicWriteJson(targetPath: string, data: unknown): void {
  try {
    ensureDirs();
    const tmpPath = `${targetPath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmpPath, targetPath);
  } catch {
    // Keep runtime functional even if disk persistence is unavailable
  }
}

function appendDeliveryAudit(entry: Record<string, unknown>): void {
  try {
    ensureDirs();
    fs.appendFileSync(DELIVERIES_LOG_FILE, `${JSON.stringify(entry)}\n`, 'utf-8');
  } catch {
    // Non-fatal
  }
}

function resolveAlertConfig(): {
  config: AlertConfig;
  sources: Record<keyof AlertConfig, ConfigSource>;
} {
  const sources: Record<keyof AlertConfig, ConfigSource> = {
    real_yield_move_bps_trigger: 'default',
    real_yield_high_level_pct: 'default',
    dxy_upper_break: 'default',
    dxy_lower_break: 'default',
    fed_prob_shift_pct_trigger: 'default',
    fed_50bps_tail_trigger_pct: 'default',
    event_surprise_trigger: 'default',
    xau_default_support: 'default',
    xau_default_resistance: 'default',
    default_cooldown_minutes: 'default',
    request_timeout_sec: 'default',
  };

  const merged: Record<string, unknown> = { ...DEFAULT_ALERT_CONFIG };

  if (fs.existsSync(CONFIG_PATH)) {
    try {
      const rawJson = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8')) as Record<string, unknown>;
      for (const key of CONFIG_KEYS) {
        if (key in rawJson) {
          merged[key] = rawJson[key];
          sources[key] = 'json';
        }
      }
    } catch {
      // Ignore malformed file on boot, fallback to defaults
    }
  }

  for (const key of CONFIG_KEYS) {
    const envVar = ENV_MAP[key];
    if (!envVar) continue;
    const envVal = process.env[envVar];
    if (envVal !== undefined && envVal.trim() !== '') {
      const num = Number(envVal);
      if (Number.isFinite(num)) {
        merged[key] = num;
        sources[key] = 'env';
      }
    }
  }

  const validated = validateAlertConfig(merged);
  if (validated.ok) {
    return { config: validated.config, sources };
  }
  return { config: { ...DEFAULT_ALERT_CONFIG }, sources };
}

function maskWebhookUrl(url: string): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    const pathSuffix = parsed.pathname.length > 10 ? `${parsed.pathname.slice(0, 8)}...` : parsed.pathname;
    return `${parsed.protocol}//${parsed.host}${pathSuffix}`;
  } catch {
    return 'configured';
  }
}

function isMisconfiguredWebpageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname || '/';
    const nonWebhookHosts = new Set([
      'finance.yahoo.com',
      'www.yahoo.com',
      'yahoo.com',
      'fred.stlouisfed.org',
      'www.google.com',
      'google.com',
      'www.bloomberg.com',
      'bloomberg.com',
      'www.reuters.com',
      'reuters.com',
    ]);
    return nonWebhookHosts.has(host) && (pathname === '/' || pathname === '');
  } catch {
    return false;
  }
}

function isSafeWebhookUrl(rawUrl: string): { ok: boolean; reason?: string } {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, reason: 'Webhook URL must use http or https.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('169.254.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.internal') ||
      host.endsWith('.local')
    ) {
      return { ok: false, reason: 'Private, loopback, and metadata addresses are blocked.' };
    }
    if (isMisconfiguredWebpageUrl(rawUrl)) {
      return {
        ok: false,
        reason:
          'URL points to a public website homepage, not a webhook endpoint. Use a Discord/Slack/API webhook URL or leave blank for Dry Run.',
      };
    }
    if (
      (host === 'discord.com' ||
        host === 'discordapp.com' ||
        host === 'ptb.discord.com' ||
        host === 'canary.discord.com') &&
      parsed.pathname.startsWith('/channels/')
    ) {
      return {
        ok: false,
        reason:
          'That is a Discord channel link, not a Webhook URL. In Discord, open Channel Settings -> Integrations -> Webhooks -> Copy Webhook URL (https://discord.com/api/webhooks/...).',
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'Invalid URL syntax.' };
  }
}

function isDiscordWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return (
      (host === 'discord.com' || host === 'discordapp.com' || host === 'ptb.discord.com' || host === 'canary.discord.com') &&
      parsed.pathname.startsWith('/api/webhooks/')
    );
  } catch {
    return false;
  }
}

function formatWebhookBody(url: string, payload: Record<string, unknown>): Record<string, unknown> {
  if (!isDiscordWebhookUrl(url)) {
    return payload;
  }

  const guidance = payload.analyst_guidance as Record<string, unknown> | undefined;
  if (guidance && typeof guidance.recommended_action === 'string' && guidance.recommended_action.trim()) {
    return {
      username: 'MARC Gold Minibot',
      content: guidance.recommended_action.trim().slice(0, 1900),
    };
  }

  const tier = payload.tier ?? 'Alert';
  const code = String(payload.code ?? 'MACRO_ALERT');
  const title = String(payload.title ?? 'MARC Gold Alert');
  const message = String(payload.message ?? '');
  const isFallback = Boolean(payload.is_fallback);
  const content = `**[Tier ${tier}] ${title}**\n${message}\n\`${code}\`${isFallback ? ' · UNVERIFIED / STALE FALLBACK' : ''}`.trim();

  return {
    username: 'MARC Gold Monitor',
    content: (content || 'MARC Gold Macro Monitor Update').slice(0, 1900),
  };
}

async function dispatchWebhookWithRetry(
  url: string,
  payload: Record<string, unknown>,
  authToken: string,
  timeoutSec: number,
  maxAttempts = 3
): Promise<{ status: 'delivered' | 'failed'; attempts: number; detail: string }> {
  const check = isSafeWebhookUrl(url);
  if (!check.ok) {
    return { status: 'failed', attempts: 0, detail: check.reason || 'Blocked URL' };
  }

  const isDiscord = isDiscordWebhookUrl(url);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': 'GoldMacroAnalystMonitor/1.0',
  };
  if (authToken && !isDiscord) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const bodyPayload = formatWebhookBody(url, payload);

  let lastError = 'Unknown delivery error';
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1500, timeoutSec * 1000));
    try {
      const res = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers,
        body: JSON.stringify(bodyPayload),
      });
      clearTimeout(timer);

      if (res.ok) {
        return {
          status: 'delivered',
          attempts: attempt,
          detail: `HTTP ${res.status} on attempt ${attempt}`,
        };
      }

      lastError = `HTTP ${res.status}`;
      if (res.status === 429 && attempt < maxAttempts) {
        const retryAfterRaw = res.headers.get('Retry-After');
        const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : NaN;
        const waitMs = Number.isFinite(retryAfterSec)
          ? Math.min(5000, Math.max(250, retryAfterSec * 1000))
          : 500 * attempt;
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        continue;
      }
      if (res.status !== 503 && res.status < 500) {
        break;
      }
    } catch (err) {
      clearTimeout(timer);
      lastError = err instanceof Error ? err.message : 'Request failed';
    }

    if (attempt < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
    }
  }

  return {
    status: 'failed',
    attempts: maxAttempts,
    detail: `Failed after ${maxAttempts} attempts (${lastError}); cooldown NOT recorded per guardrail.`,
  };
}

// Runtime State
const initialConfigResolution = resolveAlertConfig();
const parsedEnvInterval = Number(
  process.env.MONITOR_INTERVAL_SECONDS || process.env.MACRO_INTERVAL_SECONDS || 300
);
const defaultInterval =
  Number.isFinite(parsedEnvInterval) && parsedEnvInterval >= 15 ? parsedEnvInterval : 300;

interface PersistedWebhookConfig {
  webhook_url?: string;
  auto_post_daily_articles?: boolean;
}

function loadPersistedWebhookSettings(): PersistedWebhookConfig {
  try {
    if (!fs.existsSync(WEBHOOK_CONFIG_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(WEBHOOK_CONFIG_FILE, 'utf-8')) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as PersistedWebhookConfig;
  } catch {
    return {};
  }
}

function savePersistedWebhookSettings(patch: PersistedWebhookConfig): void {
  const current = loadPersistedWebhookSettings();
  atomicWriteJson(WEBHOOK_CONFIG_FILE, { ...current, ...patch });
}

const persistedWebhookSettings = loadPersistedWebhookSettings();
const rawEnvAlertUrl = (process.env.ALERT_WEBHOOK_URL || '').trim();
const rawEnvDiscordUrl = (process.env.DISCORD_WEBHOOK_URL || '').trim();
const rawSavedWebhookUrl = (persistedWebhookSettings.webhook_url || '').trim();

let runtimeWebhookUrl = [rawEnvAlertUrl, rawEnvDiscordUrl, rawSavedWebhookUrl].find(
  (candidate) => Boolean(candidate) && isSafeWebhookUrl(candidate).ok
) || '';
const webhookAuthToken = (process.env.ALERT_WEBHOOK_AUTH_TOKEN || '').trim();
let lockActive = false;
let loopTimer: ReturnType<typeof setInterval> | null = null;

const runtimeState: MonitorDashboardState = {
  snapshot: {
    timestamp: new Date().toISOString(),
    dfii10_pct: 2.89,
    dfii10_prev_pct: 2.95,
    dfii10_move_bps: -6.0,
    dfii10_observation_date: '2026-12-04',
    dxy: 104.9,
    fed_25bps_prob_pct: 91.0,
    fed_25bps_prev_prob_pct: 91.0,
    fed_50bps_tail_pct: 5.0,
    xauusd_spot: 3653.4,
    xauusd_support: initialConfigResolution.config.xau_default_support,
    xauusd_resistance: initialConfigResolution.config.xau_default_resistance,
    event_name: 'FOMC Dec 9 & CPI Dec 10 Window',
    event_surprise_z: 0.0,
    is_fallback: true,
    stale_feeds: ['DXY', 'Fed 25/50 bps Probabilities', 'XAU/USD'],
    feeds: [],
  },
  dfii10_series: [],
  config: initialConfigResolution.config,
  config_sources: initialConfigResolution.sources,
  alerts: [],
  cooldowns: {},
  run_logs: [],
  scheduler: {
    running: false,
    interval_seconds: defaultInterval,
    last_run_at: null,
    next_run_at: null,
    lock_active: false,
    webhook_configured: Boolean(runtimeWebhookUrl),
    webhook_url_masked: maskWebhookUrl(runtimeWebhookUrl),
    webhook_auth_configured: Boolean(webhookAuthToken),
    dxy_feed_configured: isSafeFeedUrl((process.env.DXY_FEED_URL || '').trim()).ok,
    xau_feed_configured: isSafeFeedUrl((process.env.XAU_USD_FEED_URL || '').trim()).ok,
    fred_key_configured: Boolean((process.env.FRED_API_KEY || '').trim()),
    market_key_configured: Boolean((process.env.MARKET_DATA_API_KEY || '').trim()),
    auto_post_daily_articles:
      process.env.AUTO_POST_DAILY_ARTICLES !== undefined
        ? process.env.AUTO_POST_DAILY_ARTICLES === 'true'
        : Boolean(persistedWebhookSettings.auto_post_daily_articles),
  },
  monthly_cycle: {
    ...getActiveMonthChecklist(),
    logged_events: [],
  },
};

let postedArticlesMap: Record<string, string> = {};
let cachedArticlesState: Omit<DailyArticlesResponse, 'auto_post_enabled'> | null = null;
const ARTICLES_CACHE_TTL_MS = 5 * 60 * 1000;
const xauChartCache = new Map<XauChartTimeframe, { data: XauChartResponse; cachedAtMs: number }>();
const XAU_CHART_CACHE_TTL_MS = 5 * 1000;

function loadMonthlyCycleState(): MonthlyCycleState {
  const checklist = getActiveMonthChecklist();
  let loggedEvents: MonthlyEventEvaluation[] = [];
  try {
    if (fs.existsSync(MONTHLY_EVENTS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(MONTHLY_EVENTS_FILE, 'utf-8')) as unknown;
      if (Array.isArray(parsed)) {
        loggedEvents = parsed.filter(
          (item): item is MonthlyEventEvaluation =>
            Boolean(item) &&
            typeof item === 'object' &&
            (!('month_label' in item) || (item as MonthlyEventEvaluation).month_label === checklist.active_month)
        );
      }
    }
  } catch {
    // Ignore malformed monthly_events.json
  }
  return {
    active_month: checklist.active_month,
    recurring_catalysts: RECURRING_MONTHLY_CATALYSTS,
    logged_events: loggedEvents,
  };
}

function appendMonthlyEventToFile(evaluation: MonthlyEventEvaluation): MonthlyCycleState {
  let allEvents: MonthlyEventEvaluation[] = [];
  try {
    if (fs.existsSync(MONTHLY_EVENTS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(MONTHLY_EVENTS_FILE, 'utf-8')) as unknown;
      if (Array.isArray(parsed)) {
        allEvents = parsed.filter((item): item is MonthlyEventEvaluation => Boolean(item) && typeof item === 'object');
      }
    }
  } catch {
    allEvents = [];
  }
  allEvents.push(evaluation);
  atomicWriteJson(MONTHLY_EVENTS_FILE, allEvents);
  const nextCycle = loadMonthlyCycleState();
  runtimeState.monthly_cycle = nextCycle;
  return nextCycle;
}

function loadNotificationRecords(): NotificationRecord[] {
  try {
    if (!fs.existsSync(NOTIFICATIONS_FILE)) return [];
    const raw = JSON.parse(fs.readFileSync(NOTIFICATIONS_FILE, 'utf-8')) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (row): row is NotificationRecord =>
          Boolean(row) &&
          typeof row === 'object' &&
          typeof (row as NotificationRecord).id === 'string' &&
          typeof (row as NotificationRecord).title === 'string'
      )
      .map((row) => ({
        id: String(row.id),
        title: String(row.title),
        category: String(row.category || 'macro_update'),
        created_at_utc: String(row.created_at_utc || new Date().toISOString()),
        read: Boolean(row.read),
        url: typeof row.url === 'string' ? row.url : '',
        details: typeof row.details === 'string' ? row.details : '',
      }));
  } catch {
    return [];
  }
}

function saveNotificationRecords(records: NotificationRecord[]): void {
  atomicWriteJson(NOTIFICATIONS_FILE, records.slice(0, 100));
}

async function pushNotificationRecord(input: {
  title: string;
  category: string;
  details?: string;
  url?: string;
}): Promise<{ unread_count: number; badge_display: string; record: NotificationRecord }> {
  const records = loadNotificationRecords();
  const nowIso = new Date().toISOString();
  const cleanTitle = input.title.trim();
  const cleanCategory = input.category.trim() || 'macro_update';

  const latest = records[0];
  if (
    latest &&
    !latest.read &&
    latest.title === cleanTitle &&
    latest.category === cleanCategory &&
    Date.now() - new Date(latest.created_at_utc).getTime() < 60_000
  ) {
    const unread = records.filter((r) => !r.read).length;
    return {
      unread_count: unread,
      badge_display: unread > 99 ? '99+' : String(unread),
      record: latest,
    };
  }

  const rec: NotificationRecord = {
    id: `notif-${records.length + 1}-${Date.now()}`,
    title: cleanTitle,
    category: cleanCategory,
    created_at_utc: nowIso,
    read: false,
    url: (input.url || '').trim(),
    details: (input.details || '').trim(),
  };
  const updated = [rec, ...records].slice(0, 100);
  saveNotificationRecords(updated);

  const unreadCount = updated.filter((r) => !r.read).length;
  const badgeDisplay = unreadCount > 99 ? '99+' : String(unreadCount);

  const discordUrl = (process.env.DISCORD_WEBHOOK_URL || '').trim();
  if (discordUrl && discordUrl !== runtimeWebhookUrl && isDiscordWebhookUrl(discordUrl)) {
    const safeCheck = isSafeWebhookUrl(discordUrl);
    if (safeCheck.ok) {
      const embed: Record<string, unknown> = {
        title: rec.title,
        description: rec.details || `Category: \`${rec.category}\``,
        color: 0xef4444,
        timestamp: rec.created_at_utc,
        fields: [
          { name: 'Category', value: `\`${rec.category}\``, inline: true },
          { name: 'Unread Badge', value: `**${badgeDisplay}**`, inline: true },
        ],
      };
      if (rec.url) embed.url = rec.url;
      void fetch(discordUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'GoldMacroMonitor/1.0' },
        body: JSON.stringify({
          content: `**New Update (${badgeDisplay} unread)**`,
          embeds: [embed],
        }),
      }).catch(() => undefined);
    }
  }

  return { unread_count: unreadCount, badge_display: badgeDisplay, record: rec };
}

function markNotificationsReadInFile(opts: { id?: string; all?: boolean }) {
  const records = loadNotificationRecords();
  const markedIds: string[] = [];
  for (const rec of records) {
    if (opts.all || (opts.id !== undefined && rec.id === opts.id)) {
      rec.read = true;
      markedIds.push(rec.id);
    }
  }
  saveNotificationRecords(records);
  const unreadCount = records.filter((r) => !r.read).length;
  return {
    file: NOTIFICATIONS_FILE,
    marked_ids: markedIds,
    unread_count: unreadCount,
    badge_display: unreadCount > 99 ? '99+' : String(unreadCount),
    notifications: records.slice(0, 50),
  };
}

function loadPostedArticlesMap(): void {
  try {
    if (fs.existsSync(POSTED_ARTICLES_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(POSTED_ARTICLES_FILE, 'utf-8')) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        postedArticlesMap = parsed as Record<string, string>;
      }
    }
  } catch {
    // Ignore corrupt posted-articles cache
  }
}

function savePostedArticlesMap(): void {
  atomicWriteJson(POSTED_ARTICLES_FILE, postedArticlesMap);
}

async function getOrRefreshDailyArticles(force = false): Promise<DailyArticlesResponse> {
  const nowMs = Date.now();
  const isFresh =
    !force &&
    cachedArticlesState &&
    nowMs - new Date(cachedArticlesState.fetched_at).getTime() < ARTICLES_CACHE_TTL_MS;

  if (!isFresh) {
    cachedArticlesState = await fetchDailyDomainArticles({
      timeoutSec: runtimeState.config.request_timeout_sec,
      postedMap: postedArticlesMap,
    });
  } else if (cachedArticlesState) {
    cachedArticlesState = {
      ...cachedArticlesState,
      articles: cachedArticlesState.articles.map((art) => ({
        ...art,
        posted_to_webhook: Boolean(postedArticlesMap[art.id]),
        posted_at: postedArticlesMap[art.id] ?? null,
      })),
    };
  }

  return {
    fetched_at: cachedArticlesState?.fetched_at ?? new Date().toISOString(),
    auto_post_enabled: Boolean(runtimeState.scheduler.auto_post_daily_articles),
    articles: cachedArticlesState?.articles ?? [],
    sources: cachedArticlesState?.sources ?? [],
  };
}

async function autoPostNewDailyArticles(): Promise<void> {
  if (!runtimeState.scheduler.auto_post_daily_articles || !runtimeWebhookUrl) return;
  const data = await getOrRefreshDailyArticles(false);
  const unposted = data.articles.filter((a) => !postedArticlesMap[a.id]).slice(0, 5);
  if (unposted.length === 0) return;

  const payload = buildDailyArticlesWebhookPayload(unposted, 'daily_digest');
  const delivery = await dispatchWebhookWithRetry(
    runtimeWebhookUrl,
    payload,
    webhookAuthToken,
    runtimeState.config.request_timeout_sec,
    3
  );
  if (delivery.status === 'delivered') {
    const nowIso = new Date().toISOString();
    for (const art of unposted) {
      postedArticlesMap[art.id] = nowIso;
    }
    savePostedArticlesMap();
    appendDeliveryAudit({
      timestamp: nowIso,
      channel: 'webhook',
      code: 'DAILY_ARTICLES_AUTO_POST',
      article_count: unposted.length,
      status: delivery.status,
      detail: delivery.detail,
    });
  }
}

function loadPersistedState(): void {
  loadPostedArticlesMap();
  runtimeState.monthly_cycle = loadMonthlyCycleState();
  try {
    if (fs.existsSync(STATE_FILE)) {
      const saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8')) as Partial<MonitorDashboardState>;
      if (saved.alerts && Array.isArray(saved.alerts)) {
        const sanitizedAlerts = runtimeWebhookUrl
          ? saved.alerts
          : saved.alerts.filter(
              (a) => !(a.webhook_status === 'failed' && a.webhook_detail?.includes('HTTP 401'))
            );
        runtimeState.alerts = deduplicateAlertsByCooldown(
          sanitizedAlerts,
          runtimeState.config.default_cooldown_minutes
        ).slice(0, 100);
      }
      if (saved.cooldowns && typeof saved.cooldowns === 'object') {
        runtimeState.cooldowns = saved.cooldowns;
      }
      if (saved.run_logs && Array.isArray(saved.run_logs)) {
        runtimeState.run_logs = saved.run_logs.slice(0, 60);
      }
    }
  } catch {
    // Ignore corrupt state file on startup
  }
}

async function executeMonitorCycle(options: {
  mode: 'once' | 'loop' | 'manual_eval';
  override?: SnapshotInputOverride;
  bypassCooldown?: boolean;
}): Promise<{ alerts_emitted: number; alerts_suppressed: number }> {
  if (lockActive) {
    return { alerts_emitted: 0, alerts_suppressed: 0 };
  }

  lockActive = true;
  runtimeState.scheduler.lock_active = true;
  const startedAt = Date.now();

  try {
    ensureDirs();
    fs.writeFileSync(LOCK_FILE, String(process.pid), 'utf-8');
  } catch {
    // Non-fatal
  }

  try {
    const timeoutSec = runtimeState.config.request_timeout_sec;
    const timeoutMs = Math.max(1500, timeoutSec * 1000);
    const rawDxyUrl = (process.env.DXY_FEED_URL || '').trim();
    const rawXauUrl = (process.env.XAU_USD_FEED_URL || '').trim();
    const hasValidCustomDxy = Boolean(rawDxyUrl) && isSafeFeedUrl(rawDxyUrl).ok;
    const hasValidCustomXau = Boolean(rawXauUrl) && isSafeFeedUrl(rawXauUrl).ok;

    const resolveDxy = async () => {
      if (hasValidCustomDxy) {
        const customRes = await fetchDxyQuote({
          fallbackDxy: runtimeState.snapshot.dxy,
          timeoutSec,
        });
        if (!customRes.isFallback) return customRes;
      }
      return fetchPublicDxyQuote({
        fallbackDxy: runtimeState.snapshot.dxy,
        timeoutSec,
      });
    };

    const resolveXau = async () => {
      if (hasValidCustomXau) {
        const customRes = await fetchXauUsdQuote({
          fallbackXau: runtimeState.snapshot.xauusd_spot,
          timeoutSec,
        });
        if (!customRes.isFallback) return customRes;
      }
      return fetchPublicXauUsdQuote({
        fallbackXau: runtimeState.snapshot.xauusd_spot,
        timeoutSec,
      });
    };

    const [fred, dxyRes, xauRes, fedRes] = await Promise.all([
      fetchFredDfii10(timeoutMs, runtimeState.snapshot.dfii10_pct),
      resolveDxy(),
      resolveXau(),
      fetchLiveFedProbabilities({
        fallback25: runtimeState.snapshot.fed_25bps_prob_pct,
        fallbackPrev25: runtimeState.snapshot.fed_25bps_prev_prob_pct,
        fallback50: runtimeState.snapshot.fed_50bps_tail_pct,
        timeoutSec,
      }),
    ]);

    const nowIso = new Date().toISOString();
    const ov = options.override;

    const dfii10Pct = ov?.dfii10_pct !== undefined ? ov.dfii10_pct : fred.latestPct;
    const dfii10PrevPct = ov?.dfii10_prev_pct !== undefined ? ov.dfii10_prev_pct : fred.prevPct;
    const dfii10MoveBps =
      ov?.dfii10_pct !== undefined || ov?.dfii10_prev_pct !== undefined
        ? Number(((dfii10Pct - dfii10PrevPct) * 100).toFixed(1))
        : fred.moveBps;

    const marketLive = Boolean(ov?.mark_market_feeds_live);
    const dxy = ov?.dxy !== undefined ? ov.dxy : dxyRes.price;
    const dxyPrev =
      ov?.dxy_prev !== undefined
        ? ov.dxy_prev
        : dxyRes.prevPrice !== undefined
          ? dxyRes.prevPrice
          : runtimeState.snapshot.dxy_prev ?? dxy;
    const fed25 = ov?.fed_25bps_prob_pct !== undefined ? ov.fed_25bps_prob_pct : fedRes.prob25Pct;
    const fed25Prev =
      ov?.fed_25bps_prev_prob_pct !== undefined
        ? ov.fed_25bps_prev_prob_pct
        : fedRes.prevProb25Pct;
    const fed50 =
      ov?.fed_50bps_tail_pct !== undefined ? ov.fed_50bps_tail_pct : fedRes.prob50TailPct;
    const xauSpot = ov?.xauusd_spot !== undefined ? ov.xauusd_spot : xauRes.price;
    const xauSup =
      ov?.xauusd_support !== undefined
        ? ov.xauusd_support
        : runtimeState.config.xau_default_support;
    const xauResLevel =
      ov?.xauusd_resistance !== undefined
        ? ov.xauusd_resistance
        : runtimeState.config.xau_default_resistance;
    const eventName =
      ov?.event_name !== undefined ? ov.event_name : runtimeState.snapshot.event_name;
    const eventSurprise =
      ov?.event_surprise_z !== undefined
        ? ov.event_surprise_z
        : runtimeState.snapshot.event_surprise_z;

    const dfiiFallback = ov?.dfii10_pct !== undefined ? false : fred.isFallback;
    const dxyFallback = ov?.dxy !== undefined ? !marketLive : dxyRes.isFallback && !marketLive;
    const xauFallback = ov?.xauusd_spot !== undefined ? !marketLive : xauRes.isFallback && !marketLive;
    const hasFedOverride =
      ov?.fed_25bps_prob_pct !== undefined || ov?.fed_50bps_tail_pct !== undefined;
    const fedFallback = hasFedOverride ? !marketLive : fedRes.isFallback && !marketLive;

    const staleFeeds: string[] = [];
    if (dfiiFallback) staleFeeds.push('DFII10 (FRED)');
    if (dxyFallback) staleFeeds.push('DXY');
    if (fedFallback) staleFeeds.push('Fed 25/50 bps Probabilities');
    if (xauFallback) staleFeeds.push('XAU/USD');

    const feeds: FeedStatusItem[] = [
      {
        key: 'dfii10',
        label: '10Y TIPS Real Yield (DFII10)',
        adapter: ov?.dfii10_pct !== undefined ? 'Manual Scenario Override' : 'FRED CSV Adapter',
        status: ov?.dfii10_pct !== undefined ? 'manual' : fred.isFallback ? 'stale_fallback' : 'live',
        is_fallback: dfiiFallback,
        last_updated: fred.observationDate,
        note: ov?.dfii10_pct !== undefined ? 'Scenario override applied' : fred.note,
      },
      {
        key: 'dxy',
        label: 'US Dollar Index (DXY)',
        adapter:
          !dxyRes.isFallback
            ? dxyRes.adapterLabel || 'Live DXY Adapter'
            : marketLive
              ? 'Verified Manual Observation'
              : dxyRes.adapterLabel || 'DXY Fallback Adapter',
        status: !dxyRes.isFallback ? 'live' : marketLive ? 'manual' : 'stale_fallback',
        is_fallback: dxyFallback,
        last_updated: dxyRes.fetchedAtUtc,
        note: !dxyRes.isFallback
          ? dxyRes.note || 'Live endpoint validated (60.0–150.0 bounds)'
          : marketLive
            ? 'Verified operator input for evaluation'
            : dxyRes.fallbackReason || 'DXY feed unavailable; using fallback value',
      },
      {
        key: 'fed_probs',
        label: 'Fed 25/50 bps Probabilities',
        adapter: hasFedOverride
          ? marketLive
            ? 'Verified Manual Observation'
            : 'Manual Scenario Override'
          : fedRes.adapterLabel,
        status: hasFedOverride
          ? marketLive
            ? 'manual'
            : 'stale_fallback'
          : fedRes.isFallback
            ? marketLive
              ? 'manual'
              : 'stale_fallback'
            : 'live',
        is_fallback: fedFallback,
        last_updated: fedRes.fetchedAtUtc,
        note: hasFedOverride
          ? marketLive
            ? 'Verified operator input for evaluation'
            : 'Manual scenario override applied'
          : fedRes.note,
      },
      {
        key: 'xauusd',
        label: 'XAU/USD Spot & Levels',
        adapter:
          !xauRes.isFallback
            ? xauRes.adapterLabel || 'Live XAU/USD Adapter'
            : marketLive
              ? 'Verified Manual Observation'
              : xauRes.adapterLabel || 'XAU/USD Fallback Adapter',
        status: !xauRes.isFallback ? 'live' : marketLive ? 'manual' : 'stale_fallback',
        is_fallback: xauFallback,
        last_updated: xauRes.fetchedAtUtc,
        note: !xauRes.isFallback
          ? xauRes.note || 'Live endpoint validated ($500–$20,000 bounds)'
          : marketLive
            ? 'Verified operator input for evaluation'
            : xauRes.fallbackReason || 'XAU/USD feed unavailable; using fallback value',
      },
      {
        key: 'macro_event',
        label: 'Macro Event Surprise',
        adapter: 'Operator Event Input',
        status: 'manual',
        is_fallback: false,
        last_updated: nowIso,
        note: eventName || 'Scheduled macro print monitor',
      },
    ];

    const updatedSeries = [...fred.series];
    if (ov?.dfii10_pct !== undefined && updatedSeries.length > 0) {
      updatedSeries[updatedSeries.length - 1] = {
        date: nowIso.slice(0, 10),
        value: dfii10Pct,
      };
    }

    const mmLongs =
      ov?.managed_money_longs !== undefined
        ? Math.max(0, ov.managed_money_longs)
        : runtimeState.snapshot.cot_positioning?.managed_money_longs ?? 142000;
    const mmShorts =
      ov?.managed_money_shorts !== undefined
        ? Math.max(0, ov.managed_money_shorts)
        : runtimeState.snapshot.cot_positioning?.managed_money_shorts ?? 104000;
    const openInterest =
      ov?.open_interest !== undefined && ov.open_interest > 0
        ? ov.open_interest
        : runtimeState.snapshot.cot_positioning?.open_interest ?? 510000;

    const macroChannel = classifyMacroChannel({
      prevRealYieldPct: dfii10PrevPct,
      currRealYieldPct: dfii10Pct,
      prevDxy: dxyPrev,
      currDxy: dxy,
    });
    const cotPositioning = evaluateCotPositioning({
      managedMoneyLongs: mmLongs,
      managedMoneyShorts: mmShorts,
      openInterest,
    });

    const nextSnapshot: MacroSnapshot = {
      timestamp: nowIso,
      dfii10_pct: dfii10Pct,
      dfii10_prev_pct: dfii10PrevPct,
      dfii10_move_bps: dfii10MoveBps,
      dfii10_observation_date: fred.observationDate,
      dxy,
      dxy_prev: dxyPrev,
      fed_25bps_prob_pct: fed25,
      fed_25bps_prev_prob_pct: fed25Prev,
      fed_50bps_tail_pct: fed50,
      xauusd_spot: xauSpot,
      xauusd_change_pct: ov?.xauusd_spot !== undefined ? undefined : xauRes.changePct,
      xauusd_support: xauSup,
      xauusd_resistance: xauResLevel,
      event_name: eventName,
      event_surprise_z: eventSurprise,
      is_fallback: staleFeeds.length > 0,
      stale_feeds: staleFeeds,
      feeds,
      macro_channel: macroChannel,
      cot_positioning: cotPositioning,
    };

    runtimeState.snapshot = nextSnapshot;
    runtimeState.dfii10_series = updatedSeries;

    const cooldownSeconds = Math.max(60, Math.round(runtimeState.config.default_cooldown_minutes * 60));
    const candidates = evaluateMacroSnapshot(nextSnapshot, runtimeState.config).map((cand) => ({
      ...cand,
      payload: {
        ...cand.payload,
        analyst_guidance: {
          macro_channel: macroChannel,
          cot_positioning: cotPositioning,
        },
      },
    }));
    const nowMs = Date.now();
    let emittedCount = 0;
    let suppressedCount = 0;
    const newAlerts: MacroAlert[] = [];

    for (const cand of candidates) {
      // Guardrail: scope cooldown key by rule AND bias direction
      const lastFiredIso = runtimeState.cooldowns[cand.cooldown_key];
      const elapsedSec = lastFiredIso ? (nowMs - new Date(lastFiredIso).getTime()) / 1000 : Infinity;
      const inCooldown = !options.bypassCooldown && elapsedSec < cooldownSeconds;

      let webhookStatus: MacroAlert['webhook_status'] = 'dry_run';
      let webhookAttempts = 0;
      let webhookDetail = 'Dry run (no ALERT_WEBHOOK_URL configured)';

      if (inCooldown) {
        suppressedCount++;
        continue;
      }

      emittedCount++;
      if (runtimeWebhookUrl) {
        const delivery = await dispatchWebhookWithRetry(
          runtimeWebhookUrl,
          cand.payload,
          webhookAuthToken,
          runtimeState.config.request_timeout_sec,
          3
        );
        webhookStatus = delivery.status;
        webhookAttempts = delivery.attempts;
        webhookDetail = delivery.detail;

        // Operational Guardrail: record cooldown timestamp ONLY after confirmed 2xx delivery
        if (delivery.status === 'delivered') {
          runtimeState.cooldowns[cand.cooldown_key] = nowIso;
        }
      } else {
        runtimeState.cooldowns[cand.cooldown_key] = nowIso;
      }

      appendDeliveryAudit({
        timestamp: nowIso,
        cooldown_key: cand.cooldown_key,
        tier: cand.tier,
        code: cand.code,
        status: webhookStatus,
        attempts: webhookAttempts,
        detail: webhookDetail,
      });

      newAlerts.push({
        id: `${cand.code}-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
        ...cand,
        cooldown_suppressed: false,
        cooldown_remaining_seconds: 0,
        webhook_status: webhookStatus,
        webhook_attempts: webhookAttempts,
        webhook_detail: webhookDetail,
      });
    }

    if (emittedCount > 0) {
      const topAlert = newAlerts[0];
      void pushNotificationRecord({
        title:
          emittedCount === 1
            ? topAlert.title
            : `${emittedCount} Macro Triggers (${topAlert.code})`,
        category: 'automated_monitor',
        details: `Spot ~$${xauSpot.toFixed(2)} | DFII10 ${dfii10Pct.toFixed(2)}% | DXY ${dxy.toFixed(2)} | Channel ${macroChannel.regime}`,
      });
    }

    runtimeState.alerts = deduplicateAlertsByCooldown(
      [...newAlerts, ...runtimeState.alerts],
      runtimeState.config.default_cooldown_minutes
    ).slice(0, 100);
    runtimeState.scheduler.last_run_at = nowIso;
    if (runtimeState.scheduler.running) {
      runtimeState.scheduler.next_run_at = new Date(
        Date.now() + runtimeState.scheduler.interval_seconds * 1000
      ).toISOString();
    }

    const durationMs = Date.now() - startedAt;
    const logEntry: RunLogEntry = {
      id: `run-${nowMs}`,
      timestamp: nowIso,
      mode: options.mode,
      duration_ms: durationMs,
      alerts_emitted: emittedCount,
      alerts_suppressed: suppressedCount,
      dfii10_status: fred.isFallback ? 'fallback' : 'live',
      is_fallback: nextSnapshot.is_fallback,
      summary: `Evaluated ${candidates.length} rule(s): ${emittedCount} emitted, ${suppressedCount} cooldown-suppressed. DFII10=${dfii10Pct.toFixed(2)}%, DXY=${dxy.toFixed(2)}, XAU=$${xauSpot.toFixed(2)}.`,
    };
    runtimeState.run_logs = [logEntry, ...runtimeState.run_logs].slice(0, 60);

    atomicWriteJson(STATE_FILE, {
      alerts: runtimeState.alerts,
      cooldowns: runtimeState.cooldowns,
      run_logs: runtimeState.run_logs,
    });
    atomicWriteJson(LOG_FILE, runtimeState.run_logs);
    runtimeState.monthly_cycle = loadMonthlyCycleState();
    if (options.mode !== 'manual_eval') {
      void autoPostNewDailyArticles();
    }

    return { alerts_emitted: emittedCount, alerts_suppressed: suppressedCount };
  } finally {
    lockActive = false;
    runtimeState.scheduler.lock_active = false;
    try {
      if (fs.existsSync(LOCK_FILE)) fs.unlinkSync(LOCK_FILE);
    } catch {
      // Non-fatal
    }
  }
}

async function startServer(): Promise<void> {
  loadPersistedState();
  await executeMonitorCycle({ mode: 'once' });

  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/state', (_req, res) => {
    res.json(runtimeState);
  });

  app.post('/api/run', async (req, res) => {
    const body = (req.body || {}) as {
      override?: SnapshotInputOverride;
      bypass_cooldown?: boolean;
      mode?: 'once' | 'manual_eval';
    };
    const result = await executeMonitorCycle({
      mode: body.mode || 'once',
      override: body.override,
      bypassCooldown: Boolean(body.bypass_cooldown),
    });
    res.json({ ok: true, ...result, state: runtimeState });
  });

  app.put('/api/config', async (req, res) => {
    const validation = validateAlertConfig(req.body);
    if (!validation.ok) {
      res.status(400).json({
        ok: false,
        error: validation.message,
        errors: validation.errors,
      });
      return;
    }

    runtimeState.config = validation.config;
    for (const key of CONFIG_KEYS) {
      runtimeState.config_sources[key] = 'json';
    }
    atomicWriteJson(CONFIG_PATH, validation.config);

    await executeMonitorCycle({ mode: 'manual_eval', bypassCooldown: true });
    res.json({ ok: true, state: runtimeState });
  });

  app.post('/api/config/reset', async (_req, res) => {
    runtimeState.config = { ...DEFAULT_ALERT_CONFIG };
    for (const key of CONFIG_KEYS) {
      runtimeState.config_sources[key] = 'default';
    }
    atomicWriteJson(CONFIG_PATH, DEFAULT_ALERT_CONFIG);
    await executeMonitorCycle({ mode: 'manual_eval', bypassCooldown: true });
    res.json({ ok: true, state: runtimeState });
  });

  app.post('/api/webhook/save', (req, res) => {
    const body = (req.body || {}) as { webhook_url?: string; clear?: boolean };
    if (body.clear) {
      runtimeWebhookUrl = '';
      runtimeState.scheduler.webhook_configured = false;
      runtimeState.scheduler.webhook_url_masked = '';
      savePersistedWebhookSettings({ webhook_url: '' });
      res.json({
        ok: true,
        detail: 'Webhook cleared. Monitor returned to Dry Run mode.',
        state: runtimeState,
      });
      return;
    }

    const candidateUrl = typeof body.webhook_url === 'string' ? body.webhook_url.trim() : '';
    if (!candidateUrl) {
      res.json({
        ok: false,
        detail: 'Paste a Discord or Slack/API webhook URL before saving.',
        state: runtimeState,
      });
      return;
    }

    const safety = isSafeWebhookUrl(candidateUrl);
    if (!safety.ok) {
      res.json({
        ok: false,
        detail: safety.reason || 'Invalid webhook URL.',
        state: runtimeState,
      });
      return;
    }

    runtimeWebhookUrl = candidateUrl;
    runtimeState.scheduler.webhook_configured = true;
    runtimeState.scheduler.webhook_url_masked = maskWebhookUrl(runtimeWebhookUrl);
    savePersistedWebhookSettings({ webhook_url: runtimeWebhookUrl });
    res.json({
      ok: true,
      detail: `Saved webhook target (${runtimeState.scheduler.webhook_url_masked}). Alerts, digests, and articles will now deliver here.`,
      state: runtimeState,
    });
  });

  app.post('/api/webhook/test', async (req, res) => {
    const body = (req.body || {}) as { webhook_url?: string };
    const providedUrl = typeof body.webhook_url === 'string' ? body.webhook_url.trim() : '';

    if (providedUrl) {
      const safety = isSafeWebhookUrl(providedUrl);
      if (!safety.ok) {
        res.json({
          ok: false,
          mode: 'invalid',
          detail: safety.reason || 'Invalid webhook URL.',
          state: runtimeState,
        });
        return;
      }
      runtimeWebhookUrl = providedUrl;
      runtimeState.scheduler.webhook_configured = true;
      runtimeState.scheduler.webhook_url_masked = maskWebhookUrl(runtimeWebhookUrl);
      savePersistedWebhookSettings({ webhook_url: runtimeWebhookUrl });
    }

    const targetUrl = providedUrl || runtimeWebhookUrl;
    const sampleAlert = runtimeState.alerts[0]?.payload || {
      schema: 'marc-gold.alert.v1',
      tier: 4,
      code: 'WEBHOOK_TEST',
      bias_direction: 'NEUTRAL',
      cooldown_key: 'WEBHOOK_TEST:NEUTRAL',
      title: 'MARC Gold Webhook Verification',
      message: 'Test payload dispatched from MARC Gold Macro Monitor.',
      is_fallback: runtimeState.snapshot.is_fallback,
      observed_at: new Date().toISOString(),
    };

    if (!targetUrl) {
      res.json({
        ok: true,
        mode: 'dry_run',
        detail: 'Dry-run validation succeeded. Paste your Discord Webhook URL above to deliver live updates.',
        payload: sampleAlert,
        state: runtimeState,
      });
      return;
    }

    const result = await dispatchWebhookWithRetry(
      targetUrl,
      sampleAlert,
      webhookAuthToken,
      runtimeState.config.request_timeout_sec,
      3
    );
    res.json({
      ok: result.status === 'delivered',
      mode: 'live',
      status: result.status,
      attempts: result.attempts,
      detail: result.detail,
      payload: sampleAlert,
      state: runtimeState,
    });
  });

  app.post('/api/scheduler', (req, res) => {
    const body = (req.body || {}) as { running?: boolean; interval_seconds?: number };
    if (typeof body.interval_seconds === 'number' && Number.isFinite(body.interval_seconds)) {
      runtimeState.scheduler.interval_seconds = Math.max(
        15,
        Math.min(3600, Math.round(body.interval_seconds))
      );
    }

    const wantRunning = Boolean(body.running);
    if (loopTimer) {
      clearInterval(loopTimer);
      loopTimer = null;
    }

    runtimeState.scheduler.running = wantRunning;
    if (wantRunning) {
      runtimeState.scheduler.next_run_at = new Date(
        Date.now() + runtimeState.scheduler.interval_seconds * 1000
      ).toISOString();
      loopTimer = setInterval(() => {
        void executeMonitorCycle({ mode: 'loop' });
      }, runtimeState.scheduler.interval_seconds * 1000);
    } else {
      runtimeState.scheduler.next_run_at = null;
    }

    res.json({ ok: true, scheduler: runtimeState.scheduler });
  });

  app.post('/api/alerts/clear', (_req, res) => {
    runtimeState.alerts = [];
    runtimeState.cooldowns = {};
    atomicWriteJson(STATE_FILE, {
      alerts: [],
      cooldowns: {},
      run_logs: runtimeState.run_logs,
    });
    res.json({ ok: true, state: runtimeState });
  });

  app.get('/api/monthly-cycle', (_req, res) => {
    runtimeState.monthly_cycle = loadMonthlyCycleState();
    res.json(runtimeState.monthly_cycle);
  });

  app.post('/api/monthly-cycle/log', async (req, res) => {
    const body = (req.body || {}) as {
      category?: string;
      headline?: string;
      surprise?: string;
      yield_bps?: number;
      dxy_delta?: number;
      source_url?: string;
    };
    const headline = (body.headline || '').trim();
    if (!headline) {
      res.status(400).json({ ok: false, detail: 'Headline is required to log a monthly macro event.' });
      return;
    }
    const yieldBps = typeof body.yield_bps === 'number' && Number.isFinite(body.yield_bps) ? body.yield_bps : 0;
    const dxyDelta = typeof body.dxy_delta === 'number' && Number.isFinite(body.dxy_delta) ? body.dxy_delta : 0;

    const evaluation = evaluateMonthlyNews({
      eventCategory: (body.category || 'Macro Release').trim() || 'Macro Release',
      headline,
      actualVsConsensus: (body.surprise || 'inline').trim() || 'inline',
      realYieldReactionBps: yieldBps,
      dxyReaction: dxyDelta,
      sourceUrl: (body.source_url || '').trim(),
    });
    const monthlyCycle = appendMonthlyEventToFile(evaluation);
    await pushNotificationRecord({
      title: `[${evaluation.policy_tilt}] ${evaluation.event_category}: ${evaluation.headline}`,
      category: 'monthly_cycle',
      details: evaluation.gold_implication,
      url: evaluation.source_url,
    });
    res.json({
      ok: true,
      evaluation,
      monthly_cycle: monthlyCycle,
      state: runtimeState,
    });
  });

  app.get('/api/notifications/unread', (_req, res) => {
    const records = loadNotificationRecords();
    const unread = records.filter((r) => !r.read).length;
    res.json({
      unread_count: unread,
      badge_display: unread > 99 ? '99+' : String(unread),
      notifications: records.slice(0, 50),
    });
  });

  app.post('/api/notifications/mark-read', (req, res) => {
    const body = (req.body || {}) as { id?: string; all?: boolean };
    const markAll = Boolean(body.all);
    const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : undefined;
    if (!markAll && !id) {
      res.status(400).json({ error: "Provide 'id' or 'all': true" });
      return;
    }
    const result = markNotificationsReadInFile({ id, all: markAll });
    res.json(result);
  });

  app.get('/api/navigator', (req, res) => {
    const raw = typeof req.query.section === 'string' ? req.query.section.trim().toLowerCase() : 'all';
    const section: NavigatorSection =
      raw === 'start' || raw === 'indicators' || raw === 'analysis' ? raw : 'all';
    res.json({
      section,
      ...getNavigatorData(),
      rendered: renderNavigatorPanel(section),
    });
  });

  app.post('/api/digest/post', async (req, res) => {
    const body = (req.body || {}) as {
      timeframe?: string;
      max_video_minutes?: number;
      include_live_videos?: boolean;
      with_navigator?: boolean;
    };
    const tfRaw = (body.timeframe || 'current').toLowerCase().trim();
    if (!(tfRaw in TIMEFRAME_SUMMARIES)) {
      res.status(400).json({
        ok: false,
        detail: `Unsupported timeframe "${body.timeframe}". Choose 10y, 5y, current, or 2026.`,
      });
      return;
    }

    const maxVideoMinutes =
      typeof body.max_video_minutes === 'number' &&
      Number.isFinite(body.max_video_minutes) &&
      body.max_video_minutes >= 0
        ? body.max_video_minutes
        : 30;
    const includeLiveVideos =
      typeof body.include_live_videos === 'boolean' ? body.include_live_videos : true;
    const withNavigator = Boolean(body.with_navigator);

    const timeframe = tfRaw as DigestTimeframe;
    const envStatus: Record<string, boolean> = {
      ALERT_WEBHOOK_URL: runtimeState.scheduler.webhook_configured,
      ALERT_WEBHOOK_AUTH_TOKEN: runtimeState.scheduler.webhook_auth_configured,
      MONITOR_INTERVAL_SECONDS: true,
      STATE_DIR: true,
      LOG_DIR: true,
      CONFIG_PATH: true,
      FRED_API_KEY: runtimeState.scheduler.fred_key_configured,
    };

    const monthlyCycle = loadMonthlyCycleState();
    runtimeState.monthly_cycle = monthlyCycle;

    const digestText = renderDigestText(timeframe, envStatus, runtimeState.snapshot, {
      maxVideoMinutes,
      includeLiveVideos,
      activeMonth: monthlyCycle.active_month,
      monthlyEvents: monthlyCycle.logged_events,
      withNavigator,
    });
    const payload = buildDigestWebhookPayload(
      timeframe,
      digestText,
      runtimeState.snapshot,
      maxVideoMinutes
    );

    if (!runtimeWebhookUrl) {
      res.json({
        ok: true,
        mode: 'dry_run',
        detail: 'Dry-run digest built. Set ALERT_WEBHOOK_URL to deliver live webhook posts.',
        payload,
      });
      return;
    }

    const delivery = await dispatchWebhookWithRetry(
      runtimeWebhookUrl,
      payload,
      webhookAuthToken,
      runtimeState.config.request_timeout_sec,
      3
    );

    if (delivery.status === 'delivered') {
      await pushNotificationRecord({
        title: `Gold & Fed Digest (${monthlyCycle.active_month} | ${timeframe})`,
        category: 'minibot_digest',
        details: `Channel: ${runtimeState.snapshot.macro_channel?.regime ?? 'MIXED_TUG_OF_WAR'} · COT: ${runtimeState.snapshot.cot_positioning?.regime ?? 'LIGHT_OR_SHORT'}`,
      });
    }

    res.json({
      ok: delivery.status === 'delivered',
      mode: 'live',
      status: delivery.status,
      attempts: delivery.attempts,
      detail: delivery.detail,
      payload,
    });
  });

  app.post('/api/gmail/send', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ') || authHeader.length < 15) {
      res.status(401).json({ ok: false, detail: 'Missing Google OAuth Bearer token.' });
      return;
    }

    const body = (req.body || {}) as { to?: string; subject?: string; text?: string };
    const to = (body.to || '').trim();
    const subject = (body.subject || '').trim();
    const text = (body.text || '').trim();

    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      res.status(400).json({ ok: false, detail: 'Valid recipient email address is required.' });
      return;
    }
    if (!subject || !text) {
      res.status(400).json({ ok: false, detail: 'Subject and message body are required.' });
      return;
    }

    const safeSubject = subject.replace(/[\r\n]+/g, ' ');
    const safeTo = to.replace(/[\r\n]+/g, '');
    const rawMime = [
      `To: ${safeTo}`,
      `Subject: ${safeSubject}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      text,
    ].join('\r\n');

    const encoded = Buffer.from(rawMime, 'utf-8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    try {
      const gmailRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ raw: encoded }),
      });

      const gmailData = (await gmailRes.json()) as { id?: string; error?: { message?: string } };
      if (!gmailRes.ok) {
        res.status(gmailRes.status).json({
          ok: false,
          detail: gmailData.error?.message || `Gmail API returned HTTP ${gmailRes.status}`,
        });
        return;
      }

      appendDeliveryAudit({
        timestamp: new Date().toISOString(),
        channel: 'gmail',
        to: safeTo,
        subject: safeSubject,
        message_id: gmailData.id || null,
        status: 'delivered',
      });

      res.json({
        ok: true,
        id: gmailData.id,
        detail: `Sent via Gmail API to ${safeTo} (message id ${gmailData.id || 'ok'}).`,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        detail: err instanceof Error ? err.message : 'Failed to reach Gmail API.',
      });
    }
  });

  app.get('/api/xau-chart', async (req, res) => {
    const rawTf = typeof req.query.timeframe === 'string' ? req.query.timeframe.trim() : '1H';
    const timeframe: XauChartTimeframe =
      rawTf === '15m' || rawTf === '1H' || rawTf === '4H' || rawTf === '1D' ? rawTf : '1H';

    try {
      const cached = xauChartCache.get(timeframe);
      const nowMs = Date.now();
      if (cached && nowMs - cached.cachedAtMs < XAU_CHART_CACHE_TTL_MS) {
        res.json({
          ...cached.data,
          support: runtimeState.snapshot.xauusd_support,
          resistance: runtimeState.snapshot.xauusd_resistance,
        });
        return;
      }

      const chart = await fetchXauChartSeries({
        timeframe,
        fallbackSpot: runtimeState.snapshot.xauusd_spot,
        support: runtimeState.snapshot.xauusd_support,
        resistance: runtimeState.snapshot.xauusd_resistance,
        timeoutSec: runtimeState.config.request_timeout_sec,
      });

      xauChartCache.set(timeframe, { data: chart, cachedAtMs: nowMs });

      const xauFeed = runtimeState.snapshot.feeds.find((f) => f.key === 'xauusd');
      if (!chart.is_fallback && chart.spot > 0 && xauFeed?.status !== 'manual') {
        runtimeState.snapshot.xauusd_spot = chart.spot;
      }

      res.json(chart);
    } catch {
      res.json(
        buildFallbackXauChart({
          timeframe,
          fallbackSpot: runtimeState.snapshot.xauusd_spot,
          support: runtimeState.snapshot.xauusd_support,
          resistance: runtimeState.snapshot.xauusd_resistance,
        })
      );
    }
  });

  app.get('/api/articles', async (_req, res) => {
    const data = await getOrRefreshDailyArticles(false);
    res.json(data);
  });

  app.post('/api/articles/refresh', async (_req, res) => {
    const data = await getOrRefreshDailyArticles(true);
    res.json({ ok: true, ...data });
  });

  app.post('/api/articles/autopost', (req, res) => {
    const body = (req.body || {}) as { enabled?: boolean };
    runtimeState.scheduler.auto_post_daily_articles = Boolean(body.enabled);
    savePersistedWebhookSettings({
      auto_post_daily_articles: runtimeState.scheduler.auto_post_daily_articles,
    });
    res.json({
      ok: true,
      auto_post_enabled: Boolean(runtimeState.scheduler.auto_post_daily_articles),
      scheduler: runtimeState.scheduler,
    });
  });

  app.post('/api/articles/post', async (req, res) => {
    const body = (req.body || {}) as { article_id?: string };
    const data = await getOrRefreshDailyArticles(false);

    let targets: DailyArticle[] = [];
    let mode: 'single' | 'daily_digest' = 'daily_digest';
    if (body.article_id) {
      const found = data.articles.find((a) => a.id === body.article_id);
      if (!found) {
        res.status(404).json({ ok: false, detail: 'Article not found in current feed cache.' });
        return;
      }
      targets = [found];
      mode = 'single';
    } else {
      targets = data.articles.slice(0, 6);
    }

    if (targets.length === 0) {
      res.status(400).json({ ok: false, detail: 'No domain-matched daily articles available to post.' });
      return;
    }

    const payload = buildDailyArticlesWebhookPayload(targets, mode);
    if (!runtimeWebhookUrl) {
      res.json({
        ok: true,
        mode: 'dry_run',
        detail: 'Dry-run daily article payload built. Configure ALERT_WEBHOOK_URL in Alerts & Webhooks for live Discord/webhook posting.',
        payload,
        articles: data.articles,
      });
      return;
    }

    const delivery = await dispatchWebhookWithRetry(
      runtimeWebhookUrl,
      payload,
      webhookAuthToken,
      runtimeState.config.request_timeout_sec,
      3
    );

    if (delivery.status === 'delivered') {
      const nowIso = new Date().toISOString();
      for (const art of targets) {
        postedArticlesMap[art.id] = nowIso;
      }
      savePostedArticlesMap();
      appendDeliveryAudit({
        timestamp: nowIso,
        channel: 'webhook',
        code: mode === 'single' ? 'DOMAIN_ARTICLE_POST' : 'DAILY_ARTICLES_DIGEST',
        article_count: targets.length,
        status: delivery.status,
        detail: delivery.detail,
      });
    }

    const updatedData = await getOrRefreshDailyArticles(false);
    res.json({
      ok: delivery.status === 'delivered',
      mode: 'live',
      status: delivery.status,
      detail: delivery.detail,
      payload,
      articles: updatedData.articles,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MARC Gold server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
