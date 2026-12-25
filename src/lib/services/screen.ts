import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "../db";
import type { AssetClass } from "../market/types";
import type { ScreenQuery } from "../screen/parse";

/** Field name → SQL. The only place column names enter a query; user text never does. */
const COLUMN: Record<string, Prisma.Sql> = {
  price: Prisma.sql`q."price"`, day: Prisma.sql`q."changePct"`, volume: Prisma.sql`q."volume"`,
  week: Prisma.sql`m."return1w"`, month: Prisma.sql`m."return1m"`, ytd: Prisma.sql`m."returnYtd"`, year: Prisma.sql`m."return1y"`,
  range: Prisma.sql`m."rangePct"`, cap: Prisma.sql`m."marketCap"`, pe: Prisma.sql`m."peTtm"`, eps: Prisma.sql`m."epsTtm"`,
  yield: Prisma.sql`m."dividendYield"`, beta: Prisma.sql`m."beta"`, margin: Prisma.sql`m."netMargin"`, growth: Prisma.sql`m."revenueGrowth"`,
  avgvol: Prisma.sql`m."avgVolume"`, sma50: Prisma.sql`m."sma50"`, sma200: Prisma.sql`m."sma200"`,
};
const OP: Record<string, Prisma.Sql> = {
  "<": Prisma.sql`<`, "<=": Prisma.sql`<=`, ">": Prisma.sql`>`, ">=": Prisma.sql`>=`, "=": Prisma.sql`=`,
};

export interface ScreenRow {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  sector: string | null;
  source: string;
  values: Record<string, number | null>;
  spark: number[];
}

export interface ScreenResult {
  rows: ScreenRow[];
  total: number;
  universe: number;
}

export async function runScreen(query: ScreenQuery, limit = 150): Promise<ScreenResult> {
  const where: Prisma.Sql[] = [Prisma.sql`TRUE`];
  if (query.types !== "ANY") where.push(Prisma.sql`i."assetClass"::text IN (${Prisma.join(query.types)})`);
  if (query.sectors.length) where.push(Prisma.sql`i."sector" IN (${Prisma.join(query.sectors)})`);
  for (const word of query.text) {
    const like = `%${word.replace(/[%_\\]/g, "\\$&")}%`;
    where.push(Prisma.sql`(i."name" ILIKE ${like} OR i."symbol" ILIKE ${like} OR i."industry" ILIKE ${like})`);
  }
  for (const f of query.filters) {
    const right = typeof f.value === "number" ? Prisma.sql`${f.value}::float8` : COLUMN[f.value.field];
    where.push(Prisma.sql`${COLUMN[f.field]} ${OP[f.op]} ${right}`);
  }
  const direction = query.sort.desc ? Prisma.sql`DESC` : Prisma.sql`ASC`;
  const columns = Prisma.join(Object.entries(COLUMN).map(([key, col]) => Prisma.sql`${col} AS ${Prisma.raw(`"f_${key}"`)}`));

  const [rows, universe] = await Promise.all([
    db.$queryRaw<Record<string, unknown>[]>`
      SELECT i."symbol", i."name", i."assetClass"::text AS "assetClass", i."sector", q."source", m."spark", ${columns},
             count(*) OVER () AS "total"
      FROM "Instrument" i
      JOIN "Quote" q ON q."instrumentId" = i."id"
      LEFT JOIN "Metric" m ON m."instrumentId" = i."id"
      WHERE ${Prisma.join(where, " AND ")}
      ORDER BY ${COLUMN[query.sort.field]} ${direction} NULLS LAST, i."rank", i."symbol"
      LIMIT ${limit}`,
    db.instrument.count({ where: query.types === "ANY" ? {} : { assetClass: { in: query.types } } }),
  ]);

  return {
    total: rows.length ? Number(rows[0].total) : 0,
    universe,
    rows: rows.map((r) => ({
      symbol: r.symbol as string,
      name: r.name as string,
      assetClass: r.assetClass as AssetClass,
      sector: r.sector as string | null,
      source: r.source as string,
      spark: (r.spark as number[] | null) ?? [],
      values: Object.fromEntries(Object.keys(COLUMN).map((k) => [k, r[`f_${k}`] as number | null])),
    })),
  };
}
