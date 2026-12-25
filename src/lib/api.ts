import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { getUser, type CurrentUser } from "./session";

type Handler = (req: NextRequest, user: CurrentUser) => Promise<unknown>;

/** Wraps a JSON route: signed-in people only, and errors never leak details. */
export const forUser = (handler: Handler) => async (req: NextRequest) => {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  try {
    return NextResponse.json(await handler(req, user), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof BadRequest) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(`[api] ${req.nextUrl.pathname}:`, e);
    return NextResponse.json({ error: "Something broke on our side. Try again in a moment." }, { status: 500 });
  }
};

export class BadRequest extends Error {}
