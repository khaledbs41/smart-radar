"use client";

import RadarWorkspaceShell, {
  type WorkspaceNavKey,
} from "@/components/RadarWorkspaceShell";
import { OrdersKanbanBoard, type KanbanOrderStatus } from "@/components/OrdersKanbanBoard";
import { saveStoreSession } from "@/lib/store-session";
import SubscriptionStatusBar from "@/components/SubscriptionStatusBar";
import MerchantSubscriptionView from "@/components/MerchantSubscriptionView";
import React, {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import MerchantSettingsPanel, {
  type MerchantSettings,
} from "./merchant-settings";

type Lang = "ar" | "fr";
type WaTplKey = "CONFIRM" | "FOLLOWUP" | "DELIVERY" | "STATUS";
type DeliveryMode = "HOME" | "STOP_DESK";
type PeriodKey = "today" | "yesterday" | "week" | "month";

type CarrierApiConfig = {
  carrierName: string;
  apiKey: string;
  apiSecret: string;
  defaultDeliveryMode: DeliveryMode;
  enabled: boolean;
};

type RecoveryLog = {
  id: string;
  channel: string;
  actionNote: string;
  outcome: string | null;
  createdAt: string;
};

type OrderItem = {
  id: string;
  customerName: string;
  customerPhone: string;
  wilayaCode: number;
  wilayaName: string;
  communeName: string | null;
  commune?: string | null;
  address?: string | null;
  productSummary: string;
  quantity?: number;
  unitPriceDzd?: number;
  shippingFeeDzd?: number;
  returnShippingFeeDzd?: number;
  totalAmountDzd: number;
  status: string;
  riskScore: number;
  riskLevel: string;
  trackingCode: string | null;
  carrierName: string | null;
  deliveryNote?: string | null;
  confirmationNotes: string | null;
  recoveryAttempts: number;
  recoveryLogs: RecoveryLog[];
  createdAt?: string;
};

export type PrintableOrder = Pick<
  OrderItem,
  | "id"
  | "customerName"
  | "customerPhone"
  | "wilayaCode"
  | "wilayaName"
  | "communeName"
  | "commune"
  | "address"
  | "productSummary"
  | "quantity"
  | "unitPriceDzd"
  | "shippingFeeDzd"
  | "totalAmountDzd"
  | "status"
  | "carrierName"
  | "trackingCode"
  | "deliveryNote"
  | "confirmationNotes"
  | "createdAt"
>;

export type SmartRadarPageProps = {
  initialStoreSecret?: string;
};

function cleanCarrierLabel(carrier?: string | null): string {
  const raw = (carrier || "").trim();
  if (!raw) return "غير محدد";
  return (
    raw
      .replace(/اكتب اسم شركة التوصيل المخصصة\s*:?\s*/gi, "")
      .replace(/شركة أخرى\s*\(إدخال يدوي\)/gi, "")
      .trim() || "غير محدد"
  );
}

function cleanTrackingCode(tracking?: string | null): string {
  const raw = (tracking || "").trim();
  if (!raw || raw === "-" || /رقم التتبع\s*\(اختياري\)/i.test(raw)) {
    return "غير متوفر بعد";
  }
  return raw;
}

function buildCarrierTrackingCode(
  carrierName: string,
  currentTracking?: string | null
): string {
  const cleanCar = cleanCarrierLabel(carrierName);
  const slug =
    cleanCar
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "CARRIER";

  const trimmed = (currentTracking || "").trim();
  if (
    !trimmed ||
    trimmed.toUpperCase().startsWith("MOCK-") ||
    !trimmed.toUpperCase().includes(slug)
  ) {
    const suffix =
      String(Date.now()).slice(-8) +
      String(Math.floor(10 + Math.random() * 89));
    return `MOCK-${slug}-${suffix}`;
  }
  return trimmed;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildPrintableOrderHtml(
  order: PrintableOrder,
  storeName = "الرادار الذكي",
  statusLabel?: string
): string {
  const shortRef =
    order.id.replace(/[^a-zA-Z0-9]/g, "").slice(-8).toUpperCase() || order.id;
  const dateStr = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString("ar-DZ")
    : new Date().toLocaleDateString("ar-DZ");

  const wilayaText =
    [
      order.wilayaCode ? `${order.wilayaCode}` : "",
      (order.wilayaName || "").trim(),
    ]
      .filter(Boolean)
      .join(" - ") || "غير محدد";

  const rawCommune = (order.communeName ?? order.commune ?? "").trim();
  const communeText =
    rawCommune && rawCommune !== "-" ? rawCommune : "غير محددة";

  const rawAddress = (order.address ?? "").trim();
  const addressText =
    rawAddress && rawAddress !== "-" ? rawAddress : communeText;

  const carrierText = cleanCarrierLabel(order.carrierName);
  const trackingText = cleanTrackingCode(order.trackingCode);
  const qty =
    typeof order.quantity === "number" && order.quantity > 0
      ? order.quantity
      : 1;
  const amountFormatted = `${Number(order.totalAmountDzd || 0).toLocaleString("fr-DZ")} DZD`;
  const finalStatus =
    (statusLabel || order.status || "").trim() || "غير محدد";
  const notesText = (
    order.deliveryNote ??
    order.confirmationNotes ??
    ""
  ).trim();

  return `
<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>بطاقة طلب #${escapeHtml(shortRef)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: "Segoe UI", Tahoma, Arial, sans-serif;
      margin: 0;
      padding: 20px;
      color: #0f172a;
      background: #ffffff;
    }
    .sheet {
      max-width: 780px;
      margin: 0 auto;
      border: 1.5px solid #cbd5e1;
      border-radius: 10px;
      padding: 20px 24px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 12px;
      margin-bottom: 16px;
      gap: 12px;
    }
    .title {
      font-size: 20px;
      font-weight: 700;
      margin: 0;
    }
    .meta {
      font-size: 13px;
      color: #475569;
      text-align: left;
    }
    .summary-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-bottom: 16px;
    }
    .box {
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 12px 14px;
      background: #f8fafc;
    }
    .box-label {
      font-size: 12px;
      color: #475569;
      margin-bottom: 4px;
    }
    .box-value-lg {
      font-size: 22px;
      font-weight: 800;
      color: #0f172a;
    }
    .box-value-md {
      font-size: 16px;
      font-weight: 700;
      color: #0f172a;
    }
    .details-card {
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 14px 16px;
    }
    .row {
      display: flex;
      justify-content: space-between;
      padding: 7px 0;
      border-bottom: 1px dashed #e2e8f0;
      font-size: 14px;
      gap: 12px;
    }
    .row:last-child {
      border-bottom: none;
    }
    .label {
      color: #475569;
      font-weight: 600;
      min-width: 140px;
    }
    .val {
      color: #0f172a;
      font-weight: 700;
      text-align: left;
      word-break: break-word;
    }
    @media print {
      body { padding: 0; }
      .sheet { border: 1px solid #94a3b8; max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1 class="title">بطاقة طلب وتحضير طرد — ${escapeHtml(storeName)}</h1>
      </div>
      <div class="meta">
        <div><strong>رقم الطلب:</strong> #${escapeHtml(shortRef)}</div>
        <div><strong>التاريخ:</strong> ${escapeHtml(dateStr)}</div>
      </div>
    </div>

    <div class="summary-grid">
      <div class="box">
        <div class="box-label">المبلغ المطلوب عند الاستلام (COD)</div>
        <div class="box-value-lg">${escapeHtml(amountFormatted)}</div>
      </div>
      <div class="box">
        <div class="box-label">الولاية والوجهة</div>
        <div class="box-value-md">${escapeHtml(wilayaText)}</div>
        <div class="box-label" style="margin-top:4px;">البلدية: ${escapeHtml(communeText)}</div>
      </div>
    </div>

    <div class="details-card">
      <div class="row"><span class="label">الزبون:</span><span class="val">${escapeHtml(order.customerName || "غير محدد")}</span></div>
      <div class="row"><span class="label">رقم الهاتف:</span><span class="val" dir="ltr">${escapeHtml(order.customerPhone || "غير محدد")}</span></div>
      <div class="row"><span class="label">العنوان الكامل:</span><span class="val">${escapeHtml(addressText)}</span></div>
      <div class="row"><span class="label">المنتج:</span><span class="val">${escapeHtml(order.productSummary || "غير محدد")}</span></div>
      <div class="row"><span class="label">الكمية:</span><span class="val">${qty}</span></div>
      <div class="row"><span class="label">شركة التوصيل:</span><span class="val">${escapeHtml(carrierText)}</span></div>
      <div class="row"><span class="label">رقم التتبع:</span><span class="val">${escapeHtml(trackingText)}</span></div>
      <div class="row"><span class="label">حالة الطلب:</span><span class="val">${escapeHtml(finalStatus)}</span></div>
      ${
        notesText
          ? `<div class="row"><span class="label">ملاحظات:</span><span class="val">${escapeHtml(notesText)}</span></div>`
          : ""
      }
    </div>
  </div>
</body>
</html>
  `.trim();
}

const WILAYAS_DZ: Record<number, { ar: string; fr: string }> = {
  1: { ar: "أدرار", fr: "Adrar" },
  2: { ar: "الشلف", fr: "Chlef" },
  3: { ar: "الأغواط", fr: "Laghouat" },
  4: { ar: "أم البواقي", fr: "Oum El Bouaghi" },
  5: { ar: "باتنة", fr: "Batna" },
  6: { ar: "بجاية", fr: "Béjaïa" },
  7: { ar: "بسكرة", fr: "Biskra" },
  8: { ar: "بشار", fr: "Béchar" },
  9: { ar: "البليدة", fr: "Blida" },
  10: { ar: "البويرة", fr: "Bouira" },
  11: { ar: "تمنراست", fr: "Tamanrasset" },
  12: { ar: "تبسة", fr: "Tébessa" },
  13: { ar: "تلمسان", fr: "Tlemcen" },
  14: { ar: "تيارت", fr: "Tiaret" },
  15: { ar: "تيزي وزو", fr: "Tizi Ouzou" },
  16: { ar: "الجزائر", fr: "Alger" },
  17: { ar: "الجلفة", fr: "Djelfa" },
  18: { ar: "جيجل", fr: "Jijel" },
  19: { ar: "سطيف", fr: "Sétif" },
  20: { ar: "سعيدة", fr: "Saïda" },
  21: { ar: "سكيكدة", fr: "Skikda" },
  22: { ar: "سيدي بلعباس", fr: "Sidi Bel Abbès" },
  23: { ar: "عنابة", fr: "Annaba" },
  24: { ar: "قالمة", fr: "Guelma" },
  25: { ar: "قسنطينة", fr: "Constantine" },
  26: { ar: "المدية", fr: "Médéa" },
  27: { ar: "مستغانم", fr: "Mostaganem" },
  28: { ar: "المسيلة", fr: "M'Sila" },
  29: { ar: "معسكر", fr: "Mascara" },
  30: { ar: "ورقلة", fr: "Ouargla" },
  31: { ar: "وهران", fr: "Oran" },
  32: { ar: "البيض", fr: "El Bayadh" },
  33: { ar: "إليزي", fr: "Illizi" },
  34: { ar: "برج بوعريريج", fr: "Bordj Bou Arréridj" },
  35: { ar: "بومرداس", fr: "Boumerdès" },
  36: { ar: "الطارف", fr: "El Tarf" },
  37: { ar: "تندوف", fr: "Tindouf" },
  38: { ar: "تيسمسيلت", fr: "Tissemsilt" },
  39: { ar: "الوادي", fr: "El Oued" },
  40: { ar: "خنشلة", fr: "Khenchela" },
  41: { ar: "سوق أهراس", fr: "Souk Ahras" },
  42: { ar: "تيبازة", fr: "Tipaza" },
  43: { ar: "ميلة", fr: "Mila" },
  44: { ar: "عين الدفلى", fr: "Aïn Defla" },
  45: { ar: "النعامة", fr: "Naâma" },
  46: { ar: "عين تموشنت", fr: "Aïn Témouchent" },
  47: { ar: "غرداية", fr: "Ghardaïa" },
  48: { ar: "غليزان", fr: "Relizane" },
  49: { ar: "تيميمون", fr: "Timimoun" },
  50: { ar: "برج باجي مختار", fr: "Bordj Badji Mokhtar" },
  51: { ar: "أولاد جلال", fr: "Ouled Djellal" },
  52: { ar: "بني عباس", fr: "Béni Abbès" },
  53: { ar: "إن صالح", fr: "In Salah" },
  54: { ar: "إن قزام", fr: "In Guezzam" },
  55: { ar: "تقرت", fr: "Touggourt" },
  56: { ar: "جانت", fr: "Djanet" },
  57: { ar: "المغير", fr: "El M'Ghair" },
  58: { ar: "المنيعة", fr: "El Meniaa" },
  59: { ar: "آفلو", fr: "Aflou" },
  60: { ar: "بريكة", fr: "Barika" },
  61: { ar: "القنطرة", fr: "El Kantara" },
  62: { ar: "بئر العاتر", fr: "Bir El Ater" },
  63: { ar: "العريشة", fr: "El Aricha" },
  64: { ar: "قصر الشلالة", fr: "Ksar Chellala" },
  65: { ar: "عين وسارة", fr: "Aïn Oussara" },
  66: { ar: "مسعد", fr: "Messaad" },
  67: { ar: "قصر البخاري", fr: "Ksar El Boukhari" },
  68: { ar: "بوسعادة", fr: "Bou Saâda" },
  69: { ar: "الأبيض سيدي الشيخ", fr: "El Abiodh Sidi Cheikh" },
};

const STATUSES = [
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "SHIPPED",
  "DELIVERED",
  "RETURNED",
  "CANCELLED",
] as const;

const CARRIERS = [
  "Yalidine",
  "ZR Express",
  "Noest",
  "Anderson",
  "Maystro Delivery",
  "Ecom Delivery",
  "Kazi Tour",
  "DHD",
  "Guepex",
  "Chrono DZ",
  "Relais Colis",
  "DHL Express",
  "FedEx",
  "CUSTOM",
] as const;

const T = {
  ar: {
    title: "الرادار الذكي — إدارة طلبات COD",
    sub: "متابعة الطلبات، تقييم المخاطر، تعدد شركات التوصيل، وتقليل المرتجعات",
    refresh: "تحديث البيانات",
    exportCsv: "تصدير CSV (Excel)",
    langBtn: "Français",
    carrierSettingsBtn: "إعدادات ربط الشحن (API)",
    webhookBtn: "ربط المتجر (Webhook)",
    webhookTitle: "ربط المتجر واستقبال الطلبات تلقائياً",
    webhookSub:
      "انسخ رابط الاستقبال ومفتاح المتجر لربطه بمتجرك أو أداة الأتمتة، أو اختبر وصول طلب الآن",
    webhookUrlLabel: "رابط استقبال الطلبات (Webhook URL)",
    webhookKeyLabel: "مفتاح ربط المتجر (Store Secret)",
    testWebhookBtn: "تجربة استقبال طلب من المتجر",
    generateSecretBtn: "توليد مفتاح متجر جديد",
    copyBtn: "نسخ",
    copiedMsg: "تم النسخ إلى الحافظة",
    payloadHint:
      "مثال بيانات JSON لإرسال طلب جديد من المتجر أو أداة الأتمتة (الولايات من 1 إلى 69):",
    testingWebhook: "جاري إرسال طلب تجريبي...",
    webhookTestDone: "تم استقبال طلب تجريبي من المتجر بنجاح:",
    carrierSettingsTitle:
      "إعدادات مفاتيح الربط مع شركات التوصيل (لكل تاجر)",
    carrierSettingsSub:
      "احفظ مفاتيح حسابك في شركة الشحن لتجهيز الإرسال والتتبع دون تعديل الكود",
    selectCarrierCfg: "اختر شركة التوصيل",
    apiKeyLabel: "مفتاح الربط (API Key / Token)",
    apiSecretLabel: "معرّف الحساب / المستودع (API ID / Store)",
    deliveryModeLabel: "نوع التوصيل الافتراضي",
    modeHome: "توصيل للمنزل (Domicile)",
    modeStopDesk: "استلام من المكتب (Stop Desk)",
    enableCarrierCfg: "تفعيل الربط لهذه الشركة",
    saveCarrierCfg: "حفظ إعدادات الشركة",
    savedCarrierCfgMsg: "تم حفظ إعدادات الربط لشركة",
    configuredBadge: "ربط جاهز",
    notConfiguredBadge: "إدخال يدوي / غير مفعّل",
    dispatchViaApi: "إرسال الطرد وتوليد التتبع",
    dispatchDoneMsg: "تم تجهيز الإرسال وحفظ التتبع لـ",
    shownTotal: "الطلبات المعروضة / الإجمالي",
    confRate: "نسبة التأكيد/الشحن",
    highRisk: "طلبات عالية الخطورة (HIGH)",
    blockedCount: "أرقام في القائمة السوداء",
    returnedVal: "المرتجعات وقيمتها",
    returnTrack: "مراقبة مباشرة لنزيف المرتجعات",
    shownVal: "إجمالي قيمة الطلبات المعروضة",
    activeCarriers: "شركات التوصيل النشطة",
    deliveredVal: "قيمة الطلبات المسلمة",
    netSpread: "الفرق (المسلم ناقص المرتجع)",
    returnShipCostLabel: "تكلفة شحن تقديرية لكل مرتجع (دج)",
    estReturnShipLoss: "تكلفة شحن المرتجعات المقدرة",
    carrierPerf: "أداء شركات التوصيل (الطلبات والمرتجعات)",
    wilayaRadar: "رادار الولايات (الطلبات والمرتجعات)",
    clearWilaya: "إلغاء فلتر الولاية",
    confirmBeforeShip:
      "تنبيه: أكّد الطلب مع الزبون قبل تحويله إلى تم الشحن",
    verifiedBadge: "مؤكد وجاهز للشحن",
    unverifiedBadge: "بانتظار التأكيد",
    quickAttempt: "+ محاولة اتصال",
    quickConfirm: "تأكيد سريع",
    quickCancel: "إلغاء قبل الشحن",
    printOrder: "طباعة الطلب",
    printCardTitle: "بطاقة طلب وتحضير طرد — الرادار الذكي",
    ordersWord: "طلب",
    returnedWord: "مرتجع",
    newOrder: "إضافة طلب جديد واختيار شركة التوصيل",
    name: "اسم الزبون",
    phone: "رقم الهاتف (05/06/07...)",
    wCode: "رقم الولاية (1 إلى 69)",
    wName: "اسم الولاية",
    commune: "البلدية (اختياري)",
    product: "المنتج / الطلب",
    amount: "المبلغ بالدينار (دج)",
    customCar: "اكتب اسم شركة التوصيل المخصصة",
    customOpt: "شركة أخرى (إدخال يدوي)",
    tracking: "رقم التتبع (اختياري)",
    save: "حفظ الطلب",
    saving: "جاري الحفظ...",
    search: "بحث بالاسم، الهاتف، الولاية، الشركة، أو التتبع...",
    allCarriers: "كل شركات التوصيل",
    allRisk: "كل مستويات الخطورة",
    allStatus: "كل حالات الطلب",
    pendingQuickFilter: "قيد التأكيد فقط",
    allQuickFilter: "إظهار كل الحالات",
    st_PENDING_CONFIRMATION: "قيد التأكيد",
    st_CONFIRMED: "مؤكد",
    st_SHIPPED: "تم الشحن",
    st_DELIVERED: "تم التسليم",
    st_RETURNED: "مرتجع",
    st_CANCELLED: "ملغي",
    repeatOnly: "الزبائن المتكررون / أصحاب مرتجع سابق فقط",
    repeatBadge: "زبون متكرر",
    prevReturnBadge: "مرتجع سابق",
    selectedCount: "محدد",
    applyBulk: "تطبيق الحالة على المحدد",
    applyingBulk: "جاري التطبيق...",
    clearSelection: "إلغاء التحديد",
    loading: "جاري تحميل الطلبات...",
    cust: "الزبون",
    wilCar: "الولاية والشحن",
    prod: "المنتج",
    amt: "المبلغ",
    risk: "الخطورة والسبب",
    status: "الحالة",
    contact: "تواصل وحماية",
    logs: "المتابعة والسجل",
    blocked: "رقم مشبوه / قائمة سوداء",
    attempts: "المحاولات",
    call: "اتصال",
    wa: "واتساب",
    tplConfirm: "تأكيد الطلب",
    tplFollowup: "متابعة وتذكير",
    tplDelivery: "توصيل / مكتب",
    tplCustom: "رسالة حسب الحالة",
    block: "حظر الرقم",
    unblock: "فك الحظر",
    manage: "إدارة",
    hide: "إخفاء",
    saveLog: "حفظ التوصيل والمتابعة",
    logTitle: "سجل المتابعة والاسترجاع",
    noLogs: "لا توجد محاولات مسجلة بعد.",
    rHigh: "مبلغ مرتفع (15000 دج أو أكثر)",
    rMid: "مبلغ متوسط إلى مرتفع",
    rFar: "ولاية بعيدة أو مرتجع أعلى",
    rComm: "البلدية غير محددة بدقة",
    rAtt: "تكرار محاولات المتابعة",
    rLow: "بيانات واضحة ومخاطر منخفضة",
  },
  fr: {
    title: "Smart Radar COD — Protection & Confirmation",
    sub: "Arabe par défaut avec bascule vers le français, réduction des retours et multi-transporteurs",
    refresh: "Actualiser",
    exportCsv: "Export CSV (Excel)",
    langBtn: "العربية",
    carrierSettingsBtn: "Config API Transporteurs",
    webhookBtn: "Webhook Boutique",
    webhookTitle: "Connexion boutique et réception automatique des commandes",
    webhookSub:
      "Copiez l'URL et la clé boutique pour votre site ou outil d'automatisation, ou testez maintenant",
    webhookUrlLabel: "URL de réception (Webhook URL)",
    webhookKeyLabel: "Clé boutique (Store Secret)",
    testWebhookBtn: "Tester une commande boutique",
    generateSecretBtn: "Générer une nouvelle clé",
    copyBtn: "Copier",
    copiedMsg: "Copié dans le presse-papiers",
    payloadHint:
      "Exemple JSON pour envoyer une commande depuis votre boutique ou outil d'automatisation (wilayas 1 à 69) :",
    testingWebhook: "Envoi test...",
    webhookTestDone: "Commande test reçue avec succès :",
    carrierSettingsTitle:
      "Configuration API des sociétés de livraison (par marchand)",
    carrierSettingsSub:
      "Enregistrez vos clés API transporteur pour l'envoi et le suivi sans toucher au code",
    selectCarrierCfg: "Choisir le transporteur",
    apiKeyLabel: "Clé API (API Key / Token)",
    apiSecretLabel: "Identifiant compte / Hub (API ID / Store)",
    deliveryModeLabel: "Mode de livraison par défaut",
    modeHome: "À domicile",
    modeStopDesk: "Stop Desk / Agence",
    enableCarrierCfg: "Activer l'intégration pour ce transporteur",
    saveCarrierCfg: "Enregistrer la configuration",
    savedCarrierCfgMsg: "Configuration enregistrée pour",
    configuredBadge: "API prête",
    notConfiguredBadge: "Manuel / Inactif",
    dispatchViaApi: "Envoyer & générer suivi",
    dispatchDoneMsg: "Expédition préparée et suivi enregistré pour",
    shownTotal: "Commandes affichées / Total",
    confRate: "Taux confirmé/expédié",
    highRisk: "Commandes risque ÉLEVÉ (HIGH)",
    blockedCount: "Numéros bloqués",
    returnedVal: "Retours et montant",
    returnTrack: "Suivi des retours",
    shownVal: "Valeur des commandes affichées",
    activeCarriers: "Transporteurs actifs",
    deliveredVal: "Valeur livrée (DELIVERED)",
    netSpread: "Écart (Livré - Retourné)",
    returnShipCostLabel: "Frais estimés / retour (DZD)",
    estReturnShipLoss: "Coût transport retours estimé",
    carrierPerf:
      "Performance des transporteurs (Commandes & Retours)",
    wilayaRadar: "Radar Wilayas (Commandes & Retours)",
    clearWilaya: "Réinitialiser wilaya",
    confirmBeforeShip:
      "Alerte : confirmez avec le client avant passage en Expédiée",
    verifiedBadge: "Confirmée / Prête",
    unverifiedBadge: "À confirmer",
    quickAttempt: "+ Appel",
    quickConfirm: "Confirmer",
    quickCancel: "Annuler",
    printOrder: "Imprimer",
    printCardTitle: "Bon de commande / Colis — Smart Radar",
    ordersWord: "cmd",
    returnedWord: "retours",
    newOrder: "Nouvelle commande et choix du transporteur",
    name: "Nom du client",
    phone: "Téléphone (05/06/07...)",
    wCode: "Code wilaya (1 à 69)",
    wName: "Nom de la wilaya",
    commune: "Commune (optionnel)",
    product: "Produit / Commande",
    amount: "Montant (DZD)",
    customCar: "Nom du transporteur personnalisé",
    customOpt: "Autre transporteur (manuel)",
    tracking: "Code de suivi (optionnel)",
    save: "Enregistrer la commande",
    saving: "Enregistrement...",
    search: "Recherche nom, tél, wilaya, transporteur, suivi...",
    allCarriers: "Tous les transporteurs",
    allRisk: "Tous les niveaux de risque",
    allStatus: "Tous les statuts",
    pendingQuickFilter: "En attente uniquement",
    allQuickFilter: "Tous les statuts",
    st_PENDING_CONFIRMATION: "En attente confirmation",
    st_CONFIRMED: "Confirmée",
    st_SHIPPED: "Expédiée",
    st_DELIVERED: "Livrée",
    st_RETURNED: "Retournée",
    st_CANCELLED: "Annulée",
    repeatOnly: "Clients récurrents / historique retour uniquement",
    repeatBadge: "Client récurrent",
    prevReturnBadge: "Retour précédent",
    selectedCount: "sélectionnées",
    applyBulk: "Appliquer aux sélectionnées",
    applyingBulk: "Application...",
    clearSelection: "Effacer",
    loading: "Chargement des commandes...",
    cust: "Client",
    wilCar: "Wilaya & Transporteur",
    prod: "Produit",
    amt: "Montant",
    risk: "Risque & Motif",
    status: "Statut",
    contact: "Contact & Blocage",
    logs: "Suivi & Historique",
    blocked: "Numéro bloqué",
    attempts: "Tentatives",
    call: "Appel",
    wa: "WhatsApp",
    tplConfirm: "Confirmation",
    tplFollowup: "Relance",
    tplDelivery: "Livraison / Stop Desk",
    tplCustom: "Selon statut",
    block: "Bloquer",
    unblock: "Débloquer",
    manage: "Gérer",
    hide: "Masquer",
    saveLog: "Enregistrer suivi & transport",
    logTitle: "Historique de suivi et récupération",
    noLogs: "Aucun suivi enregistré.",
    rHigh: "Montant élevé (15000 DZD ou plus)",
    rMid: "Montant moyen-élevé",
    rFar: "Wilaya éloignée / retour élevé",
    rComm: "Commune manquante",
    rAtt: "Relances multiples",
    rLow: "Commande standard à faible risque",
  },
};

function cleanDigits(p: string) {
  return p.replace(/\D/g, "");
}

function normName(n: string) {
  return n.trim().toLowerCase().replace(/\s+/g, " ");
}

function waPhone(p: string) {
  const d = cleanDigits(p);
  if (d.startsWith("213")) return d;
  if (d.startsWith("0") && d.length === 10) return "213" + d.slice(1);
  return d;
}

function statusLabel(status: string, lang: Lang) {
  const x = T[lang] as Record<string, string>;
  return x["st_" + status] || status;
}

function isOrderConfirmedOrBeyond(status: string) {
  return ["CONFIRMED", "SHIPPED", "DELIVERED"].includes(status);
}

function matchesPeriod(createdAt: string | undefined, period: PeriodKey): boolean {
  if (!createdAt) return true;
  const dt = new Date(createdAt);
  if (Number.isNaN(dt.getTime())) return true;

  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );
  const startOfYesterday = new Date(startOfToday);
  startOfYesterday.setDate(startOfToday.getDate() - 1);

  if (period === "today") {
    return dt >= startOfToday;
  }
  if (period === "yesterday") {
    return dt >= startOfYesterday && dt < startOfToday;
  }
  if (period === "week") {
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfToday.getDate() - 7);
    return dt >= startOfWeek;
  }
  const startOfMonth = new Date(startOfToday);
  startOfMonth.setDate(startOfToday.getDate() - 30);
  return dt >= startOfMonth;
}

