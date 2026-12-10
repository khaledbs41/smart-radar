"use client";

import React, { useEffect, useState } from "react";

export type CarrierConfigItem = {
  id?: string;
  carrierId?: string;
  carrierName?: string;
  name: string;
  enabled?: boolean;
  active: boolean;
  defaultFeeDzd: number;
  apiKey?: string;
  apiSecret?: string;
  token?: string;
  [key: string]: unknown;
};

export type BlacklistEntry = string;

export type MerchantSettingsData = {
  merchantId?: string;
  storeName?: string;
  whatsappEnabled?: boolean;
  whatsappPhoneId?: string;
  whatsappAccessToken?: string;
  whatsappTemplate?: string;
  carrierConfigs: CarrierConfigItem[];
  returnShipFeeDzd: number;
  blacklist: string[];
};

export type MerchantSettings = MerchantSettingsData;

export interface MerchantSettingsPanelProps {
  lang?: string;
  initialSecret?: string;
  onConnected?: (secret: string, settings: MerchantSettingsData) => void;
  onSaved?: (settings: MerchantSettingsData) => void;
}

type MerchantSettingsProps = {
  storeSecret?: string;
  initialData?: Partial<MerchantSettingsData> | null;
  onSaved?: (data: MerchantSettingsData) => void;
};

const DEFAULT_WHATSAPP_TEMPLATE = "cod_no_answer_ar";

function normalizeCarrierConfigs(raw: unknown): CarrierConfigItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === "object")
    )
    .map((item) => {
      const name = String(
        item.name ?? item.carrierName ?? item.carrierId ?? item.id ?? ""
      ).trim();
      const active =
        typeof item.active === "boolean"
          ? item.active
          : typeof item.enabled === "boolean"
            ? item.enabled
            : true;
      const rawFee = Number(item.defaultFeeDzd ?? 0);
      const defaultFeeDzd = Number.isNaN(rawFee) ? 0 : rawFee;

      return {
        ...item,
        name,
        active,
        enabled: active,
        defaultFeeDzd,
      };
    })
    .filter((item) => item.name.length > 0);
}

function normalizeBlacklist(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (typeof entry === "string") return entry.trim();
      if (entry && typeof entry === "object") {
        const rec = entry as Record<string, unknown>;
        return String(rec.phone ?? rec.customerPhone ?? "").trim();
      }
      return "";
    })
    .filter((val) => val.length > 0);
}

function buildDraft(
  source?: Partial<MerchantSettingsData> | null,
  fallbackSecret?: string
): MerchantSettingsData {
  const enabled = Boolean(source?.whatsappEnabled);
  const rawTemplate = String(source?.whatsappTemplate ?? "").trim();
  const resolvedTemplate =
    enabled && !rawTemplate
      ? DEFAULT_WHATSAPP_TEMPLATE
      : rawTemplate || DEFAULT_WHATSAPP_TEMPLATE;

  const rawFee = Number(source?.returnShipFeeDzd ?? 0);
  const resolvedFee = Number.isNaN(rawFee) ? 0 : rawFee;

  return {
    merchantId: String(source?.merchantId ?? fallbackSecret ?? "").trim(),
    storeName: String(source?.storeName ?? "").trim(),
    whatsappEnabled: enabled,
    whatsappPhoneId: String(source?.whatsappPhoneId ?? "").trim(),
    whatsappAccessToken: String(source?.whatsappAccessToken ?? "").trim(),
    whatsappTemplate: resolvedTemplate,
    carrierConfigs: normalizeCarrierConfigs(source?.carrierConfigs),
    returnShipFeeDzd: resolvedFee,
    blacklist: normalizeBlacklist(source?.blacklist),
  };
}

