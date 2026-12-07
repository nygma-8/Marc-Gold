import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, ExternalLink, Mail, RefreshCw, Send } from 'lucide-react';
import { renderDailyArticlesEmailText } from '../engine/articlesFormatter.ts';
import { LiveXauChart } from './LiveXauChart.tsx';
import type {
  ArticlePublisher,
  DailyArticle,
  DailyArticlesResponse,
  Dfii10Point,
  DomainSubtopic,
  MacroSnapshot,
  SchedulerState,
} from '../types/macro.ts';

interface DailyArticlesViewProps {
  scheduler: SchedulerState;
  snapshot?: MacroSnapshot;
  dfii10Series?: Dfii10Point[];
  onEmailDailyDigest: (subject: string, body: string) => void;
  onToggleAutoPost: (enabled: boolean) => Promise<void>;
  onOpenGuidance?: () => void;
}

const SUBTOPICS: Array<'all' | DomainSubtopic> = [
  'all',
  'Gold & Bullion',
  'Fed & Real Yields',
  'Inflation & Labor',
  'USD & FX Crosses',
  'Energy & Geopolitics',
];

const PUBLISHERS: Array<'all' | ArticlePublisher> = [
  'all',
  'TheStreet',
  'Yahoo Finance',
  'Investing.com',
  'MishTalk',
];

function formatRelativeOrUtc(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const diffMs = Date.now() - d.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins >= 1 && diffMins < 60) return `${diffMins} minutes ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours >= 1 && diffHours < 24) return `${diffHours} hour${diffHours === 1 ? '' : 's'} ago`;
    return d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
  } catch {
    return iso;
  }
}

function buildLiveSparklinePath(series: Dfii10Point[] | undefined): string | null {
  if (!series || series.length < 2) return null;
  const recent = series.slice(-18);
  const values = recent.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(0.05, max - min);
  return recent
    .map((pt, idx) => {
      const x = ((idx / (recent.length - 1)) * 160).toFixed(1);
      const y = (52 - ((pt.value - min) / span) * 36).toFixed(1);
      return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`;
    })
    .join(' ');
}

function getLiveTopicBadge(
  topic: DomainSubtopic,
  snapshot?: MacroSnapshot
): { label: string; toneClass: string } {
  if (!snapshot) {
    return { label: topic.toUpperCase(), toneClass: 'text-amber-300' };
  }
  switch (topic) {
    case 'Gold & Bullion':
      return {
        label: `XAU $${snapshot.xauusd_spot.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`,
        toneClass: 'text-amber-300',
      };
    case 'Fed & Real Yields':
      return {
        label: `DFII10 ${snapshot.dfii10_pct.toFixed(2)}% (${snapshot.dfii10_move_bps >= 0 ? '+' : ''}${snapshot.dfii10_move_bps.toFixed(1)} bps)`,
        toneClass: snapshot.dfii10_move_bps > 0 ? 'text-rose-300' : 'text-sky-300',
      };
    case 'Inflation & Labor':
      return {
        label: `FED 25BP ${snapshot.fed_25bps_prob_pct.toFixed(0)}% · ${snapshot.event_surprise_z >= 0 ? '+' : ''}${snapshot.event_surprise_z.toFixed(2)}σ`,
        toneClass: 'text-emerald-300',
      };
    case 'USD & FX Crosses': {
      const dxyDelta = snapshot.dxy - (snapshot.dxy_prev ?? snapshot.dxy);
      return {
        label: `DXY ${snapshot.dxy.toFixed(2)} (${dxyDelta >= 0 ? '+' : ''}${dxyDelta.toFixed(2)})`,
        toneClass: 'text-amber-300',
      };
    }
    case 'Energy & Geopolitics':
      return {
        label: snapshot.macro_channel?.gold_bias
          ? `${snapshot.macro_channel.gold_bias.toUpperCase()}`
          : 'ENERGY & RISK',
        toneClass: 'text-rose-300',
      };
  }
}

