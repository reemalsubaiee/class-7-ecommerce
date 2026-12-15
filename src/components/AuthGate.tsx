"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { PASSWORD_RULES, passwordProblem, signIn, signUp, useAuth } from "@/lib/auth";
import { BTN_PRI, INPUT } from "./ui";

/** With Supabase, every page needs a signed-in account. Without it, the app runs in this browser only. */
export function AuthGate({ children }: { children: ReactNode }) {
  const auth = useAuth();
  // While loading, render the page: it shows its own placeholder until its data arrives
  // (and Next.js needs the page rendered to check instant navigation).
  if (auth.status === "signed-out") return <AccountForm />;
  return <>{children}</>;
}

function AccountForm() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const setup = mode === "signup";
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const strength = setup && pass ? passwordProblem(pass) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (setup && pass !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    setError("");
    const err = setup ? await signUp(user, pass) : await signIn(user, pass);
    setBusy(false);
    if (err) setError(err);
  }

  const clear = () => setError("");

  return (
    <form onSubmit={submit} className="mx-auto max-w-sm space-y-4 rounded-2xl border border-line bg-card p-6" noValidate>
      <div>
        <h1 className="text-[32px] font-semibold leading-tight">{setup ? "Create your account" : "Sign in"}</h1>
        <p className="text-sm text-mute">
          {setup
            ? "Your expenses and receipts are private: only you can see them."
            : "Sign in to see your expenses and receipts."}
        </p>
      </div>
      <label className="block text-sm font-medium">
        Username
        <input
          autoComplete="username"
          value={user}
          onChange={(e) => {
            setUser(e.target.value);
            clear();
          }}
          className={`${INPUT} mt-1 font-normal`}
        />
      </label>
      <label className="block text-sm font-medium">
        Password
        <input
          type={show ? "text" : "password"}
          autoComplete={setup ? "new-password" : "current-password"}
          value={pass}
          onChange={(e) => {
            setPass(e.target.value);
            clear();
          }}
          className={`${INPUT} mt-1 font-normal`}
        />
      </label>
      {setup && (
        <>
          <label className="block text-sm font-medium">
            Confirm password
            <input
              type={show ? "text" : "password"}
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => {
                setConfirm(e.target.value);
                clear();
              }}
              className={`${INPUT} mt-1 font-normal`}
            />
          </label>
          <div className="rounded-lg bg-soft p-3 text-[13px]" aria-live="polite">
            <p className="mb-1 font-semibold">Your password must have:</p>
            <ul className="space-y-0.5">
              {PASSWORD_RULES.map((r) => {
                const ok = r.test(pass);
                return (
                  <li key={r.label} className={ok ? "text-good" : "text-mute"}>
                    <span aria-hidden className="mr-1.5 inline-block w-3">{ok ? "✓" : "•"}</span>
                    {r.label}
                    <span className="sr-only">{ok ? " (done)" : " (missing)"}</span>
                  </li>
                );
              })}
            </ul>
            {pass && confirm && pass !== confirm && <p className="mt-1 text-accent">✕ The two passwords don&apos;t match.</p>}
          </div>
        </>
      )}
      <label className="flex items-center gap-2 text-sm text-mute">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="h-4 w-4" />
        Show password
      </label>
      {error && (
        <p role="alert" className="text-sm text-accent">
          ✕ {error}
        </p>
      )}
      <button className={`${BTN_PRI} w-full`} disabled={busy || (setup && !!strength)}>
        {busy ? "Please wait…" : setup ? "Create account and sign in" : "Sign in"}
      </button>
      <p className="text-center text-sm text-mute">
        {setup ? "Already have an account? " : "New here? "}
        <button
          type="button"
          className="font-semibold text-primary underline"
          onClick={() => {
            setMode(setup ? "login" : "signup");
            setError("");
            setConfirm("");
          }}
        >
          {setup ? "Sign in" : "Create an account"}
        </button>
      </p>
    </form>
  );
}