function buildWaMessage(order: OrderItem, tpl: WaTplKey, lang: Lang) {
  const trkPart = order.trackingCode ? " [" + order.trackingCode + "]" : "";
  const carPart = order.carrierName ? " (" + order.carrierName + ")" : "";
  const locPart =
    order.wilayaName + (order.communeName ? " - " + order.communeName : "");
  const stText = statusLabel(order.status, lang);

  if (lang === "fr") {
    if (tpl === "CONFIRM") {
      return (
        "Bonjour " +
        order.customerName +
        ", merci pour votre commande: " +
        order.productSummary +
        " (" +
        order.totalAmountDzd +
        " DZD) vers " +
        locPart +
        ". Confirmez-vous l'envoi?"
      );
    }
    if (tpl === "FOLLOWUP") {
      return (
        "Bonjour " +
        order.customerName +
        ", nous n'avons pas pu vous joindre pour votre commande " +
        order.productSummary +
        " (" +
        order.totalAmountDzd +
        " DZD). Merci de nous repondre."
      );
    }
    if (tpl === "DELIVERY") {
      return (
        "Bonjour " +
        order.customerName +
        ", votre colis " +
        order.productSummary +
        " (" +
        order.totalAmountDzd +
        " DZD)" +
        carPart +
        trkPart +
        " est en cours de livraison / disponible."
      );
    }
    return (
      "Bonjour " +
      order.customerName +
      ", mise a jour de votre commande " +
      order.productSummary +
      " (" +
      order.totalAmountDzd +
      " DZD): statut " +
      stText +
      trkPart +
      "."
    );
  }

  if (tpl === "CONFIRM") {
    return (
      "السلام عليكم " +
      order.customerName +
      "، نؤكد معكم طلبكم: " +
      order.productSummary +
      " بمبلغ " +
      order.totalAmountDzd +
      " دج إلى " +
      locPart +
      ". هل نؤكد الإرسال؟"
    );
  }
  if (tpl === "FOLLOWUP") {
    return (
      "السلام عليكم " +
      order.customerName +
      "، حاولنا التواصل معكم بخصوص طلبكم (" +
      order.productSummary +
      " - " +
      order.totalAmountDzd +
      " دج). نرجو الرد لتأكيد موعد الإرسال."
    );
  }
  if (tpl === "DELIVERY") {
    return (
      "السلام عليكم " +
      order.customerName +
      "، طردكم (" +
      order.productSummary +
      " - " +
      order.totalAmountDzd +
      " دج)" +
      carPart +
      trkPart +
      " في مسار التوصيل / متاح للاستلام."
    );
  }
  return (
    "السلام عليكم " +
    order.customerName +
    "، تحديث طلبكم (" +
    order.productSummary +
    " - " +
    order.totalAmountDzd +
    " دج): الحالة الحالية " +
    stText +
    trkPart +
    "."
  );
}

