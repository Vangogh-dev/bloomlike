import type { Metadata } from "next";
import { Streamed } from "@/components/skeleton";
import { WatchScreen } from "./watch-screen";

export const metadata: Metadata = { title: "Watch" };

export default function WatchPage() {
  return <Streamed><WatchScreen /></Streamed>;
}
