import type { ChannelClassification, CotAssessment } from '../engine/channelAndCot.ts';

export type AlertTier = 1 | 2 | 3 | 4;

export type ConfigSource = 'env' | 'json' | 'default';

export type BiasDirection =
  | 'HAWKISH'
  | 'DOVISH'
  | 'BULLISH_GOLD'
  | 'BEARISH_GOLD'
  | 'NEUTRAL';

export interface AlertConfig {
  real_yield_move_bps_trigger: number;
  real_yield_high_level_pct: number;
  dxy_upper_break: number;
  dxy_lower_break: number;
  fed_prob_shift_pct_trigger: number;
  fed_50bps_tail_trigger_pct: number;
  event_surprise_trigger: number;
  xau_default_support: number;
  xau_default_resistance: number;
  default_cooldown_minutes: number;
  request_timeout_sec: number;
}

export interface FeedStatusItem {
  key: 'dfii10' | 'dxy' | 'fed_probs' | 'xauusd' | 'macro_event';
  label: string;
  adapter: string;
  status: 'live' | 'manual' | 'stale_fallback';
  is_fallback: boolean;
  last_updated: string;
  note: string;
}

export interface MacroSnapshot {
  timestamp: string;
  dfii10_pct: number;
  dfii10_prev_pct: number;
  dfii10_move_bps: number;
  dfii10_observation_date: string;
  dxy: number;
  dxy_prev?: number;
  fed_25bps_prob_pct: number;
  fed_25bps_prev_prob_pct: number;
  fed_50bps_tail_pct: number;
  xauusd_spot: number;
  xauusd_change_pct?: number;
  xauusd_support: number;
  xauusd_resistance: number;
  event_name: string;
  event_surprise_z: number;
  is_fallback: boolean;
  stale_feeds: string[];
  feeds: FeedStatusItem[];
  macro_channel?: ChannelClassification;
  cot_positioning?: CotAssessment;
}

export interface MacroAlert {
  id: string;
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
  cooldown_suppressed: boolean;
  cooldown_remaining_seconds: number;
  webhook_status: 'dry_run' | 'delivered' | 'failed' | 'suppressed';
  webhook_attempts: number;
  webhook_detail?: string;
  payload: Record<string, unknown>;
}

export interface Dfii10Point {
  date: string;
  value: number;
}

export interface RunLogEntry {
  id: string;
  timestamp: string;
  mode: 'once' | 'loop' | 'manual_eval';
  duration_ms: number;
  alerts_emitted: number;
  alerts_suppressed: number;
  dfii10_status: 'live' | 'fallback';
  is_fallback: boolean;
  summary: string;
}

export interface SchedulerState {
  running: boolean;
  interval_seconds: number;
  last_run_at: string | null;
  next_run_at: string | null;
  lock_active: boolean;
  webhook_configured: boolean;
  webhook_url_masked: string;
  webhook_auth_configured: boolean;
  dxy_feed_configured: boolean;
  xau_feed_configured: boolean;
  fred_key_configured: boolean;
  market_key_configured: boolean;
  auto_post_daily_articles?: boolean;
}

export type DomainSubtopic =
  | 'Gold & Bullion'
  | 'Fed & Real Yields'
  | 'Inflation & Labor'
  | 'USD & FX Crosses'
  | 'Energy & Geopolitics';

export type ArticlePublisher = 'TheStreet' | 'Yahoo Finance' | 'Investing.com' | 'MishTalk';

export interface DailyArticle {
  id: string;
  publisher: ArticlePublisher;
  domain: string;
  title: string;
  url: string;
  summary: string;
  published_at: string;
  subtopics: DomainSubtopic[];
  relevance_score: number;
  posted_to_webhook: boolean;
  posted_at: string | null;
  image_url?: string;
}

export interface PublisherFeedStatus {
  publisher: ArticlePublisher;
  domain: string;
  feed_url: string;
  status: 'ok' | 'error';
  total_scanned: number;
  matched_count: number;
  error?: string;
}

export interface DailyArticlesResponse {
  fetched_at: string;
  auto_post_enabled: boolean;
  articles: DailyArticle[];
  sources: PublisherFeedStatus[];
}

export type MonthlyPolicyTilt =
  | 'HAWKISH_PRESSURE'
  | 'DOVISH_SUPPORT'
  | 'STAGFLATION_MIXED'
  | 'NEUTRAL';

export interface RecurringMonthlyCatalyst {
  category: string;
  cadence: string;
  gold_transmission: string;
}

export interface MonthlyEventEvaluation {
  recorded_at_utc: string;
  month_label: string;
  event_category: string;
  headline: string;
  actual_vs_consensus: string;
  real_yield_reaction_bps: number;
  dxy_reaction: number;
  policy_tilt: MonthlyPolicyTilt;
  gold_implication: string;
  source_url?: string;
}

export interface NotificationRecord {
  id: string;
  title: string;
  category: string;
  created_at_utc: string;
  read: boolean;
  url?: string;
  details?: string;
}

export interface MonthlyCycleState {
  active_month: string;
  recurring_catalysts: RecurringMonthlyCatalyst[];
  logged_events: MonthlyEventEvaluation[];
}

export interface MonitorDashboardState {
  snapshot: MacroSnapshot;
  dfii10_series: Dfii10Point[];
  config: AlertConfig;
  config_sources: Record<keyof AlertConfig, ConfigSource>;
  alerts: MacroAlert[];
  cooldowns: Record<string, string>;
  run_logs: RunLogEntry[];
  scheduler: SchedulerState;
  monthly_cycle?: MonthlyCycleState;
}

export interface SnapshotInputOverride {
  dfii10_pct?: number;
  dfii10_prev_pct?: number;
  dxy?: number;
  dxy_prev?: number;
  fed_25bps_prob_pct?: number;
  fed_25bps_prev_prob_pct?: number;
  fed_50bps_tail_pct?: number;
  xauusd_spot?: number;
  xauusd_support?: number;
  xauusd_resistance?: number;
  event_name?: string;
  event_surprise_z?: number;
  managed_money_longs?: number;
  managed_money_shorts?: number;
  open_interest?: number;
  mark_market_feeds_live?: boolean;
}

export type XauChartTimeframe = '15m' | '1H' | '4H' | '1D';

export interface XauChartPoint {
  timestamp: string;
  price: number;
  open?: number;
  high?: number;
  low?: number;
}

export interface XauChartResponse {
  ok: boolean;
  symbol: string;
  timeframe: XauChartTimeframe;
  spot: number;
  prev_close: number;
  delta: number;
  delta_pct: number;
  support: number;
  resistance: number;
  is_fallback: boolean;
  fetched_at: string;
  note: string;
  points: XauChartPoint[];
}


