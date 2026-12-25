import "server-only";
import { db } from "../db";
import type { NewsData } from "../market/types";

/** Inserts new headlines and links them to instruments we know. Existing ones are left alone. */
export async function saveNews(items: NewsData[], source: string): Promise<number> {
  if (!items.length) return 0;
  const unique = [...new Map(items.map((i) => [i.externalId, i])).values()];
  const { count } = await db.newsItem.createMany({
    data: unique.map((n) => ({
      externalId: n.externalId,
      headline: n.headline.slice(0, 400),
      summary: n.summary.slice(0, 2000),
      publisher: n.publisher.slice(0, 80),
      url: n.url,
      topic: n.topic,
      source,
      publishedAt: n.publishedAt,
    })),
    skipDuplicates: true,
  });
  if (!count) return 0;

  const [rows, instruments] = await Promise.all([
    db.newsItem.findMany({ where: { externalId: { in: unique.map((n) => n.externalId) } }, select: { id: true, externalId: true } }),
    db.instrument.findMany({ where: { symbol: { in: [...new Set(unique.flatMap((n) => n.symbols))] } }, select: { id: true, symbol: true } }),
  ]);
  const newsId = new Map(rows.map((r) => [r.externalId, r.id]));
  const instrumentId = new Map(instruments.map((i) => [i.symbol, i.id]));
  await db.newsLink.createMany({
    data: unique.flatMap((n) =>
      n.symbols.flatMap((s) => {
        const id = instrumentId.get(s);
        return id ? [{ newsId: newsId.get(n.externalId)!, instrumentId: id }] : [];
      }),
    ),
    skipDuplicates: true,
  });
  return count;
}
