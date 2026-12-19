"use client";

import React, { useCallback, useEffect, useState } from "react";

type PlanItem = {
  id: "1M" | "3M" | "6M" | "1Y";
  label: string;
  durationDays: number;
  priceDzd: number;
  badge?: string;
};

type SubscriptionInfo = {
  accessAllowed: boolean;
  effectiveStatus: "TRIAL" | "ACTIVE" | "EXPIRED" | "PENDING_REVIEW";
  rawStatus: string;
  planId: string;
  subscriptionEndsAt: string | null;
  activeUntil: string | null;
  remainingDays: number;
  isExpired: boolean;
};

type PaymentDetails = {
  ccpName: string;
  ccpAccount: string;
  ripNumber: string;
};

type PaymentProof = {
  planId: string;
  planLabel: string;
  amountDzd: number;
  paymentMethod: string;
  paymentReference: string;
  senderName: string | null;
  submittedAt: string;
  status: string;
};

type SubscriptionApiResponse = {
  merchantId: string | null;
  storeName: string | null;
  subscription: SubscriptionInfo;
  plans: PlanItem[];
  paymentDetails: PaymentDetails;
  latestPaymentProof: PaymentProof | null;
  error?: string;
};

function formatStatusLabel(status?: string): string {
  switch (status) {
    case "ACTIVE":
      return "مفعّل (ACTIVE)";
    case "PENDING_REVIEW":
      return "قيد المراجعة (PENDING_REVIEW)";
    case "TRIAL":
      return "فترة تجريبية (TRIAL)";
    case "EXPIRED":
      return "منتهي الصلاحية (EXPIRED)";
    default:
      return status || "غير محدد";
  }
}