function getReason(o: OrderItem, lang: Lang) {
  const x = T[lang];
  const r: string[] = [];
  if (o.totalAmountDzd >= 15000) r.push(x.rHigh);
  else if (o.totalAmountDzd >= 8000) r.push(x.rMid);
  const far = [4, 7, 11, 30, 33, 37, 45, 47, 50, 52, 53, 55, 56, 57, 69];
  if (far.includes(o.wilayaCode)) r.push(x.rFar);
  if (!o.communeName || o.communeName.trim().length < 2) r.push(x.rComm);
  if (o.recoveryAttempts >= 2) r.push(x.rAtt);
  return r.length ? r.join(" | ") : x.rLow;
}

function csvCell(val: unknown) {
  const str = String(val ?? "");
  return '"' + str.replace(/"/g, '""') + '"';
}

export default function SmartRadarPage({
  initialStoreSecret = "",
}: SmartRadarPageProps) {
  const [lang, setLang] = useState<Lang>("ar");
  const [activeNav, setActiveNav] = useState<WorkspaceNavKey>("dashboard");
  const [period, setPeriod] = useState<PeriodKey>("month");
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const ordersRequest = useRef(0);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [bulkApplying, setBulkApplying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [showSubscriptionView, setShowSubscriptionView] = useState(false);
  const [subscriptionRefreshKey, setSubscriptionRefreshKey] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [riskFilter, setRiskFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [carrierFilter, setCarrierFilter] = useState("ALL");
  const [wilayaFilter, setWilayaFilter] = useState<number | null>(null);
  const [repeatOnly, setRepeatOnly] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<string>("CONFIRMED");
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [printOrder, setPrintOrder] = useState<OrderItem | null>(null);
  const [blacklist, setBlacklist] = useState<string[]>([]);
  const [returnShipFeeDzd, setReturnShipFeeDzd] = useState<number>(0);
  const [editingReturnFee, setEditingReturnFee] = useState(false);
  const [returnFeeDraft, setReturnFeeDraft] = useState<string>("0");
  const [savingReturnFee, setSavingReturnFee] = useState(false);
  const [deliverySettings, setDeliverySettings] = useState<
    MerchantSettings["carrierConfigs"]
  >([]);
  const [settingsKey, setSettingsKey] = useState("");
  const [ordersViewMode, setOrdersViewMode] = useState<"board" | "table">("board");
  const [showCarrierSettings, setShowCarrierSettings] = useState(false);
  const [showMerchantSettings, setShowMerchantSettings] = useState(false);
  const [savingBlacklist, setSavingBlacklist] = useState(false);
  const [showManualOrderForm, setShowManualOrderForm] = useState(false);
  const [showWebhookPanel, setShowWebhookPanel] = useState(false);
  const [webhookSecret, setWebhookSecret] = useState(initialStoreSecret);
  const [webhookUrlState, setWebhookUrlState] = useState(
    "http://localhost:3000/api/orders"
  );
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [carrierConfigs, setCarrierConfigs] = useState<
    Record<string, CarrierApiConfig>
  >({});
  const [activeCfgCarrier, setActiveCfgCarrier] = useState<string>("Yalidine");
  const [cfgApiKey, setCfgApiKey] = useState("");
  const [cfgApiSecret, setCfgApiSecret] = useState("");
  const [cfgMode, setCfgMode] = useState<DeliveryMode>("HOME");
  const [cfgEnabled, setCfgEnabled] = useState(true);

  const [waTemplateByOrder, setWaTemplateByOrder] = useState<
    Record<string, WaTplKey>
  >({});
  const [noteChannel, setNoteChannel] = useState<Record<string, string>>({});
  const [noteText, setNoteText] = useState<Record<string, string>>({});
  const [trackingDraft, setTrackingDraft] = useState<Record<string, string>>(
    {}
  );
  const [carrierDraft, setCarrierDraft] = useState<Record<string, string>>({});

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [wilayaCode, setWilayaCode] = useState("41");
  const [wilayaName, setWilayaName] = useState("سوق أهراس");
  const [communeName, setCommuneName] = useState("");
  const [productSummary, setProductSummary] = useState("");
  const [totalAmountDzd, setTotalAmountDzd] = useState("");
  const [selectedCarrier, setSelectedCarrier] = useState<string>("Yalidine");
  const [customCarrier, setCustomCarrier] = useState("");
  const [trackingCode, setTrackingCode] = useState("");

  const t = T[lang];

  const handleOpenSubscription = useCallback(() => {
    setActiveNav("subscription");
    setShowMerchantSettings(false);
    setShowCarrierSettings(false);
    setShowSubscriptionView(true);
  }, []);

  const handleSubscriptionSubmitted = useCallback(() => {
    setSubscriptionRefreshKey((prev) => prev + 1);
    setShowSubscriptionView(false);
    setActiveNav("dashboard");
  }, []);

  const handleSelectWorkspaceNav = useCallback((key: WorkspaceNavKey) => {
    setActiveNav(key);

    if (key === "subscription") {
      setShowSubscriptionView(true);
      setShowMerchantSettings(false);
      setShowCarrierSettings(false);
      return;
    }

    if (key === "settings") {
      setShowSubscriptionView(false);
      setShowMerchantSettings(true);
      setShowCarrierSettings(false);
      return;
    }

    setShowSubscriptionView(false);
    setShowMerchantSettings(false);

    if (key === "deliveries") {
      setShowCarrierSettings(true);
    } else {
      setShowCarrierSettings(false);
    }
  }, []);

  function loadCarrierForm(
    carName: string,
    mapObj: Record<string, CarrierApiConfig>
  ) {
    const existing = mapObj[carName];
    setActiveCfgCarrier(carName);
    setCfgApiKey(existing?.apiKey || "");
    setCfgApiSecret(existing?.apiSecret || "");
    setCfgMode(existing?.defaultDeliveryMode || "HOME");
    setCfgEnabled(existing ? existing.enabled : false);
  }

  async function loadCarrierConfigsFromApi(secret: string) {
    if (!secret.trim()) return;
    try {
      const res = await fetch("/api/carriers/config", {
        cache: "no-store",
        headers: { "x-store-secret": secret.trim() },
      });
      if (!res.ok) return;
      const data = await res.json();
      const list = Array.isArray(data.configs) ? data.configs : [];
      if (!list.length) return;
      setCarrierConfigs((prev) => {
        const next: Record<string, CarrierApiConfig> = { ...prev };
        for (const item of list) {
          const name = String(item.carrierName || "").trim();
          if (!name) continue;
          next[name] = {
            carrierName: name,
            apiKey: String(item.apiKey || ""),
            apiSecret: String(item.apiSecret || ""),
            defaultDeliveryMode:
              item.defaultDeliveryMode === "STOP_DESK" ? "STOP_DESK" : "HOME",
            enabled: Boolean(item.enabled),
          };
        }
        try {
          localStorage.setItem(
            "smart_radar_carrier_configs",
            JSON.stringify(next)
          );
        } catch {}
        return next;
      });
    } catch {}
  }

  useEffect(() => {
    try {
      if (typeof window !== "undefined") {
        setWebhookUrlState(window.location.origin + "/api/orders");
        const fromProp = initialStoreSecret.trim();
        const fromStorage =
          localStorage.getItem("smart_radar_store_secret") || "";
        const rawSession = localStorage.getItem("smart_radar_merchant_session");
        let fromSession = "";
        if (rawSession) {
          const parsedSession = JSON.parse(rawSession) as {
            storeSecret?: string;
          };
          if (typeof parsedSession.storeSecret === "string") {
            fromSession = parsedSession.storeSecret.trim();
          }
        }
        const resolved = fromProp || fromSession || fromStorage;
        if (resolved) {
          setWebhookSecret(resolved);
          saveStoreSession({ storeSecret: resolved });
        }
      }
      const sLang = localStorage.getItem("smart_radar_lang");
      if (sLang === "ar" || sLang === "fr") setLang(sLang);
      const rawCfg = localStorage.getItem("smart_radar_carrier_configs");
      if (rawCfg) {
        const parsed = JSON.parse(rawCfg) as Record<string, CarrierApiConfig>;
        setCarrierConfigs(parsed);
        loadCarrierForm("Yalidine", parsed);
      }
    } catch {}
  }, [initialStoreSecret]);

  useEffect(() => {
    if (webhookSecret.trim()) {
      void loadCarrierConfigsFromApi(webhookSecret);
    }
  }, [webhookSecret]);

  useEffect(() => {
    if (!printOrder) return;
    const timer = window.setTimeout(() => {
      window.print();
    }, 120);
    const afterPrint = () => {
      setPrintOrder(null);
    };
    window.addEventListener("afterprint", afterPrint);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", afterPrint);
    };
  }, [printOrder]);

  async function handleSaveReturnShipFee() {
    const secret = (webhookSecret || settingsKey).trim();
    if (!secret) return;
    const numericFee = Math.max(0, Math.trunc(Number(returnFeeDraft) || 0));
    setSavingReturnFee(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-store-secret": secret,
        },
        body: JSON.stringify({ returnShipFeeDzd: numericFee }),
      });
      if (!res.ok) throw new Error("Failed to save return fee");
      const data = await res.json().catch(() => ({}));
      const savedFee =
        typeof data.settings?.returnShipFeeDzd === "number"
          ? data.settings.returnShipFeeDzd
          : numericFee;
      setReturnShipFeeDzd(savedFee);
      setReturnFeeDraft(String(savedFee));
      setSettingsKey(secret);
      setEditingReturnFee(false);
      setSuccessMsg(`${t.returnShipCostLabel}: ${savedFee} DZD`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Error");
    } finally {
      setSavingReturnFee(false);
    }
  }

  async function handleSaveCarrierConfig(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const nextCfg: CarrierApiConfig = {
      carrierName: activeCfgCarrier,
      apiKey: cfgApiKey.trim(),
      apiSecret: cfgApiSecret.trim(),
      defaultDeliveryMode: cfgMode,
      enabled: cfgEnabled,
    };
    const nextMap: Record<string, CarrierApiConfig> = {
      ...carrierConfigs,
      [activeCfgCarrier]: nextCfg,
    };
    setCarrierConfigs(nextMap);
    try {
      localStorage.setItem(
        "smart_radar_carrier_configs",
        JSON.stringify(nextMap)
      );
    } catch {}

    if (webhookSecret.trim()) {
      try {
        const res = await fetch("/api/carriers/config", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-store-secret": webhookSecret.trim(),
          },
          body: JSON.stringify({
            storeSecret: webhookSecret.trim(),
            carrierName: nextCfg.carrierName,
            apiKey: nextCfg.apiKey,
            apiSecret: nextCfg.apiSecret,
            defaultDeliveryMode: nextCfg.defaultDeliveryMode,
            enabled: nextCfg.enabled,
          }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || "Failed to save carrier config");
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Error saving carrier config"
        );
        return;
      }
    }

    setSuccessMsg(t.savedCarrierCfgMsg + ": " + activeCfgCarrier);
  }

  function isCarrierReady(carName: string | null) {
    if (!carName) return false;
    const cfg = carrierConfigs[carName];
    return Boolean(
      cfg && cfg.enabled && (cfg.apiKey.trim() || cfg.apiSecret.trim())
    );
  }

  async function handleDispatchOrder(order: OrderItem) {
    setUpdatingId(order.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    const car =
      cleanCarrierLabel(
        carrierDraft[order.id] ?? order.carrierName ?? "Yalidine"
      ) || "Yalidine";
    const manualTrk = (trackingDraft[order.id] ?? "").trim();

    try {
      const res = await fetch("/api/orders/dispatch", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-store-secret": webhookSecret,
        },
        body: JSON.stringify({
          storeSecret: webhookSecret,
          orderId: order.id,
          carrierName: car,
          ...(manualTrk ? { trackingCode: manualTrk } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Dispatch error");
      }
      const finalTrk =
        typeof data.trackingCode === "string" && data.trackingCode
          ? data.trackingCode
          : data.order?.trackingCode || manualTrk || "";
      if (finalTrk) {
        setTrackingDraft((p) => ({ ...p, [order.id]: finalTrk }));
      }
      setSuccessMsg(
        t.dispatchDoneMsg +
          " " +
          order.customerName +
          (finalTrk ? " [" + finalTrk + "]" : "")
      );
      await loadOrders();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Error");
    } finally {
      setUpdatingId(null);
    }
  }

  function handleGenerateStoreSecret() {
    const nextSecret = "sr_live_dz_" + crypto.randomUUID();
    setWebhookSecret(nextSecret);
    setSuccessMsg(nextSecret);
  }

  async function handleCopyText(val: string) {
    try {
      await navigator.clipboard.writeText(val);
      setSuccessMsg(t.copiedMsg);
    } catch {}
  }

  async function handleTestStoreWebhook() {
    setTestingWebhook(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const codes = [16, 41, 31, 25, 19];
      const sampleWilaya = codes[Math.floor(Math.random() * codes.length)];
      const sampleName =
        lang === "ar"
          ? WILAYAS_DZ[sampleWilaya].ar
          : WILAYAS_DZ[sampleWilaya].fr;
      const tag = Math.floor(100 + Math.random() * 900);
      const custLabel =
        (lang === "ar" ? "زبون متجر #" : "Client boutique #") + tag;
      const phoneLabel = "055" + Math.floor(1000000 + Math.random() * 8999999);
      const amountVal = Math.floor(3 + Math.random() * 12) * 1000;

      const res = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-store-secret": webhookSecret,
        },
        body: JSON.stringify({
          storeSecret: webhookSecret,
          customerName: custLabel,
          customerPhone: phoneLabel,
          wilayaCode: sampleWilaya,
          wilayaName: sampleName,
          communeName: lang === "ar" ? "المركز" : "Centre",
          productSummary:
            (lang === "ar" ? "طلب متجر #" : "Commande #") + tag,
          totalAmountDzd: amountVal,
          carrierName: "Yalidine",
          trackingCode: "",
        }),
      });
      if (!res.ok) throw new Error("Webhook test error");
      setSuccessMsg(
        t.webhookTestDone + " " + custLabel + " (" + amountVal + " DZD)"
      );
      await loadOrders();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Error");
    } finally {
      setTestingWebhook(false);
    }
  }

  function switchLang() {
    const next: Lang = lang === "ar" ? "fr" : "ar";
    setLang(next);
    try {
      localStorage.setItem("smart_radar_lang", next);
    } catch {}
  }

  async function toggleBlock(phone: string) {
    const d = cleanDigits(phone);
    const secret = webhookSecret || settingsKey;
    if (!d || savingBlacklist || !secret) return;
    const next = blacklist.includes(d)
      ? blacklist.filter((item) => item !== d)
      : [...blacklist, d];
    setSavingBlacklist(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const response = await fetch("/api/settings", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-store-secret": secret,
        },
        body: JSON.stringify({ blacklist: next }),
      });
      if (!response.ok) throw new Error("save failed");
      const { settings } = await response.json();
      if (!Array.isArray(settings?.blacklist))
        throw new Error("invalid response");
      setBlacklist(settings.blacklist);
      setSuccessMsg(
        lang === "ar"
          ? "تم تحديث القائمة السوداء."
          : "Liste noire mise à jour."
      );
    } catch {
      setErrorMsg(
        lang === "ar"
          ? "تعذر تحديث القائمة السوداء. تحقق من الاتصال وحاول مجدداً."
          : "Impossible de modifier la liste noire. Vérifiez la connexion."
      );
    } finally {
      setSavingBlacklist(false);
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function handlePrintOrder(order: OrderItem) {
    setPrintOrder(order);
  }

  async function loadOrders() {
    const requestId = ++ordersRequest.current;
    if (!webhookSecret.trim()) {
      setOrders([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/orders", {
        cache: "no-store",
        headers: { "x-store-secret": webhookSecret },
      });
      if (!res.ok) throw new Error("API error");
      const data = await res.json();
      if (requestId !== ordersRequest.current) return;
      const list: OrderItem[] = data.orders || [];
      setOrders(list);
      setSelectedIds((prev) =>
        prev.filter((id) => list.some((o) => o.id === id))
      );
      const tm: Record<string, string> = {};
      const cm: Record<string, string> = {};
      for (const o of list) {
        tm[o.id] = o.trackingCode || "";
        cm[o.id] = o.carrierName || "Yalidine";
      }
      setTrackingDraft((p) => ({ ...tm, ...p }));
      setCarrierDraft((p) => ({ ...cm, ...p }));
    } catch (e) {
      if (requestId === ordersRequest.current) {
        setErrorMsg(e instanceof Error ? e.message : "Error");
      }
    } finally {
      if (requestId === ordersRequest.current) setLoading(false);
    }
  }

  useEffect(() => {
    setOrders([]);
    setSelectedIds([]);
    setTrackingDraft({});
    setCarrierDraft({});
    void loadOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webhookSecret]);

  async function handleCreateOrder(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    const finalCar =
      selectedCarrier === "CUSTOM"
        ? customCarrier.trim() || "Custom Carrier"
        : selectedCarrier;
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-store-secret": webhookSecret,
        },
        body: JSON.stringify({
          storeSecret: webhookSecret,
          customerName,
          customerPhone,
          wilayaCode: Number(wilayaCode),
          wilayaName,
          communeName,
          productSummary,
          totalAmountDzd: Number(totalAmountDzd),
          carrierName: finalCar,
          trackingCode,
        }),
      });
      if (!res.ok) throw new Error("Create error");
      setCustomerName("");
      setCustomerPhone("");
      setCommuneName("");
      setProductSummary("");
      setTotalAmountDzd("");
      setTrackingCode("");
      if (selectedCarrier === "CUSTOM") setCustomCarrier("");
      setSuccessMsg(finalCar);
      await loadOrders();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusChange(orderId: string, nextStatus: string) {
    setUpdatingId(orderId);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/orders", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-store-secret": webhookSecret,
          "x-locale": lang,
        },
        body: JSON.stringify({
          storeSecret: webhookSecret,
          locale: lang,
          orderId,
          status: nextStatus,
          confirmationNotes: nextStatus,
          channel: "SYSTEM",
          actionNote: nextStatus,
          outcome: nextStatus,
        }),
      });
      if (!res.ok) throw new Error("Update error");
      setSuccessMsg(statusLabel(nextStatus, lang));
      await loadOrders();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Error");
    } finally {
      setUpdatingId(null);
    }
  }

