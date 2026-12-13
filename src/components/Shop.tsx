"use client";

import Link from "next/link";
import { useState } from "react";
import { CATEGORIES, DEFAULT_PRODUCTS, money, type Category } from "@/lib/products";
import { addToCart, cartTotal, remaining, spentThisMonth, useStore } from "@/lib/store";
import { BudgetMeter } from "./BudgetMeter";

export function Shop() {
  const s = useStore();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category | "All">("All");
  const [justAdded, setJustAdded] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const products = (s?.products ?? DEFAULT_PRODUCTS).filter(
    (p) =>
      (category === "All" || p.category === category) &&
      (!q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)),
  );

  // Budget still free after what is already in the cart.
  const room = s ? remaining(s) - cartTotal(s) : null;

  function add(id: string) {
    addToCart(id);
    setJustAdded(id);
    window.setTimeout(() => setJustAdded((cur) => (cur === id ? null : cur)), 1200);
  }

  return (
    <div className="space-y-8">
      <section className="grid gap-6 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-black/5 md:grid-cols-[1fr_1.2fr] md:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Shop smart, stay on budget</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Every item you add is checked against what&apos;s left of your monthly budget.{" "}
            <Link href="/budget" className="text-series underline-offset-2 hover:underline">
              Change budget
            </Link>
          </p>
        </div>
        {s ? (
          <BudgetMeter budget={s.monthlyBudget} spent={spentThisMonth(s)} pending={cartTotal(s)} />
        ) : (
          <div className="h-14 animate-pulse rounded-lg bg-neutral-100" />
        )}
      </section>

      <section className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search products…"
          aria-label="Search products"
          className="w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-sm outline-none focus:border-series sm:max-w-xs"
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
          {(["All", ...CATEGORIES] as const).map((c) => (
            <button
              key={c}
              onClick={() => setCategory(c)}
              aria-pressed={category === c}
              className={`rounded-full px-3 py-1 text-sm ring-1 ${
                category === c
                  ? "bg-neutral-900 text-white ring-neutral-900"
                  : "bg-white text-neutral-700 ring-black/10 hover:bg-neutral-50"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </section>

      {products.length === 0 ? (
        <p className="py-16 text-center text-sm text-neutral-500">No products match your search.</p>
      ) : (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {products.map((p) => {
            const overBudget = room !== null && p.price > room;
            return (
              <article
                key={p.id}
                className="flex flex-col rounded-xl bg-white p-4 shadow-sm ring-1 ring-black/5"
              >
                <div className="mb-3 flex h-28 items-center justify-center rounded-lg bg-neutral-100 text-5xl">
                  <span aria-hidden>{p.emoji}</span>
                </div>
                <p className="text-xs uppercase tracking-wide text-neutral-500">{p.category}</p>
                <h2 className="font-medium">{p.name}</h2>
                <p className="mt-0.5 text-sm text-neutral-600">{p.description}</p>
                <div className="mt-auto flex items-end justify-between pt-4">
                  <div>
                    <p className="text-lg font-semibold tabular-nums">{money(p.price)}</p>
                    {overBudget && (
                      <p className="text-xs font-medium text-critical">✕ Over your remaining budget</p>
                    )}
                  </div>
                  <button
                    onClick={() => add(p.id)}
                    disabled={!s}
                    className="rounded-lg bg-neutral-900 px-3 py-1.5 text-sm text-white hover:bg-neutral-700 disabled:opacity-40"
                  >
                    {justAdded === p.id ? "Added ✓" : "Add to cart"}
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
