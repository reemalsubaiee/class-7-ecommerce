"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { removeAvatar, uploadAvatar, useAvatar } from "@/lib/avatars";
import { RECEIPT_ACCEPT, ReceiptError } from "@/lib/receipts";
import { PASSWORD_RULES, accountDates, changePassword, signOut, useAuth } from "@/lib/auth";
import { dayLabel, kd, monthKey, sum, today, useStore, type Expense } from "@/lib/store";
import { BTN_GHOST, BTN_PRI, BudgetMeter, Card, INPUT, Skeleton } from "./ui";

const longDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "—";

/** The most common value by amount, e.g. the category you spend most on. */
function topBy(list: Expense[], key: (e: Expense) => string | null) {
  const m = new Map<string, number>();
  for (const e of list) {
    const k = key(e);
    if (k) m.set(k, (m.get(k) ?? 0) + e.fils);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;
}

/** Each signed-in user's own profile: account details, their spending at a glance, and password change. */
export function Profile() {
  const s = useStore();
  const auth = useAuth();
  const [dates, setDates] = useState<{ createdAt: string | null; lastSignIn: string | null } | null>(null);

  useEffect(() => {
    let live = true;
    void accountDates().then((d) => live && setDates(d));
    return () => {
      live = false;
    };
  }, []);

  if (!s || auth.status === "loading") return <Skeleton />;
  if (auth.status === "unavailable") {
    return (
      <Card className="mx-auto max-w-md">
        <p className="text-mute">Profiles need Supabase accounts. Add your project keys to .env.local and restart the app.</p>
      </Card>
    );
  }
  if (auth.status !== "signed-in") return <Skeleton />; // the sign-in screen covers signed-out visitors

  const month = monthKey(today());
  const thisMonth = s.expenses.filter((e) => monthKey(e.date) === month);
  const total = sum(s.expenses);
  const topCat = topBy(s.expenses, (e) => e.category);
  const topPay = topBy(s.expenses, (e) => e.paidWith ?? null);
  const photos = s.expenses.filter((e) => e.receiptPath).length;
  const first = s.expenses.reduce<string | null>((d, e) => (!d || e.date < d ? e.date : d), null);
  const days = new Set(s.expenses.map((e) => e.date)).size;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <ProfilePicture userId={auth.userId} username={auth.username} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[clamp(28px,4vw,40px)] font-semibold leading-tight tracking-tight">{auth.username}</h1>
          <p className="text-sm text-mute">
            <span className="mr-2 inline-block rounded-full border border-line px-2 py-0.5 text-[12px] font-medium text-ink">
              {auth.isAdmin ? "★ Admin" : "Member"}
            </span>
            Member since {longDate(dates?.createdAt ?? null)}
          </p>
        </div>
        <button onClick={() => void signOut()} className={BTN_GHOST}>
          Log out
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-lg font-semibold">This month</h2>
            <Link href="/insights" className="text-sm text-primary hover:underline">
              {s.monthlyBudget > 0 ? "Change budget" : "Set a budget"} →
            </Link>
          </div>
          <p className="text-[32px] font-semibold leading-tight tabular-nums">{kd(sum(thisMonth))}</p>
          <p className="text-sm text-mute">
            {thisMonth.length} expense{thisMonth.length === 1 ? "" : "s"}
            {s.monthlyBudget > 0 ? ` · budget ${kd(s.monthlyBudget)}` : ""}
          </p>
          <BudgetMeter budget={s.monthlyBudget} spent={sum(thisMonth)} />
        </Card>

        <Card>
          <h2 className="mb-3 text-lg font-semibold">Account</h2>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm">
            <dt className="text-mute">Username</dt>
            <dd className="truncate font-medium">{auth.username}</dd>
            <dt className="text-mute">Role</dt>
            <dd>{auth.isAdmin ? "Admin: can see, change and delete everyone's expenses" : "Member: your expenses are locked once added"}</dd>
            <dt className="text-mute">Joined</dt>
            <dd>{longDate(dates?.createdAt ?? null)}</dd>
            <dt className="text-mute">Last sign-in</dt>
            <dd>
              {dates?.lastSignIn
                ? new Date(dates.lastSignIn).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })
                : "—"}
            </dd>
          </dl>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          ["All-time spending", kd(total), `${s.expenses.length} expense${s.expenses.length === 1 ? "" : "s"}`],
          ["Most spent on", topCat?.[0] ?? "—", topCat ? `${kd(topCat[1])} · ${Math.round((topCat[1] / (total || 1)) * 100)}%` : "No expenses yet"],
          ["Usually paid with", topPay?.[0] ?? "—", topPay ? kd(topPay[1]) : "Not recorded yet"],
          ["Receipt photos", String(photos), `${days} day${days === 1 ? "" : "s"} with spending`],
        ].map(([label, value, note]) => (
          <Card key={label}>
            <p className="text-sm text-mute">{label}</p>
            <p className="mt-1 truncate text-2xl font-semibold tabular-nums" title={value}>
              {value}
            </p>
            <p className="mt-0.5 truncate text-[13px] text-mute">{note}</p>
          </Card>
        ))}
      </div>
      {first && <p className="-mt-3 text-[13px] text-mute">First expense logged for {dayLabel(first)}.</p>}

      <PasswordCard username={auth.username} />
    </div>
  );
}

