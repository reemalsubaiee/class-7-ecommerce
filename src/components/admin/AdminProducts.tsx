"use client";

import { useState, type FormEvent } from "react";
import { CATEGORIES, money, type Category, type Product } from "@/lib/products";
import { deleteProduct, restoreDefaultProducts, saveProduct, type State } from "@/lib/store";

type Draft = { id: string | null; name: string; price: string; category: Category; emoji: string; description: string };

const EMPTY: Draft = { id: null, name: "", price: "", category: "Groceries", emoji: "📦", description: "" };

function slug(name: string) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item";
  return `${base}-${Date.now().toString(36)}`;
}

export function AdminProducts({ s }: { s: State }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");

  function edit(p: Product) {
    setError("");
    setDraft({ id: p.id, name: p.name, price: String(p.price), category: p.category, emoji: p.emoji, description: p.description });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const price = Number(draft.price);
    if (!draft.name.trim()) return setError("Name is required.");
    if (!Number.isFinite(price) || price <= 0) return setError("Price must be more than 0.");
    saveProduct({
      id: draft.id ?? slug(draft.name),
      name: draft.name.trim(),
      price: Math.round(price * 100) / 100,
      category: draft.category,
      emoji: draft.emoji.trim() || "📦",
      description: draft.description.trim(),
    });
    setDraft(null);
  }

  function remove(p: Product) {
    if (window.confirm(`Delete "${p.name}"? It will also be removed from the cart. Past orders keep it.`)) {
      deleteProduct(p.id);
      if (draft?.id === p.id) setDraft(null);
    }
  }

  function restore() {
    if (window.confirm("Replace the catalog with the original 16 products? Your edits will be lost.")) {
      restoreDefaultProducts();
      setDraft(null);
    }
  }

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setError("");
    setDraft((d) => (d ? { ...d, [k]: v } : d));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-neutral-600">{s.products.length} products</p>
        <button onClick={restore} className="ml-auto text-sm text-neutral-500 hover:text-neutral-900">
          Restore defaults
        </button>
        <button
          onClick={() => {
            setError("");
            setDraft(EMPTY);
          }}
          className="rounded-lg bg-neutral-900 px-3 py-2 text-sm text-white hover:bg-neutral-700"
        >
          + Add product
        </button>
      </div>

      {draft && (
        <form onSubmit={submit} className="grid gap-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5 sm:grid-cols-6">
          <h2 className="font-semibold sm:col-span-6">{draft.id ? "Edit product" : "New product"}</h2>
          <Field label="Name" className="sm:col-span-3">
            <input value={draft.name} onChange={(e) => set("name", e.target.value)} className={INPUT} />
          </Field>
          <Field label="Price (USD)" className="sm:col-span-1">
            <input
              type="number"
              min="0"
              step="0.01"
              value={draft.price}
              onChange={(e) => set("price", e.target.value)}
              className={INPUT}
            />
          </Field>
          <Field label="Category" className="sm:col-span-1">
            <select value={draft.category} onChange={(e) => set("category", e.target.value as Category)} className={INPUT}>
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="Emoji" className="sm:col-span-1">
            <input value={draft.emoji} onChange={(e) => set("emoji", e.target.value)} className={INPUT} maxLength={4} />
          </Field>
          <Field label="Description" className="sm:col-span-6">
            <input value={draft.description} onChange={(e) => set("description", e.target.value)} className={INPUT} />
          </Field>
          <div className="flex items-center gap-3 sm:col-span-6">
            {error && <p role="alert" className="text-sm text-critical">✕ {error}</p>}
            <button type="button" onClick={() => setDraft(null)} className="ml-auto rounded-lg px-4 py-2 text-sm ring-1 ring-black/10">
              Cancel
            </button>
            <button className="rounded-lg bg-neutral-900 px-4 py-2 text-sm text-white hover:bg-neutral-700">
              {draft.id ? "Save changes" : "Add product"}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-black/5">
        <table className="w-full text-sm">
          <thead className="border-b border-black/5 text-left text-xs uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="px-4 py-3 font-medium">Product</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 text-right font-medium">Price</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-black/5">
            {s.products.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="text-xl" aria-hidden>{p.emoji}</span>
                    <div>
                      <p className="font-medium">{p.name}</p>
                      <p className="text-xs text-neutral-500">{p.description}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-neutral-600">{p.category}</td>
                <td className="px-4 py-3 text-right tabular-nums">{money(p.price)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <button onClick={() => edit(p)} className="mr-3 text-series hover:underline">
                    Edit
                  </button>
                  <button onClick={() => remove(p)} className="text-neutral-500 hover:text-critical">
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const INPUT = "w-full rounded-lg border border-black/10 px-3 py-2 outline-none focus:border-series";

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block space-y-1 ${className ?? ""}`}>
      <span className="text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}
