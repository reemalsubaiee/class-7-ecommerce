import type { Metadata } from "next";
import { Profile } from "@/components/Profile";

export const metadata: Metadata = { title: "Profile · Budget Tracker" };

export default function ProfilePage() {
  return <Profile />;
}
