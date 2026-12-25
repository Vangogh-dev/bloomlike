import "server-only";
import { db } from "../db";
import { parseScreen } from "../screen/parse";
import { BENCHMARKS, SECTOR_FUNDS } from "../market/universe";
import { instrumentsBySymbol, toRef } from "./instruments";
import { getQuotes, type QuoteView } from "./quotes";
import { runScreen, type ScreenRow } from "./screen";

export async function loadBoard() {
  const sectorSymbols = Object.values(SECTOR_FUNDS);
  const [benchmarks, sectors, up, down, active, breadth] = await Promise.all([
    instrumentsBySymbol(BENCHMARKS),
    instrumentsBySymbol(sectorSymbols),
    runScreen(parseScreen("cap>10b day>0 sort:-day"), 11),
    runScreen(parseScreen("cap>10b day<0 sort:+day"), 11),
    mostTraded(8),
    breadthOf(),
  ]);
  const sparks = new Map(
    (await db.metric.findMany({ where: { instrumentId: { in: benchmarks.map((b) => b.id) } }, select: { instrumentId: true, spark: true } }))
      .map((m) => [m.instrumentId, m.spark]),
  );
  const quotes = await getQuotes([...benchmarks, ...sectors].map(toRef));
  const name = new Map(Object.entries(SECTOR_FUNDS).map(([sector, symbol]) => [symbol, sector]));
  return {
    benchmarks: benchmarks.map((i) => ({ symbol: i.symbol, name: i.industry && i.assetClass === "ETF" ? i.industry : i.name.split(" / ")[0], assetClass: i.assetClass, spark: sparks.get(i.id) ?? [], quote: quotes.get(i.symbol) ?? null })),
    sectors: sectors
      .map((i) => ({ symbol: i.symbol, name: name.get(i.symbol) ?? i.name, quote: quotes.get(i.symbol) ?? null }))
      .sort((a, b) => (b.quote?.changePct ?? 0) - (a.quote?.changePct ?? 0)),
    up: up.rows, down: down.rows, active, breadth,
  };
}

/** By money, not by number of shares, so cheap stocks do not crowd the list. */
async function mostTraded(take: number): Promise<(ScreenRow & { value: number })[]> {
  const rows = await db.$queryRaw<{ symbol: string; value: number }[]>`
    SELECT i."symbol", q."price" * COALESCE(q."volume", m."avgVolume") AS "value"
    FROM "Instrument" i JOIN "Quote" q ON q."instrumentId" = i."id" LEFT JOIN "Metric" m ON m."instrumentId" = i."id"
    WHERE i."assetClass" = 'STOCK' ORDER BY 2 DESC NULLS LAST LIMIT ${take}`;
  const instruments = await db.quote.findMany({ where: { instrument: { symbol: { in: rows.map((r) => r.symbol) } } }, include: { instrument: true } });
  return rows.flatMap((r) => {
    const q = instruments.find((i) => i.instrument.symbol === r.symbol);
    return q ? [{ symbol: r.symbol, name: q.instrument.name, assetClass: q.instrument.assetClass, sector: q.instrument.sector, source: q.source, spark: [], value: r.value, values: { price: q.price, day: q.changePct } }] : [];
  });
}

async function breadthOf() {
  const [row] = await db.$queryRaw<Record<"up" | "down" | "flat" | "above" | "rated" | "highs" | "lows", bigint>[]>`
    SELECT count(*) FILTER (WHERE q."changePct" >= 0.005) AS "up",
           count(*) FILTER (WHERE q."changePct" <= -0.005) AS "down",
           count(*) FILTER (WHERE abs(q."changePct") < 0.005) AS "flat",
           count(*) FILTER (WHERE q."price" > m."sma200") AS "above",
           count(m."sma200") AS "rated",
           count(*) FILTER (WHERE m."rangePct" >= 98) AS "highs",
           count(*) FILTER (WHERE m."rangePct" <= 2) AS "lows"
    FROM "Quote" q JOIN "Instrument" i ON i."id" = q."instrumentId" LEFT JOIN "Metric" m ON m."instrumentId" = i."id"
    WHERE i."assetClass" = 'STOCK'`;
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, Number(v)])) as Record<keyof typeof row, number>;
}

/** A stored row as the client's quote store expects it. */
export const quoteOf = (r: ScreenRow): QuoteView => ({
  symbol: r.symbol, price: r.values.price ?? 0, changePct: r.values.day ?? 0, previousClose: (r.values.price ?? 0) / (1 + (r.values.day ?? 0) / 100),
  change: (r.values.price ?? 0) - (r.values.price ?? 0) / (1 + (r.values.day ?? 0) / 100),
  open: null, high: null, low: null, volume: r.values.volume ?? null, asOf: new Date(0).toISOString(), source: r.source, stale: false,
});
