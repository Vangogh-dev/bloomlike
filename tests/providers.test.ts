import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Ref, SourceId } from "@/lib/market/types";

const spent = new Set<string>();
vi.mock("@/lib/rate-window", () => ({
  MINUTE: 60_000, DAY: 86_400_000,
  reserve: vi.fn(async (key: string) => !spent.has(key)),
  tally: vi.fn(async () => {}),
}));

import { ProviderError, healthOf, safeUrl } from "@/lib/market/http";
import { alpaca } from "@/lib/market/providers/alpaca";
import { coinbase } from "@/lib/market/providers/coinbase";
import { ecb } from "@/lib/market/providers/ecb";
import { finnhub } from "@/lib/market/providers/finnhub";
import { sec } from "@/lib/market/providers/sec";
import { belongs, firstAnswer, isLive, providersFor } from "@/lib/market/router";

const ref = (symbol: string, assetClass: Ref["assetClass"], cik: number | null = null): Ref => ({ id: 1, symbol, name: symbol, assetClass, sector: null, industry: null, cik });
const calls: { url: URL; headers: Record<string, string> }[] = [];
/** Answers each request from the documented response shape of the real API. */
const serve = (answer: (url: URL) => unknown | Response) =>
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url: new URL(url), headers: init.headers as Record<string, string> });
    const body = answer(new URL(url));
    return body instanceof Response ? body : Response.json(body);
  }));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-22T16:00:00Z"), toFake: ["Date"] });
  calls.length = 0;
  spent.clear();
  for (const id of ["coinbase", "ecb", "alpaca", "finnhub", "sec"] as SourceId[]) Object.assign(healthOf(id), { failures: 0, pausedUntil: 0, lastError: null });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("adapters", () => {
  it("coinbase: rolling 24-hour stats become a quote", async () => {
    serve(() => ({ open: "80000", high: "83000.5", low: "79500", last: "82000", volume: "12000.5", volume_30day: "1" }));
    expect((await coinbase.quotes!([ref("BTC-USD", "CRYPTO")]))[0]).toMatchObject({ price: 82000, previousClose: 80000, high: 83000.5 });
    expect(calls[0].url.href).toBe("https://api.exchange.coinbase.com/products/BTC-USD/stats");
  });

  it("coinbase: candles are reordered and split into pages of 300", async () => {
    serve((u) => {
      const t = Date.parse(u.searchParams.get("start")!) / 1000;
      return [[t + 86400, 9, 12, 10, 11, 5], [t, 8, 11, 9, 10, 4]];
    });
    const bars = (await coinbase.bars!([ref("BTC-USD", "CRYPTO")], "D1", new Date("2025-12-22T00:00:00Z"))).get("BTC-USD")!;
    expect(calls).toHaveLength(2);
    expect(bars[0]).toMatchObject({ low: 8, high: 11, open: 9, close: 10, volume: 4 });
    expect(bars.map((b) => +b.ts)).toEqual([...bars.map((b) => +b.ts)].sort((a, b) => a - b));
  });

  it("ecb: derives crosses from euro rates", async () => {
    serve(() => ({ base: "EUR", rates: { "2026-12-21": { USD: 1.2, JPY: 180 }, "2026-12-22": { USD: 1.25, JPY: 200 } } }));
    const q = await ecb.quotes!([ref("EURUSD", "FX"), ref("USDJPY", "FX")]);
    expect(q[0]).toMatchObject({ price: 1.25, previousClose: 1.2 });
    expect(q[1].price).toBeCloseTo(160);
    expect(calls).toHaveLength(1);
  });

  it("alpaca: 250 symbols cost three requests, with the keys in headers", async () => {
    vi.stubEnv("ALPACA_KEY_ID", "id");
    vi.stubEnv("ALPACA_SECRET_KEY", "secret");
    const candle = { t: "2026-12-22T05:00:00Z", o: 1, h: 3, l: 1, c: 2, v: 10 };
    serve((u) => Object.fromEntries(u.searchParams.get("symbols")!.split(",").map((s) => [s, { latestTrade: { t: "2026-12-22T15:45:00.1Z", p: 2.5 }, dailyBar: candle, prevDailyBar: candle }])));
    const quotes = await alpaca.quotes!(Array.from({ length: 250 }, (_, i) => ref(`S${i}`, "STOCK")));
    expect(quotes).toHaveLength(250);
    expect(calls).toHaveLength(3);
    expect(calls[0].headers["APCA-API-KEY-ID"]).toBe("id");
    expect(calls[0].url.href).not.toContain("secret");
  });

  it("alpaca: follows pages and drops bars outside the session", async () => {
    const b = (t: string) => ({ t, o: 1, h: 1, l: 1, c: 1, v: 1 });
    serve((u) => (u.searchParams.get("page_token") ? { bars: { AAPL: [b("2026-12-21T21:00:00Z")] }, next_page_token: null } : { bars: { AAPL: [b("2026-12-21T14:25:00Z"), b("2026-12-21T14:30:00Z")] }, next_page_token: "p2" }));
    const bars = (await alpaca.bars!([ref("AAPL", "STOCK")], "M5", new Date("2026-12-21T00:00:00Z"))).get("AAPL")!;
    expect(bars.map((x) => x.ts.toISOString())).toEqual(["2026-12-21T14:30:00.000Z"]);
  });

  it("finnhub: unknown symbols come back as zeros and are ignored", async () => {
    serve(() => ({ c: 0, d: null, dp: null, h: 0, l: 0, o: 0, pc: 0, t: 0 }));
    expect(await finnhub.quotes!([ref("NOPE", "STOCK")])).toEqual([]);
  });

  it("sec: a shareholder's report is about the company, not by it", async () => {
    vi.stubEnv("SEC_CONTACT", "Test contact");
    serve(() => ({ filings: { recent: {
      accessionNumber: ["0000102909-26-000630"], filingDate: ["2026-03-26"], acceptanceDateTime: ["2026-03-26T21:00:00.000Z"],
      form: ["SCHEDULE 13G/A"], primaryDocument: ["primary_doc.xml"],
    } } }));
    const [filing] = await sec.filings!(ref("AAPL", "STOCK", 320193));
    expect(filing.headline).toBe("SCHEDULE 13G (amended) about AAPL: passive stake");
  });

  it("sec: names the filing and links to it", async () => {
    vi.stubEnv("SEC_CONTACT", "Test contact");
    serve(() => ({ filings: { recent: {
      accessionNumber: ["0000320193-26-000001", "0000320193-26-000002"], filingDate: ["2026-12-01", "2026-12-02"], acceptanceDateTime: ["2026-12-01T21:00:00.000Z", "2026-12-02T21:00:00.000Z"],
      form: ["8-K", "4"], primaryDocument: ["a.htm", "b.xml"], items: ["2.02,9.01", ""],
    } } }));
    const [filing, ...rest] = await sec.filings!(ref("AAPL", "STOCK", 320193));
    expect(rest).toEqual([]);
    expect(filing.headline).toBe("AAPL files 8-K: results of operations");
    expect(filing.url).toBe("https://www.sec.gov/Archives/edgar/data/320193/000032019326000001/a.htm");
    expect(calls[0].url.pathname).toBe("/submissions/CIK0000320193.json");
    expect(calls[0].headers["user-agent"]).toContain("Test contact");
  });
});

