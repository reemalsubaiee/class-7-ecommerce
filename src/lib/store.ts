"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_PRODUCTS, type Category, type Product } from "./products";

export type CartLine = { productId: string; qty: number };

export type OrderLine = {
  productId: string;
  name: string;
  price: number;
  qty: number;
  category: Category;
};

export type Order = { id: string; date: string; lines: OrderLine[]; total: number };

export type State = {
  monthlyBudget: number;
  cart: CartLine[];
  orders: Order[];
  products: Product[];
  /** Pretend admin session. Not real security: anyone can flip this in dev tools. */
  adminLoggedIn: boolean;
};

const KEY = "budget-shop:v1";
const DEFAULT_STATE: State = {
  monthlyBudget: 500,
  cart: [],
  orders: [],
  products: DEFAULT_PRODUCTS,
  adminLoggedIn: false,
};

let cache: State | null = null;
const listeners = new Set<() => void>();

function read(): State {
  if (cache) return cache;
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<State>) : {};
    cache = {
      monthlyBudget:
        typeof parsed.monthlyBudget === "number" && parsed.monthlyBudget >= 0
          ? parsed.monthlyBudget
          : DEFAULT_STATE.monthlyBudget,
      cart: Array.isArray(parsed.cart) ? parsed.cart : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      products: Array.isArray(parsed.products) ? parsed.products : DEFAULT_PRODUCTS,
      adminLoggedIn: parsed.adminLoggedIn === true,
    };
  } catch {
    cache = DEFAULT_STATE;
  }
  return cache;
}

function write(next: State) {
  cache = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: keep the in-memory copy.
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

/** Returns null during server render and the first client render, then the saved state. */
export function useStore(): State | null {
  return useSyncExternalStore(subscribe, read, () => null);
}

// ---------- actions ----------

export function addToCart(productId: string, qty = 1) {
  const s = read();
  const existing = s.cart.find((l) => l.productId === productId);
  const cart = existing
    ? s.cart.map((l) => (l.productId === productId ? { ...l, qty: l.qty + qty } : l))
    : [...s.cart, { productId, qty }];
  write({ ...s, cart });
}

export function setQty(productId: string, qty: number) {
  const s = read();
  const cart =
    qty <= 0
      ? s.cart.filter((l) => l.productId !== productId)
      : s.cart.map((l) => (l.productId === productId ? { ...l, qty } : l));
  write({ ...s, cart });
}

export function clearCart() {
  write({ ...read(), cart: [] });
}

export function setMonthlyBudget(amount: number) {
  write({ ...read(), monthlyBudget: Math.max(0, Math.round(amount * 100) / 100) });
}

export function placeOrder(): Order | null {
  const s = read();
  const lines: OrderLine[] = s.cart.flatMap((l) => {
    const p = findProduct(s, l.productId);
    return p ? [{ productId: p.id, name: p.name, price: p.price, qty: l.qty, category: p.category }] : [];
  });
  if (lines.length === 0) return null;
  const order: Order = {
    id: `ORD-${Date.now().toString(36).toUpperCase()}`,
    date: new Date().toISOString(),
    lines,
    total: round(lines.reduce((sum, l) => sum + l.price * l.qty, 0)),
  };
  write({ ...s, cart: [], orders: [order, ...s.orders] });
  return order;
}

export function deleteOrder(id: string) {
  const s = read();
  write({ ...s, orders: s.orders.filter((o) => o.id !== id) });
}

export function resetAll() {
  // Keep the admin signed in if they were; wipe everything else.
  write({ ...DEFAULT_STATE, adminLoggedIn: read().adminLoggedIn });
}

// ---------- admin ----------

/** Pretend login: demo credentials checked in the browser. Never do this for real auth. */
export const DEMO_ADMIN = { username: "admin", password: "REMOVED" };

export function adminLogin(username: string, password: string): boolean {
  const ok = username.trim() === DEMO_ADMIN.username && password === DEMO_ADMIN.password;
  if (ok) write({ ...read(), adminLoggedIn: true });
  return ok;
}

export function adminLogout() {
  write({ ...read(), adminLoggedIn: false });
}

export function saveProduct(product: Product) {
  const s = read();
  const exists = s.products.some((p) => p.id === product.id);
  const products = exists
    ? s.products.map((p) => (p.id === product.id ? product : p))
    : [...s.products, product];
  write({ ...s, products });
}

export function deleteProduct(id: string) {
  const s = read();
  write({
    ...s,
    products: s.products.filter((p) => p.id !== id),
    cart: s.cart.filter((l) => l.productId !== id),
  });
}

export function restoreDefaultProducts() {
  write({ ...read(), products: DEFAULT_PRODUCTS });
}

// ---------- derived values ----------

export function findProduct(s: State, id: string): Product | undefined {
  return s.products.find((p) => p.id === id);
}

export function round(n: number) {
  return Math.round(n * 100) / 100;
}

export function cartTotal(s: State) {
  return round(
    s.cart.reduce((sum, l) => sum + (findProduct(s, l.productId)?.price ?? 0) * l.qty, 0),
  );
}

export function cartCount(s: State) {
  return s.cart.reduce((n, l) => n + l.qty, 0);
}

export function isSameMonth(iso: string, ref = new Date()) {
  const d = new Date(iso);
  return d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth();
}

export function spentThisMonth(s: State) {
  return round(s.orders.filter((o) => isSameMonth(o.date)).reduce((sum, o) => sum + o.total, 0));
}

export function remaining(s: State) {
  return round(s.monthlyBudget - spentThisMonth(s));
}
