import "server-only";
import { z } from "zod";
import { callProvider, safeUrl, settle } from "../http";
import type { BarData, MarketProvider, NewsData, QuoteData } from "../types";

const BASE = "https://data.alpaca.markets";
const Candle = z.object({ t: z.string(), o: z.number(), h: z.number(), l: z.number(), c: z.number(), v: z.number() });
const Snapshots = z.record(
  z.string(),
  z.object({
    latestTrade: z.object({ t: z.string(), p: z.number() }).nullish(),
    dailyBar: Candle.nullish(),
    prevDailyBar: Candle.nullish(),
  }).nullable(),
);
const Bars = z.object({ bars: z.record(z.string(), z.array(Candle)).nullable(), next_page_token: z.string().nullish() });
const News = z.object({
  news: z.array(z.object({
    id: z.number(), headline: z.string(), summary: z.string().nullish(), source: z.string(),
    url: z.string().nullish(), created_at: z.string(), symbols: z.array(z.string()),
  })),
});

const TIMEFRAME = { M5: "5Min", M15: "15Min", D1: "1Day" } as const;

const headers = () => ({
  "APCA-API-KEY-ID": process.env.ALPACA_KEY_ID ?? "",
  "APCA-API-SECRET-KEY": process.env.ALPACA_SECRET_KEY ?? "",
});

const chunk = <T,>(xs: T[], n: number): T[][] =>
  Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

export const alpaca: MarketProvider = {
  id: "alpaca",
  label: "Alpaca",
  purpose: "US stocks and ETFs: prices, charts, news (15 minutes delayed on the free plan)",
  signupUrl: "https://alpaca.markets",
  envVars: ["ALPACA_KEY_ID", "ALPACA_SECRET_KEY"],
  limits: { perMinute: 180, perDay: 100_000 },
  enabled: () => Boolean(process.env.ALPACA_KEY_ID && process.env.ALPACA_SECRET_KEY),
  covers: (cap, cls) => (cls === "STOCK" || cls === "ETF") && (cap === "quotes" || cap === "bars" || cap === "news"),

  async quotes(refs) {
    // "delayed_sip" is the whole market, 15 minutes late. "iex" is real time but one small venue.
    const feed = process.env.ALPACA_FEED ?? "delayed_sip";
    const pages = await settle(chunk(refs, 100), 3, async (group) => {
      const q = new URLSearchParams({ symbols: group.map((r) => r.symbol).join(","), feed });
      return Snapshots.parse(await callProvider(this, `${BASE}/v2/stocks/snapshots?${q}`, headers()));
    });
    return pages.flatMap((page) =>
      Object.entries(page).flatMap(([symbol, s]): QuoteData[] => {
        const price = s?.latestTrade?.p ?? s?.dailyBar?.c;
        if (!s || !price || !s.prevDailyBar) return [];
        return [{
          symbol,
          price,
          previousClose: s.prevDailyBar.c,
          open: s.dailyBar?.o ?? null,
          high: s.dailyBar?.h ?? null,
          low: s.dailyBar?.l ?? null,
          volume: s.dailyBar?.v ?? null,
          asOf: new Date(s.latestTrade?.t ?? s.dailyBar!.t),
        }];
      }),
    );
  },

  async bars(refs, interval, from) {
    const out = new Map<string, BarData[]>();
    // The free plan serves full-market history up to 15 minutes ago.
    const end = new Date(Date.now() - 16 * 60_000).toISOString();
    await settle(chunk(refs, 50), 2, async (group) => {
      let token: string | null | undefined;
      do {
        const q = new URLSearchParams({
          symbols: group.map((r) => r.symbol).join(","),
          timeframe: TIMEFRAME[interval],
          start: from.toISOString(),
          end,
          adjustment: "split",
          feed: "sip",
          limit: "10000",
        });
        if (token) q.set("page_token", token);
        const page = Bars.parse(await callProvider(this, `${BASE}/v2/stocks/bars?${q}`, headers()));
        for (const [symbol, bars] of Object.entries(page.bars ?? {})) {
          const list = out.get(symbol) ?? [];
          for (const b of bars) {
            // Daily bars are stamped at New York midnight; store the calendar date.
            const ts = interval === "D1" ? new Date(`${b.t.slice(0, 10)}T00:00:00Z`) : new Date(b.t);
            // Regular session only: skip pre-market and after-hours intraday bars.
            if (interval !== "D1" && !inRegularHours(ts)) continue;
            list.push({ ts, open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v });
          }
          out.set(symbol, list);
        }
        token = page.next_page_token;
      } while (token);
      return true;
    });
    return out;
  },

  async news(refs, since) {
    const q = new URLSearchParams({ limit: "50", sort: "desc", start: since.toISOString() });
    if (refs?.length) q.set("symbols", refs.map((r) => r.symbol).join(","));
    const page = News.parse(await callProvider(this, `${BASE}/v1beta1/news?${q}`, headers()));
    return page.news.map((n): NewsData => ({
      externalId: `alpaca:${n.id}`,
      headline: n.headline,
      summary: n.summary ?? "",
      publisher: n.source,
      url: safeUrl(n.url),
      topic: n.symbols.length ? "stocks" : "market",
      publishedAt: new Date(n.created_at),
      symbols: n.symbols,
    }));
  },
};

const etClock = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", hour: "2-digit", minute: "2-digit" });

function inRegularHours(ts: Date): boolean {
  const [h, m] = etClock.format(ts).split(":").map(Number);
  const minutes = h * 60 + m;
  return minutes >= 570 && minutes < 960;
}
