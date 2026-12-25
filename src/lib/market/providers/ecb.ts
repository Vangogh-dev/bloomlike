import "server-only";
import { z } from "zod";
import { callProvider, settle } from "../http";
import type { BarData, MarketProvider, Ref } from "../types";

const BASE = "https://api.frankfurter.dev/v1";
const Series = z.object({ rates: z.record(z.string(), z.record(z.string(), z.number())) });

/** Published around 16:00 Frankfurt time. */
const FIX_UTC_HOUR = 15;

const split = (symbol: string) => [symbol.slice(0, 3), symbol.slice(3, 6)] as const;

/** Rates are quoted per euro; any pair is a ratio of two of them. */
function cross(symbol: string, day: Record<string, number>): number | null {
  const [base, quote] = split(symbol);
  const b = base === "EUR" ? 1 : day[base];
  const q = quote === "EUR" ? 1 : day[quote];
  return b && q ? q / b : null;
}

async function series(refs: Ref[], from: Date): Promise<[string, Record<string, number>][]> {
  const currencies = [...new Set(refs.flatMap((r) => split(r.symbol)))].filter((c) => c !== "EUR").sort();
  // Longer spans are thinned to weekly points by the service, so ask a year at a time.
  const spans: [string, string][] = [];
  const today = new Date().toISOString().slice(0, 10);
  for (let start = from.toISOString().slice(0, 10); start <= today; ) {
    const end = new Date(Date.parse(start) + 360 * 86_400_000).toISOString().slice(0, 10);
    spans.push([start, end < today ? end : today]);
    start = new Date(Date.parse(end) + 86_400_000).toISOString().slice(0, 10);
  }
  const pages = await settle(spans, 3, async ([start, end]) =>
    Series.parse(await callProvider(ecb, `${BASE}/${start}..${end}?base=EUR&symbols=${currencies.join(",")}`)),
  );
  const merged = new Map(pages.flatMap((p) => Object.entries(p.rates)));
  return [...merged].sort(([a], [b]) => (a < b ? -1 : 1));
}

export const ecb: MarketProvider = {
  id: "ecb",
  label: "ECB rates via Frankfurter",
  purpose: "Daily reference FX rates",
  signupUrl: null,
  envVars: [],
  limits: { perMinute: 60, perDay: 5_000 },
  enabled: () => true,
  covers: (cap, cls) => cls === "FX" && (cap === "quotes" || cap === "bars"),

  async quotes(refs) {
    const days = await series(refs, new Date(Date.now() - 10 * 86_400_000));
    return refs.flatMap((ref) => {
      const points = days.map(([d, r]) => [d, cross(ref.symbol, r)] as const).filter((p) => p[1] !== null);
      const last = points.at(-1);
      const prev = points.at(-2);
      if (!last || !prev) return [];
      return [{
        symbol: ref.symbol,
        price: last[1]!,
        previousClose: prev[1]!,
        open: null,
        high: null,
        low: null,
        volume: null,
        asOf: new Date(`${last[0]}T${FIX_UTC_HOUR}:00:00Z`),
      }];
    });
  },

  async bars(refs, interval, from) {
    const out = new Map<string, BarData[]>();
    if (interval !== "D1") return out;
    const days = await series(refs, from);
    for (const ref of refs) {
      out.set(ref.symbol, days.flatMap(([d, r]) => {
        const c = cross(ref.symbol, r);
        return c ? [{ ts: new Date(`${d}T00:00:00Z`), open: c, high: c, low: c, close: c, volume: 0 }] : [];
      }));
    }
    return out;
  },
};
