"use client";

import { useState } from "react";

type Carrier = { name: string; active: boolean; defaultFeeDzd: number };
export type MerchantSettings = {
  carrierConfigs: Carrier[];
  returnShipFeeDzd: number;
  blacklist: string[];
  whatsappEnabled?: boolean;
  whatsappPhoneId?: string;
  whatsappAccessToken?: string;
  whatsappTemplate?: string;
};

type Props = {
  lang: "ar" | "fr";
  initialSecret: string;
  onConnected: (secret: string, settings: MerchantSettings) => void;
  onSaved: (settings: MerchantSettings) => void;
};

const text = {
  ar: {
    title: "إعدادات المتجر", subtitle: "إدارة التوصيل والمرتجعات والقائمة السوداء والواتساب التلقائي في مكان واحد.",
    key: "مفتاح المتجر", keyHint: "يُستخدم المفتاح لهذه الجلسة فقط. احتفظ به في مكان آمن.", connect: "اتصال وتحميل", loading: "جارٍ التحميل...", connected: "تم تحميل إعدادات المتجر.",
    invalid: "أدخل مفتاح متجر من 6 أحرف على الأقل.", loadError: "تعذر تحميل الإعدادات. تحقق من المفتاح واتصال قاعدة البيانات وحاول مجدداً.", saveError: "تعذر حفظ الإعدادات. تحقق من اتصال قاعدة البيانات وحاول مجدداً.",
    carriers: "شركات التوصيل", carriersHint: "حدد الشركات النشطة ورسوم التوصيل الافتراضية.", active: "مفعّلة", fee: "الرسوم (DZD)", addCarrier: "إضافة شركة", carrierName: "اسم شركة التوصيل", duplicateCarrier: "أدخل اسماً جديداً لشركة التوصيل.",
    returns: "رسوم شحن المرتجع", returnsHint: "التكلفة التقديرية لكل طلب مرتجع.", blacklist: "القائمة السوداء", blacklistHint: "أضف أرقام الهواتف التي تريد حظرها.", phone: "رقم الهاتف", add: "إضافة الرقم", empty: "لا توجد أرقام في القائمة السوداء.", remove: "حذف الرقم", duplicatePhone: "أدخل رقماً جديداً يحتوي على أرقام فقط.",
    whatsapp: "أتمتة رسائل واتساب للزبون", whatsappHint: "إرسال تلقائي عند عدم الرد على الموزع أو معالجة الإلغاء دون تدخل يدوي.", whatsappEnable: "تفعيل الواتساب التلقائي لهذا المتجر", whatsappPhoneId: "معرّف رقم الواتساب (Phone Number ID)", whatsappPhoneIdPlaceholder: "مثال: 109876543210123", whatsappTemplate: "اسم قالب الرسالة (Template Name)", whatsappTemplatePlaceholder: "cod_no_answer_ar", whatsappToken: "رمز الوصول الخاص بالمتجر (Access Token)", whatsappTokenPlaceholder: "EAAG...",
    save: "حفظ الإعدادات", saving: "جارٍ الحفظ...", saved: "تم حفظ الإعدادات بنجاح.", unsaved: "التغييرات لا تُحفظ حتى تضغط على حفظ الإعدادات.", feeError: "أدخل رسوماً صحيحة غير سالبة.",
  },
  fr: {
    title: "Paramètres de la boutique", subtitle: "Gérez la livraison, les retours, la liste noire et WhatsApp automatique au même endroit.",
    key: "Clé de la boutique", keyHint: "La clé est utilisée pour cette session uniquement. Conservez-la en lieu sûr.", connect: "Connecter et charger", loading: "Chargement...", connected: "Paramètres de la boutique chargés.",
    invalid: "Saisissez une clé de boutique d’au moins 6 caractères.", loadError: "Impossible de charger les paramètres. Vérifiez la clé et la connexion à la base de données.", saveError: "Impossible d’enregistrer les paramètres. Vérifiez la connexion à la base de données.",
    carriers: "Transporteurs", carriersHint: "Activez les transporteurs et définissez leurs frais par défaut.", active: "Activé", fee: "Frais (DZD)", addCarrier: "Ajouter un transporteur", carrierName: "Nom du transporteur", duplicateCarrier: "Saisissez un nouveau nom de transporteur.",
    returns: "Frais de retour", returnsHint: "Coût estimé par commande retournée.", blacklist: "Liste noire", blacklistHint: "Ajoutez les numéros de téléphone à bloquer.", phone: "Numéro de téléphone", add: "Ajouter le numéro", empty: "Aucun numéro dans la liste noire.", remove: "Supprimer le numéro", duplicatePhone: "Saisissez un nouveau numéro contenant des chiffres.",
    whatsapp: "Automatisation WhatsApp client", whatsappHint: "Envoi automatique en cas de non-réponse au livreur ou d’annulation sans intervention manuelle.", whatsappEnable: "Activer WhatsApp automatique pour cette boutique", whatsappPhoneId: "Identifiant du numéro (Phone Number ID)", whatsappPhoneIdPlaceholder: "Ex. : 109876543210123", whatsappTemplate: "Nom du modèle (Template Name)", whatsappTemplatePlaceholder: "cod_no_answer_ar", whatsappToken: "Jeton d’accès de la boutique (Access Token)", whatsappTokenPlaceholder: "EAAG...",
    save: "Enregistrer les paramètres", saving: "Enregistrement...", saved: "Paramètres enregistrés avec succès.", unsaved: "Les modifications ne sont enregistrées qu’après validation.", feeError: "Saisissez des frais valides et positifs ou nuls.",
  },
};

