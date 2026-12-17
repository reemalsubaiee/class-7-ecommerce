"use client";

import { useState } from "react";
import { dayLabel, kd, sum, today, type AnyExpense, type AppUser } from "@/lib/store";
import { Card } from "./ui";

type Period = "month" | "all";
type Item = { label: string; fils: number; count: number };

/** Groups expenses by a key and sorts the groups by amount, largest first. */
function group(list: AnyExpense[], key: (e: AnyExpense) => string): Item[] {
  const m = new Map<string, Item>();
  for (const e of list) {
    const k = key(e);
    const it = m.get(k) ?? { label: k, fils: 0, count: 0 };
    it.fils += e.fils;
    it.count += 1;
    m.set(k, it);
  }
  return [...m.values()].sort((a, b) => b.fils - a.fils);
}

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

function monthLabel(key: string, style: "short" | "long" = "short") {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString("en-US", { month: style });
}

/** The last n month keys ("YYYY-MM"), oldest first, ending with this month. */
function lastMonths(n: number) {
  const [y, m] = today().split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(y, m - 1 - (n - 1 - i), 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card>
      <p className="text-sm text-mute">{label}</p>
      <p className="mt-1 truncate text-2xl font-semibold tabular-nums" title={value}>
        {value}
      </p>
      {note && <p className="mt-0.5 truncate text-[13px] text-mute" title={note}>{note}</p>}
    </Card>
  );
}

