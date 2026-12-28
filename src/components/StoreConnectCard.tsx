"use client";

import React, { useMemo, useState } from "react";

type StoreConnectCardProps = {
  webhookUrl: string;
  storeSecret: string;
  environment?: "LIVE" | "TEST";
  isConnected?: boolean;
  lastReceivedAt?: string | null;
  activeCarrierName?: string | null;
  onSendTestOrder: () => Promise<void> | void;
  onRotateSecret: () => Promise<void> | void;
};

export function StoreConnectCard({
  webhookUrl,
  storeSecret,
  environment = "LIVE",
  isConnected = false,
  lastReceivedAt = null,
  activeCarrierName = null,
  onSendTestOrder,
  onRotateSecret,
}: StoreConnectCardProps) {
  const [showSecret, setShowSecret] = useState(false);
  const [copiedField, setCopiedField] = useState<"url" | "secret" | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [isRotating, setIsRotating] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [devTab, setDevTab] = useState<"payload" | "rotate">("payload");
  const [showDevDrawer, setShowDevDrawer] = useState(false);

  const maskedSecret = useMemo(() => {
    if (!storeSecret) return "••••••••••••••••";
    const prefix = storeSecret.slice(0, 11);
    return `${prefix}••••••••••••`;
  }, [storeSecret]);

  const samplePayload = useMemo(
    () => ({
      storeSecret,
      customerName: "اسم الزبون",
      customerPhone: "0550000000",
      wilayaCode: "16",
      communeName: "الجزائر الوسطى",
      productSummary: "منتج تجريبي",
      totalAmountDzd: 4500,
      carrierName: activeCarrierName || "AUTO",
      deliveryMode: "HOME",
    }),
    [storeSecret, activeCarrierName]
  );

  async function handleCopy(value: string, field: "url" | "secret") {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      setCopiedField(null);
    }
  }

  async function handleTestClick() {
    setIsTesting(true);
    try {
      await onSendTestOrder();
    } finally {
      setIsTesting(false);
    }
  }

  async function handleRotateClick() {
    if (!confirmRotate) {
      setConfirmRotate(true);
      return;
    }
    setIsRotating(true);
    try {
      await onRotateSecret();
      setConfirmRotate(false);
      setShowSecret(true);
    } finally {
      setIsRotating(false);
    }
  }

  return (
    <section
      dir="rtl"
      className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 text-slate-100 shadow-sm space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold tracking-tight">ربط المتجر</h3>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                isConnected
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                  : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isConnected ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
              {isConnected ? "متصل" : "بانتظار أول طلب"}
            </span>
            <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-[11px] text-slate-300">
              {environment === "LIVE" ? "إنتاج" : "تجريبي"}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            أضف الرابط والمفتاح في متجرك أو أداة الأتمتة لاستقبال الطلبات تلقائياً.
            {lastReceivedAt ? ` آخر وصول: ${lastReceivedAt}` : ""}
          </p>
        </div>

        <button
          type="button"
          onClick={handleTestClick}
          disabled={isTesting}
          className="inline-flex items-center justify-center rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60"
        >
          {isTesting ? "جاري الإرسال..." : "إرسال طلب تجريبي"}
        </button>
      </div>

      {/* Credentials Grid */}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-400">
              رابط الاستقبال (Webhook URL)
            </span>
            <button
              type="button"
              onClick={() => handleCopy(webhookUrl, "url")}
              className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700"
            >
              {copiedField === "url" ? "تم النسخ" : "نسخ"}
            </button>
          </div>
          <div
            dir="ltr"
            className="truncate font-mono text-xs text-slate-200 select-all"
            title={webhookUrl}
          >
            {webhookUrl}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-400">
              مفتاح المتجر (Store Secret)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowSecret((v) => !v)}
                className="rounded-md bg-slate-800/80 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-700"
              >
                {showSecret ? "إخفاء" : "إظهار"}
              </button>
              <button
                type="button"
                onClick={() => handleCopy(storeSecret, "secret")}
                className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700"
              >
                {copiedField === "secret" ? "تم النسخ" : "نسخ"}
              </button>
            </div>
          </div>
          <div
            dir="ltr"
            className="truncate font-mono text-xs text-slate-200 select-all"
          >
            {showSecret ? storeSecret : maskedSecret}
          </div>
        </div>
      </div>

      {/* Developers Drawer (Collapsed by default) */}
      <div className="border-t border-slate-800/90 pt-3">
        <button
          type="button"
          onClick={() => setShowDevDrawer((v) => !v)}
          className="flex w-full items-center justify-between text-xs font-medium text-slate-400 hover:text-slate-200"
        >
          <span>خيارات المطورين (مثال JSON وتدوير المفتاح)</span>
          <span>{showDevDrawer ? "إغلاق ▲" : "فتح ▼"}</span>
        </button>

        {showDevDrawer && (
          <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/90 p-3.5 space-y-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDevTab("payload")}
                className={`rounded-lg px-3 py-1 text-xs ${
                  devTab === "payload"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                مثال JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  setDevTab("rotate");
                  setConfirmRotate(false);
                }}
                className={`rounded-lg px-3 py-1 text-xs ${
                  devTab === "rotate"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                تدوير المفتاح
              </button>
            </div>

            {devTab === "payload" ? (
              <pre
                dir="ltr"
                className="overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-emerald-300"
              >
                {JSON.stringify(samplePayload, null, 2)}
              </pre>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/25 bg-rose-500/5 p-3">
                <div className="text-xs text-rose-200">
                  توليد مفتاح جديد يوقف أي ربط قديم يستخدم المفتاح الحالي فوراً.
                </div>
                <div className="flex items-center gap-2">
                  {confirmRotate && (
                    <button
                      type="button"
                      onClick={() => setConfirmRotate(false)}
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                    >
                      إلغاء
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleRotateClick}
                    disabled={isRotating}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
                  >
                    {isRotating
                      ? "جاري التوليد..."
                      : confirmRotate
                        ? "تأكيد التدوير"
                        : "توليد مفتاح جديد"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}