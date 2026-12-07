import { useMemo, useState } from 'react';
import { CalendarDays, Code2, Copy, ExternalLink, Mail, Play, PlusCircle, Send } from 'lucide-react';
import {
  type DigestTimeframe,
  filterVideosByMaxDuration,
  formatLiveDigestEntry,
  LIVE_AND_SHORT_GOLD_VIDEOS,
  LIVE_VERIFICATION_PLATFORMS,
  renderDigestText,
  TIMEFRAME_SUMMARIES,
  TRIGGERING_ARTICLES,
} from '../engine/minibotDigest.ts';
import { formatMonthLabel, RECURRING_MONTHLY_CATALYSTS } from '../engine/monthlyCycle.ts';
import type { MacroSnapshot, MonthlyCycleState, SchedulerState } from '../types/macro.ts';

interface MinibotViewProps {
  scheduler: SchedulerState;
  snapshot?: MacroSnapshot;
  monthlyCycle?: MonthlyCycleState;
  onPostDigest: (
    timeframe: DigestTimeframe,
    options?: {
      maxVideoMinutes?: number;
      includeLiveVideos?: boolean;
      withNavigator?: boolean;
    }
  ) => Promise<{
    ok: boolean;
    mode: string;
    detail: string;
  }>;
  onEmailDigest: (timeframe: DigestTimeframe, digestText: string) => void;
  onOpenDailyArticles?: () => void;
  onLogMonthlyEvent?: (input: {
    category: string;
    headline: string;
    surprise: string;
    yield_bps: number;
    dxy_delta: number;
    source_url?: string;
  }) => Promise<{ ok: boolean; detail: string }>;
}

const TIMEFRAMES: DigestTimeframe[] = ['10y', '5y', 'current'];
const VIDEO_MAX_OPTIONS = [5, 15, 30] as const;

