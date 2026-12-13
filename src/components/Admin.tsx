"use client";

import { useState, type FormEvent } from "react";
import { PASSWORD_RULES, createFirstAdmin, passwordProblem, signIn, signOut, useAuth } from "@/lib/auth";
import {
  FALLBACK_CATEGORY,
  addCategory,
  clearAll,
  deleteCategory,
  kd,
  loadSamples,
  renameCategory,
  sum,
  useStore,
  type State,
} from "@/lib/store";
import { BTN, BTN_GHOST, BTN_PRI, Card, INPUT, Skeleton } from "./ui";

export function Admin() {
  const s = useStore();
  const auth = useAuth();
  if (!s || auth.status === "loading") return <Skeleton />;
  if (auth.status === "unavailable") {
    return (
      <Card className="mx-auto max-w-md space-y-2">
        <h1 className="text-[32px] font-semibold leading-tight">Admin</h1>
        <p className="text-mute">Admin sign-in needs Supabase. Add your project keys to .env.local and restart the app.</p>
      </Card>
    );
  }
  if (auth.status === "needs-setup") return <AccountForm mode="setup" />;
  if (auth.status === "signed-out") return <AccountForm mode="login" />;
  return <Dashboard s={s} username={auth.username} />;
}

function AccountForm({ mode }: { mode: "setup" | "login" }) {
  const setup = mode === "setup";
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
    const err = setup ? await createFirstAdmin(user, pass) : await signIn(user, pass);
    setBusy(false);
    if (err) setError(err);
  }

  const clear = () => setError("");

  return (
    <form onSubmit={submit} className="mx-auto max-w-sm space-y-4 rounded-2xl border border-line bg-card p-6" noValidate>
      <div>
        <h1 className="text-[32px] font-semibold leading-tight">{setup ? "Create the admin account" : "Admin login"}</h1>
        <p className="text-sm text-mute">
          {setup
            ? "There's no admin yet. The first account you create here becomes the admin; after that this form disappears."
            : "Sign in with your admin username and password."}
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
        {busy ? "Please wait…" : setup ? "Create account and sign in" : "Log in"}
      </button>
    </form>
  );
}

function Dashboard({ s, username }: { s: State; username: string }) {
  const [newCat, setNewCat] = useState("");
  const [catError, setCatError] = useState("");
  const [renaming, setRenaming] = useState<{ from: string; to: string } | null>(null);
  const [pending, setPending] = useState<null | { kind: "delete"; name: string } | { kind: "clear" }>(null);

  const days = new Set(s.expenses.map((e) => e.date)).size;
  const total = sum(s.expenses);

  function add(e: FormEvent) {
    e.preventDefault();
    const err = addCategory(newCat);
    setCatError(err ?? "");
    if (!err) setNewCat("");
  }

  function rename(e: FormEvent) {
    e.preventDefault();
    if (!renaming) return;
    const err = renameCategory(renaming.from, renaming.to);
    setCatError(err ?? "");
    if (!err) setRenaming(null);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <h1 className="text-[clamp(32px,5vw,48px)] font-semibold leading-[1.05] tracking-tight">Admin</h1>
          <p className="text-mute">Signed in as {username}</p>
        </div>
        <button onClick={() => void signOut()} className={`${BTN_GHOST} ml-auto`}>
          Log out
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          ["Expenses logged", String(s.expenses.length)],
          ["All-time total", kd(total)],
          ["Days with spending", String(days)],
          ["Average per day", kd(days ? Math.round(total / days) : 0)],
        ].map(([label, value]) => (
          <Card key={label}>
            <p className="text-sm text-mute">{label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <Card className="p-0">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-lg font-semibold">Categories</h2>
            <p className="text-sm text-mute">Deleting a category moves its expenses to “{FALLBACK_CATEGORY}”.</p>
          </div>
          <ul>
            {s.categories.map((c) => {
              const items = s.expenses.filter((e) => e.category === c);
              return (
                <li key={c} className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-2 first:border-t-0">
                  {renaming?.from === c ? (
                    <form onSubmit={rename} className="flex flex-1 gap-2" noValidate>
                      <input
                        autoFocus
                        aria-label={`New name for ${c}`}
                        value={renaming.to}
                        onChange={(e) => setRenaming({ from: c, to: e.target.value })}
                        className={INPUT}
                      />
                      <button className={BTN_PRI}>Save</button>
                      <button type="button" onClick={() => setRenaming(null)} className={BTN_GHOST}>
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <>
                      <span className="flex-1 font-medium">{c}</span>
                      <span className="text-sm tabular-nums text-mute">
                        {items.length} · {kd(sum(items))}
                      </span>
                      {c !== FALLBACK_CATEGORY && (
                        <span className="flex">
                          <button
                            onClick={() => {
                              setCatError("");
                              setRenaming({ from: c, to: c });
                            }}
                            className="min-h-11 px-2 text-sm text-primary hover:underline"
                          >
                            Rename
                          </button>
                          <button
                            onClick={() => setPending({ kind: "delete", name: c })}
                            className="min-h-11 px-2 text-sm text-mute hover:text-accent"
                          >
                            Delete
                          </button>
                        </span>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          <form onSubmit={add} className="flex gap-2 border-t border-line px-5 py-4" noValidate>
            <input
              value={newCat}
              onChange={(e) => {
                setNewCat(e.target.value);
                setCatError("");
              }}
              placeholder="New category, e.g. Coffee"
              aria-label="New category name"
              className={INPUT}
            />
            <button className={BTN_PRI}>Add</button>
          </form>
          {catError && (
            <p role="alert" className="px-5 pb-4 text-sm text-accent">
              ✕ {catError}
            </p>
          )}
        </Card>

        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">Data</h2>
          <p className="text-sm text-mute">Expenses, categories and the budget are saved in Supabase when it&apos;s connected, otherwise in this browser.</p>
          <button onClick={loadSamples} className={`${BTN_GHOST} w-full`}>
            Add the 3 example expenses
          </button>
          <button onClick={() => setPending({ kind: "clear" })} className={`${BTN_GHOST} w-full text-accent`}>
            Delete all expenses
          </button>
        </Card>
      </div>

      {pending && (
        <div className="fixed inset-0 z-30 grid place-items-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="dlg">
          <div className="w-full max-w-sm space-y-4 rounded-2xl bg-card p-6">
            <h2 id="dlg" className="text-lg font-semibold">
              {pending.kind === "clear" ? "Delete all expenses?" : `Delete “${pending.name}”?`}
            </h2>
            <p className="text-sm text-mute">
              {pending.kind === "clear"
                ? "Every expense and custom category will be deleted for everyone using this tracker. This can't be undone."
                : (() => {
                    const n = s.expenses.filter((e) => e.category === pending.name).length;
                    return `Its ${n} expense${n === 1 ? "" : "s"} ${n === 1 ? "moves" : "move"} to “${FALLBACK_CATEGORY}”.`;
                  })()}
            </p>
            <div className="flex justify-end gap-2">
              <button autoFocus onClick={() => setPending(null)} className={BTN_GHOST}>
                Keep it
              </button>
              <button
                onClick={() => {
                  if (pending.kind === "clear") clearAll();
                  else deleteCategory(pending.name);
                  setPending(null);
                }}
                className={`${BTN} bg-accent text-white`}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

