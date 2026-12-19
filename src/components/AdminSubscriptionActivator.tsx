"use client";

import React, { useState } from "react";

type PlanId = "1M" | "3M" | "6M" | "1Y";

const PLAN_OPTIONS: { id: PlanId; label: string; days: number }[] = [
  { id: "1M", label: "شهر واحد", days: 30 },
  { id: "3M", label: "3 أشهر", days: 90 },
  { id: "6M", label: "6 أشهر", days: 180 },
  { id: "1Y", label: "سنة كاملة", days: 365 },
];

type ActivateResponse = {
  ok?: boolean;
  error?: string;
  message?: string;
  merchantId?: string;
  subscriptionEndsAt?: string;
  subscription?: {
    effectiveStatus?: string;
    remainingDays?: number;
    planId?: string;
  };
};

export default function AdminSubscriptionActivator() {
  const [adminKey, setAdminKey] = useState("");
  const [merchantId, setMerchantId] = useState("");
  const [storeSecret, setStoreSecret] = useState("");
  const [planId, setPlanId] = useState<PlanId>("1M");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultData, setResultData] = useState<ActivateResponse | null>(null);

  async function handleActivate(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setResultData(null);

    if (!adminKey.trim()) {
      setErrorMsg("يرجى إدخال مفتاح الأدمن السري (ADMIN_SECRET_KEY).");
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, string> = {
        planId,
        adminKey: adminKey.trim(),
      };
      if (merchantId.trim()) payload.merchantId = merchantId.trim();
      if (storeSecret.trim()) payload.storeSecret = storeSecret.trim();

      const res = await fetch("/api/admin/subscription/activate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-secret": adminKey.trim(),
        },
        body: JSON.stringify(payload),
      });

      const json = (await res.json()) as ActivateResponse;
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || "تعذر تفعيل اشتراك التاجر.");
      } else {
        setResultData(json);
      }
    } catch {
      setErrorMsg("حدث خطأ في الاتصال أثناء تفعيل الاشتراك.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div dir="rtl" className="mx-auto max-w-2xl p-6 text-right">
      <form
        onSubmit={handleActivate}
        className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm space-y-4"
      >
        <div>
          <h1 className="text-lg font-bold text-gray-900">
            تفعيل اشتراكات التجار (لوحة الإدارة)
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            يتم التحقق عبر مفتاح الإدارة وتحديث الحالة إلى ACTIVE وحساب تاريخ الانتهاء تلقائياً.
          </p>
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        {resultData?.ok && (
          <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-xs text-green-800 space-y-1">
            <div className="font-bold">
              {resultData.message || "تم تفعيل الاشتراك بنجاح."}
            </div>
            <div>
              معرف التاجر: <span className="font-mono">{resultData.merchantId}</span> — الباقة:{" "}
              <span className="font-semibold">{resultData.subscription?.planId}</span> — المتبقي:{" "}
              <span className="font-semibold">
                {resultData.subscription?.remainingDays ?? 0} يوم
              </span>
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            مفتاح الأدمن السري (ADMIN_SECRET_KEY) *
          </label>
          <input
            type="password"
            required
            value={adminKey}
            onChange={(e) => setAdminKey(e.target.value)}
            placeholder="أدخل مفتاح الأدمن"
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              معرف التاجر (merchantId - اختياري)
            </label>
            <input
              type="text"
              value={merchantId}
              onChange={(e) => setMerchantId(e.target.value)}
              placeholder="مثال: azerty"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              مفتاح المتجر (storeSecret - اختياري)
            </label>
            <input
              type="text"
              value={storeSecret}
              onChange={(e) => setStoreSecret(e.target.value)}
              placeholder="اختياري إذا تركت merchantId فارغاً"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            الباقة المراد تفعيلها
          </label>
          <select
            value={planId}
            onChange={(e) => setPlanId(e.target.value as PlanId)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
          >
            {PLAN_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label} ({opt.id} - {opt.days} يوماً)
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {submitting ? "جاري التفعيل..." : "اعتماد وتفعيل الاشتراك"}
        </button>
      </form>
    </div>
  );
}