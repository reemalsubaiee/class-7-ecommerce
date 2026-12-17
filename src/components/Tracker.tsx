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
import { RECEIPT_ACCEPT, ReceiptError, originalAmount, readReceipt, receiptProblem, uploadReceipt, useReceiptUrl } from "@/lib/receipts";
import { supabaseConfigured } from "@/lib/supabase";
import { BTN_GHOST, BTN_PRI, BudgetMeter, BudgetStatus, Card, INPUT, Skeleton } from "./ui";

type Form = { description: string; amount: string; category: string; date: string; paidWith: string; receiptPath: string };
/** The fields the receipt reader fills in, in the order they appear on the form. */
const READ_FIELDS = ["description", "amount", "category", "date", "paidWith"] as const;
type ReadField = (typeof READ_FIELDS)[number];
const FIELD_ID: Record<ReadField, string> = { description: "desc", amount: "amt", category: "cat", date: "date", paidWith: "paid" };
/**
 * refused: the file wasn't accepted (nothing uploaded). done: every field was read.
 * partial: some fields were read; the rest are in `missing` and shown in red. failed: nothing could be read.
 */
type ReceiptStatus = {
  state: "idle" | "uploading" | "reading" | "done" | "partial" | "refused" | "failed";
  label?: string;
  msg?: string;
  /** Fields the reader couldn't read and the user hasn't filled in yet: shown in red. */
  missing?: ReadField[];
};

