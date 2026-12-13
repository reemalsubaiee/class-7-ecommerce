"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { kd } from "@/lib/store";

export const INPUT =
  "w-full min-h-11 rounded-lg border border-line bg-card px-3 py-2 text-base text-ink outline-none focus:border-primary";
export const BTN = "min-h-11 rounded-lg px-4 text-[15px] font-medium";
export const BTN_PRI = `${BTN} bg-ink text-bg hover:opacity-90 disabled:opacity-40`;
export const BTN_GHOST = `${BTN} border border-line text-ink hover:bg-soft`;

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-line bg-card p-5 ${className}`}>{children}</section>;
}

export function Skeleton() {
  return <div className="h-64 animate-pulse rounded-2xl bg-soft" />;
}

/** How far over (or how much under) the monthly budget, as one headline number. */
export function BudgetStatus({ budget, spent, big = "text-[40px]" }: { budget: number; spent: number; big?: string }) {
  if (budget <= 0) {
    return (
      <>
        <p className="text-sm text-mute">Budget</p>
        <p className="mt-2 text-lg font-semibold">No budget set</p>
        <Link href="/insights" className="text-sm text-primary hover:underline">
          Set a monthly budget →
        </Link>
      </>
    );
  }
  const over = spent > budget;
  const pct = Math.round((spent / budget) * 100);
  return (
    <>
      <p className={`text-sm ${over ? "font-semibold text-accent" : "text-mute"}`}>
        {over ? "✕ Over budget by" : "Left in budget"}
      </p>
      <p className={`mt-1 ${big} font-semibold leading-tight tabular-nums ${over ? "text-accent" : "text-good"}`}>
        {kd(Math.abs(budget - spent))}
      </p>
      <p className="text-sm text-mute">
        {kd(spent)} of {kd(budget)} spent · {pct}% used
      </p>
    </>
  );
}

/** Budget used this month, with status shown by icon + label, not colour alone. */
export function BudgetMeter({ budget, spent }: { budget: number; spent: number }) {
  if (budget <= 0) return <p className="text-sm text-mute">No monthly budget set.</p>;
  const over = spent > budget;
  const close = !over && spent >= budget * 0.8;
  const st = over
    ? { icon: "✕", label: "Over budget", text: "text-accent", bar: "bg-accent" }
    : close
      ? { icon: "!", label: "Close to limit", text: "text-warn", bar: "bg-warn" }
      : { icon: "✓", label: "On track", text: "text-good", bar: "bg-primary" };
  const scale = Math.max(budget, spent);
  return (
    <div>
      <div className="mb-2 flex flex-wrap justify-between gap-2 text-sm">
        <span className={`font-semibold ${st.text}`}>
          <span aria-hidden className="mr-1">{st.icon}</span>
          {st.label}
        </span>
        <span className="tabular-nums text-mute">
          {kd(spent)} of {kd(budget)}
        </span>
      </div>
      <div
        className="relative h-3 overflow-hidden rounded-full bg-soft"
        role="meter"
        aria-label="Monthly budget used"
        aria-valuemin={0}
        aria-valuemax={budget}
        aria-valuenow={spent}
      >
        <div className={`absolute inset-y-0 left-0 rounded-r-[4px] ${st.bar}`} style={{ width: `${(spent / scale) * 100}%` }} />
        {over && <div className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: `${(budget / scale) * 100}%` }} />}
      </div>
      <p className="mt-2 text-[13px] text-mute">
        {over ? `${kd(spent - budget)} over` : `${kd(budget - spent)} left this month`}
      </p>
    </div>
  );
}
