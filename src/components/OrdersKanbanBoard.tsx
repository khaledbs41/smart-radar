"use client";

import React, { useEffect, useState } from "react";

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
  updatingOrderId?: string | null;
  onStatusChange: (
    orderId: string,
    nextStatus: KanbanOrderStatus
  ) => void | Promise<void>;
}

export function OrdersKanbanBoard({
  lang,
  orders,
  updatingOrderId = null,
  onStatusChange,
}: Props) {
  const [draggedOrderId, setDraggedOrderId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<KanbanOrderStatus | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    order: KanbanOrderItem;
    nextStatus: "RETURNED" | "CANCELLED";
  } | null>(null);

  useEffect(() => {
    if (!pendingConfirm) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPendingConfirm(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pendingConfirm]);

  const dispatchStatusChange = (
    orderId: string,
    nextStatus: KanbanOrderStatus
  ) => {
    try {
      void onStatusChange(orderId, nextStatus);
    } catch {
      // handled by caller
    }
  };

  const triggerStatusChange = (orderId: string, nextStatus: KanbanOrderStatus) => {
    if (updatingOrderId) return;
    const current = orders.find((o) => o.id === orderId);
    if (!current || current.status === nextStatus) return;

    if (nextStatus === "RETURNED" || nextStatus === "CANCELLED") {
      setPendingConfirm({ order: current, nextStatus });
      return;
    }

    dispatchStatusChange(orderId, nextStatus);
  };

  const handleCopyPhone = async (orderId: string, phone: string) => {
    if (!phone || phone === "-") return;
    try {
      await navigator.clipboard.writeText(phone);
      setCopiedOrderId(orderId);
      window.setTimeout(() => {
        setCopiedOrderId((prev) => (prev === orderId ? null : prev));
      }, 1500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const pendingColMeta = pendingConfirm
    ? COLS.find((c) => c.key === pendingConfirm.nextStatus)
    : null;

  return (
    <>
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
          const isDropTarget = dragOverCol === col.key && !updatingOrderId;

          return (
            <section
              key={col.key}
              onDragOver={(e) => {
                if (updatingOrderId) return;
                e.preventDefault();
                if (dragOverCol !== col.key) setDragOverCol(col.key);
              }}
              onDragLeave={() => {
                if (dragOverCol === col.key) setDragOverCol(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const droppedId =
                  e.dataTransfer.getData("text/plain") || draggedOrderId;
                setDragOverCol(null);
                setDraggedOrderId(null);
                if (droppedId) {
                  triggerStatusChange(droppedId, col.key);
                }
              }}
              className={`rounded-xl bg-slate-900/90 border min-h-[360px] flex flex-col transition ${
                isDropTarget
                  ? "border-indigo-400 ring-2 ring-indigo-500/30"
                  : "border-slate-800"
              }`}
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
                  colOrders.map((order) => {
                    const isUpdating = updatingOrderId === order.id;
                    const isAnyUpdating = Boolean(updatingOrderId);
                    const isDragging = draggedOrderId === order.id;
                    const isCopied = copiedOrderId === order.id;

                    return (
                      <article
                        key={order.id}
                        draggable={!isAnyUpdating && !pendingConfirm}
                        onDragStart={(e) => {
                          if (isAnyUpdating || pendingConfirm) {
                            e.preventDefault();
                            return;
                          }
                          setDraggedOrderId(order.id);
                          e.dataTransfer.setData("text/plain", order.id);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onDragEnd={() => {
                          setDraggedOrderId(null);
                          setDragOverCol(null);
                        }}
                        aria-busy={isUpdating}
                        className={`rounded-lg bg-slate-950 border p-2.5 space-y-2 transition ${
                          isUpdating
                            ? "border-indigo-500/60 opacity-70 pointer-events-none"
                            : isAnyUpdating
                            ? "border-slate-800 opacity-80"
                            : "border-slate-800 hover:border-indigo-500/50 cursor-grab active:cursor-grabbing"
                        } ${isDragging ? "ring-2 ring-indigo-500/40" : ""}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">
                              {order.customerName}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span
                                className="text-[11px] text-slate-400"
                                dir="ltr"
                              >
                                {order.customerPhone}
                              </span>
                              {order.customerPhone && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopyPhone(
                                      order.id,
                                      order.customerPhone
                                    )
                                  }
                                  className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300 hover:text-white hover:border-indigo-500 transition"
                                >
                                  {isCopied
                                    ? lang === "ar"
                                      ? "تم النسخ"
                                      : "Copié"
                                    : lang === "ar"
                                    ? "نسخ"
                                    : "Copier"}
                                </button>
                              )}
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

                        {isUpdating && (
                          <div className="flex items-center gap-1.5 text-[11px] text-indigo-300 font-semibold">
                            <span className="inline-block h-3 w-3 rounded-full border-2 border-indigo-400 border-t-transparent animate-spin" />
                            <span>
                              {lang === "ar"
                                ? "\u062c\u0627\u0631\u064a \u0627\u0644\u062a\u062d\u062f\u064a\u062b..."
                                : "Mise à jour..."}
                            </span>
                          </div>
                        )}

                        <select
                          aria-label={
                            lang === "ar"
                              ? "\u062a\u063a\u064a\u064a\u0631 \u062d\u0627\u0644\u0629 \u0627\u0644\u0637\u0644\u0628"
                              : "Changer le statut"
                          }
                          disabled={isAnyUpdating}
                          value={order.status}
                          onChange={(e) => {
                            const nextStatus = e.target.value as KanbanOrderStatus;
                            triggerStatusChange(order.id, nextStatus);
                          }}
                          className="w-full rounded-md bg-slate-900 border border-slate-700 px-2 py-1 text-[11px] text-white focus:outline-none focus:border-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          {COLS.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {lang === "ar" ? opt.ar : opt.fr}
                            </option>
                          ))}
                        </select>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
      </div>

      {pendingConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPendingConfirm(null)}
        >
          <div
            dir={lang === "ar" ? "rtl" : "ltr"}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl bg-slate-900 border border-slate-700 p-4 space-y-3 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-extrabold">
                {lang === "ar"
                  ? "تأكيد نقل الطلبية"
                  : "Confirmer le changement"}
              </div>
              {pendingColMeta && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${pendingColMeta.badgeClass}`}
                >
                  {lang === "ar" ? pendingColMeta.ar : pendingColMeta.fr}
                </span>
              )}
            </div>

            <div className="text-xs text-slate-300 space-y-1">
              <div>
                {lang === "ar" ? "الزبون: " : "Client : "}
                <span className="font-bold text-white">
                  {pendingConfirm.order.customerName}
                </span>
              </div>
              <div dir="ltr" className="text-slate-400">
                {pendingConfirm.order.customerPhone}
              </div>
              <div className="text-emerald-400 font-bold tabular-nums">
                {(
                  Number(pendingConfirm.order.totalAmountDzd) || 0
                ).toLocaleString("en-US")}{" "}
                DZD
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="px-3 py-1.5 rounded-lg text-xs bg-slate-800 hover:bg-slate-700 transition"
              >
                {lang === "ar" ? "إلغاء" : "Annuler"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingConfirm;
                  setPendingConfirm(null);
                  dispatchStatusChange(target.order.id, target.nextStatus);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-500 transition"
              >
                {lang === "ar" ? "تأكيد النقل" : "Confirmer"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}