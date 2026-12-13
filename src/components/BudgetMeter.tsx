"use client";

import { money } from "@/lib/products";

type Props = {
  budget: number;
  spent: number;
  /** Amount in the cart that is not yet spent. */
  pending?: number;
};

export function budgetStatus(budget: number, used: number) {
  if (budget <= 0) return used > 0 ? "over" : "ok";
  if (used > budget) return "over";
  if (used >= budget * 0.8) return "warning";
  return "ok";
}

const STATUS = {
  ok: { label: "On track", icon: "✓", text: "text-good", bar: "bg-good" },
  warning: { label: "Close to limit", icon: "!", text: "text-warning", bar: "bg-warning" },
  over: { label: "Over budget", icon: "✕", text: "text-critical", bar: "bg-critical" },
} as const;

export function BudgetMeter({ budget, spent, pending = 0 }: Props) {
  const used = spent + pending;
  const status = STATUS[budgetStatus(budget, used)];
  const scale = Math.max(budget, used, 1);
  const spentPct = (spent / scale) * 100;
  const pendingPct = (pending / scale) * 100;
  const budgetPct = (budget / scale) * 100;

  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between text-sm">
        <span className={`font-medium ${status.text}`}>
          <span aria-hidden className="mr-1">{status.icon}</span>
          {status.label}
        </span>
        <span className="tabular-nums text-neutral-600">
          {money(used)} of {money(budget)}
        </span>
      </div>
      <div
        className="relative h-3 w-full overflow-hidden rounded-full bg-neutral-200"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={budget}
        aria-valuenow={used}
        aria-label="Budget used"
      >
        <div
          className={`absolute inset-y-0 left-0 ${status.bar}`}
          style={{ width: `${spentPct}%` }}
          title={`Spent: ${money(spent)}`}
        />
        {pending > 0 && (
          <div
            className={`hatch absolute inset-y-0 ${status.text} border-l-2 border-white`}
            style={{ left: `${spentPct}%`, width: `${pendingPct}%` }}
            title={`In cart: ${money(pending)}`}
          />
        )}
        {used > budget && (
          <div
            className="absolute inset-y-0 w-0.5 bg-neutral-900"
            style={{ left: `${budgetPct}%` }}
            title={`Budget: ${money(budget)}`}
          />
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-500">
        <span className="flex items-center gap-1.5">
          <span className={`inline-block h-2.5 w-2.5 rounded-sm ${status.bar}`} /> Spent {money(spent)}
        </span>
        {pending > 0 && (
          <span className="flex items-center gap-1.5">
            <span className={`hatch inline-block h-2.5 w-2.5 rounded-sm ${status.text}`} /> In cart{" "}
            {money(pending)}
          </span>
        )}
        <span>
          {budget - used >= 0
            ? `${money(budget - used)} left`
            : `${money(used - budget)} over`}
        </span>
      </div>
    </div>
  );
}
