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

function resolveOrderAmount(o: AnalyticsOrderItem): number {
  const raw = o.totalAmountDzd ?? o.totalAmount ?? 0;
  const num = Number(raw);
  return Number.isFinite(num) ? num : 0;
}

export default function CodAnalyticsRow({ orders, lang = "ar" }: Props) {
  const isAr = lang === "ar";

  const metrics = useMemo(() => {
    const totalOrders = orders.length;
    const totalSales = orders.reduce((sum, o) => sum + resolveOrderAmount(o), 0);
    const confirmedCount = orders.filter((o) =>
      ["CONFIRMED", "SHIPPED", "DELIVERED"].includes(o.status)
    ).length;
    const returnedOrCancelled = orders.filter((o) =>
      ["RETURNED", "CANCELLED"].includes(o.status)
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

    for (const o of orders) {
      const amount = resolveOrderAmount(o);
      const carrier = (
        o.carrierName || (isAr ? "غير محدد" : "Non défini")
      ).trim();
      const prevCarrier = byCarrier.get(carrier) ?? { count: 0, amount: 0 };
      byCarrier.set(carrier, {
        count: prevCarrier.count + 1,
        amount: prevCarrier.amount + amount,
      });

      const codeText =
        o.wilayaCode !== undefined && o.wilayaCode !== null
          ? String(o.wilayaCode).trim()
          : "";
      const nameText = (o.wilayaName || "").trim();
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

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#12161f] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{isAr ? "رادار التوقعات (AI)" : "Radar Risque"}</span>
            <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
              AI
            </span>
          </div>
          <div className="mt-2 text-2xl font-black text-white">
            {isAr ? `معدل المرتجعات: ${metrics.riskRate}%` : `${metrics.riskRate}%`}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {isAr
              ? metrics.totalOrders === 0
                ? "بانتظار مزامنة الطلبات"
                : "تقييم فوري لوثوقية الطلبات"
              : "Évaluation temps réel"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#12161f] p-4">
          <div className="text-xs text-slate-400">
            {isAr ? "مؤشر التأكيد الذكي" : "Taux de confirmation"}
          </div>
          <div className="mt-2 text-2xl font-black text-emerald-300">
            {metrics.confirmRate}%
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            ({metrics.confirmedCount}/{metrics.totalOrders}{" "}
            {isAr ? "طلبات مؤكدة" : "confirmées"})
          </div>
          <div className="mt-2.5 grid grid-cols-6 gap-1">
            {Array.from({ length: 6 }).map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full ${
                  idx < Math.max(1, Math.round((metrics.confirmRate / 100) * 6))
                    ? "bg-emerald-400"
                    : "bg-slate-800"
                }`}
              />
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#12161f] p-4">
          <div className="text-xs text-slate-400">
            {isAr ? "صافي الربح المتوقع" : "Profit net estimé"}
          </div>
          <div className="mt-2 text-2xl font-black text-white">
            {metrics.expectedNetProfit.toLocaleString("en-US")} DZD
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {isAr ? `هامش ربح صافٍ ${metrics.profitMargin}` : `Marge ${metrics.profitMargin}`}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#12161f] p-4">
          <div className="text-xs text-slate-400">
            {isAr ? "إجمالي المبيعات المعروضة" : "Ventes affichées"}
          </div>
          <div className="mt-2 text-2xl font-black text-white">
            {metrics.totalSales.toLocaleString("en-US")} DZD
          </div>
          <div className="mt-1 text-[11px] text-emerald-400">
            {isAr ? "محسوبة من الطلبات الحية" : "Données réelles"}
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
                      <span className="text-slate-300">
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
          <h2 className="text-xs font-bold text-slate-200">
            {isAr ? "رادار الولايات الأكثر نشاطاً" : "Wilayas actives"}
          </h2>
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
                      <span className="text-slate-300">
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