const handleKanbanStatusChange = useCallback(
  async (
    orderId: string,
    nextStatus: KanbanOrderStatus,
    options?: { isUndo?: boolean }
  ) => {
    if (updatingId === orderId) return;

   const currentOrder = orders.find((item) => item.id === orderId);
    if (!currentOrder || currentOrder.status === nextStatus) return;

    const previousStatus = currentOrder.status as KanbanOrderStatus;

    const isDestructive =
      nextStatus === "RETURNED" || nextStatus === "CANCELLED";
    if (isDestructive) {
      const label =
        nextStatus === "RETURNED"
          ? lang === "ar"
            ? "مرتجع"
            : "Retourné"
          : lang === "ar"
          ? "ملغي"
          : "Annulé";

      const message =
        lang === "ar"
          ? `تأكيد نقل طلبية "${currentOrder.customerName}" إلى حالة "${label}"؟`
          : `Confirmer le passage de la commande "${currentOrder.customerName}" vers "${label}" ?`;

      if (!window.confirm(message)) {
        return;
      }
    }
    
    setOrders((prev) =>
      prev.map((item) =>
        item.id === orderId ? { ...item, status: nextStatus } : item
      )
    );
    setUpdatingId(orderId);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch("/api/orders", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-store-secret": webhookSecret,
          "x-locale": lang,
        },
        body: JSON.stringify({
          storeSecret: webhookSecret,
          locale: lang,
          orderId,
          status: nextStatus,
          confirmationNotes: nextStatus,
          channel: "SYSTEM",
          actionNote: nextStatus,
          outcome: nextStatus,
        }),
      });

      if (!res.ok) throw new Error("Failed to update order status");

      setSuccessMsg(statusLabel(nextStatus, lang));
      await loadOrders();
    } catch (e) {
      setOrders((prev) =>
        prev.map((item) =>
          item.id === orderId ? { ...item, status: previousStatus } : item
        )
      );
      setErrorMsg(e instanceof Error ? e.message : "Error");
    } finally {
      setUpdatingId((prev) => (prev === orderId ? null : prev));
    }
  },
  [lang, orders, updatingId, webhookSecret]
);
  async function handleInlineCarrierChange(
    order: OrderItem,
    nextCarrier: string
  ) {
    const cleanCar = cleanCarrierLabel(nextCarrier);
    if (!cleanCar || cleanCar === "غير محدد") return;
    const nextTrk = buildCarrierTrackingCode(
      cleanCar,
      trackingDraft[order.id] ?? order.trackingCode
    );

    setUpdatingId(order.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    setCarrierDraft((p) => ({ ...p, [order.id]: cleanCar }));
    setTrackingDraft((p) => ({ ...p, [order.id]: nextTrk }));

    try {
      const res = await fetch("/api/orders", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-store-secret": webhookSecret,
          "x-locale": lang,
        },
        body: JSON.stringify({
          storeSecret: webhookSecret,
          locale: lang,
          orderId: order.id,
          carrierName: cleanCar,
          trackingCode: nextTrk,
          channel: "CARRIER",
          actionNote: `${cleanCar} | ${nextTrk}`,
          outcome: "CARRIER_UPDATED",
        }),
      });
      if (!res.ok) throw new Error("Carrier update error");
      setSuccessMsg(`${cleanCar} — ${nextTrk}`);
      await loadOrders();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Error");
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleQuickCancel(order: OrderItem) {
    setUpdatingId(order.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/orders", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-store-secret": webhookSecret,
          "x-locale": lang,
        },
        body: JSON.stringify({
          storeSecret: webhookSecret,
          locale: lang,
          orderId: order.id,
          status: "CANCELLED",
          confirmationNotes: "Cancelled during confirmation",
          channel: "PHONE",
          actionNote: "Cancelled before shipping",
          outcome: "CANCELLED",
          incrementAttempt: true,
        }),
      });
      if (!res.ok) throw new Error("Cancel error");
      setSuccessMsg(
        order.customerName + " -> " + statusLabel("CANCELLED", lang)
      );
      await loadOrders();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Error");
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleQuickAttempt(order: OrderItem) {
    setUpdatingId(order.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/orders", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-store-secret": webhookSecret,
          "x-locale": lang,
        },
        body: JSON.stringify({
          storeSecret: webhookSecret,
          locale: lang,
          orderId: order.id,
          channel: "PHONE",
          actionNote: "Quick call attempt #" + (order.recoveryAttempts + 1),
          outcome: "ATTEMPTED",
          incrementAttempt: true,
        }),
      });
      if (!res.ok) throw new Error("Attempt error");
      setSuccessMsg(
        order.customerName +
          " (" +
          t.attempts +
          ": " +
          (order.recoveryAttempts + 1) +
          ")"
      );
      await loadOrders();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Error");
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleBulkStatus() {
    if (!selectedIds.length) return;
    setBulkApplying(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      for (const orderId of selectedIds) {
        const res = await fetch("/api/orders", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "x-store-secret": webhookSecret,
            "x-locale": lang,
          },
          body: JSON.stringify({
            storeSecret: webhookSecret,
            locale: lang,
            orderId,
            status: bulkStatus,
            confirmationNotes: "BULK: " + bulkStatus,
            channel: "SYSTEM",
            actionNote: "BULK -> " + bulkStatus,
            outcome: bulkStatus,
          }),
        });
        if (!res.ok) throw new Error("Bulk error");
      }
      const countDone = selectedIds.length;
      setSelectedIds([]);
      setSuccessMsg(statusLabel(bulkStatus, lang) + " (" + countDone + ")");
      await loadOrders();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Error");
    } finally {
      setBulkApplying(false);
    }
  }

  async function handleSaveDetails(order: OrderItem) {
    setUpdatingId(order.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const note = (noteText[order.id] || "").trim();
      const ch = noteChannel[order.id] || "PHONE";
      const car = cleanCarrierLabel(
        carrierDraft[order.id] ?? order.carrierName ?? "Yalidine"
      );
      const rawTrk = (
        trackingDraft[order.id] ??
        order.trackingCode ??
        ""
      ).trim();
      const trk = buildCarrierTrackingCode(car, rawTrk);
      setTrackingDraft((p) => ({ ...p, [order.id]: trk }));

      const res = await fetch("/api/orders", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-store-secret": webhookSecret,
          "x-locale": lang,
        },
        body: JSON.stringify({
          storeSecret: webhookSecret,
          locale: lang,
          orderId: order.id,
          trackingCode: trk,
          carrierName: car,
          confirmationNotes: note || order.confirmationNotes,
          channel: ch,
          actionNote: note || (car + " | " + (trk || "-")),
          outcome: "UPDATED",
          incrementAttempt: Boolean(note),
        }),
      });
      if (!res.ok) throw new Error("Save error");
      setNoteText((p) => ({ ...p, [order.id]: "" }));
      setSuccessMsg(`${car} — ${trk}`);
      await loadOrders();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Error");
    } finally {
      setUpdatingId(null);
    }
  }

  const settingsAvailable = Boolean(
    settingsKey && settingsKey === webhookSecret
  );
  const activeDeliverySettings = settingsAvailable
    ? deliverySettings.filter((carrier) => carrier.active)
    : [];
  const phoneIsBlacklisted =
    settingsAvailable &&
    Boolean(cleanDigits(customerPhone)) &&
    blacklist.some(
      (phone) => cleanDigits(phone) === cleanDigits(customerPhone)
    );
  const chosenCarrierName =
    selectedCarrier === "CUSTOM" ? customCarrier.trim() : selectedCarrier;
  const chosenCarrierSettings = settingsAvailable
    ? deliverySettings.find(
        (carrier) =>
          carrier.name.toLowerCase() === chosenCarrierName.toLowerCase()
      )
    : undefined;
  const selectableCarriers = Array.from(
    new Set(
      [
        ...Object.keys(carrierConfigs),
        ...(settingsAvailable ? deliverySettings.map((c) => c.name) : []),
        ...CARRIERS.filter((c) => c !== "CUSTOM"),
        ...orders.map((o) => o.carrierName || ""),
      ]
        .map((name) => cleanCarrierLabel(name))
        .filter((name) => Boolean(name && name !== "غير محدد"))
    )
  );
  const activeCarriers = Array.from(
    new Set(
      orders
        .map((o) => o.carrierName)
        .filter((c): c is string => Boolean(c && c.trim()))
    )
  );
  const readyApiCount = Object.values(carrierConfigs).filter(
    (c) => c.enabled && Boolean(c.apiKey.trim() || c.apiSecret.trim())
  ).length;

  function getCustomerHistory(order: OrderItem) {
    const pKey = cleanDigits(order.customerPhone);
    const nKey = normName(order.customerName);
    const matches = orders.filter((other) => {
      const samePhone = pKey && cleanDigits(other.customerPhone) === pKey;
      const sameName = !pKey && nKey && normName(other.customerName) === nKey;
      return samePhone || sameName;
    });
    const prevReturns = matches.filter(
      (m) => m.id !== order.id && m.status === "RETURNED"
    ).length;
    return {
      totalMatches: matches.length,
      prevReturns,
      isRepeat: matches.length > 1,
    };
  }

  const periodOrders = orders.filter((o) => matchesPeriod(o.createdAt, period));

  const filtered = periodOrders.filter((o) => {
    const q = searchTerm.trim().toLowerCase();
    const okS =
      !q ||
      o.customerName.toLowerCase().includes(q) ||
      o.customerPhone.toLowerCase().includes(q) ||
      o.wilayaName.toLowerCase().includes(q) ||
      String(o.wilayaCode).includes(q) ||
      (o.trackingCode || "").toLowerCase().includes(q) ||
      (o.carrierName || "").toLowerCase().includes(q) ||
      o.productSummary.toLowerCase().includes(q);
    const okR = riskFilter === "ALL" || o.riskLevel === riskFilter;
    const okSt = statusFilter === "ALL" || o.status === statusFilter;
    const okC =
      carrierFilter === "ALL" || (o.carrierName || "") === carrierFilter;
    const okW = wilayaFilter === null || o.wilayaCode === wilayaFilter;
    const hist = getCustomerHistory(o);
    const okRep = !repeatOnly || hist.isRepeat || hist.prevReturns > 0;
    return okS && okR && okSt && okC && okW && okRep;
  });
