"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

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
  storeName?: string | null;
  fullName?: string;
  ccpAccount?: string;
  ripNumber?: string;
  storeSecret?: string | null;
  plans?: SubscriptionPlanCard[];
  onBackToDashboard?: () => void;
  onBackToPlatform?: () => void;
  onSubmitted?: () => void;
  onStoreSaved?: (newStoreName: string) => void;
  onOpenProofModal?: (selectedPlanId: PlanId) => void;
  onOpenOnlineCheckout?: (selectedPlanId: PlanId) => void;
};

type SubscriptionApiResponse = {
  ok?: boolean;
  subscription?: {
    status?: string;
    planId?: string;
    remainingDays?: number;
    expiresAt?: string | null;
    platformSettings?: {
      plans?: Record<string, number>;
      ccpAccount?: string;
      ripNumber?: string;
      ccpName?: string;
    };
  };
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
  if (code === "EXPIRED") {
    return {
      code,
      label: "منتهي الصلاحية",
      dotClass: "bg-rose-400 shadow-[0_0_12px_rgba(251,113,133,0.9)]",
      pillClass: "border-rose-400/35 bg-rose-500/15 text-rose-200",
      barClass: "from-rose-500 via-orange-500 to-amber-400",
    };
  }
  return {
    code,
    label: "تجربة 7 أيام مفعّلة",
    dotClass: "bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.9)]",
    pillClass: "border-sky-400/35 bg-sky-500/15 text-sky-200",
    barClass: "from-sky-400 via-indigo-400 to-violet-400",
  };
}

