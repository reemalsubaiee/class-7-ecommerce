"use client";

import { useSyncExternalStore } from "react";
import { getSupabase } from "./supabase";

/** Amounts are stored in fils (1 KD = 1000 fils) so sums never drift. */
export type Expense = {
  id: string;
  description: string;
  fils: number;
  category: string;
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  createdAt: number;
  sample?: boolean;
  /** How it was paid, one of PAYMENT_METHODS. Null/undefined when not recorded. */
  paidWith?: PaymentMethod | null;
  /** Path of the receipt photo in the private "receipts" bucket, e.g. <user id>/<uuid>.jpg. */
  receiptPath?: string | null;
};

/** Ways to pay. The database accepts exactly these (expenses.payment_method). */
export const PAYMENT_METHODS = ["Cash", "K-Net", "Credit card", "Apple Pay"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const isPaymentMethod = (v: unknown): v is PaymentMethod => PAYMENT_METHODS.includes(v as PaymentMethod);

export type Sync = {
  /** "supabase" when .env.local has project keys, otherwise "local" (localStorage). */
  mode: "supabase" | "local";
  status: "loading" | "ready" | "saving" | "error";
  error?: string;
};

export type State = {
  expenses: Expense[];
  categories: string[];
  /** Monthly budget in fils. 0 means no budget set. */
  monthlyBudget: number;
};

const KEY = "budget-tracker:v1";
export const DEFAULT_CATEGORIES = ["Food", "Transport", "Bills", "Shopping", "Health", "Fun", "Other"];
export const FALLBACK_CATEGORY = "Other";

export function sampleExpenses(): Expense[] {
  const d = today();
  const t = Date.now();
  return [
    { id: "s1", description: "Lunch at a café", fils: 3500, category: "Food", date: d, createdAt: t - 3, sample: true, paidWith: "Apple Pay" },
    { id: "s2", description: "Uber", fils: 2000, category: "Transport", date: d, createdAt: t - 2, sample: true, paidWith: "Credit card" },
    { id: "s3", description: "Phone bill", fils: 8000, category: "Bills", date: d, createdAt: t - 1, sample: true, paidWith: "Credit card" },
  ];
}

// ---------- in-memory cache shared by every component ----------

let cache: State | null = null;
let sync: Sync = { mode: "local", status: "loading" };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function init(): State {
  const sb = getSupabase();
  if (sb) {
    sync = { mode: "supabase", status: "loading" };
    cache = { expenses: [], categories: DEFAULT_CATEGORIES, monthlyBudget: 0 };
    watchSession();
    return cache;
  }
  sync = { mode: "local", status: "ready" };
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) {
      cache = { expenses: sampleExpenses(), categories: DEFAULT_CATEGORIES, monthlyBudget: 300_000 };
    } else {
      const p = JSON.parse(raw) as Partial<State>;
      cache = {
        expenses: Array.isArray(p.expenses) ? p.expenses : [],
        categories: Array.isArray(p.categories) && p.categories.length ? p.categories : DEFAULT_CATEGORIES,
        monthlyBudget: typeof p.monthlyBudget === "number" && p.monthlyBudget >= 0 ? p.monthlyBudget : 0,
      };
    }
  } catch {
    cache = { expenses: sampleExpenses(), categories: DEFAULT_CATEGORIES, monthlyBudget: 300_000 };
  }
  return cache;
}

function read(): State {
  return cache ?? init();
}

/** Updates the screen right away; in local mode also saves to localStorage. */
function write(next: State) {
  cache = next;
  if (sync.mode === "local") {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Storage blocked or full: keep working in memory.
    }
  }
  emit();
}