/** Avatar or initial, plus buttons to upload a new picture or take it off the profile. */
export function AvatarImage({ userId, username, size = 96 }: { userId: string; username: string; size?: number }) {
  const { url } = useAvatar(userId);
  const box = { width: size, height: size };
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element -- private signed link, not a static asset
    return <img src={url} alt={`${username}'s profile picture`} style={box} className="shrink-0 rounded-full border border-line object-cover" />;
  }
  return (
    <span
      aria-hidden
      style={{ ...box, fontSize: size * 0.4 }}
      className="grid shrink-0 place-items-center rounded-full bg-ink font-semibold uppercase text-bg"
    >
      {username.charAt(0)}
    </span>
  );
}

function ProfilePicture({ userId, username }: { userId: string; username: string }) {
  const { url } = useAvatar(userId);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMsg(null);
    try {
      await uploadAvatar(userId, file);
      setMsg({ ok: true, text: "Profile picture updated." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ReceiptError ? `${e.label}: ${e.message}` : "The picture couldn't be uploaded. Please try again." });
    }
    setBusy(false);
    if (input.current) input.current.value = "";
  }

  async function remove() {
    setBusy(true);
    const err = await removeAvatar(userId);
    setBusy(false);
    setMsg(err ? { ok: false, text: err } : { ok: true, text: "Picture removed from your profile." });
  }

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className={busy ? "animate-pulse" : undefined}>
        <AvatarImage userId={userId} username={username} />
      </div>
      <input
        ref={input}
        type="file"
        accept={RECEIPT_ACCEPT}
        className="sr-only"
        id="avatar-file"
        onChange={(e) => void pick(e.target.files?.[0])}
        disabled={busy}
      />
      <div className="flex gap-2 text-[13px]">
        <label htmlFor="avatar-file" className={`cursor-pointer text-primary hover:underline ${busy ? "pointer-events-none opacity-50" : ""}`}>
          {busy ? "Uploading…" : url ? "Change photo" : "Add photo"}
        </label>
        {url && !busy && (
          <button onClick={() => void remove()} className="text-mute hover:text-accent">
            Remove
          </button>
        )}
      </div>
      <p className="text-[11px] text-mute">JPG or PNG, up to 5 MB</p>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`max-w-56 text-center text-[12px] ${msg.ok ? "text-good" : "text-accent"}`}>
          {msg.ok ? "✓" : "✕"} {msg.text}
        </p>
      )}
    </div>
  );
}

function PasswordCard({ username }: { username: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (next !== confirm) return setMsg({ ok: false, text: "The two new passwords don't match." });
    setBusy(true);
    const err = await changePassword(username, current, next);
    setBusy(false);
    if (err) return setMsg({ ok: false, text: err });
    setCurrent("");
    setNext("");
    setConfirm("");
    setMsg({ ok: true, text: "Password changed. Use the new one next time you sign in." });
  }

  const type = show ? "text" : "password";
  return (
    <Card>
      <h2 className="text-lg font-semibold">Change password</h2>
      <p className="mb-4 text-sm text-mute">Enter your current password first, so nobody else can change it from a signed-in browser.</p>
      <form onSubmit={submit} className="grid gap-4 md:grid-cols-2" noValidate>
        <div className="space-y-3">
          <label className="block text-sm font-medium">
            Current password
            <input type={type} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" className={`${INPUT} mt-1 font-normal`} />
          </label>
          <label className="block text-sm font-medium">
            New password
            <input type={type} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" className={`${INPUT} mt-1 font-normal`} />
          </label>
          <label className="block text-sm font-medium">
            New password again
            <input type={type} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" className={`${INPUT} mt-1 font-normal`} />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show passwords
          </label>
        </div>
        <div className="space-y-3">
          <ul className="space-y-1 text-sm">
            {PASSWORD_RULES.map((r) => {
              const ok = r.test(next);
              return (
                <li key={r.label} className={ok ? "text-good" : "text-mute"}>
                  <span aria-hidden className="mr-1.5 inline-block w-3">{ok ? "✓" : "•"}</span>
                  {r.label}
                  <span className="sr-only">{ok ? " (done)" : " (missing)"}</span>
                </li>
              );
            })}
          </ul>
          {next && confirm && next !== confirm && <p className="text-sm text-accent">✕ The two new passwords don&apos;t match.</p>}
          {msg && (
            <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-good" : "text-accent"}`}>
              {msg.ok ? "✓" : "✕"} {msg.text}
            </p>
          )}
          <button disabled={busy} className={`${BTN_PRI} w-full`}>
            {busy ? "Changing…" : "Change password"}
          </button>
        </div>
      </form>
    </Card>
  );
}