const GOLD_FALLBACK_ASSETS = [
  '/src/assets/images/gold_trading_desk_1796648900019.jpg',
  '/assets/marco_gold_bars.png',
  '/assets/aistudio/image_988b1e60.png',
];

function selectFallbackTopicAsset(article: DailyArticle, index: number): string {
  const primaryTopic = article.subtopics[0] ?? 'Gold & Bullion';
  const titleLower = article.title.toLowerCase();

  if (primaryTopic === 'Fed & Real Yields' || /\b(fed|fomc|powell|yield|rate|treasury)\b/.test(titleLower)) {
    if (primaryTopic !== 'Gold & Bullion') {
      return '/src/assets/images/fed_yields_macro_1796648899680.jpg';
    }
  }
  if (primaryTopic === 'USD & FX Crosses') {
    return '/src/assets/images/usd_fx_macro_1796648900918.jpg';
  }
  if (primaryTopic === 'Energy & Geopolitics') {
    return '/src/assets/images/energy_geopolitics_1796648901246.jpg';
  }
  if (primaryTopic === 'Inflation & Labor') {
    return '/src/assets/images/fed_yields_macro_1796648899680.jpg';
  }

  // Rotate cleanly across distinct gold/macro visuals so adjacent articles never repeat identically
  if (/\b(breakout|resistance|support|options|macro|chart|levels?)\b/.test(titleLower)) {
    return index % 2 === 0
      ? '/src/assets/images/gold_trading_desk_1796648900019.jpg'
      : '/assets/marco_gold_bars.png';
  }
  return GOLD_FALLBACK_ASSETS[index % GOLD_FALLBACK_ASSETS.length];
}

