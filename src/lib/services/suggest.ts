import "server-only";
import { describe, FUNCTIONS, INSTRUMENT_VERBS, matchVerb, parseCommand, type Parsed } from "../command/parse";
import { db } from "../db";
import { displaySymbol } from "../format";
import { demoOnly } from "../market/router";
import { RANGES } from "../ranges";
import { findField, FIELDS, PRESETS } from "../screen/fields";
import { parseWithTickers } from "./commands";
import { findStored, searchInstruments } from "./instruments";

export interface Suggestion {
  /** The whole command line if this is chosen. */
  fill: string;
  label: string;
  detail: string;
  kind: "ticker" | "function" | "argument" | "recent";
  /** False when choosing it should leave the cursor in place for more typing. */
  run: boolean;
}

export interface SuggestResult {
  /** What pressing Enter now would do, or why it would not work. */
  reading: { ok: boolean; text: string } | null;
  suggestions: Suggestion[];
}

const LIMIT = 8;

export async function suggest(userId: string, input: string): Promise<SuggestResult> {
  const text = input.replace(/^\s+/, "");
  if (!text.trim()) return { reading: null, suggestions: await recent(userId) };

  const parsed = await parseWithTickers(text);
  const reading = await readingOf(parsed);
  const typing = !/\s$/.test(text);
  const words = text.trim().split(/\s+/);
  const last = typing ? words[words.length - 1] : "";
  const head = typing ? text.slice(0, text.length - last.length) : text;

  if (words.length === 1 && typing) {
    const [instruments, functions] = [await searchInstruments(last, 7), functionHits(last)];
    const tickers = instruments.map((i): Suggestion => ({
      fill: displaySymbol(i.symbol, i.assetClass), label: displaySymbol(i.symbol, i.assetClass), detail: i.name, kind: "ticker", run: true,
    }));
    const exactFunction = functions.find((f) => f.label === last.toLowerCase());
    // When Enter would run a function, show that first.
    const first = parsed.ok && parsed.command.kind !== "instrument";
    const suggestions = exactFunction || first ? [...functions, ...tickers] : [...tickers, ...functions];
    return { reading, suggestions: suggestions.slice(0, LIMIT) };
  }

  const fn = matchVerb(FUNCTIONS, words[0], 2);
  const list = await argumentHits(userId, fn?.name, words, head, last);
  return { reading, suggestions: list.slice(0, LIMIT) };
}

/**
 * Says what Enter would do, with tickers looked up the way running it would: "nvidia" reads
 * as NVDA, and a half-typed ticker is called out instead of being repeated back.
 */
async function readingOf(parsed: Parsed): Promise<SuggestResult["reading"]> {
  if (!parsed.ok) return { ok: false, text: parsed.message };
  const c = parsed.command;
  const tokens = c.kind === "instrument" ? [c.symbol, ...(c.vs ?? [])] : c.kind === "add" || c.kind === "remove" ? c.symbols : [];
  const found = await Promise.all(tokens.map((t) => findStored(t)));
  const missing = tokens.filter((_, i) => !found[i]);
  if (missing.length) {
    // With a live source, running the command also asks the provider.
    return { ok: false, text: demoOnly() ? `Nothing matches "${missing[0]}" yet` : `"${missing[0]}" is not stored yet. Enter looks it up` };
  }
  const names = found.map((i) => displaySymbol(i!.symbol, i!.assetClass));
  if (c.kind === "instrument") return { ok: true, text: describe({ ...c, symbol: names[0], vs: c.vs && names.slice(1) }) };
  if (c.kind === "add" || c.kind === "remove") return { ok: true, text: describe({ ...c, symbols: names }) };
  return { ok: true, text: describe(c) };
}

const functionHits = (word: string): Suggestion[] =>
  FUNCTIONS.filter((f) => f.name.startsWith(word.toLowerCase()) || f.aliases.some((a) => a.startsWith(word.toLowerCase()))).map((f) => ({
    fill: f.name, label: f.name, detail: f.summary, kind: "function", run: !["theme", "chart"].includes(f.name),
  }));

