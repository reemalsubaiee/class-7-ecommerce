"use client";

import { useState, type FormEvent } from "react";
import { biggest, kd, monthKey, parseKd, setMonthlyBudget, sum, today, useStore } from "@/lib/store";
import { BTN_PRI, BudgetMeter, BudgetStatus, Card, INPUT, Skeleton } from "./ui";

const monthFmt = new Intl.DateTimeFormat("en-US", { month: "short" });

export function Insights() {
  const s = useStore();
  const [draft, setDraft] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  if (!s) return <Skeleton />;

  const thisMonth = monthKey(today());
  const month = s.expenses.filter((e) => monthKey(e.date) === thisMonth);
  const total = sum(month);
  const cats = s.categories
    .map((c) => ({ c, t: sum(month.filter((e) => e.category === c)) }))
    .filter((x) => x.t > 0)
    .sort((a, b) => b.t - a.t);
  const cmax = Math.max(...cats.map((c) => c.t), 1);

  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
    const key = today(d).slice(0, 7);
    return { key, label: monthFmt.format(d), t: sum(s.expenses.filter((e) => monthKey(e.date) === key)), now: i === 5 };
  });
  const mmax = Math.max(...months.map((m) => m.t), s.monthlyBudget, 1);
  const top = biggest(month);
  const days = Number(today().slice(8, 10));

  function save(e: FormEvent) {
    e.preventDefault();
    const text = draft ?? String(s!.monthlyBudget / 1000);
    if (text.trim() === "" || Number(text) === 0) {
      setMonthlyBudget(0);
    } else {
      const fils = parseKd(text);
      if (fils === null) return setMsg("Enter an amount, or 0 for no budget.");
      setMonthlyBudget(fils);
    }
    setDraft(null);
    setMsg("Saved ✓");
    window.setTimeout(() => setMsg(""), 1500);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[clamp(32px,5vw,48px)] font-semibold leading-[1.05] tracking-tight">
          {cats[0] ? `${cats[0].c} leads your spending this month` : "No spending this month yet"}
        </h1>
        <p className="mt-2 text-mute">
          {kd(total)} spent over {days} day{days === 1 ? "" : "s"} · about {kd(Math.round(total / days))} a day
          {top ? ` · biggest: ${top.description} (${kd(top.fils)})` : ""}
        </p>
      </div>

      <Card className="grid gap-6 md:grid-cols-[300px_minmax(0,1fr)] md:items-center">
        <form onSubmit={save} noValidate>
          <label className="block text-sm font-medium">
            Monthly budget (KD)
            <span className="mt-1 flex gap-2">
              <input
                type="number"
                min="0"
                step="0.001"
                inputMode="decimal"
                value={draft ?? String(s.monthlyBudget / 1000)}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setMsg("");
                }}
                className={`${INPUT} font-normal tabular-nums`}
              />
              <button className={BTN_PRI}>Save</button>
            </span>
          </label>
          <p className="mt-1 text-[13px] text-mute" role="status">
            {msg || "Set 0 for no budget. Starts fresh each month."}
          </p>
        </form>
        <div className="space-y-4">
          <div>
            <BudgetStatus budget={s.monthlyBudget} spent={total} big="text-[32px]" />
          </div>
          {s.monthlyBudget > 0 && <BudgetMeter budget={s.monthlyBudget} spent={total} />}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="text-lg font-semibold">By category</h2>
          <p className="mb-4 text-sm text-mute">This month</p>
          {cats.length === 0 ? (
            <p className="py-8 text-center text-mute">Nothing logged this month.</p>
          ) : (
            <ul className="space-y-2">
              {cats.map((c) => (
                <li
                  key={c.c}
                  className="group grid grid-cols-[90px_minmax(0,1fr)_auto] items-center gap-3 text-sm"
                  title={`${c.c}: ${kd(c.t)} (${Math.round((c.t / total) * 100)}%)`}
                >
                  <span>{c.c}</span>
                  <span className="h-4 rounded-r-[4px] bg-soft">
                    <span
                      className="block h-full rounded-r-[4px] bg-primary group-hover:opacity-80"
                      style={{ width: `${(c.t / cmax) * 100}%` }}
                    />
                  </span>
                  <span className="tabular-nums">
                    {kd(c.t)} <span className="text-mute">· {Math.round((c.t / total) * 100)}%</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h2 className="text-lg font-semibold">Month by month</h2>
          <p className="text-sm text-mute">
            Last 6 months{s.monthlyBudget > 0 ? ` · dashed line is your budget (${kd(s.monthlyBudget)})` : ""}
          </p>
          <div className="relative mt-4 h-48">
            {s.monthlyBudget > 0 && (
              <div
                aria-hidden
                className="absolute inset-x-0 border-t-2 border-dashed border-mute"
                style={{ bottom: `calc(${(s.monthlyBudget / mmax) * 100}% * 0.72 + 22px)` }}
              />
            )}
            <div className="absolute inset-0 grid grid-cols-6 items-end gap-3">
              {months.map((m) => (
                <div key={m.key} className="group flex h-full flex-col items-center justify-end" title={`${m.label}: ${kd(m.t)}`}>
                  <span className={`mb-1 text-xs tabular-nums text-mute ${m.now ? "" : "opacity-0 group-hover:opacity-100"}`}>
                    {kd(m.t).replace(" KD", "")}
                  </span>
                  <span
                    className={`w-full max-w-11 rounded-t-[4px] bg-primary ${m.now ? "" : "opacity-50 group-hover:opacity-100"}`}
                    style={{ height: `${(m.t / mmax) * 72}%`, minHeight: m.t > 0 ? 2 : 0 }}
                  />
                  <span className={`h-[22px] text-sm leading-[22px] ${m.now ? "font-semibold" : "text-mute"}`}>{m.label}</span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
