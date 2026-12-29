"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";

export type PlanId = "1M" | "3M" | "6M" | "1Y";

export type SubscriptionPlanCard = {
  id: PlanId;
  title: string;
  days: number;
  priceDzd: number;
  badge?: string;
  limits?: string;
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
  onStoreSaved?: (newStoreName: string, newSecret?: string) => void;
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
  {
    id: "1M",
    title: "شهري",
    days: 30,
    priceDzd: 2500,
    limits: "1,000 طلب • شركة شحن • حارس أساسي",
  },
  {
    id: "3M",
    title: "3 أشهر",
    days: 90,
    priceDzd: 6500,
    badge: "الأكثر طلباً",
    limits: "3,000 طلب • 3 شركات • كشف المكرر",
  },
  {
    id: "6M",
    title: "6 أشهر",
    days: 180,
    priceDzd: 12000,
    limits: "10,000 طلب • شحن غير محدود • تحليلات",
  },
  {
    id: "1Y",
    title: "سنوي",
    days: 365,
    priceDzd: 22000,
    badge: "أفضل قيمة",
    limits: "غير محدود • أولوية دعم • حماية كاملة",
  },
];

const DEFAULT_FULL_NAME = "خالد بوصيود";
const DEFAULT_CCP = "10838498 clé 64";
const DEFAULT_RIP = "00799999001083849882";

const STORAGE_SECRET_KEY = "smart_radar_store_secret";
const STORAGE_NAME_KEY = "smart_radar_store_name";

function formatDzd(amount: number): string {
  return `${Math.round(amount).toLocaleString("ar-DZ")} دج`;
}

function getStatusMeta(status?: string | null) {
  const code = (status || "TRIAL").toUpperCase();
  if (code === "ACTIVE") {
    return {
      label: "نشط",
      dot: "bg-emerald-400",
      badge: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
      bar: "bg-emerald-400",
    };
  }
  if (code === "PENDING_REVIEW") {
    return {
      label: "قيد المراجعة",
      dot: "bg-amber-400",
      badge: "border-amber-500/30 bg-amber-500/10 text-amber-300",
      bar: "bg-amber-400",
    };
  }
  if (code === "EXPIRED") {
    return {
      label: "منتهي",
      dot: "bg-rose-400",
      badge: "border-rose-500/30 bg-rose-500/10 text-rose-300",
      bar: "bg-rose-400",
    };
  }
  return {
    label: "تجربة 7 أيام",
    dot: "bg-sky-400",
    badge: "border-sky-500/30 bg-sky-500/10 text-sky-300",
    bar: "bg-sky-400",
  };
}

