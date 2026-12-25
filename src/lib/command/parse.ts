import { isRange, MAX_COMPARE, STYLES, type ChartStyle, type RangeKey } from "../ranges";

/**
 * The command language. Plain words, two shapes:
 *
 *   <ticker> [verb] [arguments]      AAPL chart 1y vs MSFT
 *   <function> [arguments]           screen pe<15 yield>3
 *
 * This file is pure: it knows the grammar, not which tickers exist.
 */

export type InstrumentView = "overview" | "chart" | "news" | "filings";

export type Command =
  | { kind: "instrument"; symbol: string; view: InstrumentView; range?: RangeKey; style?: ChartStyle; vs?: string[]; average?: boolean }
  | { kind: "add"; symbols: string[]; list?: string }
  | { kind: "remove"; symbols: string[]; list?: string }
  | { kind: "watch"; list?: string }
  | { kind: "listNew"; name: string }
  | { kind: "listDelete"; name: string }
  | { kind: "listRename"; from: string; to: string }
  | { kind: "market" }
  | { kind: "news"; query: string }
  | { kind: "screen"; query: string }
  | { kind: "screenSave"; query: string; name: string }
  | { kind: "screenDelete"; name: string }
  | { kind: "theme"; theme: "SYSTEM" | "DAY" | "NIGHT" }
  | { kind: "page"; page: "usage" | "help" | "settings" }
  | { kind: "signout" };

export type Parsed = { ok: true; command: Command } | { ok: false; message: string; hint?: string };

export interface Verb {
  name: string;
  aliases: string[];
  summary: string;
  usage: string;
}

/** Functions that stand on their own. */
export const FUNCTIONS: Verb[] = [
  { name: "market", aliases: ["board"], summary: "Benchmarks, sectors, movers and headlines", usage: "market" },
  { name: "watch", aliases: ["watchlist", "list", "lists"], summary: "Open or edit a watchlist", usage: "watch add NVDA to Chips" },
  { name: "screen", aliases: ["screener", "find", "filter"], summary: "Filter the universe", usage: "screen pe<15 yield>3" },
  { name: "news", aliases: ["headlines", "wire"], summary: "Read headlines", usage: "news energy" },
  { name: "chart", aliases: ["plot"], summary: "Chart one or more instruments", usage: "chart AAPL MSFT 1y" },
  { name: "usage", aliases: ["budget", "cost", "costs"], summary: "Data budgets and sources", usage: "usage" },
  { name: "theme", aliases: [], summary: "Switch between day and night", usage: "theme night" },
  { name: "settings", aliases: ["preferences", "account"], summary: "Preferences and account", usage: "settings" },
  { name: "help", aliases: ["?", "keys", "commands"], summary: "Every command and key", usage: "help" },
  { name: "signout", aliases: ["logout", "exit", "quit"], summary: "Leave the desk", usage: "signout" },
];

/** What can follow a ticker. */
export const INSTRUMENT_VERBS: Verb[] = [
  { name: "chart", aliases: ["graph", "plot"], summary: "Full chart; add a range, candles, or vs another ticker", usage: "AAPL chart 1y vs MSFT" },
  { name: "news", aliases: ["headlines"], summary: "Headlines about this instrument", usage: "AAPL news" },
  { name: "filings", aliases: ["sec"], summary: "Regulatory filings", usage: "AAPL filings" },
  { name: "watch", aliases: ["add", "+"], summary: "Add to your watchlist", usage: "AAPL watch" },
  { name: "unwatch", aliases: ["remove", "drop"], summary: "Take off your watchlist", usage: "AAPL unwatch" },
  { name: "overview", aliases: ["quote", "about"], summary: "Quote, statistics and peers", usage: "AAPL" },
];

/** Finds a verb by exact name, alias, or a prefix that only one verb has. */
export function matchVerb(verbs: Verb[], token: string, minPrefix = 1): Verb | null {
  const t = token.toLowerCase();
  const exact = verbs.find((v) => v.name === t || v.aliases.includes(t));
  if (exact) return exact;
  if (t.length < minPrefix) return null;
  const hits = verbs.filter((v) => v.name.startsWith(t));
  return hits.length === 1 ? hits[0] : null;
}

const fail = (message: string, hint?: string): Parsed => ({ ok: false, message, hint });
const done = (command: Command): Parsed => ({ ok: true, command });

