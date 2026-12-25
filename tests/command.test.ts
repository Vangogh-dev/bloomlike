import { describe, expect, it } from "vitest";
import { describe as say, instrumentHref, parseCommand, type Command } from "@/lib/command/parse";

const known = new Set(["AAPL", "MA", "NEWS", "F", "BTC", "SCR"]);
const read = (s: string) => parseCommand(s, (w) => known.has(w.toUpperCase()));
const ok = (s: string): Command => {
  const p = read(s);
  if (!p.ok) throw new Error(`${s}: ${p.message}`);
  return p.command;
};

describe("tickers and verbs", () => {
  it.each([
    ["aapl", "/i/AAPL"],
    ["AAPL chart", "/i/AAPL/chart"],
    ["aapl ch 1y", "/i/AAPL/chart?range=1Y"],
    ["AAPL 5d candles", "/i/AAPL/chart?range=5D&style=candles"],
    ["AAPL chart 1y vs MSFT, NVDA", "/i/AAPL/chart?range=1Y&vs=MSFT%2CNVDA"],
    ["AAPL vs MSFT ytd avg", "/i/AAPL/chart?range=YTD&avg=1&vs=MSFT"],
    ["AAPL news", "/i/AAPL/news"],
    ["AAPL sec", "/i/AAPL/news?topic=filings"],
    ["chart AAPL MSFT 1y", "/i/AAPL/chart?range=1Y&vs=MSFT"],
    ["EUR/USD chart", "/i/EUR%2FUSD/chart"],
  ])("%s", (input, href) => {
    const c = ok(input);
    expect(c.kind).toBe("instrument");
    expect(instrumentHref(c as Extract<Command, { kind: "instrument" }>)).toBe(href);
  });

  it("treats words that are not verbs as a company name", () => {
    expect(ok("home depot")).toMatchObject({ kind: "instrument", symbol: "home depot" });
  });
  it("does not compare a ticker with itself", () => {
    expect(ok("AAPL vs aapl MSFT")).toMatchObject({ vs: ["MSFT"] });
  });
});

describe("when a word could be a ticker or a function", () => {
  it("full function names win", () => expect(ok("news")).toEqual({ kind: "news", query: "" }));
  it("$ forces the ticker", () => expect(ok("$NEWS")).toMatchObject({ kind: "instrument", symbol: "NEWS" }));
  it("a known ticker beats an abbreviation", () => expect(ok("ma")).toMatchObject({ symbol: "MA" }));
  it("an unknown word abbreviates", () => expect(ok("mark")).toEqual({ kind: "market" }));
  it("a verb after it means a ticker", () => expect(ok("ma chart")).toMatchObject({ symbol: "MA", view: "chart" }));
});

describe("watchlists", () => {
  it.each<[string, Command]>([
    ["watch", { kind: "watch" }],
    ["watch chips", { kind: "watch", list: "chips" }],
    ["watch add nvda amd", { kind: "add", symbols: ["NVDA", "AMD"], list: undefined }],
    ["watch add NVDA to Paris and New York", { kind: "add", symbols: ["NVDA"], list: "Paris and New York" }],
    ['watch remove NVDA from "Road to 2030"', { kind: "remove", symbols: ["NVDA"], list: "Road to 2030" }],
    ["AAPL watch to Chips", { kind: "add", symbols: ["AAPL"], list: "Chips" }],
    ["AAPL unwatch", { kind: "remove", symbols: ["AAPL"], list: undefined }],
    ["watch new Energy", { kind: "listNew", name: "Energy" }],
    ['watch rename "Road to 2030" to Later', { kind: "listRename", from: "Road to 2030", to: "Later" }],
  ])("%s", (input, command) => expect(ok(input)).toEqual(command));
});

describe("screens, themes and mistakes", () => {
  it("keeps the query as typed", () => expect(ok("screen pe<15 yield>3")).toEqual({ kind: "screen", query: "pe<15 yield>3" }));
  it("splits off a name", () => expect(ok("screen pe<15 save as Cheap ones")).toEqual({ kind: "screenSave", query: "pe<15", name: "Cheap ones" }));
  it("themes", () => expect(ok("theme dark")).toEqual({ kind: "theme", theme: "NIGHT" }));
  it.each(["", "theme pink", "AAPL chart 7q", "AAPL chart vs", "watch add", "chart", "AAPL vs A1 B1 C1 D1 E1", "!!"])("explains %j", (s) => {
    const p = read(s);
    expect(p.ok).toBe(false);
    if (!p.ok) expect(p.message).toMatch(/[.]$/);
  });
  it("says what Enter will do", () => {
    expect(say(ok("aapl chart 1y vs msft"))).toBe("Chart AAPL against MSFT, 1Y");
    expect(say(ok("watch add nvda"))).toBe("Add NVDA to your open watchlist");
  });
});
