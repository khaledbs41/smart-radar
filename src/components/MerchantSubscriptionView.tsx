"use client";

import React, { useEffect, useState } from "react";
import { loadStoreSession, buildStoreHeaders } from "@/lib/store-session";

export type PaymentInfo = {
  recipientName?: string;
  ccpName?: string;
  ccpAccount?: string;
  ripAccount?: string;
  ripNumber?: string;
  bankLabel?: string;
};

export type MerchantSubscriptionViewProps = {
  storeSecret?: string;
  merchantId?: string;
  currentPlanId?: string | null;
  currentStatus?: string | null;
  paymentInfo?: PaymentInfo;
  onBackToPlatform: () => void;
  onSubmitted?: () => void;
  onOpenSubscription?: () => void;
};

const PLANS = [
  { id: "1M", label: "شهر واحد", priceDzd: 2500 },
  { id: "3M", label: "3 أشهر", priceDzd: 6500 },
  { id: "6M", label: "6 أشهر", priceDzd: 12000 },
  { id: "1Y", label: "سنة كاملة", priceDzd: 22000 },
];

function hasAnyPaymentValue(info?: PaymentInfo | null): boolean {
  if (!info) return false;
  return Boolean(
    (info.recipientName || info.ccpName || "").trim() ||
      (info.ccpAccount || "").trim() ||
      (info.ripAccount || info.ripNumber || "").trim()
  );
}

