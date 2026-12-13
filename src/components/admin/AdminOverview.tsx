"use client";

import { money } from "@/lib/products";
import { isSameMonth, round, type State } from "@/lib/store";

export function AdminOverview({ s }: { s: State }) {
  const revenue = round(s.orders.reduce((sum, o) => sum + o.total, 0));
  const monthRevenue = round(s.orders.filter((o) => isSameMonth(o.date)).reduce((sum, o) => sum + o.total, 0));
  const itemsSold = s.orders.reduce((n, o) => n + o.lines.reduce((m, l) => m + l.qty, 0), 0);
  const avg = s.orders.length ? round(revenue / s.orders.length) : 0;

  const byProduct = new Map<string, { name: string; qty: number; revenue: number }>();
  for (const o of s.orders) {
    for (const l of o.lines) {
      const cur = byProduct.get(l.productId) ?? { name: l.name, qty: 0, revenue: 0 };
      cur.qty += l.qty;
      cur.revenue += l.price * l.qty;
      byProduct.set(l.productId, cur);
    }
  }
  const top = [...byProduct.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  const topMax = Math.max(...top.map((t) => t.revenue), 1);

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Total revenue" value={money(revenue)} />
        <Stat label="Revenue this month" value={money(monthRevenue)} />
        <Stat label="Orders" value={String(s.orders.length)} />
        <Stat label="Items sold" value={String(itemsSold)} />
        <Stat label="Avg. order" value={money(avg)} />
      </section>

      <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-black/5">
        <h2 className="font-semibold">Top products</h2>
        <p className="mb-4 text-sm text-neutral-500">By revenue, all time</p>
        {top.length === 0 ? (
          <p className="py-8 text-center text-sm text-neutral-500">No sales yet.</p>
        ) : (
          <ul className="space-y-3">
            {top.map((t) => (
              <li
                key={t.name}
                className="group grid grid-cols-[160px_1fr_120px] items-center gap-3 text-sm"
                title={`${t.name}: ${money(t.revenue)} from ${t.qty} sold`}
              >
                <span className="truncate text-neutral-700">{t.name}</span>
                <span className="h-4 rounded-r-[4px] bg-neutral-100">
                  <span
                    className="block h-full rounded-r-[4px] bg-series group-hover:opacity-80"
                    style={{ width: `${(t.revenue / topMax) * 100}%` }}
                  />
                </span>
                <span className="text-right tabular-nums text-neutral-700">
                  {money(t.revenue)} <span className="text-neutral-400">· {t.qty}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-xs text-neutral-500">
        Catalog: {s.products.length} products. Shopper budget: {money(s.monthlyBudget)}/month.
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-black/5">
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}
