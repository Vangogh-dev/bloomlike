import { describe, expect, it } from "vitest";
import { isTradingDay, lastSession, marketStatus, nextSession, sessionOn } from "@/lib/market/clock";

describe("trading days", () => {
  // Published NYSE closures.
  it.each([
    "2025-01-01", "2025-01-20", "2025-02-17", "2025-04-18", "2025-05-26", "2025-06-19", "2025-07-04", "2025-09-01", "2025-11-27", "2025-12-25",
    "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19", "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
  ])("%s is a holiday", (d) => expect(isTradingDay(d)).toBe(false));
  it("weekends are shut", () => expect([isTradingDay("2026-12-19"), isTradingDay("2026-12-20")]).toEqual([false, false]));
  it("31 December stays open when New Year falls on a Saturday", () => expect(isTradingDay("2021-12-31")).toBe(true));
});

describe("hours", () => {
  it("follows New York through daylight saving", () => {
    expect(sessionOn("2026-03-06")!.open.toISOString()).toBe("2026-03-06T14:30:00.000Z");
    expect(sessionOn("2026-03-09")!.open.toISOString()).toBe("2026-03-09T13:30:00.000Z");
  });
  it.each(["2025-07-03", "2025-11-28", "2025-12-24", "2026-11-27", "2026-12-24"])("%s closes at 13:00", (d) => {
    const s = sessionOn(d)!;
    expect(s.close.getTime() - s.open.getTime()).toBe(3.5 * 3_600_000);
  });
  it("knows the state of the market", () => {
    expect(marketStatus(new Date("2026-12-22T15:00:00Z")).state).toBe("open");
    expect(marketStatus(new Date("2026-12-22T22:00:00Z")).state).toBe("extended");
    expect(marketStatus(new Date("2026-12-20T15:00:00Z")).state).toBe("closed");
  });
  it("skips a long weekend", () => {
    const christmas = new Date("2026-12-25T15:00:00Z");
    expect(lastSession(christmas).date).toBe("2026-12-24");
    expect(nextSession(christmas).date).toBe("2026-12-28");
  });
});
