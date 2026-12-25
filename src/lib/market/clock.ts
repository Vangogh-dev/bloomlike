/**
 * The US market calendar, computed rather than fetched. Freshness rules depend on it:
 * nothing is polled while an exchange is closed.
 */

const DAY = 86_400_000;

const etFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** Milliseconds New York is ahead of UTC at this instant (negative). */
function etOffset(at: Date): number {
  const p = Object.fromEntries(etFormat.formatToParts(at).map((x) => [x.type, x.value]));
  const wall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return wall - Math.floor(at.getTime() / 1000) * 1000;
}

/** The New York calendar date, as YYYY-MM-DD. */
export function etDate(at: Date): string {
  return new Date(at.getTime() + etOffset(at)).toISOString().slice(0, 10);
}

/** A New York wall-clock time on a given date, as an instant. */
export function etInstant(ymd: string, hour: number, minute: number): Date {
  const wall = Date.parse(`${ymd}T00:00:00Z`) + (hour * 60 + minute) * 60_000;
  // The offset at midday is right for every trading hour: clocks change at 02:00 on Sundays.
  return new Date(wall - etOffset(new Date(Date.parse(`${ymd}T17:00:00Z`))));
}

export function addDays(ymd: string, n: number): string {
  return new Date(Date.parse(`${ymd}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

export function weekday(ymd: string): number {
  return new Date(`${ymd}T00:00:00Z`).getUTCDay();
}

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);

function nthWeekday(y: number, m: number, wd: number, n: number): string {
  const first = weekday(iso(y, m, 1));
  return iso(y, m, 1 + ((wd - first + 7) % 7) + (n - 1) * 7);
}

function lastMonday(y: number, m: number): string {
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return iso(y, m, last - ((weekday(iso(y, m, last)) + 6) % 7));
}

function goodFriday(y: number): string {
  // Anonymous Gregorian algorithm for Easter Sunday.
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return addDays(iso(y, month, day), -2);
}

/** Saturday holidays move to Friday, Sunday ones to Monday. */
function observed(ymd: string): string {
  const wd = weekday(ymd);
  return wd === 6 ? addDays(ymd, -1) : wd === 0 ? addDays(ymd, 1) : ymd;
}

const calendars = new Map<number, { holidays: Set<string>; early: Set<string> }>();

function calendar(y: number) {
  let cal = calendars.get(y);
  if (!cal) {
    const thanksgiving = nthWeekday(y, 11, 4, 4);
    const newYear = iso(y, 1, 1);
    const holidays = new Set([
      // The NYSE does not close on a Friday 31 December for a Saturday New Year.
      weekday(newYear) === 6 ? "" : observed(newYear),
      nthWeekday(y, 1, 1, 3),
      nthWeekday(y, 2, 1, 3),
      goodFriday(y),
      lastMonday(y, 5),
      observed(iso(y, 6, 19)),
      observed(iso(y, 7, 4)),
      nthWeekday(y, 9, 1, 1),
      thanksgiving,
      observed(iso(y, 12, 25)),
    ]);
    const early = new Set([addDays(thanksgiving, 1), iso(y, 12, 24), iso(y, 7, 3)].filter((d) => !holidays.has(d)));
    cal = { holidays, early };
    calendars.set(y, cal);
  }
  return cal;
}

export function isTradingDay(ymd: string): boolean {
  const wd = weekday(ymd);
  return wd !== 0 && wd !== 6 && !calendar(+ymd.slice(0, 4)).holidays.has(ymd);
}

export interface Session {
  date: string;
  open: Date;
  close: Date;
}

/** Regular trading hours for a date, or null when the exchange is shut. */
export function sessionOn(ymd: string): Session | null {
  if (!isTradingDay(ymd)) return null;
  const early = calendar(+ymd.slice(0, 4)).early.has(ymd);
  return { date: ymd, open: etInstant(ymd, 9, 30), close: etInstant(ymd, early ? 13 : 16, 0) };
}

/** The most recent session that has already opened. */
export function lastSession(now: Date): Session {
  let day = etDate(now);
  for (;;) {
    const s = sessionOn(day);
    if (s && s.open <= now) return s;
    day = addDays(day, -1);
  }
}

export function nextSession(now: Date): Session {
  let day = etDate(now);
  for (;;) {
    const s = sessionOn(day);
    if (s && s.open > now) return s;
    day = addDays(day, 1);
  }
}

export type MarketState = "open" | "extended" | "closed";

export function marketStatus(now: Date): { state: MarketState; session: Session; next: Session } {
  const session = lastSession(now);
  const next = nextSession(now);
  if (now < session.close) return { state: "open", session, next };
  const day = etDate(now);
  const sinceClose = now.getTime() - session.close.getTime();
  const untilOpen = next.open.getTime() - now.getTime();
  const pre = next.date === day && untilOpen <= 5.5 * 3_600_000;
  const post = session.date === day && sinceClose <= 4 * 3_600_000;
  return { state: pre || post ? "extended" : "closed", session, next };
}
