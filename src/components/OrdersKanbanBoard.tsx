"use client";

import React from "react";

export type KanbanOrderStatus =
  | "PENDING_CONFIRMATION"
  | "CONFIRMED"
  | "SHIPPED"
  | "DELIVERED"
  | "RETURNED"
  | "CANCELLED";

export interface KanbanOrderItem {
  id: string;
  customerName: string;
  customerPhone: string;
  totalAmountDzd: number;
  productSummary?: string | null;
  wilaya?: string | null;
  status: string;
}

const COLS: Array<{
  key: KanbanOrderStatus;
  ar: string;
  fr: string;
  badgeClass: string;
}> = [
  {
    key: "PENDING_CONFIRMATION",
    ar: "\u0642\u064a\u062f \u0627\u0644\u062a\u0623\u0643\u064a\u062f",
    fr: "En attente",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
  {
    key: "CONFIRMED",
    ar: "\u0645\u0624\u0643\u062f",
    fr: "Confirm\u00e9",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  },
  {
    key: "SHIPPED",
    ar: "\u062a\u0645 \u0627\u0644\u0634\u062d\u0646",
    fr: "Exp\u00e9di\u00e9",
    badgeClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  },
  {
    key: "DELIVERED",
    ar: "\u062a\u0645 \u0627\u0644\u062a\u0633\u0644\u064a\u0645",
    fr: "Livr\u00e9",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  {
    key: "RETURNED",
    ar: "\u0645\u0631\u062a\u062c\u0639",
    fr: "Retourn\u00e9",
    badgeClass: "bg-orange-500/15 text-orange-300 border-orange-500/30",
  },
  {
    key: "CANCELLED",
    ar: "\u0645\u0644\u063a\u064a",
    fr: "Annul\u00e9",
    badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  },
];

interface Props {
  lang: "ar" | "fr";
  orders: KanbanOrderItem[];
  onStatusChange: (
    orderId: string,
    nextStatus: KanbanOrderStatus
  ) => void | Promise<void>;
}

export function OrdersKanbanBoard({ lang, orders, onStatusChange }: Props) {
  return (
    <div
      dir={lang === "ar" ? "rtl" : "ltr"}
      className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3 items-start overflow-x-auto pb-2 mb-4"
    >
      {COLS.map((col) => {
        const colOrders = orders.filter((o) => o.status === col.key);
        const colTotal = colOrders.reduce(
          (sum, o) => sum + (Number(o.totalAmountDzd) || 0),
          0
        );

        return (
          <section
            key={col.key}
            className="rounded-xl bg-slate-900/90 border border-slate-800 min-h-[360px] flex flex-col"
          >
            <header className="px-3 py-2.5 border-b border-slate-800 flex items-center justify-between gap-2 sticky top-0 bg-slate-900 rounded-t-xl z-10">
              <span className="text-xs font-extrabold text-white truncate">
                {lang === "ar" ? col.ar : col.fr}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${col.badgeClass}`}
              >
                {colOrders.length}
              </span>
            </header>

            <div className="px-3 py-1.5 text-[11px] text-slate-400 border-b border-slate-800/60 tabular-nums">
              {colTotal.toLocaleString("en-US")} DZD
            </div>

            <div className="p-2.5 space-y-2.5 flex-1">
              {colOrders.length === 0 ? (
                <div className="text-center text-xs text-slate-500 py-8">
                  {lang === "ar"
                    ? "\u0644\u0627 \u062a\u0648\u062c\u062f \u0637\u0644\u0628\u0627\u062a"
                    : "Aucune commande"}
                </div>
              ) : (
                colOrders.map((order) => (
                  <article
                    key={order.id}
                    className="rounded-lg bg-slate-950 border border-slate-800 p-2.5 space-y-2 hover:border-indigo-500/50 transition"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          {order.customerName}
                        </div>
                        <div
                          className="text-[11px] text-slate-400"
                          dir="ltr"
                        >
                          {order.customerPhone}
                        </div>
                      </div>
                      <div className="text-xs font-extrabold text-emerald-400 whitespace-nowrap tabular-nums">
                        {(Number(order.totalAmountDzd) || 0).toLocaleString(
                          "en-US"
                        )}
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-300 truncate">
                      {order.productSummary || "-"}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {order.wilaya || "-"}
                    </div>

                    <select
                      aria-label={
                        lang === "ar"
                          ? "\u062a\u063a\u064a\u064a\u0631 \u062d\u0627\u0644\u0629 \u0627\u0644\u0637\u0644\u0628"
                          : "Changer le statut"
                      }
                      value={order.status}
                      onChange={(e) => {
                        const nextStatus = e.target.value as KanbanOrderStatus;
                        try {
                          void onStatusChange(order.id, nextStatus);
                        } catch {
                          // handled by caller
                        }
                      }}
                      className="w-full rounded-md bg-slate-900 border border-slate-700 px-2 py-1 text-[11px] text-white focus:outline-none focus:border-indigo-500"
                    >
                      {COLS.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {lang === "ar" ? opt.ar : opt.fr}
                        </option>
                      ))}
                    </select>
                  </article>
                ))
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}