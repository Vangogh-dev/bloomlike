import "server-only";
import { db } from "../db";
import type { Instrument } from "./instruments";

/** Problems the person can fix; the message is shown as is. */
export class UserError extends Error {}

const MAX_LISTS = 30;
const MAX_ITEMS = 200;

export const listsOf = (userId: string) =>
  db.watchlist.findMany({
    where: { userId },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    include: { _count: { select: { items: true } } },
  });

/** The list commands act on: the one last opened, else the first. */
export async function activeList(userId: string, name?: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { activeWatchlistId: true } });
  const lists = await listsOf(userId);
  if (name) {
    const lower = name.toLowerCase();
    const hit = lists.find((l) => l.name.toLowerCase() === lower) ?? lists.find((l) => l.name.toLowerCase().startsWith(lower));
    if (!hit) throw new UserError(`You have no watchlist called "${name}". Create it with: watch new ${name}`);
    return hit;
  }
  return lists.find((l) => l.id === user.activeWatchlistId) ?? lists[0] ?? (await createList(userId, "Main"));
}

export async function createList(userId: string, rawName: string) {
  const name = cleanName(rawName);
  const lists = await listsOf(userId);
  if (lists.some((l) => l.name.toLowerCase() === name.toLowerCase())) throw new UserError(`You already have a list called "${name}".`);
  if (lists.length >= MAX_LISTS) throw new UserError(`You can keep up to ${MAX_LISTS} lists. Delete one first.`);
  const list = await db.watchlist.create({
    data: { userId, name, position: (lists.at(-1)?.position ?? -1) + 1 },
    include: { _count: { select: { items: true } } },
  });
  await setActive(userId, list.id);
  return list;
}

export async function renameList(userId: string, from: string, to: string) {
  const list = await activeList(userId, from);
  const name = cleanName(to);
  const clash = await db.watchlist.findFirst({ where: { userId, name: { equals: name, mode: "insensitive" }, NOT: { id: list.id } } });
  if (clash) throw new UserError(`You already have a list called "${name}".`);
  return db.watchlist.update({ where: { id: list.id }, data: { name } });
}

export async function deleteList(userId: string, name: string) {
  const list = await activeList(userId, name);
  if ((await db.watchlist.count({ where: { userId } })) <= 1) throw new UserError("This is your only list, so it stays. Create another first.");
  await db.watchlist.delete({ where: { id: list.id } });
  return list;
}

export const setActive = (userId: string, listId: string) =>
  db.user.update({ where: { id: userId }, data: { activeWatchlistId: listId } });

export async function addToList(userId: string, instruments: Instrument[], listName?: string) {
  const list = await activeList(userId, listName);
  if (list._count.items + instruments.length > MAX_ITEMS) throw new UserError(`A list holds up to ${MAX_ITEMS} instruments.`);
  const last = await db.watchlistItem.aggregate({ where: { watchlistId: list.id }, _max: { position: true } });
  const start = (last._max.position ?? -1) + 1;
  const { count } = await db.watchlistItem.createMany({
    data: instruments.map((i, k) => ({ watchlistId: list.id, instrumentId: i.id, position: start + k })),
    skipDuplicates: true,
  });
  return { list, added: count };
}

export async function removeFromList(userId: string, instruments: Instrument[], listName?: string) {
  const list = await activeList(userId, listName);
  const { count } = await db.watchlistItem.deleteMany({
    where: { watchlistId: list.id, instrumentId: { in: instruments.map((i) => i.id) } },
  });
  return { list, removed: count };
}

export async function itemsOf(listId: string) {
  const rows = await db.watchlistItem.findMany({
    where: { watchlistId: listId },
    orderBy: [{ position: "asc" }, { addedAt: "asc" }],
    include: { instrument: { include: { metric: true } } },
  });
  return rows.map((r) => r.instrument);
}

function cleanName(raw: string): string {
  const name = raw.replace(/\s+/g, " ").trim();
  if (!name) throw new UserError("Give the list a name.");
  if (name.length > 40) throw new UserError("Keep the name under 40 characters.");
  return name;
}
