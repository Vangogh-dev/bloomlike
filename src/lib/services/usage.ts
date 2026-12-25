import "server-only";
import { db } from "../db";
import { healthOf } from "../market/http";
import { demoOnly, LIVE_PROVIDERS } from "../market/router";
import { DAY, MINUTE, readWindows } from "../rate-window";

export interface ProviderUsage {
  id: string;
  label: string;
  purpose: string;
  state: "on" | "paused" | "needs-key" | "off";
  signupUrl: string | null;
  envVars: string[];
  day: { used: number; limit: number };
  minute: { used: number; limit: number };
  saved: number;
  lastError: string | null;
}

export async function loadUsage() {
  const ids = LIVE_PROVIDERS.map((p) => p.id);
  const [day, minute, quotes, bars, news, oldest] = await Promise.all([
    readWindows([...ids.map((id) => `calls:${id}:day`), ...ids.map((id) => `saved:${id}:day`)], DAY),
    readWindows(ids.map((id) => `calls:${id}:minute`), MINUTE),
    db.quote.count(),
    db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM "Bar"`,
    db.newsItem.count(),
    db.quote.groupBy({ by: ["source"], _count: true, _max: { fetchedAt: true } }),
  ]);
  const providers = LIVE_PROVIDERS.map((p): ProviderUsage => {
    const h = healthOf(p.id);
    return {
      id: p.id, label: p.label, purpose: p.purpose, signupUrl: p.signupUrl, envVars: p.envVars,
      state: demoOnly() ? "off" : !p.enabled() ? "needs-key" : h.pausedUntil > Date.now() ? "paused" : "on",
      day: { used: day.get(`calls:${p.id}:day`) ?? 0, limit: p.limits.perDay },
      minute: { used: minute.get(`calls:${p.id}:minute`) ?? 0, limit: p.limits.perMinute },
      saved: day.get(`saved:${p.id}:day`) ?? 0,
      lastError: h.lastError,
    };
  });
  return {
    providers,
    demoOnly: demoOnly(),
    spent: providers.reduce((a, p) => a + p.day.used, 0),
    saved: providers.reduce((a, p) => a + p.saved, 0),
    stored: { quotes, bars: Number(bars[0].n), news },
    sources: oldest.map((s) => ({ source: s.source, count: s._count, latest: s._max.fetchedAt })),
  };
}
