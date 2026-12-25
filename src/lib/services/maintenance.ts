import "server-only";
import { db } from "../db";
import { providersFor } from "../market/router";
import { toRef } from "./instruments";
import { refreshFeed } from "./news";
import { ensureFundamentals, refreshUniverse } from "./universe";

/**
 * The daily chores: whole-universe prices and returns, headlines, a slice of
 * fundamentals, and clearing out old intraday bars and counters.
 */
export async function runMaintenance({ fundamentals = 50 } = {}): Promise<Record<string, number>> {
  await refreshUniverse();
  await refreshFeed();

  // Per-symbol source, so take the stalest few each run and stay inside the budget.
  let updated = 0;
  if (providersFor("fundamentals", "STOCK").some((p) => p.id !== "sim")) {
    const stale = await db.instrument.findMany({
      where: { assetClass: "STOCK" },
      orderBy: [{ metric: { fundAt: { sort: "asc", nulls: "first" } } }, { rank: "asc" }],
      take: fundamentals,
    });
    for (const instrument of stale) {
      await ensureFundamentals(toRef(instrument), 20 * 3_600_000);
      updated++;
    }
  }

  const old = (days: number) => new Date(Date.now() - days * 86_400_000);
  const bars = await db.bar.deleteMany({ where: { interval: { not: "D1" }, ts: { lt: old(14) } } });
  const news = await db.newsItem.deleteMany({ where: { publishedAt: { lt: old(120) } } });
  const windows = await db.rateWindow.deleteMany({ where: { startsAt: { lt: old(35) } } });
  const commands = await db.commandLog.deleteMany({ where: { createdAt: { lt: old(90) } } });
  return { fundamentals: updated, oldBars: bars.count, oldNews: news.count, oldCounters: windows.count, oldCommands: commands.count };
}
