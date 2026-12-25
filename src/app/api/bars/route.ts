import { BadRequest, forUser } from "@/lib/api";
import { isRange, MAX_COMPARE } from "@/lib/ranges";
import { loadChart } from "@/lib/services/chart";
import { instrumentsBySymbol } from "@/lib/services/instruments";

export const GET = forUser(async (req) => {
  const q = req.nextUrl.searchParams;
  const range = (q.get("range") ?? "1Y").toUpperCase();
  if (!isRange(range)) throw new BadRequest("Unknown range.");
  const symbols = [...new Set((q.get("symbols") ?? "").split(",").filter(Boolean))].slice(0, MAX_COMPARE + 1);
  const instruments = await instrumentsBySymbol(symbols);
  if (!instruments.length) throw new BadRequest("Unknown symbol.");
  return loadChart(instruments, range);
});
