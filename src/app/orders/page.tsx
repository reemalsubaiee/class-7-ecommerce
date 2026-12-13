import type { Metadata } from "next";
import { Orders } from "@/components/Orders";

export const metadata: Metadata = { title: "Orders — BudgetCart" };

export default function OrdersPage() {
  return <Orders />;
}
