"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";

type PlanId = "1M" | "3M" | "6M" | "1Y";

type PlanOption = {
  id: PlanId;
  label: string;
  days: number;
  priceDzd: number;
};

const PLAN_OPTIONS: PlanOption[] = [
  { id: "1M", label: "شهر واحد", days: 30, priceDzd: 2500 },
  { id: "3M", label: "3 أشهر", days: 90, priceDzd: 6500 },
  { id: "6M", label: "6 أشهر", days: 180, priceDzd: 12000 },
  { id: "1Y", label: "سنة كاملة", days: 365, priceDzd: 22000 },
];

type PaymentProofSummary = {
  id?: string;
  planId?: string;
  amountDzd?: number;
  paymentMethod?: string;
  paymentReference?: string;
  proofUrl?: string | null;
  submittedAt?: string;
};

type PendingMerchantItem = {
  id: string;
  storeName?: string | null;
  storeSecret?: string | null;
  subscriptionStatus?: string | null;
  latestPaymentProof?: PaymentProofSummary | null;
};

type ActivateResponse = {
  ok?: boolean;
  error?: string;
  message?: string;
  merchantId?: string;
  subscription?: {
    remainingDays?: number;
    planId?: string;
  };
};

const SESSION_KEY = "sr_admin_secret_session";

function normalizePlanId(raw?: string | null): PlanId {
  const upper = (raw || "").trim().toUpperCase() as PlanId;
  return PLAN_OPTIONS.some((p) => p.id === upper) ? upper : "1M";
}

function getPlanOption(planId: PlanId): PlanOption {
  return PLAN_OPTIONS.find((p) => p.id === planId) ?? PLAN_OPTIONS[0];
}

