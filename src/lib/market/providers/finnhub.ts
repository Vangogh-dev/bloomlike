import "server-only";
import { z } from "zod";
import { callProvider, safeUrl, settle } from "../http";
import type { MarketProvider, NewsData } from "../types";

const BASE = "https://finnhub.io/api/v1";
const Quote = z.object({ c: z.number(), h: z.number(), l: z.number(), o: z.number(), pc: z.number(), t: z.number() });
const n = z.number().nullish();
const Metric = z.object({
  metric: z.object({
    marketCapitalization: n, peTTM: n, epsTTM: n, currentDividendYieldTTM: n,
    dividendYieldIndicatedAnnual: n, beta: n, netProfitMarginTTM: n, revenueGrowthTTMYoy: n,
  }),
});
const Profile = z.object({
  ticker: z.string().optional(), name: z.string().optional(), exchange: z.string().optional(),
  currency: z.string().optional(), finnhubIndustry: z.string().optional(),
});
const Articles = z.array(z.object({
  id: z.number(), datetime: z.number(), headline: z.string(), summary: z.string(),
  source: z.string(), url: z.string(), related: z.string().optional(),
}));

const headers = () => ({ "X-Finnhub-Token": process.env.FINNHUB_API_KEY ?? "" });
const day = (d: Date) => d.toISOString().slice(0, 10);

export const finnhub: MarketProvider = {
  id: "finnhub",
  label: "Finnhub",
  purpose: "Company fundamentals, unknown tickers, and a fallback for prices and news",
  signupUrl: "https://finnhub.io",
  envVars: ["FINNHUB_API_KEY"],
  limits: { perMinute: 55, perDay: 20_000 },
  enabled: () => Boolean(process.env.FINNHUB_API_KEY),
  covers: (cap, cls) =>
    cls === "STOCK" ? ["quotes", "news", "fundamentals", "lookup"].includes(cap) : cls === "ETF" ? cap === "quotes" : false,

  async quotes(refs) {
    const quotes = await settle(refs, 8, async (ref) => {
      const q = Quote.parse(await callProvider(this, `${BASE}/quote?symbol=${encodeURIComponent(ref.symbol)}`, headers()));
      return { symbol: ref.symbol, price: q.c, previousClose: q.pc, open: q.o, high: q.h, low: q.l, volume: null, asOf: new Date(q.t * 1000) };
    });
    // Unknown symbols come back as zeros rather than an error.
    return quotes.filter((q) => q.price > 0 && q.previousClose > 0);
  },

  async news(refs, since) {
    const url = refs?.length
      ? `${BASE}/company-news?symbol=${encodeURIComponent(refs[0].symbol)}&from=${day(since)}&to=${day(new Date())}`
      : `${BASE}/news?category=general`;
    const articles = Articles.parse(await callProvider(this, url, headers()));
    return articles.slice(0, 50).map((a): NewsData => ({
      externalId: `finnhub:${a.id}`,
      headline: a.headline,
      summary: a.summary,
      publisher: a.source,
      url: safeUrl(a.url),
      topic: refs?.length ? "stocks" : "market",
      publishedAt: new Date(a.datetime * 1000),
      symbols: refs?.length ? [refs[0].symbol] : (a.related ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    }));
  },

  async fundamentals(ref) {
    const { metric: m } = Metric.parse(
      await callProvider(this, `${BASE}/stock/metric?metric=all&symbol=${encodeURIComponent(ref.symbol)}`, headers()),
    );
    return {
      marketCap: m.marketCapitalization ? m.marketCapitalization * 1e6 : null,
      peTtm: m.peTTM && m.peTTM > 0 ? m.peTTM : null,
      epsTtm: m.epsTTM ?? null,
      dividendYield: m.currentDividendYieldTTM ?? m.dividendYieldIndicatedAnnual ?? 0,
      beta: m.beta ?? null,
      netMargin: m.netProfitMarginTTM ?? null,
      revenueGrowth: m.revenueGrowthTTMYoy ?? null,
    };
  },

  async lookup(symbol) {
    const p = Profile.parse(await callProvider(this, `${BASE}/stock/profile2?symbol=${encodeURIComponent(symbol)}`, headers()));
    if (!p.name || !p.ticker) return null;
    return {
      symbol: p.ticker, name: p.name, assetClass: "STOCK", exchange: p.exchange ?? null,
      currency: p.currency ?? "USD", sector: p.finnhubIndustry ?? null,
    };
  },
};
