"use client";

import { money } from "@/lib/products";
import { deleteOrder, type State } from "@/lib/store";

const dateFmt = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export function AdminOrders({ s }: { s: State }) {
  if (s.orders.length === 0) {
    return <p className="py-16 text-center text-sm text-neutral-500">No orders yet.</p>;
  }

  function cancel(id: string) {
    if (window.confirm(`Cancel ${id}? It will be removed from the shopper's spending.`)) deleteOrder(id);
  }

  return (
    <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-black/5">
      <table className="w-full text-sm">
        <thead className="border-b border-black/5 text-left text-xs uppercase tracking-wide text-neutral-500">
          <tr>
            <th className="px-4 py-3 font-medium">Order</th>
            <th className="px-4 py-3 font-medium">Date</th>
            <th className="px-4 py-3 font-medium">Items</th>
            <th className="px-4 py-3 text-right font-medium">Total</th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody className="divide-y divide-black/5">
          {s.orders.map((o) => (
            <tr key={o.id} className="align-top">
              <td className="px-4 py-3 font-mono text-xs font-semibold">{o.id}</td>
              <td className="whitespace-nowrap px-4 py-3 text-neutral-600">{dateFmt.format(new Date(o.date))}</td>
              <td className="px-4 py-3 text-neutral-700">
                {o.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")}
              </td>
              <td className="px-4 py-3 text-right font-medium tabular-nums">{money(o.total)}</td>
              <td className="px-4 py-3 text-right">
                <button onClick={() => cancel(o.id)} className="text-neutral-500 hover:text-critical">
                  Cancel
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