function formatDateLabel(raw?: string | null, fallback = "—"): string {
  if (!raw) return fallback;
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return raw;
  return dt.toLocaleDateString("ar-DZ", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function generateStoreSecret(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `sr_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  }
  return `sr_${Math.random().toString(36).slice(2, 14)}`;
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
  const [tab, setTab] = useState<"store" | "billing">("store");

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

  const [storeTitle, setStoreTitle] = useState<string>(storeName || "");
  const [secretInput, setSecretInput] = useState<string>(storeSecret || "");
  const [savingStore, setSavingStore] = useState(false);

  const [selectedPlanId, setSelectedPlanId] = useState<PlanId>("3M");
  const [copied, setCopied] = useState<"ccp" | "rip" | "secret" | null>(null);

  const [proofModalOpen, setProofModalOpen] = useState(false);
  const [paymentReference, setPaymentReference] = useState("");
  const [senderName, setSenderName] = useState("");
  const [notes, setNotes] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (storeName) {
      setStoreTitle((prev) => prev || storeName);
    } else if (typeof window !== "undefined") {
      const savedName = window.localStorage.getItem(STORAGE_NAME_KEY);
      if (savedName) setStoreTitle((prev) => prev || savedName);
    }
  }, [storeName]);

  useEffect(() => {
    if (storeSecret) {
      setSecretInput(storeSecret);
    } else if (typeof window !== "undefined") {
      const savedSecret = window.localStorage.getItem(STORAGE_SECRET_KEY);
      if (savedSecret) setSecretInput((prev) => prev || savedSecret);
    }
  }, [storeSecret]);

  const activeSecret = (secretInput || storeSecret || "").trim();

  const fetchSubscriptionState = useCallback(async () => {
    if (!activeSecret) return;
    try {
      const res = await fetch(
        `/api/subscription?storeSecret=${encodeURIComponent(activeSecret)}`,
        {
          headers: { "x-store-secret": activeSecret },
          cache: "no-store",
        }
      );
      if (!res.ok) return;
      const data = (await res.json()) as SubscriptionApiResponse;
      const sub = data.subscription;
      if (!sub) return;

      setLiveStatus((sub.status || "TRIAL").toUpperCase());
      if (sub.planId) {
        setLivePlanId(sub.planId);
        const upper = sub.planId.toUpperCase() as PlanId;
        if (["1M", "3M", "6M", "1Y"].includes(upper)) setSelectedPlanId(upper);
      }
      if (typeof sub.remainingDays === "number") setLiveRemainingDays(sub.remainingDays);
      if (sub.expiresAt) {
        setLiveExpiresLabel(formatDateLabel(sub.expiresAt, expiresAtLabel || "—"));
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
      // keep state
    }
  }, [activeSecret, expiresAtLabel]);

  useEffect(() => {
    void fetchSubscriptionState();
  }, [fetchSubscriptionState]);

  const statusMeta = getStatusMeta(liveStatus);
  const selectedPlan =
    livePlans.find((p) => p.id === selectedPlanId) ?? livePlans[0] ?? DEFAULT_PLANS[0];

  const monthlyRate = useMemo(() => {
    const base = livePlans.find((p) => p.id === "1M") ?? livePlans[0];
    return base && base.days > 0 ? base.priceDzd / base.days : 2500 / 30;
  }, [livePlans]);

  const savingsDzd = useMemo(
    () => Math.max(0, Math.round(monthlyRate * selectedPlan.days - selectedPlan.priceDzd)),
    [monthlyRate, selectedPlan]
  );

  const progressPercent = useMemo(() => {
    const matched = livePlans.find((p) => p.id === (livePlanId || "").toUpperCase());
    const total = Math.max(liveRemainingDays, matched?.days ?? 7, 1);
    return Math.min(100, Math.max(0, Math.round((liveRemainingDays / total) * 100)));
  }, [livePlanId, livePlans, liveRemainingDays]);

  const isStoreReady = Boolean(storeTitle.trim() && activeSecret);

  async function copyText(value: string, key: "ccp" | "rip" | "secret") {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      window.setTimeout(() => setCopied((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // ignore
    }
  }

  async function handleSaveStore(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = storeTitle.trim();
    const cleanSecret = (secretInput || storeSecret || "").trim() || generateStoreSecret();

    if (!cleanName) {
      setFeedback({ type: "err", text: "أدخل اسم المتجر أولاً." });
      return;
    }

    setSecretInput(cleanSecret);
    setSavingStore(true);
    setFeedback(null);

    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_NAME_KEY, cleanName);
      window.localStorage.setItem(STORAGE_SECRET_KEY, cleanSecret);
    }

    try {
      const res = await fetch("/api/merchant-settings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-store-secret": cleanSecret,
        },
        body: JSON.stringify({
          storeSecret: cleanSecret,
          storeName: cleanName,
        }),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        setFeedback({
          type: "err",
          text: errData.error || "تم حفظ المتجر محلياً لكن تعذر مزامنته مع الخادم.",
        });
      } else {
        setFeedback({ type: "ok", text: "تم حفظ المتجر وتفعيل مفتاح الربط بنجاح." });
      }

      onStoreSaved?.(cleanName, cleanSecret);
      await fetchSubscriptionState();
    } catch {
      onStoreSaved?.(cleanName, cleanSecret);
      setFeedback({ type: "ok", text: "تم حفظ اسم المتجر ومفتاح الربط محلياً." });
    } finally {
      setSavingStore(false);
    }
  }

  function handleBack() {
    if (onBackToDashboard) onBackToDashboard();
    else onBackToPlatform?.();
  }

  function handleCheckoutClick() {
    setFeedback(null);
    if (onOpenOnlineCheckout) {
      onOpenOnlineCheckout(selectedPlan.id);
      return;
    }
    if (onOpenProofModal) {
      onOpenProofModal(selectedPlan.id);
      return;
    }
    setProofModalOpen(true);
  }

  async function handleSubmitProof(e: React.FormEvent) {
    e.preventDefault();
    if (!activeSecret) {
      setFeedback({ type: "err", text: "أدخل أو ولّد مفتاح الربط أولاً." });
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
      formData.append("storeSecret", activeSecret);
      formData.append("planId", selectedPlan.id);
      formData.append("paymentMethod", "CCP");
      if (paymentReference.trim()) formData.append("paymentReference", paymentReference.trim());
      if (senderName.trim()) formData.append("senderName", senderName.trim());
      if (notes.trim()) formData.append("notes", notes.trim());
      if (proofFile) formData.append("file", proofFile);

      const res = await fetch("/api/subscription/proof", {
        method: "POST",
        headers: { "x-store-secret": activeSecret },
        body: formData,
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "تعذر رفع الوصل." });
        return;
      }

      setFeedback({ type: "ok", text: data.message || "تم رفع الوصل وهو قيد المراجعة." });
      setLiveStatus("PENDING_REVIEW");
      setProofFile(null);
      setPaymentReference("");
      setProofModalOpen(false);
      await fetchSubscriptionState();
      onSubmitted?.();
    } catch {
      setFeedback({ type: "err", text: "تعذر الاتصال أثناء رفع الوصل." });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      dir="rtl"
      className="mx-auto w-full max-w-3xl rounded-2xl border border-slate-800/90 bg-[#0d1118] text-slate-100"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-800/90 px-6 py-4">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-extrabold text-white sm:text-base">إدارة المتجر</h2>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statusMeta.badge}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
            {statusMeta.label} • {liveRemainingDays}ي
          </span>
        </div>

        {(onBackToDashboard || onBackToPlatform) && (
          <button
            type="button"
            onClick={handleBack}
            className="rounded-lg border border-slate-800 bg-[#131822] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            رجوع
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-slate-800/90 px-6">
        <button
          type="button"
          onClick={() => {
            setTab("store");
            setFeedback(null);
          }}
          className={`relative px-4 py-3 text-xs font-bold transition ${
            tab === "store" ? "text-white" : "text-slate-400 hover:text-slate-200"
          }`}
        >
          المتجر
          {tab === "store" && (
            <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-t bg-emerald-400" />
          )}
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("billing");
            setFeedback(null);
          }}
          className={`relative px-4 py-3 text-xs font-bold transition ${
            tab === "billing" ? "text-white" : "text-slate-400 hover:text-slate-200"
          }`}
        >
          الاشتراك
          {tab === "billing" && (
            <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-t bg-emerald-400" />
          )}
        </button>
      </div>

      {feedback && (
        <div
          className={`mx-6 mt-5 rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            feedback.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Store Tab */}
      {tab === "store" && (
        <form onSubmit={(e) => void handleSaveStore(e)} className="space-y-5 p-6">
          {/* 3-Step Onboarding Strip */}
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-800/80 bg-[#090c12] p-3 text-[11px]">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 font-bold text-emerald-300">
                1
              </span>
              <span className="truncate font-semibold text-white">تسمية المتجر</span>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-bold ${
                  isStoreReady
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                2
              </span>
              <span className="truncate font-semibold text-slate-300">ربط فوري</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-800 font-bold text-slate-400">
                3
              </span>
              <span className="truncate font-semibold text-slate-300">تأكيد وشحن</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">اسم المتجر</label>
              <input
                type="text"
                value={storeTitle}
                onChange={(e) => setStoreTitle(e.target.value)}
                placeholder="مثال: ديزاد شوب"
                className="w-full rounded-xl border border-slate-800 bg-[#090c12] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">مفتاح الربط</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={secretInput}
                  onChange={(e) => setSecretInput(e.target.value)}
                  placeholder="أدخل المفتاح أو اضغط توليد"
                  className="w-full rounded-xl border border-slate-800 bg-[#090c12] px-3.5 py-2.5 font-mono text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setSecretInput(generateStoreSecret())}
                  className="shrink-0 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                >
                  توليد
                </button>
                <button
                  type="button"
                  onClick={() => void copyText(secretInput, "secret")}
                  className="shrink-0 rounded-xl border border-slate-800 bg-[#131822] px-3 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                >
                  {copied === "secret" ? "تم ✓" : "نسخ"}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/90 pt-4">
            <span className="text-xs text-slate-400">
              0٪ عمولة على المبيعات • تجربة 7 أيام مجانية تلقائياً.
            </span>
            <button
              type="submit"
              disabled={savingStore}
              className="rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
            >
              {savingStore ? "جاري الحفظ..." : "حفظ المتجر"}
            </button>
          </div>
        </form>
      )}

      {/* Billing Tab */}
      {tab === "billing" && (
        <div className="space-y-5 p-6">
          <div className="rounded-xl border border-slate-800/90 bg-[#090c12] p-4">
            <div className="mb-2 flex items-center justify-between text-xs text-slate-300">
              <span>
                {livePlanId} • ينتهي {liveExpiresLabel}
              </span>
              <span className="font-mono font-bold text-slate-200">{progressPercent}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full transition-all ${statusMeta.bar}`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200">الباقات</span>
              {savingsDzd > 0 && (
                <span className="text-[11px] font-semibold text-emerald-400">
                  وفر {formatDzd(savingsDzd)}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {livePlans.map((plan) => {
                const active = plan.id === selectedPlan.id;
                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => setSelectedPlanId(plan.id)}
                    className={`rounded-xl border p-3.5 text-right transition ${
                      active
                        ? "border-emerald-500/80 bg-emerald-500/10"
                        : "border-slate-800 bg-[#090c12] hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-white">{plan.title}</span>
                      {plan.badge && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                          {plan.badge}
                        </span>
                      )}
                    </div>
                    <div className="mt-3 text-base font-black text-white">
                      {plan.priceDzd.toLocaleString("ar-DZ")}{" "}
                      <span className="text-[11px] font-normal text-slate-400">دج</span>
                    </div>
                    {plan.limits && (
                      <p className="mt-2 line-clamp-2 text-[10px] leading-relaxed text-slate-400">
                        {plan.limits}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800/90 bg-[#090c12] p-4 sm:grid-cols-3">
            <div>
              <div className="text-[11px] text-slate-400">المستفيد</div>
              <div className="mt-1 text-xs font-bold text-white">{liveFullName}</div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">CCP</div>
                <div dir="ltr" className="mt-1 truncate text-right font-mono text-xs text-slate-200">
                  {liveCcp}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void copyText(liveCcp, "ccp")}
                className="rounded-lg border border-slate-800 bg-[#131822] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-800"
              >
                {copied === "ccp" ? "تم ✓" : "نسخ"}
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">RIP</div>
                <div dir="ltr" className="mt-1 truncate text-right font-mono text-xs text-slate-200">
                  {liveRip}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void copyText(liveRip, "rip")}
                className="rounded-lg border border-slate-800 bg-[#131822] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-800"
              >
                {copied === "rip" ? "تم ✓" : "نسخ"}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-800/90 pt-4">
            <button
              type="button"
              onClick={handleCheckoutClick}
              className="rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              دفع إلكتروني ({formatDzd(selectedPlan.priceDzd)})
            </button>
          </div>
        </div>
      )}

      {/* Proof Modal */}
      {proofModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={(e) => void handleSubmitProof(e)}
            className="w-full max-w-md space-y-3.5 rounded-2xl border border-slate-800 bg-[#0d1118] p-5 text-slate-100"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="text-sm font-bold text-white">
                رفع وصل • {formatDzd(selectedPlan.priceDzd)}
              </div>
              <button
                type="button"
                onClick={() => setProofModalOpen(false)}
                className="rounded-lg border border-slate-800 px-2 py-1 text-xs text-slate-300"
              >
                ✕
              </button>
            </div>

            <input
              type="text"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="الاسم واللقب"
              className="w-full rounded-xl border border-slate-800 bg-[#090c12] px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
            <input
              type="text"
              value={paymentReference}
              onChange={(e) => setPaymentReference(e.target.value)}
              placeholder="رقم العملية"
              className="w-full rounded-xl border border-slate-800 bg-[#090c12] px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
              className="w-full rounded-xl border border-slate-800 bg-[#090c12] px-3 py-2 text-xs text-slate-300"
            />
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظات (اختياري)"
              className="w-full rounded-xl border border-slate-800 bg-[#090c12] px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
            />

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setProofModalOpen(false)}
                className="rounded-xl border border-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-300"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 disabled:opacity-60"
              >
                {submitting ? "جاري الإرسال..." : "إرسال"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}