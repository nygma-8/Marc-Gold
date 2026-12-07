import type { XauChartPoint, XauChartResponse, XauChartTimeframe } from '../types/macro.ts';

export interface MarketQuoteResult {
  symbol: 'DXY' | 'XAU/USD';
  source: 'LIVE_FEED' | 'FALLBACK';
  price: number;
  prevPrice?: number;
  changePct?: number;
  isFallback: boolean;
  fallbackReason?: string;
  fetchedAtUtc: string;
  adapterLabel?: string;
  note?: string;
}

export interface FedProbabilitiesResult {
  prob25Pct: number;
  prevProb25Pct: number;
  prob50TailPct: number;
  impliedMoveBps: number;
  effrPct: number;
  impliedRatePct: number;
  contractSymbol: string;
  effrDate: string;
  isFallback: boolean;
  fetchedAtUtc: string;
  adapterLabel: string;
  note: string;
}

function isFinitePositiveNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val > 0;
}

export function isSafeFeedUrl(rawUrl: string): { ok: boolean; reason?: string } {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, reason: 'Feed URL must use http or https.' };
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
      return { ok: false, reason: 'Private, loopback, and metadata feed addresses are blocked.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'Invalid feed URL syntax.' };
  }
}

function extractNumericFromJson(payload: unknown, candidateKeys: string[]): number | null {
  if (typeof payload === 'object' && payload !== null && !Array.isArray(payload)) {
    const rec = payload as Record<string, unknown>;
    for (const key of candidateKeys) {
      const val = rec[key];
      if (isFinitePositiveNumber(val)) return val;
      if (typeof val === 'string') {
        const parsed = Number(val);
        if (isFinitePositiveNumber(parsed)) return parsed;
      }
    }
    for (const nestedKey of ['data', 'quote', 'result', 'price', 'latest']) {
      if (nestedKey in rec) {
        const found = extractNumericFromJson(rec[nestedKey], candidateKeys);
        if (found !== null) return found;
      }
    }
  } else if (Array.isArray(payload) && payload.length > 0) {
    return extractNumericFromJson(payload[0], candidateKeys);
  }
  return null;
}

function parseQuoteResponse(rawText: string, candidateKeys: string[]): number {
  const stripped = rawText.trim();
  if (!stripped) {
    throw new Error('Empty response body from market feed.');
  }

  try {
    const parsed = JSON.parse(stripped) as unknown;
    const val = extractNumericFromJson(parsed, candidateKeys);
    if (val !== null) return val;
  } catch {
    // Fallback to plain numeric line parsing
  }

  const lines = stripped.split(/\r?\n/);
  const lastLine = (lines[lines.length - 1] || '').trim().replace(/^"+|"+$/g, '');
  const num = Number(lastLine);
  if (isFinitePositiveNumber(num)) {
    return num;
  }

  throw new Error('Could not parse positive numeric quote from feed response.');
}

