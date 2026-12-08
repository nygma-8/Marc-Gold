import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Clock, ExternalLink, TrendingDown, TrendingUp } from 'lucide-react';
import { computeXauWindowStats } from '../engine/researchMetrics.ts';
import type {
  DailyArticle,
  MacroSnapshot,
  XauChartPoint,
  XauChartResponse,
  XauChartTimeframe,
} from '../types/macro.ts';

interface LiveXauChartProps {
  snapshot?: MacroSnapshot;
  articles?: DailyArticle[];
  wireFetchedAt?: string | null;
  initialChartData?: XauChartResponse | null;
}

type ChartViewMode = 'area' | 'candles';

const TIMEFRAMES: XauChartTimeframe[] = ['15m', '1H', '4H', '1D'];
const VIEW_MODES: Array<{ id: ChartViewMode; label: string }> = [
  { id: 'area', label: 'Area' },
  { id: 'candles', label: 'Candles' },
];
const BASE_POLL_SEC = 8;
const MAX_BACKOFF_SEC = 32;

function formatChartTimestamp(iso: string, timeframe: XauChartTimeframe): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  if (timeframe === '1D') {
    return date.toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
  }
  if (timeframe === '4H') {
    return date.toLocaleString('en-US', {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatTickClock(iso?: string | null): string {
  if (!iso) return '--:--:--';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function formatWireTimestamp(iso?: string | null): string {
  if (!iso) return 'Syncing wire...';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const diffMin = Math.floor((Date.now() - date.getTime()) / 60000);
  const timePart = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  if (diffMin < 1) return `Updated just now (${timePart})`;
  if (diffMin < 60) return `Updated ${diffMin}m ago (${timePart})`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Updated ${diffHr}h ago (${timePart})`;
  return `${date.toLocaleDateString('en-US', { month: 'short', day: '2-digit' })} ${timePart}`;
}

function findNearestPointIndex(points: XauChartPoint[], targetIso: string): number | null {
  if (points.length === 0) return null;
  const targetMs = new Date(targetIso).getTime();
  if (Number.isNaN(targetMs)) return null;

  let bestIdx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < points.length; i++) {
    const ptMs = new Date(points[i].timestamp).getTime();
    if (Number.isNaN(ptMs)) continue;
    const diff = Math.abs(ptMs - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function buildBaselineChart(
  timeframe: XauChartTimeframe,
  snapshot?: MacroSnapshot
): XauChartResponse {
  const spot = snapshot?.xauusd_spot ?? 3653.4;
  const nowMs = snapshot?.timestamp ? new Date(snapshot.timestamp).getTime() : Date.now();
  const safeNowMs = Number.isNaN(nowMs) ? Date.now() : nowMs;
  const stepMsMap: Record<XauChartTimeframe, number> = {
    '15m': 15 * 60 * 1000,
    '1H': 60 * 60 * 1000,
    '4H': 4 * 60 * 60 * 1000,
    '1D': 24 * 60 * 60 * 1000,
  };
  const stepMs = stepMsMap[timeframe];
  const points: XauChartPoint[] = Array.from({ length: 10 }, (_, idx) => ({
    timestamp: new Date(safeNowMs - (9 - idx) * stepMs).toISOString(),
    price: spot,
    open: spot,
    high: spot,
    low: spot,
  }));

  return {
    ok: true,
    symbol: 'GC=F',
    timeframe,
    spot,
    prev_close: spot,
    delta: 0,
    delta_pct: 0,
    support: snapshot?.xauusd_support ?? 3630,
    resistance: snapshot?.xauusd_resistance ?? 3820,
    is_fallback: Boolean(snapshot?.is_fallback ?? true),
    fetched_at: new Date(safeNowMs).toISOString(),
    note: 'Aligning with live XAU/USD (GC=F) feed',
    points,
  };
}

export function LiveXauChart({
  snapshot,
  articles = [],
  wireFetchedAt,
  initialChartData = null,
}: LiveXauChartProps) {
  const [timeframe, setTimeframe] = useState<XauChartTimeframe>('1H');
  const [viewMode, setViewMode] = useState<ChartViewMode>('area');
  const [chartData, setChartData] = useState<XauChartResponse | null>(initialChartData);
  const [loading, setLoading] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [pinnedArticleId, setPinnedArticleId] = useState<string | null>(null);
  const [pollTrigger, setPollTrigger] = useState(0);
  const [backoffSec, setBackoffSec] = useState(BASE_POLL_SEC);
  const [secondsLeft, setSecondsLeft] = useState(BASE_POLL_SEC);
  const [lastTickAt, setLastTickAt] = useState<string | null>(
    initialChartData?.fetched_at ?? snapshot?.timestamp ?? null
  );
  const [tickDirection, setTickDirection] = useState<'up' | 'down' | null>(null);
  const [newsPulse, setNewsPulse] = useState(false);

  const prevSpotRef = useRef<number | null>(initialChartData?.spot ?? null);
  const prevWireSigRef = useRef<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadChart() {
      setLoading(true);
      try {
        const res = await fetch(`/api/xau-chart?timeframe=${encodeURIComponent(timeframe)}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          if (active) {
            setBackoffSec((prev) => Math.min(MAX_BACKOFF_SEC, prev * 2));
          }
          return;
        }
        const json = (await res.json()) as XauChartResponse;
        if (active && json && Array.isArray(json.points) && json.points.length > 0) {
          if (prevSpotRef.current !== null && Math.abs(json.spot - prevSpotRef.current) >= 0.01) {
            setTickDirection(json.spot > prevSpotRef.current ? 'up' : 'down');
          }
          prevSpotRef.current = json.spot;
          setChartData(json);
          setLastTickAt(new Date().toISOString());
          setHoverIdx(null);

          const nextCadence = json.is_fallback
            ? Math.min(MAX_BACKOFF_SEC, BASE_POLL_SEC * 2)
            : BASE_POLL_SEC;
          setBackoffSec(nextCadence);
          setSecondsLeft(nextCadence);
        }
      } catch {
        if (active && !controller.signal.aborted) {
          setBackoffSec((prev) => {
            const next = Math.min(MAX_BACKOFF_SEC, prev * 2);
            setSecondsLeft(next);
            return next;
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadChart();
    return () => {
      active = false;
      controller.abort();
    };
  }, [timeframe, snapshot?.timestamp, pollTrigger]);

  // Responsive 1-second countdown and resilient market poll trigger
  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setPollTrigger((n) => n + 1);
          return backoffSec;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [backoffSec]);

  // Clear micro-tick price flash smoothly
  useEffect(() => {
    if (!tickDirection) return;
    const t = setTimeout(() => setTickDirection(null), 1400);
    return () => clearTimeout(t);
  }, [tickDirection]);

  // Detect new wire headlines or refreshed wire timestamp and pulse header/strip briefly
  const wireSignal = `${articles[0]?.id ?? ''}|${wireFetchedAt ?? ''}`;
  useEffect(() => {
    if (!articles.length && !wireFetchedAt) return;
    if (prevWireSigRef.current === null) {
      prevWireSigRef.current = wireSignal;
      return;
    }
    if (prevWireSigRef.current !== wireSignal) {
      prevWireSigRef.current = wireSignal;
      setNewsPulse(true);
      const t = setTimeout(() => setNewsPulse(false), 4500);
      return () => clearTimeout(t);
    }
  }, [articles.length, wireFetchedAt, wireSignal]);

  const effectiveChart = useMemo(() => {
    const base = chartData ?? buildBaselineChart(timeframe, snapshot);
    const xauFeed = snapshot?.feeds?.find((f) => f.key === 'xauusd');
    const isManualSnapshot = xauFeed?.status === 'manual';

    if (
      snapshot &&
      !isManualSnapshot &&
      Number.isFinite(snapshot.xauusd_spot) &&
      snapshot.xauusd_spot > 0 &&
      !base.is_fallback
    ) {
      const syncedSpot = Number(snapshot.xauusd_spot.toFixed(2));
      const firstPrice = base.points[0]?.price ?? syncedSpot;
      const syncedDelta = Number((syncedSpot - firstPrice).toFixed(2));
      const syncedDeltaPct =
        firstPrice > 0 ? Number(((syncedDelta / firstPrice) * 100).toFixed(2)) : 0;

      const updatedPoints = [...base.points];
      const lastPoint = updatedPoints[updatedPoints.length - 1];
      if (lastPoint && Math.abs(lastPoint.price - syncedSpot) >= 0.01) {
        updatedPoints[updatedPoints.length - 1] = {
          ...lastPoint,
          price: syncedSpot,
          high:
            lastPoint.high !== undefined
              ? Math.max(lastPoint.high, syncedSpot)
              : syncedSpot,
          low:
            lastPoint.low !== undefined ? Math.min(lastPoint.low, syncedSpot) : syncedSpot,
        };
      }

      return {
        ...base,
        spot: syncedSpot,
        delta: syncedDelta,
        delta_pct: syncedDeltaPct,
        support: snapshot.xauusd_support ?? base.support,
        resistance: snapshot.xauusd_resistance ?? base.resistance,
        points: updatedPoints,
      };
    }

    return base;
  }, [chartData, snapshot, timeframe]);

  const recentHeadlines = useMemo(() => articles.slice(0, 3), [articles]);
  const pinnedArticle = useMemo(
    () => recentHeadlines.find((a) => a.id === pinnedArticleId) ?? null,
    [pinnedArticleId, recentHeadlines]
  );

  const pinnedPointIdx = useMemo(() => {
    if (!pinnedArticle) return null;
    return findNearestPointIndex(effectiveChart.points, pinnedArticle.published_at);
  }, [effectiveChart.points, pinnedArticle]);

  const points = effectiveChart.points;
  const width = 720;
  const height = 240;
  const padLeft = 58;
  const padRight = 18;
  const padTop = 20;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const windowStats = useMemo(() => computeXauWindowStats(points), [points]);

  const { sessionHigh, sessionLow } = useMemo(() => {
    if (points.length === 0) {
      return { sessionHigh: effectiveChart.spot, sessionLow: effectiveChart.spot };
    }
    return {
      sessionHigh: windowStats.sessionHigh,
      sessionLow: windowStats.sessionLow,
    };
  }, [points.length, effectiveChart.spot, windowStats.sessionHigh, windowStats.sessionLow]);

  const spread = Math.max(4, sessionHigh - sessionLow);
  const padding = spread * 0.16;
  const minVal = Math.floor((sessionLow - padding) * 10) / 10;
  const maxVal = Math.ceil((sessionHigh + padding) * 10) / 10;
  const range = Math.max(1, maxVal - minVal);

  const getX = (idx: number) =>
    points.length <= 1 ? padLeft + plotW / 2 : padLeft + (idx / (points.length - 1)) * plotW;
  const getY = (val: number) => padTop + (1 - (val - minVal) / range) * plotH;

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(pt.price).toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 0
      ? `${linePath} L ${getX(points.length - 1).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${getX(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => minVal + t * range);
  const xTickIndices = Array.from(
    new Set([0, Math.floor((points.length - 1) / 2), Math.max(0, points.length - 1)])
  );

  const lastIdx = Math.max(0, points.length - 1);
  const lastPoint = points[lastIdx] ?? {
    timestamp: effectiveChart.fetched_at,
    price: effectiveChart.spot,
  };

  const activeIdx =
    hoverIdx !== null && points[hoverIdx]
      ? hoverIdx
      : pinnedPointIdx !== null && points[pinnedPointIdx]
        ? pinnedPointIdx
        : lastIdx;
  const activePoint = points[activeIdx] ?? lastPoint;

  const isPositive = effectiveChart.delta >= 0;
  const strokeColor = isPositive ? '#047857' : '#b91c1c';
  const fillColor = isPositive ? '#10b981' : '#ef4444';

  const supportInDomain =
    effectiveChart.support >= minVal && effectiveChart.support <= maxVal;
  const resistanceInDomain =
    effectiveChart.resistance >= minVal && effectiveChart.resistance <= maxVal;

  const latestWireIso = wireFetchedAt || recentHeadlines[0]?.published_at || null;
  const candleWidth = Math.max(3, Math.min(10, (plotW / Math.max(1, points.length)) * 0.58));

  return (
    <section
      aria-label="Live XAU/USD Chart and News Follow-Along"
      className={`bg-white border rounded-lg overflow-hidden transition-colors duration-500 ${
        newsPulse ? 'border-amber-500 ring-1 ring-amber-400/50' : 'border-slate-200'
      }`}
    >
      <div className="p-5 sm:px-6 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Live XAU/USD Chart ({effectiveChart.symbol})
            </h3>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-mono font-medium ${
                effectiveChart.is_fallback ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              <span className="relative flex h-2 w-2" aria-hidden="true">
                {!effectiveChart.is_fallback && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
                )}
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${
                    effectiveChart.is_fallback ? 'bg-amber-600' : 'bg-emerald-600'
                  }`}
                />
              </span>
              <span>{effectiveChart.is_fallback ? 'Baseline Fallback' : 'Live GC=F'}</span>
            </span>

            {newsPulse && (
              <span
                aria-live="polite"
                className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded"
              >
                <Activity className="w-3 h-3" aria-hidden="true" />
                <span>Wire Synced</span>
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {effectiveChart.note} ·{' '}
            {loading ? 'Tick syncing...' : `Next poll ${secondsLeft}s`} · Tick{' '}
            {formatTickClock(lastTickAt)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          {/* View Mode Toggle: Area vs Candles */}
          <div
            role="group"
            aria-label="XAU/USD chart view mode"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md"
          >
            {VIEW_MODES.map((mode) => {
              const active = viewMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setViewMode(mode.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>

          {/* Timeframe Toggle */}
          <div
            role="group"
            aria-label="XAU/USD chart timeframe"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md"
          >
            {TIMEFRAMES.map((tf) => {
              const active = timeframe === tf;
              return (
                <button
                  key={tf}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTimeframe(tf)}
                  className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tf}
                </button>
              );
            })}
          </div>

          {/* Live Spot & Delta Readout */}
          <div className="text-left sm:text-right min-w-[132px]" aria-live="polite">
            <div
              className={`font-mono text-lg font-bold tabular-nums transition-colors duration-500 ${
                tickDirection === 'up'
                  ? 'text-emerald-700'
                  : tickDirection === 'down'
                    ? 'text-red-700'
                    : 'text-slate-900'
              }`}
            >
              $
              {activePoint.price.toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </div>
            <div
              className={`inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums ${
                isPositive ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {hoverIdx !== null ? (
                <span className="text-slate-600 font-normal">
                  {viewMode === 'candles' &&
                  activePoint.open !== undefined &&
                  activePoint.high !== undefined &&
                  activePoint.low !== undefined
                    ? `O ${activePoint.open.toFixed(1)} H ${activePoint.high.toFixed(1)} L ${activePoint.low.toFixed(1)}`
                    : `Bar ${formatChartTimestamp(activePoint.timestamp, timeframe)}`}
                </span>
              ) : pinnedArticle ? (
                <span className="text-amber-800 font-medium">
                  Near news · {formatChartTimestamp(activePoint.timestamp, timeframe)}
                </span>
              ) : (
                <>
                  {isPositive ? (
                    <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {isPositive ? '+' : ''}
                    ${effectiveChart.delta.toFixed(2)} ({isPositive ? '+' : ''}
                    {effectiveChart.delta_pct.toFixed(2)}%) · {timeframe}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="px-4 sm:px-6 pt-4 pb-2 w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label={`Live XAU/USD ${timeframe} ${viewMode} chart at $${effectiveChart.spot.toFixed(2)}`}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="xauAreaGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={fillColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={fillColor} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {yTicks.map((tick, idx) => {
            const y = getY(tick);
            return (
              <g key={`y-tick-${idx}`}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#f1f5f9"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 font-mono text-[11px]"
                >
                  ${tick.toFixed(0)}
                </text>
              </g>
            );
          })}

          {/* Session High & Low Range Guides */}
          {points.length >= 2 && sessionHigh > sessionLow && (
            <>
              <line
                x1={padLeft}
                y1={getY(sessionHigh)}
                x2={width - padRight}
                y2={getY(sessionHigh)}
                stroke="#e2e8f0"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft + 4}
                y={Math.max(padTop + 10, getY(sessionHigh) - 4)}
                className="fill-slate-500 font-mono text-[10px]"
              >
                Hi ${sessionHigh.toFixed(2)}
              </text>

              <line
                x1={padLeft}
                y1={getY(sessionLow)}
                x2={width - padRight}
                y2={getY(sessionLow)}
                stroke="#e2e8f0"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft + 4}
                y={Math.min(padTop + plotH - 4, getY(sessionLow) + 11)}
                className="fill-slate-500 font-mono text-[10px]"
              >
                Lo ${sessionLow.toFixed(2)}
              </text>
            </>
          )}

          {supportInDomain && (
            <g>
              <line
                x1={padLeft}
                y1={getY(effectiveChart.support)}
                x2={width - padRight}
                y2={getY(effectiveChart.support)}
                stroke="#0284c7"
                strokeWidth="1.25"
                strokeDasharray="4 4"
              />
              <text
                x={width - padRight}
                y={Math.max(padTop + 12, getY(effectiveChart.support) - 5)}
                textAnchor="end"
                className="fill-sky-700 font-mono text-[10px] font-medium"
              >
                Sup ${effectiveChart.support.toFixed(0)}
              </text>
            </g>
          )}

          {resistanceInDomain && (
            <g>
              <line
                x1={padLeft}
                y1={getY(effectiveChart.resistance)}
                x2={width - padRight}
                y2={getY(effectiveChart.resistance)}
                stroke="#b45309"
                strokeWidth="1.25"
                strokeDasharray="4 4"
              />
              <text
                x={width - padRight}
                y={Math.max(padTop + 12, getY(effectiveChart.resistance) - 5)}
                textAnchor="end"
                className="fill-amber-700 font-mono text-[10px] font-medium"
              >
                Res ${effectiveChart.resistance.toFixed(0)}
              </text>
            </g>
          )}

          {/* Area or Candlestick Series */}
          {viewMode === 'area' ? (
            <>
              {areaPath && (
                <path
                  d={areaPath}
                  fill="url(#xauAreaGradient)"
                  className="transition-all duration-300 ease-out"
                />
              )}
              {linePath && (
                <path
                  d={linePath}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  className="transition-all duration-300 ease-out"
                />
              )}
            </>
          ) : (
            points.map((pt, idx) => {
              const prevPt = idx > 0 ? points[idx - 1] : pt;
              const openVal = pt.open ?? prevPt.price;
              const closeVal = pt.price;
              const highVal = pt.high ?? Math.max(openVal, closeVal);
              const lowVal = pt.low ?? Math.min(openVal, closeVal);
              const bull = closeVal >= openVal;
              const color = bull ? '#047857' : '#b91c1c';
              const cx = getX(idx);
              const yOpen = getY(openVal);
              const yClose = getY(closeVal);
              const bodyTop = Math.min(yOpen, yClose);
              const bodyH = Math.max(2, Math.abs(yClose - yOpen));
              return (
                <g key={`candle-${idx}-${pt.timestamp}`}>
                  <line
                    x1={cx}
                    y1={getY(highVal)}
                    x2={cx}
                    y2={getY(lowVal)}
                    stroke={color}
                    strokeWidth="1.2"
                  />
                  <rect
                    x={cx - candleWidth / 2}
                    y={bodyTop}
                    width={candleWidth}
                    height={bodyH}
                    rx="1"
                    fill={color}
                    fillOpacity={bull ? '0.85' : '0.9'}
                  />
                </g>
              );
            })
          )}

          {/* Live Spot Horizontal Guide + Pulsing Latest Marker */}
          {points.length > 0 && (
            <>
              <line
                x1={padLeft}
                y1={getY(lastPoint.price)}
                x2={width - padRight}
                y2={getY(lastPoint.price)}
                stroke={strokeColor}
                strokeOpacity="0.35"
                strokeWidth="1"
                strokeDasharray="2 3"
              />
              {!effectiveChart.is_fallback && (
                <circle
                  cx={getX(lastIdx)}
                  cy={getY(lastPoint.price)}
                  r="8"
                  fill={strokeColor}
                  fillOpacity="0.22"
                  className="animate-pulse"
                />
              )}
              <circle
                cx={getX(lastIdx)}
                cy={getY(lastPoint.price)}
                r="4"
                fill={strokeColor}
                stroke="#ffffff"
                strokeWidth="1.75"
              />
            </>
          )}

          {/* Active Hover or Pinned Headline Crosshair */}
          {points.length > 0 && (hoverIdx !== null || pinnedPointIdx !== null) && (
            <>
              <line
                x1={getX(activeIdx)}
                y1={padTop}
                x2={getX(activeIdx)}
                y2={padTop + plotH}
                stroke={pinnedPointIdx === activeIdx && hoverIdx === null ? '#d97706' : '#94a3b8'}
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle
                cx={getX(activeIdx)}
                cy={getY(activePoint.price)}
                r="4.5"
                fill={pinnedPointIdx === activeIdx && hoverIdx === null ? '#b45309' : '#0f172a'}
                stroke="#ffffff"
                strokeWidth="2"
              />
            </>
          )}

          {xTickIndices.map((idx) => (
            <text
              key={`x-tick-${idx}`}
              x={getX(idx)}
              y={height - 8}
              textAnchor={idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'}
              className="fill-slate-400 font-mono text-[11px]"
            >
              {points[idx] ? formatChartTimestamp(points[idx].timestamp, timeframe) : ''}
            </text>
          ))}

          {points.map((pt, idx) => {
            const colW = plotW / Math.max(1, points.length);
            return (
              <rect
                key={`col-${idx}-${pt.timestamp}`}
                x={getX(idx) - colW / 2}
                y={padTop}
                width={Math.max(colW, 6)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            );
          })}
        </svg>
      </div>

      {/* News-to-Price Follow-Along Context */}
      <div
        className={`px-5 sm:px-6 py-3.5 border-t border-slate-200 space-y-2.5 transition-colors duration-500 ${
          newsPulse ? 'bg-amber-50/70' : 'bg-slate-50'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="inline-flex items-center gap-1.5 font-mono tabular-nums">
            <Clock
              className={`w-3.5 h-3.5 shrink-0 ${
                newsPulse ? 'text-amber-600 animate-pulse' : 'text-amber-700'
              }`}
              aria-hidden="true"
            />
            <span className="font-medium text-slate-800">Wire Sync:</span>
            <span>{formatWireTimestamp(latestWireIso)}</span>
          </div>
          <div className="font-mono tabular-nums text-slate-600">
            Range ${sessionLow.toLocaleString()}–${sessionHigh.toLocaleString()} (
            {windowStats.highLowRangePct.toFixed(2)}%) · Bar σ{' '}
            {windowStats.realizedBarVolPct.toFixed(2)}% · Sup $
            {effectiveChart.support.toLocaleString()} · Res $
            {effectiveChart.resistance.toLocaleString()}
          </div>
        </div>

        {recentHeadlines.length > 0 && (
          <ul
            aria-label="Recent wire headlines aligned to chart timeline"
            className="divide-y divide-slate-200 border border-slate-200 rounded-md bg-white"
          >
            {recentHeadlines.map((art) => {
              const isPinned = pinnedArticleId === art.id;
              return (
                <li
                  key={art.id}
                  onMouseEnter={() => setPinnedArticleId(art.id)}
                  onMouseLeave={() => setPinnedArticleId(null)}
                  className={`px-3 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 transition-colors ${
                    isPinned ? 'bg-amber-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="font-mono text-[11px] text-amber-800 font-medium tabular-nums shrink-0">
                      {formatChartTimestamp(art.published_at, '1H')}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 shrink-0">
                      {art.publisher}
                    </span>
                    <a
                      href={art.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onFocus={() => setPinnedArticleId(art.id)}
                      onBlur={() => setPinnedArticleId(null)}
                      className="text-xs font-medium text-slate-900 hover:text-amber-800 hover:underline truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded"
                    >
                      {art.title}
                    </a>
                  </div>
                  <a
                    href={art.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${art.title}`}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 shrink-0 self-end sm:self-center"
                  >
                    <span>Read</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
