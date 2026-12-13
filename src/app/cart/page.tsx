import type { Metadata } from "next";
import { Cart } from "@/components/Cart";

export const metadata: Metadata = { title: "Cart — BudgetCart" };

export default function CartPage() {
  return <Cart />;
}
