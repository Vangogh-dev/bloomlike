import { SECTORS } from "../market/universe";
import { findField, FIELDS } from "./fields";

export type Op = "<" | "<=" | ">" | ">=" | "=";

export interface Filter {
  field: string;
  op: Op;
  value: number | { field: string };
  /** The text it came from, for chips. */
  text: string;
}

export interface ScreenQuery {
  filters: Filter[];
  sectors: string[];
  types: ("STOCK" | "ETF" | "CRYPTO" | "FX")[] | "ANY";
  text: string[];
  sort: { field: string; desc: boolean };
  errors: string[];
}

const TYPES: Record<string, ScreenQuery["types"]> = {
  stock: ["STOCK"], stocks: ["STOCK"], equity: ["STOCK"], etf: ["ETF"], etfs: ["ETF"], fund: ["ETF"], funds: ["ETF"],
  crypto: ["CRYPTO"], coin: ["CRYPTO"], fx: ["FX"], forex: ["FX"], currency: ["FX"], any: "ANY", all: "ANY",
};

const SECTOR_ALIASES: Record<string, string> = {
  tech: "Information Technology", it: "Information Technology", technology: "Information Technology",
  comms: "Communication Services", telecom: "Communication Services", media: "Communication Services",
  discretionary: "Consumer Discretionary", staples: "Consumer Staples", healthcare: "Health Care", pharma: "Health Care",
  banks: "Financials", finance: "Financials", realestate: "Real Estate", reit: "Real Estate", reits: "Real Estate",
};

export function findSector(name: string): string | undefined {
  const n = name.toLowerCase().replace(/[-_]+/g, " ").trim();
  if (!n) return undefined;
  return SECTOR_ALIASES[n.replace(/ /g, "")] ?? SECTORS.find((s) => s.toLowerCase().startsWith(n)) ?? SECTORS.find((s) => s.toLowerCase().includes(n));
}

/** 10b → 10,000,000,000. Also accepts 15%, $20, 1,000. */
export function parseNumber(text: string): number | null {
  const m = /^\$?([-−+]?[\d,]*\.?\d+)([kmbt])?%?$/i.exec(text.trim());
  if (!m) return null;
  const scale = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[m[2]?.toLowerCase() ?? ""] ?? 1;
  const n = Number(m[1].replace(/,/g, "").replace("−", "-"));
  return Number.isFinite(n) ? n * scale : null;
}

/**
 * Reads a screen such as `pe<15 yield>3 sector:energy sort:-cap`. Mistakes are collected
 * in `errors` and skipped, so a half-typed query still returns something.
 */
export function parseScreen(input: string): ScreenQuery {
  const q: ScreenQuery = { filters: [], sectors: [], types: ["STOCK"], text: [], sort: { field: "cap", desc: true }, errors: [] };
  // Close up spaces around operators: "pe < 15" means "pe<15".
  const tidy = input.replace(/\s*(<=|>=|<|>|=)\s*/g, "$1").replace(/\s*:\s*/g, ":").replace(/[≤]/g, "<=").replace(/[≥]/g, ">=");
  const tokens = tidy.match(/[^\s"]*"[^"]*"|\S+/g) ?? [];

  for (const token of tokens) {
    if (/^(and|&&|,)$/i.test(token)) continue;

    const kv = /^([a-z0-9/]+):(.*)$/i.exec(token);
    if (kv) {
      const key = kv[1].toLowerCase();
      const value = kv[2].replace(/"/g, "");
      if (key === "sector") {
        const names = value.split(",").filter(Boolean);
        for (const name of names) {
          const s = findSector(name);
          if (s) q.sectors.push(s);
          else q.errors.push(`No sector matches "${name}". Try energy, tech or utilities.`);
        }
        if (!names.length) q.errors.push("sector: needs a name, such as sector:energy.");
      } else if (key === "type") {
        const t = TYPES[value.toLowerCase()];
        if (t) q.types = t;
        else q.errors.push(`"${value}" is not a type. Use stock, etf, crypto, fx or any.`);
      } else if (key === "sort") {
        const f = findField(value.replace(/^[-+]/, ""));
        // Biggest first unless a "+" asks otherwise, except P/E and the range, which read upward.
        if (f) q.sort = { field: f.key, desc: value.startsWith("-") || (!value.startsWith("+") && !["pe", "range", "beta"].includes(f.key)) };
        else q.errors.push(`Cannot sort by "${value}".`);
      } else {
        q.errors.push(`"${key}:" is not something to filter on. Use sector:, type: or sort:.`);
      }
      continue;
    }

    const cmp = /^([a-z0-9/]+)(<=|>=|<|>|=)(.+)$/i.exec(token);
    if (cmp) {
      const field = findField(cmp[1]);
      if (!field) {
        q.errors.push(`No field called "${cmp[1]}". Fields: ${FIELDS.slice(0, 9).map((f) => f.key).join(", ")}…`);
        continue;
      }
      const number = parseNumber(cmp[3]);
      const other = number === null ? findField(cmp[3]) : undefined;
      if (number === null && !other) {
        q.errors.push(`"${cmp[3]}" is not a number. Write 15, 2.5 or 10b.`);
        continue;
      }
      q.filters.push({ field: field.key, op: cmp[2] as Op, value: number ?? { field: other!.key }, text: token });
      continue;
    }

    if (/[<>=]/.test(token)) q.errors.push(`"${token}" is incomplete. Write it like pe<15.`);
    else q.text.push(token.replace(/"/g, ""));
  }
  return q;
}
