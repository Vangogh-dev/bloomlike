/** Chart ranges, in the order the digit keys select them. Client-safe. */
export const RANGES = ["1D", "5D", "1M", "3M", "6M", "YTD", "1Y", "5Y"] as const;
export type RangeKey = (typeof RANGES)[number];
export const isRange = (s: string): s is RangeKey => (RANGES as readonly string[]).includes(s);

export const STYLES = ["line", "candles", "table"] as const;
export type ChartStyle = (typeof STYLES)[number];

export const MAX_COMPARE = 4;