function setSync(next: Sync) {
  sync = next;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY && sync.mode === "local") {
      cache = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** null while prerendering and while the first Supabase load is in flight, then the state. */
export function useStore(): State | null {
  return useSyncExternalStore(
    subscribe,
    () => {
      const s = read();
      return sync.mode === "supabase" && sync.status === "loading" ? null : s;
    },
    () => null,
  );
}

/** Where data is saved and whether the last save worked. */
export function useSync(): Sync | null {
  return useSyncExternalStore(
    subscribe,
    () => {
      read();
      return sync;
    },
    () => null,
  );
}

// ---------- Supabase ----------

type ExpenseRow = {
  id: string;
  description: string;
  fils: number;
  category: string;
  date: string;
  created_at: number;
  sample: boolean;
  payment_method: string | null;
  receipt_path: string | null;
};

const toRow = (e: Expense): ExpenseRow => ({
  id: e.id,
  description: e.description,
  fils: e.fils,
  category: e.category,
  date: e.date,
  created_at: e.createdAt,
  sample: e.sample ?? false,
  payment_method: e.paidWith ?? null,
  receipt_path: e.receiptPath ?? null,
});

const fromRow = (r: ExpenseRow): Expense => ({
  id: r.id,
  description: r.description,
  fils: r.fils,
  category: r.category,
  date: r.date,
  createdAt: Number(r.created_at),
  sample: r.sample,
  paidWith: isPaymentMethod(r.payment_method) ? r.payment_method : null,
  receiptPath: r.receipt_path,
});

/** The signed-in user. Row Level Security limits every query to their own rows. */
let userId: string | null = null;
let channelStarted = false;

/** Loads the user's data on sign-in and clears it on sign-out. */
function watchSession() {
  const sb = getSupabase()!;
  const apply = (id: string | null) => {
    if (id === userId) return;
    userId = id;
    cache = { expenses: [], categories: DEFAULT_CATEGORIES, monthlyBudget: 0 };
    setSync({ mode: "supabase", status: "loading" });
    if (!id) return;
    void refresh();
    if (!channelStarted) {
      channelStarted = true;
      listenForChanges();
    }
  };
  void sb.auth.getSession().then(({ data }) => apply(data.session?.user.id ?? null));
  sb.auth.onAuthStateChange((_event, session) => {
    window.setTimeout(() => apply(session?.user.id ?? null), 0);
  });
}

let refreshing: Promise<void> | null = null;

/** Loads the signed-in user's expenses and budget, and the shared categories. */
export function refresh(): Promise<void> {
  const sb = getSupabase();
  if (!sb || !userId) return Promise.resolve();
  const forUser = userId;
  refreshing ??= (async () => {
    const [ex, cats, budget] = await Promise.all([
      // Only your own expenses here, so totals and the budget stay personal (admins see everyone's on the Admin page).
      sb.from("expenses").select("*").eq("user_id", forUser).order("date", { ascending: false }).order("created_at", { ascending: false }),
      sb.from("categories").select("name, position").order("position"),
      sb.from("budgets").select("monthly_budget").maybeSingle(),
    ]);
    if (forUser !== userId) return; // signed out or switched account meanwhile
    const err = ex.error ?? cats.error ?? budget.error;
    if (err) {
      setSync({ mode: "supabase", status: "error", error: err.message });
      return;
    }
    cache = {
      expenses: (ex.data as ExpenseRow[]).map(fromRow),
      categories: cats.data?.length ? cats.data.map((c) => c.name as string) : DEFAULT_CATEGORIES,
      monthlyBudget: budget.data?.monthly_budget ?? 300_000,
    };
    setSync({ mode: "supabase", status: "ready" });
  })()
    .catch((e: unknown) => setSync({ mode: "supabase", status: "error", error: e instanceof Error ? e.message : String(e) }))
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

let refreshTimer: number | undefined;
function listenForChanges() {
  const sb = getSupabase();
  if (!sb) return;
  // Another tab or device changed something: reload shortly after.
  sb.channel("budget-tracker")
    .on("postgres_changes", { event: "*", schema: "public" }, () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => void refresh(), 400);
    })
    .subscribe();
}

type Result = { error: { message: string } | null };

/**
 * Shows the change at once, then saves it to Supabase step by step.
 * If a step fails, the error is shown and the data is reloaded from Supabase.
 */