async function httpGetText(
  url: string,
  timeoutSec: number,
  headers: Record<string, string>
): Promise<string> {
  const check = isSafeFeedUrl(url);
  if (!check.ok) {
    throw new Error(check.reason || 'Blocked feed URL.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutSec * 1000));
  try {
    const resp = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; GoldMacroAnalystMonitor/1.0)',
        Accept: 'application/json, text/plain, */*',
        ...headers,
      },
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} from ${url}`);
    }
    return await resp.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYahooChartQuote(
  symbol: string,
  timeoutSec: number
): Promise<{ price: number; prevClose: number; changePct: number; marketTimeIso: string }> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`;
  const raw = await httpGetText(url, timeoutSec, {});
  const parsed = JSON.parse(raw) as {
    chart?: {
      result?: Array<{
        meta?: {
          regularMarketPrice?: number;
          chartPreviousClose?: number;
          previousClose?: number;
          regularMarketTime?: number;
        };
        indicators?: {
          quote?: Array<{
            close?: Array<number | null>;
          }>;
        };
      }>;
    };
  };

  const result = parsed.chart?.result?.[0];
  const meta = result?.meta;
  const price = meta?.regularMarketPrice;
  if (!isFinitePositiveNumber(price)) {
    throw new Error(`Yahoo Finance returned no regularMarketPrice for ${symbol}`);
  }

  const closes = (result?.indicators?.quote?.[0]?.close ?? []).filter(isFinitePositiveNumber);
  let prevCloseCandidate = meta?.previousClose;
  if (!isFinitePositiveNumber(prevCloseCandidate) && closes.length >= 2) {
    prevCloseCandidate = closes[closes.length - 2];
  }
  if (!isFinitePositiveNumber(prevCloseCandidate)) {
    prevCloseCandidate = meta?.chartPreviousClose ?? price;
  }

  const prevClose = isFinitePositiveNumber(prevCloseCandidate) ? prevCloseCandidate : price;
  const changePct = prevClose > 0 ? Number((((price - prevClose) / prevClose) * 100).toFixed(2)) : 0;
  const marketTimeIso =
    typeof meta?.regularMarketTime === 'number' && Number.isFinite(meta.regularMarketTime)
      ? new Date(meta.regularMarketTime * 1000).toISOString()
      : new Date().toISOString();

  return { price, prevClose, changePct, marketTimeIso };
}

