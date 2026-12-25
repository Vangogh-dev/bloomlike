import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "./db";

/** The signed-in user, or null. Read once per request. */
export const getUser = cache(async () => {
  // Reading a session rotates its token, which needs a real request rather than a prerender.
  await connection();
  const session = await auth();
  if (!session?.user?.id) return null;
  return db.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, name: true, email: true, theme: true, typeAnywhere: true, activeWatchlistId: true },
  });
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getUser>>>;

/** For pages: sends visitors to sign in. */
export async function requireUser(): Promise<CurrentUser> {
  return (await getUser()) ?? redirect("/signin");
}
