"use client";

import Link from "next/link";
import { useState } from "react";
import { money } from "@/lib/products";
import {
  cartTotal,
  clearCart,
  findProduct,
  placeOrder,
  remaining,
  setQty,
  spentThisMonth,
  useStore,
  type Order,
} from "@/lib/store";
import { BudgetMeter } from "./BudgetMeter";

export function Cart() {
  const s = useStore();
  const [acknowledged, setAcknowledged] = useState(false);
  const [placed, setPlaced] = useState<Order | null>(null);

  if (!s) return <div className="h-64 animate-pulse rounded-2xl bg-white" />;

  if (placed) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-black/5">
        <p className="text-4xl" aria-hidden>🎉</p>
        <h1 className="mt-2 text-xl font-semibold">Order placed</h1>
        <p className="mt-1 text-sm text-neutral-600">
          {placed.id} · {money(placed.total)} was added to this month&apos;s spending.
        </p>
        <p className="mt-3 text-sm">
          {remaining(s) >= 0 ? (
            <>
              You have <strong className="tabular-nums">{money(remaining(s))}</strong> left this month.
            </>
          ) : (
            <span className="text-critical">
              You are <strong className="tabular-nums">{money(-remaining(s))}</strong> over budget this month.
            </span>
          )}
        </p>
        <div className="mt-6 flex justify-center gap-3 text-sm">
          <Link href="/" className="rounded-lg bg-neutral-900 px-4 py-2 text-white">
            Keep shopping
          </Link>
          <Link href="/orders" className="rounded-lg px-4 py-2 ring-1 ring-black/10">
            View orders
          </Link>
        </div>
      </div>
    );
  }

  const lines = s.cart.flatMap((l) => {
    const p = findProduct(s, l.productId);
    return p ? [{ ...l, product: p }] : [];
  });

  if (lines.length === 0) {
    return (
      <div className="py-20 text-center">
        <h1 className="text-xl font-semibold">Your cart is empty</h1>
        <Link href="/" className="mt-4 inline-block text-sm text-series hover:underline">
          Browse products →
        </Link>
      </div>
    );
  }

  const total = cartTotal(s);
  const left = remaining(s);
  const after = left - total;
  const overBudget = after < 0;

  function checkout() {
    if (overBudget && !acknowledged) return;
    const order = placeOrder();
    if (order) setPlaced(order);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <section className="rounded-2xl bg-white shadow-sm ring-1 ring-black/5">
        <div className="flex items-center justify-between border-b border-black/5 px-5 py-4">
          <h1 className="text-lg font-semibold">Cart</h1>
          <button onClick={clearCart} className="text-sm text-neutral-500 hover:text-critical">
            Clear cart
          </button>
        </div>
        <ul className="divide-y divide-black/5">
          {lines.map(({ product: p, qty }) => (
            <li key={p.id} className="flex items-center gap-4 px-5 py-4">
              <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-neutral-100 text-2xl" aria-hidden>
                {p.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{p.name}</p>
                <p className="text-sm text-neutral-500 tabular-nums">{money(p.price)} each</p>
              </div>
              <div className="flex items-center rounded-lg ring-1 ring-black/10">
                <button
                  onClick={() => setQty(p.id, qty - 1)}
                  className="px-2.5 py-1 text-neutral-600 hover:bg-neutral-100"
                  aria-label={`Decrease ${p.name}`}
                >
                  −
                </button>
                <span className="w-8 text-center text-sm tabular-nums">{qty}</span>
                <button
                  onClick={() => setQty(p.id, qty + 1)}
                  className="px-2.5 py-1 text-neutral-600 hover:bg-neutral-100"
                  aria-label={`Increase ${p.name}`}
                >
                  +
                </button>
              </div>
              <p className="w-20 text-right font-medium tabular-nums">{money(p.price * qty)}</p>
              <button
                onClick={() => setQty(p.id, 0)}
                className="text-neutral-400 hover:text-critical"
                aria-label={`Remove ${p.name}`}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      </section>

      <aside className="h-fit space-y-5 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
        <h2 className="font-semibold">Summary</h2>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-neutral-600">Cart total</dt>
            <dd className="font-medium tabular-nums">{money(total)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-neutral-600">Budget left now</dt>
            <dd className="tabular-nums">{money(left)}</dd>
          </div>
          <div className="flex justify-between border-t border-black/5 pt-2">
            <dt className="text-neutral-600">Left after checkout</dt>
            <dd className={`font-semibold tabular-nums ${overBudget ? "text-critical" : "text-good"}`}>
              {money(after)}
            </dd>
          </div>
        </dl>

        <BudgetMeter budget={s.monthlyBudget} spent={spentThisMonth(s)} pending={total} />

        {overBudget && (
          <div className="rounded-lg bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">
            <p className="font-medium">✕ This order goes {money(-after)} over your budget.</p>
            <label className="mt-2 flex items-start gap-2">
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
                className="mt-0.5"
              />
              <span>I understand and want to check out anyway.</span>
            </label>
          </div>
        )}

        <button
          onClick={checkout}
          disabled={overBudget && !acknowledged}
          className="w-full rounded-lg bg-neutral-900 py-2.5 font-medium text-white hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Place order · {money(total)}
        </button>
        <p className="text-center text-xs text-neutral-500">Demo checkout — no payment is taken.</p>
      </aside>
    </div>
  );
}
