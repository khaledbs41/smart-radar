"use client";

import React from "react";

type Props = {
  lang?: "ar" | "fr";
  showBackToDashboard?: boolean;
  onBackToDashboard?: () => void;
  quickFilter: string;
  onQuickFilterChange: (v: string) => void;
  carrierFilter: string;
  carriers: string[];
  onCarrierChange: (v: string) => void;
  statusFilter: "all" | "confirmed" | "shipping" | "cancelled";
  onStatusChange: (v: "all" | "confirmed" | "shipping" | "cancelled") => void;
  counts: { all: number; confirmed: number; shipping: number; cancelled: number };
  onAddOrder: () => void;
};

export default function OrdersCompactToolbar({
  lang = "ar",
  showBackToDashboard,
  onBackToDashboard,
  quickFilter,
  onQuickFilterChange,
  carrierFilter,
  carriers,
  onCarrierChange,
  statusFilter,
  onStatusChange,
  counts,
  onAddOrder,
}: Props) {
  const isAr = lang === "ar";

  return (
    <div className="space-y-2.5">
      {showBackToDashboard && onBackToDashboard && (
        <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#12161f] px-3.5 py-2">
          <span className="text-xs font-bold text-slate-200">
            {isAr ? "عرض قسم مستقل" : "Section dédiée"}
          </span>
          <button
            type="button"
            onClick={onBackToDashboard}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20"
          >
            {isAr ? "← العودة إلى لوحة القيادة" : "← Retour au tableau de bord"}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#12161f] p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={quickFilter}
            onChange={(e) => onQuickFilterChange(e.target.value)}
            placeholder={isAr ? "تصفية سريعة..." : "Filtre rapide..."}
            className="w-44 rounded-lg border border-slate-700/80 bg-[#171c27] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
          />

          <select
            value={carrierFilter}
            onChange={(e) => onCarrierChange(e.target.value)}
            className="rounded-lg border border-slate-700/80 bg-[#171c27] px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
          >
            <option value="all">{isAr ? "شركة الشحن" : "Transporteur"}</option>
            {carriers.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ["all", isAr ? `الكل (${counts.all})` : `Tous (${counts.all})`],
                [
                  "confirmed",
                  isAr ? `مؤكدة (${counts.confirmed})` : `Confirmées (${counts.confirmed})`,
                ],
                [
                  "shipping",
                  isAr ? `قيد الشحن (${counts.shipping})` : `En transit (${counts.shipping})`,
                ],
                [
                  "cancelled",
                  isAr ? `ملغاة (${counts.cancelled})` : `Annulées (${counts.cancelled})`,
                ],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => onStatusChange(key)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                  statusFilter === key
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                    : "border-slate-800 bg-[#171c27] text-slate-400 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onAddOrder}
          className="rounded-lg bg-[#16a34a] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#15803d]"
        >
          {isAr ? "+ إضافة طلب جديد" : "+ Nouvelle commande"}
        </button>
      </div>
    </div>
  );
}