import { addDays, etDate, etInstant, isTradingDay, sessionOn, weekday } from "../clock";
import type { AssetClass, BarData, Ref } from "../types";
import { anchorFor } from "./anchors";
import { hash, normal, uniform } from "./random";

/**
 * A made-up but coherent market. Every symbol shares the same market and sector
 * moves, so correlations, sector tables and "movers" hang together. Prices are a pure
 * function of (symbol, time): reload the page and the chart is the same chart.
 */

const EPOCH = "2020-01-02";
/** The date on which simulated prices equal their anchors. */
const ANCHOR_DATE = "2026-10-01";
const STEP = 5 * 60_000;

type Key = Pick<Ref, "symbol" | "assetClass" | "sector">;

const S_MARKET = hash("factor:market");
const S_CRYPTO = hash("factor:crypto");
const S_DOLLAR = hash("factor:dollar");

const dayNumber = (ymd: string) => Math.round(Date.parse(`${ymd}T00:00:00Z`) / 86_400_000);

/** Quiet and nervous spells, by month. */
const regime = (seed: number, d: number) => 0.7 + 0.75 * uniform(seed, Math.floor(d / 30), 9) ** 2;

const marketCache = new Map<number, number>();
function marketMove(d: number): number {
  let m = marketCache.get(d);
  if (m === undefined) marketCache.set(d, (m = 0.00042 + 0.0078 * regime(S_MARKET, d) * normal(S_MARKET, d)));
  return m;
}

function idioVol(key: Key): number {
  const u = uniform(hash(`vol:${key.symbol}`), 1);
  switch (key.assetClass) {
    case "STOCK": return 0.008 + 0.009 * u;
    case "ETF": return key.sector || ["TLT", "GLD"].includes(key.symbol) ? 0.004 : key.symbol === "USO" || key.symbol === "UNG" || key.symbol === "SLV" ? 0.017 : 0.0012;
    case "CRYPTO": return key.symbol === "BTC-USD" ? 0.004 : 0.015 + 0.012 * u;
    case "FX": return 0.0018;
  }
}

/** Everything about a symbol that does not change from day to day, worked out once. */
interface Traits {
  path: number;
  sector: number;
  tick: number;
  volume: number;
  own: number;
  results: number;
}

const traitCache = new Map<string, Traits>();

function traitsOf(key: Key): Traits {
  let t = traitCache.get(key.symbol);
  if (!t) {
    t = {
      path: hash(`path:${key.symbol}`), sector: hash(`sector:${key.sector}`), tick: hash(`tick:${key.symbol}`),
      volume: hash(`volume:${key.symbol}`), own: idioVol(key), results: hash(`results:${key.symbol}`) % 91,
    };
    traitCache.set(key.symbol, t);
  }
  return t;
}

/** Log return for one day. */
function dailyReturn(key: Key, beta: number, d: number): number {
  const t = traitsOf(key);
  const own = t.own * normal(t.path, d);
  switch (key.assetClass) {
    case "STOCK": {
      // Four times a year, results day.
      const results = d % 91 === t.results ? 0.036 * normal(t.path ^ 0x77, d) : 0;
      return beta * marketMove(d) + 0.0046 * normal(t.sector, d) + own + results;
    }
    case "ETF":
      return beta * marketMove(d) + (key.sector ? 0.0046 * normal(t.sector, d) + own * 0.3 : own);
    case "CRYPTO":
      return 0.0006 + 0.35 * marketMove(d) + 0.021 * regime(S_CRYPTO, d) * normal(S_CRYPTO, d) + own;
    case "FX": {
      const dollar = 0.0034 * normal(S_DOLLAR, d);
      const sign = key.symbol.startsWith("USD") ? 1 : key.symbol.endsWith("USD") ? -1 : 0;
      return sign * dollar + own;
    }
  }
}

export function tradesOn(assetClass: AssetClass, ymd: string): boolean {
  if (assetClass === "CRYPTO") return true;
  if (assetClass === "FX") return weekday(ymd) !== 0 && weekday(ymd) !== 6;
  return isTradingDay(ymd);
}

const hoursCache = new Map<string, { open: Date; close: Date }>();

/** Opening and closing instants of a trading day. */
export function hoursOn(assetClass: AssetClass, ymd: string): { open: Date; close: Date } {
  const id = `${assetClass === "ETF" ? "STOCK" : assetClass}:${ymd}`;
  let hours = hoursCache.get(id);
  if (!hours) hoursCache.set(id, (hours = computeHours(assetClass, ymd)));
  return hours;
}

