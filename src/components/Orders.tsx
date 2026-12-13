"use client";

import Link from "next/link";
import { money } from "@/lib/products";
import { deleteOrder, isSameMonth, useStore } from "@/lib/store";

const dateFmt = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export function Orders() {
  const s = useStore();
  if (!s) return <div className="h-64 animate-pulse rounded-2xl bg-white" />;

  if (s.orders.length === 0) {
    return (
      <div className="py-20 text-center">
        <h1 className="text-xl font-semibold">No orders yet</h1>
        <Link href="/" className="mt-4 inline-block text-sm text-series hover:underline">
          Start shopping →
        </Link>
      </div>
    );
  }

  function cancel(id: string) {
    if (window.confirm(`Cancel ${id}? Its amount will be removed from your spending.`)) {
      deleteOrder(id);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Orders</h1>
      {s.orders.map((o) => (
        <article key={o.id} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
          <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="font-mono text-sm font-semibold">{o.id}</h2>
            <span className="text-sm text-neutral-500">{dateFmt.format(new Date(o.date))}</span>
            {isSameMonth(o.date) && (
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-700">This month</span>
            )}
            <span className="ml-auto font-semibold tabular-nums">{money(o.total)}</span>
          </header>
          <ul className="mt-3 space-y-1 text-sm text-neutral-700">
            {o.lines.map((l) => (
              <li key={l.productId} className="flex justify-between">
                <span>
                  {l.qty} × {l.name} <span className="text-neutral-400">· {l.category}</span>
                </span>
                <span className="tabular-nums">{money(l.price * l.qty)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 text-right">
            <button onClick={() => cancel(o.id)} className="text-sm text-neutral-500 hover:text-critical">
              Cancel order
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}
