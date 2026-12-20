"use client";

import { useState, useEffect, useCallback } from "react";
import {
  PlatformPricingSettings,
  DEFAULT_PLATFORM_SETTINGS,
  type SubscriptionPlanId,
} from "@/lib/subscription";

const INITIAL_PAYMENT_DEFAULTS = {
  ccpName: "خالد بوصييود",
  ccpAccount: "10838498 clé 64",
  ripNumber: "00799999001083849882",
};

function toFinitePrice(value: unknown, fallback: number): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : fallback;
}

function normalizeSettings(raw: unknown): PlatformPricingSettings {
  const record =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const plansRaw =
    record.plans && typeof record.plans === "object" && !Array.isArray(record.plans)
      ? (record.plans as Record<string, unknown>)
      : {};

  const plans: Record<SubscriptionPlanId, number> = {
    "1M": toFinitePrice(plansRaw["1M"] ?? plansRaw.monthly30, DEFAULT_PLATFORM_SETTINGS.plans["1M"]),
    "3M": toFinitePrice(plansRaw["3M"] ?? plansRaw.quarterly90, DEFAULT_PLATFORM_SETTINGS.plans["3M"]),
    "6M": toFinitePrice(plansRaw["6M"] ?? plansRaw.semiAnnual180, DEFAULT_PLATFORM_SETTINGS.plans["6M"]),
    "1Y": toFinitePrice(plansRaw["1Y"] ?? plansRaw.annual365, DEFAULT_PLATFORM_SETTINGS.plans["1Y"]),
  };

  const ccpName =
    typeof record.ccpName === "string" && record.ccpName.trim()
      ? record.ccpName.trim()
      : typeof record.accountHolder === "string" && record.accountHolder.trim()
        ? record.accountHolder.trim()
        : INITIAL_PAYMENT_DEFAULTS.ccpName;

  const ccpAccount =
    typeof record.ccpAccount === "string" && record.ccpAccount.trim()
      ? record.ccpAccount.trim()
      : INITIAL_PAYMENT_DEFAULTS.ccpAccount;

  const ripNumber =
    typeof record.ripNumber === "string" && record.ripNumber.trim()
      ? record.ripNumber.trim()
      : typeof record.rip === "string" && record.rip.trim()
        ? record.rip.trim()
        : INITIAL_PAYMENT_DEFAULTS.ripNumber;

  return {
    plans,
    ccpName,
    ccpAccount,
    ripNumber,
  };
}

export default function AdminPricingPage() {
  const [adminKey, setAdminKey] = useState("");
  const [settings, setSettings] = useState<PlatformPricingSettings>(() =>
    normalizeSettings({
      ...DEFAULT_PLATFORM_SETTINGS,
      ...INITIAL_PAYMENT_DEFAULTS,
    })
  );
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadSettings = useCallback(async (key?: string) => {
    try {
      const headers: Record<string, string> = {};
      if (key && key.trim()) {
        headers["x-admin-secret"] = key.trim();
      }
      const res = await fetch("/api/admin/settings", {
        cache: "no-store",
        headers,
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      const source = data?.settings ?? data?.data ?? data;
      if (source) {
        setSettings(normalizeSettings(source));
      }
    } catch {
      // يُترك على الإعدادات الحالية في حال تعذر الجلب
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    const trimmedKey = adminKey.trim();
    const payload: PlatformPricingSettings = {
      plans: {
        "1M": toFinitePrice(settings.plans["1M"], DEFAULT_PLATFORM_SETTINGS.plans["1M"]),
        "3M": toFinitePrice(settings.plans["3M"], DEFAULT_PLATFORM_SETTINGS.plans["3M"]),
        "6M": toFinitePrice(settings.plans["6M"], DEFAULT_PLATFORM_SETTINGS.plans["6M"]),
        "1Y": toFinitePrice(settings.plans["1Y"], DEFAULT_PLATFORM_SETTINGS.plans["1Y"]),
      },
      ccpName: settings.ccpName.trim() || INITIAL_PAYMENT_DEFAULTS.ccpName,
      ccpAccount: settings.ccpAccount.trim() || INITIAL_PAYMENT_DEFAULTS.ccpAccount,
      ripNumber: settings.ripNumber.trim() || INITIAL_PAYMENT_DEFAULTS.ripNumber,
    };

    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-secret": trimmedKey,
        },
        body: JSON.stringify({
          adminKey: trimmedKey,
          ...payload,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({
          type: "error",
          text: typeof data?.error === "string" ? data.error : "فشل الحفظ",
        });
      } else {
        const saved = data?.settings ?? data?.data ?? payload;
        setSettings(normalizeSettings(saved));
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
                  min={0}
                  required
                  value={settings.plans["1M"]}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      plans: {
                        ...prev.plans,
                        "1M": toFinitePrice(e.target.value, prev.plans["1M"]),
                      },
                    }))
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
                  min={0}
                  required
                  value={settings.plans["3M"]}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      plans: {
                        ...prev.plans,
                        "3M": toFinitePrice(e.target.value, prev.plans["3M"]),
                      },
                    }))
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
                  min={0}
                  required
                  value={settings.plans["6M"]}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      plans: {
                        ...prev.plans,
                        "6M": toFinitePrice(e.target.value, prev.plans["6M"]),
                      },
                    }))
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
                  min={0}
                  required
                  value={settings.plans["1Y"]}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      plans: {
                        ...prev.plans,
                        "1Y": toFinitePrice(e.target.value, prev.plans["1Y"]),
                      },
                    }))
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
                  setSettings((prev) => ({ ...prev, ccpName: e.target.value }))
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
                  setSettings((prev) => ({ ...prev, ccpAccount: e.target.value }))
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
                  setSettings((prev) => ({ ...prev, ripNumber: e.target.value }))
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