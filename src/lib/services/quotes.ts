import "server-only";
import type { Quote } from "@/generated/prisma/client";
import { db } from "../db";
import { marketStatus } from "../market/clock";
import { belongs, firstAnswer, isLive, providersFor } from "../market/router";
import type { AssetClass, MarketProvider, QuoteData, Ref } from "../market/types";
import { DAY, tally } from "../rate-window";
import { singleFlight } from "../single-flight";

/** What screens receive. Dates are ISO strings so it can cross to the client unchanged. */
export interface QuoteView {
  symbol: string;
  price: number;
  previousClose: number;
  change: number;
  changePct: number;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  asOf: string;
  source: string;
  /** True when we wanted something newer and could not get it. */
  stale: boolean;
}

const SEC = 1000;
const MINUTE = 60 * SEC;

/** How long a stored quote stays good. Follows the market, not a fixed timer. */
export function quoteIsFresh(q: Pick<Quote, "fetchedAt" | "source">, cls: AssetClass, now: Date): boolean {
  if (!belongs(q.source, cls)) return false;
  const age = now.getTime() - q.fetchedAt.getTime();
  if (cls === "FX") return age < 60 * MINUTE;
  if (cls === "CRYPTO") return age < (q.source === "sim" ? 4 : 15) * SEC;
  const { state, session } = marketStatus(now);
  if (state === "open") return age < (q.source === "sim" ? 4 : 15) * SEC;
  // After the close, one more look once delayed feeds have caught up is enough.
  const settled = session.close.getTime() + (q.source === "sim" ? 0 : 20 * MINUTE);
  if (q.fetchedAt.getTime() >= settled) return true;
  return q.source !== "sim" && age < 5 * MINUTE;
}

export const viewOf = (symbol: string, q: Quote, stale: boolean): QuoteView => ({
  symbol, price: q.price, previousClose: q.previousClose, change: q.change, changePct: q.changePct,
  open: q.open, high: q.high, low: q.low, volume: q.volume, asOf: q.asOf.toISOString(), source: q.source, stale,
});

export async function saveQuotes(refs: Ref[], quotes: QuoteData[], source: string): Promise<void> {
  const ids = new Map(refs.map((r) => [r.symbol, r.id]));
  const rows = quotes.flatMap((q) => {
    const instrumentId = ids.get(q.symbol);
    if (!instrumentId || !(q.price > 0)) return [];
    const change = q.price - q.previousClose;
    return [{ ...q, instrumentId, change, changePct: q.previousClose ? (change / q.previousClose) * 100 : 0 }];
  });
  if (!rows.length) return;
  await db.$executeRaw`
    INSERT INTO "Quote" ("instrumentId","price","previousClose","change","changePct","open","high","low","volume","asOf","source","fetchedAt")
    SELECT r."instrumentId", r."price", r."previousClose", r."change", r."changePct", r."open", r."high", r."low", r."volume", r."asOf", ${source}, (now() at time zone 'utc')
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r(
      "instrumentId" int, "price" float8, "previousClose" float8, "change" float8, "changePct" float8,
      "open" float8, "high" float8, "low" float8, "volume" float8, "asOf" timestamp)
    ON CONFLICT ("instrumentId") DO UPDATE SET
      "price"=EXCLUDED."price", "previousClose"=EXCLUDED."previousClose", "change"=EXCLUDED."change", "changePct"=EXCLUDED."changePct",
      "open"=EXCLUDED."open", "high"=EXCLUDED."high", "low"=EXCLUDED."low", "volume"=EXCLUDED."volume",
      "asOf"=EXCLUDED."asOf", "source"=EXCLUDED."source", "fetchedAt"=EXCLUDED."fetchedAt"`;

  // Once an instrument has a real price, its simulated figures have to go.
  if (source !== "sim") {
    const live = rows.map((r) => r.instrumentId);
    await db.metric.updateMany({
      where: { instrumentId: { in: live }, fundSource: "sim" },
      data: { marketCap: null, peTtm: null, epsTtm: null, dividendYield: null, beta: null, netMargin: null, revenueGrowth: null, fundSource: null, fundAt: null },
    });
    await db.metric.updateMany({
      where: { instrumentId: { in: live }, techSource: "sim" },
      data: { return1w: null, return1m: null, returnYtd: null, return1y: null, high52w: null, low52w: null, rangePct: null, avgVolume: null, sma50: null, sma200: null, spark: [], techSource: null, techAt: null },
    });
  }
}

