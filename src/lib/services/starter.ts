import "server-only";
import { db } from "../db";
import { instrumentsBySymbol } from "./instruments";

export const STARTER_LISTS: Record<string, string[]> = {
  Main: ["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "TSLA", "SPY", "BTC-USD", "EURUSD"],
};

/** Gives a new account something to look at. */
export async function giveStarterLists(userId: string, lists = STARTER_LISTS): Promise<void> {
  let position = 0;
  for (const [name, symbols] of Object.entries(lists)) {
    const instruments = await instrumentsBySymbol(symbols);
    await db.watchlist.upsert({
      where: { userId_name: { userId, name } },
      update: {},
      create: {
        userId, name, position: position++,
        items: { create: instruments.map((i, k) => ({ instrumentId: i.id, position: k })) },
      },
    });
  }
}