export default function MerchantSubscriptionView({
  merchantId,
  storeSecret,
}: {
  merchantId?: string;
  storeSecret?: string;
}) {
  const [data, setData] = useState<SubscriptionApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [selectedPlanId, setSelectedPlanId] = useState<"1M" | "3M" | "6M" | "1Y">("1M");
  const [paymentMethod, setPaymentMethod] = useState<"CCP" | "RIP">("CCP");
  const [paymentReference, setPaymentReference] = useState("");
  const [senderName, setSenderName] = useState("");
  const [notes, setNotes] = useState("");

  const loadSubscriptionData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (merchantId) params.set("merchantId", merchantId);
      if (storeSecret) params.set("storeSecret", storeSecret);
      const query = params.toString() ? `?${params.toString()}` : "";

      const headers: Record<string, string> = {};
      if (storeSecret) headers["x-store-secret"] = storeSecret;

      const res = await fetch(`/api/subscription${query}`, {
        cache: "no-store",
        headers,
      });
      const json = (await res.json()) as SubscriptionApiResponse;

      if (!res.ok) {
        setErrorMsg(json.error || "تعذر تحميل بيانات الاشتراك.");
      } else {
        setData(json);
        if (json.latestPaymentProof?.planId) {
          const id = json.latestPaymentProof.planId as "1M" | "3M" | "6M" | "1Y";
          if (["1M", "3M", "6M", "1Y"].includes(id)) {
            setSelectedPlanId(id);
          }
        }
      }
    } catch {
      setErrorMsg("حدث خطأ في الاتصال أثناء جلب بيانات الاشتراك.");
    } finally {
      setLoading(false);
    }
  }, [merchantId, storeSecret]);

  useEffect(() => {
    loadSubscriptionData();
  }, [loadSubscriptionData]);

  async function handleSubmitProof(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!paymentReference.trim()) {
      setErrorMsg("يرجى إدخال رقم العملية أو مرجع إيصال الدفع.");
      return;
    }

    setSubmitting(true);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (storeSecret) headers["x-store-secret"] = storeSecret;

      const res = await fetch("/api/subscription", {
        method: "POST",
        headers,
        body: JSON.stringify({
          merchantId: data?.merchantId || merchantId,
          storeSecret,
          planId: selectedPlanId,
          paymentMethod,
          paymentReference: paymentReference.trim(),
          senderName: senderName.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "تعذر إرسال بيانات الدفع.");
      } else {
        setSuccessMsg(
          json.message || "تم إرسال طلب الاشتراك وهو الآن قيد المراجعة."
        );
        setPaymentReference("");
        await loadSubscriptionData();
      }
    } catch {
      setErrorMsg("حدث خطأ في الشبكة أثناء إرسال طلب الدفع.");
    } finally {
      setSubmitting(false);
    }
  }

  const chosenPlan =
    data?.plans.find((p) => p.id === selectedPlanId) ?? data?.plans[0] ?? null;

  if (loading) {
    return (
      <div dir="rtl" className="p-6 text-sm text-gray-600">
        جاري تحميل بيانات الاشتراك والباقات...
      </div>
    );
  }

  return (
    <div dir="rtl" className="mx-auto max-w-4xl space-y-6 p-6 text-right">
      <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-gray-900">إدارة الاشتراك والباقات</h1>
            <p className="text-sm text-gray-500">
              {data?.storeName ? `المتجر: ${data.storeName}` : "حالة الاشتراك الحالية"}
            </p>
          </div>
          <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-700">
            {formatStatusLabel(data?.subscription?.effectiveStatus)}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 text-sm">
          <div className="rounded-lg bg-gray-50 p-3">
            <div className="text-gray-500">الباقة الحالية</div>
            <div className="mt-1 font-semibold text-gray-900">
              {data?.subscription?.planId || "غير محدد"}
            </div>
          </div>
          <div className="rounded-lg bg-gray-50 p-3">
            <div className="text-gray-500">الأيام المتبقية</div>
            <div className="mt-1 font-semibold text-gray-900">
              {data?.subscription?.remainingDays ?? 0} يوم
            </div>
          </div>
          <div className="rounded-lg bg-gray-50 p-3">
            <div className="text-gray-500">ينتهي في</div>
            <div className="mt-1 font-semibold text-gray-900">
              {data?.subscription?.subscriptionEndsAt
                ? new Date(data.subscription.subscriptionEndsAt).toLocaleDateString("ar-DZ")
                : "غير محدد"}
            </div>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
          {successMsg}
        </div>
      )}

      <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-bold text-gray-900">1. اختر الباقة المناسبة</h2>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {data?.plans.map((plan) => {
            const active = plan.id === selectedPlanId;
            return (
              <button
                key={plan.id}
                type="button"
                onClick={() => setSelectedPlanId(plan.id)}
                className={`rounded-xl border p-4 text-right transition ${
                  active
                    ? "border-blue-600 bg-blue-50/60 ring-2 ring-blue-200"
                    : "border-gray-200 hover:border-gray-300"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-gray-900">{plan.label}</span>
                  {plan.badge && (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                      {plan.badge}
                    </span>
                  )}
                </div>
                <div className="mt-2 text-lg font-extrabold text-blue-700">
                  {plan.priceDzd.toLocaleString("ar-DZ")} دج
                </div>
                <div className="mt-1 text-xs text-gray-500">{plan.durationDays} يوماً</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-3">
          <h2 className="text-base font-bold text-gray-900">2. بيانات الدفع (CCP / RIP)</h2>
          <p className="text-xs text-gray-500">
            حوّل المبلغ المستحق للباقة المختارة
            {chosenPlan ? ` (${chosenPlan.priceDzd.toLocaleString("ar-DZ")} دج)` : ""} ثم أدخل رقم العملية في النموذج المجاور.
          </p>
          <div className="rounded-lg bg-gray-50 p-3 text-sm space-y-2">
            <div>
              <span className="text-gray-500">الاسم واللقب: </span>
              <span className="font-semibold text-gray-900">
                {data?.paymentDetails?.ccpName || "-"}
              </span>
            </div>
            <div>
              <span className="text-gray-500">حساب CCP: </span>
              <span className="font-mono font-semibold text-gray-900">
                {data?.paymentDetails?.ccpAccount || "-"}
              </span>
            </div>
            <div>
              <span className="text-gray-500">رقم RIP: </span>
              <span className="font-mono font-semibold text-gray-900">
                {data?.paymentDetails?.ripNumber || "-"}
              </span>
            </div>
          </div>

          {data?.latestPaymentProof && (
            <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-3 text-xs space-y-1">
              <div className="font-bold text-gray-800">آخر إيصال دفع مسجّل</div>
              <div className="text-gray-600">
                الباقة: {data.latestPaymentProof.planLabel} — المرجع:{" "}
                <span className="font-mono">{data.latestPaymentProof.paymentReference}</span>
              </div>
              <div className="text-gray-600">
                الوسيلة: {data.latestPaymentProof.paymentMethod} — الحالة:{" "}
                <span className="font-semibold">{data.latestPaymentProof.status}</span>
              </div>
            </div>
          )}
        </div>

        <form
          onSubmit={handleSubmitProof}
          className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-4"
        >
          <h2 className="text-base font-bold text-gray-900">3. إرسال إثبات الدفع</h2>

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              وسيلة الدفع
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as "CCP" | "RIP")}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            >
              <option value="CCP">CCP (بريد الجزائر)</option>
              <option value="RIP">RIP (تحويل بنكي / بريدي)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              رقم العملية / مرجع الإيصال *
            </label>
            <input
              type="text"
              required
              value={paymentReference}
              onChange={(e) => setPaymentReference(e.target.value)}
              placeholder="مثال: 123456789 أو رقم حوالة CCP"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              اسم المرسل (اختياري)
            </label>
            <input
              type="text"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="الاسم الظاهر على وصل الدفع"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              ملاحظات إضافية (اختياري)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="أي توضيح إضافي للإدارة"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {submitting ? "جاري الإرسال..." : "إرسال إثبات الدفع للمراجعة"}
          </button>
        </form>
      </div>
    </div>
  );
}