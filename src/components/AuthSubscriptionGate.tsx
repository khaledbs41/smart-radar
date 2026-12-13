"use client";

import React, { useState } from "react";

export type MerchantSession = {
  id: string;
  storeSecret: string;
  storeName: string;
  email: string | null;
  phone: string | null;
  subscriptionStatus: string;
};

type AuthSubscriptionGateProps = {
  initialMerchant?: MerchantSession | null;
  onAuthenticated: (merchant: MerchantSession) => void;
};

type TabMode = "LOGIN" | "REGISTER" | "FORGOT" | "ACTIVATE";

export default function AuthSubscriptionGate({
  initialMerchant = null,
  onAuthenticated,
}: AuthSubscriptionGateProps) {
  const [tab, setTab] = useState<TabMode>(
    initialMerchant && initialMerchant.subscriptionStatus !== "ACTIVE"
      ? "ACTIVATE"
      : "LOGIN"
  );
  const [merchant, setMerchant] = useState<MerchantSession | null>(
    initialMerchant
  );

  // حقول تسجيل الدخول / إنشاء الحساب
  const [storeName, setStoreName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");

  // حقول استعادة كلمة السر
  const [resetIdentifier, setResetIdentifier] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetStepSent, setResetStepSent] = useState(false);

  // حقل تفعيل الاشتراك
  const [activationCode, setActivationCode] = useState("");

  // رسائل الحالة والتحميل
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  function saveAndProceed(m: MerchantSession) {
    setMerchant(m);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(
        "smart_radar_merchant_session",
        JSON.stringify(m)
      );
    }
    if (m.subscriptionStatus === "ACTIVE") {
      onAuthenticated(m);
    } else {
      setTab("ACTIVATE");
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json();
      if (!res.ok || !data.merchant) {
        setErrorMsg(data.error || "فشل تسجيل الدخول");
        return;
      }
      setSuccessMsg("تم تسجيل الدخول بنجاح");
      saveAndProceed(data.merchant as MerchantSession);
    } catch {
      setErrorMsg("تعذر الاتصال بالخادم أثناء تسجيل الدخول");
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeName, identifier, password }),
      });
      const data = await res.json();
      if (!res.ok || !data.merchant) {
        setErrorMsg(data.error || "تعذر إنشاء الحساب");
        return;
      }
      setSuccessMsg(
        "تم إنشاء الحساب وتوليد مفتاح المتجر بنجاح. فعّل اشتراكك الآن لفتح المنصة."
      );
      saveAndProceed(data.merchant as MerchantSession);
    } catch {
      setErrorMsg("تعذر الاتصال بالخادم أثناء إنشاء الحساب");
    } finally {
      setLoading(false);
    }
  }

  async function handleSendResetCode(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: resetIdentifier }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "تعذر إرسال رمز الاستعادة");
        return;
      }
      setResetStepSent(true);
      if (data.devResetCode) {
        setResetCode(String(data.devResetCode));
      }
      setSuccessMsg(
        data.devResetCode
          ? `تم توليد رمز الاستعادة: ${data.devResetCode} (صالح 15 دقيقة)`
          : data.message || "تم إرسال رمز الاستعادة"
      );
    } catch {
      setErrorMsg("تعذر الاتصال بالخادم أثناء طلب الاستعادة");
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: resetIdentifier,
          code: resetCode,
          newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "تعذر تحديث كلمة السر");
        return;
      }
      setSuccessMsg("تم تحديث كلمة السر بنجاح. يمكنك الآن تسجيل الدخول.");
      setPassword("");
      setTab("LOGIN");
    } catch {
      setErrorMsg("تعذر الاتصال بالخادم أثناء تحديث كلمة السر");
    } finally {
      setLoading(false);
    }
  }

  async function handleActivateSubscription(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const activeSecret = merchant?.storeSecret || "";
    if (!activeSecret) {
      setErrorMsg("يرجى تسجيل الدخول أو إنشاء حساب أولاً لتحديد المتجر");
      setTab("LOGIN");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/subscription/activate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-store-secret": activeSecret,
        },
        body: JSON.stringify({
          storeSecret: activeSecret,
          activationCode,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.merchant) {
        setErrorMsg(data.error || "تعذر تفعيل الاشتراك");
        return;
      }
      setSuccessMsg("تم تفعيل اشتراكك بنجاح! جاري فتح المنصة...");
      saveAndProceed(data.merchant as MerchantSession);
    } catch {
      setErrorMsg("تعذر الاتصال بالخادم أثناء تفعيل الاشتراك");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl space-y-5">
        <div className="text-center space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            بوابة التاجر الذكية
          </p>
          <h1 className="text-2xl font-bold text-white">
            إدارة الطلبات، شركات التوصيل والزبائن
          </h1>
          <p className="text-sm text-slate-400">
            سجّل حسابك أو ادخل ثم فعّل اشتراكك للبدء الفوري بربط متجرك
          </p>
        </div>

        <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-slate-950 p-1.5 border border-slate-800 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setSuccessMsg(null);
              setTab("LOGIN");
            }}
            className={`py-2 px-2 rounded-lg transition ${
              tab === "LOGIN"
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-300 hover:bg-slate-800"
            }`}
          >
            تسجيل الدخول
          </button>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setSuccessMsg(null);
              setTab("REGISTER");
            }}
            className={`py-2 px-2 rounded-lg transition ${
              tab === "REGISTER"
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-300 hover:bg-slate-800"
            }`}
          >
            إنشاء حساب
          </button>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setSuccessMsg(null);
              setTab("FORGOT");
            }}
            className={`py-2 px-2 rounded-lg transition ${
              tab === "FORGOT"
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-300 hover:bg-slate-800"
            }`}
          >
            استعادة كلمة السر
          </button>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setSuccessMsg(null);
              setTab("ACTIVATE");
            }}
            className={`py-2 px-2 rounded-lg transition ${
              tab === "ACTIVATE"
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-300 hover:bg-slate-800"
            }`}
          >
            تفعيل الاشتراك
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
            {successMsg}
          </div>
        )}

        {tab === "LOGIN" && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                البريد الإلكتروني أو رقم الهاتف
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="example@email.com أو 0550123456"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                كلمة السر
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 py-2.5 text-sm font-bold text-slate-950 transition"
            >
              {loading ? "جاري الدخول..." : "دخول إلى الحساب"}
            </button>
          </form>
        )}

        {tab === "REGISTER" && (
          <form onSubmit={handleRegister} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                اسم المتجر
              </label>
              <input
                type="text"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="مثال: متجر النور DZ"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                البريد الإلكتروني أو رقم الهاتف
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="example@email.com أو 0550123456"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                كلمة السر (6 أحرف فأكثر)
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 py-2.5 text-sm font-bold text-slate-950 transition"
            >
              {loading ? "جاري إنشاء الحساب..." : "إنشاء حساب وتوليد مفتاح المتجر"}
            </button>
          </form>
        )}

        {tab === "FORGOT" && (
          <div className="space-y-4">
            <form onSubmit={handleSendResetCode} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  البريد الإلكتروني أو رقم الهاتف المسجل
                </label>
                <input
                  type="text"
                  required
                  value={resetIdentifier}
                  onChange={(e) => setResetIdentifier(e.target.value)}
                  placeholder="example@email.com أو 0550123456"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 py-2.5 text-sm font-semibold text-white transition"
              >
                {loading ? "جاري الإرسال..." : "إرسال رمز الاستعادة"}
              </button>
            </form>

            {resetStepSent && (
              <form
                onSubmit={handleResetPassword}
                className="space-y-3 border-t border-slate-800 pt-4"
              >
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    رمز الاستعادة (6 أرقام)
                  </label>
                  <input
                    type="text"
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    placeholder="123456"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    كلمة السر الجديدة
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 py-2.5 text-sm font-bold text-slate-950 transition"
                >
                  {loading ? "جاري التحديث..." : "حفظ كلمة السر الجديدة"}
                </button>
              </form>
            )}
          </div>
        )}

        {tab === "ACTIVATE" && (
          <form onSubmit={handleActivateSubscription} className="space-y-4">
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">المتجر:</span>
                <span className="font-semibold text-white">
                  {merchant?.storeName || "غير محدد"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">حالة الاشتراك:</span>
                <span className="font-bold text-amber-400">
                  {merchant?.subscriptionStatus || "PENDING"}
                </span>
              </div>
              {merchant?.storeSecret && (
                <div className="pt-1">
                  <span className="text-slate-400 block mb-1">
                    مفتاح المتجر (Store Secret):
                  </span>
                  <code className="block rounded bg-slate-900 px-2.5 py-1.5 text-[11px] text-emerald-300 break-all">
                    {merchant.storeSecret}
                  </code>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                رمز تفعيل الاشتراك (إن كان مفعّلاً في الخادم)
              </label>
              <input
                type="text"
                value={activationCode}
                onChange={(e) => setActivationCode(e.target.value)}
                placeholder="اتركه فارغاً إذا لم يتم تحديد رمز في البيئة"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 py-2.5 text-sm font-bold text-slate-950 transition"
            >
              {loading ? "جاري تفعيل الاشتراك..." : "تفعيل الاشتراك وفتح المنصة"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}