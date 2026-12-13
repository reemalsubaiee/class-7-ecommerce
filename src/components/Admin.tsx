"use client";

import { useState, type FormEvent } from "react";
import {
  DEMO_ADMIN,
  FALLBACK_CATEGORY,
  addCategory,
  adminLogin,
  adminLogout,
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
  if (!s) return <Skeleton />;
  return s.adminLoggedIn ? <Dashboard s={s} /> : <Login />;
}

function Login() {
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [error, setError] = useState("");

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!adminLogin(user, pass)) setError("Wrong username or password.");
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-sm space-y-4 rounded-2xl border border-line bg-card p-6" noValidate>
      <div>
        <h1 className="text-[32px] font-semibold leading-tight">Admin login</h1>
        <p className="text-sm text-mute">Pretend login for the demo — no real accounts.</p>
      </div>
      <label className="block text-sm font-medium">
        Username
        <input
          autoComplete="username"
          value={user}
          onChange={(e) => {
            setUser(e.target.value);
            setError("");
          }}
          className={`${INPUT} mt-1 font-normal`}
        />
      </label>
      <label className="block text-sm font-medium">
        Password
        <input
          type="password"
          autoComplete="current-password"
          value={pass}
          onChange={(e) => {
            setPass(e.target.value);
            setError("");
          }}
          className={`${INPUT} mt-1 font-normal`}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-accent">
          ✕ {error}
        </p>
      )}
      <button className={`${BTN_PRI} w-full`}>Log in</button>
      <p className="rounded-lg bg-soft p-3 text-[13px] text-mute">
        Demo credentials: <code className="font-mono">{DEMO_ADMIN.username}</code> /{" "}
        <code className="font-mono">{DEMO_ADMIN.password}</code>
      </p>
    </form>
  );
}

function Dashboard({ s }: { s: State }) {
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
          <p className="text-mute">Signed in as admin · demo mode</p>
        </div>
        <button onClick={adminLogout} className={`${BTN_GHOST} ml-auto`}>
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

