"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  addExpense,
  biggest,
  dayLabel,
  deleteExpense,
  kd,
  monthKey,
  parseKd,
  restoreExpense,
  sum,
  today,
  updateExpense,
  PAYMENT_METHODS,
  isPaymentMethod,
  useStore,
  type Expense,
} from "@/lib/store";
import { deleteReceipt, readReceipt, receiptUrl, uploadReceipt } from "@/lib/receipts";
import { supabaseConfigured } from "@/lib/supabase";
import { BTN_GHOST, BTN_PRI, BudgetMeter, BudgetStatus, Card, INPUT, Skeleton } from "./ui";

type Form = { description: string; amount: string; category: string; date: string; paidWith: string; receiptPath: string };
type ReceiptStatus = { state: "idle" | "uploading" | "reading" | "done" | "error"; msg?: string };

export function Tracker() {
  const s = useStore();
  const [filter, setFilter] = useState<string>("All");
  const [form, setForm] = useState<Form | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [undo, setUndo] = useState<Expense | null>(null);
  const [receipt, setReceipt] = useState<ReceiptStatus>({ state: "idle" });
  const undoTimer = useRef<number | undefined>(undefined);

  if (!s) return <Skeleton />;

  const t = today();
  const thisMonth = monthKey(t);
  const blank: Form = { description: "", amount: "", category: s.categories[0] ?? "Other", date: t, paidWith: "", receiptPath: "" };
  const f: Form = form ?? blank;
  const busyReceipt = receipt.state === "uploading" || receipt.state === "reading";
  const one = filter !== "All";
  const list = one ? s.expenses.filter((e) => e.category === filter) : s.expenses;
  const todayList = list.filter((e) => e.date === t);
  const monthList = list.filter((e) => monthKey(e.date) === thisMonth);
  const top = biggest(monthList);
  const monthTotal = sum(s.expenses.filter((e) => monthKey(e.date) === thisMonth));
  const hasSamples = s.expenses.some((e) => e.sample);

  const groups = new Map<string, Expense[]>();
  for (const e of [...list].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)) {
    groups.set(e.date, [...(groups.get(e.date) ?? []), e]);
  }

  const set = (k: keyof Form, v: string) => {
    setError("");
    setForm({ ...f, [k]: v });
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    const fils = parseKd(f.amount);
    if (!f.description.trim()) return setError("Add a short description, like “Lunch at a café”.");
    if (fils === null) return setError("Enter an amount above 0, like 3.500.");
    if (!f.date) return setError("Pick a date.");
    const data = {
      description: f.description.trim(),
      fils,
      category: f.category,
      date: f.date,
      paidWith: isPaymentMethod(f.paidWith) ? f.paidWith : null,
      receiptPath: f.receiptPath || null,
    };
    if (busyReceipt) return setError("Wait for the receipt to finish reading.");
    if (editingId) updateExpense(editingId, data);
    else addExpense(data);
    setEditingId(null);
    setReceipt({ state: "idle" });
    setForm({ description: "", amount: "", category: f.category, date: f.date, paidWith: f.paidWith, receiptPath: "" });
    document.getElementById("desc")?.focus();
  }

  function edit(e: Expense) {
    setEditingId(e.id);
    setError("");
    setReceipt({ state: "idle" });
    setForm({
      description: e.description,
      amount: (e.fils / 1000).toFixed(3),
      category: e.category,
      date: e.date,
      paidWith: e.paidWith ?? "",
      receiptPath: e.receiptPath ?? "",
    });
    const el = document.getElementById("desc");
    el?.focus();
    el?.scrollIntoView({ block: "center" });
  }

  function cancelEdit() {
    setEditingId(null);
    setForm(null);
    setError("");
    setReceipt({ state: "idle" });
  }

  /** Upload the photo, then fill in the form from what the receipt reader finds. */
  async function pickReceipt(file: File) {
    setError("");
    setReceipt({ state: "uploading" });
    let path: string;
    try {
      path = await uploadReceipt(file);
    } catch (err) {
      return setReceipt({ state: "error", msg: err instanceof Error ? err.message : "Upload failed." });
    }
    setForm((prev) => ({ ...(prev ?? blank), receiptPath: path }));
    setReceipt({ state: "reading" });
    const { reading, error: why } = await readReceipt(path);
    setForm((prev) => {
      const cur = { ...(prev ?? blank), receiptPath: path };
      return {
        ...cur,
        amount: reading.fils ? (reading.fils / 1000).toFixed(3) : cur.amount,
        category: reading.category && s!.categories.includes(reading.category) ? reading.category : cur.category,
        description: cur.description.trim() || reading.merchant || cur.description,
        date: reading.date && reading.date <= t ? reading.date : cur.date,
      };
    });
    setReceipt(
      why
        ? { state: "error", msg: `Receipt saved, but: ${why}` }
        : { state: "done", msg: "Filled in from the receipt. Check it, then save." },
    );
  }

  function removeReceipt() {
    const saved = editingId ? s!.expenses.find((x) => x.id === editingId)?.receiptPath : null;
    if (f.receiptPath && f.receiptPath !== saved) void deleteReceipt(f.receiptPath);
    setForm({ ...f, receiptPath: "" });
    setReceipt({ state: "idle" });
  }

  async function openReceipt(path: string) {
    const win = window.open("", "_blank"); // open now, so the browser doesn't block it
    const url = await receiptUrl(path);
    if (url && win) win.location.href = url;
    else win?.close();
  }

  function remove(e: Expense) {
    const gone = deleteExpense(e.id);
    if (editingId === e.id) cancelEdit();
    if (!gone) return;
    setUndo(gone);
    window.clearTimeout(undoTimer.current);
    undoTimer.current = window.setTimeout(() => setUndo(null), 6000);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[clamp(32px,5vw,48px)] font-semibold leading-[1.05] tracking-tight">
          {one ? `${filter} spending` : "Where your money went"}
        </h1>
        <p className="mt-2 text-mute">
          {one ? `Showing only ${filter}. ` : ""}Log each expense in KD and see today&apos;s total and your biggest spend.
        </p>
      </div>

      {/* Category filter: "only one category" */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show one category">
        {["All", ...s.categories].map((c) => (
          <button
            key={c}
            onClick={() => setFilter(c)}
            aria-pressed={filter === c}
            className={`min-h-10 rounded-full border px-4 text-sm ${
              filter === c ? "border-ink bg-ink text-bg" : "border-line bg-card text-ink hover:bg-soft"
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {/* The answers: today, biggest spend, budget status, month total */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card>
          <p className="text-sm text-mute">How much today{one ? ` · ${filter}` : ""}</p>
          <p className="mt-1 text-[40px] font-semibold leading-tight tabular-nums">{kd(sum(todayList))}</p>
          <p className="text-sm text-mute">
            {todayList.length === 0 ? "Nothing logged today" : `${todayList.length} expense${todayList.length === 1 ? "" : "s"}`}
          </p>
        </Card>
        <Card>
          <p className="text-sm text-mute">Biggest spend this month{one ? ` · ${filter}` : ""}</p>
          {top ? (
            <>
              <p className="mt-1 text-[40px] font-semibold leading-tight tabular-nums text-accent">{kd(top.fils)}</p>
              <p className="truncate text-sm">
                {top.description} <span className="text-mute">· {top.category} · {dayLabel(top.date)}</span>
              </p>
            </>
          ) : (
            <p className="mt-3 text-sm text-mute">No expenses this month yet.</p>
          )}
        </Card>
        <Card className={monthTotal > s.monthlyBudget && s.monthlyBudget > 0 ? "border-accent" : ""}>
          {/* Budget is for all categories, so this card ignores the filter. */}
          <BudgetStatus budget={s.monthlyBudget} spent={monthTotal} />
          {one && <p className="mt-1 text-xs text-mute">All categories</p>}
        </Card>
        <Card>
          <p className="text-sm text-mute">This month{one ? ` · ${filter}` : ""}</p>
          <p className="mt-1 mb-3 text-[40px] font-semibold leading-tight tabular-nums">{kd(sum(monthList))}</p>
          {one ? (
            <p className="text-sm text-mute">
              {sum(monthList) && s.expenses.some((e) => monthKey(e.date) === thisMonth)
                ? `${Math.round((sum(monthList) / sum(s.expenses.filter((e) => monthKey(e.date) === thisMonth))) * 100)}% of all spending this month`
                : "No spending in this category this month"}
            </p>
          ) : (
            <BudgetMeter budget={s.monthlyBudget} spent={sum(monthList)} />
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
        <Card className="lg:sticky lg:top-20">
          <form onSubmit={submit} className="space-y-3" noValidate>
            <h2 className="text-lg font-semibold">{editingId ? "Edit expense" : "Add an expense"}</h2>
            {supabaseConfigured && (
              <div className="rounded-lg border border-dashed border-line p-3 text-sm">
                {f.receiptPath ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-medium">🧾 Receipt attached</span>
                    <button type="button" onClick={() => void openReceipt(f.receiptPath)} className="text-primary underline">
                      View
                    </button>
                    <button type="button" onClick={removeReceipt} disabled={busyReceipt} className="text-mute underline disabled:opacity-40">
                      Remove
                    </button>
                  </div>
                ) : (
                  <label className={`block ${busyReceipt ? "opacity-60" : "cursor-pointer"}`}>
                    <span className="font-medium">🧾 Add a receipt photo</span>
                    <span className="block text-[13px] text-mute">We&apos;ll fill in the amount and category for you.</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={busyReceipt}
                      className="mt-2 block w-full text-[13px] file:mr-3 file:min-h-9 file:rounded-md file:border file:border-line file:bg-soft file:px-3"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file) void pickReceipt(file);
                      }}
                    />
                  </label>
                )}
                {receipt.state !== "idle" && (
                  <p
                    role="status"
                    className={`mt-2 text-[13px] ${receipt.state === "error" ? "text-accent" : receipt.state === "done" ? "text-good" : "text-mute"}`}
                  >
                    {receipt.state === "uploading"
                      ? "Uploading the photo…"
                      : receipt.state === "reading"
                        ? "Reading the receipt…"
                        : `${receipt.state === "done" ? "✓" : "!"} ${receipt.msg}`}
                  </p>
                )}
              </div>
            )}
            <label className="block text-sm font-medium">
              What was it?
              <input
                id="desc"
                value={f.description}
                onChange={(e) => set("description", e.target.value)}
                placeholder="Lunch at a café"
                className={`${INPUT} mt-1 font-normal`}
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-medium">
                Amount (KD)
                <input
                  value={f.amount}
                  onChange={(e) => set("amount", e.target.value)}
                  inputMode="decimal"
                  type="number"
                  min="0"
                  step="0.001"
                  placeholder="3.500"
                  className={`${INPUT} mt-1 font-normal tabular-nums`}
                />
              </label>
              <label className="block text-sm font-medium">
                Category
                <select value={f.category} onChange={(e) => set("category", e.target.value)} className={`${INPUT} mt-1 font-normal`}>
                  {s.categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-medium">
                Date
                <input type="date" value={f.date} max={t} onChange={(e) => set("date", e.target.value)} className={`${INPUT} mt-1 font-normal`} />
              </label>
              <label className="block text-sm font-medium">
                Paid with
                <select value={f.paidWith} onChange={(e) => set("paidWith", e.target.value)} className={`${INPUT} mt-1 font-normal`}>
                  <option value="">Not recorded</option>
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
            </div>
            {error && (
              <p role="alert" className="text-sm text-accent">
                ✕ {error}
              </p>
            )}
            <div className="flex gap-2">
              <button className={`${BTN_PRI} flex-1`} disabled={busyReceipt}>
                {editingId ? "Save changes" : "Add expense"}
              </button>
              {editingId && (
                <button type="button" onClick={cancelEdit} className={BTN_GHOST}>
                  Cancel
                </button>
              )}
            </div>
          </form>
        </Card>

        <Card className="p-0">
          <div className="flex items-baseline justify-between border-b border-line px-5 py-4">
            <h2 className="text-lg font-semibold">{one ? `${filter} expenses` : "All expenses"}</h2>
            <span className="text-sm text-mute">
              {list.length} · {kd(sum(list))}
            </span>
          </div>
          {hasSamples && (
            <p className="border-b border-line bg-soft px-5 py-2 text-[13px] text-mute">
              The three entries from your example are loaded as samples. Edit or delete them anytime.
            </p>
          )}
          {list.length === 0 ? (
            <p className="px-5 py-16 text-center text-mute">
              {one ? `No ${filter} expenses yet.` : "No expenses yet. Add your first one."}
            </p>
          ) : (
            [...groups.entries()].map(([date, items]) => (
              <div key={date}>
                <div className="flex justify-between bg-soft/60 px-5 py-2 text-sm">
                  <span className="font-semibold">{dayLabel(date)}</span>
                  <span className="tabular-nums text-mute">{kd(sum(items))}</span>
                </div>
                <ul>
                  {items.map((e) => (
                    <li
                      key={e.id}
                      className={`flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-5 py-3 first:border-t-0 ${
                        editingId === e.id ? "bg-primary/10" : ""
                      }`}
                    >
                      <div className="min-w-0 flex-1 basis-40">
                        <p className="truncate">
                          {e.description}
                          {top?.id === e.id && (
                            <span className="ml-2 rounded-full border border-accent px-2 text-xs text-accent">biggest</span>
                          )}
                        </p>
                        <button
                          onClick={() => setFilter(e.category)}
                          className="text-[13px] text-primary hover:underline"
                          title={`Show only ${e.category}`}
                        >
                          {e.category}
                        </button>
                        {e.paidWith && <span className="text-[13px] text-mute"> · {e.paidWith}</span>}
                        {e.receiptPath && (
                          <>
                            <span className="text-[13px] text-mute"> · </span>
                            <button onClick={() => void openReceipt(e.receiptPath!)} className="text-[13px] text-primary hover:underline">
                              🧾 Receipt
                            </button>
                          </>
                        )}
                      </div>
                      <span className="font-semibold tabular-nums">{kd(e.fils)}</span>
                      <span className="flex">
                        <button onClick={() => edit(e)} className="min-h-11 px-2 text-sm text-primary hover:underline">
                          Edit
                        </button>
                        <button
                          onClick={() => remove(e)}
                          className="min-h-11 px-2 text-sm text-mute hover:text-accent"
                          aria-label={`Delete ${e.description}`}
                        >
                          Delete
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </Card>
      </div>

      {undo && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-xl bg-ink py-1 pl-4 pr-1 text-sm text-bg shadow-lg"
        >
          Deleted “{undo.description}”
          <button
            onClick={() => {
              restoreExpense(undo);
              setUndo(null);
            }}
            className="min-h-10 rounded-lg px-3 font-semibold underline"
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
