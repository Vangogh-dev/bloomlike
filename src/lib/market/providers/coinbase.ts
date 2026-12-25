import "server-only";
import { z } from "zod";
import { callProvider, ProviderError, settle } from "../http";
import type { BarData, MarketProvider } from "../types";

const BASE = "https://api.exchange.coinbase.com";
const num = z.coerce.number();
const Stats = z.object({ open: num, high: num, low: num, last: num, volume: num });
/** [time, low, high, open, close, volume], newest first. */
const Candles = z.array(z.tuple([num, num, num, num, num, num]));
const Product = z.object({ id: z.string(), base_currency: z.string(), quote_currency: z.string() });

const SECONDS = { M5: 300, M15: 900, D1: 86_400 } as const;
const MAX_CANDLES = 300;

export const coinbase: MarketProvider = {
  id: "coinbase",
  label: "Coinbase Exchange",
  purpose: "Crypto prices and candles",
  signupUrl: null,
  envVars: [],
  limits: { perMinute: 300, perDay: 50_000 },
  enabled: () => true,
  covers: (cap, cls) => cls === "CRYPTO" && (cap === "quotes" || cap === "bars" || cap === "lookup"),

  async quotes(refs) {
    return settle(refs, 6, async (ref) => {
      const s = Stats.parse(await callProvider(this, `${BASE}/products/${encodeURIComponent(ref.symbol)}/stats`));
      return {
        symbol: ref.symbol,
        price: s.last,
        // Crypto never closes, so change is measured over a rolling 24 hours.
        previousClose: s.open,
        open: s.open,
        high: s.high,
        low: s.low,
        volume: s.volume,
        asOf: new Date(),
      };
    });
  },

  async bars(refs, interval, from) {
    const step = SECONDS[interval] * 1000;
    const out = new Map<string, BarData[]>();
    for (const ref of refs) {
      const windows: [number, number][] = [];
      for (let start = from.getTime(); start < Date.now(); start += step * MAX_CANDLES) {
        windows.push([start, Math.min(Date.now(), start + step * (MAX_CANDLES - 1))]);
      }
      const pages = await settle(windows, 4, async ([start, end]) => {
        const q = new URLSearchParams({
          granularity: String(SECONDS[interval]),
          start: new Date(start).toISOString(),
          end: new Date(end).toISOString(),
        });
        return Candles.parse(await callProvider(this, `${BASE}/products/${encodeURIComponent(ref.symbol)}/candles?${q}`));
      });
      const bars = pages.flat().map(([t, low, high, open, close, volume]) => ({
        ts: new Date(t * 1000), open, high, low, close, volume,
      }));
      out.set(ref.symbol, bars.sort((a, b) => a.ts.getTime() - b.ts.getTime()));
    }
    return out;
  },

  async lookup(symbol) {
    if (!/^[A-Z0-9]{2,10}-USD$/.test(symbol)) return null;
    try {
      const p = Product.parse(await callProvider(this, `${BASE}/products/${symbol}`));
      return { symbol: p.id, name: p.base_currency, assetClass: "CRYPTO", exchange: "Coinbase", currency: p.quote_currency, sector: null };
    } catch (e) {
      if (e instanceof ProviderError && e.status === 404) return null;
      throw e;
    }
  },
};
