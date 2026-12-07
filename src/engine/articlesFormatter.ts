import type { DailyArticle } from '../types/macro.ts';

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
