"use client";

import React from "react";
import CodAnalyticsRow, { type AnalyticsOrderItem } from "@/components/CodAnalyticsRow";
import OrdersCompactToolbar from "@/components/OrdersCompactToolbar";
import OrdersReferenceTable, { type ReferenceOrderRow } from "@/components/OrdersReferenceTable";
import type { WorkspaceNavKey } from "@/components/RadarWorkspaceShell";

type SectionCounts = {
  all: number;
  confirmed: number;
  shipping: number;
  cancelled: number;
};

type Props = {
  activeNav: WorkspaceNavKey;
  onBackToDashboard: () => void;
  lang?: "ar" | "fr";
  orders: AnalyticsOrderItem[];
  tableRows: ReferenceOrderRow[];
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onToggleAll: () => void;
  onStatusChange?: (id: string, nextStatus: string) => void | Promise<void>;
  onDeliveryStatusChange?: (id: string, nextDeliveryStatus: string) => void | Promise<void>;
  quickFilter: string;
  onQuickFilterChange: (v: string) => void;
  carrierFilter: string;
  carriers: string[];
  onCarrierChange: (v: string) => void;
  statusFilter: "all" | "confirmed" | "shipping" | "cancelled";
  onStatusChangeFilter?: (v: "all" | "confirmed" | "shipping" | "cancelled") => void;
  onStatusChangeTab?: (v: "all" | "confirmed" | "shipping" | "cancelled") => void;
  counts: SectionCounts;
  onAddOrder: () => void;
  onWhatsApp: (row: ReferenceOrderRow) => void;
  onCall: (row: ReferenceOrderRow) => void;
  onEdit: (row: ReferenceOrderRow) => void;
  onPrint: (row: ReferenceOrderRow) => void;
  onManage: (row: ReferenceOrderRow) => void;
  kanbanSlot?: React.ReactNode;
  deliveriesSlot?: React.ReactNode;
  statsSlot?: React.ReactNode;
  salesSlot?: React.ReactNode;
  performanceSlot?: React.ReactNode;
  settingsSlot?: React.ReactNode;
  subscriptionSlot?: React.ReactNode;
  viewMode: "table" | "board";
  onChangeViewMode: (mode: "table" | "board") => void;
};

export default function WorkspaceSectionRouter({
  activeNav,
  onBackToDashboard,
  lang = "ar",
  orders,
  tableRows,
  selectedIds,
  onToggleSelect,
  onToggleAll,
  onStatusChange,
  onDeliveryStatusChange,
  quickFilter,
  onQuickFilterChange,
  carrierFilter,
  carriers,
  onCarrierChange,
  statusFilter,
  onStatusChangeFilter,
  onStatusChangeTab,
  counts,
  onAddOrder,
  onWhatsApp,
  onCall,
  onEdit,
  onPrint,
  onManage,
  kanbanSlot,
  deliveriesSlot,
  statsSlot,
  salesSlot,
  performanceSlot,
  settingsSlot,
  subscriptionSlot,
  viewMode,
  onChangeViewMode,
}: Props) {
  const isAr = lang === "ar";
  const isDashboard = activeNav === "dashboard";
  const handleFilterStatus = onStatusChangeFilter ?? onStatusChangeTab ?? (() => {});

  const toolbar = (
    <OrdersCompactToolbar
      lang={lang}
      showBackToDashboard={!isDashboard}
      onBackToDashboard={onBackToDashboard}
      quickFilter={quickFilter}
      onQuickFilterChange={onQuickFilterChange}
      carrierFilter={carrierFilter}
      carriers={carriers}
      onCarrierChange={onCarrierChange}
      statusFilter={statusFilter}
      onStatusChange={handleFilterStatus}
      counts={counts}
      onAddOrder={onAddOrder}
    />
  );

  const tableNode = (
    <OrdersReferenceTable
      rows={tableRows}
      lang={lang}
      selectedIds={selectedIds}
      onToggleSelect={onToggleSelect}
      onToggleAll={onToggleAll}
      onStatusChange={onStatusChange}
      onDeliveryStatusChange={onDeliveryStatusChange}
      onWhatsApp={onWhatsApp}
      onCall={onCall}
      onEdit={onEdit}
      onPrint={onPrint}
      onManage={onManage}
      onAddOrder={onAddOrder}
    />
  );

  if (isDashboard) {
    return (
      <div className="space-y-4">
        <CodAnalyticsRow orders={orders} lang={lang} />
        {toolbar}
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => onChangeViewMode("table")}
            className={`rounded-lg border px-3 py-1 text-xs font-bold ${
              viewMode === "table"
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                : "border-slate-800 bg-[#12161f] text-slate-400"
            }`}
          >
            {isAr ? "جدول" : "Tableau"}
          </button>
          <button
            type="button"
            onClick={() => onChangeViewMode("board")}
            className={`rounded-lg border px-3 py-1 text-xs font-bold ${
              viewMode === "board"
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                : "border-slate-800 bg-[#12161f] text-slate-400"
            }`}
          >
            {isAr ? "أعمدة" : "Colonnes"}
          </button>
        </div>
        {viewMode === "board" && kanbanSlot ? kanbanSlot : tableNode}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {toolbar}

      {activeNav === "orders" && (viewMode === "board" && kanbanSlot ? kanbanSlot : tableNode)}

      {activeNav === "deliveries" &&
        (deliveriesSlot ?? <CodAnalyticsRow orders={orders} lang={lang} />)}

      {activeNav === "stats" &&
        (statsSlot ?? <CodAnalyticsRow orders={orders} lang={lang} />)}

      {activeNav === "sales" &&
        (salesSlot ?? (
          <div className="rounded-xl border border-slate-800 bg-[#12161f] p-5 text-xs text-slate-300">
            {isAr ? "قسم الأرباح والمالية" : "Ventes et finances"}
          </div>
        ))}

      {activeNav === "performance" &&
        (performanceSlot ?? (
          <div className="rounded-xl border border-slate-800 bg-[#12161f] p-5 text-xs text-slate-300">
            {isAr ? "قسم الأتمتة والذكاء" : "Automatisation & IA"}
          </div>
        ))}

      {activeNav === "settings" &&
        (settingsSlot ?? (
          <div className="rounded-xl border border-slate-800 bg-[#12161f] p-5 text-xs text-slate-300">
            {isAr ? "إعدادات المتجر والربط" : "Paramètres"}
          </div>
        ))}

      {activeNav === "subscription" &&
        (subscriptionSlot ?? (
          <div className="rounded-xl border border-slate-800 bg-[#12161f] p-5 text-xs text-slate-300">
            {isAr ? "إدارة الباقة والاشتراك" : "Abonnement"}
          </div>
        ))}
    </div>
  );
}