"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { signOut } from "@/auth";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

/** Ends the session. The caller reloads, so nothing of this desk stays in the tab. */
export async function signOutAction(): Promise<void> {
  await signOut({ redirect: false });
}

/** Makes a list the one that "+" and "watch add" act on. */
export async function setActiveListAction(listId: string): Promise<void> {
  const user = await requireUser();
  const list = await db.watchlist.findFirst({ where: { id: String(listId), userId: user.id }, select: { id: true } });
  if (!list) return;
  await db.user.update({ where: { id: user.id }, data: { activeWatchlistId: list.id } });
  refresh();
}

const Settings = z.object({
  theme: z.enum(["SYSTEM", "DAY", "NIGHT"]).optional(),
  typeAnywhere: z.boolean().optional(),
});

export async function saveSettingsAction(input: z.infer<typeof Settings>): Promise<void> {
  const user = await requireUser();
  await db.user.update({ where: { id: user.id }, data: Settings.parse(input) });
  refresh();
}
