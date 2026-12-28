"use client";

import React from "react";

export type ReferenceOrderRow = {
  id: string;
  customerName: string;
  phone: string;
  wilayaCity: string;
  carrierName: string;
  carrierLogo?: string;
  totalAmountLabel: string;
  status: string;
  statusLabel: string;
  deliveryStatus: string;
  deliveryStatusLabel: string;
  selected?: boolean;
};

export type OrdersReferenceTableProps = {
  rows: ReferenceOrderRow[];
  lang?: "ar" | "fr" | string;
  selectedIds?: string[];
  allSelected?: boolean;
  onToggleAll?: ((checked: boolean) => void) | (() => void);
  onToggleSelectAll?: ((checked: boolean) => void) | (() => void);
  onToggleSelect?: (id: string) => void;
  onStatusChange?: (id: string, nextStatus: string) => void | Promise<void>;
  onDeliveryStatusChange?: (id: string, nextDeliveryStatus: string) => void | Promise<void>;
  onWhatsApp?: (row: ReferenceOrderRow) => void;
  onCall?: (row: ReferenceOrderRow) => void;
  onEdit?: (row: ReferenceOrderRow) => void;
  onPrint?: (row: ReferenceOrderRow) => void;
  onManage?: (row: ReferenceOrderRow) => void;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  carrierFilter?: string;
  carriers?: string[];
  onCarrierChange?: (val: string) => void;
  statusFilter?: "all" | "confirmed" | "shipping" | "archived";
  onStatusFilterChange?: (val: "all" | "confirmed" | "shipping" | "archived") => void;
  counts?: { all: number; confirmed: number; shipping: number; archived: number };
  onAddOrder?: () => void;
};

const ORDER_STATUS_OPTIONS = [
  { value: "PENDING_CONFIRMATION", label: "قيد التأكيد" },
  { value: "CONFIRMED", label: "تم التأكيد" },
  { value: "SHIPPED", label: "قيد الشحن" },
  { value: "CANCELLED", label: "ملغى" },
];

const DELIVERY_STATUS_OPTIONS = [
  { value: "PROCESSING", label: "قيد المعالجة" },
  { value: "SHIPPED", label: "تم الشحن" },
  { value: "READY_FOR_DELIVERY", label: "جاهز للتسليم" },
  { value: "DELIVERED", label: "تم التسليم" },
  { value: "RETURNED", label: "مرتجع" },
];

function orderBadgeClass(status: string) {
  const s = status.toUpperCase();
  if (s.includes("CONFIRM") || s.includes("تأكيد")) {
    return "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";
  }
  if (s.includes("CANCEL") || s.includes("ملغ")) {
    return "border-rose-500/40 bg-rose-500/15 text-rose-300";
  }
  return "border-sky-500/40 bg-sky-500/15 text-sky-300";
}

function deliveryBadgeClass(delivery: string) {
  const d = delivery.toUpperCase();
  if (d.includes("PROCESSING") || d.includes("معالج")) {
    return "border-amber-500/40 bg-amber-500/15 text-amber-300";
  }
  if (d.includes("SHIPPED") || d.includes("شحن")) {
    return "border-indigo-500/40 bg-indigo-500/15 text-indigo-300";
  }
  if (d.includes("READY") || d.includes("جاهز") || d.includes("DELIVERED")) {
    return "border-cyan-500/40 bg-cyan-500/15 text-cyan-300";
  }
  return "border-slate-600/50 bg-slate-800/70 text-slate-200";
}