const words = (s: string) => s.split(/[\s,]+/).filter(Boolean);
const unquote = (s: string) => s.replace(/^["']|["']$/g, "").trim();

/**
 * @param isTicker tells the parser whether a first word is a known symbol. A full function
 * name always wins, a known ticker beats an abbreviation, and `$NEWS` forces a ticker.
 */
export function parseCommand(input: string, isTicker: (word: string) => boolean = () => false): Parsed {
  const text = input.trim().replace(/\s+/g, " ");
  if (!text) return fail("Type a ticker or a command.", "help");
  const [first, ...restWords] = text.split(" ");
  const rest = restWords.join(" ");

  if (!first.startsWith("$")) {
    const full = FUNCTIONS.find((v) => v.name === first.toLowerCase() || v.aliases.includes(first.toLowerCase()));
    if (full) return parseFunction(full.name, rest);
    if (!isTicker(first)) {
      const abbreviated = matchVerb(FUNCTIONS, first, 2);
      // "ma" could be "market", but "ma chart" is about Mastercard.
      if (abbreviated && !(restWords[0] && matchVerb(INSTRUMENT_VERBS, restWords[0]))) return parseFunction(abbreviated.name, rest);
    }
  }
  return parseInstrument(first.replace(/^\$/, ""), restWords);
}

function parseInstrument(symbol: string, args: string[]): Parsed {
  const sym = symbol.toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.\-/]{0,14}$/.test(sym)) return fail(`"${symbol}" is not a ticker or a command.`, "help");
  if (!args.length) return done({ kind: "instrument", symbol: sym, view: "overview" });

  // "AAPL 1y", "AAPL vs MSFT" and "AAPL candles" clearly mean the chart.
  const lead = args[0].toLowerCase();
  const verb = matchVerb(INSTRUMENT_VERBS, lead);
  if (!verb && (isRange(lead.toUpperCase()) || lead === "vs" || matchStyle(lead))) return parseChart(sym, args);
  // Company names have spaces: "home depot" is a search, not a verb.
  if (!verb) return done({ kind: "instrument", symbol: [symbol, ...args].join(" "), view: "overview" });

  switch (verb.name) {
    case "chart": return parseChart(sym, args.slice(1));
    case "news": return done({ kind: "instrument", symbol: sym, view: "news" });
    case "filings": return done({ kind: "instrument", symbol: sym, view: "filings" });
    case "watch": return done({ kind: "add", symbols: [sym], list: listAfter(args.slice(1)) });
    case "unwatch": return done({ kind: "remove", symbols: [sym], list: listAfter(args.slice(1)) });
    default: return done({ kind: "instrument", symbol: sym, view: "overview" });
  }
}

/** Splits `NVDA AMD to "Paris and New York"` at the last to/from/in outside quotes. */
const LIST_TAIL = /^(.*?)\s+(?:to|from|in)\s+("[^"]+"|.+)$/i;

const listAfter = (args: string[]): string | undefined =>
  unquote((/^(?:to|from|in)$/i.test(args[0] ?? "") ? args.slice(1) : args).join(" ")) || undefined;

function matchStyle(word: string): ChartStyle | null {
  const w = word.toLowerCase();
  if (w === "candle" || w === "ohlc") return "candles";
  return w.length >= 3 ? (STYLES.find((s) => s.startsWith(w)) ?? null) : null;
}

function parseChart(symbol: string, args: string[]): Parsed {
  const cmd: Extract<Command, { kind: "instrument" }> = { kind: "instrument", symbol, view: "chart" };
  const vs: string[] = [];
  let comparing = false;
  for (const raw of args.flatMap(words)) {
    const up = raw.toUpperCase();
    const style = matchStyle(raw);
    if (up === "VS" || up === "AND" || up === "WITH") comparing = true;
    else if (isRange(up)) cmd.range = up;
    else if (up === "MAX") cmd.range = "5Y";
    else if (style) cmd.style = style;
    else if (up === "SMA" || up === "AVG" || up === "AVERAGE" || up === "AVERAGES") cmd.average = true;
    else if (/^\$?[A-Z0-9][A-Z0-9.\-/]{0,14}$/.test(up) && !/^\d+[A-Z]$/.test(up)) {
      comparing = true;
      vs.push(up.replace(/^\$/, ""));
    } else return fail(`"${raw}" is not a range. Use 1d, 5d, 1m, 3m, 6m, ytd, 1y or 5y.`);
  }
  if (comparing && !vs.length) return fail("Name something to compare with.", `${symbol} chart vs MSFT`);
  if (vs.length > MAX_COMPARE) return fail(`A chart holds up to ${MAX_COMPARE} comparisons.`);
  if (vs.length) cmd.vs = [...new Set(vs)].filter((s) => s !== symbol);
  return done(cmd);
}

