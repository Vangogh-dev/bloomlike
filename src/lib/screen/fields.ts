/** Everything the screener can filter, sort and show. Client-safe. */

export type FieldFormat = "price" | "pct" | "plainPct" | "compact" | "number";

export interface FieldDef {
  key: string;
  aliases: string[];
  label: string;
  /** Short column heading. */
  head: string;
  help: string;
  format: FieldFormat;
}

export const FIELDS: FieldDef[] = [
  { key: "price", aliases: ["last", "px"], label: "Price", head: "Last", help: "Latest price", format: "price" },
  { key: "day", aliases: ["chg", "change", "d1"], label: "Day change", head: "Day", help: "Change since the previous close, %", format: "pct" },
  { key: "week", aliases: ["w1", "1w"], label: "1-week return", head: "1W", help: "Price return over 7 days, %", format: "pct" },
  { key: "month", aliases: ["m1", "1m"], label: "1-month return", head: "1M", help: "Price return over 30 days, %", format: "pct" },
  { key: "ytd", aliases: [], label: "Year to date", head: "YTD", help: "Price return since the end of last year, %", format: "pct" },
  { key: "year", aliases: ["y1", "1y"], label: "1-year return", head: "1Y", help: "Price return over 365 days, %", format: "pct" },
  { key: "range", aliases: ["r52", "pos"], label: "52-week position", head: "52W", help: "0 at the 52-week low, 100 at the high", format: "number" },
  { key: "cap", aliases: ["mcap", "marketcap"], label: "Market cap", head: "Cap", help: "Market value in dollars: 10b, 500m, 2t", format: "compact" },
  { key: "pe", aliases: ["p/e"], label: "P/E", head: "P/E", help: "Price to trailing earnings", format: "number" },
  { key: "eps", aliases: [], label: "EPS", head: "EPS", help: "Trailing earnings per share", format: "price" },
  { key: "yield", aliases: ["dy", "dividend", "div"], label: "Dividend yield", head: "Yield", help: "Annual dividend as % of price", format: "plainPct" },
  { key: "beta", aliases: [], label: "Beta", head: "Beta", help: "Sensitivity to the market", format: "number" },
  { key: "margin", aliases: ["npm"], label: "Net margin", head: "Margin", help: "Net profit as % of revenue", format: "plainPct" },
  { key: "growth", aliases: ["rev", "revg"], label: "Revenue growth", head: "Growth", help: "Revenue change on the year, %", format: "pct" },
  { key: "volume", aliases: ["vol"], label: "Volume", head: "Volume", help: "Units traded today", format: "compact" },
  { key: "avgvol", aliases: ["adv"], label: "Average volume", head: "Avg vol", help: "20-day average volume", format: "compact" },
  { key: "sma50", aliases: ["ma50"], label: "50-day average", head: "SMA 50", help: "Compare with price: price>sma50", format: "price" },
  { key: "sma200", aliases: ["ma200"], label: "200-day average", head: "SMA 200", help: "Compare with price: price>sma200", format: "price" },
];

const lookup = new Map(FIELDS.flatMap((f) => [f.key, ...f.aliases].map((a) => [a, f] as const)));

export const findField = (name: string): FieldDef | undefined => lookup.get(name.toLowerCase());

export interface Preset {
  name: string;
  query: string;
  why: string;
}

export const PRESETS: Preset[] = [
  { name: "Large and rising", query: "cap>100b price>sma200 ytd>10 sort:ytd", why: "Big companies in a long-term uptrend" },
  { name: "Modest multiples", query: "pe<14 margin>10 cap>10b sort:pe", why: "Profitable, priced below the pack" },
  { name: "Steady payers", query: "yield>3.5 beta<0.8 cap>20b sort:-yield", why: "High yield, low market sensitivity" },
  { name: "Near the high", query: "range>95 cap>10b sort:-range", why: "Within reach of a 52-week high" },
  { name: "Washed out", query: "range<10 cap>10b sort:range", why: "Close to a 52-week low" },
  { name: "Growing fast", query: "growth>15 margin>15 sort:-growth", why: "Revenue and profit together" },
  { name: "Today's movers", query: "cap>20b day>2 sort:-day", why: "Large names up more than 2% today" },
  { name: "Crypto board", query: "type:crypto sort:-cap", why: "Every coin in the universe" },
];
