import "server-only";
import { db } from "../db";
import { instrumentHref, parseCommand, type Command } from "../command/parse";
import { displaySymbol } from "../format";
import { parseScreen } from "../screen/parse";
import { candidates, resolveInstrument, type Instrument } from "./instruments";
import { activeList, addToList, createList, deleteList, removeFromList, renameList, setActive, UserError } from "./watchlists";

export interface CommandResult {
  ok: boolean;
  /** Where to go next, if anywhere. */
  href?: string;
  message?: string;
  /** A command worth trying instead. */
  hint?: string;
  theme?: "SYSTEM" | "DAY" | "NIGHT";
  signout?: boolean;
  /** Set when lists or saved screens changed, so open views reload. */
  changed?: boolean;
}

/** The parser needs to know whether the first word is a real symbol. */
export async function parseWithTickers(input: string) {
  const first = input.trim().split(/\s+/)[0] ?? "";
  const known = first ? (await db.instrument.count({ where: { symbol: { in: candidates(first) } } })) > 0 : false;
  return parseCommand(input, (w) => known && w === first);
}

async function need(token: string): Promise<Instrument> {
  const hit = await resolveInstrument(token);
  if (!hit) throw new UserError(`Nothing in the universe matches "${token}".`);
  return hit;
}

export async function runCommand(userId: string, input: string, context: { screen?: string } = {}): Promise<CommandResult> {
  const parsed = await parseWithTickers(input);
  if (!parsed.ok) {
    await log(userId, input, false);
    return { ok: false, message: parsed.message, hint: parsed.hint };
  }
  try {
    const result = await execute(userId, parsed.command, context);
    await log(userId, input, true, result.href ?? result.message);
    return result;
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    await log(userId, input, false);
    return { ok: false, message: e.message };
  }
}

const log = (userId: string, input: string, ok: boolean, target?: string) =>
  db.commandLog.create({ data: { userId, input: input.trim().slice(0, 300), ok, target: target?.slice(0, 300) } });

const listNames = (xs: Instrument[]) => xs.map((i) => displaySymbol(i.symbol, i.assetClass)).join(", ");

async function execute(userId: string, c: Command, context: { screen?: string }): Promise<CommandResult> {
  switch (c.kind) {
    case "instrument": {
      const instrument = await need(c.symbol);
      const vs = c.vs ? await Promise.all(c.vs.map(need)) : undefined;
      return { ok: true, href: instrumentHref(c, instrument.symbol, vs?.map((v) => v.symbol)) };
    }
    case "add": {
      const instruments = await Promise.all(c.symbols.map(need));
      const { list, added } = await addToList(userId, instruments, c.list);
      return {
        ok: true, changed: true,
        message: added ? `Added ${listNames(instruments)} to ${list.name}.` : `${listNames(instruments)} ${instruments.length > 1 ? "are" : "is"} already in ${list.name}.`,
      };
    }
    case "remove": {
      const instruments = await Promise.all(c.symbols.map(need));
      const { list, removed } = await removeFromList(userId, instruments, c.list);
      return {
        ok: true, changed: true,
        message: removed ? `Removed ${listNames(instruments)} from ${list.name}.` : `${listNames(instruments)} ${instruments.length > 1 ? "are" : "is"} not in ${list.name}.`,
      };
    }
    case "watch": {
      if (c.list && /^\S+$/.test(c.list)) {
        // "watch NVDA" names a ticker, not a list: say what would work.
        const lists = await db.watchlist.count({ where: { userId, name: { startsWith: c.list, mode: "insensitive" } } });
        const ticker = lists ? 0 : await db.instrument.count({ where: { symbol: { in: candidates(c.list) } } });
        if (ticker) return { ok: false, message: `${c.list.toUpperCase()} is a ticker, not a list.`, hint: `watch add ${c.list.toUpperCase()}` };
      }
      const list = await activeList(userId, c.list);
      await setActive(userId, list.id);
      return { ok: true, href: `/watch/${list.id}` };
    }
    case "listNew": {
      const list = await createList(userId, c.name);
      return { ok: true, changed: true, href: `/watch/${list.id}`, message: `Created ${list.name}. Add to it with: watch add AAPL` };
    }
    case "listDelete": {
      const list = await deleteList(userId, c.name);
      const next = await activeList(userId);
      return { ok: true, changed: true, href: `/watch/${next.id}`, message: `Deleted ${list.name}.` };
    }
    case "listRename": {
      const list = await renameList(userId, c.from, c.to);
      return { ok: true, changed: true, message: `Renamed to ${list.name}.` };
    }
    case "market": return { ok: true, href: "/market" };
    case "news": return { ok: true, href: c.query ? `/news?q=${encodeURIComponent(c.query)}` : "/news" };
    case "screen": {
      const saved = c.query ? await db.screen.findFirst({ where: { userId, name: { equals: c.query, mode: "insensitive" } } }) : null;
      const query = saved?.query ?? c.query;
      return { ok: true, href: query ? `/screen?q=${encodeURIComponent(query)}` : "/screen" };
    }
    case "screenSave": {
      const query = c.query || context.screen || "";
      if (!query) throw new UserError("Nothing to save yet. Write the screen first: screen pe<15 save as Value");
      const { errors } = parseScreen(query);
      if (errors.length) throw new UserError(errors[0]);
      const name = c.name.slice(0, 40);
      await db.screen.upsert({ where: { userId_name: { userId, name } }, create: { userId, name, query }, update: { query } });
      return { ok: true, changed: true, href: `/screen?q=${encodeURIComponent(query)}`, message: `Saved as ${name}. Reopen it with: screen ${name}` };
    }
    case "screenDelete": {
      const { count } = await db.screen.deleteMany({ where: { userId, name: { equals: c.name, mode: "insensitive" } } });
      if (!count) throw new UserError(`You have no saved screen called "${c.name}".`);
      return { ok: true, changed: true, message: `Deleted ${c.name}.` };
    }
    case "theme":
      await db.user.update({ where: { id: userId }, data: { theme: c.theme } });
      return { ok: true, theme: c.theme, message: `${{ DAY: "Day", NIGHT: "Night", SYSTEM: "System" }[c.theme]} theme on.` };
    case "page": return { ok: true, href: `/${c.page}` };
    case "signout": return { ok: true, signout: true };
  }
}