function parseFunction(name: string, rest: string): Parsed {
  switch (name) {
    case "market": return done({ kind: "market" });
    case "news": return done({ kind: "news", query: rest });
    case "usage": case "help": case "settings": return done({ kind: "page", page: name });
    case "signout": return done({ kind: "signout" });
    case "chart": {
      const [symbol, ...args] = words(rest).filter((w) => w.toLowerCase() !== "vs");
      return symbol ? parseChart(symbol.toUpperCase().replace(/^\$/, ""), args) : fail("Name a ticker to chart.", "chart AAPL 1y");
    }
    case "theme": {
      const t = rest.toLowerCase();
      if (["day", "light"].includes(t)) return done({ kind: "theme", theme: "DAY" });
      if (["night", "dark"].includes(t)) return done({ kind: "theme", theme: "NIGHT" });
      if (["system", "auto"].includes(t)) return done({ kind: "theme", theme: "SYSTEM" });
      return fail("Choose day, night or system.", "theme night");
    }
    case "screen": {
      const save = /^(.*?)\s*\bsave(?:\s+as)?\s+(.+)$/i.exec(rest);
      if (save) return done({ kind: "screenSave", query: save[1].trim(), name: unquote(save[2]) });
      const del = /^delete\s+(.+)$/i.exec(rest);
      if (del) return done({ kind: "screenDelete", name: unquote(del[1]) });
      return done({ kind: "screen", query: rest });
    }
    case "watch": return parseWatch(rest);
  }
  return fail("That command is not wired up.");
}

function parseWatch(rest: string): Parsed {
  if (!rest) return done({ kind: "watch" });
  const [verb, ...args] = rest.split(" ");
  const tail = args.join(" ");
  switch (verb.toLowerCase()) {
    case "add": case "+": case "remove": case "rm": case "drop": {
      const adding = verb === "+" || verb.toLowerCase() === "add";
      const split = LIST_TAIL.exec(tail);
      const symbols = words(split?.[1] ?? tail).map((s) => s.toUpperCase().replace(/^\$/, ""));
      if (!symbols.length) return fail(`Name at least one ticker to ${adding ? "add" : "remove"}.`, `watch ${adding ? "add" : "remove"} NVDA`);
      if (symbols.length > 25) return fail("Up to 25 tickers at a time.");
      const list = split?.[2] ? unquote(split[2]) : undefined;
      return done({ kind: adding ? "add" : "remove", symbols, list });
    }
    case "new": case "create":
      return tail ? done({ kind: "listNew", name: unquote(tail) }) : fail("Give the list a name.", "watch new Energy");
    case "delete":
      return tail ? done({ kind: "listDelete", name: unquote(tail) }) : fail("Which list?", "watch delete Energy");
    case "rename": {
      const m = /^("[^"]+"|.+?)\s+to\s+(.+)$/i.exec(tail);
      return m ? done({ kind: "listRename", from: unquote(m[1]), to: unquote(m[2]) }) : fail("Say both names.", "watch rename Tech to Chips");
    }
  }
  return done({ kind: "watch", list: unquote(rest) });
}

/** What Enter will do, in one line. Shown while typing. */
export function describe(c: Command): string {
  switch (c.kind) {
    case "instrument": {
      if (c.view === "overview") return `Open ${c.symbol}`;
      if (c.view !== "chart") return `Read ${c.symbol} ${c.view}`;
      const bits = [c.range, c.style, c.average ? "with averages" : null].filter(Boolean).join(", ");
      return `Chart ${c.symbol}${c.vs?.length ? ` against ${c.vs.join(", ")}` : ""}${bits ? `, ${bits}` : ""}`;
    }
    case "add": return `Add ${c.symbols.join(", ")} to ${c.list ?? "your open watchlist"}`;
    case "remove": return `Remove ${c.symbols.join(", ")} from ${c.list ?? "your open watchlist"}`;
    case "watch": return c.list ? `Open the watchlist "${c.list}"` : "Open your watchlist";
    case "listNew": return `Create the watchlist "${c.name}"`;
    case "listDelete": return `Delete the watchlist "${c.name}"`;
    case "listRename": return `Rename "${c.from}" to "${c.to}"`;
    case "market": return "Open the market board";
    case "news": return c.query ? `Headlines matching "${c.query}"` : "Open the news feed";
    case "screen": return c.query ? `Screen for ${c.query}` : "Open the screener";
    case "screenSave": return `Save this screen as "${c.name}"`;
    case "screenDelete": return `Delete the screen "${c.name}"`;
    case "theme": return `Switch to the ${c.theme.toLowerCase()} theme`;
    case "page": return { usage: "Show data budgets", help: "Show every command and key", settings: "Open settings" }[c.page];
    case "signout": return "Sign out";
  }
}

export function instrumentHref(c: Extract<Command, { kind: "instrument" }>, symbol = c.symbol, vs = c.vs): string {
  const base = `/i/${encodeURIComponent(symbol)}`;
  if (c.view === "overview") return base;
  if (c.view === "news") return `${base}/news`;
  if (c.view === "filings") return `${base}/news?topic=filings`;
  const q = new URLSearchParams();
  if (c.range) q.set("range", c.range);
  if (c.style) q.set("style", c.style);
  if (c.average) q.set("avg", "1");
  if (vs?.length) q.set("vs", vs.join(","));
  const s = q.toString();
  return `${base}/chart${s ? `?${s}` : ""}`;
}
