import { displaySymbol, fmtPrice } from "../format";
import { hoursOn } from "./sim/path";
import { hash, uniform } from "./sim/random";
import type { BarData, NewsData, Ref, Topic } from "./types";

/**
 * The house wire: short market notes written from stored daily bars. It costs no API
 * calls, always matches the chart beside it, and states nothing beyond the numbers. With
 * live bars the notes are real; with simulated bars they carry the same SIM label.
 */

const PUBLISHER = "Vernier wire";
const MIN = 60_000;
const pct = (v: number) => `${Math.abs(v * 100).toFixed(1)}%`;
/** Sessions that must pass before another record on the same side is news again. */
const RECORD_GAP = 15;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);

export function shortName(name: string): string {
  return name
    .replace(/ \((ADR|NY shares|The|Class [A-C])\)$/i, "")
    .replace(/,? (Inc\.?|Corporation|Corp\.?|Company|Co\.|plc|& Co\.)$/i, "");
}

interface Options {
  source: string;
  since: Date;
  now: Date;
  /** Writes quieter notes too, for a page about one instrument. */
  detailed: boolean;
}

export function writeNotes(ref: Ref, bars: BarData[], { source, since, now, detailed }: Options): NewsData[] {
  const items: NewsData[] = [];
  const label = displaySymbol(ref.symbol, ref.assetClass);
  const name = shortName(ref.name);
  let streak = 0;

  for (let i = 1; i < bars.length; i++) {
    const bar = bars[i];
    const ret = bar.close / bars[i - 1].close - 1;
    streak = Math.sign(ret) === Math.sign(streak) ? streak + Math.sign(ret) : Math.sign(ret);
    if (i < 200 || bar.ts.getTime() < since.getTime() - 86_400_000) continue;

    const day = bar.ts.toISOString().slice(0, 10);
    const { close } = hoursOn(ref.assetClass, day);
    if (close > now) continue;

    const year = bars.slice(Math.max(0, i - 251), i);
    const spread = uniform(hash(ref.symbol + day), 1);
    // Real notes carry the time the price was set. Simulated ones are spread out like a feed.
    const at = source === "sim" ? new Date(close.getTime() + (2 + Math.floor(spread * 45)) * MIN) : close;
    const price = fmtPrice(bar.close);
    const dir = ret >= 0 ? "higher" : "lower";
    const usual = mean(bars.slice(i - 20, i).map((b) => b.volume));
    const volume = usual > 0 && bar.volume > 0 ? `Volume was ${(bar.volume / usual).toFixed(1)}× its 20-day average.` : "";
    const run = Math.abs(streak) >= 3 ? `That makes ${Math.abs(streak)} ${streak > 0 ? "gains" : "declines"} in a row.` : "";

    const push = (id: string, topic: Topic, headline: string, ...sentences: string[]) => {
      if (at < since || at > now) return;
      items.push({
        externalId: `wire:${source}:${ref.symbol}:${day}:${id}`,
        headline, summary: sentences.filter(Boolean).join(" "),
        publisher: PUBLISHER, url: null, topic, publishedAt: at, symbols: [ref.symbol],
      });
    };

    if (ref.symbol === "SPY") {
      push("day", "market", `US large caps close ${pct(ret)} ${dir}, SPY at ${price}`, volume, run);
      continue;
    }
    if (ref.assetClass === "CRYPTO") {
      if (detailed || Math.abs(ret) > 0.022 || ref.symbol === "BTC-USD") {
        push("day", "crypto", `${name} ends the UTC day ${pct(ret)} ${dir} at $${price}`, volume, run);
      }
      continue;
    }
    if (ref.assetClass === "FX") {
      if (Math.abs(ret) > (detailed ? 0.0015 : 0.0035)) {
        push("day", "fx", `${label} fixes ${pct(ret)} ${dir} at ${price}`, "Daily reference rate against the previous fix.", run);
      }
      continue;
    }

    const closes = year.map((b) => b.close);
    const high = Math.max(...closes);
    const low = Math.min(...closes);
    // A stock climbing for a month sets a record most days; only the first is worth a headline.
    const isHigh = bar.close > high && closes.length - closes.indexOf(high) > RECORD_GAP;
    const isLow = bar.close < low && closes.length - closes.indexOf(low) > RECORD_GAP;
    const sma = mean(bars.slice(i - 49, i + 1).map((b) => b.close));
    const smaBefore = mean(bars.slice(i - 50, i).map((b) => b.close));
    const crossed =
      bar.close > sma && bars[i - 1].close <= smaBefore ? "above" : bar.close < sma && bars[i - 1].close >= smaBefore ? "below" : null;

    if (isHigh || isLow) {
      push("range", "stocks", `${name} closes at a 52-week ${isHigh ? "high" : "low"} of $${price}`, `The day's move was ${pct(ret)} ${dir}.`, volume, run);
    } else if (Math.abs(ret) > (ref.assetClass === "ETF" ? 0.016 : 0.031)) {
      push("move", "stocks", `${name} ends ${pct(ret)} ${dir} at $${price}`, volume, run);
    } else if (crossed && ref.assetClass === "STOCK" && (detailed || spread < 0.45)) {
      push("average", "stocks", `${name} closes ${crossed} its 50-day average`, `Last price $${price}, ${pct(ret)} ${dir} on the day.`, volume);
    } else if (detailed && bar.ts.getUTCDay() === 5) {
      push("week", "stocks", `${name} finishes the week at $${price}`, `Friday's session closed ${pct(ret)} ${dir}.`, volume);
    }
  }
  return items;
}

/** One line a day comparing the sector funds. */
export function writeSectorNotes(funds: { ref: Ref; bars: BarData[] }[], { source, since, now }: Omit<Options, "detailed">): NewsData[] {
  const byDay = new Map<string, { sector: string; symbol: string; ret: number }[]>();
  for (const { ref, bars } of funds) {
    for (let i = Math.max(1, bars.length - 30); i < bars.length; i++) {
      const day = bars[i].ts.toISOString().slice(0, 10);
      const row = { sector: ref.sector ?? ref.name, symbol: ref.symbol, ret: bars[i].close / bars[i - 1].close - 1 };
      byDay.set(day, [...(byDay.get(day) ?? []), row]);
    }
  }
  const move = (r: number) => (Math.abs(r) < 0.0005 ? "flat" : `${r > 0 ? "up" : "down"} ${pct(r)}`);
  return [...byDay].flatMap(([day, rows]) => {
    const at = new Date(hoursOn("STOCK", day).close.getTime() + (source === "sim" ? 9 * MIN : 0));
    if (rows.length < 6 || at > now || at < since) return [];
    rows.sort((a, b) => b.ret - a.ret);
    const top = rows[0];
    const bottom = rows[rows.length - 1];
    return [{
      externalId: `wire:${source}:sectors:${day}`,
      headline:
        top.ret < 0
          ? `Every sector falls: ${bottom.sector} is weakest, ${move(bottom.ret)}; ${top.sector} holds up best, ${move(top.ret)}`
          : `${top.sector} leads the sectors, ${move(top.ret)}; ${bottom.sector} trails, ${move(bottom.ret)}`,
      summary: `${rows.filter((r) => r.ret > 0).length} of ${rows.length} sector funds finished higher.`,
      publisher: PUBLISHER, url: null, topic: "sectors" as const, publishedAt: at, symbols: [top.symbol, bottom.symbol],
    }];
  });
}
