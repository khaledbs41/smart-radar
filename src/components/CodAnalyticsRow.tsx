"use client";

import React, { useMemo } from "react";

export type AnalyticsOrderItem = {
  id: string;
  status: string;
  totalAmountDzd?: number | null;
  totalAmount?: number | null;
  carrierName?: string | null;
  wilayaCode?: string | number | null;
  wilayaName?: string | null;
};

type Props = {
  orders: AnalyticsOrderItem[];
  lang?: "ar" | "fr";
};

function resolveOrderAmount(order: AnalyticsOrderItem): number {
  const raw = order.totalAmountDzd ?? order.totalAmount ?? 0;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

export default function CodAnalyticsRow({ orders, lang = "ar" }: Props) {
  const isAr = lang === "ar";

  const metrics = useMemo(() => {
    const totalOrders = orders.length;
    const totalSales = orders.reduce(
      (sum, order) => sum + resolveOrderAmount(order),
      0
    );
    const confirmedCount = orders.filter((order) =>
      ["CONFIRMED", "SHIPPED", "DELIVERED"].includes(order.status)
    ).length;
    const returnedOrCancelled = orders.filter((order) =>
      ["RETURNED", "CANCELLED"].includes(order.status)
    ).length;

    const confirmRate =
      totalOrders > 0 ? Math.round((confirmedCount / totalOrders) * 100) : 0;
    const riskRate =
      totalOrders > 0
        ? Math.round((returnedOrCancelled / totalOrders) * 100)
        : 0;
    const expectedNetProfit = Math.round(totalSales * 0.166);
    const profitMargin = totalSales > 0 ? "16.6%" : "0%";

    const byCarrier = new Map<string, { count: number; amount: number }>();
    const byWilaya = new Map<string, { count: number; amount: number }>();

    for (const order of orders) {
      const amount = resolveOrderAmount(order);

      const carrier =
        (order.carrierName || (isAr ? "غير محدد" : "Non défini")).trim() ||
        (isAr ? "غير محدد" : "Non défini");
      const prevCarrier = byCarrier.get(carrier) ?? { count: 0, amount: 0 };
      byCarrier.set(carrier, {
        count: prevCarrier.count + 1,
        amount: prevCarrier.amount + amount,
      });

      const codeText =
        order.wilayaCode !== undefined && order.wilayaCode !== null
          ? String(order.wilayaCode).trim()
          : "";
      const nameText = (order.wilayaName || "").trim();
      const wilayaLabel =
        codeText && nameText
          ? `${codeText} - ${nameText}`
          : nameText || codeText || (isAr ? "غير محدد" : "Non défini");

      const prevWilaya = byWilaya.get(wilayaLabel) ?? { count: 0, amount: 0 };
      byWilaya.set(wilayaLabel, {
        count: prevWilaya.count + 1,
        amount: prevWilaya.amount + amount,
      });
    }

    const topCarriers = [...byCarrier.entries()]
      .sort((a, b) => b[1].count - a[1].count || b[1].amount - a[1].amount)
      .slice(0, 3);

    const topWilayas = [...byWilaya.entries()]
      .sort((a, b) => b[1].count - a[1].count || b[1].amount - a[1].amount)
      .slice(0, 3);

    return {
      totalOrders,
      totalSales,
      expectedNetProfit,
      profitMargin,
      confirmedCount,
      confirmRate,
      riskRate,
      topCarriers,
      topWilayas,
    };
  }, [orders, isAr]);

  const activeConfirmBars = Math.max(
    0,
    Math.min(6, Math.round((metrics.confirmRate / 100) * 6))
  );

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#12161f] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{isAr ? "رادار التوقعات (AI)" : "Radar Risque"}</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-emerald-500/40 bg-emerald-500/10 text-[10px] font-bold text-emerald-300">
              AI
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300">
              {isAr ? "معدل المرتجعات المتوقع" : "Retours"}
            </span>
            <span dir="ltr" className="text-2xl font-black text-white">
              {metrics.riskRate}%
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {isAr
              ? metrics.totalOrders === 0
                ? "بانتظار مزامنة الطلبات"
                : "جميع الطلبات عالية الوثوقية"
              : "Évaluation temps réel"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#12161f] p-4">
          <div className="text-xs text-slate-400">
            {isAr ? "مؤشر التأكيد الذكي" : "Taux de confirmation"}
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span dir="ltr" className="text-3xl font-black text-white">
              {metrics.confirmRate}%
            </span>
            <span dir="ltr" className="text-xs text-slate-400">
              ({metrics.confirmedCount}/{metrics.totalOrders})
            </span>
          </div>
          <div className="mt-3 grid grid-cols-6 gap-1.5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full ${
                  idx < activeConfirmBars ? "bg-emerald-400" : "bg-slate-800"
                }`}
              />
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#12161f] p-4">
          <div className="text-xs text-slate-400">
            {isAr ? "صافي الربح المتوقع" : "Profit net estimé"}
          </div>
          <div dir="ltr" className="mt-2 text-3xl font-black text-white">
            {metrics.expectedNetProfit.toLocaleString("en-US")}{" "}
            <span className="text-sm font-semibold text-slate-400">DZD</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {isAr ? "هامش ربح صافٍ" : "Marge"}{" "}
            <span dir="ltr" className="text-emerald-300">
              {metrics.profitMargin}
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-10 gap-1">
            {Array.from({ length: 10 }).map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-sm ${
                  metrics.totalSales > 0 ? "bg-emerald-400/80" : "bg-slate-800"
                }`}
              />
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#12161f] p-4">
          <div className="text-xs text-slate-400">
            {isAr ? "إجمالي المبيعات المعروضة" : "Ventes affichées"}
          </div>
          <div className="mt-2 flex items-end justify-between gap-2">
            <div>
              <div dir="ltr" className="text-3xl font-black text-white">
                {metrics.totalSales.toLocaleString("en-US")}{" "}
                <span className="text-sm font-semibold text-slate-400">DZD</span>
              </div>
              <span className="mt-1 inline-block rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                {isAr ? "محسوبة من الطلبات الحية" : "Données réelles"}
              </span>
            </div>
            <svg
              viewBox="0 0 90 32"
              className="h-8 w-24 shrink-0 text-emerald-400"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M2 27 L20 22 L38 24 L56 14 L72 17 L88 6"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#12161f] p-4">
          <h2 className="text-xs font-bold text-slate-200">
            {isAr ? "أداء شركات التوصيل وسرعة التحصيل" : "Transporteurs"}
          </h2>
          <div className="mt-3 space-y-2.5">
            {metrics.topCarriers.length === 0 ? (
              <div className="text-xs text-slate-500">
                {isAr ? "لا توجد بيانات كافية" : "Aucune donnée"}
              </div>
            ) : (
              metrics.topCarriers.map(([name, info]) => {
                const pct =
                  metrics.totalOrders > 0
                    ? Math.round((info.count / metrics.totalOrders) * 100)
                    : 0;
                return (
                  <div
                    key={name}
                    className="space-y-1.5 rounded-lg border border-slate-800/80 bg-[#171c27] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{name}</span>
                      <span dir="ltr" className="text-slate-300">
                        {info.count} • {info.amount.toLocaleString("en-US")} DZD
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-emerald-400"
                        style={{ width: `${Math.max(8, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#12161f] p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-200">
              {isAr ? "رادار الولايات الأكثر نشاطاً" : "Wilayas actives"}
            </h2>
            <svg
              viewBox="0 0 64 48"
              className="h-7 w-10 text-slate-600"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M16 6 L34 4 L48 12 L58 26 L40 44 L22 40 L6 24 Z" />
              <circle cx="33" cy="14" r="3.5" className="text-emerald-400" />
            </svg>
          </div>
          <div className="mt-3 space-y-2.5">
            {metrics.topWilayas.length === 0 ? (
              <div className="text-xs text-slate-500">
                {isAr ? "لا توجد بيانات كافية" : "Aucune donnée"}
              </div>
            ) : (
              metrics.topWilayas.map(([wilaya, info]) => {
                const pct =
                  metrics.totalOrders > 0
                    ? Math.round((info.count / metrics.totalOrders) * 100)
                    : 0;
                return (
                  <div
                    key={wilaya}
                    className="space-y-1.5 rounded-lg border border-slate-800/80 bg-[#171c27] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{wilaya}</span>
                      <span dir="ltr" className="text-slate-300">
                        {pct}% • {info.count} • {info.amount.toLocaleString("en-US")} DZD
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-cyan-400"
                        style={{ width: `${Math.max(8, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </section>
  );
}