function persist(next: State, steps: Array<() => PromiseLike<Result>>) {
  write(next);
  if (sync.mode !== "supabase") return;
  setSync({ mode: "supabase", status: "saving" });
  void (async () => {
    try {
      for (const step of steps) {
        const { error } = await step();
        if (error) throw new Error(error.message);
      }
      setSync({ mode: "supabase", status: "ready" });
    } catch (e) {
      setSync({ mode: "supabase", status: "error", error: e instanceof Error ? e.message : String(e) });
      await refresh();
      if (sync.status === "ready") setSync({ mode: "supabase", status: "error", error: "Last change wasn't saved. Data was reloaded." });
    }
  })();
}

const db = () => getSupabase()!;

// ---------- expenses ----------

export function addExpense(e: Omit<Expense, "id" | "createdAt">) {
  const s = read();
  const exp: Expense = { ...e, id: `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, createdAt: Date.now() };
  persist({ ...s, expenses: [exp, ...s.expenses] }, [() => db().from("expenses").insert(toRow(exp))]);
}

// Expenses are locked once added for users. Only admins can change or delete them (the database enforces it).

/** Deletes one of your own expenses (admins only; the photo file stays in the bucket). */
export function deleteExpense(id: string): Expense | undefined {
  const s = read();
  const gone = s.expenses.find((e) => e.id === id);
  if (!gone) return undefined;
  persist({ ...s, expenses: s.expenses.filter((e) => e.id !== id) }, [() => db().from("expenses").delete().eq("id", id)]);
  return gone;
}

export function restoreExpense(e: Expense) {
  const s = read();
  if (s.expenses.some((x) => x.id === e.id)) return;
  persist({ ...s, expenses: [e, ...s.expenses] }, [() => db().from("expenses").insert(toRow(e))]);
}

export function setMonthlyBudget(fils: number) {
  const value = Math.max(0, Math.round(fils));
  persist({ ...read(), monthlyBudget: value }, [() => db().from("budgets").upsert({ user_id: userId, monthly_budget: value })]);
}

// ---------- categories (admin only: the database refuses changes from anyone else) ----------

const categoryRows = (names: string[]) => names.map((name, position) => ({ name, position }));

/** Returns an error message, or null on success. */
export function addCategory(name: string): string | null {
  const s = read();
  const n = name.trim();
  if (!n) return "Enter a name.";
  if (n.length > 40) return "Keep it under 40 characters.";
  if (s.categories.some((c) => c.toLowerCase() === n.toLowerCase())) return `"${n}" already exists.`;
  const categories = [...s.categories, n];
  persist({ ...s, categories }, [() => db().from("categories").insert({ name: n, position: categories.length - 1 })]);
  return null;
}

export function renameCategory(from: string, to: string): string | null {
  const s = read();
  const n = to.trim();
  if (!n) return "Enter a name.";
  if (n.length > 40) return "Keep it under 40 characters.";
  if (from === FALLBACK_CATEGORY) return `"${FALLBACK_CATEGORY}" can't be renamed.`;
  if (n.toLowerCase() !== from.toLowerCase() && s.categories.some((c) => c.toLowerCase() === n.toLowerCase()))
    return `"${n}" already exists.`;
  persist(
    {
      ...s,
      categories: s.categories.map((c) => (c === from ? n : c)),
      expenses: s.expenses.map((e) => (e.category === from ? { ...e, category: n } : e)),
    },
    // Expenses follow automatically: the foreign key has ON UPDATE CASCADE.
    [() => db().from("categories").update({ name: n }).eq("name", from)],
  );
  return null;
}

/** Deletes a category; its expenses move to "Other". */
export function deleteCategory(name: string) {
  const s = read();
  if (name === FALLBACK_CATEGORY) return;
  const categories = s.categories.filter((c) => c !== name);
  if (!categories.includes(FALLBACK_CATEGORY)) categories.push(FALLBACK_CATEGORY);
  persist(
    {
      ...s,
      categories,
      expenses: s.expenses.map((e) => (e.category === name ? { ...e, category: FALLBACK_CATEGORY } : e)),
    },
    [
      () => db().from("categories").upsert({ name: FALLBACK_CATEGORY, position: categories.indexOf(FALLBACK_CATEGORY) }),
      // The database moves this category's expenses to "Other" itself (expenses are locked for users).
      () => db().from("categories").delete().eq("name", name),
    ],
  );
}

export function loadSamples() {
  const s = read();
  const stamp = Date.now().toString(36);
  const samples = sampleExpenses().map((e) => ({ ...e, id: `${e.id}-${stamp}` }));
  const categories = [...s.categories];
  for (const e of samples) if (!categories.includes(e.category)) categories.push(e.category);
  persist({ ...s, categories, expenses: [...samples, ...s.expenses] }, [
    () => db().from("categories").upsert(categoryRows(categories), { ignoreDuplicates: true }),
    () => db().from("expenses").insert(samples.map(toRow)),
  ]);
}

/** Deletes all of your own expenses (admins only). Other people's expenses and the photo files stay. */
export function clearAll() {
  const s = read();
  persist(sync.mode === "local" ? { ...s, expenses: [], categories: DEFAULT_CATEGORIES } : { ...s, expenses: [] }, [
    () => db().from("expenses").delete().eq("user_id", userId ?? ""),
  ]);
}

// ---------- admin: everyone's expenses ----------
// The database only allows these for admins (is_admin()); for anyone else they return nothing or fail.

export type AnyExpense = Expense & { userId: string; username: string };
export type AppUser = { userId: string; username: string };
export type AllData = { rows: AnyExpense[]; users: AppUser[]; error?: string };

/** Every user's expenses, newest first, with each owner's username, plus every registered user. */
export async function loadAllExpenses(): Promise<AllData> {
  const sb = getSupabase();
  if (!sb) return { rows: [], users: [] };
  const [ex, names] = await Promise.all([
    sb.from("expenses").select("*").order("date", { ascending: false }).order("created_at", { ascending: false }),
    sb.rpc("user_names"),
  ]);
  if (ex.error || names.error) return { rows: [], users: [], error: "Couldn't load everyone's expenses. Please try again." };
  const list = names.data as { user_id: string; username: string }[];
  const who = new Map(list.map((n) => [n.user_id, n.username]));
  return {
    users: list.map((n) => ({ userId: n.user_id, username: n.username })),
    rows: (ex.data as (ExpenseRow & { user_id: string })[]).map((r) => ({
      ...fromRow(r),
      userId: r.user_id,
      username: who.get(r.user_id) ?? "unknown",
    })),
  };
}

/** Admin: changes any expense. Returns an error message, or null on success. */
export async function adminUpdateExpense(e: AnyExpense): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return "Not connected.";
  const { data, error } = await sb.from("expenses").update(toRow(e)).eq("id", e.id).select("id");
  if (error || !data?.length) return "That change wasn't saved. Please try again.";
  if (e.userId === userId) void refresh();
  return null;
}

