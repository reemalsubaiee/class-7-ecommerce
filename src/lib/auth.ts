"use client";

import { useSyncExternalStore } from "react";
import { getSupabase } from "./supabase";

/**
 * Admin sign-in with Supabase Auth.
 * Admins sign in with a username; behind the scenes it maps to <username>@budget-tracker.local.
 */
export type Auth =
  | { status: "loading" }
  | { status: "unavailable" } // no Supabase keys in .env.local
  | { status: "needs-setup" } // no admin account exists yet
  | { status: "signed-out" }
  | { status: "signed-in"; username: string };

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
  if (user) {
    const { data: isAdmin, error } = await sb.rpc("is_admin");
    if (!error && isAdmin === true) {
      return set({ status: "signed-in", username: String(user.user_metadata?.username ?? user.email?.split("@")[0] ?? "admin") });
    }
    // Signed in but not an admin: don't keep that session around.
    await sb.auth.signOut();
  }
  const { data: exists, error } = await sb.rpc("admin_exists");
  set({ status: !error && exists === false ? "needs-setup" : "signed-out" });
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

/** Returns an error message, or null when signed in as an admin. */
export async function signIn(username: string, password: string): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return "Admin sign-in needs Supabase.";
  if (!username.trim() || !password) return "Enter your username and password.";
  const { error } = await sb.auth.signInWithPassword({ email: emailFor(username), password });
  if (error) {
    return /invalid/i.test(error.message) ? "Wrong username or password." : error.message;
  }
  await recompute();
  return auth.status === "signed-in" ? null : "This account isn't an admin.";
}

/** Creates the first admin account (refused by the database once one exists), then signs in. */
export async function createFirstAdmin(username: string, password: string): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return "Admin accounts need Supabase.";
  const problem = passwordProblem(password);
  if (problem) return problem;
  const { error } = await sb.rpc("create_first_admin", { p_username: username.trim(), p_password: password });
  if (error) return error.message;
  return signIn(username, password);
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

/** Returns the first rule the password breaks, or null when it meets the standard. */
export function passwordProblem(p: string): string | null {
  if (p.length > 72) return "Use at most 72 characters.";
  const broken = PASSWORD_RULES.find((r) => !r.test(p));
  return broken ? `Needs: ${broken.label.charAt(0).toLowerCase()}${broken.label.slice(1)}.` : null;
}