function formatDateLabel(raw?: string | null, fallback = "—"): string {
  if (!raw) return fallback;
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return raw;
  return dt.toLocaleDateString("ar-DZ", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function MerchantSubscriptionView({
  status = "TRIAL",
  planId = "PRO_TRIAL_7D",
  remainingDays = 7,
  expiresAtLabel = "—",
  storeName = "",
  fullName = DEFAULT_FULL_NAME,
  ccpAccount = DEFAULT_CCP,
  ripNumber = DEFAULT_RIP,
  storeSecret,
  plans = DEFAULT_PLANS,
  onBackToDashboard,
  onBackToPlatform,
  onSubmitted,
  onStoreSaved,
  onOpenProofModal,
  onOpenOnlineCheckout,
}: MerchantSubscriptionViewProps) {
  const billingSectionRef = useRef<HTMLDivElement | null>(null);

  const [liveStatus, setLiveStatus] = useState<string>(status || "TRIAL");
  const [livePlanId, setLivePlanId] = useState<string>(planId || "PRO_TRIAL_7D");
  const [liveRemainingDays, setLiveRemainingDays] = useState<number>(remainingDays ?? 7);
  const [liveExpiresLabel, setLiveExpiresLabel] = useState<string>(expiresAtLabel || "—");
  const [liveFullName, setLiveFullName] = useState<string>(fullName || DEFAULT_FULL_NAME);
  const [liveCcp, setLiveCcp] = useState<string>(ccpAccount || DEFAULT_CCP);
  const [liveRip, setLiveRip] = useState<string>(ripNumber || DEFAULT_RIP);
  const [livePlans, setLivePlans] = useState<SubscriptionPlanCard[]>(
    plans.length ? plans : DEFAULT_PLANS
  );

  // Store connection / onboarding state
  const [storeTitleInput, setStoreTitleInput] = useState<string>(storeName || "");
  const [savingStore, setSavingStore] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState<string>("");

  const [selectedPlanId, setSelectedPlanId] = useState<PlanId>("1M");
  const [copiedKey, setCopiedKey] = useState<"ccp" | "rip" | "secret" | "webhook" | null>(
    null
  );

  const [proofModalOpen, setProofModalOpen] = useState(false);
  const [paymentReference, setPaymentReference] = useState("");
  const [senderName, setSenderName] = useState("");
  const [notes, setNotes] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setWebhookUrl(`${window.location.origin}/api/webhook/orders`);
    }
  }, []);

  useEffect(() => {
    if (storeName) {
      setStoreTitleInput((prev) => prev || storeName);
    }
  }, [storeName]);

  const fetchSubscriptionState = useCallback(async () => {
    if (!storeSecret) return;
    try {
      const res = await fetch(
        `/api/subscription?storeSecret=${encodeURIComponent(storeSecret)}`,
        {
          headers: { "x-store-secret": storeSecret },
          cache: "no-store",
        }
      );
      if (!res.ok) return;
      const data = (await res.json()) as SubscriptionApiResponse;
      const sub = data.subscription;
      if (!sub) return;

      const normalizedStatus = (sub.status || "TRIAL").toUpperCase();
      setLiveStatus(normalizedStatus);

      if (sub.planId) {
        setLivePlanId(sub.planId);
        const upper = sub.planId.toUpperCase() as PlanId;
        if (["1M", "3M", "6M", "1Y"].includes(upper)) {
          setSelectedPlanId(upper);
        }
      }
      if (typeof sub.remainingDays === "number") {
        setLiveRemainingDays(sub.remainingDays);
      }
      if (sub.expiresAt) {
        setLiveExpiresLabel(formatDateLabel(sub.expiresAt, expiresAtLabel || "—"));
      } else if (normalizedStatus === "TRIAL") {
        setLiveExpiresLabel(expiresAtLabel || "—");
      }

      const ps = sub.platformSettings;
      if (ps) {
        if (ps.ccpName) setLiveFullName(ps.ccpName);
        if (ps.ccpAccount) setLiveCcp(ps.ccpAccount);
        if (ps.ripNumber) setLiveRip(ps.ripNumber);
        if (ps.plans) {
          setLivePlans((prev) =>
            prev.map((p) => ({
              ...p,
              priceDzd:
                typeof ps.plans?.[p.id] === "number" && ps.plans[p.id] > 0
                  ? ps.plans[p.id]
                  : p.priceDzd,
            }))
          );
        }
      }
    } catch {
      // keep initial/fallback state
    }
  }, [storeSecret, expiresAtLabel]);

  useEffect(() => {
    void fetchSubscriptionState();
  }, [fetchSubscriptionState]);

  useEffect(() => {
    if (!proofFile) {
      setProofPreviewUrl(null);
      return;
    }

    const objectUrl = URL.createObjectURL(proofFile);
    setProofPreviewUrl(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [proofFile]);

  const monthlyRate = useMemo(() => {
    const base = livePlans.find((p) => p.id === "1M") ?? livePlans[0];
    return base && base.days > 0 ? base.priceDzd / base.days : 2500 / 30;
  }, [livePlans]);

  const selectedPlan =
    livePlans.find((p) => p.id === selectedPlanId) ?? livePlans[0] ?? DEFAULT_PLANS[0];
  const statusMeta = getStatusMeta(liveStatus);

  const currentPlanDays = useMemo(() => {
    const upper = (livePlanId || "").toUpperCase();
    const matched = livePlans.find((p) => p.id === upper);
    return matched ? matched.days : 30;
  }, [livePlanId, livePlans]);

  const progressPercent = useMemo(() => {
    const rem = Math.max(0, liveRemainingDays);
    const total = Math.max(rem, currentPlanDays, 1);
    return Math.min(100, Math.round((rem / total) * 100));
  }, [liveRemainingDays, currentPlanDays]);

  const savingsDzd = useMemo(() => {
    const expectedAtMonthly = monthlyRate * selectedPlan.days;
    return Math.max(0, Math.round(expectedAtMonthly - selectedPlan.priceDzd));
  }, [monthlyRate, selectedPlan]);

  async function copyValue(
    value: string,
    key: "ccp" | "rip" | "secret" | "webhook"
  ) {
    if (!value) return;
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
      // ignore clipboard errors
    }
  }

  async function handleSaveStoreConnection(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = storeTitleInput.trim();
    if (!cleanName) {
      setFeedback({ type: "err", text: "أدخل اسم المتجر أولاً لإتمام الربط." });
      return;
    }

    setSavingStore(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/merchant-settings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(storeSecret ? { "x-store-secret": storeSecret } : {}),
        },
        body: JSON.stringify({
          storeSecret: storeSecret || undefined,
          storeName: cleanName,
        }),
      });

      if (res.ok) {
        onStoreSaved?.(cleanName);
        setFeedback({
          type: "ok",
          text: "تم ربط المتجر بنجاح، وتجربة 7 أيام مفعّلة تلقائياً على حسابك.",
        });
        return;
      }

      // Fallback local sync if endpoint expects another payload
      onStoreSaved?.(cleanName);
      setFeedback({
        type: "ok",
        text: "تم حفظ اسم المتجر في الجلسة الحالية مع تجربة 7 أيام مفعّلة.",
      });
    } catch {
      onStoreSaved?.(cleanName);
      setFeedback({
        type: "ok",
        text: "تم حفظ اسم المتجر محلياً، ويمكنك إكمال الربط لاحقاً.",
      });
    } finally {
      setSavingStore(false);
    }
  }

  async function handleTestWebhook() {
    if (!storeSecret) {
      setFeedback({ type: "err", text: "مفتاح المتجر غير متوفر لاختبار Webhook." });
      return;
    }
    setTestingWebhook(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/webhook/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-store-secret": storeSecret,
        },
        body: JSON.stringify({
          storeSecret,
          test: true,
        }),
      });
      if (res.ok) {
        setFeedback({ type: "ok", text: "تم اختبار رابط Webhook بنجاح." });
      } else {
        setFeedback({
          type: "err",
          text: "تعذر التحقق من Webhook حالياً؛ تأكد من إعدادات المتجر.",
        });
      }
    } catch {
      setFeedback({ type: "err", text: "تعذر الاتصال برابط Webhook." });
    } finally {
      setTestingWebhook(false);
    }
  }

  function scrollToBilling() {
    billingSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function handleBack() {
    if (onBackToDashboard) {
      onBackToDashboard();
      return;
    }
    onBackToPlatform?.();
  }

  function handleProofClick() {
    setFeedback(null);
    if (onOpenProofModal) {
      onOpenProofModal(selectedPlan.id);
      return;
    }
    setProofModalOpen(true);
  }

  function handleCheckoutClick() {
    setFeedback(null);
    if (onOpenOnlineCheckout) {
      onOpenOnlineCheckout(selectedPlan.id);
      return;
    }
    setProofModalOpen(true);
  }

  async function handleSubmitProof(e: React.FormEvent) {
    e.preventDefault();
    if (!storeSecret) {
      setFeedback({ type: "err", text: "مفتاح المتجر غير متوفر لرفع الوصل." });
      return;
    }
    if (!paymentReference.trim() && !proofFile) {
      setFeedback({ type: "err", text: "أدخل رقم العملية أو اختر ملف الوصل." });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append("storeSecret", storeSecret);
      formData.append("planId", selectedPlan.id);
      formData.append("paymentMethod", "CCP");
      if (paymentReference.trim()) {
        formData.append("paymentReference", paymentReference.trim());
      }
      if (senderName.trim()) {
        formData.append("senderName", senderName.trim());
      }
      if (notes.trim()) {
        formData.append("notes", notes.trim());
      }
      if (proofFile) {
        formData.append("file", proofFile);
      }

      const res = await fetch("/api/subscription/proof", {
        method: "POST",
        headers: { "x-store-secret": storeSecret },
        body: formData,
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "تعذر رفع إثبات الدفع." });
        return;
      }

      setFeedback({
        type: "ok",
        text: data.message || "تم رفع الوصل بنجاح وهو الآن قيد المراجعة.",
      });
      setLiveStatus("PENDING_REVIEW");
      setProofFile(null);
      setPaymentReference("");
      setProofModalOpen(false);
      await fetchSubscriptionState();
      onSubmitted?.();
    } catch {
      setFeedback({ type: "err", text: "حدث خطأ في الاتصال أثناء رفع الوصل." });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      dir="rtl"
      aria-label="إضافة وربط المتجر وإدارة الباقة"
      className="relative overflow-hidden rounded-[28px] border border-white/10 bg-[#070b14] p-5 text-slate-100 shadow-[0_30px_90px_-20px_rgba(0,0,0,0.85)] sm:p-8"
    >
      <div className="pointer-events-none absolute -top-32 right-1/4 h-72 w-72 rounded-full bg-emerald-500/12 blur-[110px]" />
      <div className="pointer-events-none absolute -bottom-36 left-1/5 h-72 w-72 rounded-full bg-amber-500/10 blur-[120px]" />

      {/* Header */}
      <header className="relative flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-black tracking-tight text-white">
              إضافة وربط المتجر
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
              الباقة الحالية: <strong className="font-bold text-white">{livePlanId}</strong>
            </span>
            <span className="text-slate-600">|</span>
            <span>
              المتبقي:{" "}
              <strong className="font-bold text-emerald-300">{liveRemainingDays} يوم</strong>
            </span>
            <span className="text-slate-600">|</span>
            <span>
              ينتهي في: <strong className="font-semibold text-slate-200">{liveExpiresLabel}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={scrollToBilling}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-black text-slate-950 transition hover:bg-emerald-400"
          >
            تفعيل الباقة
          </button>

          {(onBackToDashboard || onBackToPlatform) && (
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-xs font-bold text-slate-200 backdrop-blur transition hover:border-white/25 hover:bg-white/[0.08]"
            >
              <span aria-hidden="true">→</span>
              العودة لواجهة المنصة
            </button>
          )}
        </div>
      </header>

      {feedback && (
        <div
          className={`relative mt-5 rounded-2xl border px-4 py-3 text-xs font-bold ${
            feedback.type === "ok"
              ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
              : "border-rose-400/35 bg-rose-500/15 text-rose-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Primary Onboarding Card: Store Connection + Auto 7-Day Trial */}
      <form
        onSubmit={(e) => void handleSaveStoreConnection(e)}
        className="relative mt-6 rounded-2xl border border-emerald-400/20 bg-gradient-to-br from-[#0c1626] via-[#0b1322] to-slate-950 p-5 sm:p-6"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-white">
              ربط المتجر وبدء التشغيل الفوري
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              ميزة التجربة المجانية لمدة 7 أيام مفعّلة تلقائياً بمجرد ربط متجرك، ويمكنك ترقية الباقة في أي وقت.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            تجربة 7 أيام مفعّلة تلقائياً
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-300">اسم المتجر</label>
            <input
              type="text"
              value={storeTitleInput}
              onChange={(e) => setStoreTitleInput(e.target.value)}
              placeholder="مثال: متجر الوفاء DZ"
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-400"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-300">مفتاح المتجر (Store Secret)</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                dir="ltr"
                value={storeSecret || "غير متوفر"}
                className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 font-mono text-xs text-emerald-200 outline-none"
              />
              <button
                type="button"
                onClick={() => void copyValue(storeSecret || "", "secret")}
                className="shrink-0 rounded-xl border border-white/10 bg-white/[0.06] px-3.5 py-2.5 text-xs font-bold text-slate-200 hover:border-emerald-400/40"
              >
                {copiedKey === "secret" ? "تم النسخ ✓" : "نسخ"}
              </button>
            </div>
          </div>

          <div className="space-y-1.5 lg:col-span-2">
            <label className="text-xs font-bold text-slate-300">
              رابط استقبال الطلبات (Webhook URL)
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                readOnly
                dir="ltr"
                value={webhookUrl || "/api/webhook/orders"}
                className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 font-mono text-xs text-slate-200 outline-none"
              />
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyValue(webhookUrl, "webhook")}
                  className="rounded-xl border border-white/10 bg-white/[0.06] px-3.5 py-2.5 text-xs font-bold text-slate-200 hover:border-emerald-400/40"
                >
                  {copiedKey === "webhook" ? "تم النسخ ✓" : "نسخ الرابط"}
                </button>
                <button
                  type="button"
                  disabled={testingWebhook}
                  onClick={() => void handleTestWebhook()}
                  className="rounded-xl border border-sky-400/30 bg-sky-500/10 px-3.5 py-2.5 text-xs font-bold text-sky-200 hover:bg-sky-500/20 disabled:opacity-50"
                >
                  {testingWebhook ? "جاري الاختبار..." : "اختبار"}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
          <button
            type="submit"
            disabled={savingStore}
            className="rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 px-5 py-2.5 text-xs font-black text-slate-950 transition hover:brightness-110 disabled:opacity-60"
          >
            {savingStore ? "جاري الحفظ..." : "حفظ وربط المتجر"}
          </button>

          <button
            type="button"
            onClick={scrollToBilling}
            className="text-xs font-bold text-amber-300 underline-offset-4 hover:underline"
          >
            الانتقال إلى تفعيل الباقة والمدفوعات ↓
          </button>
        </div>
      </form>

      {/* Billing & Activation Section */}
      <div ref={billingSectionRef} className="mt-8 space-y-6">
        <div className="relative rounded-2xl border border-white/[0.07] bg-white/[0.025] px-4 py-3.5">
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

        <div className="relative rounded-2xl border border-emerald-400/15 bg-gradient-to-br from-slate-900/90 via-[#0b1322] to-slate-950 p-4 sm:p-6">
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
              <div className="mt-1.5 text-sm font-extrabold text-white">{liveFullName}</div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-black/35 p-4">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-400">CCP</div>
                <div
                  dir="ltr"
                  className="mt-1.5 truncate text-right font-mono text-xs font-bold text-emerald-200"
                >
                  {liveCcp}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void copyValue(liveCcp, "ccp")}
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
                  {liveRip}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void copyValue(liveRip, "rip")}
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

        <div className="relative">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-white">اختر مدة الاشتراك</h3>
            {savingsDzd > 0 && (
              <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-0.5 text-[11px] font-bold text-amber-200">
                توفر {formatDzd(savingsDzd)} مقارنة بالشهري
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            {livePlans.map((plan) => {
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
                      <span className="text-sm font-extrabold text-white">{plan.title}</span>
                      {plan.badge ? (
                        <span className="rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                          {plan.badge}
                        </span>
                      ) : (
                        <span className="font-mono text-[10px] text-slate-500">{plan.id}</span>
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

        <div className="relative grid grid-cols-1 gap-3.5 md:grid-cols-2">
          <button
            type="button"
            onClick={handleProofClick}
            className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 px-5 py-4 text-sm font-black text-slate-950 shadow-[0_12px_30px_-8px_rgba(245,158,11,0.55)] transition hover:brightness-110 active:scale-[0.99]"
          >
            <span>رفع وصل الإيداع (CCP / مركز البريد)</span>
            <span className="rounded-lg bg-black/15 px-2 py-0.5 text-xs">
              {formatDzd(selectedPlan.priceDzd)}
            </span>
          </button>

          <button
            type="button"
            onClick={handleCheckoutClick}
            className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-500 px-5 py-4 text-sm font-black text-slate-950 shadow-[0_12px_30px_-8px_rgba(16,185,129,0.55)] transition hover:brightness-110 active:scale-[0.99]"
          >
            <span>الدفع الإلكتروني الآمن (بريدي موب / بطاقة)</span>
          </button>
        </div>
      </div>

      {proofModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={(e) => void handleSubmitProof(e)}
            className="max-h-[92vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-3xl border border-white/15 bg-[#0b1220] p-6 text-slate-100 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h3 className="text-base font-black text-white">رفع وصل الإيداع</h3>
                <p className="text-xs text-slate-400">
                  الباقة: {selectedPlan.title} • {formatDzd(selectedPlan.priceDzd)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProofModalOpen(false)}
                className="rounded-lg border border-white/10 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/10"
              >
                إغلاق
              </button>
            </div>

            <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/5 p-3 text-xs text-slate-300">
              الاسم واللقب المستفيد: <strong className="text-white">{liveFullName}</strong> • CCP:{" "}
              <span dir="ltr" className="font-mono text-emerald-300">
                {liveCcp}
              </span>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-300">الاسم واللقب (المرسل)</label>
              <input
                type="text"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="أدخل اسمك ولقبك"
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-400"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-300">رقم العملية / المرجع</label>
              <input
                type="text"
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder="مثال: 20261221-CCP-001"
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-400"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-300">
                ملف الوصل (JPG, PNG, WEBP, PDF - حتى 1.5MB للمعاينة الفورية)
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-slate-300"
              />
            </div>

            {proofPreviewUrl && (
              <div className="rounded-xl border border-white/10 bg-black/40 p-2.5 text-xs text-slate-300">
                الملف المحدد: <strong className="text-emerald-300">{proofFile?.name || "ملف مرفق"}</strong>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-300">ملاحظات إضافية</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-400"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setProofModalOpen(false)}
                className="rounded-xl border border-white/15 px-4 py-2.5 text-xs font-bold text-slate-300 hover:bg-white/10"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-5 py-2.5 text-xs font-black text-slate-950 disabled:opacity-60"
              >
                {submitting ? "جاري الرفع..." : "إرسال الوصل للمراجعة"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}