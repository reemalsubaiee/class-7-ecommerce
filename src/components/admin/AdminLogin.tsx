"use client";

import { useState, type FormEvent } from "react";
import { DEMO_ADMIN, adminLogin } from "@/lib/store";

export function AdminLogin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!adminLogin(username, password)) setError("Wrong username or password.");
  }

  return (
    <div className="mx-auto max-w-sm py-10">
      <form onSubmit={submit} className="space-y-4 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-black/5">
        <div>
          <h1 className="text-xl font-semibold">Admin login</h1>
          <p className="mt-1 text-sm text-neutral-500">Pretend login for the demo — no real accounts.</p>
        </div>
        <div className="space-y-1">
          <label htmlFor="username" className="text-sm font-medium">
            Username
          </label>
          <input
            id="username"
            autoComplete="username"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setError("");
            }}
            className="w-full rounded-lg border border-black/10 px-3 py-2 outline-none focus:border-series"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="password" className="text-sm font-medium">
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setError("");
            }}
            className="w-full rounded-lg border border-black/10 px-3 py-2 outline-none focus:border-series"
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-critical">
            ✕ {error}
          </p>
        )}
        <button className="w-full rounded-lg bg-neutral-900 py-2.5 font-medium text-white hover:bg-neutral-700">
          Log in
        </button>
        <p className="rounded-lg bg-neutral-50 p-3 text-xs text-neutral-600">
          Demo credentials: <code className="font-mono">{DEMO_ADMIN.username}</code> /{" "}
          <code className="font-mono">{DEMO_ADMIN.password}</code>
        </p>
      </form>
    </div>
  );
}
