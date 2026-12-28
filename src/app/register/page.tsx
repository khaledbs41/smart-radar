"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";

type MerchantInfo = {
  id: string;
  storeSecret: string;
  storeName: string | null;
  email: string | null;
  phone: string | null;
  subscriptionStatus: string;
  planName?: string;
  trialEndsAt?: string | null;
};

export default function RegisterAndSubscriptionPage() {
  const [storeName, setStoreName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [loadingRegister, setLoadingRegister] = useState(false);

  const [merchant, setMerchant] = useState<MerchantInfo | null>(null);
  const [activationCode, setActivationCode] = useState("");
  const [loadingActivate, setLoadingActivate] = useState(false);

  const [message, setMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setMessage(null);
    setLoadingRegister(true);

    try {
      const normalizedStoreName = storeName.trim();
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeName: normalizedStoreName || null,
          identifier,
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.merchant) {
        throw new Error(data?.error || "تعذر إنشاء الحساب");
      }

      setMerchant(data.merchant);
      if (data.merchant.storeSecret) {
        localStorage.setItem(
          "smart_radar_store_secret",
          data.merchant.storeSecret
        );
      }
      setMessage(
        "تم إنشاء الحساب وتفعيل التجربة المجانية لمدة 7 أيام بنجاح."
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذر إنشاء الحساب حالياً"
      );
    } finally {
      setLoadingRegister(false);
    }
  }

  async function handleActivate(e: FormEvent) {
    e.preventDefault();
    if (!merchant?.storeSecret) return;
    setErrorMsg(null);
    setMessage(null);
    setLoadingActivate(true);

    try {
      const res = await fetch("/api/subscription/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeSecret: merchant.storeSecret,
          activationCode,
          planName: "PRO",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.merchant) {
        throw new Error(data?.error || "تعذر تفعيل الاشتراك");
      }

      setMerchant(data.merchant);
      setMessage("تم تفعيل الاشتراك بنجاح.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذر تفعيل الاشتراك حالياً"
      );
    } finally {
      setLoadingActivate(false);
    }
  }

  const displayStoreName = merchant?.storeName?.trim() || "غير محدد بعد";

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100"
    >
      <div className="mx-auto max-w-xl space-y-6 rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-xl font-bold text-white">
              حساب المتجر وتجربة 7 أيام مجانية
            </h1>
            <p className="text-xs text-slate-400">
              افتح حسابك أولاً، ويمكنك إضافة أو تعديل اسم المتجر لاحقاً
            </p>
          </div>
          <Link
            href="/"
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            العودة للوحة
          </Link>
        </div>

        <form onSubmit={handleRegister} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm text-slate-300">
              اسم المتجر (اختياري)
            </label>
            <input
              type="text"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              placeholder="اكتب اسم متجرك الفعلي إن أردت"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm text-slate-300">
              البريد الإلكتروني أو رقم الهاتف
            </label>
            <input
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="البريد الإلكتروني أو رقم الهاتف"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm text-slate-300">
              كلمة المرور (6 أحرف على الأقل)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500"
            />
          </div>

          <button
            type="submit"
            disabled={loadingRegister}
            className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {loadingRegister
              ? "جاري إنشاء الحساب..."
              : "إنشاء الحساب وبدء التجربة"}
          </button>
        </form>

        {merchant ? (
          <form
            onSubmit={handleActivate}
            className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4"
          >
            <div className="text-sm font-semibold text-emerald-400">
              المتجر: {displayStoreName} — الحالة: {merchant.subscriptionStatus}
            </div>
            <div className="text-xs text-slate-400">
              مفتاح المتجر:{" "}
              <span className="font-mono text-slate-200">
                {merchant.storeSecret}
              </span>
            </div>
            <input
              type="text"
              value={activationCode}
              onChange={(e) => setActivationCode(e.target.value)}
              placeholder="رمز التفعيل (إن وجد)"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={loadingActivate}
              className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {loadingActivate ? "جاري التفعيل..." : "تفعيل الاشتراك"}
            </button>
          </form>
        ) : null}

        {message ? (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/50 p-3 text-sm text-emerald-300">
            {message}
          </div>
        ) : null}

        {errorMsg ? (
          <div className="rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-sm text-red-300">
            {errorMsg}
          </div>
        ) : null}
      </div>
    </main>
  );
}