export async function fetchDxyQuote(options: {
  fallbackDxy: number;
  feedUrl?: string;
  apiKey?: string;
  timeoutSec?: number;
}): Promise<MarketQuoteResult> {
  const resolvedUrl = (options.feedUrl || process.env.DXY_FEED_URL || '').trim();
  const resolvedKey = (options.apiKey || process.env.MARKET_DATA_API_KEY || '').trim();
  const timeoutSec = options.timeoutSec ?? 10.0;
  const nowIso = new Date().toISOString();

  try {
    if (!resolvedUrl) {
      throw new Error('DXY_FEED_URL is not configured.');
    }
    const headers: Record<string, string> = {};
    if (resolvedKey) {
      headers.Authorization = `Bearer ${resolvedKey}`;
      headers['X-API-Key'] = resolvedKey;
    }

    const raw = await httpGetText(resolvedUrl, timeoutSec, headers);
    const dxy = parseQuoteResponse(raw, ['dxy', 'price', 'last', 'close', 'value']);

    if (dxy < 60.0 || dxy > 150.0) {
      throw new Error(`Out-of-range DXY reading: ${dxy}`);
    }

    return {
      symbol: 'DXY',
      source: 'LIVE_FEED',
      price: dxy,
      isFallback: false,
      fetchedAtUtc: nowIso,
      adapterLabel: 'Live DXY_FEED_URL Adapter',
      note: 'Live endpoint validated (60.0–150.0 bounds)',
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network error';
    return {
      symbol: 'DXY',
      source: 'FALLBACK',
      price: options.fallbackDxy,
      isFallback: true,
      fallbackReason: `Failed to fetch DXY quote: ${reason}`,
      fetchedAtUtc: nowIso,
      adapterLabel: 'DXY Fallback Adapter',
      note: `Failed to fetch DXY quote: ${reason}`,
    };
  }
}

export async function fetchPublicDxyQuote(options: {
  fallbackDxy: number;
  timeoutSec?: number;
}): Promise<MarketQuoteResult> {
  const timeoutSec = options.timeoutSec ?? 10.0;
  const nowIso = new Date().toISOString();
  try {
    const quote = await fetchYahooChartQuote('DX-Y.NYB', timeoutSec);
    if (quote.price < 60.0 || quote.price > 150.0) {
      throw new Error(`Out-of-range DXY reading: ${quote.price}`);
    }
    return {
      symbol: 'DXY',
      source: 'LIVE_FEED',
      price: Number(quote.price.toFixed(3)),
      prevPrice: Number(quote.prevClose.toFixed(3)),
      changePct: quote.changePct,
      isFallback: false,
      fetchedAtUtc: quote.marketTimeIso || nowIso,
      adapterLabel: 'Yahoo Finance DX-Y.NYB',
      note: 'Live ICE US Dollar Index quote validated (60.0–150.0 bounds)',
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network error';
    return {
      symbol: 'DXY',
      source: 'FALLBACK',
      price: options.fallbackDxy,
      isFallback: true,
      fallbackReason: `Public DXY feed unavailable: ${reason}`,
      fetchedAtUtc: nowIso,
      adapterLabel: 'DXY Fallback Adapter',
      note: `Public DXY feed unavailable: ${reason}`,
    };
  }
}

export async function fetchXauUsdQuote(options: {
  fallbackXau: number;
  feedUrl?: string;
  apiKey?: string;
  timeoutSec?: number;
}): Promise<MarketQuoteResult> {
  const resolvedUrl = (options.feedUrl || process.env.XAU_USD_FEED_URL || '').trim();
  const resolvedKey = (options.apiKey || process.env.MARKET_DATA_API_KEY || '').trim();
  const timeoutSec = options.timeoutSec ?? 10.0;
  const nowIso = new Date().toISOString();

  try {
    if (!resolvedUrl) {
      throw new Error('XAU_USD_FEED_URL is not configured.');
    }
    const headers: Record<string, string> = {};
    if (resolvedKey) {
      headers.Authorization = `Bearer ${resolvedKey}`;
      headers['X-API-Key'] = resolvedKey;
    }

    const raw = await httpGetText(resolvedUrl, timeoutSec, headers);
    const xau = parseQuoteResponse(raw, ['xau_usd', 'xau', 'price', 'last', 'close', 'value']);

    if (xau < 500.0 || xau > 20000.0) {
      throw new Error(`Out-of-range XAU/USD reading: ${xau}`);
    }

    return {
      symbol: 'XAU/USD',
      source: 'LIVE_FEED',
      price: xau,
      isFallback: false,
      fetchedAtUtc: nowIso,
      adapterLabel: 'Live XAU_USD_FEED_URL Adapter',
      note: 'Live endpoint validated ($500–$20,000 bounds)',
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network error';
    return {
      symbol: 'XAU/USD',
      source: 'FALLBACK',
      price: options.fallbackXau,
      isFallback: true,
      fallbackReason: `Failed to fetch XAU/USD quote: ${reason}`,
      fetchedAtUtc: nowIso,
      adapterLabel: 'XAU/USD Fallback Adapter',
      note: `Failed to fetch XAU/USD quote: ${reason}`,
    };
  }
}

export async function fetchPublicXauUsdQuote(options: {
  fallbackXau: number;
  timeoutSec?: number;
}): Promise<MarketQuoteResult> {
  const timeoutSec = options.timeoutSec ?? 10.0;
  const nowIso = new Date().toISOString();
  try {
    let quote: { price: number; prevClose: number; changePct: number; marketTimeIso: string };
    let symbolUsed = 'GC=F';
    try {
      quote = await fetchYahooChartQuote('GC=F', timeoutSec);
    } catch {
      symbolUsed = 'XAUUSD=X';
      quote = await fetchYahooChartQuote('XAUUSD=X', timeoutSec);
    }

    if (quote.price < 500.0 || quote.price > 20000.0) {
      throw new Error(`Out-of-range XAU/USD reading: ${quote.price}`);
    }

    return {
      symbol: 'XAU/USD',
      source: 'LIVE_FEED',
      price: Number(quote.price.toFixed(2)),
      prevPrice: Number(quote.prevClose.toFixed(2)),
      changePct: quote.changePct,
      isFallback: false,
      fetchedAtUtc: quote.marketTimeIso || nowIso,
      adapterLabel: `Yahoo Finance ${symbolUsed}`,
      note: `Live COMEX/Spot Gold quote (${symbolUsed}) validated ($500–$20,000 bounds)`,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network error';
    return {
      symbol: 'XAU/USD',
      source: 'FALLBACK',
      price: options.fallbackXau,
      isFallback: true,
      fallbackReason: `Public XAU/USD feed unavailable: ${reason}`,
      fetchedAtUtc: nowIso,
      adapterLabel: 'XAU/USD Fallback Adapter',
      note: `Public XAU/USD feed unavailable: ${reason}`,
    };
  }
}

interface YahooChartPayload {
  chart?: {
    result?: Array<{
      meta?: {
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        regularMarketTime?: number;
      };
      timestamp?: Array<number | null>;
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          close?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
        }>;
      };
    }>;
  };
}

const TIMEFRAME_YAHOO_PARAMS: Record<XauChartTimeframe, { range: string; interval: string }> = {
  '15m': { range: '1d', interval: '15m' },
  '1H': { range: '5d', interval: '1h' },
  '4H': { range: '1mo', interval: '1h' },
  '1D': { range: '3mo', interval: '1d' },
};

export function normalizeXauChartSeriesFromYahoo(
  rawJson: string,
  timeframe: XauChartTimeframe,
  symbol: string
): {
  points: XauChartPoint[];
  spot: number;
  prevClose: number;
  delta: number;
  deltaPct: number;
  fetchedAt: string;
} {
  const parsed = JSON.parse(rawJson) as YahooChartPayload;
  const result = parsed.chart?.result?.[0];
  const meta = result?.meta;
  const timestamps = result?.timestamp ?? [];
  const quote = result?.indicators?.quote?.[0];
  const opens = quote?.open ?? [];
  const closes = quote?.close ?? [];
  const highs = quote?.high ?? [];
  const lows = quote?.low ?? [];

  const rawPoints: XauChartPoint[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i];
    const close = closes[i];
    if (typeof ts !== 'number' || !Number.isFinite(ts) || !isFinitePositiveNumber(close)) {
      continue;
    }
    if (close < 500 || close > 20000) continue;
    const openVal = opens[i];
    const highVal = highs[i];
    const lowVal = lows[i];
    rawPoints.push({
      timestamp: new Date(ts * 1000).toISOString(),
      price: Number(close.toFixed(2)),
      open: isFinitePositiveNumber(openVal) ? Number(openVal.toFixed(2)) : undefined,
      high: isFinitePositiveNumber(highVal) ? Number(highVal.toFixed(2)) : undefined,
      low: isFinitePositiveNumber(lowVal) ? Number(lowVal.toFixed(2)) : undefined,
    });
  }

  let points = rawPoints;
  if (timeframe === '4H' && rawPoints.length > 0) {
    const buckets = new Map<number, XauChartPoint>();
    for (const pt of rawPoints) {
      const tsSec = Math.floor(new Date(pt.timestamp).getTime() / 1000);
      const bucketKey = Math.floor(tsSec / (4 * 3600)) * (4 * 3600);
      const existing = buckets.get(bucketKey);
      if (!existing) {
        buckets.set(bucketKey, { ...pt });
      } else {
        existing.timestamp = pt.timestamp;
        existing.price = pt.price;
        if (pt.high !== undefined) {
          existing.high = existing.high !== undefined ? Math.max(existing.high, pt.high) : pt.high;
        }
        if (pt.low !== undefined) {
          existing.low = existing.low !== undefined ? Math.min(existing.low, pt.low) : pt.low;
        }
      }
    }
    points = Array.from(buckets.values()).slice(-60);
  } else if (timeframe === '1H') {
    points = rawPoints.slice(-72);
  } else if (timeframe === '15m') {
    points = rawPoints.slice(-48);
  } else if (timeframe === '1D') {
    points = rawPoints.slice(-65);
  }

  if (points.length < 2) {
    throw new Error(`Insufficient Yahoo chart points for ${symbol} (${timeframe})`);
  }

  const spotCandidate = meta?.regularMarketPrice;
  const spot =
    isFinitePositiveNumber(spotCandidate) && spotCandidate >= 500 && spotCandidate <= 20000
      ? Number(spotCandidate.toFixed(2))
      : points[points.length - 1].price;

  const prevClose = points[0].price;
  const delta = Number((spot - prevClose).toFixed(2));
  const deltaPct = prevClose > 0 ? Number(((delta / prevClose) * 100).toFixed(2)) : 0;
  const fetchedAt =
    typeof meta?.regularMarketTime === 'number' && Number.isFinite(meta.regularMarketTime)
      ? new Date(meta.regularMarketTime * 1000).toISOString()
      : points[points.length - 1].timestamp;

  return { points, spot, prevClose, delta, deltaPct, fetchedAt };
}

export function buildFallbackXauChart(options: {
  timeframe: XauChartTimeframe;
  fallbackSpot: number;
  support: number;
  resistance: number;
  reason?: string;
}): XauChartResponse {
  const spot = Number((isFinitePositiveNumber(options.fallbackSpot) ? options.fallbackSpot : 3653.4).toFixed(2));
  const stepMsMap: Record<XauChartTimeframe, number> = {
    '15m': 15 * 60 * 1000,
    '1H': 60 * 60 * 1000,
    '4H': 4 * 60 * 60 * 1000,
    '1D': 24 * 60 * 60 * 1000,
  };
  const stepMs = stepMsMap[options.timeframe];
  const nowMs = Date.now();
  const count = 12;
  const points: XauChartPoint[] = [];
  for (let i = count - 1; i >= 0; i--) {
    points.push({
      timestamp: new Date(nowMs - i * stepMs).toISOString(),
      price: spot,
    });
  }

  return {
    ok: true,
    symbol: 'GC=F (Fallback)',
    timeframe: options.timeframe,
    spot,
    prev_close: spot,
    delta: 0,
    delta_pct: 0,
    support: options.support,
    resistance: options.resistance,
    is_fallback: true,
    fetched_at: new Date(nowMs).toISOString(),
    note: options.reason
      ? `Using fallback baseline (${options.reason})`
      : 'Using fallback baseline until live GC=F feed responds',
    points,
  };
}

export async function fetchXauChartSeries(options: {
  timeframe: XauChartTimeframe;
  fallbackSpot: number;
  support: number;
  resistance: number;
  timeoutSec?: number;
}): Promise<XauChartResponse> {
  const timeoutSec = options.timeoutSec ?? 10.0;
  const params = TIMEFRAME_YAHOO_PARAMS[options.timeframe] ?? TIMEFRAME_YAHOO_PARAMS['1H'];

  for (const symbol of ['GC=F', 'XAUUSD=X']) {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        symbol
      )}?range=${params.range}&interval=${params.interval}`;
      const raw = await httpGetText(url, timeoutSec, {});
      const normalized = normalizeXauChartSeriesFromYahoo(raw, options.timeframe, symbol);
      return {
        ok: true,
        symbol,
        timeframe: options.timeframe,
        spot: normalized.spot,
        prev_close: normalized.prevClose,
        delta: normalized.delta,
        delta_pct: normalized.deltaPct,
        support: options.support,
        resistance: options.resistance,
        is_fallback: false,
        fetched_at: normalized.fetchedAt,
        note: `Live Yahoo Finance ${symbol} (${options.timeframe} · ${normalized.points.length} bars)`,
        points: normalized.points,
      };
    } catch {
      // Try next symbol or fall through cleanly
    }
  }

  return buildFallbackXauChart({
    timeframe: options.timeframe,
    fallbackSpot: options.fallbackSpot,
    support: options.support,
    resistance: options.resistance,
    reason: 'Live GC=F chart feed temporarily unavailable',
  });
}

export function computeFedProbabilitiesFromRates(input: {
  futureRatePct: number;
  prevFutureRatePct: number;
  effrPct: number;
}): {
  prob25Pct: number;
  prevProb25Pct: number;
  prob50TailPct: number;
  impliedMoveBps: number;
} {
  const toProbs = (futurePct: number): { prob25: number; prob50Tail: number; moveBps: number } => {
    const moveBps = Number(((futurePct - input.effrPct) * 100).toFixed(1));
    const absMove = Math.abs(moveBps);
    if (absMove <= 25) {
      return {
        prob25: Number(Math.max(0, Math.min(100, (absMove / 25) * 100)).toFixed(1)),
        prob50Tail: 0.0,
        moveBps,
      };
    }
    const prob50Tail = Number(
      Math.max(0, Math.min(100, ((absMove - 25) / 25) * 100)).toFixed(1)
    );
    const prob25 = Number(Math.max(0, 100 - prob50Tail).toFixed(1));
    return { prob25, prob50Tail, moveBps };
  };

  const curr = toProbs(input.futureRatePct);
  const prev = toProbs(input.prevFutureRatePct);
  return {
    prob25Pct: curr.prob25,
    prevProb25Pct: prev.prob25,
    prob50TailPct: curr.prob50Tail,
    impliedMoveBps: curr.moveBps,
  };
}

export async function fetchLiveFedProbabilities(options: {
  fallback25: number;
  fallbackPrev25: number;
  fallback50: number;
  timeoutSec?: number;
}): Promise<FedProbabilitiesResult> {
  const timeoutSec = options.timeoutSec ?? 10.0;
  const nowIso = new Date().toISOString();

  try {
    let contractSymbol = 'ZQF27.CBT';
    let futuresQuote: { price: number; prevClose: number; marketTimeIso: string };
    try {
      futuresQuote = await fetchYahooChartQuote('ZQF27.CBT', timeoutSec);
    } catch {
      contractSymbol = 'ZQ=F';
      futuresQuote = await fetchYahooChartQuote('ZQ=F', timeoutSec);
    }

    const dffCsv = await httpGetText(
      'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DFF',
      timeoutSec,
      {}
    );
    const lines = dffCsv.trim().split(/\r?\n/);
    let effrPct: number | null = null;
    let effrDate = '';
    for (let i = lines.length - 1; i >= 1; i--) {
      const parts = lines[i].trim().split(',');
      if (parts.length < 2) continue;
      const val = Number(parts[1].trim());
      if (parts[1].trim() !== '.' && Number.isFinite(val) && val >= 0 && val <= 20) {
        effrPct = val;
        effrDate = parts[0].trim();
        break;
      }
    }

    if (effrPct === null) {
      throw new Error('FRED DFF returned no valid Effective Fed Funds Rate');
    }

    const impliedRatePct = Number((100 - futuresQuote.price).toFixed(3));
    const prevImpliedRatePct = Number((100 - futuresQuote.prevClose).toFixed(3));
    const probs = computeFedProbabilitiesFromRates({
      futureRatePct: impliedRatePct,
      prevFutureRatePct: prevImpliedRatePct,
      effrPct,
    });

    return {
      prob25Pct: probs.prob25Pct,
      prevProb25Pct: probs.prevProb25Pct,
      prob50TailPct: probs.prob50TailPct,
      impliedMoveBps: probs.impliedMoveBps,
      effrPct,
      impliedRatePct,
      contractSymbol,
      effrDate,
      isFallback: false,
      fetchedAtUtc: futuresQuote.marketTimeIso || nowIso,
      adapterLabel: `30D Fed Funds (${contractSymbol}) + FRED DFF`,
      note: `Implied ${impliedRatePct.toFixed(3)}% vs EFFR ${effrPct.toFixed(2)}% (${probs.impliedMoveBps >= 0 ? '+' : ''}${probs.impliedMoveBps.toFixed(1)} bps, FRED ${effrDate})`,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network error';
    return {
      prob25Pct: options.fallback25,
      prevProb25Pct: options.fallbackPrev25,
      prob50TailPct: options.fallback50,
      impliedMoveBps: 0,
      effrPct: 3.89,
      impliedRatePct: 4.14,
      contractSymbol: 'fallback',
      effrDate: '',
      isFallback: true,
      fetchedAtUtc: nowIso,
      adapterLabel: 'Prior Placeholder Adapter',
      note: `Live Fed Funds futures unavailable (${reason}); using prior baseline`,
    };
  }
}
