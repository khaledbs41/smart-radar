"use client";

import React from "react";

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
};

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
}: Props) {
  const isAr = lang === "ar";
  const allSelected = rows.length > 0 && selectedIds.length === rows.length;

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#12161f]">
      <table className="w-full min-w-[880px] border-collapse text-xs">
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
              return (
                <tr
                  key={row.id}
                  className="transition hover:bg-slate-800/35"
                >
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleSelect(row.id)}
                        className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900"
                      />
                      <div className="min-w-0">
                        <div className="truncate font-bold text-white">
                          {row.customerName}
                        </div>
                        <div dir="ltr" className="text-[11px] text-slate-400">
                          {row.customerPhone || "+213 --- -- --"}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="inline-block rounded-md border border-slate-700/80 bg-[#171c27] px-2.5 py-1 text-[11px] font-semibold text-slate-200">
                      {row.wilayaLabel}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-[#171c27] px-2.5 py-1 text-[11px] font-semibold text-white">
                      <span className="h-2 w-2 rounded-full bg-rose-500" />
                      {row.carrierName}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span dir="ltr" className="font-bold text-white">
                      {row.amountDzd.toLocaleString("en-US")} DZD
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      {row.orderStatusLabel}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                      {row.deliveryStatusLabel}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-center gap-1.5 text-slate-300">
                      <button
                        type="button"
                        onClick={() => onWhatsApp(row)}
                        title={isAr ? "واتساب" : "WhatsApp"}
                        className="rounded-md border border-slate-700/70 bg-[#171c27] p-1.5 text-emerald-400 hover:bg-emerald-500/15"
                      >
                        💬
                      </button>
                      <button
                        type="button"
                        onClick={() => onCall(row)}
                        title={isAr ? "اتصال" : "Appel"}
                        className="rounded-md border border-slate-700/70 bg-[#171c27] p-1.5 hover:bg-slate-700/60"
                      >
                        📞
                      </button>
                      <button
                        type="button"
                        onClick={() => onEdit(row)}
                        title={isAr ? "تعديل" : "Modifier"}
                        className="rounded-md border border-slate-700/70 bg-[#171c27] p-1.5 hover:bg-slate-700/60"
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        onClick={() => onPrint(row)}
                        title={isAr ? "طباعة" : "Imprimer"}
                        className="rounded-md border border-slate-700/70 bg-[#171c27] p-1.5 hover:bg-slate-700/60"
                      >
                        🖨
                      </button>
                      <button
                        type="button"
                        onClick={() => onManage(row)}
                        title={isAr ? "إدارة" : "Gérer"}
                        className="rounded-md border border-slate-700/70 bg-[#171c27] p-1.5 hover:bg-slate-700/60"
                      >
                        ⋮
                      </button>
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