function formatDateAr(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("ar-DZ", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function isPdfUrl(url?: string | null): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return lower.includes(".pdf") || lower.includes("application/pdf");
}

export default function AdminSubscriptionActivator() {
  const [adminKey, setAdminKey] = useState("");
  const [showKey, setShowKey] = useState(false);

  const [merchantId, setMerchantId] = useState("");
  const [storeSecret, setStoreSecret] = useState("");
  const [planId, setPlanId] = useState<PlanId>("1M");

  const [items, setItems] = useState<PendingMerchantItem[]>([]);
  const [search, setSearch] = useState("");
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [queueNotice, setQueueNotice] = useState<string | null>(null);

  const [preview, setPreview] = useState<{
    label: string;
    proof: PaymentProofSummary;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultData, setResultData] = useState<ActivateResponse | null>(null);

  const fetchQueueWithSecret = useCallback(async (secretInput?: string) => {
    const secret = (secretInput ?? adminKey).trim();
    setQueueNotice(null);
    if (!secret) {
      setQueueNotice("أدخل مفتاح الأدمن أولاً لجلب الوصول المعلقة.");
      return;
    }

    setLoadingQueue(true);
    try {
      const res = await fetch("/api/admin/subscription/pending", {
        headers: { "x-admin-secret": secret },
        cache: "no-store",
      });

      if (res.status === 404) {
        setItems([]);
        setQueueNotice(
          "مسار الجلب غير مفعّل بعد؛ يمكنك التفعيل مباشرة عبر المعرف أو المفتاح."
        );
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setQueueNotice(data?.error || "تعذر جلب قائمة الوصول.");
        return;
      }

      const list = Array.isArray(data?.merchants)
        ? data.merchants
        : Array.isArray(data?.items)
        ? data.items
        : [];
      setItems(list);
    } catch {
      setQueueNotice("تعذر الاتصال بالخادم.");
    } finally {
      setLoadingQueue(false);
    }
  }, [adminKey]);

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(SESSION_KEY);
      if (saved) {
        setAdminKey(saved);
        void fetchQueueWithSecret(saved);
      }
    } catch {
      // ignore
    }
  }, [fetchQueueWithSecret]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((m) => {
      const ref = m.latestPaymentProof?.paymentReference || "";
      return (
        m.id.toLowerCase().includes(q) ||
        (m.storeName || "").toLowerCase().includes(q) ||
        (m.storeSecret || "").toLowerCase().includes(q) ||
        ref.toLowerCase().includes(q)
      );
    });
  }, [items, search]);

  function pickItem(item: PendingMerchantItem) {
    setMerchantId(item.id);
    if (item.storeSecret) setStoreSecret(item.storeSecret);
    setPlanId(normalizePlanId(item.latestPaymentProof?.planId));
    setErrorMsg(null);
    setResultData(null);
  }

  async function executeActivation(params: {
    targetMerchantId?: string;
    targetStoreSecret?: string;
    targetPlanId: PlanId;
    rowId?: string;
  }) {
    setErrorMsg(null);
    setResultData(null);

    const secret = adminKey.trim();
    if (!secret) {
      setErrorMsg("أدخل مفتاح الأدمن السري.");
      return;
    }

    const cleanMerchantId = (params.targetMerchantId || "").trim();
    const cleanSecret = (params.targetStoreSecret || "").trim();
    if (!cleanMerchantId && !cleanSecret) {
      setErrorMsg("أدخل معرف التاجر أو مفتاح المتجر.");
      return;
    }

    try {
      window.sessionStorage.setItem(SESSION_KEY, secret);
    } catch {
      // ignore
    }

    setSubmitting(true);
    setActivatingId(params.rowId || cleanMerchantId || cleanSecret);
    try {
      const payload: Record<string, string> = {
        planId: params.targetPlanId,
        adminKey: secret,
      };
      if (cleanMerchantId) payload.merchantId = cleanMerchantId;
      if (cleanSecret) payload.storeSecret = cleanSecret;

      const res = await fetch("/api/admin/subscription/activate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-secret": secret,
        },
        body: JSON.stringify(payload),
      });

      const json = (await res.json().catch(() => ({}))) as ActivateResponse;
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || "تعذر تفعيل الاشتراك.");
        return;
      }

      setResultData(json);
      setPlanId(params.targetPlanId);
      setMerchantId(json.merchantId || cleanMerchantId);
      if (cleanSecret) setStoreSecret(cleanSecret);

      setItems((prev) =>
        prev.filter(
          (m) =>
            m.id !== (json.merchantId || cleanMerchantId) &&
            (!cleanSecret || m.storeSecret !== cleanSecret)
        )
      );
      await fetchQueueWithSecret(secret);
    } catch {
      setErrorMsg("حدث خطأ في الاتصال.");
    } finally {
      setSubmitting(false);
      setActivatingId(null);
    }
  }

  async function handleActivate(e: React.FormEvent) {
    e.preventDefault();
    await executeActivation({
      targetMerchantId: merchantId,
      targetStoreSecret: storeSecret,
      targetPlanId: planId,
    });
  }

  return (
    <div dir="rtl" className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/90 px-5 py-4">
          <div>
            <h1 className="text-xl font-bold text-white">
              إدارة اشتراكات التجار
            </h1>
            <p className="text-xs text-slate-400">
              مراجعة وصول CCP/BaridiMob وتفعيل الباقات إلى ACTIVE.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-300">
              معلّق: <strong className="text-amber-400">{items.length}</strong>
            </span>
            <button
              type="button"
              onClick={() => void fetchQueueWithSecret()}
              disabled={loadingQueue}
              className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
            >
              {loadingQueue ? "جاري التحديث..." : "تحديث"}
            </button>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Activation Form */}
          <form
            onSubmit={handleActivate}
            className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/90 p-5 lg:col-span-5"
          >
            <h2 className="text-sm font-bold text-white">تفعيل اشتراك</h2>

            {errorMsg && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                {errorMsg}
              </div>
            )}

            {resultData?.ok && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
                <div className="font-bold text-emerald-300">
                  {resultData.message || "تم التفعيل بنجاح."}
                </div>
                <div className="mt-1 text-slate-300">
                  الباقة: <strong>{resultData.subscription?.planId || planId}</strong> •
                  المتبقي: <strong>{resultData.subscription?.remainingDays ?? 0} يوم</strong>
                </div>
              </div>
            )}

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs text-slate-300">
                <label htmlFor="admin-key">مفتاح الأدمن السري *</label>
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="text-[11px] text-sky-400 hover:underline"
                >
                  {showKey ? "إخفاء" : "إظهار"}
                </button>
              </div>
              <input
                id="admin-key"
                type={showKey ? "text" : "password"}
                required
                value={adminKey}
                onChange={(e) => setAdminKey(e.target.value)}
                placeholder="ADMIN_SECRET_KEY"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs text-slate-300">
                  معرف التاجر
                </label>
                <input
                  type="text"
                  value={merchantId}
                  onChange={(e) => setMerchantId(e.target.value)}
                  placeholder="merchantId"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs text-slate-300">
                  مفتاح المتجر
                </label>
                <input
                  type="text"
                  value={storeSecret}
                  onChange={(e) => setStoreSecret(e.target.value)}
                  placeholder="storeSecret (اختياري)"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-slate-300">
                الباقة
              </label>
              <div className="grid grid-cols-2 gap-2">
                {PLAN_OPTIONS.map((opt) => {
                  const active = planId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPlanId(opt.id)}
                      className={`rounded-xl border px-3 py-2.5 text-right transition ${
                        active
                          ? "border-emerald-500 bg-emerald-500/15 text-white"
                          : "border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700"
                      }`}
                    >
                      <div className="text-xs font-bold">{opt.label}</div>
                      <div className="text-[11px] text-slate-400">
                        {opt.days} يوم • {opt.priceDzd.toLocaleString("ar-DZ")} دج
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-emerald-500 disabled:opacity-60"
            >
              {submitting ? "جاري التفعيل..." : "اعتماد وتفعيل الاشتراك"}
            </button>
          </form>

          {/* Pending Proofs Queue */}
          <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-5 lg:col-span-7">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-sm font-bold text-white">
                الوصول المعلقة (PENDING_REVIEW)
              </h2>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث بالمعرف أو المرجع..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none sm:w-56"
              />
            </div>

            {queueNotice && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
                {queueNotice}
              </div>
            )}

            {filteredItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/60 px-6 py-10 text-center text-xs text-slate-400">
                لا توجد طلبات معلقة معروضة حالياً.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredItems.map((item) => {
                  const proof = item.latestPaymentProof;
                  const selected = merchantId.trim() === item.id;
                  const chosenPlanId = normalizePlanId(proof?.planId);
                  const chosenPlan = getPlanOption(chosenPlanId);
                  const isRowActivating = activatingId === item.id;

                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-4 transition ${
                        selected
                          ? "border-emerald-500/70 bg-emerald-500/5"
                          : "border-slate-800 bg-slate-950/80"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <div className="text-sm font-bold text-white">
                            {item.storeName || item.id}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400">
                            {item.id}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                            الباقة: {chosenPlan.label} ({chosenPlan.id})
                          </span>

                          {proof?.proofUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreview({
                                  label: item.storeName || item.id,
                                  proof,
                                })
                              }
                              className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20"
                            >
                              معاينة
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => pickItem(item)}
                            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                          >
                            تحديد
                          </button>

                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() =>
                              void executeActivation({
                                targetMerchantId: item.id,
                                targetStoreSecret: item.storeSecret || undefined,
                                targetPlanId: chosenPlanId,
                                rowId: item.id,
                              })
                            }
                            className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                          >
                            {isRowActivating ? "جاري التفعيل..." : "تفعيل"}
                          </button>
                        </div>
                      </div>

                      {proof && (
                        <div className="mt-3 flex flex-wrap gap-4 border-t border-slate-800/80 pt-2.5 text-xs text-slate-300">
                          <span>
                            المبلغ:{" "}
                            <strong className="text-emerald-300">
                              {typeof proof.amountDzd === "number"
                                ? `${proof.amountDzd.toLocaleString("ar-DZ")} دج`
                                : `${chosenPlan.priceDzd.toLocaleString("ar-DZ")} دج`}
                            </strong>
                          </span>
                          <span>
                            المرجع:{" "}
                            <strong className="font-mono">
                              {proof.paymentReference || "—"}
                            </strong>
                          </span>
                          <span className="text-slate-400">
                            {formatDateAr(proof.submittedAt)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setPreview(null)}
        >
          <div
            className="w-full max-w-2xl space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="text-sm font-bold text-white">
                وصل الدفع — {preview.label}
              </div>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-xs text-slate-200 hover:bg-slate-700"
              >
                إغلاق
              </button>
            </div>

            {preview.proof.proofUrl ? (
              isPdfUrl(preview.proof.proofUrl) ? (
                <iframe
                  src={preview.proof.proofUrl}
                  title="معاينة PDF"
                  className="h-96 w-full rounded-xl border border-slate-800 bg-white"
                />
              ) : (
                <div className="flex max-h-[65vh] items-center justify-center overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-2">
                  <img
                    src={preview.proof.proofUrl}
                    alt="وصل الدفع"
                    className="max-h-[60vh] rounded-lg object-contain"
                  />
                </div>
              )
            ) : (
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-6 text-center text-xs text-slate-400">
                لا يوجد ملف مرفق.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}