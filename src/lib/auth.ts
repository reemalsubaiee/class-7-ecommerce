"use client";

import { useSyncExternalStore } from "react";
import { getSupabase } from "./supabase";

/**
 * Accounts with Supabase Auth. Everyone signs in with a username; behind the scenes it maps to
 * the email <username>@budget-tracker.local. New accounts are made by the database function
 * public.sign_up, which enforces the password standard below.
 */
export type Auth =
  | { status: "loading" }
  | { status: "unavailable" } // no Supabase keys in .env.local: the app runs in this browser only
  | { status: "signed-out" }
  | { status: "signed-in"; userId: string; username: string; isAdmin: boolean };

const emailFor = (username: string) => `${username.trim().toLowerCase()}@budget-tracker.local`;

const LOADING: Auth = { status: "loading" };
let auth: Auth = LOADING;
let started = false;
const listeners = new Set<() => void>();

function set(next: Auth) {
  auth = next;
  listeners.forEach((l) => l());
}

async function recompute() {
  const sb = getSupabase();
  if (!sb) return set({ status: "unavailable" });
  const { data } = await sb.auth.getSession();
  const user = data.session?.user;
  if (!user) return set({ status: "signed-out" });
  const { data: isAdmin } = await sb.rpc("is_admin");
  set({
    status: "signed-in",
    userId: user.id,
    username: String(user.user_metadata?.username ?? user.email?.split("@")[0] ?? "you"),
    isAdmin: isAdmin === true,
  });
}

function start() {
  if (started) return;
  started = true;
  const sb = getSupabase();
  if (!sb) {
    auth = { status: "unavailable" };
    return;
  }
  void recompute();
  sb.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
      // Run outside the auth callback, as Supabase recommends.
      window.setTimeout(() => void recompute(), 0);
    }
  });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useAuth(): Auth {
  return useSyncExternalStore(
    subscribe,
    () => {
      start();
      return auth;
    },
    () => LOADING,
  );
}

/** Returns an error message, or null when signed in. */
export async function signIn(username: string, password: string): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return "Accounts need Supabase.";
  if (!username.trim() || !password) return "Enter your username and password.";
  const { error } = await sb.auth.signInWithPassword({ email: emailFor(username), password });
  if (error) return /invalid/i.test(error.message) ? "Wrong username or password." : error.message;
  await recompute();
  return null;
}

/** Creates an account (the database checks the username and password rules), then signs in. */
export async function signUp(username: string, password: string): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return "Accounts need Supabase.";
  const name = username.trim();
  if (!/^[A-Za-z0-9_.-]{3,32}$/.test(name)) return "Username: 3 to 32 letters, numbers, dots, dashes or underscores.";
  const problem = passwordProblem(password);
  if (problem) return problem;
  const { error } = await sb.rpc("sign_up", { p_username: name, p_password: password });
  if (error) return error.message;
  return signIn(name, password);
}

export async function signOut() {
  await getSupabase()?.auth.signOut();
}

/**
 * The password standard for every account this app creates.
 * The database checks the same rules (public.password_problem), so they can't be skipped.
 */
export const PASSWORD_RULES: { label: string; test: (p: string) => boolean }[] = [
  { label: "At least 8 characters", test: (p) => p.length >= 8 },
  { label: "An uppercase letter (A–Z)", test: (p) => /[A-Z]/.test(p) },
  { label: "A lowercase letter (a–z)", test: (p) => /[a-z]/.test(p) },
  { label: "A number (0–9)", test: (p) => /[0-9]/.test(p) },
  { label: "A special character, like ! @ # $ %", test: (p) => /[^A-Za-z0-9\s]/.test(p) },
  { label: "No spaces", test: (p) => p.length > 0 && !/\s/.test(p) },
];

/** Passwords are stored with bcrypt, which only uses the first 72 bytes. Accented letters take 2+ bytes. */
export const PASSWORD_MAX_BYTES = 72;
const bytes = (p: string) => new TextEncoder().encode(p).length;

/** Returns the first rule the password breaks, or null when it meets the standard. */
export function passwordProblem(p: string): string | null {
  if (bytes(p) > PASSWORD_MAX_BYTES) return "Too long: use at most 72 characters (fewer if you use accented letters).";
  const broken = PASSWORD_RULES.find((r) => !r.test(p));
  return broken ? `Needs: ${broken.label.charAt(0).toLowerCase()}${broken.label.slice(1)}.` : null;
}

/** When the signed-in account was created and last signed in (ISO strings), for the profile page. */
export async function accountDates(): Promise<{ createdAt: string | null; lastSignIn: string | null }> {
  const { data } = (await getSupabase()?.auth.getUser()) ?? { data: { user: null } };
  return { createdAt: data.user?.created_at ?? null, lastSignIn: data.user?.last_sign_in_at ?? null };
}

/**
 * Changes the signed-in user's own password. Checks the current password first, so someone
 * using an unattended signed-in browser can't change it. Returns an error message, or null.
 */
export async function changePassword(username: string, current: string, next: string): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return "Accounts need Supabase.";
  if (!current) return "Enter your current password.";
  const problem = passwordProblem(next);
  if (problem) return problem;
  if (next === current) return "Choose a new password that's different from the current one.";
  const check = await sb.auth.signInWithPassword({ email: emailFor(username), password: current });
  if (check.error) return "Your current password isn't right.";
  const { error } = await sb.auth.updateUser({ password: next });
  if (error) return "The password wasn't changed. Please try again.";
  return null;
}