export function MerchantSettings({
  storeSecret,
  initialData,
  onSaved,
}: MerchantSettingsProps) {
  const [secretInput, setSecretInput] = useState<string>(storeSecret ?? "");
  const [draft, setDraft] = useState<MerchantSettingsData>(() =>
    buildDraft(initialData, storeSecret)
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const hasPresetSecret = Boolean((storeSecret ?? "").trim());
  const activeSecret = (
    storeSecret ||
    secretInput ||
    draft.merchantId ||
    ""
  ).trim();

  useEffect(() => {
    if (typeof storeSecret === "string" && storeSecret.trim().length > 0) {
      setSecretInput(storeSecret.trim());
    }
  }, [storeSecret]);

  useEffect(() => {
    setDraft(buildDraft(initialData, storeSecret || secretInput));
  }, [initialData, storeSecret, secretInput]);

  useEffect(() => {
    if (!activeSecret || initialData) return;

    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);

    fetch(`/api/settings?storeSecret=${encodeURIComponent(activeSecret)}`, {
      method: "GET",
      headers: {
        "x-store-secret": activeSecret,
      },
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as Record<string, unknown>;
      })
      .then((payload) => {
        if (cancelled || !payload) return;
        const rawSettings =
          (payload.settings as Partial<MerchantSettingsData> | undefined) ??
          (payload.merchant as Partial<MerchantSettingsData> | undefined) ??
          (payload as unknown as Partial<MerchantSettingsData>);
        setDraft(
          buildDraft(
            {
              ...rawSettings,
              merchantId:
                String(rawSettings?.merchantId ?? payload.merchantId ?? "") ||
                activeSecret,
            },
            activeSecret
          )
        );
      })
      .catch(() => {
        // نبقي القيم الحالية إذا لم يكن GET مفعّلاً
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeSecret, initialData]);

  function handleToggleWhatsApp(checked: boolean) {
    setStatusMessage(null);
    setErrorMessage(null);
    setDraft((prev) => ({
      ...prev,
      whatsappEnabled: checked,
      whatsappTemplate:
        checked && !String(prev.whatsappTemplate ?? "").trim()
          ? DEFAULT_WHATSAPP_TEMPLATE
          : prev.whatsappTemplate || DEFAULT_WHATSAPP_TEMPLATE,
    }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);

    const resolvedSecret = (
      storeSecret ||
      secretInput ||
      draft.merchantId ||
      ""
    ).trim();

    if (!resolvedSecret) {
      setErrorMessage("يرجى إدخال مفتاح المتجر (Store Secret) قبل الحفظ.");
      setSaving(false);
      return;
    }

    const resolvedTemplate =
      String(draft.whatsappTemplate ?? "").trim() || DEFAULT_WHATSAPP_TEMPLATE;

    const rawFee = Number(draft.returnShipFeeDzd ?? 0);
    const resolvedFee = Number.isNaN(rawFee) ? 0 : rawFee;

    const payloadToSave: MerchantSettingsData = {
      ...draft,
      merchantId: resolvedSecret,
      whatsappPhoneId: String(draft.whatsappPhoneId ?? "").trim(),
      whatsappAccessToken: String(draft.whatsappAccessToken ?? "").trim(),
      whatsappTemplate: resolvedTemplate,
      carrierConfigs: normalizeCarrierConfigs(draft.carrierConfigs),
      returnShipFeeDzd: resolvedFee,
      blacklist: normalizeBlacklist(draft.blacklist),
    };

    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-store-secret": resolvedSecret,
        },
        body: JSON.stringify({
          ...payloadToSave,
          storeSecret: resolvedSecret,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;

      if (!res.ok) {
        const msg =
          typeof data.error === "string"
            ? data.error
            : "تعذر حفظ إعدادات المتجر، حاول مرة أخرى.";
        setErrorMessage(msg);
        return;
      }

      setDraft(payloadToSave);
      setStatusMessage("تم حفظ إعدادات الواتساب بنجاح.");
      onSaved?.(payloadToSave);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "حدث خطأ أثناء حفظ الإعدادات."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSave}
      dir="rtl"
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-right shadow-sm"
    >
      <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900">
            إعدادات متابعة الطلبات عبر واتساب
          </h2>
          <p className="text-sm text-slate-600">
            متابعة الزبون تلقائياً عبر واتساب لرفع نسبة تأكيد واسترجاع الطلبات دون تعقيد.
          </p>
        </div>

        <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800">
          <input
            type="checkbox"
            checked={Boolean(draft.whatsappEnabled)}
            onChange={(e) => handleToggleWhatsApp(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
          />
          <span>إرسال رسالة واتساب تلقائية عند عدم الرد أو الإلغاء</span>
        </label>
      </div>

      {!hasPresetSecret ? (
        <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
          <label
            htmlFor="storeSecretInput"
            className="block text-xs font-semibold text-slate-800"
          >
            مفتاح المتجر (Store Secret)
          </label>
          <input
            id="storeSecretInput"
            type="password"
            value={secretInput}
            onChange={(e) => setSecretInput(e.target.value)}
            placeholder="أدخل مفتاح المتجر الخاص بمتجرك"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
          />
          <p className="text-xs text-slate-600">
            يُستخدم هذا المفتاح للتحقق من صلاحية المتجر وحفظ الإعدادات.
          </p>
        </div>
      ) : null}

      {loading ? (
        <p className="text-xs text-slate-500">جاري تحميل إعدادات المتجر...</p>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label
            htmlFor="whatsappTemplate"
            className="block text-xs font-medium text-slate-700"
          >
            اسم قالب الرسالة
          </label>
          <input
            id="whatsappTemplate"
            type="text"
            value={draft.whatsappTemplate ?? DEFAULT_WHATSAPP_TEMPLATE}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, whatsappTemplate: e.target.value }))
            }
            placeholder={DEFAULT_WHATSAPP_TEMPLATE}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        {draft.storeName ? (
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">
              المتجر
            </label>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              {draft.storeName}
            </div>
          </div>
        ) : null}
      </div>

      <details className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
        <summary className="cursor-pointer text-xs font-semibold text-slate-700">
          إعدادات متقدمة لحساب واتساب (اختياري)
        </summary>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label
              htmlFor="whatsappPhoneId"
              className="block text-xs font-medium text-slate-700"
            >
              معرّف رقم الواتساب (Phone Number ID)
            </label>
            <input
              id="whatsappPhoneId"
              type="text"
              value={draft.whatsappPhoneId ?? ""}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  whatsappPhoneId: e.target.value,
                }))
              }
              placeholder="مثال: 109876543210123"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="whatsappAccessToken"
              className="block text-xs font-medium text-slate-700"
            >
              رمز الوصول (Access Token)
            </label>
            <input
              id="whatsappAccessToken"
              type="password"
              value={draft.whatsappAccessToken ?? ""}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  whatsappAccessToken: e.target.value,
                }))
              }
              placeholder="EAAG..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>
      </details>

      {errorMessage ? (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {errorMessage}
        </p>
      ) : null}

      {statusMessage ? (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
          {statusMessage}
        </p>
      ) : null}

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
        >
          {saving ? "جاري الحفظ..." : "حفظ الإعدادات"}
        </button>
      </div>
    </form>
  );
}

export function MerchantSettingsPanel(props: MerchantSettingsPanelProps) {
  const { lang, initialSecret, onConnected, onSaved } = props;

  return (
    <div lang={lang} className="space-y-2">
      <MerchantSettings
        storeSecret={initialSecret}
        onSaved={(savedData) => {
          onSaved?.(savedData);
          const resolvedSecret = (
            savedData.merchantId ||
            initialSecret ||
            ""
          ).trim();
          onConnected?.(resolvedSecret, savedData);
        }}
      />
    </div>
  );
}

export default MerchantSettingsPanel;