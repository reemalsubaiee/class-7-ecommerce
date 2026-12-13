"use client";

import { useState } from "react";
import { adminLogout, useStore } from "@/lib/store";
import { AdminLogin } from "./AdminLogin";
import { AdminOrders } from "./AdminOrders";
import { AdminOverview } from "./AdminOverview";
import { AdminProducts } from "./AdminProducts";

const TABS = ["Overview", "Products", "Orders"] as const;
type Tab = (typeof TABS)[number];

export function Admin() {
  const s = useStore();
  const [tab, setTab] = useState<Tab>("Overview");

  if (!s) return <div className="h-64 animate-pulse rounded-2xl bg-white" />;
  if (!s.adminLoggedIn) return <AdminLogin />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
          <p className="text-sm text-neutral-500">Signed in as admin · demo mode</p>
        </div>
        <div className="ml-auto flex items-center gap-3">
          <div className="flex rounded-lg bg-white p-1 ring-1 ring-black/10" role="tablist">
            {TABS.map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`rounded-md px-3 py-1.5 text-sm ${
                  tab === t ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-100"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <button
            onClick={adminLogout}
            className="rounded-lg px-3 py-2 text-sm text-neutral-600 ring-1 ring-black/10 hover:bg-neutral-100"
          >
            Log out
          </button>
        </div>
      </div>

      {tab === "Overview" && <AdminOverview s={s} />}
      {tab === "Products" && <AdminProducts s={s} />}
      {tab === "Orders" && <AdminOrders s={s} />}
    </div>
  );
}
