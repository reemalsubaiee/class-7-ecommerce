"use client";

import { useSyncExternalStore } from "react";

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

export type State = {
  expenses: Expense[];
  categories: string[];
  /** Monthly budget in fils. 0 means no budget set. */
  monthlyBudget: number;
  /** Pretend admin session. Not real security. */
  adminLoggedIn: boolean;
};

const KEY = "budget-tracker:v1";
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

function fresh(): State {
  return { expenses: sampleExpenses(), categories: DEFAULT_CATEGORIES, monthlyBudget: 300_000, adminLoggedIn: false };
}

let cache: State | null = null;
const listeners = new Set<() => void>();

function read(): State {
  if (cache) return cache;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) {
      cache = fresh();
    } else {
      const p = JSON.parse(raw) as Partial<State>;
      cache = {
        expenses: Array.isArray(p.expenses) ? p.expenses : [],
        categories: Array.isArray(p.categories) && p.categories.length ? p.categories : DEFAULT_CATEGORIES,
        monthlyBudget: typeof p.monthlyBudget === "number" && p.monthlyBudget >= 0 ? p.monthlyBudget : 0,
        adminLoggedIn: p.adminLoggedIn === true,
      };
    }
  } catch {
    cache = fresh();
  }
  return cache;
}

function write(next: State) {
  cache = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage blocked or full: keep working in memory.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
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

/** null during server render and the first client render, then the saved state. */
export function useStore(): State | null {
  return useSyncExternalStore(subscribe, read, () => null);
}

// ---------- expenses ----------

export function addExpense(e: Omit<Expense, "id" | "createdAt">) {
  const s = read();
  const exp: Expense = { ...e, id: `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, createdAt: Date.now() };
  write({ ...s, expenses: [exp, ...s.expenses] });
}

export function updateExpense(id: string, patch: Partial<Omit<Expense, "id">>) {
  const s = read();
  write({ ...s, expenses: s.expenses.map((e) => (e.id === id ? { ...e, ...patch, sample: false } : e)) });
}

export function deleteExpense(id: string): Expense | undefined {
  const s = read();
  const gone = s.expenses.find((e) => e.id === id);
  write({ ...s, expenses: s.expenses.filter((e) => e.id !== id) });
  return gone;
}

export function restoreExpense(e: Expense) {
  const s = read();
  if (s.expenses.some((x) => x.id === e.id)) return;
  write({ ...s, expenses: [e, ...s.expenses] });
}

export function setMonthlyBudget(fils: number) {
  write({ ...read(), monthlyBudget: Math.max(0, Math.round(fils)) });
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

/** Returns an error message, or null on success. */
export function addCategory(name: string): string | null {
  const s = read();
  const n = name.trim();
  if (!n) return "Enter a name.";
  if (s.categories.some((c) => c.toLowerCase() === n.toLowerCase())) return `"${n}" already exists.`;
  write({ ...s, categories: [...s.categories, n] });
  return null;
}

export function renameCategory(from: string, to: string): string | null {
  const s = read();
  const n = to.trim();
  if (!n) return "Enter a name.";
  if (from === FALLBACK_CATEGORY) return `"${FALLBACK_CATEGORY}" can't be renamed.`;
  if (n.toLowerCase() !== from.toLowerCase() && s.categories.some((c) => c.toLowerCase() === n.toLowerCase()))
    return `"${n}" already exists.`;
  write({
    ...s,
    categories: s.categories.map((c) => (c === from ? n : c)),
    expenses: s.expenses.map((e) => (e.category === from ? { ...e, category: n } : e)),
  });
  return null;
}

/** Deletes a category; its expenses move to "Other". */
export function deleteCategory(name: string) {
  const s = read();
  if (name === FALLBACK_CATEGORY) return;
  const categories = s.categories.filter((c) => c !== name);
  if (!categories.includes(FALLBACK_CATEGORY)) categories.push(FALLBACK_CATEGORY);
  write({
    ...s,
    categories,
    expenses: s.expenses.map((e) => (e.category === name ? { ...e, category: FALLBACK_CATEGORY } : e)),
  });
}

export function loadSamples() {
  const s = read();
  const samples = sampleExpenses().map((e) => ({ ...e, id: `${e.id}-${Date.now().toString(36)}` }));
  const categories = [...s.categories];
  for (const e of samples) if (!categories.includes(e.category)) categories.push(e.category);
  write({ ...s, categories, expenses: [...samples, ...s.expenses] });
}

export function clearAll() {
  write({ ...read(), expenses: [], categories: DEFAULT_CATEGORIES });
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
  return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: yy === new Date().getFullYear() ? undefined : "numeric" }).format(new Date(yy, mm - 1, dd));
}

export const sum = (list: Expense[]) => list.reduce((n, e) => n + e.fils, 0);

export function biggest(list: Expense[]): Expense | null {
  return list.reduce<Expense | null>((b, e) => (!b || e.fils > b.fils ? e : b), null);
}
