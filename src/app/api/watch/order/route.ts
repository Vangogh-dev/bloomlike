import { z } from "zod";
import { BadRequest, forUser } from "@/lib/api";
import { db } from "@/lib/db";

const Body = z.object({ listId: z.string().max(40), symbols: z.array(z.string().max(20)).max(200) });

/** Saves a new row order after Shift+arrow. */
export const POST = forUser(async (req, user) => {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) throw new BadRequest("Send a list and its symbols in order.");
  const list = await db.watchlist.findFirst({
    where: { id: body.data.listId, userId: user.id },
    include: { items: { include: { instrument: { select: { symbol: true } } } } },
  });
  if (!list) throw new BadRequest("That list is not yours or no longer exists.");
  await db.$transaction(
    list.items.map((item) => {
      const at = body.data.symbols.indexOf(item.instrument.symbol);
      return db.watchlistItem.update({
        where: { watchlistId_instrumentId: { watchlistId: list.id, instrumentId: item.instrumentId } },
        data: { position: at < 0 ? 999 : at },
      });
    }),
  );
  return { ok: true };
});