export function Tracker() {
  const s = useStore();
  const [filter, setFilter] = useState<string>("All");
  const [form, setForm] = useState<Form | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [undo, setUndo] = useState<Expense | null>(null);
  const [receipt, setReceipt] = useState<ReceiptStatus>({ state: "idle" });
  /** Fields the user changed themself since picking a receipt: the AI never overwrites those. */
  const touched = useRef(new Set<keyof Form>());
  const undoTimer = useRef<number | undefined>(undefined);

  if (!s) return <Skeleton />;

  const t = today();
  const thisMonth = monthKey(t);
  const blank: Form = { description: "", amount: "", category: s.categories[0] ?? "Other", date: t, paidWith: "", receiptPath: "" };
  const f: Form = form ?? blank;
  const busyReceipt = receipt.state === "uploading" || receipt.state === "reading";
  /** The photo already saved on the expense being edited: it can't be removed (for now). */
  const savedPhoto = editingId ? (s.expenses.find((x) => x.id === editingId)?.receiptPath ?? "") : "";
  const photoLocked = !!f.receiptPath && f.receiptPath === savedPhoto;
  const uploading = receipt.state === "uploading";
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
    touched.current.add(k);
    setError("");
    setForm({ ...f, [k]: v });
    // Filled in by hand: no longer red.
    if (receipt.missing?.includes(k as ReadField)) setReceipt({ ...receipt, missing: receipt.missing.filter((m) => m !== k) });
  };
  /** Red outline and note for a field the receipt reader couldn't read. */
  const unread = (k: ReadField) => !!receipt.missing?.includes(k);
  const redBox = (k: ReadField) =>
    unread(k) ? { borderColor: "var(--accent)", boxShadow: "0 0 0 1px var(--accent)" } : undefined;
  const redNote = (k: ReadField) =>
    unread(k) ? (
      <span id={`${FIELD_ID[k]}-unread`} className="mt-1 block text-[12px] font-normal text-accent">
        Couldn&apos;t read this from the receipt: please fill it in.
      </span>
    ) : null;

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
    if (uploading) return setError("Wait a moment: the receipt photo is still uploading.");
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

  /** Check the file, upload it, then fill in the form from what the receipt reader finds. */
  async function pickReceipt(file: File) {
    setError("");
    const problem = await receiptProblem(file);
    if (problem) return setReceipt({ state: "refused", label: problem.label, msg: problem.message });
    touched.current = new Set();
    setReceipt({ state: "uploading" });
    let path: string;
    try {
      path = await uploadReceipt(file);
    } catch (err) {
      return err instanceof ReceiptError
        ? setReceipt({ state: "refused", label: err.label, msg: err.message })
        : setReceipt({ state: "refused", label: "Upload didn't work", msg: "The photo couldn't be uploaded right now. Please try again." });
    }
    setForm((prev) => ({ ...(prev ?? blank), receiptPath: path }));
    setReceipt({ state: "reading" });
    const { reading, ok, why } = await readReceipt(path);
    let stillHere = true;
    setForm((prev) => {
      const cur = prev ?? blank;
      if (cur.receiptPath !== path) {
        stillHere = false; // saved or removed meanwhile: leave the form alone
        return prev;
      }
      const free = (k: keyof Form) => !touched.current.has(k);
      return {
        ...cur,
        amount: reading.fils && free("amount") ? (reading.fils / 1000).toFixed(3) : cur.amount,
        category:
          reading.category && free("category") && s!.categories.includes(reading.category) ? reading.category : cur.category,
        description: reading.merchant && free("description") && !cur.description.trim() ? reading.merchant : cur.description,
        date: reading.date && free("date") && reading.date <= t ? reading.date : cur.date,
        paidWith: isPaymentMethod(reading.paidWith) && free("paidWith") ? reading.paidWith : cur.paidWith,
      };
    });
    if (!stillHere) return;

    // Whatever was read is filled in above; whatever wasn't (and the user hasn't typed) is marked red.
    const read: Record<ReadField, boolean> = {
      description: !!reading.merchant,
      amount: !!reading.fils,
      category: !!reading.category && s!.categories.includes(reading.category),
      date: !!reading.date && reading.date <= t,
      paidWith: isPaymentMethod(reading.paidWith),
    };
    const missing = READ_FIELDS.filter((k) => !read[k] && !touched.current.has(k));
    const converted = reading.original
      ? ` The total was ${originalAmount(reading.original)}, converted to KD at today's rate${
          reading.original.rate ? ` (1 ${reading.original.currency} = ${reading.original.rate.toFixed(3)} KD)` : ""
        }.`
      : "";
    // Put the cursor in the first box the user has to type in. (Category, date and paid with are left alone: leaving
    // a red one counts as "checked", so focusing them here would clear the red before the user sees it.)
    const typeFirst = missing.find((k) => k === "description" || k === "amount");
    if (typeFirst) document.getElementById(FIELD_ID[typeFirst])?.focus();
    if (!missing.length) {
      setReceipt({ state: "done", msg: `Filled in from your receipt.${converted} Check it, then save.` });
    } else if (READ_FIELDS.some((k) => read[k])) {
      setReceipt({ state: "partial", msg: converted.trim(), label: ok ? undefined : why, missing });
    } else {
      setReceipt({ state: "failed", msg: why, missing });
    }
  }

  /** Takes the photo off this expense. The file itself stays in the bucket: for now nobody can delete pictures. */
  function removeReceipt() {
    setForm({ ...f, receiptPath: "" });
    setReceipt({ state: "idle" });
  }

  function remove(e: Expense) {
    if (e.receiptPath) return; // expenses with a receipt photo can't be deleted, for now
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
                  <div className="flex items-start gap-3">
                    <ReceiptPicture path={f.receiptPath} big />
                    <div className="space-y-1">
                      <p className="font-medium">🧾 Receipt attached</p>
                      <p className="text-[13px] text-mute">Tap the picture to see it full size.</p>
                      {photoLocked ? (
                        <p className="text-[13px] text-mute">🔒 Saved receipt photos can&apos;t be removed.</p>
                      ) : (
                        <button
                          type="button"
                          onClick={removeReceipt}
                          disabled={busyReceipt}
                          className="text-[13px] text-mute underline disabled:opacity-40"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <label className={`block ${busyReceipt ? "opacity-60" : "cursor-pointer"}`}>
                    <span className="font-medium">🧾 Add a receipt photo</span>
                    <span className="block text-[13px] text-mute">
                      JPG or PNG, up to 5 MB. We&apos;ll try to fill in the amount and category for you.
                    </span>
                    <input
                      type="file"
                      accept={RECEIPT_ACCEPT}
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
                <ReceiptMessage status={receipt} />
              </div>
            )}
            <label className="block text-sm font-medium">
              What was it?
              <input
                id="desc"
                value={f.description}
                onChange={(e) => set("description", e.target.value)}
                placeholder="Lunch at a café"
                aria-invalid={unread("description") || undefined}
                aria-describedby={unread("description") ? "desc-unread" : undefined}
                  style={redBox("description")}
                className={`${INPUT} mt-1 font-normal`}
              />
              {redNote("description")}
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-medium">
                Amount (KD)
                <input
                  id="amt"
                  value={f.amount}
                  onChange={(e) => set("amount", e.target.value)}
                  inputMode="decimal"
                  type="number"
                  min="0"
                  step="0.001"
                  placeholder="3.500"
                  aria-invalid={unread("amount") || undefined}
                  aria-describedby={unread("amount") ? "amt-unread" : undefined}
                  style={redBox("amount")}
                  className={`${INPUT} mt-1 font-normal tabular-nums`}
                />
                {redNote("amount")}
              </label>
              <label className="block text-sm font-medium">
                Category
                <select
                  id="cat"
                  value={f.category}
                  onChange={(e) => set("category", e.target.value)}
                  onBlur={() => unread("category") && set("category", f.category)}
                  aria-invalid={unread("category") || undefined}
                  aria-describedby={unread("category") ? "cat-unread" : undefined}
                  style={redBox("category")}
                  className={`${INPUT} mt-1 font-normal`}
                >
                  {s.categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                {redNote("category")}
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-medium">
                Date
                <input
                  id="date"
                  type="date"
                  value={f.date}
                  max={t}
                  onChange={(e) => set("date", e.target.value)}
                  onBlur={() => unread("date") && set("date", f.date)}
                  aria-invalid={unread("date") || undefined}
                  aria-describedby={unread("date") ? "date-unread" : undefined}
                  style={redBox("date")}
                  className={`${INPUT} mt-1 font-normal`}
                />
                {redNote("date")}
              </label>
              <label className="block text-sm font-medium">
                Paid with
                <select
                  id="paid"
                  value={f.paidWith}
                  onChange={(e) => set("paidWith", e.target.value)}
                  onBlur={() => unread("paidWith") && set("paidWith", f.paidWith)}
                  aria-invalid={unread("paidWith") || undefined}
                  aria-describedby={unread("paidWith") ? "paid-unread" : undefined}
                  style={redBox("paidWith")}
                  className={`${INPUT} mt-1 font-normal`}
                >
                  <option value="">Not recorded</option>
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
                {redNote("paidWith")}
              </label>
            </div>
            {f.date && monthKey(f.date) !== thisMonth && (
              <div role="status" className="rounded-md border bg-soft p-2 text-[13px] text-ink" style={{ borderColor: "var(--warn)" }}>
                <p>
                  <span className="font-semibold">⚠ This date is in {monthName(f.date)}</span>, so it counts toward that
                  month&apos;s budget, not {monthName(t)}&apos;s.
                </p>
                <button
                  type="button"
                  onClick={() => set("date", t)}
                  className="mt-1 min-h-9 rounded-md border border-line bg-card px-3 font-medium hover:bg-soft"
                >
                  Use today&apos;s date
                </button>
              </div>
            )}
            {error && (
              <p role="alert" className="text-sm text-accent">
                ✕ {error}
              </p>
            )}
            <div className="flex gap-2">
              <button className={`${BTN_PRI} flex-1`} disabled={uploading}>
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
                      </div>
                      {e.receiptPath && <ReceiptPicture path={e.receiptPath} />}
                      <span className="font-semibold tabular-nums">{kd(e.fils)}</span>
                      <span className="flex">
                        <button onClick={() => edit(e)} className="min-h-11 px-2 text-sm text-primary hover:underline">
                          Edit
                        </button>
                        {e.receiptPath ? (
                          <span
                            className="inline-flex min-h-11 items-center px-2 text-sm text-mute"
                            title="Expenses with a receipt photo can't be deleted, for now."
                          >
                            🔒 Kept
                          </span>
                        ) : (
                          <button
                            onClick={() => remove(e)}
                            className="min-h-11 px-2 text-sm text-mute hover:text-accent"
                            aria-label={`Delete ${e.description}`}
                          >
                            Delete
                          </button>
                        )}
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

/** A receipt photo from the private bucket. Opens full size in a new tab. */
function ReceiptPicture({ path, big = false }: { path: string; big?: boolean }) {
  const url = useReceiptUrl(path);
  const box = big ? "h-24 w-20" : "h-11 w-11";
  if (!url) {
    return (
      <span
        className={`${box} grid shrink-0 place-items-center rounded-md border border-line bg-soft text-[11px] text-mute`}
        title={url === null ? "This picture can't be shown right now" : "Loading the picture"}
      >
        {url === null ? "🧾" : "…"}
      </span>
    );
  }
  return (
    <a href={url} target="_blank" rel="noreferrer" className="shrink-0" title="Open the receipt full size">
      {/* eslint-disable-next-line @next/next/no-img-element -- signed, expiring private links; nothing to optimise */}
      <img src={url} alt="Receipt photo" className={`${box} rounded-md border border-line bg-soft object-cover`} />
    </a>
  );
}

/** What's happening with the receipt: thinking face while waiting, then the outcome. */
/** "February 2026" for "2026-02-09". */
function monthName(date: string) {
  const [y, m] = date.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

function ReceiptMessage({ status }: { status: ReceiptStatus }) {
  if (status.state === "idle") return null;
  if (status.state === "uploading" || status.state === "reading") {
    return (
      <p role="status" className="mt-3 flex items-center gap-2 text-[13px] text-mute">
        <span aria-hidden className="text-2xl motion-safe:animate-bounce">
          🤔
        </span>
        {status.state === "uploading" ? "Uploading your photo…" : "Thinking… reading your receipt. You can keep typing meanwhile."}
      </p>
    );
  }
  if (status.state === "done") {
    return (
      <p role="status" className="mt-3 text-[13px] text-good">
        ✓ {status.msg}
      </p>
    );
  }
  if (status.state === "refused") {
    return (
      <p role="alert" className="mt-3 text-[13px] text-accent">
        <span className="font-semibold">{status.label}.</span> {status.msg}
      </p>
    );
  }
  if (status.state === "partial") {
    return (
      <p role="status" className="mt-3 rounded-md bg-soft p-2 text-[13px] text-ink">
        <span className="font-semibold">Filled in what could be read.</span>{" "}
        {status.missing?.length ? (
          <>
            The <span className="font-semibold text-accent">fields in red</span> couldn&apos;t be read: please fill them in
            yourself.
          </>
        ) : (
          "Check everything, then save."
        )}
        {status.msg && <span className="mt-1 block text-mute">{status.msg}</span>}
        {status.label && (
          <span className="mt-1 block text-mute">
            <span className="font-medium text-ink">Why:</span> {status.label}
          </span>
        )}
      </p>
    );
  }
  return (
    <p role="status" className="mt-3 rounded-md bg-soft p-2 text-[13px] text-ink">
      <span className="font-semibold">Unable to read file, write it manually:</span>{" "}
      {status.missing?.length ? (
        <>
          fill in the <span className="font-semibold text-accent">fields in red</span> yourself below.
        </>
      ) : (
        "you pick the category or write the description yourself below."
      )}{" "}
      Your photo is still attached.
      {status.msg && (
        <span className="mt-1 block text-mute">
          <span className="font-medium text-ink">Why:</span> {status.msg}
        </span>
      )}
    </p>
  );
}
