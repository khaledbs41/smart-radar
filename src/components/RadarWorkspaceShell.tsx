"use client";

import React, { useEffect, useRef, useState } from "react";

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
  onBackToDashboard?: () => void;
  period: WorkspacePeriodKey;
  onChangePeriod: (period: WorkspacePeriodKey) => void;
  onOpenFilter?: () => void;
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  syncStatusText?: string;
  storeName?: string;
  managerName?: string;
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
];

const PERIODS: Array<{ key: WorkspacePeriodKey; ar: string; fr: string }> = [
  { key: "today", ar: "اليوم", fr: "Aujourd'hui" },
  { key: "yesterday", ar: "أمس", fr: "Hier" },
  { key: "week", ar: "آخر 7 أيام", fr: "7j" },
  { key: "month", ar: "آخر 30 يوماً", fr: "30j" },
];

export default function RadarWorkspaceShell({
  brandName = "الرادار الذكي",
  lang = "ar",
  onToggleLang,
  activeNav,
  onSelectNav,
  onBackToDashboard,
  period,
  onChangePeriod,
  onOpenFilter,
  searchQuery,
  onSearchChange,
  syncStatusText,
  storeName,
  managerName,
  ordersCount,
  subscriptionSlot,
  children,
}: RadarWorkspaceShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const isAr = lang === "ar";
  const isSubView = activeNav !== "dashboard";

  useEffect(() => {
    if (!onSearchChange) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onSearchChange]);

  const handleReturnDashboard = () => {
    if (onBackToDashboard) {
      onBackToDashboard();
    } else {
      onSelectNav("dashboard");
    }
    setSidebarOpen(false);
  };

  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      className="flex min-h-screen bg-[#0c0f14] text-slate-100"
    >
      <aside
        className={`fixed inset-y-0 z-40 flex h-screen w-56 flex-col border-slate-800/80 bg-[#11151d] transition-transform lg:sticky lg:top-0 lg:translate-x-0 ${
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
            <div className="text-[10px] tracking-wider text-slate-400">COD</div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          >
            ✕
          </button>
        </div>

        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 py-3">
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
                    ? `${isAr ? "border-r-2" : "border-l-2"} border-emerald-400 bg-[#1a212e] text-white`
                    : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-100"
                }`}
              >
                <span>{isAr ? item.ar : item.fr}</span>
                {item.showOrdersBadge && typeof ordersCount === "number" && (
                  <span className="rounded-full bg-slate-700/80 px-2 py-0.5 text-[10px] font-bold text-slate-200">
                    {ordersCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto shrink-0 space-y-2 border-t border-slate-800/80 p-3">
          <div className="flex items-center justify-between rounded-lg px-2 py-1 text-xs">
            <div className="min-w-0">
              <div className="truncate font-bold text-white">
                {managerName || (isAr ? "أحمد محمد" : "Ahmed")}
              </div>
              <div className="text-[10px] text-slate-400">
                {isAr ? "مدير المتجر" : "Gérant"}
              </div>
            </div>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[11px] font-bold text-slate-200">
              {(managerName || "أ").slice(0, 1)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              onSelectNav("subscription");
              setSidebarOpen(false);
            }}
            className="flex w-full items-center justify-between rounded-lg border border-slate-800 bg-[#161b25] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-slate-700"
          >
            <span className="truncate">
              {storeName || (isAr ? "متجر الجزائر COD" : "Boutique COD")}
            </span>
            <span className="text-[10px] text-slate-400">▾</span>
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-slate-800/90 bg-[#10141c]/95 backdrop-blur">
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-200 lg:hidden"
              >
                ☰
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-sm font-extrabold text-white sm:text-base">
                  {brandName} — {isAr ? "إدارة طلبات COD" : "Gestion COD"}
                </h1>
                <p className="truncate text-[11px] text-slate-400">
                  {isAr
                    ? "لوحة التحكم والتدفق المالي المباشر"
                    : "Tableau de bord en direct"}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {isSubView && (
                <button
                  type="button"
                  onClick={handleReturnDashboard}
                  className="shrink-0 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20"
                >
                  {isAr ? "← العودة للوحة" : "← Retour"}
                </button>
              )}

              {onSearchChange && (
                <div className="relative hidden md:block">
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery ?? ""}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder={
                      isAr
                        ? "ابحث عن طلب، زبون، أو رقم تتبع..."
                        : "Rechercher..."
                    }
                    className={`w-60 rounded-lg border border-slate-700/90 bg-[#151a24] py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none xl:w-72 ${
                      isAr ? "pl-11 pr-3" : "pl-3 pr-11"
                    }`}
                  />
                  <span
                    className={`pointer-events-none absolute top-1/2 -translate-y-1/2 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400 ${
                      isAr ? "left-2" : "right-2"
                    }`}
                  >
                    ⌘K
                  </span>
                </div>
              )}

              {syncStatusText && (
                <span className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300 sm:inline-flex">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  {syncStatusText}
                </span>
              )}

              {onToggleLang && (
                <button
                  type="button"
                  onClick={onToggleLang}
                  className="rounded-lg border border-slate-700 bg-[#151a24] px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800"
                >
                  {isAr ? "FR" : "AR"}
                </button>
              )}

              {subscriptionSlot && (
                <div className="flex items-center rounded-lg border border-slate-700/80 bg-[#151a24] px-2 py-1">
                  {subscriptionSlot}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-slate-800/70 px-4 py-2 sm:px-6">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {PERIODS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => onChangePeriod(p.key)}
                  className={`shrink-0 rounded-lg border px-3 py-1 text-xs font-bold transition ${
                    period === p.key
                      ? "border-slate-600 bg-[#1d2432] text-white"
                      : "border-slate-800 bg-[#141821] text-slate-400 hover:text-slate-200"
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
                className="shrink-0 rounded-lg bg-[#16a34a] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#15803d]"
              >
                {isAr ? "+ إضافة طلب جديد" : "+ Nouvelle commande"}
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-4 px-4 py-4 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}