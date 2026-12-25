import "server-only";
import { sessionOn, lastSession } from "../market/clock";
import type { AssetClass, BarData, Interval } from "../market/types";
import type { RangeKey } from "../ranges";
import { daysAgo, ensureBars, readBars } from "./bars";
import { toRef, type Instrument } from "./instruments";

/** [epoch ms, open, high, low, close, volume] */
export type Candle = [number, number, number, number, number, number];

export interface ChartSeries {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  candles: Candle[];
  source: string | null;
  /** Why there is less here than asked for. */
  note: string | null;
}

export interface ChartData {
  range: RangeKey;
  interval: Interval | "W1";
  series: ChartSeries[];
  /** Aligned with the first series; null until enough history exists. */
  sma50: (number | null)[];
  sma200: (number | null)[];
}

function plan(range: RangeKey, now: Date): { interval: Interval; from: Date; fetchFrom: Date } {
  const daily = (from: Date) => ({ interval: "D1" as const, from, fetchFrom: range === "5Y" ? daysAgo(6 * 366 - 30, now) : daysAgo(730, now) });
  switch (range) {
    case "1D": return { interval: "M5", from: daysAgo(1, now), fetchFrom: daysAgo(5, now) };
    case "5D": return { interval: "M15", from: daysAgo(5, now), fetchFrom: daysAgo(9, now) };
    case "1M": return daily(daysAgo(31, now));
    case "3M": return daily(daysAgo(92, now));
    case "6M": return daily(daysAgo(183, now));
    case "YTD": return daily(new Date(Date.UTC(now.getUTCFullYear() - 1, 11, 31)));
    case "1Y": return daily(daysAgo(366, now));
    case "5Y": return daily(daysAgo(5 * 365 + 2, now));
  }
}

const candle = (b: BarData): Candle => [b.ts.getTime(), b.open, b.high, b.low, b.close, b.volume];

/** Five years of days is more than a screen has pixels, so group them into weeks. */
function weekly(bars: BarData[]): BarData[] {
  const out: BarData[] = [];
  let week = -1;
  for (const b of bars) {
    // Weeks start on Monday; the epoch was a Thursday.
    const w = Math.floor((b.ts.getTime() / 86_400_000 + 3) / 7);
    const last = out[out.length - 1];
    if (w !== week || !last) {
      out.push({ ...b });
      week = w;
    } else {
      last.high = Math.max(last.high, b.high);
      last.low = Math.min(last.low, b.low);
      last.close = b.close;
      last.volume += b.volume;
    }
  }
  return out;
}

function average(bars: BarData[], n: number, times: number[]): (number | null)[] {
  const at = new Map<number, number>();
  let sum = 0;
  bars.forEach((b, i) => {
    sum += b.close - (i >= n ? bars[i - n].close : 0);
    if (i >= n - 1) at.set(b.ts.getTime(), sum / n);
  });
  return times.map((t) => at.get(t) ?? null);
}

export async function loadChart(instruments: Instrument[], range: RangeKey): Promise<ChartData> {
  const now = new Date();
  const { interval, from, fetchFrom } = plan(range, now);
  const refs = instruments.map(toRef);
  const intraday = interval !== "D1";
  // Reference FX rates exist once a day, so there is nothing to draw inside one.
  const usable = refs.filter((r) => !(intraday && r.assetClass === "FX"));
  const problem = await ensureBars(usable, interval, fetchFrom);

  let sma50: (number | null)[] = [];
  let sma200: (number | null)[] = [];
  const series = await Promise.all(refs.map(async (ref, i): Promise<ChartSeries> => {
    const base = { symbol: ref.symbol, name: ref.name, assetClass: ref.assetClass };
    if (!usable.includes(ref)) return { ...base, candles: [], source: null, note: "ECB reference rates are published once a day. Choose 1M or longer." };
    const all = await readBars(ref.id, interval, fetchFrom);
    let start = from.getTime();
    if (range === "1D" && ref.assetClass !== "CRYPTO") start = lastSession(now).open.getTime();
    if (range === "5D" && ref.assetClass !== "CRYPTO") start = fifthSessionBack(now);
    const seen = all.filter((b) => b.ts.getTime() >= start);
    const shown = range === "5Y" ? weekly(seen) : seen;
    if (i === 0 && !intraday && range !== "5Y") {
      const times = shown.map((b) => b.ts.getTime());
      sma50 = average(all, 50, times);
      sma200 = average(all, 200, times);
    }
    return {
      ...base,
      candles: shown.map(candle),
      source: all.at(-1)?.source ?? null,
      note: problem ?? (shown.length ? null : "No prices stored for this range yet."),
    };
  }));
  return { range, interval: range === "5Y" ? "W1" : interval, series, sma50, sma200 };
}

function fifthSessionBack(now: Date): number {
  let open = lastSession(now).open;
  for (let found = 1, day = new Date(open); found < 5; ) {
    day = new Date(day.getTime() - 86_400_000);
    const s = sessionOn(day.toISOString().slice(0, 10));
    if (s) {
      open = s.open;
      found++;
    }
  }
  return open.getTime();
}
