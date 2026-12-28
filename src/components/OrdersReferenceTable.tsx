"use client";

import React, { useEffect, useState } from "react";

export type ReferenceOrderRow = {
id: string;
customerName: string;
customerPhone?: string | null;
wilayaLabel: string;
carrierName: string;
amountDzd: number;
orderStatusLabel: string;
deliveryStatusLabel: string;
rawStatus: string;
};

type Props = {
rows: ReferenceOrderRow[];
lang?: "ar" | "fr";
selectedIds: string[];
onToggleSelect: (id: string) => void;
onToggleAll: () => void;
onWhatsApp: (row: ReferenceOrderRow) => void;
onCall: (row: ReferenceOrderRow) => void;
onEdit: (row: ReferenceOrderRow) => void;
onPrint: (row: ReferenceOrderRow) => void;
onManage: (row: ReferenceOrderRow) => void;
onStatusChange?: (orderId: string, nextStatus: string) => void;
};

const STATUS_OPTIONS = [
{ value: "PENDING_CONFIRMATION", ar: "قيد التأكيد", fr: "En attente" },
{ value: "CONFIRMED", ar: "مؤكد", fr: "Confirmé" },
{ value: "SHIPPED", ar: "تم الشحن", fr: "Expédié" },
{ value: "DELIVERED", ar: "تم التسليم", fr: "Livré" },
{ value: "RETURNED", ar: "مرتجع", fr: "Retourné" },
{ value: "CANCELLED", ar: "ملغي", fr: "Annulé" },
];

export default function OrdersReferenceTable({
rows,
lang = "ar",
selectedIds,
onToggleSelect,
onToggleAll,
onWhatsApp,
onCall,
onEdit,
onPrint,
onManage,
onStatusChange,
}: Props) {
const isAr = lang === "ar";
const allSelected = rows.length > 0 && selectedIds.length === rows.length;
const [openMenuId, setOpenMenuId] = useState<string | null>(null);

useEffect(() => {
if (!openMenuId) return;
const onDocClick = () => setOpenMenuId(null);
document.addEventListener("click", onDocClick);
return () => document.removeEventListener("click", onDocClick);
}, [openMenuId]);

return (
<div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#12161f]">
  <table className="w-full min-w-[920px] border-collapse text-xs">
    <thead>
      <tr className="border-b border-slate-800 bg-[#171c27] text-slate-300">
        <th className="px-3 py-2.5 text-start font-bold">
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={onToggleAll}
              className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900"
            />
            <span>{isAr ? "العميل ورقم الهاتف" : "Client & Tél"}</span>
          </div>
        </th>
        <th className="px-3 py-2.5 text-start font-bold">
          {isAr ? "الولاية والمدينة" : "Wilaya"}
        </th>
        <th className="px-3 py-2.5 text-start font-bold">
          {isAr ? "شركة الشحن" : "Transporteur"}
        </th>
        <th className="px-3 py-2.5 text-start font-bold">
          {isAr ? "المبلغ الإجمالي" : "Montant"}
        </th>
        <th className="px-3 py-2.5 text-start font-bold">
          {isAr ? "حالة الطلب" : "Commande"}
        </th>
        <th className="px-3 py-2.5 text-start font-bold">
          {isAr ? "حالة التوصيل" : "Livraison"}
        </th>
        <th className="px-3 py-2.5 text-center font-bold">
          {isAr ? "الإجراءات السريعة" : "Actions"}
        </th>
      </tr>
    </thead>
    <tbody className="divide-y divide-slate-800/70">
      {rows.length === 0 ? (
        <tr>
          <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
            {isAr ? "لا توجد طلبات مطابقة" : "Aucune commande"}
          </td>
        </tr>
      ) : (
        rows.map((row) => {
          const checked = selectedIds.includes(row.id);
          const isMenuOpen = openMenuId === row.id;
          return (
            <tr key={row.id} className="hover:bg-slate-900/60">
              <td className="px-3 py-2.5 whitespace-nowrap">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleSelect(row.id)}
                    className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900"
                  />
                  <div>
                    <div className="font-semibold text-white">{row.customerName}</div>
                    <div className="text-[11px] text-slate-400" dir="ltr">
                      {row.customerPhone || "-"}
                    </div>
                  </div>
                </div>
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap text-slate-200">{row.wilayaLabel}</td>
              <td className="px-3 py-2.5 whitespace-nowrap text-slate-200">{row.carrierName}</td>
              <td className="px-3 py-2.5 whitespace-nowrap font-semibold text-emerald-300">
                {Number(row.amountDzd || 0).toLocaleString("en-US")} DZD
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap">
                {onStatusChange ? (
                  <select
                    aria-label={isAr ? "حالة الطلب" : "Statut commande"}
                    value={row.rawStatus}
                    onChange={(e) => onStatusChange(row.id, e.target.value)}
                    className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-100 focus:border-emerald-500 focus:outline-none"
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {isAr ? opt.ar : opt.fr}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="rounded-full bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200">
                    {row.orderStatusLabel}
                  </span>
                )}
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap">
                <span className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300">
                  {row.deliveryStatusLabel}
                </span>
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap">
                <div className="relative flex items-center justify-center gap-1.5">
                  <button
                    type="button"
                    title={isAr ? "واتساب" : "WhatsApp"}
                    onClick={() => onWhatsApp(row)}
                    className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-emerald-400 hover:border-emerald-500"
                  >
                    WA
                  </button>
                  <button
                    type="button"
                    title={isAr ? "اتصال" : "Appel"}
                    onClick={() => onCall(row)}
                    className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sky-400 hover:border-sky-500"
                  >
                    TEL
                  </button>
                  <button
                    type="button"
                    title={isAr ? "تعديل" : "Modifier"}
                    onClick={() => onEdit(row)}
                    className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-amber-300 hover:border-amber-500"
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    title={isAr ? "طباعة" : "Imprimer"}
                    onClick={() => onPrint(row)}
                    className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200 hover:border-slate-500"
                  >
                    🖨
                  </button>
                  <button
                    type="button"
                    aria-expanded={isMenuOpen}
                    title={isAr ? "إدارة" : "Options"}
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenMenuId((prev) => (prev === row.id ? null : row.id));
                    }}
                    className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 font-bold text-white hover:border-indigo-400"
                  >
                    ⋮
                  </button>

                  {isMenuOpen && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute end-0 top-8 z-30 w-44 rounded-lg border border-slate-700 bg-[#0f131b] py-1 text-start shadow-xl"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuId(null);
                          onManage(row);
                        }}
                        className="block w-full px-3 py-1.5 text-start text-xs text-slate-200 hover:bg-slate-800"
                      >
                        {isAr ? "فتح الإدارة والسجل" : "Gérer / Historique"}
                      </button>
                      {onStatusChange && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              onStatusChange(row.id, "CONFIRMED");
                            }}
                            className="block w-full px-3 py-1.5 text-start text-xs text-emerald-300 hover:bg-slate-800"
                          >
                            {isAr ? "تأكيد الطلب" : "Confirmer"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              onStatusChange(row.id, "SHIPPED");
                            }}
                            className="block w-full px-3 py-1.5 text-start text-xs text-sky-300 hover:bg-slate-800"
                          >
                            {isAr ? "تحويل إلى تم الشحن" : "Marquer expédié"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              onStatusChange(row.id, "CANCELLED");
                            }}
                            className="block w-full px-3 py-1.5 text-start text-xs text-rose-300 hover:bg-slate-800"
                          >
                            {isAr ? "إلغاء الطلب" : "Annuler"}
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </td>
            </tr>
          );
        })
      )}
    </tbody>
  </table>
</div>
);
}
