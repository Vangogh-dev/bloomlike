import { afterAll, describe, expect, it, vi } from "vitest";

/** Needs a real Postgres: TEST_DATABASE_URL=postgresql://… npm test */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("budgets in Postgres", () => {
  vi.stubEnv("DATABASE_URL", url ?? "");
  const key = `test:${process.pid}`;
  afterAll(async () => {
    const { db } = await import("@/lib/db");
    await db.rateWindow.deleteMany({ where: { key } });
    await db.$disconnect();
  });

  it("holds the ceiling when many requests race for it", async () => {
    const { DAY, reserve } = await import("@/lib/rate-window");
    const granted = await Promise.all(Array.from({ length: 60 }, () => reserve(key, DAY, 25)));
    expect(granted.filter(Boolean)).toHaveLength(25);
  });
});
