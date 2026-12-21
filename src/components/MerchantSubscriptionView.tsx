"use client";

import React, { useMemo, useState } from "react";

export type PlanId = "1M" | "3M" | "6M" | "1Y";

export type SubscriptionPlanCard = {
  id: PlanId;
  title: string;
  days: number;
  priceDzd: number;
  badge?: string;
};

export type MerchantSubscriptionViewProps = {
  status?: string | null;
  planId?: string | null;
  remainingDays?: number | null;
  expiresAtLabel?: string | null;
  fullName?: string;
  ccpAccount?: string;
  ripNumber?: string;
  plans?: SubscriptionPlanCard[];
  onBackToDashboard?: () => void;
  onOpenProofModal?: (selectedPlanId: PlanId) => void;
  onOpenOnlineCheckout?: (selectedPlanId: PlanId) => void;
};

const DEFAULT_PLANS: SubscriptionPlanCard[] = [
  { id: "1M", title: "شهر واحد", days: 30, priceDzd: 2500 },
  { id: "3M", title: "3 أشهر", days: 90, priceDzd: 6500, badge: "الأكثر طلباً" },
  { id: "6M", title: "6 أشهر", days: 180, priceDzd: 12000 },
  { id: "1Y", title: "سنة كاملة", days: 365, priceDzd: 22000, badge: "أفضل قيمة" },
];

const DEFAULT_FULL_NAME = "خالد بوصيود";
const DEFAULT_CCP = "10838498 clé 64";
const DEFAULT_RIP = "00799999001083849882";

function formatDzd(amount: number): string {
  return `${Math.round(amount).toLocaleString("ar-DZ")} دج`;
}

function getStatusMeta(status?: string | null) {
  const code = (status || "TRIAL").toUpperCase();
  if (code === "ACTIVE") {
    return {
      code,
      label: "اشتراك نشط",
      dotClass: "bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]",
      pillClass: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
      barClass: "from-emerald-400 via-teal-400 to-cyan-400",
    };
  }
  if (code === "PENDING_REVIEW") {
    return {
      code,
      label: "قيد المراجعة",
      dotClass: "bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.9)]",
      pillClass: "border-amber-400/35 bg-amber-500/15 text-amber-200",
      barClass: "from-amber-400 via-orange-400 to-yellow-300",
    };
  }
  return {
    code,
    label: "فترة تجريبية",
    dotClass: "bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.9)]",
    pillClass: "border-sky-400/35 bg-sky-500/15 text-sky-200",
    barClass: "from-sky-400 via-indigo-400 to-violet-400",
  };
}

