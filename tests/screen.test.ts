import { describe, expect, it } from "vitest";
import { PRESETS } from "@/lib/screen/fields";
import { findSector, parseNumber, parseScreen } from "@/lib/screen/parse";

describe("numbers", () => {
  it.each([["15", 15], ["2.5", 2.5], ["10b", 1e10], ["1.5T", 1.5e12], ["500m", 5e8], ["$20", 20], ["3%", 3], ["-5", -5], ["1,000", 1000], [".5", 0.5]])("%s", (s, n) => expect(parseNumber(s)).toBeCloseTo(n));
  it.each(["", "x", "10bb", "1e5", "--3"])("rejects %j", (s) => expect(parseNumber(s)).toBeNull());
});

describe("queries", () => {
  it("reads filters, sector and sort", () => {
    const q = parseScreen("pe<15 yield >= 3 sector:energy sort:-yield");
    expect(q.filters.map((f) => [f.field, f.op, f.value])).toEqual([["pe", "<", 15], ["yield", ">=", 3]]);
    expect(q.sectors).toEqual(["Energy"]);
    expect(q.sort).toEqual({ field: "yield", desc: true });
    expect(q.errors).toEqual([]);
  });
  it("compares two fields", () => expect(parseScreen("price>sma200").filters[0].value).toEqual({ field: "sma200" }));
  it("accepts aliases", () => expect(parseScreen("p/e<20 mcap>1b").filters.map((f) => f.field)).toEqual(["pe", "cap"]));
  it("keeps the good parts of a bad query", () => {
    const q = parseScreen("pe<x foo>3 cap>10b sort:nope sector:zzz yield>");
    expect(q.filters).toHaveLength(1);
    expect(q.errors).toHaveLength(5);
  });
  it("searches names with anything else", () => expect(parseScreen('software "real estate"').text).toEqual(["software", "real estate"]));
  it("finds sectors by nickname", () => {
    expect(findSector("tech")).toBe("Information Technology");
    expect(findSector("real-estate")).toBe("Real Estate");
    expect(findSector("nonsense")).toBeUndefined();
  });
  it("every preset is valid", () => {
    for (const p of PRESETS) expect(parseScreen(p.query).errors, p.name).toEqual([]);
  });
});
