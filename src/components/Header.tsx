"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { money } from "@/lib/products";
import { cartCount, remaining, useStore } from "@/lib/store";

const NAV = [
  { href: "/", label: "Shop" },
  { href: "/cart", label: "Cart" },
  { href: "/orders", label: "Orders" },
  { href: "/budget", label: "Budget" },
  { href: "/admin", label: "Admin" },
];

export function Header() {
  const pathname = usePathname();
  const s = useStore();
  const left = s ? remaining(s) : null;
  const count = s ? cartCount(s) : 0;

  return (
    <header className="sticky top-0 z-10 border-b border-black/5 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <Link href="/" className="text-lg font-semibold tracking-tight">
          Budget<span className="text-series">Cart</span>
        </Link>
        <nav className="flex gap-1 text-sm">
          {NAV.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-md px-3 py-1.5 ${
                  active ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-100"
                }`}
              >
                {item.label}
                {item.href === "/cart" && count > 0 && (
                  <span className="ml-1.5 rounded-full bg-series px-1.5 text-xs text-white">{count}</span>
                )}
              </Link>
            );
          })}
        </nav>
        <Link
          href="/budget"
          className="ml-auto rounded-md border border-black/10 px-3 py-1.5 text-sm"
          title="Budget left this month"
        >
          <span className="text-neutral-500">Left this month: </span>
          <span
            className={`font-semibold tabular-nums ${
              left === null ? "" : left < 0 ? "text-critical" : "text-neutral-900"
            }`}
          >
            {left === null ? "—" : money(left)}
          </span>
        </Link>
      </div>
    </header>
  );
}