function computeHours(assetClass: AssetClass, ymd: string): { open: Date; close: Date } {
  if (assetClass === "CRYPTO") {
    const open = new Date(`${ymd}T00:00:00Z`);
    return { open, close: new Date(open.getTime() + 86_400_000) };
  }
  if (assetClass === "FX") {
    const fix = new Date(`${ymd}T15:00:00Z`);
    return { open: fix, close: fix };
  }
  return sessionOn(ymd) ?? { open: etInstant(ymd, 9, 30), close: etInstant(ymd, 16, 0) };
}

interface Path {
  days: string[];
  closes: number[];
  index: Map<string, number>;
}

const paths = new Map<string, { until: string; path: Path }>();

const calendarCache = new Map<string, string[]>();

/** Trading days from EPOCH to `last`. Stocks and funds share one, and so on. */
function tradingDays(assetClass: AssetClass, last: string): string[] {
  const id = `${assetClass === "ETF" ? "STOCK" : assetClass}:${last}`;
  let days = calendarCache.get(id);
  if (!days) {
    days = [];
    for (let day = EPOCH; day <= last; day = addDays(day, 1)) if (tradesOn(assetClass, day)) days.push(day);
    if (calendarCache.size > 12) calendarCache.clear();
    calendarCache.set(id, days);
  }
  return days;
}

/** Daily closes from EPOCH to `until`, inclusive. */
function pathFor(key: Key, until: string): Path {
  const cached = paths.get(key.symbol);
  if (cached && cached.until === until) return cached.path;

  const { price, beta } = anchorFor(key);
  const days: string[] = [];
  const logs: number[] = [];
  let level = 0;
  let anchorLevel = 0;
  const last = until > ANCHOR_DATE ? until : ANCHOR_DATE;
  for (const day of tradingDays(key.assetClass, last)) {
    level += dailyReturn(key, beta, dayNumber(day));
    if (day <= ANCHOR_DATE) anchorLevel = level;
    if (day <= until) {
      days.push(day);
      logs.push(level);
    }
  }
  const path: Path = {
    days,
    closes: logs.map((l) => price * Math.exp(l - anchorLevel)),
    index: new Map(days.map((d, i) => [d, i])),
  };
  if (paths.size > 700) paths.clear();
  paths.set(key.symbol, { until, path });
  return path;
}

/** The day `now` belongs to for this asset class: today if trading has begun, else the last one. */
export function currentDay(assetClass: AssetClass, now: Date): string {
  let day = assetClass === "CRYPTO" || assetClass === "FX" ? now.toISOString().slice(0, 10) : etDate(now);
  while (!tradesOn(assetClass, day) || hoursOn(assetClass, day).open > now) day = addDays(day, -1);
  return day;
}

/** Prices at each five-minute mark, from open to close inclusive. */
function intraday(key: Key, i: number, path: Path): number[] {
  const day = path.days[i];
  const { open, close } = hoursOn(key.assetClass, day);
  const n = Math.max(1, Math.round((close.getTime() - open.getTime()) / STEP));
  const d = dayNumber(day);
  const seed = traitsOf(key).tick;
  const prev = path.closes[i - 1] ?? path.closes[i];
  const vol = Math.max(0.0015, traitsOf(key).own * 1.1 + (key.assetClass === "CRYPTO" ? 0.012 : 0.003));

  const start = Math.log(prev) + (key.assetClass === "CRYPTO" ? 0 : 0.3 * Math.log(path.closes[i] / prev) + 0.3 * vol * normal(seed, d, 999));
  const end = Math.log(path.closes[i]);
  const walk = [0];
  for (let k = 1; k <= n; k++) walk.push(walk[k - 1] + normal(seed, d, k));
  // Pin the walk to the day's close, so every resolution agrees with the daily chart.
  return walk.map((w, k) => {
    const t = k / n;
    return Math.exp(start + (end - start) * t + (vol / Math.sqrt(n)) * (w - t * walk[n]));
  });
}

function averageVolume(key: Key): number {
  const { price, marketCap } = anchorFor(key);
  if (!marketCap || key.assetClass === "FX") return 0;
  const turnover = key.assetClass === "ETF" ? 0.02 : key.assetClass === "CRYPTO" ? 0.012 : 0.0035 + 0.004 * uniform(hash(`turn:${key.symbol}`), 1);
  return (marketCap / price) * turnover;
}

function dayVolume(key: Key, i: number, path: Path): number {
  const seed = traitsOf(key).volume;
  const move = Math.abs(path.closes[i] / (path.closes[i - 1] ?? path.closes[i]) - 1);
  return averageVolume(key) * Math.exp(0.24 * normal(seed, dayNumber(path.days[i]))) * (1 + 14 * move);
}

