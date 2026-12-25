import { z } from "zod";
import { BadRequest, forUser } from "@/lib/api";
import { runCommand } from "@/lib/services/commands";

const Body = z.object({ input: z.string().trim().min(1).max(300), screen: z.string().max(300).optional() });

export const POST = forUser(async (req, user) => {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) throw new BadRequest("Send a command of up to 300 characters.");
  return runCommand(user.id, body.data.input, { screen: body.data.screen });
});
