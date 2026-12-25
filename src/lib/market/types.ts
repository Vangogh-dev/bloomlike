import type { AssetClass, Interval } from "@/generated/prisma/enums";

export type { AssetClass, Interval };

/** Where a stored row came from. "sim" is the local stub. */
export type SourceId = "sim" | "coinbase" | "ecb" | "sec" | "alpaca" | "finnhub";

export type Capability = "quotes" | "bars" | "news" | "filings" | "fundamentals" | "lookup";

/** The part of an instrument a provider needs. */
export interface Ref {
  id: number;
  symbol: string;
  name: string;
  assetClass: AssetClass;
  sector: string | null;
  industry: string | null;
  cik: number | null;
}

export interface QuoteData {
  symbol: string;
  price: number;
  previousClose: number;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  asOf: Date;
}

export interface BarData {
  ts: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface NewsData {
  externalId: string;
  headline: string;
  summary: string;
  publisher: string;
  url: string | null;
  topic: Topic;
  publishedAt: Date;
  symbols: string[];
}

export interface FundamentalData {
  marketCap: number | null;
  peTtm: number | null;
  epsTtm: number | null;
  dividendYield: number | null;
  beta: number | null;
  netMargin: number | null;
  revenueGrowth: number | null;
}

export interface InstrumentData {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  exchange: string | null;
  currency: string;
  sector: string | null;
}

export const TOPICS = ["market", "stocks", "sectors", "crypto", "fx", "filings"] as const;
export type Topic = (typeof TOPICS)[number];

/**
 * One data source. Paid or free, every source goes behind this interface, so
 * swapping a vendor means writing one file and adding it to `router.ts`.
 */
export interface MarketProvider {
  id: SourceId;
  label: string;
  /** What it is used for, in plain words. Shown on the usage screen. */
  purpose: string;
  /** Where to get a key, or null when none is needed. */
  signupUrl: string | null;
  /** Environment variables that switch it on. */
  envVars: string[];
  /** Hard ceilings enforced before any request leaves. */
  limits: { perMinute: number; perDay: number };
  enabled(): boolean;
  covers(capability: Capability, assetClass: AssetClass): boolean;

  quotes?(refs: Ref[]): Promise<QuoteData[]>;
  bars?(refs: Ref[], interval: Interval, from: Date): Promise<Map<string, BarData[]>>;
  /** Pass null for the general feed. */
  news?(refs: Ref[] | null, since: Date): Promise<NewsData[]>;
  filings?(ref: Ref): Promise<NewsData[]>;
  fundamentals?(ref: Ref): Promise<FundamentalData | null>;
  lookup?(symbol: string): Promise<InstrumentData | null>;
}
