import type { Metadata } from "next";
import { Streamed } from "@/components/skeleton";
import { WatchScreen } from "../watch-screen";

export const metadata: Metadata = { title: "Watch" };

export default function WatchListPage({ params }: { params: Promise<{ id: string }> }) {
  return <Streamed><WatchScreen params={params} /></Streamed>;
}
