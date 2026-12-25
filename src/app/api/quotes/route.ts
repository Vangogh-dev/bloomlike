import { forUser } from "@/lib/api";
import { marketStatus } from "@/lib/market/clock";
import { instrumentsBySymbol, toRef } from "@/lib/services/instruments";
import { getQuotes } from "@/lib/services/quotes";

/** The one endpoint that polls. Takes every symbol on screen at once. */
export const GET = forUser(async (req) => {
  const symbols = [...new Set((req.nextUrl.searchParams.get("symbols") ?? "").split(",").filter(Boolean))].slice(0, 250);
  const instruments = await instrumentsBySymbol(symbols);
  const quotes = Object.fromEntries(await getQuotes(instruments.map(toRef), { refresh: true }));

  // Tells the client when it is worth asking again.
  const moving = instruments.some((i) => i.assetClass === "CRYPTO") || marketStatus(new Date()).state === "open";
  const simulated = Object.values(quotes).every((q) => q.source === "sim");
  return { quotes, nextInSeconds: moving ? (simulated ? 5 : 15) : 60 };
});
