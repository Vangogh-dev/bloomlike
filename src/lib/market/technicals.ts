import type { BarData } from "./types";

export interface Technicals {
  return1w: number | null;
  return1m: number | null;
  returnYtd: number | null;
  return1y: number | null;
  high52w: number | null;
  low52w: number | null;
  rangePct: number | null;
  avgVolume: number | null;
  sma50: number | null;
  sma200: number | null;
  spark: number[];
}

const DAY = 86_400_000;

/** Everything the screener needs that can be worked out from daily bars. Oldest bar first. */
export function computeTechnicals(bars: BarData[]): Technicals {
  const none: Technicals = {
    return1w: null, return1m: null, returnYtd: null, return1y: null, high52w: null, low52w: null,
    rangePct: null, avgVolume: null, sma50: null, sma200: null, spark: [],
  };
  const last = bars.at(-1);
  if (!last || bars.length < 2) return none;

  /** Percent change since the last close on or before a date. */
  const since = (date: Date): number | null => {
    for (let i = bars.length - 1; i >= 0; i--) {
      if (bars[i].ts <= date) return (last.close / bars[i].close - 1) * 100;
    }
    return null;
  };
  const back = (days: number) => since(new Date(last.ts.getTime() - days * DAY));
  const sma = (n: number) => (bars.length >= n ? bars.slice(-n).reduce((a, b) => a + b.close, 0) / n : null);

  const year = bars.filter((b) => b.ts.getTime() > last.ts.getTime() - 365 * DAY);
  const high52w = Math.max(...year.map((b) => b.high));
  const low52w = Math.min(...year.map((b) => b.low));
  // Today's bar may be incomplete, so it does not count towards normal volume.
  const recent = bars.slice(-21, -1);
  const avgVolume = recent.reduce((a, b) => a + b.volume, 0) / recent.length;

  return {
    return1w: back(7),
    return1m: back(30),
    returnYtd: since(new Date(Date.UTC(last.ts.getUTCFullYear() - 1, 11, 31))),
    return1y: back(365),
    high52w,
    low52w,
    rangePct: high52w > low52w ? ((last.close - low52w) / (high52w - low52w)) * 100 : null,
    avgVolume: avgVolume > 0 ? avgVolume : null,
    sma50: sma(50),
    sma200: sma(200),
    spark: bars.slice(-30).map((b) => +b.close.toPrecision(7)),
  };
}