/** Horizontal bars: one colour, value and share written next to each bar. */
function Bars({ items, total, empty }: { items: Item[]; total: number; empty: string }) {
  if (!items.length) return <p className="py-6 text-center text-sm text-mute">{empty}</p>;
  const max = Math.max(...items.map((i) => i.fils), 1);
  return (
    <ul className="space-y-3">
      {items.map((i) => (
        <li
          key={i.label}
          title={`${i.label}: ${kd(i.fils)} · ${pct(i.fils, total)}% · ${i.count} expense${i.count === 1 ? "" : "s"}`}
          className="group"
        >
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate">{i.label}</span>
            <span className="shrink-0 tabular-nums">
              <span className="font-medium">{kd(i.fils)}</span>
              <span className="text-mute"> · {pct(i.fils, total)}%</span>
            </span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-soft">
            <div
              className="h-2 rounded-full bg-primary transition-opacity group-hover:opacity-80"
              style={{ width: `${Math.max((i.fils / max) * 100, 1.5)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Admin only: a dashboard over every user's expenses.
 * "This month" or "All time" changes every number and breakdown except the 6-month trend.
 */
export function AdminDashboard({ rows, users }: { rows: AnyExpense[] | null; users: AppUser[] }) {
  const [period, setPeriod] = useState<Period>("month");
  const thisMonth = today().slice(0, 7);

  if (rows === null) return <div className="h-64 animate-pulse rounded-2xl bg-soft" />;

  const list = period === "month" ? rows.filter((e) => e.date.startsWith(thisMonth)) : rows;
  const total = sum(list);
  const active = new Set(list.map((e) => e.userId));
  const byCategory = group(list, (e) => e.category);
  const byUser = group(list, (e) => e.username);
  const byPay = group(list, (e) => e.paidWith ?? "Not recorded");
  const top = byCategory[0];
  const topUser = byUser[0];
  const biggest = list.reduce<AnyExpense | null>((b, e) => (!b || e.fils > b.fils ? e : b), null);
  const withPhoto = list.filter((e) => e.receiptPath).length;
  const idle = users.filter((u) => !active.has(u.userId)).map((u) => u.username);

  const months = lastMonths(6).map((k) => {
    const inMonth = rows.filter((e) => e.date.startsWith(k));
    return { key: k, fils: sum(inMonth), count: inMonth.length };
  });
  const maxMonth = Math.max(...months.map((m) => m.fils), 1);
  const recent = [...rows].sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);
  const periodName = period === "month" ? `in ${monthLabel(thisMonth, "long")}` : "all time";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Dashboard</h2>
          <p className="text-sm text-mute">Everyone&apos;s expenses, {periodName}.</p>
        </div>
        <div role="group" aria-label="Period" className="inline-flex rounded-lg border border-line p-0.5">
          {(
            [
              ["month", "This month"],
              ["all", "All time"],
            ] as const
          ).map(([p, label]) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              aria-pressed={period === p}
              className={`min-h-10 rounded-md px-4 text-sm font-medium ${period === p ? "bg-ink text-bg" : "text-mute hover:text-ink"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Tile label="Total spent" value={kd(total)} note={`${list.length} expense${list.length === 1 ? "" : "s"}`} />
        <Tile label="Users" value={String(users.length)} note={`${active.size} with spending ${periodName}`} />
        <Tile
          label="Most spent on"
          value={top ? top.label : "—"}
          note={top ? `${kd(top.fils)} · ${pct(top.fils, total)}% of spending` : "No spending yet"}
        />
        <Tile
          label="Biggest spender"
          value={topUser ? topUser.label : "—"}
          note={topUser ? `${kd(topUser.fils)} · ${pct(topUser.fils, total)}%` : "No spending yet"}
        />
        <Tile label="Average expense" value={kd(list.length ? Math.round(total / list.length) : 0)} />
        <Tile
          label="Average per active user"
          value={kd(active.size ? Math.round(total / active.size) : 0)}
        />
        <Tile
          label="Biggest expense"
          value={biggest ? kd(biggest.fils) : "—"}
          note={biggest ? `${biggest.description} · ${biggest.username}` : undefined}
        />
        <Tile
          label="With a receipt photo"
          value={`${withPhoto} of ${list.length}`}
          note={`${pct(withPhoto, list.length)}% of expenses`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-4">
          <div>
            <h3 className="font-semibold">Spending by category</h3>
            <p className="text-[13px] text-mute">Most consumed first.</p>
          </div>
          <Bars items={byCategory} total={total} empty="No expenses in this period." />
        </Card>

        <Card className="space-y-4">
          <div>
            <h3 className="font-semibold">Spending by user</h3>
            <p className="text-[13px] text-mute">
              {idle.length ? `No spending ${periodName}: ${idle.join(", ")}.` : "Every user has spending in this period."}
            </p>
          </div>
          <Bars items={byUser} total={total} empty="No expenses in this period." />
        </Card>

        <Card className="space-y-4">
          <div>
            <h3 className="font-semibold">Paid with</h3>
            <p className="text-[13px] text-mute">How people pay.</p>
          </div>
          <Bars items={byPay} total={total} empty="No expenses in this period." />
        </Card>

        <Card className="space-y-4">
          <div>
            <h3 className="font-semibold">Last 6 months</h3>
            <p className="text-[13px] text-mute">Everyone&apos;s spending per month.</p>
          </div>
          <div className="flex h-44 items-end gap-2" role="list" aria-label="Spending per month">
            {months.map((m) => (
              <div
                key={m.key}
                role="listitem"
                title={`${monthLabel(m.key, "long")}: ${kd(m.fils)} · ${m.count} expense${m.count === 1 ? "" : "s"}`}
                className="group flex h-full flex-1 flex-col items-center justify-end gap-1"
              >
                <span className="text-[11px] tabular-nums text-mute">{m.fils ? (m.fils / 1000).toFixed(1) : ""}</span>
                <div className="flex w-full flex-1 items-end justify-center">
                  <div
                    className={`w-full max-w-12 rounded-t bg-primary transition-opacity group-hover:opacity-80 ${m.key === thisMonth ? "" : "opacity-60"}`}
                    style={{ height: `${(m.fils / maxMonth) * 100}%`, minHeight: m.fils ? 4 : 0 }}
                  />
                </div>
                <span className={`text-[12px] ${m.key === thisMonth ? "font-semibold text-ink" : "text-mute"}`}>
                  {monthLabel(m.key)}
                </span>
              </div>
            ))}
          </div>
          <p className="text-[12px] text-mute">Amounts in KD. This month is the darker bar.</p>
        </Card>
      </div>

      <Card className="p-0">
        <div className="border-b border-line px-5 py-4">
          <h3 className="font-semibold">Latest activity</h3>
          <p className="text-[13px] text-mute">The most recently added expenses, from anyone.</p>
        </div>
        {recent.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-mute">No expenses yet.</p>
        ) : (
          <ul>
            {recent.map((e) => (
              <li key={e.id} className="flex items-center gap-3 border-t border-line px-5 py-2.5 first:border-t-0">
                <span className="min-w-0 flex-1 truncate text-sm">
                  <span className="font-medium">{e.username}</span> added {e.description}
                  <span className="text-mute"> · {e.category} · {dayLabel(e.date)}</span>
                </span>
                {e.receiptPath && <span title="Has a receipt photo">📷</span>}
                <span className="text-sm font-semibold tabular-nums">{kd(e.fils)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
