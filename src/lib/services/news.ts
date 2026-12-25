import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import { firstAnswer, isLive, providersFor } from "../market/router";
import { TOPICS, type AssetClass, type Capability, type MarketProvider, type NewsData, type Topic } from "../market/types";
import { FEATURED, SECTOR_FUNDS } from "../market/universe";
import { writeSectorNotes } from "../market/wire";
import { singleFlight } from "../single-flight";
import { daysAgo, ensureBars, readBars } from "./bars";
import { instrumentsBySymbol, toRef, type Instrument } from "./instruments";
import { saveNews } from "./news-store";

export interface NewsView {
  id: string;
  headline: string;
  summary: string;
  publisher: string;
  url: string | null;
  topic: Topic;
  source: string;
  publishedAt: string;
  symbols: { symbol: string; assetClass: AssetClass }[];
}

const MINUTE = 60_000;

/** Who would be asked right now. Stored with each check, so a new key takes effect at once. */
const sourcesOf = (...asked: [Capability, AssetClass][]) =>
  [...new Set(asked.flatMap(([what, cls]) => providersFor(what, cls).map((p) => p.id)))].join("+") || "none";

async function due(key: string, everyMs: number, source: string): Promise<boolean> {
  const state = await db.syncState.findUnique({ where: { key } });
  return !state || state.source !== source || Date.now() - state.syncedAt.getTime() > everyMs;
}

async function mark(key: string, source: string): Promise<void> {
  const data = { source, syncedAt: new Date() };
  await db.syncState.upsert({ where: { key }, create: { key, ...data }, update: data });
}

/** Saves what the first working source returns. False means every source that was asked failed. */
async function pull(what: "news" | "filings", cls: AssetClass, ask: (p: MarketProvider) => Promise<NewsData[]> | undefined): Promise<boolean> {
  const answer = await firstAnswer(providersFor(what, cls), ask);
  if (!answer.provider) return !answer.error;
  await saveNews(answer.value, answer.provider.id);
  return true;
}

/** Refreshes the general feed: provider headlines plus the house wire for well-known names. */
export async function refreshFeed(): Promise<void> {
  const source = sourcesOf(["news", "STOCK"], ["bars", "STOCK"], ["bars", "CRYPTO"], ["bars", "FX"]);
  if (!(await due("news:all", 10 * MINUTE, source))) return;
  await singleFlight("news:all", async () => {
    await mark("news:all", source);
    await pull("news", "STOCK", (p) => p.news?.(null, daysAgo(3)));
    const sectorFunds = Object.values(SECTOR_FUNDS);
    const refs = (await instrumentsBySymbol([...new Set([...FEATURED, ...sectorFunds])])).map(toRef);
    await ensureBars(refs, "D1", daysAgo(420));
    const funds = await Promise.all(
      refs.filter((r) => sectorFunds.includes(r.symbol)).map(async (ref) => ({ ref, bars: await readBars(ref.id, "D1", daysAgo(60)) })),
    );
    const from = funds[0]?.bars.at(-1)?.source;
    if (from) await saveNews(writeSectorNotes(funds, { source: from, since: daysAgo(12), now: new Date() }), from);
  });
}

/** Refreshes headlines and filings for one instrument. */
export async function refreshInstrumentNews(instrument: Instrument): Promise<void> {
  const ref = toRef(instrument);
  const key = `news:${instrument.id}`;
  const source = sourcesOf(["news", ref.assetClass], ["filings", ref.assetClass]);
  if (!(await due(key, 15 * MINUTE, source))) return;
  await singleFlight(key, async () => {
    const answered = await Promise.all([
      pull("news", ref.assetClass, (p) => p.news?.([ref], daysAgo(30))),
      pull("filings", ref.assetClass, (p) => p.filings?.(ref)),
    ]);
    // After a failure the next visit asks again; budgets and the pause after errors keep that cheap.
    if (answered.every(Boolean)) await mark(key, source);
  });
}

/** Hides simulated notes about markets that now have real prices. */
function modeFilter(): Prisma.NewsItemWhereInput {
  const hidden: Topic[] = [
    ...(isLive("STOCK") ? (["market", "stocks", "sectors"] as const) : []),
    ...(isLive("CRYPTO") ? (["crypto"] as const) : []),
    ...(isLive("FX") ? (["fx"] as const) : []),
  ];
  return hidden.length ? { NOT: { source: "sim", topic: { in: hidden } } } : {};
}

export interface NewsQuery {
  instrumentIds?: number[];
  topic?: Topic;
  text?: string;
  take?: number;
}

export async function readNews({ instrumentIds, topic, text, take = 60 }: NewsQuery): Promise<NewsView[]> {
  const rows = await db.newsItem.findMany({
    where: {
      AND: [
        modeFilter(),
        topic ? { topic } : {},
        instrumentIds ? { links: { some: { instrumentId: { in: instrumentIds } } } } : {},
        text
          ? {
              OR: [
                { headline: { contains: text, mode: "insensitive" } },
                { links: { some: { instrument: { OR: [{ sector: { contains: text, mode: "insensitive" } }, { name: { contains: text, mode: "insensitive" } }] } } } },
              ],
            }
          : {},
      ],
    },
    orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
    take,
    include: { links: { include: { instrument: { select: { symbol: true, assetClass: true } } }, take: 6 } },
  });
  return rows.map((n) => ({
    id: n.id, headline: n.headline, summary: n.summary, publisher: n.publisher, url: n.url,
    topic: (TOPICS as readonly string[]).includes(n.topic) ? (n.topic as Topic) : "market",
    source: n.source, publishedAt: n.publishedAt.toISOString(),
    symbols: n.links.map((l) => l.instrument),
  }));
}
