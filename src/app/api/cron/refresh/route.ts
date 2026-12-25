import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { runMaintenance } from "@/lib/services/maintenance";

/** Optional. Point a scheduler here with "Authorization: Bearer $CRON_SECRET". */
export async function GET(req: NextRequest) {
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const secret = process.env.CRON_SECRET;
  const wanted = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
    return Response.json({ error: "Not allowed." }, { status: 401 });
  }
  return Response.json({ ok: true, ...(await runMaintenance()) });
}
