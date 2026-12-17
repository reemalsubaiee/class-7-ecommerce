"use client";

import { useEffect, useState } from "react";
import {
  PAYMENT_METHODS,
  adminDeleteExpense,
  adminUpdateExpense,
  dayLabel,
  isPaymentMethod,
  kd,
  loadAllExpenses,
  parseKd,
  sum,
  today,
  type AnyExpense,
} from "@/lib/store";
import { ReceiptPicture } from "./Tracker";
import { BTN, BTN_GHOST, BTN_PRI, Card, INPUT } from "./ui";

type Draft = { description: string; amount: string; category: string; date: string; paidWith: string };

/**
 * Admin only: every user's expenses, with Edit and Delete on each.
 * Users can't change or delete expenses; the database lets only admins do it.
 * Deleting an expense never deletes its receipt photo file from the bucket.
 */
export function AllExpenses({ categories }: { categories: string[] }) {
  const [rows, setRows] = useState<AnyExpense[] | null>(null);
  const [error, setError] = useState("");
  const [who, setWho] = useState("Everyone");
  const [editing, setEditing] = useState<{ id: string; draft: Draft } | null>(null);
  const [editError, setEditError] = useState("");
  const [confirm, setConfirm] = useState<AnyExpense | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await loadAllExpenses();
    setRows(res.rows);
    setError(res.error ?? "");
  }

  useEffect(() => {
    let live = true;
    void loadAllExpenses().then((res) => {
      if (!live) return;
      setRows(res.rows);
      setError(res.error ?? "");
    });
    return () => {
      live = false;
    };
  }, []);

  const users = [...new Set((rows ?? []).map((r) => r.username))].sort();
  const shown = (rows ?? []).filter((r) => who === "Everyone" || r.username === who);

  function startEdit(e: AnyExpense) {
    setEditError("");
    setEditing({
      id: e.id,
      draft: {
        description: e.description,
        amount: (e.fils / 1000).toFixed(3),
        category: e.category,
        date: e.date,
        paidWith: e.paidWith ?? "",
      },
    });
  }

  async function save(e: AnyExpense) {
    if (!editing) return;
    const d = editing.draft;
    const fils = parseKd(d.amount);
    if (!d.description.trim()) return setEditError("Add a short description.");
    if (fils === null) return setEditError("Enter an amount above 0, like 3.500.");
    if (!d.date || d.date > today()) return setEditError("Pick a date that isn't in the future.");
    setBusy(true);
    const err = await adminUpdateExpense({
      ...e,
      description: d.description.trim(),
      fils,
      category: d.category,
      date: d.date,
      paidWith: isPaymentMethod(d.paidWith) ? d.paidWith : null,
    });
    setBusy(false);
    if (err) return setEditError(err);
    setEditing(null);
    await load();
  }

  async function remove(e: AnyExpense) {
    setBusy(true);
    const err = await adminDeleteExpense(e);
    setBusy(false);
    setConfirm(null);
    if (err) setError(err);
    await load();
  }

  const setDraft = (k: keyof Draft, v: string) => editing && setEditing({ ...editing, draft: { ...editing.draft, [k]: v } });

  return (
    <Card className="p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="text-lg font-semibold">Everyone&apos;s expenses</h2>
          <p className="text-[13px] text-mute">
            Only admins see this. Users can&apos;t edit or delete their expenses; you can. Deleting keeps the photo file.
          </p>
        </div>
        <label className="text-sm">
          <span className="sr-only">Show</span>
          <select value={who} onChange={(e) => setWho(e.target.value)} className={`${INPUT} min-w-40`}>
            <option>Everyone</option>
            {users.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <p role="alert" className="px-5 pt-3 text-sm text-accent">
          ✕ {error}
        </p>
      )}

      {rows === null ? (
        <p className="px-5 py-10 text-center text-mute">Loading…</p>
      ) : shown.length === 0 ? (
        <p className="px-5 py-10 text-center text-mute">No expenses yet.</p>
      ) : (
        <>
          <p className="border-b border-line bg-soft/60 px-5 py-2 text-[13px] text-mute">
            {shown.length} expense{shown.length === 1 ? "" : "s"} · {kd(sum(shown))}
          </p>
          <ul>
            {shown.map((e) =>
              editing?.id === e.id ? (
                <li key={e.id} className="space-y-3 border-t border-line bg-primary/5 px-5 py-4 first:border-t-0">
                  <p className="text-[13px] text-mute">
                    Editing <span className="font-medium text-ink">{e.username}</span>&apos;s expense
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm font-medium">
                      What was it?
                      <input
                        value={editing.draft.description}
                        onChange={(ev) => setDraft("description", ev.target.value)}
                        className={`${INPUT} mt-1 font-normal`}
                      />
                    </label>
                    <label className="block text-sm font-medium">
                      Amount (KD)
                      <input
                        value={editing.draft.amount}
                        onChange={(ev) => setDraft("amount", ev.target.value)}
                        inputMode="decimal"
                        type="number"
                        min="0"
                        step="0.001"
                        className={`${INPUT} mt-1 font-normal tabular-nums`}
                      />
                    </label>
                    <label className="block text-sm font-medium">
                      Category
                      <select
                        value={editing.draft.category}
                        onChange={(ev) => setDraft("category", ev.target.value)}
                        className={`${INPUT} mt-1 font-normal`}
                      >
                        {categories.map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-sm font-medium">
                      Date
                      <input
                        type="date"
                        value={editing.draft.date}
                        max={today()}
                        onChange={(ev) => setDraft("date", ev.target.value)}
                        className={`${INPUT} mt-1 font-normal`}
                      />
                    </label>
                    <label className="block text-sm font-medium">
                      Paid with
                      <select
                        value={editing.draft.paidWith}
                        onChange={(ev) => setDraft("paidWith", ev.target.value)}
                        className={`${INPUT} mt-1 font-normal`}
                      >
                        <option value="">Not recorded</option>
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m}>{m}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {editError && (
                    <p role="alert" className="text-sm text-accent">
                      ✕ {editError}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button onClick={() => void save(e)} disabled={busy} className={BTN_PRI}>
                      Save changes
                    </button>
                    <button onClick={() => setEditing(null)} disabled={busy} className={BTN_GHOST}>
                      Cancel
                    </button>
                  </div>
                </li>
              ) : (
                <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-5 py-3 first:border-t-0">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate">{e.description}</p>
                    <p className="text-[13px] text-mute">
                      <span className="font-medium text-ink">{e.username}</span> · {dayLabel(e.date)} · {e.category}
                      {e.paidWith ? ` · ${e.paidWith}` : ""}
                    </p>
                  </div>
                  {e.receiptPath && <ReceiptPicture path={e.receiptPath} />}
                  <span className="font-semibold tabular-nums">{kd(e.fils)}</span>
                  <span className="flex">
                    <button onClick={() => startEdit(e)} disabled={busy} className="min-h-11 px-2 text-sm text-primary hover:underline">
                      Edit
                    </button>
                    <button
                      onClick={() => setConfirm(e)}
                      disabled={busy}
                      className="min-h-11 px-2 text-sm text-mute hover:text-accent"
                      aria-label={`Delete ${e.username}'s ${e.description}`}
                    >
                      Delete
                    </button>
                  </span>
                </li>
              ),
            )}
          </ul>
        </>
      )}

      {confirm && (
        <div className="fixed inset-0 z-30 grid place-items-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="del-dlg">
          <div className="w-full max-w-sm space-y-4 rounded-2xl bg-card p-6">
            <h2 id="del-dlg" className="text-lg font-semibold">
              Delete {confirm.username}&apos;s “{confirm.description}”?
            </h2>
            <p className="text-sm text-mute">
              {kd(confirm.fils)} on {dayLabel(confirm.date)}. This can&apos;t be undone.
              {confirm.receiptPath ? " The receipt photo file stays in the bucket." : ""}
            </p>
            <div className="flex justify-end gap-2">
              <button autoFocus onClick={() => setConfirm(null)} className={BTN_GHOST}>
                Keep it
              </button>
              <button onClick={() => void remove(confirm)} disabled={busy} className={`${BTN} bg-accent text-white`}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