/** More trading at the open and close than at lunch. */
const smile = (t: number) => 0.6 + 2.4 * (t - 0.5) ** 2 * 2;

export function dailyBars(key: Key, from: Date, now: Date): BarData[] {
  const today = currentDay(key.assetClass, now);
  const path = pathFor(key, today);
  const fromDay = from.toISOString().slice(0, 10);
  const bars: BarData[] = [];
  let i = path.days.findIndex((d) => d >= fromDay);
  if (i < 0) return bars;
  for (; i < path.days.length; i++) {
    const day = path.days[i];
    const ts = new Date(`${day}T00:00:00Z`);
    if (key.assetClass === "FX") {
      const c = path.closes[i];
      bars.push({ ts, open: c, high: c, low: c, close: c, volume: 0 });
      continue;
    }
    let marks = intraday(key, i, path);
    let volume = dayVolume(key, i, path);
    if (day === today) {
      const { open, close } = hoursOn(key.assetClass, day);
      const t = Math.min(1, (now.getTime() - open.getTime()) / (close.getTime() - open.getTime()));
      if (t < 1) {
        const upTo = t * (marks.length - 1);
        marks = [...marks.slice(0, Math.floor(upTo) + 1), interpolate(marks, upTo)];
        volume *= t;
      }
    }
    bars.push({
      ts,
      open: marks[0],
      high: Math.max(...marks),
      low: Math.min(...marks),
      close: marks[marks.length - 1],
      volume: Math.round(volume),
    });
  }
  return bars;
}

function interpolate(marks: number[], at: number): number {
  const k = Math.min(marks.length - 2, Math.floor(at));
  return k < 0 ? marks[0] : marks[k] + (marks[k + 1] - marks[k]) * Math.min(1, at - k);
}

export function intradayBars(key: Key, minutes: 5 | 15, from: Date, now: Date): BarData[] {
  if (key.assetClass === "FX") return [];
  const today = currentDay(key.assetClass, now);
  const path = pathFor(key, today);
  const group = minutes / 5;
  const bars: BarData[] = [];
  for (let i = path.days.length - 1; i > 0; i--) {
    const { open, close } = hoursOn(key.assetClass, path.days[i]);
    if (close <= from) break;
    const marks = intraday(key, i, path);
    const n = marks.length - 1;
    const total = dayVolume(key, i, path);
    const dayBars: BarData[] = [];
    for (let k = 0; k < n; k += group) {
      const ts = new Date(open.getTime() + k * STEP);
      if (ts > now) break;
      if (ts < from) continue;
      const elapsed = (now.getTime() - open.getTime()) / STEP;
      const end = Math.min(k + group, n, elapsed);
      const points = marks.slice(k, Math.floor(end) + 1);
      points.push(interpolate(marks, end));
      const wiggle = 0.0004 * uniform(hash(key.symbol), k, i);
      dayBars.push({
        ts,
        open: points[0],
        high: Math.max(...points) * (1 + wiggle),
        low: Math.min(...points) * (1 - wiggle),
        close: points[points.length - 1],
        volume: Math.round((total / n) * (end - k) * smile(k / n) * Math.exp(0.45 * normal(traitsOf(key).volume, i, k))),
      });
    }
    bars.unshift(...dayBars);
  }
  return bars;
}

export interface SimQuote {
  day: string;
  price: number;
  previousClose: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  asOf: Date;
}

export function quoteAt(key: Key, now: Date): SimQuote {
  const day = currentDay(key.assetClass, now);
  const path = pathFor(key, day);
  const i = path.days.length - 1;
  const previousClose = path.closes[i - 1];
  const { close } = hoursOn(key.assetClass, day);
  if (key.assetClass === "FX") {
    const price = path.closes[i];
    return { day, price, previousClose, open: price, high: price, low: price, volume: 0, asOf: close };
  }
  const [bar] = dailyBars(key, new Date(`${day}T00:00:00Z`), now);
  const live = now < close;
  // A little jitter so prices tick between five-minute marks.
  const tick = live ? 1 + 0.00025 * normal(hash(`jitter:${key.symbol}`), Math.floor(now.getTime() / 4000)) : 1;
  const price = bar.close * tick;
  return {
    day,
    price,
    previousClose,
    open: bar.open,
    high: Math.max(bar.high, price),
    low: Math.min(bar.low, price),
    volume: bar.volume,
    asOf: live ? now : close,
  };
}
