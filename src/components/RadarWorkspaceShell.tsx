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

export type WorkspacePeriodKey = "today" | "yesterday" | "week" | "month";

export type RadarWorkspaceShellProps = {
  brandName?: string;
  lang?: "ar" | "fr";
  onToggleLang?: () => void;
  activeNav: WorkspaceNavKey;
  onSelectNav: (key: WorkspaceNavKey) => void;
  period: WorkspacePeriodKey;
  onChangePeriod: (period: WorkspacePeriodKey) => void;
  onOpenFilter?: () => void;
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  syncStatusText?: string;
  storeName?: string;
  ordersCount?: number;
  subscriptionSlot?: React.ReactNode;
  children: React.ReactNode;
};

const NAV_ITEMS: Array<{
  key: WorkspaceNavKey;
  ar: string;
  fr: string;
  showOrdersBadge?: boolean;
}> = [
  { key: "dashboard", ar: "لوحة القيادة", fr: "Tableau de bord" },
  { key: "orders", ar: "الطلبات الحية", fr: "Commandes", showOrdersBadge: true },
  { key: "deliveries", ar: "شركات التوصيل", fr: "Livraison" },
  { key: "stats", ar: "رادار الولايات", fr: "Statistiques" },
  { key: "sales", ar: "الأرباح والمالية", fr: "Ventes" },
  { key: "performance", ar: "الأتمتة والذكاء", fr: "Performance" },
  { key: "settings", ar: "الإعدادات", fr: "Paramètres" },
  { key: "subscription", ar: "الباقة والتجديد", fr: "Abonnement" },
];

const PERIODS: Array<{ key: WorkspacePeriodKey; ar: string; fr: string }> = [
  { key: "today", ar: "اليوم", fr: "Aujourd'hui" },
  { key: "yesterday", ar: "أمس", fr: "Hier" },
  { key: "week", ar: "7 أيام", fr: "7j" },
  { key: "month", ar: "30 يوماً", fr: "30j" },
];

export default function RadarWorkspaceShell({
  brandName = "الرادار الذكي",
  lang = "ar",
  onToggleLang,
  activeNav,
  onSelectNav,
  period,
  onChangePeriod,
  onOpenFilter,
  searchQuery,
  onSearchChange,
  syncStatusText,
  storeName,
  ordersCount,
  subscriptionSlot,
  children,
}: RadarWorkspaceShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const isAr = lang === "ar";

  const currentItem = NAV_ITEMS.find((item) => item.key === activeNav);
  const currentLabel = currentItem
    ? isAr
      ? currentItem.ar
      : currentItem.fr
    : isAr
      ? "لوحة القيادة"
      : "Tableau de bord";

  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      className="flex min-h-screen bg-[#0b0d11] text-slate-100"
    >
      <aside
        className={`fixed inset-y-0 z-40 flex h-screen w-60 flex-col border-slate-800/80 bg-[#11141b] transition-transform lg:sticky lg:top-0 lg:translate-x-0 ${
          isAr ? "right-0 border-l" : "left-0 border-r"
        } ${
          sidebarOpen
            ? "translate-x-0"
            : isAr
              ? "translate-x-full"
              : "-translate-x-full"
        }`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800/80 px-4 py-3.5">
          <div className="min-w-0">
            <div className="truncate text-sm font-extrabold text-white">
              {brandName}
            </div>
            <div className="text-[11px] text-slate-400">COD</div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label={isAr ? "إغلاق القائمة" : "Fermer le menu"}
            className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          >
            ✕
          </button>
        </div>

        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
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
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-slate-800 text-white ring-1 ring-slate-700"
                    : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-100"
                }`}
              >
                <span>{isAr ? item.ar : item.fr}</span>
                {item.showOrdersBadge && typeof ordersCount === "number" && (
                  <span className="rounded-md bg-slate-700/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-200">
                    {ordersCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {storeName && (
          <div className="mt-auto shrink-0 border-t border-slate-800/80 px-3 py-3">
            <div className="rounded-lg border border-slate-800 bg-[#161a23] px-3 py-2 text-xs">
              <div className="text-[10px] text-slate-500">
                {isAr ? "المتجر النشط" : "Boutique active"}
              </div>
              <div className="truncate font-bold text-white">{storeName}</div>
            </div>
          </div>
        )}
      </aside>

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-slate-800/90 bg-[#101319]/95 backdrop-blur">
          <div className="flex items-center justify-between gap-2 px-4 py-2 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label={isAr ? "فتح القائمة" : "Ouvrir le menu"}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-slate-800 lg:hidden"
              >
                ☰
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-sm font-extrabold text-white">
                  {brandName} — {isAr ? "إدارة طلبات COD" : "Gestion COD"}
                </h1>
                <p className="truncate text-[11px] text-slate-400">
                  {isAr
                    ? `لوحة التحكم والتدفق المالي المباشر • ${currentLabel}`
                    : `Tableau de bord en direct • ${currentLabel}`}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {onSearchChange && (
                <input
                  type="search"
                  value={searchQuery ?? ""}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder={
                    isAr
                      ? "ابحث عن طلب، زبون، أو رقم تتبع..."
                      : "Rechercher..."
                  }
                  className="hidden w-44 rounded-lg border border-slate-700/90 bg-[#161a23] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none md:block xl:w-56"
                />
              )}

              {syncStatusText && (
                <span className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 sm:inline-flex">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  {syncStatusText}
                </span>
              )}

              {onToggleLang && (
                <button
                  type="button"
                  onClick={onToggleLang}
                  className="shrink-0 rounded-lg border border-slate-700 bg-[#161a23] px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800"
                >
                  {isAr ? "FR" : "AR"}
                </button>
              )}

              {subscriptionSlot && (
                <div className="flex shrink-0 items-center rounded-lg border border-slate-700/80 bg-[#161b26] px-2 py-1">
                  {subscriptionSlot}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-slate-800/80 px-4 py-1.5 sm:px-6">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {PERIODS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => onChangePeriod(p.key)}
                  className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                    period === p.key
                      ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                      : "border-slate-800 bg-[#151922] text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                >
                  {isAr ? p.ar : p.fr}
                </button>
              ))}
            </div>

            {onOpenFilter && (
              <button
                type="button"
                onClick={onOpenFilter}
                className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-500"
              >
                {isAr ? "+ إضافة طلب جديد" : "+ Nouvelle commande"}
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-5 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}