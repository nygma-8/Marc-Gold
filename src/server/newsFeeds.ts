import crypto from 'crypto';
import type {
  ArticlePublisher,
  DailyArticle,
  DomainSubtopic,
  PublisherFeedStatus,
} from '../types/macro.ts';

interface PublisherFeedSpec {
  publisher: ArticlePublisher;
  domain: string;
  feedUrl: string;
}

export const PUBLISHER_FEED_SPECS: PublisherFeedSpec[] = [
  {
    publisher: 'TheStreet',
    domain: 'thestreet.com',
    feedUrl: 'https://www.thestreet.com/.rss/full/',
  },
  {
    publisher: 'Yahoo Finance',
    domain: 'finance.yahoo.com',
    feedUrl:
      'https://feeds.finance.yahoo.com/rss/2.0/headline?s=GC=F,GLD,DX-Y.NYB,^TNX&region=US&lang=en-US',
  },
  {
    publisher: 'Investing.com',
    domain: 'investing.com',
    feedUrl: 'https://www.investing.com/rss/commodities.rss',
  },
  {
    publisher: 'Investing.com',
    domain: 'investing.com',
    feedUrl: 'https://www.investing.com/rss/news_14.rss',
  },
  {
    publisher: 'MishTalk',
    domain: 'mishtalk.com',
    feedUrl: 'https://mishtalk.com/feed/',
  },
];

const EXCLUDED_RETAIL_PATTERNS =
  /\b(gold-plated|birthstone|necklace|bracelet|earrings|wedding ring|engagement ring|pandora|walmart|amazon prime|gift guide|give gold as a gift|black friday deal|cyber monday|mortgage rate|zillow|homebuyer|lottery|powerball)\b/i;