export default function OrdersReferenceTable({
  rows,
  lang = "ar",
  selectedIds,
  allSelected,
  onToggleAll,
  onToggleSelectAll,
  onToggleSelect,
  onStatusChange,
  onDeliveryStatusChange,
  onWhatsApp,
  onCall,
  onEdit,
  onPrint,
  onManage,
  searchValue = "",
  onSearchChange,
  carrierFilter = "ALL",
  carriers = [],
  onCarrierChange,
  statusFilter = "all",
  onStatusFilterChange,
  counts,
  onAddOrder,
}: OrdersReferenceTableProps) {
  const isAr = lang !== "fr";
  const selectedSet = new Set(selectedIds ?? []);
  const isRowSelected = (row: ReferenceOrderRow) =>
    Boolean(row.selected) || selectedSet.has(row.id);

  const computedAllSelected =
    typeof allSelected === "boolean"
      ? allSelected
      : rows.length > 0 && rows.every((r) => isRowSelected(r));

  const toggleAllFn = onToggleAll ?? onToggleSelectAll;
  const handleToggleAll = (checked: boolean) => {
    if (!toggleAllFn) return;
    if (toggleAllFn.length >= 1) {
      (toggleAllFn as (checked: boolean) => void)(checked);
    } else {
      (toggleAllFn as () => void)();
    }
  };

  const tabCounts = counts ?? {
    all: rows.length,
    confirmed: rows.filter((r) => r.status === "CONFIRMED").length,
    shipping: rows.filter((r) => r.status === "SHIPPED").length,
    archived: rows.filter((r) => ["CANCELLED", "RETURNED"].includes(r.status)).length,
  };

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0b101b] p-3">
        <div className="flex flex-wrap items-center gap-2">
          {onAddOrder && (
            <button
              type="button"
              onClick={onAddOrder}
              className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-500"
            >
              {isAr ? "+ إضافة طلب جديد" : "+ Nouvelle commande"}
            </button>
          )}
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-slate-950/80 p-1 text-[11px]">
            {(
              [
                ["all", isAr ? `الكل (${tabCounts.all})` : `Tous (${tabCounts.all})`],
                ["confirmed", isAr ? `مؤكدة (${tabCounts.confirmed})` : `Confirmés (${tabCounts.confirmed})`],
                ["shipping", isAr ? `قيد الشحن (${tabCounts.shipping})` : `Expédiés (${tabCounts.shipping})`],
                ["archived", isAr ? `ملفاة (${tabCounts.archived})` : `Archivés (${tabCounts.archived})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => onStatusFilterChange?.(key)}
                className={`rounded-lg px-2.5 py-1 font-semibold ${
                  statusFilter === key
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onCarrierChange && (
            <select
              value={carrierFilter}
              onChange={(e) => onCarrierChange(e.target.value)}
              aria-label={isAr ? "شركة الشحن" : "Transporteur"}
              className="rounded-xl border border-white/10 bg-slate-950 px-3 py-2 text-xs text-slate-200"
            >
              <option value="ALL">{isAr ? "شركة الشحن" : "Transporteurs"}</option>
              {carriers.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
          {onSearchChange && (
            <input
              value={searchValue}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={isAr ? "تصفية سريعة..." : "Filtre rapide..."}
              className="w-52 rounded-xl border border-white/10 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
            />
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#0b101b]">
        <table className="w-full min-w-[920px] border-collapse text-right text-xs text-slate-200">
          <thead>
            <tr className="border-b border-white/10 bg-white/[0.03] text-slate-300">
              <th className="w-10 px-3 py-3.5 text-center">
                <input
                  type="checkbox"
                  checked={computedAllSelected}
                  onChange={(e) => handleToggleAll(e.target.checked)}
                  aria-label="تحديد كل الطلبات"
                  className="h-4 w-4 rounded border-white/20 bg-slate-900 accent-blue-500"
                />
              </th>
              <th className="px-4 py-3.5 font-bold">العميل ورقم الهاتف</th>
              <th className="px-4 py-3.5 font-bold">الولاية والمدينة</th>
              <th className="px-4 py-3.5 font-bold">شركة الشحن</th>
              <th className="px-4 py-3.5 font-bold">المبلغ الإجمالي</th>
              <th className="px-4 py-3.5 font-bold">حالة الطلب</th>
              <th className="px-4 py-3.5 font-bold">حالة التوصيل</th>
              <th className="px-4 py-3.5 font-bold">الإجراءات السريعة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {rows.map((row) => (
              <tr key={row.id} className="transition hover:bg-white/[0.03]">
                <td className="px-3 py-3.5 text-center">
                  <input
                    type="checkbox"
                    checked={isRowSelected(row)}
                    onChange={() => onToggleSelect?.(row.id)}
                    aria-label={`تحديد ${row.customerName}`}
                    className="h-4 w-4 rounded border-white/20 bg-slate-900 accent-blue-500"
                  />
                </td>
                <td className="px-4 py-3.5">
                  <div className="font-bold text-white">{row.customerName}</div>
                  <div dir="ltr" className="mt-0.5 text-right font-mono text-[11px] text-slate-400">
                    {row.phone}
                  </div>
                </td>
                <td className="px-4 py-3.5 text-slate-200">{row.wilayaCity}</td>
                <td className="px-4 py-3.5">
                  <span className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-slate-900/90 px-2.5 py-1 text-[11px] font-semibold text-white">
                    {row.carrierName}
                  </span>
                </td>
                <td className="px-4 py-3.5 font-mono font-bold text-slate-100">
                  {row.totalAmountLabel}
                </td>
                <td className="px-4 py-3.5">
                  <select
                    value={row.status}
                    onChange={(e) => void onStatusChange?.(row.id, e.target.value)}
                    aria-label={`حالة الطلب ${row.customerName}`}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-bold outline-none ${orderBadgeClass(
                      row.status || row.statusLabel
                    )}`}
                  >
                    {ORDER_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value} className="bg-slate-950 text-white">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3.5">
                  <select
                    value={row.deliveryStatus}
                    onChange={(e) => void onDeliveryStatusChange?.(row.id, e.target.value)}
                    aria-label={`حالة التوصيل ${row.customerName}`}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-bold outline-none ${deliveryBadgeClass(
                      row.deliveryStatus || row.deliveryStatusLabel
                    )}`}
                  >
                    {DELIVERY_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value} className="bg-slate-950 text-white">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3.5">
                  <div className="flex items-center gap-2 text-slate-300">
                    {onWhatsApp && (
                      <button
                        type="button"
                        title="واتساب"
                        onClick={() => onWhatsApp(row)}
                        className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] hover:border-emerald-400/50 hover:text-emerald-300"
                      >
                        WA
                      </button>
                    )}
                    {onCall && (
                      <button
                        type="button"
                        title="اتصال"
                        onClick={() => onCall(row)}
                        className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] hover:border-sky-400/50 hover:text-sky-300"
                      >
                        ☎
                      </button>
                    )}
                    {onEdit && (
                      <button
                        type="button"
                        title="تعديل"
                        onClick={() => onEdit(row)}
                        className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] hover:border-amber-400/50 hover:text-amber-300"
                      >
                        ✎
                      </button>
                    )}
                    {onPrint && (
                      <button
                        type="button"
                        title="طباعة"
                        onClick={() => onPrint(row)}
                        className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] hover:border-indigo-400/50 hover:text-indigo-300"
                      >
                        ⎙
                      </button>
                    )}
                    {onManage && (
                      <button
                        type="button"
                        title="إدارة"
                        onClick={() => onManage(row)}
                        className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] hover:border-white/30 hover:text-white"
                      >
                        ⋮
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}