const inputClass = "w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:outline-2 focus:outline-offset-2 focus:outline-cyan-400";

function normalizeSettings(raw: Partial<MerchantSettings>): MerchantSettings {
  return {
    carrierConfigs: Array.isArray(raw.carrierConfigs) ? raw.carrierConfigs : [],
    returnShipFeeDzd: typeof raw.returnShipFeeDzd === "number" ? raw.returnShipFeeDzd : 0,
    blacklist: Array.isArray(raw.blacklist) ? raw.blacklist : [],
    whatsappEnabled: Boolean(raw.whatsappEnabled),
    whatsappPhoneId: typeof raw.whatsappPhoneId === "string" ? raw.whatsappPhoneId : "",
    whatsappAccessToken: typeof raw.whatsappAccessToken === "string" ? raw.whatsappAccessToken : "",
    whatsappTemplate: typeof raw.whatsappTemplate === "string" && raw.whatsappTemplate.trim() ? raw.whatsappTemplate : "cod_no_answer_ar",
  };
}

export default function MerchantSettingsPanel({ lang, initialSecret, onConnected, onSaved }: Props) {
  const t = text[lang];
  const [secret, setSecret] = useState(initialSecret);
  const [connectedSecret, setConnectedSecret] = useState("");
  const [draft, setDraft] = useState<MerchantSettings | null>(null);
  const [newCarrier, setNewCarrier] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [busy, setBusy] = useState<"load" | "save" | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  async function connect() {
    const key = secret.trim();
    if (key.length < 6) { setNotice({ type: "error", message: t.invalid }); return; }
    setBusy("load");
    setNotice(null);
    setDraft(null);
    setConnectedSecret("");
    try {
      const response = await fetch(`/api/settings?storeSecret=${encodeURIComponent(key)}`, {
        cache: "no-store",
        headers: { "x-store-secret": key },
      });
      if (!response.ok) throw new Error("load failed");
      const { settings } = await response.json();
      if (!settings || !Array.isArray(settings.carrierConfigs) || !Array.isArray(settings.blacklist) || typeof settings.returnShipFeeDzd !== "number") throw new Error("invalid response");
      const normalized = normalizeSettings(settings);
      setDraft(normalized);
      setConnectedSecret(key);
      onConnected(key, normalized);
      setNotice({ type: "success", message: t.connected });
    } catch {
      setNotice({ type: "error", message: t.loadError });
    } finally { setBusy(null); }
  }

  async function save() {
    if (!draft || !connectedSecret) return;
    if (![draft.returnShipFeeDzd, ...draft.carrierConfigs.map((carrier) => carrier.defaultFeeDzd)].every((fee) => Number.isFinite(fee) && fee >= 0)) {
      setNotice({ type: "error", message: t.feeError }); return;
    }
    setBusy("save");
    setNotice(null);
    try {
      const response = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-store-secret": connectedSecret },
        body: JSON.stringify({
          storeSecret: connectedSecret,
          carrierConfigs: draft.carrierConfigs,
          returnShipFeeDzd: draft.returnShipFeeDzd,
          blacklist: draft.blacklist,
          whatsappEnabled: Boolean(draft.whatsappEnabled),
          whatsappPhoneId: (draft.whatsappPhoneId ?? "").trim(),
          whatsappAccessToken: (draft.whatsappAccessToken ?? "").trim(),
          whatsappTemplate: ((draft.whatsappTemplate ?? "").trim()) || "cod_no_answer_ar",
        }),
      });
      if (!response.ok) throw new Error("save failed");
      const { settings } = await response.json();
      if (!settings || !Array.isArray(settings.carrierConfigs) || !Array.isArray(settings.blacklist) || typeof settings.returnShipFeeDzd !== "number") throw new Error("invalid response");
      const normalized = normalizeSettings({ ...draft, ...settings });
      setDraft(normalized);
      onSaved(normalized);
      setNotice({ type: "success", message: t.saved });
    } catch { setNotice({ type: "error", message: t.saveError }); }
    finally { setBusy(null); }
  }

  function addCarrier() {
    if (!draft) return;
    const name = newCarrier.trim();
    if (!name || draft.carrierConfigs.some((carrier) => carrier.name.toLowerCase() === name.toLowerCase())) { setNotice({ type: "error", message: t.duplicateCarrier }); return; }
    setDraft({ ...draft, carrierConfigs: [...draft.carrierConfigs, { name, active: true, defaultFeeDzd: 0 }] });
    setNewCarrier(""); setNotice(null);
  }

  function addPhone() {
    if (!draft) return;
    const phone = newPhone.replace(/\D/g, "");
    if (!phone || draft.blacklist.includes(phone)) { setNotice({ type: "error", message: t.duplicatePhone }); return; }
    setDraft({ ...draft, blacklist: [...draft.blacklist, phone] });
    setNewPhone(""); setNotice(null);
  }

  return (
    <section aria-labelledby="merchant-settings-title" className="rounded-xl border border-slate-700 bg-slate-900 p-4 sm:p-6">
      <div className="flex flex-col gap-1">
        <h2 id="merchant-settings-title" className="text-lg font-semibold text-slate-100">{t.title}</h2>
        <p className="text-sm text-slate-400">{t.subtitle}</p>
      </div>
      <div className="mt-5 flex flex-col gap-3 rounded-lg border border-slate-700 bg-slate-950 p-4 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="merchant-store-secret" className="mb-2 block text-sm font-medium text-slate-200">{t.key}</label>
          <input id="merchant-store-secret" type="password" autoComplete="off" dir="ltr" value={secret} disabled={!!busy} onChange={(event) => { setSecret(event.target.value); setDraft(null); setConnectedSecret(""); setNotice(null); }} className={inputClass} />
          <p className="mt-2 text-sm text-slate-400">{t.keyHint}</p>
        </div>
        <button type="button" onClick={connect} disabled={!!busy} className="rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-600 disabled:opacity-50">{busy === "load" ? t.loading : t.connect}</button>
      </div>
      {notice && <p role={notice.type === "error" ? "alert" : "status"} className={`mt-4 rounded-lg border px-4 py-3 text-sm ${notice.type === "error" ? "border-rose-700 bg-rose-950 text-rose-200" : "border-emerald-700 bg-emerald-950 text-emerald-200"}`}>{notice.message}</p>}
      {draft && <div className="mt-6 flex flex-col gap-6">
        <fieldset disabled={!!busy} onChange={() => setNotice(null)} className="flex flex-col gap-3">
          <legend className="text-base font-semibold text-slate-100">{t.carriers}</legend>
          <p className="text-sm text-slate-400">{t.carriersHint}</p>
          <div className="flex flex-col gap-2">
            {draft.carrierConfigs.map((carrier, index) => <div key={`${carrier.name}-${index}`} className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-700 bg-slate-950 px-4 py-3">
              <label className="flex min-w-40 items-center gap-3 text-sm font-medium text-slate-100"><input type="checkbox" checked={carrier.active} onChange={(event) => setDraft({ ...draft, carrierConfigs: draft.carrierConfigs.map((item, i) => i === index ? { ...item, active: event.target.checked } : item) })} className="size-4 accent-cyan-500" /><span>{carrier.name}</span><span className="sr-only">{t.active}</span></label>
              <label className="flex items-center gap-2 text-sm text-slate-300"><span>{t.fee}</span><input type="number" aria-label={`${t.fee} - ${carrier.name}`} min="0" step="1" value={Number.isNaN(carrier.defaultFeeDzd) ? "" : carrier.defaultFeeDzd} onChange={(event) => setDraft({ ...draft, carrierConfigs: draft.carrierConfigs.map((item, i) => i === index ? { ...item, defaultFeeDzd: event.target.value === "" ? NaN : Number(event.target.value) } : item) })} className={`${inputClass} w-28`} /></label>
            </div>)}
          </div>
          <div className="flex flex-wrap gap-2"><label className="sr-only" htmlFor="new-carrier">{t.carrierName}</label><input id="new-carrier" value={newCarrier} onChange={(event) => setNewCarrier(event.target.value)} placeholder={t.carrierName} className={`${inputClass} max-w-xs`} /><button type="button" onClick={addCarrier} className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-800">{t.addCarrier}</button></div>
        </fieldset>
        <div className="border-t border-slate-700 pt-5"><label htmlFor="merchant-return-fee" className="block text-base font-semibold text-slate-100">{t.returns}</label><p className="mt-1 text-sm text-slate-400">{t.returnsHint}</p><div className="mt-3 flex max-w-xs items-center gap-2"><input id="merchant-return-fee" disabled={!!busy} type="number" min="0" step="1" value={Number.isNaN(draft.returnShipFeeDzd) ? "" : draft.returnShipFeeDzd} onChange={(event) => { setNotice(null); setDraft({ ...draft, returnShipFeeDzd: event.target.value === "" ? NaN : Number(event.target.value) }); }} className={inputClass} /><span className="text-sm text-slate-300">DZD</span></div></div>
        <div className="border-t border-slate-700 pt-5"><h3 className="text-base font-semibold text-slate-100">{t.blacklist}</h3><p className="mt-1 text-sm text-slate-400">{t.blacklistHint}</p><div className="mt-3 flex flex-wrap gap-2"><label htmlFor="blacklist-phone" className="sr-only">{t.phone}</label><input id="blacklist-phone" type="tel" dir="ltr" disabled={!!busy} value={newPhone} onChange={(event) => setNewPhone(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); addPhone(); } }} placeholder={t.phone} className={`${inputClass} max-w-xs`} /><button type="button" disabled={!!busy} onClick={addPhone} className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-800 disabled:opacity-50">{t.add}</button></div>
          {draft.blacklist.length === 0 ? <p className="mt-3 text-sm text-slate-400">{t.empty}</p> : <ul className="mt-3 flex flex-wrap gap-2">{draft.blacklist.map((phone) => <li key={phone} className="flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"><span dir="ltr">{phone}</span><button type="button" disabled={!!busy} aria-label={`${t.remove} ${phone}`} onClick={() => { setNotice(null); setDraft({ ...draft, blacklist: draft.blacklist.filter((item) => item !== phone) }); }} className="font-medium text-rose-300 hover:text-rose-200">{t.remove}</button></li>)}</ul>}
        </div>
        <div className="border-t border-slate-700 pt-5">
          <h3 className="text-base font-semibold text-slate-100">{t.whatsapp}</h3>
          <p className="mt-1 text-sm text-slate-400">{t.whatsappHint}</p>
          <div className="mt-4 flex flex-col gap-4 rounded-lg border border-slate-700 bg-slate-950 p-4">
            <label className="flex items-center gap-3 text-sm font-medium text-slate-100">
              <input
                type="checkbox"
                disabled={!!busy}
                checked={Boolean(draft.whatsappEnabled)}
                onChange={(event) => { setNotice(null); setDraft({ ...draft, whatsappEnabled: event.target.checked }); }}
                className="size-4 accent-cyan-500"
              />
              <span>{t.whatsappEnable}</span>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="merchant-whatsapp-phone-id" className="mb-2 block text-sm font-medium text-slate-200">{t.whatsappPhoneId}</label>
                <input
                  id="merchant-whatsapp-phone-id"
                  type="text"
                  dir="ltr"
                  disabled={!!busy}
                  value={draft.whatsappPhoneId ?? ""}
                  onChange={(event) => { setNotice(null); setDraft({ ...draft, whatsappPhoneId: event.target.value }); }}
                  placeholder={t.whatsappPhoneIdPlaceholder}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="merchant-whatsapp-template" className="mb-2 block text-sm font-medium text-slate-200">{t.whatsappTemplate}</label>
                <input
                  id="merchant-whatsapp-template"
                  type="text"
                  dir="ltr"
                  disabled={!!busy}
                  value={draft.whatsappTemplate ?? ""}
                  onChange={(event) => { setNotice(null); setDraft({ ...draft, whatsappTemplate: event.target.value }); }}
                  placeholder={t.whatsappTemplatePlaceholder}
                  className={inputClass}
                />
              </div>
            </div>
            <div>
              <label htmlFor="merchant-whatsapp-token" className="mb-2 block text-sm font-medium text-slate-200">{t.whatsappToken}</label>
              <input
                id="merchant-whatsapp-token"
                type="password"
                autoComplete="off"
                dir="ltr"
                disabled={!!busy}
                value={draft.whatsappAccessToken ?? ""}
                onChange={(event) => { setNotice(null); setDraft({ ...draft, whatsappAccessToken: event.target.value }); }}
                placeholder={t.whatsappTokenPlaceholder}
                className={inputClass}
              />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-700 pt-5"><p className="text-sm text-slate-400">{t.unsaved}</p><button type="button" disabled={!!busy} onClick={save} className="rounded-lg bg-cyan-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-cyan-600 disabled:opacity-50">{busy === "save" ? t.saving : t.save}</button></div>
      </div>}
    </section>
  );
}