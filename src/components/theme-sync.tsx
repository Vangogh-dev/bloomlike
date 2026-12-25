"use client";

import { useEffect } from "react";
import { applyTheme } from "@/lib/client/desk-bus";

/** Carries the account's theme to a device that has not seen it yet. */
export function ThemeSync({ theme }: { theme: "SYSTEM" | "DAY" | "NIGHT" }) {
  useEffect(() => applyTheme(theme), [theme]);
  return null;
}