const SUBTOPIC_RULES: { subtopic: DomainSubtopic; pattern: RegExp; weight: number }[] = [
  {
    subtopic: 'Gold & Bullion',
    pattern: /\b(gold|xau|xau\/usd|bullion|precious metals?|gld|gldm|silver|comex|central bank reserves?|gold miners?)\b/i,
    weight: 4,
  },
  {
    subtopic: 'Fed & Real Yields',
    pattern: /\b(fed|federal reserve|fomc|fed funds|warsh|powell|rate hike|rate cut|rate bet|rates?|treasury|yields?|dfii10|tips|bond market|monetary policy|central bank|boj|ecb)\b/i,
    weight: 3,
  },
  {
    subtopic: 'Inflation & Labor',
    pattern: /\b(inflation|cpi|pce|non-farm|nonfarm|payrolls?|jobs report|unemployment|hourly earnings|jolts|adp|gdp|recession|stagflation|pmi|tariff|tariffs)\b/i,
    weight: 3,
  },
  {
    subtopic: 'USD & FX Crosses',
    pattern: /\b(u\.s\. dollar|us dollar|dollar index|dxy|greenback|usd\/jpy|usd\/cny|yen|yuan|currency|forex)\b/i,
    weight: 2,
  },
  {
    subtopic: 'Energy & Geopolitics',
    pattern: /\b(oil prices?|crude|brent|wti|strait of hormuz|gulf energy|iran|sanctions|geopolitical|opec)\b/i,
    weight: 2,
  },
];

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#8217;|&#x2019;|&rsquo;/gi, '’')
    .replace(/&#8216;|&#x2018;|&lsquo;/gi, '‘')
    .replace(/&#8220;|&#x201C;|&ldquo;/gi, '“')
    .replace(/&#8221;|&#x201D;|&rdquo;/gi, '”')
    .replace(/&#8211;|&#x2013;|&ndash;/gi, '–')
    .replace(/&#8212;|&#x2014;|&mdash;/gi, '—')
    .replace(/&nbsp;|&#160;/gi, ' ');
}

function stripHtml(input: string): string {
  return decodeHtmlEntities(input)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(regex);
  return match ? match[1].trim() : '';
}

function normalizePublishedDate(rawDate: string): string {
  const cleaned = stripHtml(rawDate);
  if (!cleaned) return new Date().toISOString();

  // Handle Investing.com "2026-12-06 09:24:22" without timezone
  if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}$/.test(cleaned)) {
    const isoAttempt = new Date(`${cleaned.replace(' ', 'T')}Z`);
    if (!Number.isNaN(isoAttempt.getTime())) {
      return isoAttempt.toISOString();
    }
  }

  const parsed = new Date(cleaned);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }
  return new Date().toISOString();
}

export function classifyDomainArticle(
  title: string,
  summary: string
): { matched: boolean; subtopics: DomainSubtopic[]; score: number } {
  const combined = `${title} ${summary}`;
  if (EXCLUDED_RETAIL_PATTERNS.test(title) || EXCLUDED_RETAIL_PATTERNS.test(combined)) {
    return { matched: false, subtopics: [], score: 0 };
  }

  const subtopics: DomainSubtopic[] = [];
  let score = 0;

  for (const rule of SUBTOPIC_RULES) {
    const inTitle = rule.pattern.test(title);
    const inSummary = rule.pattern.test(summary);
    if (inTitle || inSummary) {
      subtopics.push(rule.subtopic);
      score += inTitle ? rule.weight * 2 : rule.weight;
    }
  }

  return {
    matched: subtopics.length > 0 && score >= 3,
    subtopics,
    score,
  };
}

const IGNORED_IMAGE_PATTERNS =
  /(1x1|pixel|spacer|blank\.gif|favicon|sprite|yahoo_default_logo|default_logo|logo[-_]?dark|logo[-_]?light|doubleclick|adservice|\.svg(?:\?|$))/i;

export function isValidArticleImageUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return false;
  if (IGNORED_IMAGE_PATTERNS.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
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
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function extractRssImageUrl(block: string, rawDesc: string): string | undefined {
  const candidates: string[] = [];

  const mediaMatches = block.matchAll(
    /<(?:media:content|media:thumbnail|enclosure)\b[^>]*\burl=["']([^"']+)["'][^>]*>/gi
  );
  for (const m of mediaMatches) {
    if (m[0].toLowerCase().includes('<enclosure') && /type=["']audio|video/i.test(m[0])) {
      continue;
    }
    candidates.push(decodeHtmlEntities(m[1]));
  }

  const itunesMatch = block.match(/<itunes:image\b[^>]*\bhref=["']([^"']+)["']/i);
  if (itunesMatch?.[1]) {
    candidates.push(decodeHtmlEntities(itunesMatch[1]));
  }

  const imgMatch = decodeHtmlEntities(rawDesc).match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i);
  if (imgMatch?.[1]) {
    candidates.push(imgMatch[1]);
  }

  for (const cand of candidates) {
    if (isValidArticleImageUrl(cand)) {
      return cand.trim();
    }
  }
  return undefined;
}

export function parseRssItems(
  xmlText: string,
  publisher: ArticlePublisher,
  domain: string
): Array<{
  title: string;
  url: string;
  summary: string;
  published_at: string;
  image_url?: string;
}> {
  const items: Array<{
    title: string;
    url: string;
    summary: string;
    published_at: string;
    image_url?: string;
  }> = [];

  const itemBlocks = [...xmlText.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map((m) => m[1]);
  const atomBlocks =
    itemBlocks.length === 0
      ? [...xmlText.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)].map((m) => m[1])
      : [];

  for (const block of [...itemBlocks, ...atomBlocks]) {
    const rawTitle = extractTag(block, 'title');
    const title = stripHtml(rawTitle);

    let url = stripHtml(extractTag(block, 'link'));
    if (!url) {
      const atomHref = block.match(/<link[^>]+href=["']([^"']+)["']/i);
      if (atomHref) url = atomHref[1].trim();
    }
    if (!url) {
      url = stripHtml(extractTag(block, 'guid'));
    }

    const rawDesc =
      extractTag(block, 'description') ||
      extractTag(block, 'summary') ||
      extractTag(block, 'content:encoded') ||
      extractTag(block, 'content');
    const cleanSummary = stripHtml(rawDesc).slice(0, 260);
    const imageUrl = extractRssImageUrl(block, rawDesc);

    const rawPubDate =
      extractTag(block, 'pubDate') ||
      extractTag(block, 'published') ||
      extractTag(block, 'updated') ||
      extractTag(block, 'dc:date');

    if (!title || !url || !/^https?:\/\//i.test(url)) {
      continue;
    }

    items.push({
      title,
      url,
      summary: cleanSummary || `${publisher} (${domain}) market report`,
      published_at: normalizePublishedDate(rawPubDate),
      image_url: imageUrl,
    });
  }

  return items;
}

function buildArticleId(url: string, title: string): string {
  return crypto
    .createHash('sha1')
    .update(`${url}|${title.toLowerCase().trim()}`)
    .digest('hex')
    .slice(0, 14);
}

const articleOgImageCache = new Map<string, string | null>();

async function fetchArticleOgImage(articleUrl: string, timeoutMs: number): Promise<string | undefined> {
  if (articleOgImageCache.has(articleUrl)) {
    return articleOgImageCache.get(articleUrl) ?? undefined;
  }

  if (!isValidArticleImageUrl(articleUrl)) {
    articleOgImageCache.set(articleUrl, null);
    return undefined;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(2800, timeoutMs));
  try {
    const res = await fetch(articleUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!res.ok) {
      articleOgImageCache.set(articleUrl, null);
      return undefined;
    }

    const html = (await res.text()).slice(0, 65000);
    const ogMatch =
      html.match(
        /<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image|twitter:image:src)["'][^>]+content=["']([^"']+)["']/i
      )?.[1] ||
      html.match(
        /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image|twitter:image:src)["']/i
      )?.[1];

    const resolved = ogMatch ? decodeHtmlEntities(ogMatch).trim() : '';
    if (resolved && isValidArticleImageUrl(resolved)) {
      articleOgImageCache.set(articleUrl, resolved);
      return resolved;
    }
    articleOgImageCache.set(articleUrl, null);
    return undefined;
  } catch {
    articleOgImageCache.set(articleUrl, null);
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

async function enrichArticleImages(articles: DailyArticle[], timeoutMs: number): Promise<void> {
  const candidates = articles.filter((a) => !a.image_url).slice(0, 14);
  if (candidates.length === 0) return;

  await Promise.all(
    candidates.map(async (article) => {
      const ogImg = await fetchArticleOgImage(article.url, timeoutMs);
      if (ogImg) {
        article.image_url = ogImg;
      }
    })
  );
}

export async function fetchDailyDomainArticles(options: {
  timeoutSec?: number;
  postedMap?: Record<string, string>;
} = {}): Promise<{
  fetched_at: string;
  articles: DailyArticle[];
  sources: PublisherFeedStatus[];
}> {
  const timeoutMs = Math.max(2500, (options.timeoutSec ?? 10) * 1000);
  const postedMap = options.postedMap ?? {};
  const fetchedAt = new Date().toISOString();

  const perFeedResults = await Promise.all(
    PUBLISHER_FEED_SPECS.map(async (spec) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(spec.feedUrl, {
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'application/rss+xml, application/xml, text/xml, */*',
          },
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const xml = await res.text();
        const parsedItems = parseRssItems(xml, spec.publisher, spec.domain);
        const matchedArticles: DailyArticle[] = [];

        for (const item of parsedItems) {
          const classification = classifyDomainArticle(item.title, item.summary);
          if (!classification.matched) continue;
          const id = buildArticleId(item.url, item.title);
          const postedAt = postedMap[id] ?? null;
          matchedArticles.push({
            id,
            publisher: spec.publisher,
            domain: spec.domain,
            title: item.title,
            url: item.url,
            summary: item.summary,
            published_at: item.published_at,
            subtopics: classification.subtopics,
            relevance_score: classification.score,
            posted_to_webhook: Boolean(postedAt),
            posted_at: postedAt,
            ...(item.image_url ? { image_url: item.image_url } : {}),
          });
        }

        const status: PublisherFeedStatus = {
          publisher: spec.publisher,
          domain: spec.domain,
          feed_url: spec.feedUrl,
          status: 'ok',
          total_scanned: parsedItems.length,
          matched_count: matchedArticles.length,
        };
        return { status, articles: matchedArticles };
      } catch (err) {
        const status: PublisherFeedStatus = {
          publisher: spec.publisher,
          domain: spec.domain,
          feed_url: spec.feedUrl,
          status: 'error',
          total_scanned: 0,
          matched_count: 0,
          error: err instanceof Error ? err.message : 'Feed fetch failed',
        };
        return { status, articles: [] as DailyArticle[] };
      } finally {
        clearTimeout(timer);
      }
    })
  );

  const seenNormalizedTitles = new Set<string>();
  const allArticles: DailyArticle[] = [];
  const sources: PublisherFeedStatus[] = [];

  for (const res of perFeedResults) {
    sources.push(res.status);
    for (const art of res.articles) {
      const titleKey = art.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (seenNormalizedTitles.has(titleKey)) continue;
      seenNormalizedTitles.add(titleKey);
      allArticles.push(art);
    }
  }

  allArticles.sort((a, b) => {
    const timeDiff = new Date(b.published_at).getTime() - new Date(a.published_at).getTime();
    if (Math.abs(timeDiff) > 6 * 3600 * 1000) return timeDiff;
    if (b.relevance_score !== a.relevance_score) return b.relevance_score - a.relevance_score;
    return timeDiff;
  });

  const topArticles = allArticles.slice(0, 40);
  await enrichArticleImages(topArticles, timeoutMs);

  return {
    fetched_at: fetchedAt,
    articles: topArticles,
    sources,
  };
}

export function buildDailyArticlesWebhookPayload(
  articles: DailyArticle[],
  mode: 'single' | 'daily_digest'
): Record<string, unknown> {
  const nowIso = new Date().toISOString();
  const top = articles.slice(0, mode === 'single' ? 1 : 6);

  const summaryLines =
    mode === 'single' && top[0]
      ? [
          `**${top[0].publisher}** · ${top[0].subtopics.join(', ')}`,
          `[${top[0].title}](${top[0].url})`,
          top[0].summary,
        ]
      : [
          `**MARC Gold Daily Domain Articles (${top.length} matched)**`,
          ...top.map(
            (a, idx) =>
              `${idx + 1}. **[${a.publisher}]** [${a.title}](${a.url}) _(${a.subtopics.join(', ')})_`
          ),
        ];

  return {
    schema: 'marc-gold.daily-articles.v1',
    tier: 3,
    code: mode === 'single' ? 'DOMAIN_ARTICLE_POST' : 'DAILY_ARTICLES_DIGEST',
    title:
      mode === 'single' && top[0]
        ? `${top[0].publisher}: ${top[0].title}`
        : `MARC Gold Daily Domain Digest (${nowIso.slice(0, 10)})`,
    message: summaryLines.join('\n'),
    observed_at: nowIso,
    analyst_guidance: {
      recommended_action: summaryLines.join('\n'),
    },
    articles: top.map((a) => ({
      id: a.id,
      publisher: a.publisher,
      title: a.title,
      url: a.url,
      published_at: a.published_at,
      subtopics: a.subtopics,
    })),
  };
}

export function renderDailyArticlesEmailText(articles: DailyArticle[]): string {
  const top = articles.slice(0, 12);
  const lines = [
    `=== MARC GOLD DAILY DOMAIN ARTICLES (${new Date().toISOString().slice(0, 10)}) ===`,
    `Sources: TheStreet, Yahoo Finance, Investing.com, MishTalk`,
    `Matched domain articles: ${top.length}`,
    '',
    ...top.flatMap((a, idx) => [
      `${idx + 1}. [${a.publisher}] ${a.title}`,
      `   Subdomains: ${a.subtopics.join(', ')} | Published: ${a.published_at.slice(0, 16).replace('T', ' ')} UTC`,
      `   Link: ${a.url}`,
      `   Summary: ${a.summary}`,
      '',
    ]),
  ];
  return lines.join('\n');
}
