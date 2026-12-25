import "server-only";
import { anchorFor } from "../sim/anchors";
import { dailyBars, intradayBars, quoteAt } from "../sim/path";
import type { MarketProvider } from "../types";

/** The local stub: a complete, offline market. Everything it produces is stored with source "sim". */
export const simulator: MarketProvider = {
  id: "sim",
  label: "Simulator",
  purpose: "Stands in for any market that has no live source",
  signupUrl: null,
  envVars: [],
  limits: { perMinute: Infinity, perDay: Infinity },
  enabled: () => true,
  covers: (cap) => cap === "quotes" || cap === "bars" || cap === "fundamentals",

  async quotes(refs) {
    const now = new Date();
    return refs.map((ref) => ({ symbol: ref.symbol, ...quoteAt(ref, now) }));
  },

  async bars(refs, interval, from) {
    const now = new Date();
    return new Map(refs.map((ref) => [
      ref.symbol,
      interval === "D1" ? dailyBars(ref, from, now) : intradayBars(ref, interval === "M5" ? 5 : 15, from, now),
    ]));
  },

  async fundamentals(ref) {
    const a = anchorFor(ref);
    const { price } = quoteAt(ref, new Date());
    if (ref.assetClass === "FX") return null;
    return {
      marketCap: a.marketCap ? (a.marketCap * price) / a.price : null,
      peTtm: a.eps && a.eps > 0 ? price / a.eps : null,
      epsTtm: a.eps,
      dividendYield: ref.assetClass === "CRYPTO" ? null : (a.dividend * a.price) / price,
      beta: ref.assetClass === "CRYPTO" ? null : a.beta,
      netMargin: a.netMargin,
      revenueGrowth: a.revenueGrowth,
    };
  },
};
