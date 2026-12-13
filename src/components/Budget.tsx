"use client";

import { useState, type FormEvent } from "react";
import { CATEGORIES, money } from "@/lib/products";
import {
  cartTotal,
  isSameMonth,
  remaining,
  resetAll,
  round,
  setMonthlyBudget,
  spentThisMonth,
  useStore,
  type State,
} from "@/lib/store";
import { BudgetMeter } from "./BudgetMeter";

const monthFmt = new Intl.DateTimeFormat("en-US", { month: "short" });

function categoryTotals(s: State) {
  const totals = new Map<string, number>(CATEGORIES.map((c) => [c, 0]));
  for (const o of s.orders) {
    if (!isSameMonth(o.date)) continue;
    for (const l of o.lines) totals.set(l.category, (totals.get(l.category) ?? 0) + l.price * l.qty);
  }
  return [...totals.entries()]
    .map(([category, total]) => ({ category, total: round(total) }))
    .sort((a, b) => b.total - a.total);
}

function lastSixMonths(s: State) {
  const now = new Date();
  return Array.from({ length: 6 }, (_, i) => {
    const ref = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
    const total = s.orders
      .filter((o) => isSameMonth(o.date, ref))
      .reduce((sum, o) => sum + o.total, 0);
    return { label: monthFmt.format(ref), total: round(total), current: i === 5 };
  });
}

export function Budget() {
  const s = useStore();
  const [draft, setDraft] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (!s) return <div className="h-64 animate-pulse rounded-2xl bg-white" />;

  const spent = spentThisMonth(s);
  const left = remaining(s);
  const monthOrders = s.orders.filter((o) => isSameMonth(o.date)).length;
  const value = draft ?? String(s.monthlyBudget);

  function save(e: FormEvent) {
    e.preventDefault();
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return;
    setMonthlyBudget(n);
    setDraft(null);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1500);
  }

  function reset() {
    if (window.confirm("Delete your budget, cart and all orders from this browser? This can't be undone.")) {
      resetAll();
      setDraft(null);
    }
  }

  const cats = categoryTotals(s);
  const catMax = Math.max(...cats.map((c) => c.total), 1);
  const months = lastSixMonths(s);
  const monthMax = Math.max(...months.map((m) => m.total), s.monthlyBudget, 1);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Budget</h1>

      <section className="grid gap-6 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-black/5 md:grid-cols-[280px_1fr]">
        <form onSubmit={save} className="space-y-2">
          <label htmlFor="budget" className="block text-sm font-medium">
            Monthly budget (USD)
          </label>
          <div className="flex gap-2">
            <input
              id="budget"
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              value={value}
              onChange={(e) => setDraft(e.target.value)}
              className="w-full rounded-lg border border-black/10 px-3 py-2 tabular-nums outline-none focus:border-series"
            />
            <button className="rounded-lg bg-neutral-900 px-4 py-2 text-sm text-white hover:bg-neutral-700">
              {saved ? "Saved ✓" : "Save"}
            </button>
          </div>
          <p className="text-xs text-neutral-500">Resets automatically each calendar month.</p>
        </form>
        <BudgetMeter budget={s.monthlyBudget} spent={spent} pending={cartTotal(s)} />
      </section>

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Budget" value={money(s.monthlyBudget)} />
        <Stat label="Spent this month" value={money(spent)} />
        <Stat label="Left" value={money(left)} tone={left < 0 ? "text-critical" : undefined} />
        <Stat label="Orders this month" value={String(monthOrders)} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-black/5">
          <h2 className="font-semibold">Spending by category</h2>
          <p className="mb-4 text-sm text-neutral-500">This month</p>
          {spent === 0 ? (
            <p className="py-8 text-center text-sm text-neutral-500">No purchases this month yet.</p>
          ) : (
            <ul className="space-y-3">
              {cats.map((c) => (
                <li
                  key={c.category}
                  className="group grid grid-cols-[96px_1fr_72px] items-center gap-3 text-sm"
                  title={`${c.category}: ${money(c.total)} (${Math.round((c.total / spent) * 100)}% of spending)`}
                >
                  <span className="text-neutral-700">{c.category}</span>
                  <span className="h-4 rounded-r-[4px] bg-neutral-100">
                    <span
                      className="block h-full rounded-r-[4px] bg-series group-hover:opacity-80"
                      style={{ width: `${(c.total / catMax) * 100}%` }}
                    />
                  </span>
                  <span className="text-right tabular-nums text-neutral-700">{money(c.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-black/5">
          <h2 className="font-semibold">Monthly spending</h2>
          <p className="mb-4 text-sm text-neutral-500">
            Last 6 months · dashed line is your current budget ({money(s.monthlyBudget)})
          </p>
          <div className="relative h-44">
            <div
              className="absolute inset-x-0 border-t-2 border-dashed border-neutral-400"
              style={{ bottom: `calc(${(s.monthlyBudget / monthMax) * 100}% * 0.75 + 20px)` }}
              aria-hidden
            />
            <div className="absolute inset-0 grid grid-cols-6 items-end gap-3">
              {months.map((m) => (
                <div
                  key={m.label}
                  className="group flex h-full flex-col items-center justify-end"
                  title={`${m.label}: ${money(m.total)}`}
                >
                  <span className="mb-1 text-[11px] tabular-nums text-neutral-600 opacity-0 group-hover:opacity-100">
                    {money(m.total)}
                  </span>
                  <span
                    className={`w-full max-w-10 rounded-t-[4px] bg-series ${m.current ? "" : "opacity-60"} group-hover:opacity-100`}
                    style={{ height: `${(m.total / monthMax) * 75}%`, minHeight: m.total > 0 ? 2 : 0 }}
                  />
                  <span className={`mt-1 h-4 text-xs ${m.current ? "font-medium" : "text-neutral-500"}`}>
                    {m.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      <div className="text-right">
        <button onClick={reset} className="text-sm text-neutral-500 hover:text-critical">
          Reset all data
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-black/5">
      <p className="text-xs text-neutral-500">{label}</p>
      <p className={`mt-1 text-xl font-semibold tabular-nums ${tone ?? ""}`}>{value}</p>
    </div>
  );
}
