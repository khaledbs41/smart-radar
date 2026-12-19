"use client";

import { useState, useEffect } from "react";
import {
  PlatformPricingSettings,
  DEFAULT_PLATFORM_SETTINGS,
} from "@/lib/subscription";

export default function AdminPricingPage() {
  const [adminKey, setAdminKey] = useState("");
  const [settings, setSettings] = useState<PlatformPricingSettings>(
    DEFAULT_PLATFORM_SETTINGS
  );
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    fetch("/api/admin/settings")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.settings) {
          setSettings(data.settings);
        }
      })
      .catch(() => {
        // يُترك على الإعدادات الافتراضية في حال عدم توفر مفتاح مسبقاً
      });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-secret": adminKey,
        },
        body: JSON.stringify({
          adminKey,
          ...settings,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "error", text: data.error || "فشل الحفظ" });
      } else {
        if (data.settings) {
          setSettings(data.settings);
        }
        setMessage({
          type: "success",
          text: "تم حفظ الأسعار وبيانات الدفع بنجاح! التغييرات سارية الآن للتجار.",
        });
      }
    } catch {
      setMessage({ type: "error", text: "تعذر الاتصال بالخادم" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen bg-slate-950 text-slate-100 p-6 flex items-center justify-center"
      dir="rtl"
    >
      <div className="max-w-xl w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <h1 className="text-2xl font-bold text-indigo-400 mb-2">
          لوحة تحكم الأدمن — الأسعار والدفع
        </h1>
        <p className="text-sm text-slate-400 mb-6">
          هذه الصفحة خاصة بمدير المنصة فقط. التعديلات هنا تنعكس فوراً في صفحة اشتراكات التجار.
        </p>

        {message && (
          <div
            className={`p-3 rounded-lg mb-4 text-sm font-medium ${
              message.type === "success"
                ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-400"
                : "bg-rose-500/10 border border-rose-500/30 text-rose-400"
            }`}
          >
            {message.text}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-6">
          <div className="bg-slate-950 p-4 rounded-xl border border-amber-500/30">
            <label className="block text-sm font-semibold text-amber-400 mb-2">
              مفتاح الأدمن السري (مطلوب للحفظ)
            </label>
            <input
              type="password"
              required
              value={adminKey}
              onChange={(e) => setAdminKey(e.target.value)}
              placeholder="أدخل مفتاح الأدمن الخاص بك..."
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-slate-200 border-b border-slate-800 pb-2">
              أسعار الباقات (بالدينار الجزائري DZD)
            </h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  باقة شهر واحد (30 يوم)
                </label>
                <input
                  type="number"
                  required
                  value={settings.plans["1M"]}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      plans: { ...settings.plans, "1M": Number(e.target.value) },
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  باقة 3 أشهر (90 يوم)
                </label>
                <input
                  type="number"
                  required
                  value={settings.plans["3M"]}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      plans: { ...settings.plans, "3M": Number(e.target.value) },
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  باقة 6 أشهر (180 يوم)
                </label>
                <input
                  type="number"
                  required
                  value={settings.plans["6M"]}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      plans: { ...settings.plans, "6M": Number(e.target.value) },
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  باقة سنة كاملة (365 يوم)
                </label>
                <input
                  type="number"
                  required
                  value={settings.plans["1Y"]}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      plans: { ...settings.plans, "1Y": Number(e.target.value) },
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-slate-200 border-b border-slate-800 pb-2">
              بيانات الدفع البريدي (CCP / RIP)
            </h2>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                الاسم واللقب لصاحب الحساب
              </label>
              <input
                type="text"
                required
                value={settings.ccpName}
                onChange={(e) =>
                  setSettings({ ...settings, ccpName: e.target.value })
                }
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                رقم الحساب البريدي (CCP + المفتاح)
              </label>
              <input
                type="text"
                required
                value={settings.ccpAccount}
                onChange={(e) =>
                  setSettings({ ...settings, ccpAccount: e.target.value })
                }
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                dir="ltr"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                رقم الـ RIP (بريدي موب)
              </label>
              <input
                type="text"
                required
                value={settings.ripNumber}
                onChange={(e) =>
                  setSettings({ ...settings, ripNumber: e.target.value })
                }
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                dir="ltr"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-3 rounded-xl transition disabled:opacity-50"
          >
            {loading ? "جاري الحفظ..." : "حفظ التعديلات"}
          </button>
        </form>
      </div>
    </div>
  );
}