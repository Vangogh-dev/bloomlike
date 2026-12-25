import { describe, expect, it } from "vitest";
import { dailyBars, intradayBars, quoteAt } from "@/lib/market/sim/path";
import { computeTechnicals } from "@/lib/market/technicals";
import type { BarData, Ref } from "@/lib/market/types";
import { writeNotes } from "@/lib/market/wire";

const bar = (day: number, close: number, volume = 100): BarData => ({ ts: new Date(Date.UTC(2025, 0, 1 + day)), open: close, high: close + 1, low: close - 1, close, volume });
const ref = (symbol: string, assetClass: Ref["assetClass"], sector: string | null = null): Ref => ({ id: 1, symbol, name: symbol, assetClass, sector, industry: null, cik: null });

describe("technicals", () => {
  const flat = Array.from({ length: 400 }, (_, i) => bar(i, 100 + i));
  it("measures returns from the close on the day", () => {
    const t = computeTechnicals(flat);
    expect(t.return1w).toBeCloseTo((499 / 492 - 1) * 100);
    expect(t.return1y).toBeCloseTo((499 / 134 - 1) * 100);
    expect(t.sma50).toBeCloseTo(474.5);
    expect(t.high52w).toBe(500);
    expect(t.spark).toHaveLength(30);
  });
  it("leaves blanks rather than guessing", () => {
    const t = computeTechnicals(flat.slice(0, 20));
    expect([t.return1y, t.sma50, t.sma200]).toEqual([null, null, null]);
    expect(computeTechnicals([]).high52w).toBeNull();
  });
});

describe("simulator", () => {
  const now = new Date("2026-12-22T16:07:00Z");
  const from = new Date("2026-06-01T00:00:00Z");
  const nvda = ref("NVDA", "STOCK", "Information Technology");

  it("gives the same prices every time", () => expect(dailyBars(nvda, from, now)).toEqual(dailyBars(nvda, from, now)));
  it("does not rewrite history as time passes", () => {
    const later = dailyBars(nvda, from, new Date("2026-12-23T16:00:00Z"));
    const before = dailyBars(nvda, from, now).slice(0, -1);
    expect(later.slice(0, before.length)).toEqual(before);
  });
  it.each([nvda, ref("SPY", "ETF"), ref("BTC-USD", "CRYPTO")])("intraday, daily and quote agree for $symbol", (r) => {
    const day = dailyBars(r, new Date("2026-12-21T00:00:00Z"), now);
    const monday = intradayBars(r, 5, new Date("2026-12-21T00:00:00Z"), now).filter((b) => b.ts < new Date(r.assetClass === "CRYPTO" ? "2026-12-22T00:00:00Z" : "2026-12-22T14:00:00Z"));
    expect(monday.at(-1)!.close).toBeCloseTo(day[0].close, 6);
    const q = quoteAt(r, now);
    expect(q.previousClose).toBeCloseTo(day[0].close, 6);
    expect(Math.abs(q.price / day[1].close - 1)).toBeLessThan(0.002);
    expect(q.low).toBeLessThanOrEqual(q.price);
    expect(q.high).toBeGreaterThanOrEqual(q.price);
  });
  it("has no stock bars on weekends or holidays", () => {
    const days = dailyBars(nvda, new Date("2026-11-20T00:00:00Z"), now).map((b) => b.ts.toISOString().slice(0, 10));
    expect(days).not.toContain("2026-11-26");
    expect(days).not.toContain("2026-11-22");
  });
});

describe("wire notes", () => {
  it("reports a run of records once", () => {
    // Flat for a year, then a new high every day for two weeks.
    const bars = Array.from({ length: 300 }, (_, i) => bar(i, i < 285 ? 100 + (i % 2) : 102 + (i - 285) * 0.5));
    const notes = writeNotes(ref("XOM", "STOCK"), bars, { source: "sim", since: bars[270].ts, now: new Date("2026-06-01"), detailed: false });
    expect(notes.filter((n) => n.headline.includes("52-week high"))).toHaveLength(1);
  });
  it("dates notes on real prices at the close itself", () => {
    const btc = ref("BTC-USD", "CRYPTO");
    const bars = Array.from({ length: 260 }, (_, i) => bar(i, 100 + (i % 2) * 5));
    const notes = writeNotes(btc, bars, { source: "coinbase", since: bars[250].ts, now: new Date("2026-06-01"), detailed: true });
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.every((n) => n.publishedAt.getTime() % 86_400_000 === 0)).toBe(true);
  });
  it("never writes about a session that has not closed", () => {
    const now = new Date("2026-12-22T16:00:00Z");
    const spy = ref("SPY", "ETF");
    const notes = writeNotes(spy, dailyBars(spy, new Date("2025-06-01"), now), { source: "sim", since: new Date("2026-12-15"), now, detailed: false });
    expect(notes.length).toBeGreaterThan(2);
    expect(notes.every((n) => n.publishedAt <= now)).toBe(true);
    expect(notes.some((n) => n.externalId.includes("2026-12-22"))).toBe(false);
  });
});
