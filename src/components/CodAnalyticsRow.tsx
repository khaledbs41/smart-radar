"use client";

import React, { useMemo } from "react";

export type AnalyticsOrderItem = {
  id: string;
  status: string;
  totalAmount?: number | null;
  carrierName?: string | null;
  wilayaCode?: string | null;
  wilayaName?: string | null;
};

type Props = {
  orders: AnalyticsOrderItem[];
  lang?: "ar" | "fr";
};

export default function CodAnalyticsRow({ orders, lang = "ar" }: Props) {
  const isAr = lang === "ar";

  const metrics = useMemo(() => {
    const totalOrders = orders.length;
    const totalSales = orders.reduce(
      (sum, o) => sum + (Number(o.totalAmount) || 0),
      0
    );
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

    const byCarrier = new Map<string, { count: number; amount: number }>();
    const byWilaya = new Map<string, { count: number; amount: number }>();

    for (const o of orders) {
      const carrier = (o.carrierName || (isAr ? "غير محدد" : "Non défini")).trim();
      const prevCarrier = byCarrier.get(carrier) ?? { count: 0, amount: 0 };
      byCarrier.set(carrier, {
        count: prevCarrier.count + 1,
        amount: prevCarrier.amount + (Number(o.totalAmount) || 0),
      });

      const wilayaLabel = (
        o.wilayaName ||
        o.wilayaCode ||
        (isAr ? "غير محدد" : "Non défini")
      ).trim();
      const prevWilaya = byWilaya.get(wilayaLabel) ?? { count: 0, amount: 0 };
      byWilaya.set(wilayaLabel, {
        count: prevWilaya.count + 1,
        amount: prevWilaya.amount + (Number(o.totalAmount) || 0),
      });
    }

    const topCarriers = [...byCarrier.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 3);

    const topWilayas = [...byWilaya.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 3);

    return {
      totalOrders,
      totalSales,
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
          <div className="text-xs text-slate-400">
            {isAr ? "رادار التوقعات (AI)" : "Radar Risque"}
          </div>
          <div className="mt-2 text-2xl font-black text-white">
            {metrics.riskRate}%
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {isAr ? "نسبة المرتجع والملغي الحالية" : "Retours + annulés"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#12161f] p-4">
          <div className="text-xs text-slate-400">
            {isAr ? "مؤشر التأكيد" : "Taux de confirmation"}
          </div>
          <div className="mt-2 text-2xl font-black text-emerald-300">
            {metrics.confirmRate}%
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {metrics.confirmedCount}/{metrics.totalOrders}{" "}
            {isAr ? "طلبات مؤكدة/مشحونة" : "confirmées"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#12161f] p-4">
          <div className="text-xs text-slate-400">
            {isAr ? "إجمالي الطلبات" : "Commandes"}
          </div>
          <div className="mt-2 text-2xl font-black text-white">
            {metrics.totalOrders}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {isAr ? "ضمن الفترة المحددة" : "Période active"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#12161f] p-4">
          <div className="text-xs text-slate-400">
            {isAr ? "إجمالي المبيعات المعروضة" : "Ventes affichées"}
          </div>
          <div className="mt-2 text-2xl font-black text-white">
            {metrics.totalSales.toLocaleString()} DZD
          </div>
          <div className="mt-1 text-[11px] text-emerald-400">
            {isAr ? "محسوبة من الطلبات الحية" : "Données réelles"}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#12161f] p-4">
          <h2 className="text-xs font-bold text-slate-200">
            {isAr ? "أداء شركات التوصيل" : "Transporteurs"}
          </h2>
          <div className="mt-3 space-y-2.5">
            {metrics.topCarriers.length === 0 ? (
              <div className="text-xs text-slate-500">
                {isAr ? "لا توجد بيانات كافية" : "Aucune donnée"}
              </div>
            ) : (
              metrics.topCarriers.map(([name, info]) => (
                <div
                  key={name}
                  className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-[#171c27] px-3 py-2 text-xs"
                >
                  <span className="font-semibold text-white">{name}</span>
                  <span className="text-slate-300">
                    {info.count} • {info.amount.toLocaleString()} DZD
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#12161f] p-4">
          <h2 className="text-xs font-bold text-slate-200">
            {isAr ? "الولايات الأكثر نشاطاً" : "Wilayas actives"}
          </h2>
          <div className="mt-3 space-y-2.5">
            {metrics.topWilayas.length === 0 ? (
              <div className="text-xs text-slate-500">
                {isAr ? "لا توجد بيانات كافية" : "Aucune donnée"}
              </div>
            ) : (
              metrics.topWilayas.map(([wilaya, info]) => (
                <div
                  key={wilaya}
                  className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-[#171c27] px-3 py-2 text-xs"
                >
                  <span className="font-semibold text-white">{wilaya}</span>
                  <span className="text-slate-300">
                    {info.count} • {info.amount.toLocaleString()} DZD
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}