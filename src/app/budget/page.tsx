import type { Metadata } from "next";
import { Budget } from "@/components/Budget";

export const metadata: Metadata = { title: "Budget — BudgetCart" };

export default function BudgetPage() {
  return <Budget />;
}
