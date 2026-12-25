"use client";

import { useTransition } from "react";
import { leaveDesk } from "@/lib/client/leave-desk";

export function SignOutButton() {
  const [leaving, startTransition] = useTransition();
  return <button type="button" className="btn" disabled={leaving} onClick={() => startTransition(leaveDesk)}>{leaving ? "Signing out…" : "Sign out"}</button>;
}
