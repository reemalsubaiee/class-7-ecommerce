import type { Metadata } from "next";
import { Admin } from "@/components/Admin";

export const metadata: Metadata = { title: "Admin · Budget Tracker" };

export default function AdminPage() {
  return <Admin />;
}