export default function MerchantSubscriptionView({
  storeSecret,
  merchantId,
  currentPlanId,
  currentStatus,
  paymentInfo,
  onBackToPlatform,
  onSubmitted,
}: MerchantSubscriptionViewProps) {
  const [selectedPlan, setSelectedPlan] = useState<string>(currentPlanId || "3M");
  const [mode, setMode] = useState<"NONE" | "CCP_PROOF" | "ONLINE_PAY">("NONE");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [referenceCode, setReferenceCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fetchedPaymentInfo, setFetchedPaymentInfo] =
    useState<PaymentInfo | null>(null);
  const [fetchedStatus, setFetchedStatus] = useState<string | null>(null);
  const [sessionState, setSessionState] = useState<{
    storeSecret: string;
    merchantId: string;
  }>({ storeSecret: "", merchantId: "" });

  useEffect(() => {
    try {
      const s = loadStoreSession();
      setSessionState({
        storeSecret: (s?.storeSecret || "").trim(),
        merchantId: (s?.merchantId || "").trim(),
      });
    } catch {
      setSessionState({ storeSecret: "", merchantId: "" });
    }
  }, []);

  const effectiveSecret = (storeSecret || sessionState.storeSecret || "").trim();
  const effectiveMerchantId = (
    merchantId ||
    sessionState.merchantId ||
    ""
  ).trim();

  useEffect(() => {
    let active = true;

    async function loadSubscriptionInfo() {
      try {
        const headers = buildStoreHeaders({
          storeSecret: effectiveSecret,
          merchantId: effectiveMerchantId,
        });

        const params = new URLSearchParams();
        if (effectiveSecret) params.set("storeSecret", effectiveSecret);
        if (effectiveMerchantId) params.set("merchantId", effectiveMerchantId);

        const url = params.toString()
          ? `/api/subscription?${params.toString()}`
          : "/api/subscription";

        const res = await fetch(url, {
          headers,
          cache: "no-store",
        });
        if (!res.ok) return;

        const data = await res.json().catch(() => null);
        if (!active || !data) return;

        const root = data?.data || data;
        const rawInfo = (root?.paymentInfo || data?.paymentInfo || null) as
          | Record<string, unknown>
          | null;

        if (rawInfo) {
          setFetchedPaymentInfo({
            recipientName:
              typeof rawInfo.recipientName === "string"
                ? rawInfo.recipientName
                : undefined,
            ccpName:
              typeof rawInfo.ccpName === "string" ? rawInfo.ccpName : undefined,
            ccpAccount:
              typeof rawInfo.ccpAccount === "string"
                ? rawInfo.ccpAccount
                : undefined,
            ripAccount:
              typeof rawInfo.ripAccount === "string"
                ? rawInfo.ripAccount
                : undefined,
            ripNumber:
              typeof rawInfo.ripNumber === "string"
                ? rawInfo.ripNumber
                : undefined,
            bankLabel:
              typeof rawInfo.bankLabel === "string"
                ? rawInfo.bankLabel
                : undefined,
          });
        }

        const nextStatus =
          (typeof root?.subscriptionStatus === "string" &&
            root.subscriptionStatus) ||
          (typeof root?.status === "string" && root.status) ||
          (typeof data?.subscriptionStatus === "string" &&
            data.subscriptionStatus) ||
          null;
        if (nextStatus) setFetchedStatus(nextStatus);
      } catch {
        // ignore network fallback errors
      }
    }

    void loadSubscriptionInfo();
    return () => {
      active = false;
    };
  }, [effectiveSecret, effectiveMerchantId]);

  async function handleSubmitCcpProof(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (!receiptFile && !referenceCode.trim()) {
      setError(
        "يرجى إدخال رقم المرجع أو اختيار صورة/ملف وصل الإيداع أولاً."
      );
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("planId", selectedPlan);
      formData.append("paymentMethod", "CCP");
      formData.append("paymentReference", referenceCode.trim());
      if (effectiveSecret) formData.append("storeSecret", effectiveSecret);
      if (effectiveMerchantId) formData.append("merchantId", effectiveMerchantId);
      if (receiptFile) formData.append("file", receiptFile);

      const headers = buildStoreHeaders({
        storeSecret: effectiveSecret,
        merchantId: effectiveMerchantId,
      });

      const res = await fetch("/api/subscription/proof", {
        method: "POST",
        headers,
        body: formData,
        cache: "no-store",
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          data?.error ||
            "تعذر إرسال وصل الإيداع، تحقق من المسار /api/subscription/proof."
        );
        return;
      }

      setMessage(
        "تم رفع الوصل بنجاح، اشتراكك الآن قيد المراجعة (PENDING_REVIEW)."
      );
      setFetchedStatus("PENDING_REVIEW");
      setReceiptFile(null);
      setReferenceCode("");
      onSubmitted?.();
    } catch {
      setError("حدث خطأ في الاتصال أثناء رفع الوصل.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStartOnlineCheckout() {
    setError(null);
    setMessage(null);
    setSubmitting(true);

    try {
      const headers = {
        "Content-Type": "application/json",
        ...buildStoreHeaders({
          storeSecret: effectiveSecret,
          merchantId: effectiveMerchantId,
        }),
      };

      const res = await fetch("/api/subscription/checkout", {
        method: "POST",
        headers,
        cache: "no-store",
        body: JSON.stringify({
          planId: selectedPlan,
          method: "ONLINE_GATEWAY",
          storeSecret: effectiveSecret,
          merchantId: effectiveMerchantId,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          data?.error || "بوابة الدفع الإلكتروني غير مفعّلة بعد على الخادم."
        );
        return;
      }

      if (data?.checkoutUrl && typeof window !== "undefined") {
        window.location.assign(data.checkoutUrl);
        return;
      }

      setMessage("تم إنشاء طلب الدفع الآمن.");
    } catch {
      setError("تعذر بدء عملية الدفع الإلكتروني.");
    } finally {
      setSubmitting(false);
    }
  }

  const effectivePaymentInfo = hasAnyPaymentValue(paymentInfo)
    ? paymentInfo
    : fetchedPaymentInfo;

  const displayName =
    effectivePaymentInfo?.recipientName ||
    effectivePaymentInfo?.ccpName ||
    "غير مسجل";
  const displayCcp = effectivePaymentInfo?.ccpAccount || "غير مسجل";
  const displayRip =
    effectivePaymentInfo?.ripAccount ||
    effectivePaymentInfo?.ripNumber ||
    "غير مسجل";
  const displayStatus = fetchedStatus || currentStatus || "TRIAL";

  return (
    <div
      dir="rtl"
      className="mx-auto max-w-3xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            إدارة الباقة والتجديد
          </h2>
          <p className="text-xs text-slate-500">
            الحالة الحالية: <strong>{displayStatus}</strong>
          </p>
        </div>

        <button
          type="button"
          onClick={() => onBackToPlatform()}
          className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100"
        >
          العودة لواجهة المنصة
        </button>
      </div>

      <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
        <div className="font-semibold text-slate-800">
          معلومات الحساب المسجلة للتحويل
        </div>
        <div className="text-slate-600">
          الاسم: <strong className="text-slate-900">{displayName}</strong>
        </div>
        <div className="text-slate-600">
          CCP: <strong className="text-slate-900">{displayCcp}</strong>
        </div>
        <div className="text-slate-600">
          RIP / الحساب: <strong className="text-slate-900">{displayRip}</strong>
        </div>
        {effectivePaymentInfo?.bankLabel ? (
          <div className="text-slate-600">
            ملاحظة:{" "}
            <strong className="text-slate-900">
              {effectivePaymentInfo.bankLabel}
            </strong>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
        {PLANS.map((plan) => {
          const active = selectedPlan === plan.id;
          return (
            <button
              key={plan.id}
              type="button"
              onClick={() => setSelectedPlan(plan.id)}
              className={`rounded-xl border p-3 text-right transition ${
                active
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-800 hover:border-slate-400"
              }`}
            >
              <div className="text-sm font-bold">{plan.label}</div>
              <div className="text-xs opacity-80">
                {plan.priceDzd.toLocaleString("ar-DZ")} دج
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => {
            setError(null);
            setMessage(null);
            setMode("CCP_PROOF");
          }}
          className="rounded-xl bg-amber-600 px-4 py-3 text-sm font-semibold text-white hover:bg-amber-700"
        >
          رفع وصل الإيداع (CCP / مركز البريد)
        </button>

        <button
          type="button"
          onClick={() => {
            setError(null);
            setMessage(null);
            setMode("ONLINE_PAY");
            void handleStartOnlineCheckout();
          }}
          disabled={submitting}
          className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          الدفع الإلكتروني الآمن (بريدي موب / بطاقة)
        </button>
      </div>

      {mode === "CCP_PROOF" ? (
        <form
          onSubmit={handleSubmitCcpProof}
          className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4"
        >
          <div className="text-sm font-semibold text-amber-900">
            إرسال وصل إيداع CCP
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-700">
              رقم المرجع / العملية
            </label>
            <input
              type="text"
              value={referenceCode}
              onChange={(e) => setReferenceCode(e.target.value)}
              placeholder="مثال: CCP-2026-001"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-700">
              صورة أو PDF للوصل
            </label>
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {submitting ? "جاري الإرسال..." : "تأكيد وإرسال الوصل"}
          </button>
        </form>
      ) : null}

      {message ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {message}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
          {error}
        </div>
      ) : null}
    </div>
  );
}