describe("staying inside the budget", () => {
  const btc = [ref("BTC-USD", "CRYPTO")];
  it("sends nothing once the budget is spent", async () => {
    serve(() => ({}));
    spent.add("calls:coinbase:day");
    await expect(coinbase.quotes!(btc)).rejects.toMatchObject({ kind: "budget" });
    expect(calls).toHaveLength(0);
  });
  it("stops asking after a refusal, and tries again later", async () => {
    serve(() => new Response("", { status: 429, headers: { "retry-after": "30" } }));
    await expect(coinbase.quotes!(btc)).rejects.toMatchObject({ status: 429 });
    await expect(coinbase.quotes!(btc)).rejects.toMatchObject({ kind: "paused" });
    expect(calls).toHaveLength(1);
    vi.setSystemTime(Date.now() + 31_000);
    await expect(coinbase.quotes!(btc)).rejects.toBeInstanceOf(ProviderError);
    expect(calls).toHaveLength(2);
  });
  it("refuses data in an unexpected shape", async () => {
    serve(() => ({ open: "abc" }));
    await expect(coinbase.quotes!(btc)).rejects.toThrow();
  });
});

describe("routing", () => {
  it("simulates only what has no live source", () => {
    vi.stubEnv("DATA_MODE", "auto");
    vi.stubEnv("ALPACA_KEY_ID", "");
    vi.stubEnv("FINNHUB_API_KEY", "");
    expect([isLive("CRYPTO"), isLive("FX"), isLive("STOCK")]).toEqual([true, true, false]);
    expect(providersFor("quotes", "STOCK").map((p) => p.id)).toEqual(["sim"]);
    expect(providersFor("quotes", "CRYPTO").map((p) => p.id)).toEqual(["coinbase"]);
    expect(belongs("sim", "CRYPTO")).toBe(false);
  });
  it("demo mode never leaves the machine", () => {
    vi.stubEnv("DATA_MODE", "demo");
    vi.stubEnv("FINNHUB_API_KEY", "x");
    for (const cls of ["STOCK", "ETF", "CRYPTO", "FX"] as const) expect(providersFor("quotes", cls).map((p) => p.id)).toEqual(["sim"]);
  });
  it("a live class with a quotes-only source is not topped up with simulated charts", () => {
    vi.stubEnv("DATA_MODE", "auto");
    vi.stubEnv("ALPACA_KEY_ID", "");
    vi.stubEnv("FINNHUB_API_KEY", "x");
    expect(providersFor("bars", "STOCK")).toEqual([]);
  });
  it("moves on to the next source when one fails", async () => {
    const answer = await firstAnswer([alpaca, finnhub], (p) => (p === alpaca ? Promise.reject(new ProviderError("alpaca", "network", "down")) : Promise.resolve(7)));
    expect(answer).toMatchObject({ value: 7 });
  });
  it("only links to web pages", () => {
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("https://example.com/a")).toBe("https://example.com/a");
  });
});
