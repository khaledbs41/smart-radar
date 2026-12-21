"use client";

import React, { useState } from "react";

export type WorkspaceNavKey =
  | "dashboard"
  | "performance"
  | "products"
  | "orders"
  | "customers"
  | "deliveries"
  | "invoices"
  | "stats"
  | "sales"
  | "subscription"
  | "settings";

type RadarWorkspaceShellProps = {
  brandName?: string;
  activeNav: WorkspaceNavKey;
  onSelectNav: (key: WorkspaceNavKey) => void;
  period: "today" | "yesterday" | "week" | "month";
  onChangePeriod: (period: "today" | "yesterday" | "week" | "month") => void;
  onOpenFilter?: () => void;
  subscriptionSlot?: React.ReactNode;
  children: React.ReactNode;
};

const NAV_ITEMS: Array<{ key: WorkspaceNavKey; label: string; badge?: string }> = [
  { key: "dashboard", label: "لوحة التحكم" },
  { key: "performance", label: "الأداء" },
  { key: "products", label: "المنتجات" },
  { key: "orders", label: "الطلبات" },
  { key: "customers", label: "العملاء", badge: "NEW" },
  { key: "deliveries", label: "التوصيل" },
  { key: "invoices", label: "الفواتير" },
  { key: "stats", label: "الإحصائيات" },
  { key: "sales", label: "المبيعات" },
  { key: "subscription", label: "الباقة والتجديد" },
  { key: "settings", label: "الإعدادات" },
];

const PERIODS: Array<{ key: "today" | "yesterday" | "week" | "month"; label: string }> = [
  { key: "today", label: "اليوم" },
  { key: "yesterday", label: "أمس" },
  { key: "week", label: "الأسبوع الماضي" },
  { key: "month", label: "الشهر الماضي" },
];

export default function RadarWorkspaceShell({
  brandName = "الرادار الذكي",
  activeNav,
  onSelectNav,
  period,
  onChangePeriod,
  onOpenFilter,
  subscriptionSlot,
  children,
}: RadarWorkspaceShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const currentLabel =
    NAV_ITEMS.find((item) => item.key === activeNav)?.label ?? "لوحة التحكم";

  return (
    <div dir="rtl" className="flex min-h-screen bg-[#f5f6fa] text-slate-900">
      <aside
        className={`fixed inset-y-0 right-0 z-40 flex w-64 flex-col bg-[#241447] text-slate-100 transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/25 text-sm font-black text-violet-200 ring-1 ring-violet-400/40">
              SR
            </span>
            <span className="text-base font-extrabold tracking-tight text-white">
              {brandName}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg px-2 py-1 text-xs text-slate-300 hover:bg-white/10 lg:hidden"
          >
            ✕
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV_ITEMS.map((item) => {
            const active = item.key === activeNav;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  onSelectNav(item.key);
                  setSidebarOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                  active
                    ? "bg-white/15 text-white shadow-sm ring-1 ring-white/20"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <span>{item.label}</span>
                {item.badge && (
                  <span className="rounded-md bg-violet-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-50 lg:hidden"
              >
                ☰
              </button>
              <div className="text-xs font-bold tracking-wide text-slate-500">
                الرئيسية <span className="mx-1 text-slate-300">/</span>
                <span className="text-slate-900">{currentLabel}</span>
              </div>
            </div>

            {subscriptionSlot && (
              <div className="flex items-center gap-2">{subscriptionSlot}</div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-2.5 sm:px-6">
            {PERIODS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => onChangePeriod(p.key)}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                  period === p.key
                    ? "border-[#241447] bg-[#241447] text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                }`}
              >
                {p.label}
              </button>
            ))}

            {onOpenFilter && (
              <button
                type="button"
                onClick={onOpenFilter}
                className="rounded-full bg-violet-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-violet-500"
              >
                تصفية
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}