"use client";

import React, { useState } from "react";

export default function RegisterAndSubscriptionPage() {
  const [storeName, setStoreName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [storeSecret, setStoreSecret] = useState("");
  const [planCode, setPlanCode] = useState("PRO");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage("");
    setErrorMsg("");

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeName, email, phone, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "فشل إنشاء الحساب");
      } else {
        if (data.storeSecret || data.merchant?.storeSecret) {
          setStoreSecret(data.storeSecret || data.merchant.storeSecret);
        }
        setMessage("تم إنشاء الحساب بنجاح.");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "حدث خطأ أثناء التسجيل");
    } finally {
      setLoading(false);
    }
  }

  async function handleActivateSubscription(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage("");
    setErrorMsg("");

    try {
      const res = await fetch("/api/subscription/activate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(storeSecret ? { "x-store-secret": storeSecret } : {}),
        },
        body: JSON.stringify({
          storeSecret,
          email,
          plan: planCode,
          planName: planCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "فشل تفعيل الاشتراك");
      } else {
        setMessage("تم تفعيل الاشتراك بنجاح.");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "حدث خطأ أثناء تفعيل الاشتراك");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-8 p-6" dir="rtl">
      <section className="space-y-4 rounded-xl border p-6">
        <h1 className="text-2xl font-bold">تسجيل حساب متجر جديد</h1>
        <form onSubmit={handleRegister} className="space-y-4">
          <input
            type="text"
            placeholder="اسم المتجر"
            value={storeName}
            onChange={(e) => setStoreName(e.target.value)}
            className="w-full rounded border p-2.5"
            required
          />
          <input
            type="email"
            placeholder="البريد الإلكتروني"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded border p-2.5"
            required
          />
          <input
            type="text"
            placeholder="رقم الهاتف"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full rounded border p-2.5"
          />
          <input
            type="password"
            placeholder="كلمة المرور"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded border p-2.5"
            required
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded bg-blue-600 px-5 py-2.5 font-semibold text-white disabled:opacity-50"
          >
            {loading ? "جاري التنفيذ..." : "إنشاء الحساب"}
          </button>
        </form>
      </section>

      <section className="space-y-4 rounded-xl border p-6">
        <h2 className="text-xl font-bold">تفعيل الاشتراك</h2>
        <form onSubmit={handleActivateSubscription} className="space-y-4">
          <input
            type="text"
            placeholder="مفتاح المتجر (Store Secret)"
            value={storeSecret}
            onChange={(e) => setStoreSecret(e.target.value)}
            className="w-full rounded border p-2.5"
            required
          />
          <select
            value={planCode}
            onChange={(e) => setPlanCode(e.target.value)}
            className="w-full rounded border p-2.5"
          >
            <option value="STARTER">STARTER</option>
            <option value="PRO">PRO</option>
            <option value="BUSINESS">BUSINESS</option>
          </select>
          <button
            type="submit"
            disabled={loading}
            className="rounded bg-emerald-600 px-5 py-2.5 font-semibold text-white disabled:opacity-50"
          >
            {loading ? "جاري التفعيل..." : "تفعيل الاشتراك"}
          </button>
        </form>
      </section>

      {message ? (
        <div className="rounded border border-emerald-500 bg-emerald-50 p-3 text-emerald-800">
          {message}
        </div>
      ) : null}

      {errorMsg ? (
        <div className="rounded border border-red-500 bg-red-50 p-3 text-red-800">
          {errorMsg}
        </div>
      ) : null}
    </main>
  );
}