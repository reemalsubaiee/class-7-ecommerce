"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useAuth } from "@/lib/auth";
import { AvatarImage } from "./Profile";
import { kd, monthKey, refresh, sum, today, useStore, useSync } from "@/lib/store";

const NAV = [
  { href: "/", label: "Tracker" },
  { href: "/insights", label: "Insights" },
  { href: "/profile", label: "Profile" },
  { href: "/admin", label: "Admin" },
];

export function Header() {
  const pathname = usePathname();
  const s = useStore();
  // Dates are read only on the client (s is null while prerendering).
  const todayTotal = s ? sum(s.expenses.filter((e) => e.date === today())) : null;
  const overBy =
    s && s.monthlyBudget > 0
      ? sum(s.expenses.filter((e) => monthKey(e.date) === monthKey(today()))) - s.monthlyBudget
      : 0;

  return (
    <header className="sticky top-0 z-10 border-b border-line bg-bg/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2">
        <Link href="/" className="text-xl font-semibold tracking-tight text-ink">
          Budget Tracker
        </Link>
        <nav className="flex gap-1 text-[15px]">
          {NAV.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-md px-3 py-2.5 ${active ? "bg-ink text-bg" : "text-mute hover:bg-soft"}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <p className="ml-auto flex flex-wrap gap-x-4 text-sm text-mute">
          {overBy > 0 && (
            <Link href="/insights" className="font-semibold text-accent">
              ✕ Over budget by <span className="tabular-nums">{kd(overBy)}</span>
            </Link>
          )}
          <span>
            Today: <span className="font-semibold tabular-nums text-ink">{todayTotal === null ? "—" : kd(todayTotal)}</span>
          </span>
          <SyncBadge />
          <Account />
        </p>
      </div>
    </header>
  );
}

function Account() {
  const auth = useAuth();
  if (auth.status !== "signed-in") return null;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Link href="/profile" className="inline-flex items-center gap-1.5 font-medium text-ink hover:underline" title="Your profile">
        <AvatarImage userId={auth.userId} username={auth.username} size={24} />
        {auth.username}
      </Link>
      <button onClick={() => void signOut()} className="ml-2 text-primary underline">
        Sign out
      </button>
    </span>
  );
}

function SyncBadge() {
  const sync = useSync();
  if (!sync) return null;
  if (sync.mode === "local") return <span title="Not connected to Supabase">Saved in this browser</span>;
  const label = {
    loading: "Connecting to Supabase…",
    saving: "Saving…",
    ready: "✓ Saved to Supabase",
    error: "✕ Supabase error",
  }[sync.status];
  return (
    <span role="status" title={sync.error} className={sync.status === "error" ? "font-semibold text-accent" : undefined}>
      {label}
      {sync.status === "error" && (
        <button onClick={() => void refresh()} className="ml-2 underline">
          Retry
        </button>
      )}
    </span>
  );
}