function ArticleThumbnail({
  article,
  index,
  snapshot,
  dfii10Series,
}: {
  article: DailyArticle;
  index: number;
  snapshot?: MacroSnapshot;
  dfii10Series?: Dfii10Point[];
}) {
  const [imgErrored, setImgErrored] = useState(false);
  const primaryTopic = article.subtopics[0] ?? 'Gold & Bullion';
  const liveBadge = getLiveTopicBadge(primaryTopic, snapshot);
  const hasLiveRemoteImage = Boolean(article.image_url) && !imgErrored;

  if (hasLiveRemoteImage) {
    return (
      <div className="relative w-36 sm:w-44 h-24 rounded-md overflow-hidden border border-slate-200 bg-slate-950 shrink-0">
        <img
          src={article.image_url}
          alt={`${article.publisher}: ${article.title}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgErrored(true)}
          className="h-full w-full object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/15 to-transparent"
        />
        <span
          className={`absolute bottom-1.5 left-2 right-2 truncate text-[10px] font-mono font-semibold tabular-nums ${liveBadge.toneClass}`}
        >
          {liveBadge.label}
        </span>
      </div>
    );
  }

  const fallbackImg = selectFallbackTopicAsset(article, index);
  const liveSparkline =
    primaryTopic === 'Fed & Real Yields' || primaryTopic === 'Inflation & Labor'
      ? buildLiveSparklinePath(dfii10Series)
      : null;

  return (
    <div className="relative w-36 sm:w-44 h-24 rounded-md overflow-hidden border border-slate-200 bg-slate-950 shrink-0">
      <img
        src={fallbackImg}
        alt={`${article.publisher} ${primaryTopic} briefing`}
        loading="lazy"
        className="h-full w-full object-cover opacity-85"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-slate-950/20"
      />
      {liveSparkline && (
        <svg
          viewBox="0 0 160 64"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full opacity-75 pointer-events-none"
        >
          <path
            d={liveSparkline}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="text-amber-400"
          />
        </svg>
      )}
      <div className="absolute inset-x-2 top-1.5 flex items-center justify-between text-[10px] font-mono text-slate-300">
        <span className="truncate">{article.domain}</span>
      </div>
      <span
        className={`absolute bottom-1.5 left-2 right-2 truncate text-[10px] font-mono font-semibold tabular-nums ${liveBadge.toneClass}`}
      >
        {liveBadge.label}
      </span>
    </div>
  );
}

export function DailyArticlesView({
  scheduler,
  snapshot,
  dfii10Series,
  onEmailDailyDigest,
  onToggleAutoPost,
  onOpenGuidance,
}: DailyArticlesViewProps) {
  const [data, setData] = useState<DailyArticlesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subtopicFilter, setSubtopicFilter] = useState<'all' | DomainSubtopic>('all');
  const [publisherFilter, setPublisherFilter] = useState<'all' | ArticlePublisher>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [postingTarget, setPostingTarget] = useState<string | null>(null);
  const [postBanner, setPostBanner] = useState<{ ok: boolean; text: string } | null>(null);

  const loadArticles = useCallback(async (force = false, silent = false) => {
    if (!silent) {
      if (force) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
    }
    try {
      const res = await fetch(force ? '/api/articles/refresh' : '/api/articles', {
        method: force ? 'POST' : 'GET',
      });
      if (!res.ok) {
        if (!silent) throw new Error(`HTTP ${res.status}`);
        return;
      }
      const json = (await res.json()) as DailyArticlesResponse;
      setData(json);
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'Unable to fetch daily domain articles.');
      }
    } finally {
      if (!silent) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadArticles(false, false);
    const timer = setInterval(() => {
      void loadArticles(false, true);
    }, 45000);
    return () => clearInterval(timer);
  }, [loadArticles]);

  const publisherSummaries = useMemo(() => {
    const list: Array<{
      publisher: ArticlePublisher;
      domain: string;
      status: 'ok' | 'error';
      matched: number;
      scanned: number;
      error?: string;
    }> = [
      { publisher: 'TheStreet', domain: 'thestreet.com', status: 'ok', matched: 0, scanned: 0 },
      { publisher: 'Yahoo Finance', domain: 'finance.yahoo.com', status: 'ok', matched: 0, scanned: 0 },
      { publisher: 'Investing.com', domain: 'investing.com', status: 'ok', matched: 0, scanned: 0 },
      { publisher: 'MishTalk', domain: 'mishtalk.com', status: 'ok', matched: 0, scanned: 0 },
    ];
    if (!data) return list;

    for (const item of list) {
      const matchingSources = data.sources.filter((s) => s.publisher === item.publisher);
      if (matchingSources.length === 0) continue;
      item.matched = matchingSources.reduce((acc, s) => acc + s.matched_count, 0);
      item.scanned = matchingSources.reduce((acc, s) => acc + s.total_scanned, 0);
      const anyOk = matchingSources.some((s) => s.status === 'ok');
      item.status = anyOk ? 'ok' : 'error';
      if (!anyOk) {
        item.error = matchingSources.find((s) => s.error)?.error;
      }
    }
    return list;
  }, [data]);

  const filteredArticles = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.articles.filter((art) => {
      if (publisherFilter !== 'all' && art.publisher !== publisherFilter) return false;
      if (subtopicFilter !== 'all' && !art.subtopics.includes(subtopicFilter)) return false;
      if (!q) return true;
      return (
        art.title.toLowerCase().includes(q) ||
        art.summary.toLowerCase().includes(q) ||
        art.publisher.toLowerCase().includes(q) ||
        art.subtopics.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [data, publisherFilter, searchQuery, subtopicFilter]);

  const handlePost = async (articleId?: string) => {
    const key = articleId || 'digest';
    setPostingTarget(key);
    setPostBanner(null);
    try {
      const res = await fetch('/api/articles/post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(articleId ? { article_id: articleId } : {}),
      });
      const json = (await res.json()) as {
        ok: boolean;
        detail: string;
        articles?: DailyArticle[];
      };
      setPostBanner({ ok: json.ok, text: json.detail });
      if (json.articles && data) {
        setData({ ...data, articles: json.articles });
      }
    } catch (err) {
      setPostBanner({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to post daily articles.',
      });
    } finally {
      setPostingTarget(null);
    }
  };

  const handleEmailFiltered = () => {
    const list = filteredArticles.length > 0 ? filteredArticles : data?.articles ?? [];
    if (list.length === 0) return;
    onEmailDailyDigest(
      `MARC Gold Daily Domain Articles (${new Date().toISOString().slice(0, 10)})`,
      renderDailyArticlesEmailText(list)
    );
  };

  return (
    <div className="space-y-6">
      {/* Dark Bullion Hero News Banner */}
      <section className="relative overflow-hidden rounded-lg border border-slate-900 bg-slate-950 text-white">
        <img
          src="/assets/aistudio/image_988b1e60.png"
          alt="Fine 999.9 gold bullion bars stacked under dramatic studio lighting"
          className="absolute inset-0 h-full w-full object-cover object-right opacity-85"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/90 to-slate-950/35"
        />

        <div className="relative p-6 sm:p-8 flex flex-col gap-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-amber-300 tabular-nums">
                <span>GOLD &amp; MACRO NEWS WIRE</span>
                {snapshot && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-slate-200">
                      XAU/USD ${snapshot.xauusd_spot.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-slate-300">
                      DFII10 {snapshot.dfii10_pct.toFixed(2)}%
                    </span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-slate-300">DXY {snapshot.dxy.toFixed(2)}</span>
                  </>
                )}
              </div>

              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance">
                Gold Perpetual &amp; Macro Futures News
              </h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                Live RSS screening across TheStreet, Yahoo Finance, Investing.com, and MishTalk filtered strictly for bullion, real yields, Fed policy, inflation, and dollar cross-currents.
              </p>
            </div>

            {onOpenGuidance && (
              <button
                type="button"
                onClick={onOpenGuidance}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900/90 hover:bg-slate-800 border border-amber-400/70 rounded-md shadow-sm whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <BookOpen className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span>Summarize XAU&apos;s latest news</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-white/15">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => loadArticles(true)}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-100 bg-white/10 hover:bg-white/20 disabled:opacity-60 rounded-md whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{refreshing ? 'Refreshing...' : 'Refresh Feeds'}</span>
              </button>

              <button
                type="button"
                onClick={handleEmailFiltered}
                disabled={!data || data.articles.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-amber-700 hover:bg-amber-600 disabled:opacity-60 rounded-md whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Email Daily Digest</span>
              </button>

              <button
                type="button"
                onClick={() => handlePost()}
                disabled={postingTarget !== null || !data || data.articles.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-950 bg-white hover:bg-slate-100 disabled:opacity-60 rounded-md whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{postingTarget === 'digest' ? 'Posting...' : 'Post Daily Digest'}</span>
              </button>
            </div>

            <label className="inline-flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(scheduler.auto_post_daily_articles)}
                onChange={(e) => void onToggleAutoPost(e.target.checked)}
                className="w-4 h-4 rounded border-slate-500 text-amber-600 focus:ring-amber-500"
              />
              <span>Auto-post new matches on scheduled runs</span>
            </label>
          </div>

          {postBanner && (
            <p
              aria-live="polite"
              className={`text-xs font-mono ${
                postBanner.ok ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {postBanner.text}
            </p>
          )}
        </div>
      </section>

      {/* Live XAU/USD Chart & News Follow-Along */}
      <LiveXauChart
        snapshot={snapshot}
        articles={data?.articles ?? []}
        wireFetchedAt={data?.fetched_at ?? null}
      />

      {/* 4-Column Publisher Status Strip */}
      <section
        aria-label="Publisher RSS feed status"
        className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
      >
        {publisherSummaries.map((pub) => (
          <div key={pub.publisher} className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900">{pub.publisher}</span>
              <span
                className={`text-xs font-medium ${
                  pub.status === 'ok' ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {pub.status === 'ok' ? 'Live RSS' : 'Unavailable'}
              </span>
            </div>
            <div className="mt-1 text-xs font-mono text-slate-500">{pub.domain}</div>
            <div className="mt-2 text-xs font-mono text-slate-700 tabular-nums">
              {pub.matched} matched / {pub.scanned} scanned
            </div>
            {pub.error && <div className="mt-1 text-xs text-amber-700">{pub.error}</div>}
          </div>
        ))}
      </section>

      {/* Editorial News Feed */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Filter by domain subtopic"
            className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md"
          >
            {SUBTOPICS.map((topic) => {
              const active = subtopicFilter === topic;
              return (
                <button
                  key={topic}
                  type="button"
                  onClick={() => setSubtopicFilter(topic)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {topic === 'all' ? 'All Subdomains' : topic}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="article-publisher-select" className="sr-only">
              Filter by publisher
            </label>
            <select
              id="article-publisher-select"
              value={publisherFilter}
              onChange={(e) => setPublisherFilter(e.target.value as 'all' | ArticlePublisher)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            >
              {PUBLISHERS.map((pub) => (
                <option key={pub} value={pub}>
                  {pub === 'all' ? 'All Publishers' : pub}
                </option>
              ))}
            </select>

            <label htmlFor="daily-article-search" className="sr-only">
              Search daily articles
            </label>
            <input
              id="daily-article-search"
              type="search"
              placeholder="Search headlines or topics..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-52 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
            />
          </div>
        </div>

        {loading && !data ? (
          <div className="p-6 space-y-4">
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="h-24 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : error && !data ? (
          <div role="alert" className="p-8 text-center">
            <p className="text-sm font-medium text-red-800">{error}</p>
            <button
              type="button"
              onClick={() => loadArticles(true)}
              className="mt-3 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md"
            >
              Retry Feeds
            </button>
          </div>
        ) : filteredArticles.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-700 font-medium">
              No articles match the selected publisher or subdomain filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSubtopicFilter('all');
                setPublisherFilter('all');
                setSearchQuery('');
              }}
              className="mt-3 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200">
            {filteredArticles.map((art, index) => (
              <li key={art.id} className="p-5 sm:px-6 hover:bg-slate-50/70 transition-colors">
                <article className="flex flex-col sm:flex-row items-start gap-4 sm:gap-5">
                  <ArticleThumbnail
                    article={art}
                    index={index}
                    snapshot={snapshot}
                    dfii10Series={dfii10Series}
                  />

                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-base sm:text-[17px] font-bold text-slate-900 leading-snug">
                      <a
                        href={art.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-amber-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded"
                      >
                        {art.title}
                      </a>
                    </h3>

                    <p className="mt-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-2">
                      {art.summary}
                    </p>

                    <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                      <span>
                        By <span className="font-medium text-slate-800">{art.publisher}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatRelativeOrUtc(art.published_at)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-800 font-medium">
                        {art.subtopics.join(' / ')}
                      </span>
                      {art.posted_to_webhook && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-700 font-medium">Posted</span>
                        </>
                      )}
                    </div>

                    {snapshot && (
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums">
                        <span className="text-slate-700">
                          XAU/USD{' '}
                          <span className="text-emerald-700 font-semibold">
                            ${snapshot.xauusd_spot.toLocaleString()}
                          </span>
                        </span>
                        <span className="text-slate-700">
                          DFII10{' '}
                          <span
                            className={
                              snapshot.dfii10_move_bps > 0
                                ? 'text-red-700 font-semibold'
                                : 'text-emerald-700 font-semibold'
                            }
                          >
                            {snapshot.dfii10_pct.toFixed(2)}% (
                            {snapshot.dfii10_move_bps >= 0 ? '+' : ''}
                            {snapshot.dfii10_move_bps.toFixed(1)} bps)
                          </span>
                        </span>
                        <span className="text-slate-700">
                          DXY <span className="font-semibold text-slate-900">{snapshot.dxy.toFixed(2)}</span>
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-start">
                    <button
                      type="button"
                      onClick={() => handlePost(art.id)}
                      disabled={postingTarget !== null}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                    >
                      <Send className="w-3 h-3" aria-hidden="true" />
                      <span>
                        {postingTarget === art.id
                          ? 'Posting...'
                          : art.posted_to_webhook
                            ? 'Repost'
                            : 'Post'}
                      </span>
                    </button>

                    <a
                      href={art.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                    >
                      <span>Open</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