export default function MerchantSubscriptionView({
  status = "ACTIVE",
  planId = "1M",
  remainingDays = 30,
  expiresAtLabel = "20 جانفي 2027",
  fullName = DEFAULT_FULL_NAME,
  ccpAccount = DEFAULT_CCP,
  ripNumber = DEFAULT_RIP,
  plans = DEFAULT_PLANS,
  onBackToDashboard,
  onOpenProofModal,
  onOpenOnlineCheckout,
}: MerchantSubscriptionViewProps) {
  const safePlans = plans.length ? plans : DEFAULT_PLANS;
  const monthlyRate = useMemo(() => {
    const base = safePlans.find((p) => p.id === "1M") ?? safePlans[0];
    return base && base.days > 0 ? base.priceDzd / base.days : 2500 / 30;
  }, [safePlans]);

  const initialPlan = useMemo<PlanId>(() => {
    const upper = (planId || "").toUpperCase() as PlanId;
    return safePlans.some((p) => p.id === upper) ? upper : safePlans[0].id;
  }, [planId, safePlans]);

  const [selectedPlanId, setSelectedPlanId] = useState<PlanId>(initialPlan);
  const [copiedKey, setCopiedKey] = useState<"ccp" | "rip" | null>(null);

  const selectedPlan =
    safePlans.find((p) => p.id === selectedPlanId) ?? safePlans[0];
  const statusMeta = getStatusMeta(status);

  const currentPlanDays = useMemo(() => {
    const upper = (planId || "").toUpperCase();
    const matched = safePlans.find((p) => p.id === upper);
    return matched ? matched.days : 30;
  }, [planId, safePlans]);

  const progressPercent = useMemo(() => {
    const rem = Math.max(0, remainingDays ?? 0);
    const total = Math.max(rem, currentPlanDays, 1);
    return Math.min(100, Math.round((rem / total) * 100));
  }, [remainingDays, currentPlanDays]);

  const savingsDzd = useMemo(() => {
    const expectedAtMonthly = monthlyRate * selectedPlan.days;
    return Math.max(0, Math.round(expectedAtMonthly - selectedPlan.priceDzd));
  }, [monthlyRate, selectedPlan]);

  async function copyValue(value: string, key: "ccp" | "rip") {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const ta = document.createElement("textarea");
        ta.value = value;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // تجاهل فشل الحافظة في البيئات المقيدة
    }
  }

  return (
    <section
      dir="rtl"
      aria-label="إدارة الباقة والتجديد"
      className="relative overflow-hidden rounded-[28px] border border-white/10 bg-[#070b14] p-5 text-slate-100 shadow-[0_30px_90px_-20px_rgba(0,0,0,0.85)] sm:p-8"
    >
      {/* إضاءات خلفية هادئة */}
      <div className="pointer-events-none absolute -top-32 right-1/4 h-72 w-72 rounded-full bg-emerald-500/12 blur-[110px]" />
      <div className="pointer-events-none absolute -bottom-36 left-1/5 h-72 w-72 rounded-full bg-amber-500/10 blur-[120px]" />

      {/* شريط العنوان والحالة */}
      <header className="relative flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-black tracking-tight text-white">
              إدارة الباقة والتجديد
            </h2>
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-xs font-bold backdrop-blur-md ${statusMeta.pillClass}`}
            >
              <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} />
              {statusMeta.label} • {statusMeta.code}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
            <span>
              الباقة الحالية:{" "}
              <strong className="font-bold text-white">{planId || "1M"}</strong>
            </span>
            <span className="text-slate-600">|</span>
            <span>
              المتبقي:{" "}
              <strong className="font-bold text-emerald-300">
                {remainingDays ?? 0} يوم
              </strong>
            </span>
            <span className="text-slate-600">|</span>
            <span>
              ينتهي في:{" "}
              <strong className="font-semibold text-slate-200">
                {expiresAtLabel || "—"}
              </strong>
            </span>
          </div>
        </div>

        {onBackToDashboard && (
          <button
            type="button"
            onClick={onBackToDashboard}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-xs font-bold text-slate-200 backdrop-blur transition hover:border-white/25 hover:bg-white/[0.08]"
          >
            <span aria-hidden="true">→</span>
            العودة لواجهة المنصة
          </button>
        )}
      </header>

      {/* شريط تقدم صلاحية الاشتراك */}
      <div className="relative mt-5 rounded-2xl border border-white/[0.07] bg-white/[0.025] px-4 py-3.5">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-medium text-slate-300">دورة الصلاحية الحالية</span>
          <span className="font-mono font-bold text-slate-200">{progressPercent}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900">
          <div
            className={`h-full rounded-full bg-gradient-to-l ${statusMeta.barClass} transition-all duration-500`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* بطاقة بيانات التحويل البريدي والبنكي */}
      <div className="relative mt-6 rounded-2xl border border-emerald-400/15 bg-gradient-to-br from-slate-900/90 via-[#0b1322] to-slate-950 p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-extrabold text-white">
              بيانات التحويل الرسمية (CCP / RIP)
            </p>
            <p className="text-[11px] text-slate-400">
              استخدم البيانات التالية بدقة ثم ارفق وصل الإيداع لتسريع التفعيل
            </p>
          </div>
          <span className="rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-300">
            ALGÉRIE POSTE
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-3">
          <div className="rounded-xl border border-white/[0.08] bg-black/35 p-4">
            <div className="text-[11px] font-medium text-slate-400">الاسم واللقب</div>
            <div className="mt-1.5 text-sm font-extrabold text-white">
              {fullName}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-black/35 p-4">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-400">CCP</div>
              <div
                dir="ltr"
                className="mt-1.5 truncate text-right font-mono text-xs font-bold text-emerald-200"
              >
                {ccpAccount}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void copyValue(ccpAccount, "ccp")}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-[11px] font-bold transition ${
                copiedKey === "ccp"
                  ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                  : "border-white/10 bg-white/[0.06] text-slate-200 hover:border-emerald-400/40 hover:text-emerald-200"
              }`}
            >
              {copiedKey === "ccp" ? "تم النسخ ✓" : "نسخ"}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-black/35 p-4">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-400">RIP / الحساب</div>
              <div
                dir="ltr"
                className="mt-1.5 truncate text-right font-mono text-xs font-bold text-slate-100"
              >
                {ripNumber}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void copyValue(ripNumber, "rip")}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-[11px] font-bold transition ${
                copiedKey === "rip"
                  ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                  : "border-white/10 bg-white/[0.06] text-slate-200 hover:border-emerald-400/40 hover:text-emerald-200"
              }`}
            >
              {copiedKey === "rip" ? "تم النسخ ✓" : "نسخ"}
            </button>
          </div>
        </div>
      </div>

      {/* اختيار الباقة */}
      <div className="relative mt-7">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-white">اختر مدة الاشتراك</h3>
          {savingsDzd > 0 && (
            <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-0.5 text-[11px] font-bold text-amber-200">
              توفر {formatDzd(savingsDzd)} مقارنة بالشهري
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {safePlans.map((plan) => {
            const active = plan.id === selectedPlan.id;
            return (
              <button
                key={plan.id}
                type="button"
                onClick={() => setSelectedPlanId(plan.id)}
                className={`group relative flex flex-col justify-between rounded-2xl border p-4 text-right transition-all duration-200 ${
                  active
                    ? "-translate-y-0.5 border-emerald-400/80 bg-gradient-to-b from-emerald-500/15 to-slate-900/90 ring-2 ring-emerald-400/25"
                    : "border-white/10 bg-white/[0.025] hover:-translate-y-0.5 hover:border-white/25 hover:bg-white/[0.05]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-white">
                      {plan.title}
                    </span>
                    {plan.badge ? (
                      <span className="rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                        {plan.badge}
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] text-slate-500">
                        {plan.id}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-400">{plan.days} يوم تشغيل</p>
                </div>

                <div className="mt-5 flex items-baseline justify-between border-t border-white/[0.07] pt-3">
                  <span className="text-xl font-black text-emerald-300">
                    {plan.priceDzd.toLocaleString("ar-DZ")}
                  </span>
                  <span className="text-xs font-semibold text-slate-400">دج</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* أزرار الإجراء */}
      <div className="relative mt-7 grid grid-cols-1 gap-3.5 md:grid-cols-2">
        <button
          type="button"
          onClick={() => onOpenProofModal?.(selectedPlan.id)}
          className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 px-5 py-4 text-sm font-black text-slate-950 shadow-[0_12px_30px_-8px_rgba(245,158,11,0.55)] transition hover:brightness-110 active:scale-[0.99]"
        >
          <span>رفع وصل الإيداع (CCP / مركز البريد)</span>
          <span className="rounded-lg bg-black/15 px-2 py-0.5 text-xs">
            {formatDzd(selectedPlan.priceDzd)}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onOpenOnlineCheckout?.(selectedPlan.id)}
          className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-500 px-5 py-4 text-sm font-black text-slate-950 shadow-[0_12px_30px_-8px_rgba(16,185,129,0.55)] transition hover:brightness-110 active:scale-[0.99]"
        >
          <span>الدفع الإلكتروني الآمن (بريدي موب / بطاقة)</span>
        </button>
      </div>
    </section>
  );
}