/** Admin: deletes any expense (its photo file stays in the bucket). Returns an error message, or null on success. */
export async function adminDeleteExpense(e: AnyExpense): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return "Not connected.";
  const { data, error } = await sb.from("expenses").delete().eq("id", e.id).select("id");
  if (error || !data?.length) return "That expense wasn't deleted. Please try again.";
  if (e.userId === userId) void refresh();
  return null;
}

// ---------- dates & money ----------

export function today(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function monthKey(date: string) {
  return date.slice(0, 7);
}

const kdFmt = new Intl.NumberFormat("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
export function kd(fils: number) {
  return `${kdFmt.format(fils / 1000)} KD`;
}

/** Parses "3.5" or "3.500" into fils. Returns null when invalid or not above 0. */
export function parseKd(text: string): number | null {
  const n = Number(text);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 1000);
}

export function dayLabel(date: string) {
  const t = today();
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (date === t) return "Today";
  if (date === today(y)) return "Yesterday";
  const [yy, mm, dd] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: yy === new Date().getFullYear() ? undefined : "numeric",
  }).format(new Date(yy, mm - 1, dd));
}

export const sum = (list: Expense[]) => list.reduce((n, e) => n + e.fils, 0);

export function biggest(list: Expense[]): Expense | null {
  return list.reduce<Expense | null>((b, e) => (!b || e.fils > b.fils ? e : b), null);
}
