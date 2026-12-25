import "server-only";
import { alpaca } from "./providers/alpaca";
import { coinbase } from "./providers/coinbase";
import { ecb } from "./providers/ecb";
import { finnhub } from "./providers/finnhub";
import { sec } from "./providers/sec";
import { simulator } from "./providers/simulator";
import type { AssetClass, Capability, MarketProvider } from "./types";

/** In order of preference. Add a vendor by writing one file and listing it here. */
export const LIVE_PROVIDERS: MarketProvider[] = [coinbase, ecb, alpaca, finnhub, sec];

export const demoOnly = () => process.env.DATA_MODE === "demo";

const active = () => (demoOnly() ? [] : LIVE_PROVIDERS.filter((p) => p.enabled()));

/** An asset class is live as soon as something live can price it. */
export function isLive(assetClass: AssetClass): boolean {
  return active().some((p) => p.covers("quotes", assetClass));
}

/**
 * Who to ask, best first. A live asset class never falls back to the simulator, so real
 * and invented numbers cannot end up on the same chart. An empty list means "not covered".
 */
export function providersFor(capability: Capability, assetClass: AssetClass): MarketProvider[] {
  const live = active().filter((p) => p.covers(capability, assetClass));
  if (live.length || isLive(assetClass)) return live;
  return simulator.covers(capability, assetClass) ? [simulator] : [];
}

/** True when a stored row belongs to the current mode, so leftovers from the other are replaced. */
export function belongs(source: string, assetClass: AssetClass): boolean {
  return (source === "sim") !== isLive(assetClass);
}

/** Asks each provider in turn until one answers. */
export async function firstAnswer<T>(
  providers: MarketProvider[],
  ask: (p: MarketProvider) => Promise<T> | undefined,
): Promise<{ provider: MarketProvider; value: T } | { provider: null; error: Error | null }> {
  let error: Error | null = null;
  for (const provider of providers) {
    try {
      const pending = ask(provider);
      if (pending) return { provider, value: await pending };
    } catch (e) {
      error ??= e instanceof Error ? e : new Error(String(e));
      if (!(e instanceof Error && e.name === "ProviderError")) console.error(`[market] ${provider.id}:`, e);
    }
  }
  return { provider: null, error };
}
