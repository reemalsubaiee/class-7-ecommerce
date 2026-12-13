import type { Metadata } from "next";
import { Insights } from "@/components/Insights";

export const metadata: Metadata = { title: "Insights · Budget Tracker" };

export default function InsightsPage() {
  return <Insights />;
}
