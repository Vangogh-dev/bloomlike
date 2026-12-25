/** Number and date formatting shared by server and client. */

const MINUS = "\u2212";
const DASH = "\u2013";

export function fmtPrice(v: number | null | undefined, digits?: number): string {
  if (v == null || !Number.isFinite(v)) return DASH;
  const a = Math.abs(v);
  const d = digits ?? priceDigits(a);
  return (v < 0 ? MINUS : "") + a.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** FX needs four decimals, cheap coins need more, everything else two. */
export function priceDigits(v: number): number {
  const a = Math.abs(v);
  return a >= 10 ? 2 : a >= 2 ? 2 : a >= 0.1 ? 4 : 5;
}

export function fmtSigned(v: number | null | undefined, digits = 2): string {
  if (v == null || !Number.isFinite(v)) return DASH;
  const s = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return +v.toFixed(digits) === 0 ? s : (v > 0 ? "+" : MINUS) + s;
}

export function fmtPct(v: number | null | undefined, digits = 2): string {
  return v == null || !Number.isFinite(v) ? DASH : `${fmtSigned(v, digits)}%`;
}

export function fmtPlainPct(v: number | null | undefined, digits = 1): string {
  return v == null || !Number.isFinite(v) ? DASH : `${v < 0 ? MINUS : ""}${Math.abs(v).toFixed(digits)}%`;
}

export function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v == null || !Number.isFinite(v)) return DASH;
  return (v < 0 ? MINUS : "") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtCompact(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return DASH;
  const a = Math.abs(v);
  const [div, unit] = a >= 1e12 ? [1e12, "T"] : a >= 1e9 ? [1e9, "B"] : a >= 1e6 ? [1e6, "M"] : a >= 1e3 ? [1e3, "K"] : [1, ""];
  const n = a / div;
  return `${v < 0 ? MINUS : ""}${n.toFixed(unit === "" ? 0 : n >= 100 ? 0 : n >= 10 ? 1 : 2)}${unit}`;
}

const ET = "America/New_York";
const timeEt = new Intl.DateTimeFormat("en-GB", { timeZone: ET, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayEt = new Intl.DateTimeFormat("en-GB", { timeZone: ET, day: "numeric", month: "short" });
const dayUtc = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
const dayYearUtc = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

export type DateIn = Date | string | number;

/** 14:05, New York. The whole terminal runs on one clock. */
export const fmtTime = (d: DateIn) => timeEt.format(new Date(d));
export const fmtDayEt = (d: DateIn) => dayEt.format(new Date(d));
export const fmtDay = (d: DateIn) => dayUtc.format(new Date(d));
export const fmtDate = (d: DateIn) => dayYearUtc.format(new Date(d));

/** "09:41" on the same New York day, "23 Dec 16:20" otherwise. */
export function fmtStamp(d: DateIn, now: DateIn): string {
  return fmtDayEt(d) === fmtDayEt(now) ? fmtTime(d) : `${fmtDayEt(d)} ${fmtTime(d)}`;
}

export function fmtAge(d: DateIn, now: DateIn): string {
  const s = Math.max(0, (new Date(now).getTime() - new Date(d).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86_400)} d ago`;
}

export const direction = (v: number | null | undefined): "up" | "down" | "flat" =>
  v == null || Math.abs(v) < 0.005 ? "flat" : v > 0 ? "up" : "down";

/** EURUSD → EUR/USD, BTC-USD → BTC. */
export function displaySymbol(symbol: string, assetClass?: string): string {
  if (assetClass === "FX") return `${symbol.slice(0, 3)}/${symbol.slice(3)}`;
  if (assetClass === "CRYPTO") return symbol.replace(/-USD$/, "");
  return symbol;
}
