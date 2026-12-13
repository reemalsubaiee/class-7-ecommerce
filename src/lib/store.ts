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
};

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
  /** Pretend admin session, kept in this browser only. Not real security. */
  adminLoggedIn: boolean;
};

const KEY = "budget-tracker:v1";
const ADMIN_KEY = "budget-tracker:admin";
export const DEFAULT_CATEGORIES = ["Food", "Transport", "Bills", "Shopping", "Health", "Fun", "Other"];
export const FALLBACK_CATEGORY = "Other";

export function sampleExpenses(): Expense[] {
  const d = today();
  const t = Date.now();
  return [
    { id: "s1", description: "Lunch at a café", fils: 3500, category: "Food", date: d, createdAt: t - 3, sample: true },
    { id: "s2", description: "Uber", fils: 2000, category: "Transport", date: d, createdAt: t - 2, sample: true },
    { id: "s3", description: "Phone bill", fils: 8000, category: "Bills", date: d, createdAt: t - 1, sample: true },
  ];
}

// ---------- in-memory cache shared by every component ----------

let cache: State | null = null;
let sync: Sync = { mode: "local", status: "loading" };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function readAdmin() {
  try {
    return window.localStorage.getItem(ADMIN_KEY) === "1";
  } catch {
    return false;
  }
}

function init(): State {
  const sb = getSupabase();
  if (sb) {
    sync = { mode: "supabase", status: "loading" };
    cache = { expenses: [], categories: DEFAULT_CATEGORIES, monthlyBudget: 0, adminLoggedIn: readAdmin() };
    void refresh();
    listenForChanges();
    return cache;
  }
  sync = { mode: "local", status: "ready" };
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) {
      cache = { expenses: sampleExpenses(), categories: DEFAULT_CATEGORIES, monthlyBudget: 300_000, adminLoggedIn: readAdmin() };
    } else {
      const p = JSON.parse(raw) as Partial<State>;
      cache = {
        expenses: Array.isArray(p.expenses) ? p.expenses : [],
        categories: Array.isArray(p.categories) && p.categories.length ? p.categories : DEFAULT_CATEGORIES,
        monthlyBudget: typeof p.monthlyBudget === "number" && p.monthlyBudget >= 0 ? p.monthlyBudget : 0,
        adminLoggedIn: readAdmin() || p.adminLoggedIn === true,
      };
    }
  } catch {
    cache = { expenses: sampleExpenses(), categories: DEFAULT_CATEGORIES, monthlyBudget: 300_000, adminLoggedIn: false };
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
  try {
    window.localStorage.setItem(ADMIN_KEY, next.adminLoggedIn ? "1" : "0");
  } catch {}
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
};

const toRow = (e: Expense): ExpenseRow => ({
  id: e.id,
  description: e.description,
  fils: e.fils,
  category: e.category,
  date: e.date,
  created_at: e.createdAt,
  sample: e.sample ?? false,
});

const fromRow = (r: ExpenseRow): Expense => ({
  id: r.id,
  description: r.description,
  fils: r.fils,
  category: r.category,
  date: r.date,
  createdAt: Number(r.created_at),
  sample: r.sample,
});

let refreshing: Promise<void> | null = null;

/** Loads everything from Supabase into the cache. */
export function refresh(): Promise<void> {
  const sb = getSupabase();
  if (!sb) return Promise.resolve();
  refreshing ??= (async () => {
    const [ex, cats, settings] = await Promise.all([
      sb.from("expenses").select("*").order("date", { ascending: false }).order("created_at", { ascending: false }),
      sb.from("categories").select("name, position").order("position"),
      sb.from("settings").select("monthly_budget").eq("id", 1).maybeSingle(),
    ]);
    const err = ex.error ?? cats.error ?? settings.error;
    if (err) {
      setSync({ mode: "supabase", status: "error", error: err.message });
      return;
    }
    cache = {
      expenses: (ex.data as ExpenseRow[]).map(fromRow),
      categories: cats.data?.length ? cats.data.map((c) => c.name as string) : DEFAULT_CATEGORIES,
      monthlyBudget: settings.data?.monthly_budget ?? 0,
      adminLoggedIn: read().adminLoggedIn,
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

export function updateExpense(id: string, patch: Partial<Omit<Expense, "id">>) {
  const s = read();
  const before = s.expenses.find((e) => e.id === id);
  if (!before) return;
  const after = { ...before, ...patch, sample: false };
  persist({ ...s, expenses: s.expenses.map((e) => (e.id === id ? after : e)) }, [
    () => db().from("expenses").update(toRow(after)).eq("id", id),
  ]);
}

export function deleteExpense(id: string): Expense | undefined {
  const s = read();
  const gone = s.expenses.find((e) => e.id === id);
  persist({ ...s, expenses: s.expenses.filter((e) => e.id !== id) }, [() => db().from("expenses").delete().eq("id", id)]);
  return gone;
}

export function restoreExpense(e: Expense) {
  const s = read();
  if (s.expenses.some((x) => x.id === e.id)) return;
  persist({ ...s, expenses: [e, ...s.expenses] }, [() => db().from("expenses").upsert(toRow(e))]);
}

export function setMonthlyBudget(fils: number) {
  const value = Math.max(0, Math.round(fils));
  persist({ ...read(), monthlyBudget: value }, [() => db().from("settings").upsert({ id: 1, monthly_budget: value })]);
}

// ---------- admin ----------

export const DEMO_ADMIN = { username: "admin", password: "REMOVED" };

export function adminLogin(username: string, password: string) {
  const ok = username.trim() === DEMO_ADMIN.username && password === DEMO_ADMIN.password;
  if (ok) write({ ...read(), adminLoggedIn: true });
  return ok;
}

export function adminLogout() {
  write({ ...read(), adminLoggedIn: false });
}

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
      () => db().from("expenses").update({ category: FALLBACK_CATEGORY }).eq("category", name),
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

export function clearAll() {
  const s = read();
  const extra = s.categories.filter((c) => !DEFAULT_CATEGORIES.includes(c));
  persist({ ...s, expenses: [], categories: DEFAULT_CATEGORIES }, [
    () => db().from("expenses").delete().not("id", "is", null),
    () => db().from("categories").upsert(categoryRows(DEFAULT_CATEGORIES)),
    () => (extra.length ? db().from("categories").delete().in("name", extra) : Promise.resolve({ error: null })),
  ]);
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