/** Fetches current quotes for instruments that share an asset class, in as few calls as possible. */
export async function fetchQuotes(refs: Ref[]): Promise<void> {
  if (!refs.length) return;
  const key = `quotes:${refs.map((r) => r.id).sort((a, b) => a - b).join(",")}`;
  await singleFlight(key, async () => {
    const answer = await firstAnswer(providersFor("quotes", refs[0].assetClass), (p) => p.quotes?.(refs));
    if (answer.provider) await saveQuotes(refs, answer.value, answer.provider.id);
  });
}

/**
 * Quotes for any mix of instruments. By default answers from Postgres and only calls out
 * for rows that are missing or from the wrong mode; `refresh` also renews old ones.
 */
export async function getQuotes(refs: Ref[], { refresh = false } = {}): Promise<Map<string, QuoteView>> {
  if (!refs.length) return new Map();
  const now = new Date();
  const ids = refs.map((r) => r.id);
  let rows = await db.quote.findMany({ where: { instrumentId: { in: ids } } });

  const stored = new Map(rows.map((r) => [r.instrumentId, r]));
  const wanted = refs.filter((ref) => {
    const q = stored.get(ref.id);
    return !q || !belongs(q.source, ref.assetClass) || (refresh && !quoteIsFresh(q, ref.assetClass, now));
  });

  if (wanted.length) {
    const classes = [...new Set(wanted.map((r) => r.assetClass))];
    await Promise.all(classes.map((cls) => fetchQuotes(wanted.filter((r) => r.assetClass === cls))));
    rows = await db.quote.findMany({ where: { instrumentId: { in: ids } } });
  }
  void countSaved(refs, wanted);

  const byId = new Map(rows.map((r) => [r.instrumentId, r]));
  return new Map(refs.flatMap((ref) => {
    const q = byId.get(ref.id);
    return q ? [[ref.symbol, viewOf(ref.symbol, q, refresh && !quoteIsFresh(q, ref.assetClass, new Date()))]] : [];
  }));
}

/** Markets with simulated prices on screen right now, named as people say them. */
export async function simulatedMarkets(): Promise<string[]> {
  const rows = await db.$queryRaw<{ assetClass: AssetClass }[]>`
    SELECT DISTINCT i."assetClass" FROM "Quote" q JOIN "Instrument" i ON i."id" = q."instrumentId" WHERE q."source" = 'sim'`;
  const found = new Set(rows.map((r) => r.assetClass));
  return [
    ...(found.has("STOCK") || found.has("ETF") ? ["stocks"] : []),
    ...(found.has("CRYPTO") ? ["crypto"] : []),
    ...(found.has("FX") ? ["FX"] : []),
  ];
}

/** Tracks requests answered from storage, for the usage screen. */
async function countSaved(refs: Ref[], fetched: Ref[]): Promise<void> {
  const missed = new Set(fetched.map((r) => r.id));
  const saved = new Map<MarketProvider["id"], number>();
  for (const cls of new Set(refs.map((r) => r.assetClass))) {
    if (!isLive(cls)) continue;
    const hits = refs.filter((r) => r.assetClass === cls && !missed.has(r.id)).length;
    const provider = providersFor("quotes", cls)[0];
    // A batch provider would have needed one call; the others one per instrument.
    if (hits && provider) saved.set(provider.id, (saved.get(provider.id) ?? 0) + (provider.id === "coinbase" || provider.id === "finnhub" ? hits : 1));
  }
  await Promise.all([...saved].map(([id, n]) => tally(`saved:${id}:day`, DAY, n))).catch(() => {});
}
