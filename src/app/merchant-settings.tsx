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
  whatsappPhone?: string;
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

function formatWhatsappPhone(raw: string): string {
  const cleaned = String(raw ?? "")
    .replace(/[^\d+]/g, "")
    .trim();
  if (!cleaned) return "";

  if (cleaned.startsWith("+")) {
    return cleaned;
  }
  if (cleaned.startsWith("00")) {
    return `+${cleaned.slice(2)}`;
  }
  if (/^(05|06|07)\d{8}$/.test(cleaned)) {
    return `+213${cleaned.slice(1)}`;
  }
  if (/^213(5|6|7)\d{8}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  return cleaned;
}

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

  const rawPhone = String(
    source?.whatsappPhone ??
      (source as Record<string, unknown> | null | undefined)?.whatsappNumber ??
      ""
  ).trim();

  return {
    merchantId: String(source?.merchantId ?? fallbackSecret ?? "").trim(),
    storeName: String(source?.storeName ?? "").trim(),
    whatsappPhone: formatWhatsappPhone(rawPhone),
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
              storeName:
                String(rawSettings?.storeName ?? payload.storeName ?? "").trim(),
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

    const formattedPhone = formatWhatsappPhone(draft.whatsappPhone ?? "");
    const resolvedTemplate =
      String(draft.whatsappTemplate ?? "").trim() || DEFAULT_WHATSAPP_TEMPLATE;

    const rawFee = Number(draft.returnShipFeeDzd ?? 0);
    const resolvedFee = Number.isNaN(rawFee) ? 0 : rawFee;

    const payloadToSave: MerchantSettingsData = {
      ...draft,
      merchantId: resolvedSecret,
      storeName: String(draft.storeName ?? "").trim(),
      whatsappPhone: formattedPhone,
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
          whatsappNumber: formattedPhone,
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

      const savedData: MerchantSettingsData = {
        ...payloadToSave,
        merchantId:
          typeof data.merchantId === "string" && data.merchantId.trim()
            ? data.merchantId.trim()
            : payloadToSave.merchantId,
        storeName:
          typeof data.storeName === "string" && data.storeName.trim()
            ? data.storeName.trim()
            : payloadToSave.storeName,
      };

      setDraft(savedData);
      setStatusMessage("تم حفظ رقم الواتساب وإعدادات المتابعة بنجاح.");
      onSaved?.(savedData);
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
      className="space-y-4 rounded-2xl border border-violet-700/50 bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 p-5 text-right text-slate-100 shadow-xl shadow-black/30"
    >
      <div className="flex flex-col justify-between gap-4 border-b border-slate-800 pb-4 lg:flex-row lg:items-center">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span>أتمتة واتساب للطلبات</span>
          </div>
          <h2 className="text-base font-bold text-white">
            إعدادات متابعة الطلبات عبر واتساب
          </h2>
          <p className="text-xs text-slate-400 sm:text-sm">
            أدخل رقم واتساب متجرك وفعّل الإرسال التلقائي ليتم متابعة الزبون حسب حالة الطلب دون تدخل منك.
          </p>
        </div>

        <label className="inline-flex shrink-0 cursor-pointer items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-slate-950/80 px-3.5 py-2.5 text-xs font-medium text-slate-200 transition hover:border-emerald-400/60 sm:text-sm">
          <input
            type="checkbox"
            checked={Boolean(draft.whatsappEnabled)}
            onChange={(e) => handleToggleWhatsApp(e.target.checked)}
            className="h-4 w-4 rounded border-slate-600 bg-slate-800 accent-emerald-500"
          />
          <span>إرسال رسالة واتساب تلقائية عند عدم الرد أو الإلغاء</span>
        </label>
      </div>

      {!hasPresetSecret ? (
        <div className="space-y-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5">
          <label
            htmlFor="storeSecretInput"
            className="block text-xs font-semibold text-amber-200"
          >
            مفتاح المتجر (Store Secret)
          </label>
          <input
            id="storeSecretInput"
            type="password"
            value={secretInput}
            onChange={(e) => setSecretInput(e.target.value)}
            placeholder="أدخل مفتاح المتجر الخاص بمتجرك"
            className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
          />
          <p className="text-xs text-amber-200/80">
            يُستخدم هذا المفتاح للتحقق من صلاحية المتجر وحفظ الإعدادات.
          </p>
        </div>
      ) : null}

      {loading ? (
        <p className="text-xs text-violet-300">جاري تحميل إعدادات المتجر...</p>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label
            htmlFor="whatsappPhone"
            className="block text-xs font-semibold text-emerald-300"
          >
            رقم واتساب المتجر
          </label>
          <input
            id="whatsappPhone"
            type="tel"
            dir="ltr"
            value={draft.whatsappPhone ?? ""}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, whatsappPhone: e.target.value }))
            }
            onBlur={() =>
              setDraft((prev) => ({
                ...prev,
                whatsappPhone: formatWhatsappPhone(prev.whatsappPhone ?? ""),
              }))
            }
            placeholder="+213 550 00 00 00"
            className="w-full rounded-lg border border-emerald-500/40 bg-slate-950/90 px-3 py-2 text-left text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
          />
          <p className="text-xs text-slate-400">
            يُربط بمتجرك لمتابعة الطلبات تلقائياً دون تعقيد.
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="whatsappTemplate"
            className="block text-xs font-medium text-slate-300"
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
            className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
          />
        </div>
      </div>

      {draft.storeName ? (
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-300">
            المتجر
          </label>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-sm text-slate-200">
            {draft.storeName}
          </div>
        </div>
      ) : null}

      <details className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
        <summary className="cursor-pointer text-xs font-semibold text-violet-300 transition hover:text-violet-200">
          إعدادات متقدمة لحساب واتساب (اختياري)
        </summary>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="whatsappPhoneId"
              className="block text-xs font-medium text-slate-300"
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
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="whatsappAccessToken"
              className="block text-xs font-medium text-slate-300"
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
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
          </div>
        </div>
      </details>

      {errorMessage ? (
        <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-300">
          {errorMessage}
        </p>
      ) : null}

      {statusMessage ? (
        <p className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-medium text-emerald-300">
          {statusMessage}
        </p>
      ) : null}

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-500 disabled:opacity-60"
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