import { useState } from 'react';
import { computeDfii10Stats } from '../engine/researchMetrics.ts';
import type { Dfii10Point } from '../types/macro.ts';

interface Dfii10ChartProps {
  series: Dfii10Point[];
  highLevelThreshold: number;
  currentPct: number;
  moveBps: number;
  isFallback: boolean;
}

export function Dfii10Chart({
  series,
  highLevelThreshold,
  currentPct,
  moveBps,
  isFallback,
}: Dfii10ChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!series || series.length === 0) {
    return (
      <section className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-center items-center min-h-[320px]">
        <p className="text-sm text-slate-600">No DFII10 series observations available yet.</p>
      </section>
    );
  }

  const width = 720;
  const height = 260;
  const padLeft = 50;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 34;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const values = series.map((p) => p.value);
  const rawMin = Math.min(...values, highLevelThreshold - 0.15);
  const rawMax = Math.max(...values, highLevelThreshold + 0.1);
  const minVal = Math.floor((rawMin - 0.08) * 20) / 20;
  const maxVal = Math.ceil((rawMax + 0.08) * 20) / 20;
  const range = Math.max(0.2, maxVal - minVal);

  const getX = (idx: number) =>
    series.length === 1 ? padLeft + plotW / 2 : padLeft + (idx / (series.length - 1)) * plotW;

  const getY = (val: number) => padTop + (1 - (val - minVal) / range) * plotH;

  const linePath = series
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(pt.value).toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${getX(series.length - 1).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${getX(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const thresholdY = getY(highLevelThreshold);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => minVal + t * range);

  const activePoint = hoverIdx !== null && series[hoverIdx] ? series[hoverIdx] : series[series.length - 1];
  const activeIdx = hoverIdx !== null && series[hoverIdx] ? hoverIdx : series.length - 1;
  const stats = computeDfii10Stats(series);

  return (
    <section className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between h-full">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            10-Year TIPS Real Yield Trajectory (DFII10)
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {isFallback ? 'Fallback prior series' : 'Live FRED CSV daily series'} · Trigger threshold at{' '}
            <span className="font-mono tabular-nums text-slate-700">{highLevelThreshold.toFixed(2)}%</span>
          </p>
        </div>

        <div className="text-right" aria-live="polite">
          <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
            {activePoint.value.toFixed(2)}%
          </div>
          <div className="font-mono text-xs text-slate-500 tabular-nums">
            {hoverIdx !== null ? (
              <span>Observed {activePoint.date}</span>
            ) : (
              <span>
                Latest {currentPct.toFixed(2)}% · {moveBps >= 0 ? '+' : ''}
                {moveBps.toFixed(1)} bps
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="mt-4 w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label={`10-Year TIPS Real Yield chart showing ${series.length} observations with threshold at ${highLevelThreshold.toFixed(2)}%`}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Horizontal grid lines */}
          {yTicks.map((tick) => {
            const y = getY(tick);
            return (
              <g key={tick.toFixed(3)}>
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
                  {tick.toFixed(2)}%
                </text>
              </g>
            );
          })}

          {/* High regime threshold line */}
          {thresholdY >= padTop && thresholdY <= padTop + plotH && (
            <g>
              <line
                x1={padLeft}
                y1={thresholdY}
                x2={width - padRight}
                y2={thresholdY}
                stroke="#d97706"
                strokeWidth="1.5"
                strokeDasharray="5 4"
              />
              <text
                x={width - padRight}
                y={Math.max(padTop + 12, thresholdY - 6)}
                textAnchor="end"
                className="fill-amber-700 font-mono text-[10px] font-medium"
              >
                High Regime ({highLevelThreshold.toFixed(2)}%)
              </text>
            </g>
          )}

          {/* Area & Line */}
          <path d={areaPath} fill="#fef3c7" fillOpacity="0.45" />
          <path d={linePath} fill="none" stroke="#0f172a" strokeWidth="2" strokeLinejoin="round" />

          {/* Active hover crosshair */}
          <line
            x1={getX(activeIdx)}
            y1={padTop}
            x2={getX(activeIdx)}
            y2={padTop + plotH}
            stroke="#cbd5e1"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <circle
            cx={getX(activeIdx)}
            cy={getY(activePoint.value)}
            r="4.5"
            fill="#b45309"
            stroke="#ffffff"
            strokeWidth="2"
          />

          {/* X-axis date markers */}
          {Array.from(new Set([0, Math.floor((series.length - 1) / 2), series.length - 1])).map((idx) => (
            <text
              key={`tick-${idx}`}
              x={getX(idx)}
              y={height - 10}
              textAnchor={idx === 0 ? 'start' : idx === series.length - 1 ? 'end' : 'middle'}
              className="fill-slate-400 font-mono text-[11px]"
            >
              {series[idx]?.date}
            </text>
          ))}

          {/* Invisible hover columns for crisp pointer scrub */}
          {series.map((pt, idx) => {
            const colW = plotW / series.length;
            return (
              <rect
                key={pt.date}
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

      {stats.count > 0 && (
        <div
          aria-label="DFII10 window statistical distribution"
          className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] font-mono text-slate-600 tabular-nums"
        >
          <span>
            Window n={stats.count} · Mean {stats.meanPct?.toFixed(2)}% · Range{' '}
            {stats.minPct?.toFixed(2)}%–{stats.maxPct?.toFixed(2)}%
          </span>
          <span>
            σ {stats.stdDevBps?.toFixed(1)} bps · z{' '}
            {stats.latestZScore !== null
              ? `${stats.latestZScore >= 0 ? '+' : ''}${stats.latestZScore.toFixed(2)}`
              : '0.00'}{' '}
            · {stats.percentileRank}th pct
          </span>
        </div>
      )}
    </section>
  );
}
