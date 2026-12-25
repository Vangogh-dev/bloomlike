import "dotenv/config";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "../src/lib/db";
import { DEMO_EMAIL, demoEnabled } from "../src/lib/demo";
import { isLive } from "../src/lib/market/router";
import { simulator } from "../src/lib/market/providers/simulator";
import type { AssetClass } from "../src/lib/market/types";
import { EXTRA_INSTRUMENTS, FEATURED, rankOf } from "../src/lib/market/universe";
import { hashPassword } from "../src/lib/password";
import { daysAgo, ensureBars, insertBars, saveTechnicals } from "../src/lib/services/bars";
import { instrumentsBySymbol, toRef } from "../src/lib/services/instruments";
import { refreshFeed } from "../src/lib/services/news";
import { saveQuotes } from "../src/lib/services/quotes";
import { giveStarterLists, STARTER_LISTS } from "../src/lib/services/starter";
import { refreshUniverse, saveFundamentals } from "../src/lib/services/universe";

const step = async (label: string, run: () => Promise<string | void>) => {
  const t = Date.now();
  process.stdout.write(`  ${label} … `);
  const note = await run();
  console.log(`${note ?? "done"} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
};

/** Splits one CSV line, honouring quoted fields. */
const csv = (line: string) => [...line.matchAll(/("([^"]*)"|[^,]*)(,|$)/g)].map((m) => m[2] ?? m[1]).slice(0, 9);

async function instruments() {
  const [, ...lines] = readFileSync(join(process.cwd(), "prisma/data/companies.csv"), "utf8").trim().split(/\r?\n/);
  const companies = lines.map(csv).map(([symbol, name, sector, industry, headquarters, , cik, , exchange]) => ({
    symbol, name, assetClass: "STOCK" as const, sector, industry, headquarters,
    cik: Number(cik) || null, exchange: exchange || null, rank: rankOf(symbol, "STOCK"),
  }));
  const extras = EXTRA_INSTRUMENTS.map((e) => ({ ...e, currency: e.assetClass === "FX" ? e.symbol.slice(3) : "USD", rank: rankOf(e.symbol, e.assetClass) }));
  const { count } = await db.instrument.createMany({ data: [...companies, ...extras], skipDuplicates: true });
  return `${count} new, ${await db.instrument.count()} in total`;
}

/** If a live source could not be reached, store simulated rows (labelled SIM) so no screen is blank. */
async function fillGaps() {
  const from = daysAgo(6 * 366);
  const empty = await db.instrument.findMany({ where: { quote: null } });
  for (const cls of ["STOCK", "ETF", "CRYPTO", "FX"] satisfies AssetClass[]) {
    const refs = empty.filter((i) => i.assetClass === cls).map(toRef);
    if (!refs.length) continue;
    await saveQuotes(refs, await simulator.quotes!(refs), "sim");
    for (const ref of refs) {
      const bars = (await simulator.bars!([ref], "D1", from)).get(ref.symbol) ?? [];
      await saveTechnicals(ref.id, bars, "sim");
      const f = await simulator.fundamentals!(ref);
      if (f) await saveFundamentals(ref.id, f, "sim");
      if (isLive(cls)) {
        await insertBars(ref.id, "D1", bars, "sim");
        const state = { source: "sim", syncedAt: new Date(0), coversFrom: from };
        await db.syncState.upsert({ where: { key: `bars:${ref.id}:D1` }, create: { key: `bars:${ref.id}:D1`, ...state }, update: state });
      }
    }
  }
  return empty.length ? `${empty.length} filled from the simulator` : "nothing missing";
}

async function demoUser() {
  if (!demoEnabled()) return "skipped, DEMO_LOGIN is not \"true\"";
  const user = await db.user.upsert({
    where: { email: DEMO_EMAIL },
    update: {},
    // Nobody can type this password: the demo account signs in through its button only.
    create: { email: DEMO_EMAIL, name: "Demo desk", passwordHash: await hashPassword(randomBytes(32).toString("hex")) },
  });
  await giveStarterLists(user.id, {
    ...STARTER_LISTS,
    Chips: ["NVDA", "AMD", "AVGO", "TSM", "ASML", "INTC", "QCOM", "MU", "SMH"],
    "Paris and New York": ["TTE", "SNY", "SAP", "ASML", "EURUSD", "VGK"],
    Defensive: ["PG", "KO", "JNJ", "WMT", "XLU", "GLD", "TLT"],
    Crypto: ["BTC-USD", "ETH-USD", "SOL-USD", "XRP-USD", "LINK-USD", "ADA-USD"],
  });
  for (const [name, query] of [["Quality dividends", "yield>3 margin>15 cap>30b sort:-yield"], ["Energy, not expensive", "sector:energy pe<14 sort:-cap"]]) {
    await db.screen.upsert({ where: { userId_name: { userId: user.id, name } }, update: {}, create: { userId: user.id, name, query } });
  }
  if (!(await db.commandLog.count({ where: { userId: user.id } }))) {
    const inputs = ["market", "screen pe<14 margin>10", "watch Chips", "NVDA news", "AAPL chart 1y vs MSFT", "NVDA"];
    await db.commandLog.createMany({
      data: inputs.map((input, i) => ({ userId: user.id, input, ok: true, createdAt: new Date(Date.now() - (inputs.length - i) * 240_000) })),
    });
  }
}

async function main() {
  console.log("Seeding Vernier");
  await step("Instruments", instruments);
  await step("Prices and screener figures", () => refreshUniverse());
  await step("Gaps", fillGaps);
  await step("Six years of daily history for featured names", async () => {
    const refs = (await instrumentsBySymbol(FEATURED)).map(toRef);
    const problem = await ensureBars(refs, "D1", daysAgo(6 * 366));
    return `${await db.bar.count()} bars${problem ? `; ${problem}` : ""}`;
  });
  await step("News", async () => {
    await db.syncState.deleteMany({ where: { key: "news:all" } });
    await refreshFeed();
    return `${await db.newsItem.count()} items`;
  });
  await step("Demo desk", demoUser);
}

main()
  .then(() => db.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await db.$disconnect();
    process.exit(1);
  });
