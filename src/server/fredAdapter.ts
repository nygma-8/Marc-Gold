import type { Dfii10Point } from '../types/macro.ts';

export interface FredDfii10Result {
  latestPct: number;
  prevPct: number;
  moveBps: number;
  observationDate: string;
  series: Dfii10Point[];
  isFallback: boolean;
  note: string;
}

const FALLBACK_SERIES: Dfii10Point[] = [
  { date: '2026-11-16', value: 2.74 },
  { date: '2026-11-17', value: 2.76 },
  { date: '2026-11-18', value: 2.79 },
  { date: '2026-11-19', value: 2.81 },
  { date: '2026-11-20', value: 2.84 },
  { date: '2026-11-23', value: 2.82 },
  { date: '2026-11-24', value: 2.86 },
  { date: '2026-11-25', value: 2.88 },
  { date: '2026-11-26', value: 2.87 },
  { date: '2026-11-27', value: 2.91 },
  { date: '2026-11-30', value: 2.92 },
  { date: '2026-12-01', value: 2.90 },
  { date: '2026-12-02', value: 2.93 },
  { date: '2026-12-03', value: 2.95 },
  { date: '2026-12-04', value: 2.89 },
];

export function parseFredCsv(csvText: string): Dfii10Point[] {
  const lines = csvText.trim().split(/\r?\n/);
  const points: Dfii10Point[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const parts = line.split(',');
    if (parts.length < 2) continue;
    const date = parts[0].trim();
    const rawVal = parts[1].trim();
    if (!rawVal || rawVal === '.') continue;
    const val = Number(rawVal);
    if (Number.isFinite(val)) {
      points.push({ date, value: val });
    }
  }

  return points;
}

export async function fetchFredDfii10(
  timeoutMs = 10000,
  fallbackYieldPct?: number
): Promise<FredDfii10Result> {
  const url = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DFII10';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'GoldMacroAnalystMonitor/1.0',
        Accept: 'text/csv,text/plain',
      },
    });

    if (!response.ok) {
      throw new Error(`FRED HTTP ${response.status}`);
    }

    const text = await response.text();
    const allPoints = parseFredCsv(text);
    if (allPoints.length < 2) {
      throw new Error('FRED CSV returned fewer than 2 valid observations.');
    }

    const recent = allPoints.slice(-45);
    const latest = recent[recent.length - 1];
    const prev = recent[recent.length - 2];
    const moveBps = Number(((latest.value - prev.value) * 100).toFixed(1));

    return {
      latestPct: latest.value,
      prevPct: prev.value,
      moveBps,
      observationDate: latest.date,
      series: recent,
      isFallback: false,
      note: `Live FRED CSV observation (${latest.date})`,
    };
  } catch (err) {
    const latest = FALLBACK_SERIES[FALLBACK_SERIES.length - 1];
    const prev = FALLBACK_SERIES[FALLBACK_SERIES.length - 2];
    const resolvedLatest = fallbackYieldPct ?? latest.value;
    const reason = err instanceof Error ? err.message : 'Network error';
    return {
      latestPct: resolvedLatest,
      prevPct: prev.value,
      moveBps: Number(((resolvedLatest - prev.value) * 100).toFixed(1)),
      observationDate: latest.date,
      series: FALLBACK_SERIES,
      isFallback: true,
      note: `Fallback prior series used (${reason})`,
    };
  } finally {
    clearTimeout(timer);
  }
}