const [recentlyMovedIds, setRecentlyMovedIds] = useState<string[]>([]);
const moveTimersRef = React.useRef(new Map<string, number>());
type UndoOrderToast = {
  orderId: string;
  customerName: string;
  fromStatus: KanbanOrderStatus;
  toStatus: "RETURNED" | "CANCELLED";
};

const [undoToast, setUndoToast] = useState<UndoOrderToast | null>(null);
const undoTimerRef = React.useRef<number | null>(null);

const clearUndoTimer = React.useCallback(() => {
  if (undoTimerRef.current !== null) {
    window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = null;
  }
}, []);

useEffect(() => {
  return () => clearUndoTimer();
}, [clearUndoTimer]);
useEffect(() => {
  const timers = moveTimersRef.current;
  return () => {
    timers.forEach((timerId: number) => window.clearTimeout(timerId));
    timers.clear();
  };
}, []);
  const filteredIds = useMemo(
    () => new Set(filtered.map((order) => order.id)),
    [filtered]
  );

  const boardOrders = useMemo(() => {
    const recentSet = new Set(recentlyMovedIds);
    return periodOrders.filter(
      (order) =>
        filteredIds.has(order.id) ||
        order.id === updatingId ||
        recentSet.has(order.id)
    );
  }, [periodOrders, filteredIds, updatingId, recentlyMovedIds]);
  const allFilteredSelected =
    filtered.length > 0 && filtered.every((o) => selectedIds.includes(o.id));

  function toggleSelectAllFiltered() {
    if (allFilteredSelected) {
      setSelectedIds((prev) =>
        prev.filter((id) => !filtered.some((o) => o.id === id))
      );
    } else {
      const merged = Array.from(
        new Set([...selectedIds, ...filtered.map((o) => o.id)])
      );
      setSelectedIds(merged);
    }
  }

  function handleExportCsv() {
    const headers = [
      "ID",
      "Customer",
      "Phone",
      "WilayaCode",
      "Wilaya",
      "Commune",
      "Product",
      "AmountDZD",
      "Carrier",
      "TrackingCode",
      "Status",
      "RiskLevel",
      "RiskScore",
      "Attempts",
    ];
    const rows = filtered.map((o) =>
      [
        csvCell(o.id),
        csvCell(o.customerName),
        csvCell(o.customerPhone),
        csvCell(o.wilayaCode),
        csvCell(o.wilayaName),
        csvCell(o.communeName || ""),
        csvCell(o.productSummary),
        csvCell(o.totalAmountDzd),
        csvCell(cleanCarrierLabel(o.carrierName)),
        csvCell(o.trackingCode || ""),
        csvCell(o.status),
        csvCell(o.riskLevel),
        csvCell(o.riskScore),
        csvCell(o.recoveryAttempts),
      ].join(",")
    );
    const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateTag = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = "smart-radar-orders-" + dateTag + ".csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setSuccessMsg("CSV (" + filtered.length + ")");
  }

  const carrierStats = activeCarriers.map((car) => {
    const list = periodOrders.filter((o) => (o.carrierName || "") === car);
    const retList = list.filter((o) => o.status === "RETURNED");
    const totalDzd = list.reduce((s, o) => s + o.totalAmountDzd, 0);
    return {
      name: car,
      count: list.length,
      returns: retList.length,
      totalDzd,
    };
  });

  const wilayaMap = new Map<
    number,
    { code: number; name: string; count: number; returns: number; retDzd: number }
  >();
  for (const o of periodOrders) {
    const cur = wilayaMap.get(o.wilayaCode) || {
      code: o.wilayaCode,
      name: o.wilayaName,
      count: 0,
      returns: 0,
      retDzd: 0,
    };
    cur.count += 1;
    if (o.status === "RETURNED") {
      cur.returns += 1;
      cur.retDzd += o.totalAmountDzd;
    }
    wilayaMap.set(o.wilayaCode, cur);
  }
  const wilayaStats = Array.from(wilayaMap.values()).sort(
    (a, b) => b.returns - a.returns || b.retDzd - a.retDzd || b.count - a.count
  );

  const pendingCount = periodOrders.filter(
    (o) => o.status === "PENDING_CONFIRMATION"
  ).length;
  const highRiskCount = periodOrders.filter((o) => o.riskLevel === "HIGH").length;
  const confirmedCount = periodOrders.filter((o) =>
    isOrderConfirmedOrBeyond(o.status)
  ).length;
  const confirmPct = periodOrders.length
    ? Math.round((confirmedCount / periodOrders.length) * 100)
    : 0;
  const deliveredOrders = periodOrders.filter((o) => o.status === "DELIVERED");
  const deliveredDzd = deliveredOrders.reduce((s, o) => s + o.totalAmountDzd, 0);
  const returnedOrders = periodOrders.filter((o) => o.status === "RETURNED");
  const returnedDzd = returnedOrders.reduce((s, o) => s + o.totalAmountDzd, 0);
  const netSpreadDzd = deliveredDzd - returnedDzd;
  const estReturnShipLossDzd = returnedOrders.length * returnShipFeeDzd;
  const shownDzd = filtered.reduce((s, o) => s + o.totalAmountDzd, 0);

  return (
    <div dir={lang === "ar" ? "rtl" : "ltr"} className="min-h-screen">
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #smart-radar-print-sheet, #smart-radar-print-sheet * { visibility: visible; }
          #smart-radar-print-sheet {
            position: fixed;
            inset: 0;
            background: #ffffff;
            color: #0f172a;
            padding: 24px;
          }
        }
      `}</style>

      {printOrder && (
        <div
          id="smart-radar-print-sheet"
          className="hidden print:block space-y-4 text-sm bg-white text-slate-900"
        >
          <div className="flex items-center justify-between border-b-2 border-slate-900 pb-2">
            <div className="text-lg font-bold">{t.printCardTitle}</div>
            <div className="text-xs font-semibold">
              {new Date().toLocaleDateString("en-GB")} | #
              {printOrder.id
                .replace(/[^a-zA-Z0-9]/g, "")
                .slice(-8)
                .toUpperCase()}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 border border-slate-400 p-3 rounded">
            <div>
              <div className="text-xs text-slate-600">{t.amt} (COD)</div>
              <div className="text-2xl font-extrabold">
                {printOrder.totalAmountDzd.toLocaleString("en-US")} DZD
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-600">{t.wilCar}</div>
              <div className="text-base font-bold">
                {printOrder.wilayaCode} - {printOrder.wilayaName}
              </div>
              <div className="text-sm font-semibold">
                {printOrder.communeName || printOrder.commune || "غير محددة"}
              </div>
            </div>
          </div>

          <div className="space-y-1.5 border border-slate-300 p-3 rounded">
            <div>
              <strong>{t.name}:</strong> {printOrder.customerName}
            </div>
            <div>
              <strong>{lang === "ar" ? "رقم الهاتف" : "Téléphone"}:</strong>{" "}
              <span dir="ltr">{printOrder.customerPhone}</span>
            </div>
            <div>
              <strong>{t.product}:</strong> {printOrder.productSummary}
              {printOrder.quantity && printOrder.quantity > 1
                ? ` (${lang === "ar" ? "الكمية" : "Qté"}: ${printOrder.quantity})`
                : ""}
            </div>
            <div>
              <strong>
                {lang === "ar" ? "شركة التوصيل" : "Transporteur"}:
              </strong>{" "}
              {cleanCarrierLabel(printOrder.carrierName)} |{" "}
              <strong>{lang === "ar" ? "رقم التتبع" : "Suivi"}:</strong>{" "}
              <span dir="ltr">
                {cleanTrackingCode(printOrder.trackingCode)}
              </span>
            </div>
            <div>
              <strong>{t.status}:</strong> {statusLabel(printOrder.status, lang)}
              {printOrder.status === "PENDING_CONFIRMATION" &&
                ` (${t.unverifiedBadge})`}
              {printOrder.status === "CONFIRMED" && ` (${t.verifiedBadge})`}
            </div>
            {(printOrder.confirmationNotes || printOrder.deliveryNote) && (
              <div>
                <strong>{t.logTitle}:</strong>{" "}
                {printOrder.confirmationNotes || printOrder.deliveryNote}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="print:hidden">
        <RadarWorkspaceShell
          brandName={lang === "ar" ? "الرادار الذكي" : "Smart Radar"}
          lang={lang}
          onToggleLang={switchLang}
          activeNav={activeNav}
          onSelectNav={handleSelectWorkspaceNav}
          period={period}
          onChangePeriod={setPeriod}
          onOpenFilter={() => setShowManualOrderForm((v) => !v)}
          subscriptionSlot={
            <SubscriptionStatusBar
              key={subscriptionRefreshKey}
              storeSecret={webhookSecret || initialStoreSecret}
              onOpenSubscription={handleOpenSubscription}
            />
          }
        >
          <div className="space-y-6 text-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/95 p-4">
              <div>
                <h1 className="text-xl font-bold text-white sm:text-2xl">
                  {t.title}
                </h1>
                <p className="text-sm text-slate-400">{t.sub}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="/register"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
                >
                  {lang === "ar" ? "حساب وتجربة 7 أيام" : "Compte & Essai 7j"}
                </a>
                <button
                  type="button"
                  aria-expanded={showMerchantSettings}
                  onClick={() => {
                    const next = !showMerchantSettings;
                    setShowMerchantSettings(next);
                    setShowSubscriptionView(false);
                    setActiveNav(next ? "settings" : "dashboard");
                  }}
                  className="rounded-lg bg-cyan-700 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-600"
                >
                  {lang === "ar" ? "إعدادات المتجر" : "Paramètres boutique"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCarrierSettings((v) => !v)}
                  className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium"
                >
                  {t.carrierSettingsBtn} ({readyApiCount})
                </button>
                <button
                  type="button"
                  onClick={() => setShowWebhookPanel((v) => !v)}
                  className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium"
                >
                  {t.webhookBtn}
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium"
                >
                  {t.exportCsv} ({filtered.length})
                </button>
                <button
                  type="button"
                  onClick={() => void loadOrders()}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium"
                >
                  {t.refresh}
                </button>
              </div>
            </div>

            {showSubscriptionView ? (
              <MerchantSubscriptionView
                storeSecret={webhookSecret || initialStoreSecret}
                onBackToPlatform={() => {
                  setShowSubscriptionView(false);
                  setActiveNav("dashboard");
                }}
                onSubmitted={handleSubscriptionSubmitted}
              />
            ) : showMerchantSettings ? (
              <MerchantSettingsPanel
                initialSecret={webhookSecret || initialStoreSecret}
                lang={lang}
              />
            ) : null}

            {showCarrierSettings && (
              <form
                onSubmit={handleSaveCarrierConfig}
                className="rounded-xl bg-slate-900 border border-violet-700/60 p-4 space-y-3"
              >
                <div>
                  <div className="text-sm font-semibold text-white">
                    {t.carrierSettingsTitle}
                  </div>
                  <div className="text-xs text-slate-400">
                    {t.carrierSettingsSub}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      {t.selectCarrierCfg}
                    </label>
                    <select
                      value={activeCfgCarrier}
                      onChange={(e) =>
                        loadCarrierForm(e.target.value, carrierConfigs)
                      }
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    >
                      {CARRIERS.filter((c) => c !== "CUSTOM").map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      {t.apiKeyLabel}
                    </label>
                    <input
                      placeholder="API Key / Bearer Token"
                      value={cfgApiKey}
                      onChange={(e) => setCfgApiKey(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      {t.apiSecretLabel}
                    </label>
                    <input
                      placeholder="API ID / Hub / Store"
                      value={cfgApiSecret}
                      onChange={(e) => setCfgApiSecret(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      {t.deliveryModeLabel}
                    </label>
                    <select
                      value={cfgMode}
                      onChange={(e) =>
                        setCfgMode(e.target.value as DeliveryMode)
                      }
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    >
                      <option value="HOME">{t.modeHome}</option>
                      <option value="STOP_DESK">{t.modeStopDesk}</option>
                    </select>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={cfgEnabled}
                      onChange={(e) => setCfgEnabled(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-950"
                    />
                    <span>{t.enableCarrierCfg}</span>
                  </label>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium"
                  >
                    {t.saveCarrierCfg}
                  </button>
                </div>
              </form>
            )}

            {showWebhookPanel && (
              <div className="rounded-xl bg-slate-900 border border-cyan-700/60 p-4 space-y-3">
                <div>
                  <div className="text-sm font-semibold text-white">
                    {t.webhookTitle}
                  </div>
                  <div className="text-xs text-slate-400">{t.webhookSub}</div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      {t.webhookUrlLabel}
                    </label>
                    <input
                      readOnly
                      value={webhookUrlState}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-cyan-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      {t.webhookKeyLabel}
                    </label>
                    <input
                      value={webhookSecret}
                      disabled={showMerchantSettings}
                      onChange={(e) => setWebhookSecret(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyText(webhookUrlState)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-cyan-200"
                  >
                    {t.copyBtn} URL
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(webhookSecret)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-cyan-200"
                  >
                    {t.copyBtn} Secret
                  </button>
                </div>
                <div className="space-y-1 pt-2">
                  <div className="text-xs text-slate-400">{t.payloadHint}</div>
                  <pre
                    className="rounded-lg bg-slate-950 border border-slate-800 p-3 text-[11px] text-emerald-300 overflow-x-auto"
                    dir="ltr"
                  >{`{
"storeSecret": "${webhookSecret}",
"customerName": "",
"customerPhone": "",
"wilayaCode": "",
"wilayaName": "",
"communeName": "",
"productSummary": "",
"totalAmountDzd": "",
"carrierName": "",
"trackingCode": ""
}`}</pre>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleGenerateStoreSecret}
                    disabled={showMerchantSettings}
                    className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-cyan-700/60 text-cyan-200 text-sm font-medium disabled:opacity-50"
                  >
                    {t.generateSecretBtn}
                  </button>
                  <button
                    type="button"
                    disabled={testingWebhook}
                    onClick={() => void handleTestStoreWebhook()}
                    className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-sm font-medium"
                  >
                    {testingWebhook ? t.testingWebhook : t.testWebhookBtn}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl bg-slate-900 border border-slate-800 p-4">
                <div className="text-xs text-slate-400">{t.shownTotal}</div>
                <div className="text-2xl font-bold mt-1">
                  {filtered.length} / {periodOrders.length}
                </div>
                <div className="text-xs text-emerald-400 mt-1">
                  {t.confRate}: {confirmPct}%
                </div>
              </div>

              <div className="rounded-xl bg-slate-900 border border-slate-800 p-4">
                <div className="text-xs text-slate-400">{t.highRisk}</div>
                <div className="text-2xl font-bold text-rose-400 mt-1">
                  {highRiskCount}
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  {t.blockedCount}: {settingsAvailable ? blacklist.length : "—"}
                </div>
              </div>

              <div className="rounded-xl bg-slate-900 border border-slate-800 p-4">
                <div className="text-xs text-slate-400">
                  {t.returnedVal} ({returnedOrders.length})
                </div>
                <div className="text-2xl font-bold text-amber-400 mt-1">
                  {returnedDzd.toLocaleString("en-US")} DZD
                </div>
                <div className="text-xs text-slate-400 mt-1">{t.returnTrack}</div>
              </div>

              <div className="rounded-xl bg-slate-900 border border-slate-800 p-4">
                <div className="text-xs text-slate-400">{t.shownVal}</div>
                <div className="text-2xl font-bold text-sky-400 mt-1">
                  {shownDzd.toLocaleString("en-US")} DZD
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  {t.activeCarriers}:{" "}
                  {settingsAvailable ? activeDeliverySettings.length : "—"}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-center">
              <div>
                <div className="text-xs text-slate-400">
                  {t.deliveredVal} ({deliveredOrders.length})
                </div>
                <div className="text-xl font-bold text-emerald-400 mt-1">
                  {deliveredDzd.toLocaleString("en-US")} DZD
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">{t.netSpread}</div>
                <div
                  className={`text-xl font-bold mt-1 ${
                    netSpreadDzd >= 0 ? "text-sky-300" : "text-rose-400"
                  }`}
                >
                  {netSpreadDzd.toLocaleString("en-US")} DZD
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">
                  {t.estReturnShipLoss}
                </div>
                <div className="text-xl font-bold text-amber-300 mt-1">
                  {settingsAvailable
                    ? `${estReturnShipLossDzd.toLocaleString("en-US")} DZD`
                    : "—"}
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  {t.returnShipCostLabel}
                </label>
                {editingReturnFee ? (
                  <div className="flex items-center gap-1.5 rounded-lg border border-cyan-700/70 bg-slate-950 px-2 py-1 text-sm">
                    <input
                      type="number"
                      min={0}
                      value={returnFeeDraft}
                      onChange={(e) => setReturnFeeDraft(e.target.value)}
                      className="w-24 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={savingReturnFee}
                      onClick={() => void handleSaveReturnShipFee()}
                      className="rounded bg-emerald-600 hover:bg-emerald-500 px-2 py-1 text-xs text-white"
                    >
                      {savingReturnFee ? "..." : lang === "ar" ? "حفظ" : "OK"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingReturnFee(false)}
                      className="rounded bg-slate-800 hover:bg-slate-700 px-2 py-1 text-xs text-slate-300"
                    >
                      {lang === "ar" ? "إلغاء" : "Annuler"}
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm">
                    <span>
                      {settingsKey && settingsKey === webhookSecret
                        ? `${returnShipFeeDzd} DZD`
                        : lang === "ar"
                          ? "غير متصل"
                          : "Non connecté"}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setReturnFeeDraft(String(returnShipFeeDzd ?? 0));
                        setEditingReturnFee(true);
                      }}
                      className="text-cyan-300 underline"
                    >
                      {lang === "ar" ? "تعديل" : "Modifier"}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {carrierStats.length > 0 && (
              <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-3">
                <div className="text-sm font-semibold text-white">
                  {t.carrierPerf}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {carrierStats.map((st) => (
                    <button
                      key={st.name}
                      type="button"
                      onClick={() =>
                        setCarrierFilter(
                          carrierFilter === st.name ? "ALL" : st.name
                        )
                      }
                      className="text-start rounded-lg bg-slate-950 hover:bg-slate-800/70 border border-slate-800 p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-sky-400">
                          {st.name}
                        </span>
                        <span className="text-xs text-slate-300">
                          {st.count} {t.ordersWord}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400">
                        {st.totalDzd.toLocaleString("en-US")} DZD
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-amber-400">
                          {t.returnedWord}: {st.returns}
                        </span>
                        <span
                          className={
                            isCarrierReady(st.name)
                              ? "text-emerald-400"
                              : "text-slate-500"
                          }
                        >
                          {isCarrierReady(st.name)
                            ? t.configuredBadge
                            : t.notConfiguredBadge}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {wilayaStats.length > 0 && (
              <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-white">
                    {t.wilayaRadar}
                  </div>
                  {wilayaFilter !== null && (
                    <button
                      type="button"
                      onClick={() => setWilayaFilter(null)}
                      className="text-xs px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300"
                    >
                      {t.clearWilaya} ({wilayaFilter})
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {wilayaStats.slice(0, 8).map((ws) => {
                    const active = wilayaFilter === ws.code;
                    return (
                      <button
                        key={ws.code}
                        type="button"
                        onClick={() =>
                          setWilayaFilter(active ? null : ws.code)
                        }
                        className={`text-start rounded-lg p-3 space-y-1 border ${
                          active
                            ? "bg-indigo-950/60 border-indigo-500"
                            : "bg-slate-950 hover:bg-slate-800/70 border-slate-800"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-white">
                            {ws.code} - {ws.name}
                          </span>
                          <span className="text-xs text-slate-300">
                            {ws.count} {t.ordersWord}
                          </span>
                        </div>
                        <div className="text-[11px] text-amber-400">
                          {t.returnedWord}: {ws.returns} (
                          {ws.retDzd.toLocaleString("en-US")} DZD)
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowManualOrderForm((v) => !v)}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium"
              >
                + {t.newOrder}
              </button>
            </div>

            {showManualOrderForm && (
              <form
                onSubmit={handleCreateOrder}
                className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-3"
              >
                <div className="text-sm font-semibold text-white">
                  {t.newOrder}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <input
                    required
                    placeholder={t.name}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                  />
                  <input
                    required
                    type="tel"
                    aria-label={t.phone}
                    aria-describedby={
                      phoneIsBlacklisted
                        ? "blacklisted-phone-warning"
                        : undefined
                    }
                    placeholder={t.phone}
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                  />
                  <input
                    required
                    type="number"
                    min={1}
                    max={69}
                    placeholder={t.wCode}
                    value={wilayaCode}
                    onChange={(e) => {
                      const v = e.target.value;
                      setWilayaCode(v);
                      const found = WILAYAS_DZ[Number(v)];
                      if (found) {
                        setWilayaName(lang === "ar" ? found.ar : found.fr);
                      }
                    }}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                  />
                  <input
                    required
                    placeholder={t.wName}
                    value={wilayaName}
                    onChange={(e) => setWilayaName(e.target.value)}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                  />
                  <input
                    placeholder={t.commune}
                    value={communeName}
                    onChange={(e) => setCommuneName(e.target.value)}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                  />
                  <input
                    required
                    placeholder={t.product}
                    value={productSummary}
                    onChange={(e) => setProductSummary(e.target.value)}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                  />
                  <input
                    required
                    type="number"
                    placeholder={t.amount}
                    value={totalAmountDzd}
                    onChange={(e) => setTotalAmountDzd(e.target.value)}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                  />
                  <select
                    aria-label={
                      lang === "ar" ? "شركة التوصيل" : "Transporteur"
                    }
                    value={selectedCarrier}
                    onChange={(e) => setSelectedCarrier(e.target.value)}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                  >
                    {settingsAvailable ? (
                      <>
                        {selectedCarrier !== "CUSTOM" &&
                          !deliverySettings.some(
                            (carrier) => carrier.name === selectedCarrier
                          ) && (
                            <option value={selectedCarrier} disabled>
                              {selectedCarrier}
                            </option>
                          )}
                        {deliverySettings.map((carrier) => (
                          <option
                            key={carrier.name}
                            value={carrier.name}
                            disabled={!carrier.active}
                          >
                            {carrier.name}
                            {!carrier.active
                              ? lang === "ar"
                                ? " (غير مفعّلة)"
                                : " (désactivé)"
                              : ""}
                          </option>
                        ))}
                        <option value="CUSTOM">{t.customOpt}</option>
                      </>
                    ) : (
                      CARRIERS.map((carrier) => (
                        <option key={carrier} value={carrier}>
                          {carrier === "CUSTOM" ? t.customOpt : carrier}
                        </option>
                      ))
                    )}
                  </select>
                  {selectedCarrier === "CUSTOM" && (
                    <input
                      required
                      placeholder={t.customCar}
                      value={customCarrier}
                      onChange={(e) => setCustomCarrier(e.target.value)}
                      className="rounded-lg bg-slate-950 border border-amber-500/60 px-3 py-2 text-sm"
                    />
                  )}
                  <input
                    placeholder={t.tracking}
                    value={trackingCode}
                    onChange={(e) => setTrackingCode(e.target.value)}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                  />
                </div>
                {phoneIsBlacklisted && (
                  <p
                    id="blacklisted-phone-warning"
                    role="alert"
                    className="rounded-lg border border-rose-700 bg-rose-950 px-4 py-3 text-sm text-rose-200"
                  >
                    {lang === "ar"
                      ? "تنبيه: رقم الهاتف مدرج في القائمة السوداء لهذا المتجر. راجع الطلب قبل المتابعة."
                      : "Attention : ce numéro figure sur la liste noire de cette boutique. Vérifiez la commande avant de continuer."}
                  </p>
                )}
                {!settingsAvailable ? (
                  <p className="text-sm text-amber-200">
                    {lang === "ar"
                      ? "حمّل إعدادات المتجر للتحقق من القائمة السوداء ورسوم التوصيل."
                      : "Chargez les paramètres de la boutique pour vérifier la liste noire et les frais de livraison."}
                  </p>
                ) : chosenCarrierSettings ? (
                  <p className="text-sm text-slate-300">
                    {lang === "ar"
                      ? "رسوم التوصيل التقديرية حسب الإعدادات الحالية:"
                      : "Frais de livraison estimés selon les paramètres actuels :"}{" "}
                    {chosenCarrierSettings.defaultFeeDzd.toLocaleString("en-US")}{" "}
                    DZD{" "}
                    {!chosenCarrierSettings.active &&
                      (lang === "ar"
                        ? "— الشركة غير مفعّلة"
                        : "— transporteur désactivé")}
                  </p>
                ) : (
                  <p className="text-sm text-amber-200">
                    {lang === "ar"
                      ? "لا توجد رسوم محفوظة لشركة التوصيل المحددة."
                      : "Aucun tarif enregistré pour ce transporteur."}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium"
                >
                  {submitting ? t.saving : t.save}
                </button>
              </form>
            )}

            <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  placeholder={t.search}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                />
                <select
                  value={carrierFilter}
                  onChange={(e) => setCarrierFilter(e.target.value)}
                  className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                >
                  <option value="ALL">{t.allCarriers}</option>
                  {activeCarriers.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={riskFilter}
                  onChange={(e) => setRiskFilter(e.target.value)}
                  className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                >
                  <option value="ALL">{t.allRisk}</option>
                  <option value="LOW">LOW</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HIGH">HIGH</option>
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                >
                  <option value="ALL">{t.allStatus}</option>
                  {STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {statusLabel(st, lang)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={repeatOnly}
                      onChange={(e) => setRepeatOnly(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-950"
                    />
                    <span>{t.repeatOnly}</span>
                  </label>

                  <button
                    type="button"
                    onClick={() =>
                      setStatusFilter(
                        statusFilter === "PENDING_CONFIRMATION"
                          ? "ALL"
                          : "PENDING_CONFIRMATION"
                      )
                    }
                    className={`px-3 py-1 rounded-lg text-xs border ${
                      statusFilter === "PENDING_CONFIRMATION"
                        ? "bg-amber-600 border-amber-400 text-white font-medium"
                        : "bg-slate-950 hover:bg-slate-800 border-amber-700/60 text-amber-200"
                    }`}
                  >
                    {statusFilter === "PENDING_CONFIRMATION"
                      ? t.allQuickFilter
                      : t.pendingQuickFilter + " (" + pendingCount + ")"}
                  </button>
                </div>

                {selectedIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 bg-slate-950 border border-indigo-700/60 rounded-lg px-3 py-1.5">
                    <span className="text-xs text-indigo-300 font-medium">
                      {selectedIds.length} {t.selectedCount}
                    </span>
                    <select
                      value={bulkStatus}
                      onChange={(e) => setBulkStatus(e.target.value)}
                      className="rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs"
                    >
                      {STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {statusLabel(st, lang)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={bulkApplying}
                      onClick={() => void handleBulkStatus()}
                      className="px-3 py-1 rounded bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs text-white font-medium"
                    >
                      {bulkApplying ? t.applyingBulk : t.applyBulk}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-300"
                    >
                      {t.clearSelection}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {successMsg && (
              <div className="rounded-lg bg-emerald-950/60 border border-emerald-700 px-4 py-3 text-sm text-emerald-200">
                {successMsg}
              </div>
            )}

            {errorMsg && (
              <div className="rounded-lg bg-rose-950/60 border border-rose-700 px-4 py-3 text-sm text-rose-200">
                {errorMsg}
              </div>
            )}

            {loading ? (
              <div className="rounded-xl bg-slate-900 border border-slate-800 p-8 text-center text-slate-400">
                {t.loading}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-sm font-bold text-white">
                    {lang === "ar"
                      ? "\u0644\u0648\u062d\u0629 \u062d\u0627\u0644\u0627\u062a \u0627\u0644\u0637\u0644\u0628\u0627\u062a"
                      : "Tableau des statuts"}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setOrdersViewMode("board")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                        ordersViewMode === "board"
                          ? "bg-indigo-600 border-indigo-400 text-white"
                          : "bg-slate-900 border-slate-700 text-slate-300"
                      }`}
                    >
                      {lang === "ar" ? "\u0623\u0639\u0645\u062f\u0629" : "Colonnes"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrdersViewMode("table")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                        ordersViewMode === "table"
                          ? "bg-indigo-600 border-indigo-400 text-white"
                          : "bg-slate-900 border-slate-700 text-slate-300"
                      }`}
                    >
                      {lang === "ar" ? "\u062c\u062f\u0648\u0644" : "Tableau"}
                    </button>
                  </div>
                </div>

                {ordersViewMode === "board" ? (
                 <OrdersKanbanBoard
                lang={lang}
                orders={boardOrders}
                updatingOrderId={updatingId}
                onStatusChange={(orderId, nextStatus: KanbanOrderStatus) => {
                  void handleKanbanStatusChange(orderId, nextStatus);
                }}
              />
                ) : (
                  <div className="overflow-x-auto rounded-xl bg-slate-900 border border-slate-800">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-900/90 border-b border-slate-800 text-slate-400">
                        <tr>
                          <th className="p-3 w-10">
                            <input
                              type="checkbox"
                              checked={allFilteredSelected}
                              onChange={toggleSelectAllFiltered}
                              className="rounded border-slate-700 bg-slate-950"
                            />
                          </th>
                          <th className="p-3">{t.cust}</th>
                          <th className="p-3">{t.wilCar}</th>
                          <th className="p-3">{t.prod}</th>
                          <th className="p-3">{t.amt}</th>
                          <th className="p-3">{t.risk}</th>
                          <th className="p-3">{t.status}</th>
                          <th className="p-3">{t.contact}</th>
                          <th className="p-3">{t.logs}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {filtered.map((order) => {
                          const isChecked = selectedIds.includes(order.id);
                          const isBlocked =
                            settingsAvailable &&
                            blacklist.some(
                              (phone) =>
                                cleanDigits(phone) ===
                                cleanDigits(order.customerPhone)
                            );
                          const deliveryFee = settingsAvailable
                            ? deliverySettings.find(
                                (carrier) =>
                                  carrier.name.toLowerCase() ===
                                  (order.carrierName || "").toLowerCase()
                              )?.defaultFeeDzd
                            : undefined;
                          const hist = getCustomerHistory(order);
                          const waNum = waPhone(order.customerPhone);
                          const selectedTpl: WaTplKey =
                            waTemplateByOrder[order.id] || "CONFIRM";
                          const waMsg = encodeURIComponent(
                            buildWaMessage(order, selectedTpl, lang)
                          );
                          const currentOrderCarrier = cleanCarrierLabel(
                            carrierDraft[order.id] ?? order.carrierName ?? ""
                          );

                          return (
                            <React.Fragment key={order.id}>
                              <tr className="hover:bg-slate-800/40 align-top">
                                <td className="p-3">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => toggleSelect(order.id)}
                                    className="rounded border-slate-700 bg-slate-950"
                                  />
                                </td>
                                <td className="p-3">
                                  <div className="font-medium text-white">
                                    {order.customerName}
                                  </div>
                                  <div className="text-xs text-slate-400">
                                    {order.customerPhone}
                                  </div>
                                  <div className="flex flex-wrap gap-1 mt-1">
                                    {hist.isRepeat && (
                                      <span className="inline-block px-2 py-0.5 rounded bg-indigo-950 border border-indigo-700 text-[11px] text-indigo-200">
                                        {t.repeatBadge} ({hist.totalMatches})
                                      </span>
                                    )}
                                    {hist.prevReturns > 0 && (
                                      <span className="inline-block px-2 py-0.5 rounded bg-amber-950 border border-amber-700 text-[11px] text-amber-200">
                                        {t.prevReturnBadge} ({hist.prevReturns})
                                      </span>
                                    )}
                                    {isBlocked && (
                                      <span className="inline-block px-2 py-0.5 rounded bg-rose-950 border border-rose-700 text-[11px] text-rose-300">
                                        {t.blocked}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-500 mt-1">
                                    {t.attempts}: {order.recoveryAttempts}
                                  </div>
                                </td>
                                <td className="p-3">
                                  <div>
                                    {order.wilayaCode} - {order.wilayaName}
                                  </div>
                                  <div className="text-xs text-slate-400">
                                    {order.communeName || "-"}
                                  </div>
                                  <div className="mt-1.5">
                                    <select
                                      aria-label={
                                        lang === "ar"
                                          ? "شركة التوصيل للطلب"
                                          : "Transporteur"
                                      }
                                      disabled={updatingId === order.id}
                                      value={
                                        currentOrderCarrier &&
                                        currentOrderCarrier !== "غير محدد"
                                          ? currentOrderCarrier
                                          : selectableCarriers[0] || "Yalidine"
                                      }
                                      onChange={(e) =>
                                        void handleInlineCarrierChange(
                                          order,
                                          e.target.value
                                        )
                                      }
                                      className="rounded bg-slate-950 border border-slate-700 px-2 py-1 text-[11px] text-sky-300 max-w-[165px]"
                                    >
                                      {currentOrderCarrier &&
                                        currentOrderCarrier !== "غير محدد" &&
                                        !selectableCarriers.includes(
                                          currentOrderCarrier
                                        ) && (
                                          <option value={currentOrderCarrier}>
                                            {currentOrderCarrier}
                                          </option>
                                        )}
                                      {selectableCarriers.map((carName) => (
                                        <option key={carName} value={carName}>
                                          {carName}
                                        </option>
                                      ))}
                                    </select>
                                    {order.trackingCode && (
                                      <div className="text-[11px] text-slate-400 mt-0.5">
                                        {order.trackingCode}
                                      </div>
                                    )}
                                  </div>
                                  {deliveryFee !== undefined && (
                                    <div className="mt-1 text-xs text-slate-300">
                                      {lang === "ar"
                                        ? "توصيل تقديري"
                                        : "Livraison estimée"}
                                      : {deliveryFee.toLocaleString("en-US")} DZD
                                    </div>
                                  )}
                                  {settingsAvailable &&
                                    order.status === "RETURNED" && (
                                      <div className="mt-1 text-xs text-amber-200">
                                        {lang === "ar"
                                          ? "مرتجع تقديري"
                                          : "Retour estimé"}
                                        : {returnShipFeeDzd.toLocaleString("en-US")}{" "}
                                        DZD
                                      </div>
                                    )}
                                  <div
                                    className={`text-[10px] mt-0.5 ${
                                      isCarrierReady(order.carrierName)
                                        ? "text-emerald-400"
                                        : "text-slate-500"
                                    }`}
                                  >
                                    {isCarrierReady(order.carrierName)
                                      ? t.configuredBadge
                                      : t.notConfiguredBadge}
                                  </div>
                                </td>
                                <td className="p-3 max-w-xs">
                                  <div>{order.productSummary}</div>
                                  {order.confirmationNotes && (
                                    <div className="text-[11px] text-slate-400 mt-1">
                                      {order.confirmationNotes}
                                    </div>
                                  )}
                                </td>
                                <td className="p-3 font-semibold">
                                  {order.totalAmountDzd.toLocaleString("en-US")} DZD
                                </td>
                                <td className="p-3 max-w-[210px]">
                                  <span className="px-2 py-1 rounded text-xs font-medium bg-slate-800">
                                    {order.riskLevel} ({order.riskScore})
                                  </span>
                                  <div className="text-[11px] text-slate-400 mt-1">
                                    {getReason(order, lang)}
                                  </div>
                                </td>
                                <td className="p-3">
                                  {(order.status === "PENDING_CONFIRMATION" ||
                                    order.status === "CONFIRMED") && (
                                    <span
                                      className={`inline-block mb-1.5 px-2 py-0.5 rounded text-[11px] border ${
                                        order.status === "CONFIRMED"
                                          ? "bg-emerald-950/70 border-emerald-700/70 text-emerald-200"
                                          : "bg-amber-950/70 border-amber-700/70 text-amber-200"
                                      }`}
                                    >
                                      {order.status === "CONFIRMED"
                                        ? t.verifiedBadge
                                        : t.unverifiedBadge}
                                    </span>
                                  )}
                                  <div>
                                    <select
                                      disabled={updatingId === order.id}
                                      value={order.status}
                                      onChange={(e) =>
                                        void handleStatusChange(
                                          order.id,
                                          e.target.value
                                        )
                                      }
                                      className="rounded bg-slate-950 border border-slate-700 px-2 py-1 text-xs"
                                    >
                                      {STATUSES.map((st) => (
                                        <option key={st} value={st}>
                                          {statusLabel(st, lang)}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  {order.status === "PENDING_CONFIRMATION" && (
                                    <>
                                      <div className="mt-1.5 px-2 py-1 rounded bg-amber-950/70 border border-amber-700/70 text-[11px] text-amber-200 max-w-[165px]">
                                        {t.confirmBeforeShip}
                                      </div>
                                      <div className="flex flex-wrap gap-1 mt-1.5">
                                        <button
                                          type="button"
                                          disabled={updatingId === order.id}
                                          onClick={() =>
                                            void handleStatusChange(
                                              order.id,
                                              "CONFIRMED"
                                            )
                                          }
                                          className="px-2 py-0.5 rounded bg-emerald-700 hover:bg-emerald-600 text-[11px] text-white"
                                        >
                                          {t.quickConfirm}
                                        </button>
                                        <button
                                          type="button"
                                          disabled={updatingId === order.id}
                                          onClick={() =>
                                            void handleQuickAttempt(order)
                                          }
                                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-sky-300"
                                        >
                                          {t.quickAttempt}
                                        </button>
                                        <button
                                          type="button"
                                          disabled={updatingId === order.id}
                                          onClick={() =>
                                            void handleQuickCancel(order)
                                          }
                                          className="px-2 py-0.5 rounded bg-rose-950 hover:bg-rose-900 border border-rose-800/70 text-[11px] text-rose-200"
                                        >
                                          {t.quickCancel}
                                        </button>
                                      </div>
                                    </>
                                  )}
                                </td>
                                <td className="p-3">
                                  <div className="flex flex-col gap-1.5 min-w-[125px]">
                                    <select
                                      value={selectedTpl}
                                      onChange={(e) =>
                                        setWaTemplateByOrder((p) => ({
                                          ...p,
                                          [order.id]: e.target.value as WaTplKey,
                                        }))
                                      }
                                      className="rounded bg-slate-950 border border-slate-700 px-2 py-1 text-[11px]"
                                    >
                                      <option value="CONFIRM">
                                        {t.tplConfirm}
                                      </option>
                                      <option value="FOLLOWUP">
                                        {t.tplFollowup}
                                      </option>
                                      <option value="DELIVERY">
                                        {t.tplDelivery}
                                      </option>
                                      <option value="STATUS">
                                        {t.tplCustom}
                                      </option>
                                    </select>
                                    <a
                                      href={"tel:" + order.customerPhone}
                                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-center"
                                    >
                                      {t.call}
                                    </a>
                                    <a
                                      href={
                                        "https://wa.me/" + waNum + "?text=" + waMsg
                                      }
                                      target="_blank"
                                      rel="noreferrer"
                                      className="px-2.5 py-1 rounded bg-emerald-700/80 hover:bg-emerald-600 text-xs text-center text-white"
                                    >
                                      {t.wa}
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => handlePrintOrder(order)}
                                      className="px-2.5 py-1 rounded bg-sky-950/80 hover:bg-sky-900 border border-sky-700/60 text-[11px] text-sky-200"
                                    >
                                      {t.printOrder}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void toggleBlock(order.customerPhone)
                                      }
                                      disabled={
                                        savingBlacklist || showMerchantSettings
                                      }
                                      className="px-2.5 py-1 rounded bg-rose-950/70 hover:bg-rose-900 border border-rose-800/60 text-[11px] text-rose-200 disabled:opacity-50"
                                    >
                                      {isBlocked ? t.unblock : t.block}
                                    </button>
                                  </div>
                                </td>
                                <td className="p-3">
                                  <button
                                    onClick={() =>
                                      setExpandedOrderId(
                                        expandedOrderId === order.id
                                          ? null
                                          : order.id
                                      )
                                    }
                                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs"
                                  >
                                    {expandedOrderId === order.id
                                      ? t.hide
                                      : t.manage +
                                        " (" +
                                        (order.recoveryLogs?.length || 0) +
                                        ")"}
                                  </button>
                                </td>
                              </tr>

                              {expandedOrderId === order.id && (
                                <tr className="bg-slate-950/80">
                                  <td
                                    colSpan={9}
                                    className="p-4 text-xs space-y-3"
                                  >
                                    <div className="grid grid-cols-1 md:grid-cols-6 gap-2 items-center">
                                      <input
                                        placeholder={t.customCar}
                                        value={
                                          carrierDraft[order.id] ??
                                          order.carrierName ??
                                          ""
                                        }
                                        onChange={(e) => {
                                          const nextCarVal = e.target.value;
                                          setCarrierDraft((p) => ({
                                            ...p,
                                            [order.id]: nextCarVal,
                                          }));
                                          if (nextCarVal.trim()) {
                                            setTrackingDraft((p) => ({
                                              ...p,
                                              [order.id]: buildCarrierTrackingCode(
                                                nextCarVal,
                                                p[order.id] ?? order.trackingCode
                                              ),
                                            }));
                                          }
                                        }}
                                        className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs"
                                      />
                                      <input
                                        placeholder={t.tracking}
                                        value={
                                          trackingDraft[order.id] ??
                                          order.trackingCode ??
                                          ""
                                        }
                                        onChange={(e) =>
                                          setTrackingDraft((p) => ({
                                            ...p,
                                            [order.id]: e.target.value,
                                          }))
                                        }
                                        className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs"
                                      />
                                      <select
                                        value={noteChannel[order.id] || "PHONE"}
                                        onChange={(e) =>
                                          setNoteChannel((p) => ({
                                            ...p,
                                            [order.id]: e.target.value,
                                          }))
                                        }
                                        className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs"
                                      >
                                        <option value="PHONE">PHONE</option>
                                        <option value="WHATSAPP">WHATSAPP</option>
                                        <option value="SMS">SMS</option>
                                        <option value="CARRIER">CARRIER</option>
                                      </select>
                                      <input
                                        placeholder={t.logTitle}
                                        value={noteText[order.id] || ""}
                                        onChange={(e) =>
                                          setNoteText((p) => ({
                                            ...p,
                                            [order.id]: e.target.value,
                                          }))
                                        }
                                        className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs"
                                      />
                                      <button
                                        disabled={updatingId === order.id}
                                        onClick={() =>
                                          void handleSaveDetails(order)
                                        }
                                        className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium text-xs"
                                      >
                                        {t.saveLog}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={updatingId === order.id}
                                        onClick={() =>
                                          void handleDispatchOrder(order)
                                        }
                                        className="px-3 py-1.5 rounded bg-violet-600 hover:bg-violet-500 text-white font-medium text-xs"
                                      >
                                        {t.dispatchViaApi}
                                      </button>
                                    </div>

                                    <div className="space-y-1">
                                      <div className="font-semibold text-slate-300">
                                        {t.logTitle} (
                                        {order.recoveryLogs?.length || 0})
                                      </div>
                                      {order.recoveryLogs &&
                                      order.recoveryLogs.length > 0 ? (
                                        <ul className="space-y-1 text-slate-400 list-disc pr-4">
                                          {order.recoveryLogs.map((log) => (
                                            <li key={log.id}>
                                              [{log.channel}] {log.actionNote} (
                                              {log.outcome || "-"})
                                            </li>
                                          ))}
                                        </ul>
                                      ) : (
                                        <div className="text-slate-500">
                                          {t.noLogs}
                                        </div>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </RadarWorkspaceShell>
      </div>
    </div>
  );
}