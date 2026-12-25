import { forUser } from "@/lib/api";
import { suggest } from "@/lib/services/suggest";

export const GET = forUser(async (req, user) => suggest(user.id, (req.nextUrl.searchParams.get("q") ?? "").slice(0, 300)));