async function recent(userId: string): Promise<Suggestion[]> {
  const rows = await db.commandLog.findMany({ where: { userId, ok: true }, orderBy: { createdAt: "desc" }, take: 40, select: { input: true } });
  return [...new Set(rows.map((r) => r.input))].flatMap((input): Suggestion[] => {
    const parsed = parseCommand(input, (w) => /^[A-Z0-9./-]+$/.test(w));
    // Leaving and deleting are not things to repeat with one key.
    if (!parsed.ok || ["signout", "listDelete", "screenDelete"].includes(parsed.command.kind)) return [];
    return [{ fill: input, label: input, detail: describe(parsed.command), kind: "recent", run: true }];
  }).slice(0, 6);
}

const arg = (head: string, value: string, detail: string, run = true): Suggestion => ({ fill: head + value, label: value, detail, kind: "argument", run });

async function tickerHits(head: string, last: string): Promise<Suggestion[]> {
  if (!last) return [];
  return (await searchInstruments(last, 6)).map((i) => ({ ...arg(head, displaySymbol(i.symbol, i.assetClass), i.name), kind: "ticker" as const }));
}

async function argumentHits(userId: string, fn: string | undefined, words: string[], head: string, last: string): Promise<Suggestion[]> {
  const starts = (s: string) => s.toLowerCase().startsWith(last.toLowerCase());

  if (fn === "screen") {
    const field = /^([a-z0-9]+)(<=|>=|<|>|=)$/i.exec(last);
    if (field) {
      const f = findField(field[1]);
      return f ? [arg("", "", `${f.label}: ${f.help}`, false)].map((s) => ({ ...s, fill: head + last, label: last })) : [];
    }
    const saved = words.length <= 2 ? await db.screen.findMany({ where: { userId, name: { startsWith: last, mode: "insensitive" } }, take: 3 }) : [];
    return [
      ...saved.map((s) => arg(head, s.name, `Saved: ${s.query}`)),
      ...FIELDS.filter((f) => starts(f.key)).map((f) => arg(head, `${f.key}>`, f.help, false)),
      ...["sector:", "type:", "sort:"].filter(starts).map((k) => arg(head, k, { "sector:": "energy, tech, utilities…", "type:": "stock, etf, crypto, fx, any", "sort:": "Any field, such as sort:-cap" }[k]!, false)),
      ...(words.length <= 1 || !last ? PRESETS.slice(0, 3).map((p) => arg(head, p.query, p.name)) : []),
    ];
  }
  if (fn === "watch") {
    if (words.length === 1 || (words.length === 2 && last)) {
      const lists = await db.watchlist.findMany({ where: { userId, name: { startsWith: last, mode: "insensitive" } }, orderBy: { position: "asc" }, take: 5 });
      return [
        ...lists.map((l) => arg(head, l.name, "Open this list")),
        ...([["add", "Add tickers"], ["remove", "Remove tickers"], ["new", "Create a list"], ["rename", "Rename a list"], ["delete", "Delete a list"]] as const)
          .filter(([v]) => starts(v)).map(([v, d]) => arg(head, v, d, false)),
      ];
    }
    if (/^(add|remove|rm|drop|\+)$/i.test(words[1])) return tickerHits(head, last);
    return [];
  }
  if (fn === "theme") return [["day", "Light"], ["night", "Dark"], ["system", "Follow the device"]].filter(([v]) => starts(v)).map(([v, d]) => arg(head, v, d));
  if (fn === "chart") return tickerHits(head, last);
  if (fn) return [];

  // After a ticker: verbs first, then chart arguments.
  const verb = words[1] ? matchVerb(INSTRUMENT_VERBS, words[1]) : null;
  if (words.length === 1 || (words.length === 2 && last)) {
    return INSTRUMENT_VERBS.filter((v) => v.name !== "overview" && starts(v.name)).map((v) => arg(head, v.name, v.summary));
  }
  if (verb?.name === "chart" || !verb) {
    const comparing = words.some((w) => w.toLowerCase() === "vs");
    if (comparing && last && last.toLowerCase() !== "vs") return tickerHits(head, last);
    return [
      ...RANGES.filter(starts).map((r) => arg(head, r.toLowerCase(), "Range")),
      ...["vs"].filter(starts).map((v) => arg(head, v, "Compare with another ticker", false)),
      ...["candles", "average", "table"].filter(starts).map((v) => arg(head, v, { candles: "Open, high, low, close", average: "50 and 200-day averages", table: "The numbers" }[v]!)),
    ];
  }
  return [];
}