export function MinibotView({
  scheduler,
  snapshot,
  monthlyCycle,
  onPostDigest,
  onEmailDigest,
  onOpenDailyArticles,
  onLogMonthlyEvent,
}: MinibotViewProps) {
  const [timeframe, setTimeframe] = useState<DigestTimeframe>('current');
  const [maxVideoMinutes, setMaxVideoMinutes] = useState<number>(30);
  const [includeLiveVideos, setIncludeLiveVideos] = useState<boolean>(true);
  const [citationSearch, setCitationSearch] = useState('');
  const [showAllCitations, setShowAllCitations] = useState(true);
  const [copiedDigest, setCopiedDigest] = useState(false);
  const [withNavigator, setWithNavigator] = useState(false);
  const [showCliOutput, setShowCliOutput] = useState(false);
  const [posting, setPosting] = useState(false);
  const [postResult, setPostResult] = useState<{ ok: boolean; text: string } | null>(null);

  const [evCategory, setEvCategory] = useState('NFP');
  const [evHeadline, setEvHeadline] = useState('');
  const [evSurprise, setEvSurprise] = useState('weak miss');
  const [evYieldBps, setEvYieldBps] = useState('-6.0');
  const [evDxyDelta, setEvDxyDelta] = useState('-0.30');
  const [evSourceUrl, setEvSourceUrl] = useState('https://www.bls.gov/');
  const [loggingEvent, setLoggingEvent] = useState(false);
  const [logStatus, setLogStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const envStatus = useMemo<Record<string, boolean>>(
    () => ({
      ALERT_WEBHOOK_URL: scheduler.webhook_configured,
      ALERT_WEBHOOK_AUTH_TOKEN: scheduler.webhook_auth_configured,
      MONITOR_INTERVAL_SECONDS: true,
      STATE_DIR: true,
      LOG_DIR: true,
      CONFIG_PATH: true,
      FRED_API_KEY: scheduler.fred_key_configured,
    }),
    [scheduler]
  );

  const filteredVideos = useMemo(
    () =>
      filterVideosByMaxDuration(LIVE_AND_SHORT_GOLD_VIDEOS, maxVideoMinutes, includeLiveVideos),
    [maxVideoMinutes, includeLiveVideos]
  );

  const activeMonth = monthlyCycle?.active_month ?? formatMonthLabel();
  const catalysts = monthlyCycle?.recurring_catalysts ?? RECURRING_MONTHLY_CATALYSTS;
  const loggedEvents = monthlyCycle?.logged_events ?? [];

  const activeDigest = useMemo(
    () => formatLiveDigestEntry(timeframe, snapshot),
    [timeframe, snapshot]
  );
  const renderedDigest = useMemo(
    () =>
      renderDigestText(timeframe, envStatus, snapshot, {
        maxVideoMinutes,
        includeLiveVideos,
        activeMonth,
        monthlyEvents: loggedEvents,
        withNavigator,
      }),
    [
      timeframe,
      envStatus,
      snapshot,
      maxVideoMinutes,
      includeLiveVideos,
      activeMonth,
      loggedEvents,
      withNavigator,
    ]
  );

  const handleSubmitMonthlyEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onLogMonthlyEvent || !evHeadline.trim()) return;
    setLoggingEvent(true);
    setLogStatus(null);
    try {
      const res = await onLogMonthlyEvent({
        category: evCategory.trim() || 'Macro Release',
        headline: evHeadline.trim(),
        surprise: evSurprise.trim() || 'inline',
        yield_bps: Number.isFinite(Number(evYieldBps)) ? Number(evYieldBps) : 0,
        dxy_delta: Number.isFinite(Number(evDxyDelta)) ? Number(evDxyDelta) : 0,
        source_url: evSourceUrl.trim(),
      });
      setLogStatus({ ok: res.ok, text: res.detail });
      if (res.ok) {
        setEvHeadline('');
      }
    } finally {
      setLoggingEvent(false);
    }
  };

  const filteredArticles = useMemo(() => {
    const q = citationSearch.trim().toLowerCase();
    const targetTf = timeframe === 'current' ? '2026' : timeframe;
    return TRIGGERING_ARTICLES.filter((art) => {
      if (!showAllCitations && !art.timeframes.includes(timeframe) && !art.timeframes.includes(targetTf)) {
        return false;
      }
      if (!q) return true;
      return (
        art.publisher.toLowerCase().includes(q) ||
        art.title.toLowerCase().includes(q) ||
        art.summary.toLowerCase().includes(q)
      );
    });
  }, [citationSearch, showAllCitations, timeframe]);

  const handleCopyDigest = async () => {
    try {
      await navigator.clipboard.writeText(renderedDigest);
      setCopiedDigest(true);
      setTimeout(() => setCopiedDigest(false), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handlePostWebhook = async () => {
    setPosting(true);
    setPostResult(null);
    try {
      const res = await onPostDigest(timeframe, {
        maxVideoMinutes,
        includeLiveVideos,
        withNavigator,
      });
      setPostResult({ ok: res.ok, text: res.detail });
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Timeframe News Selector & Regime Scale */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Gold &amp; Fed Policy Minibot
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Simplified gold fundamentals, 1–10 regime scale, and Federal Reserve policy arcs across 10-year, 5-year, and 2026 windows.
            </p>
          </div>

          <div
            role="group"
            aria-label="Select digest timeframe"
            className="flex items-center gap-1 p-1 bg-slate-100 rounded-md"
          >
            {TIMEFRAMES.map((tf) => {
              const item = TIMEFRAME_SUMMARIES[tf];
              const isSelected = timeframe === tf;
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={() => {
                    setTimeframe(tf);
                    setPostResult(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                    isSelected
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Window Summary + Scale Meter */}
        <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 space-y-4">
            <div>
              <div className="text-xs font-mono text-slate-500">{activeDigest.commandTag}</div>
              <div className="mt-1 font-display text-lg font-semibold text-slate-900">
                {activeDigest.label}
              </div>
            </div>

            <div>
              <div className="flex items-baseline justify-between text-xs">
                <span className="font-medium text-slate-700">Regime Scale (1–10)</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {activeDigest.scaleScore.toFixed(1)} / 10
                </span>
              </div>
              <div
                className="mt-2 h-2.5 w-full bg-slate-100 rounded-sm overflow-hidden"
                role="progressbar"
                aria-valuenow={activeDigest.scaleScore}
                aria-valuemin={0}
                aria-valuemax={10}
                aria-label={`Regime scale ${activeDigest.scaleScore} out of 10`}
              >
                <div
                  className="h-full bg-amber-700 transition-all duration-200"
                  style={{ width: `${activeDigest.scaleScore * 10}%` }}
                />
              </div>
              <p className="mt-1.5 text-xs font-medium text-amber-800">
                {activeDigest.regimeTag}
              </p>
            </div>

            <div className="pt-2 border-t border-slate-100 text-xs text-slate-600 leading-relaxed">
              <span className="font-semibold text-slate-800">Range &amp; Price Context:</span>{' '}
              {activeDigest.indexNote}
            </div>
          </div>

          <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-6 lg:border-l lg:border-slate-200 lg:pl-6">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                Simplified Gold Fundamentals
              </h3>
              <p className="mt-2 text-sm text-slate-700 leading-relaxed">
                {activeDigest.goldSummary}
              </p>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                Federal Reserve Policy Arc
              </h3>
              <p className="mt-2 text-sm text-slate-700 leading-relaxed">
                {activeDigest.fedSummary}
              </p>
            </div>

            <div className="md:col-span-2 pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">Primary Citations for Window</h3>
                <ul className="mt-2 space-y-1 text-xs text-slate-600">
                  {activeDigest.sources.map((src) => (
                    <li key={src} className="font-mono">
                      · {src}
                    </li>
                  ))}
                </ul>
              </div>
              {snapshot?.macro_channel && snapshot?.cot_positioning && (
                <div className="text-xs text-slate-600 space-y-1.5 font-mono tabular-nums">
                  <h3 className="font-sans text-xs font-semibold text-slate-900">
                    Active Channel &amp; COT Context
                  </h3>
                  <p>
                    Channel: {snapshot.macro_channel.regime} ({snapshot.macro_channel.gold_bias})
                  </p>
                  <p>
                    CFTC COT: {snapshot.cot_positioning.regime} (
                    {snapshot.cot_positioning.net_managed_money >= 0 ? '+' : ''}
                    {snapshot.cot_positioning.net_managed_money.toLocaleString()} net,{' '}
                    {snapshot.cot_positioning.net_pct_oi.toFixed(2)}% OI)
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 3-Timeframe Comparison Strip */}
      <section
        aria-label="All timeframe regimes comparison"
        className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200"
      >
        {TIMEFRAMES.map((tf) => {
          const item = TIMEFRAME_SUMMARIES[tf];
          const isCurrent = timeframe === tf;
          return (
            <button
              key={tf}
              type="button"
              onClick={() => setTimeframe(tf)}
              className={`p-5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-600 ${
                isCurrent ? 'bg-amber-50/50' : 'hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono text-slate-500">{item.commandTag}</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {item.scaleScore.toFixed(1)} / 10
                </span>
              </div>
              <div className="mt-1.5 font-display text-sm font-semibold text-slate-900">
                {item.label}
              </div>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{item.indexNote}</p>
            </button>
          );
        })}
      </section>

      {/* Digest Text Console + Webhook Dispatch */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              CLI Digest Output &amp; Webhook Post
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Matches <span className="font-mono">python -m src.minibot_digest --timeframe {timeframe} --max-video-minutes {maxVideoMinutes}{withNavigator ? ' --with-navigator' : ''}</span> output with .env variable readiness.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer whitespace-nowrap shrink-0">
              <input
                type="checkbox"
                checked={withNavigator}
                onChange={(e) => setWithNavigator(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-amber-700 focus:ring-amber-600"
              />
              <span>Include Start Steps</span>
            </label>
            <button
              type="button"
              onClick={handleCopyDigest}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{copiedDigest ? 'Copied Digest' : 'Copy Digest'}</span>
            </button>

            <button
              type="button"
              onClick={() => onEmailDigest(timeframe, renderedDigest)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              <Mail className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Email Digest</span>
            </button>

            <button
              type="button"
              onClick={handlePostWebhook}
              disabled={posting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{posting ? 'Posting...' : 'Post Digest Webhook'}</span>
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setShowCliOutput((v) => !v)}
            aria-expanded={showCliOutput}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
          >
            <Code2 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            <span>{showCliOutput ? 'Hide CLI Digest Preview' : 'Inspect CLI Digest Preview'}</span>
          </button>

          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {activeDigest.commandTag} · {activeDigest.sources.length} citations · {filteredVideos.length} briefings
          </span>
        </div>

        {showCliOutput && (
          <pre className="mt-4 bg-slate-950 text-slate-100 p-4 rounded-md text-xs font-mono overflow-x-auto leading-relaxed">
            {renderedDigest}
          </pre>
        )}

        {postResult && (
          <p
            aria-live="polite"
            className={`mt-3 text-xs font-mono ${
              postResult.ok ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {postResult.text}
          </p>
        )}
      </section>

      {/* Live & Short Gold Videos (<= max duration) */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Live &amp; Short Gold Video Briefings
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Curated live market streams and concise gold/macro briefings filtered by duration ({filteredVideos.length} of {LIVE_AND_SHORT_GOLD_VIDEOS.length} shown).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Filter maximum video duration"
              className="flex items-center gap-1 p-1 bg-slate-100 rounded-md"
            >
              {VIDEO_MAX_OPTIONS.map((mins) => {
                const active = maxVideoMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setMaxVideoMinutes(mins)}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                      active
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    &le; {mins}m
                  </button>
                );
              })}
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer whitespace-nowrap shrink-0">
              <input
                type="checkbox"
                checked={includeLiveVideos}
                onChange={(e) => setIncludeLiveVideos(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-amber-700 focus:ring-amber-600"
              />
              <span>Include 24/7 live</span>
            </label>
          </div>
        </div>

        {filteredVideos.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No videos match &le; {maxVideoMinutes}m with the current live-stream setting.
          </div>
        ) : (
          <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredVideos.map((vid, idx) => {
              const isLive = vid.type === 'live' || vid.duration_minutes === null;
              const durLabel = isLive ? 'LIVE 24/7' : `${vid.duration_minutes!.toFixed(1)} min`;
              const titleLower = `${vid.title} ${vid.channel}`.toLowerCase();
              const thumbSrc = /\b(fed|fomc|yield|rate|powell|central bank|treasury)\b/.test(titleLower)
                ? '/src/assets/images/fed_yields_macro_1796648899680.jpg'
                : /\b(dollar|dxy|fx|currency)\b/.test(titleLower)
                  ? '/src/assets/images/usd_fx_macro_1796648900918.jpg'
                  : /\b(oil|energy|war|hormuz|geopolit)\b/.test(titleLower)
                    ? '/src/assets/images/energy_geopolitics_1796648901246.jpg'
                    : idx % 3 === 0
                      ? '/src/assets/images/gold_trading_desk_1796648900019.jpg'
                      : idx % 3 === 1
                        ? '/assets/marco_gold_bars.png'
                        : '/assets/aistudio/image_988b1e60.png';
              return (
                <article
                  key={vid.url}
                  className="group border border-slate-200 rounded-lg overflow-hidden bg-white hover:border-amber-300 transition-colors flex flex-col justify-between"
                >
                  <div className="flex items-start gap-4 p-4">
                    <div className="relative w-32 h-20 rounded-md overflow-hidden bg-slate-950 shrink-0 border border-slate-200">
                      <img
                        src={thumbSrc}
                        alt={`${vid.channel} market briefing preview`}
                        className="h-full w-full object-cover opacity-85 group-hover:scale-105 transition-transform duration-200"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/30 to-transparent"
                      />
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="w-7 h-7 rounded-full bg-slate-950/80 border border-white/30 flex items-center justify-center text-white">
                          <Play className="w-3.5 h-3.5 ml-0.5" aria-hidden="true" />
                        </span>
                      </div>
                      <span
                        className={`absolute bottom-1 right-1.5 text-[10px] font-mono font-semibold tabular-nums ${
                          isLive ? 'text-red-400' : 'text-amber-300'
                        }`}
                      >
                        {durLabel}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-800">{vid.channel}</span>
                        {vid.published_date && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{vid.published_date}</span>
                          </>
                        )}
                      </div>
                      <h3 className="mt-1 font-display text-sm font-semibold text-slate-900 leading-snug line-clamp-2">
                        <a
                          href={vid.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-amber-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded"
                        >
                          {vid.title}
                        </a>
                      </h3>
                    </div>
                  </div>

                  <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 font-medium">
                      {isLive ? 'Streaming Market Coverage' : 'Curated Gold Brief'}
                    </span>
                    <a
                      href={vid.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-medium text-amber-800 hover:text-amber-950 hover:underline whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded"
                    >
                      <span>Watch</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Evergreen Monthly Macro Cycle & Trigger Log */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <CalendarDays className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Evergreen Monthly Macro Cycle · {activeMonth}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Recurring monthly catalyst tracks and yield/DXY reaction logger saved to state/monthly_events.json
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {catalysts.length} catalyst tracks · {loggedEvents.length} logged trigger(s)
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          {/* Recurring monthly catalyst table */}
          <div className="lg:col-span-6 divide-y divide-slate-100">
            {catalysts.map((track) => (
              <div key={track.category} className="px-6 py-3.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">{track.category}</span>
                  <span className="text-xs font-mono text-slate-500">{track.cadence}</span>
                </div>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">{track.gold_transmission}</p>
              </div>
            ))}
          </div>

          {/* Log Monthly Trigger + Logged list */}
          <div className="lg:col-span-6 p-6 space-y-5">
            <form onSubmit={handleSubmitMonthlyEvent} className="space-y-3">
              <div className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                Log {activeMonth} Release or Headline
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="mc-cat" className="block text-xs font-medium text-slate-700 mb-1">
                    Category
                  </label>
                  <input
                    id="mc-cat"
                    type="text"
                    value={evCategory}
                    onChange={(e) => setEvCategory(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                  />
                </div>
                <div>
                  <label htmlFor="mc-surprise" className="block text-xs font-medium text-slate-700 mb-1">
                    Actual vs. Consensus
                  </label>
                  <input
                    id="mc-surprise"
                    type="text"
                    value={evSurprise}
                    onChange={(e) => setEvSurprise(e.target.value)}
                    placeholder="weak miss / hot beat / shock"
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                  />
                </div>
                <div>
                  <label htmlFor="mc-url" className="block text-xs font-medium text-slate-700 mb-1">
                    Citation URL
                  </label>
                  <input
                    id="mc-url"
                    type="url"
                    value={evSourceUrl}
                    onChange={(e) => setEvSourceUrl(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="mc-headline" className="block text-xs font-medium text-slate-700 mb-1">
                  Release / Headline Summary
                </label>
                <input
                  id="mc-headline"
                  type="text"
                  required
                  value={evHeadline}
                  onChange={(e) => setEvHeadline(e.target.value)}
                  placeholder="e.g., Monthly payrolls missed consensus while wage growth cooled"
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label htmlFor="mc-yield" className="block text-xs font-medium text-slate-700 mb-1">
                    DFII10 Reaction (bps)
                  </label>
                  <input
                    id="mc-yield"
                    type="number"
                    step="0.5"
                    value={evYieldBps}
                    onChange={(e) => setEvYieldBps(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                  />
                </div>
                <div>
                  <label htmlFor="mc-dxy" className="block text-xs font-medium text-slate-700 mb-1">
                    DXY Reaction (pts)
                  </label>
                  <input
                    id="mc-dxy"
                    type="number"
                    step="0.05"
                    value={evDxyDelta}
                    onChange={(e) => setEvDxyDelta(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loggingEvent || !onLogMonthlyEvent || !evHeadline.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-50 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                >
                  <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{loggingEvent ? 'Logging...' : 'Log Monthly Trigger'}</span>
                </button>
              </div>

              {logStatus && (
                <p
                  aria-live="polite"
                  className={`text-xs font-mono ${logStatus.ok ? 'text-emerald-700' : 'text-red-700'}`}
                >
                  {logStatus.text}
                </p>
              )}
            </form>

            <div className="pt-4 border-t border-slate-100">
              <div className="text-xs font-semibold text-slate-900 mb-2">
                Logged Triggers for {activeMonth}
              </div>
              {loggedEvents.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No triggers logged for {activeMonth} yet. Submit an event above or run <span className="font-mono">python -m src.monthly_cycle --log</span>.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {loggedEvents.map((ev, idx) => (
                    <li key={`${ev.recorded_at_utc}-${idx}`} className="py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                        <span
                          className={`font-semibold ${
                            ev.policy_tilt === 'HAWKISH_PRESSURE'
                              ? 'text-red-700'
                              : ev.policy_tilt === 'DOVISH_SUPPORT'
                                ? 'text-emerald-700'
                                : 'text-amber-800'
                          }`}
                        >
                          {ev.policy_tilt} · {ev.event_category}
                        </span>
                        <span className="text-slate-500">
                          DFII10 {ev.real_yield_reaction_bps >= 0 ? '+' : ''}
                          {ev.real_yield_reaction_bps.toFixed(1)} bps · DXY{' '}
                          {ev.dxy_reaction >= 0 ? '+' : ''}
                          {ev.dxy_reaction.toFixed(2)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-medium text-slate-900">{ev.headline}</p>
                      <p className="mt-0.5 text-xs text-slate-600">{ev.gold_implication}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Live Citations & Triggering Articles Hub */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Live Citations &amp; Triggering Articles Hub
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Verified reporting and official notes triggering fundamental updates
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onOpenDailyArticles && (
                <button
                  type="button"
                  onClick={onOpenDailyArticles}
                  className="px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                >
                  Open Live Daily Feed
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAllCitations((v) => !v)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
              >
                {showAllCitations ? 'All Windows' : `Only ${timeframe.toUpperCase()}`}
              </button>
              <label htmlFor="citation-search" className="sr-only">
                Search citations
              </label>
              <input
                id="citation-search"
                type="search"
                placeholder="Search publisher or topic..."
                value={citationSearch}
                onChange={(e) => setCitationSearch(e.target.value)}
                className="w-44 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
              />
            </div>
          </div>

          {filteredArticles.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No citations match the current filter.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {filteredArticles.map((art) => (
                <li key={art.id} className="p-5 px-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-800">
                      {art.publisher} · {art.date}
                    </span>
                    <span className="font-mono text-slate-400">
                      {art.timeframes.map((t) => t.toUpperCase()).join(' / ')}
                    </span>
                  </div>
                  <h3 className="mt-1 text-sm font-medium text-slate-900">{art.title}</h3>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">{art.summary}</p>
                  <p className="mt-1.5 text-xs font-mono text-amber-800">
                    Verify: {art.verifyChecklist}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Live Data Verification Sources
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Official releases and cross-asset checks
            </p>
          </div>
          <ul className="divide-y divide-slate-100">
            {LIVE_VERIFICATION_PLATFORMS.map((plat) => (
              <li key={plat.name} className="px-5 py-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">{plat.name}</span>
                  <span className="text-xs font-mono text-slate-400">{plat.domain}</span>
                </div>
                <p className="text-xs text-slate-600 mt-1">{plat.scope}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
