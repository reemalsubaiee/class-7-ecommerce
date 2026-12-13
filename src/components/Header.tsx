"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { kd, sum, today, useStore } from "@/lib/store";

const NAV = [
  { href: "/", label: "Tracker" },
  { href: "/insights", label: "Insights" },
  { href: "/admin", label: "Admin" },
];

export function Header() {
  const pathname = usePathname();
  const s = useStore();
  // Dates are read only on the client (s is null while prerendering).
  const todayTotal = s ? sum(s.expenses.filter((e) => e.date === today())) : null;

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
        <p className="ml-auto text-sm text-mute">
          Today: <span className="font-semibold tabular-nums text-ink">{todayTotal === null ? "—" : kd(todayTotal)}</span>
        </p>
      </div>
    </header>
  );
}
