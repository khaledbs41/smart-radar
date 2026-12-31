import { prisma } from "@/lib/prisma";

export type NotifyChannel = "WHATSAPP" | "SMS";
export type NotifyLanguage = "ar" | "fr";

export interface NotifyOrderInput {
  id: string;
  merchantId: string;
  customerName: string;
  customerPhone: string;
  trackingCode?: string | null;
  carrierName?: string | null;
  productSummary?: string | null;
  totalAmountDzd?: number | null;
}

export interface NotifyMerchantInput {
  id: string;
  storeName?: string | null;
  autoNotifyEnabled?: boolean | null;
  notifyChannel?: string | null;
  notifyLanguage?: string | null;
}

export interface NotifyCustomerParams {
  order: NotifyOrderInput;
  merchant: NotifyMerchantInput;
  newStatus: string;
  previousStatus?: string | null;
}

const NOTIFIABLE_STATUSES = new Set([
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "FAILED_ATTEMPT",
  "DELIVERED",
]);

function normalizeChannel(channel?: string | null): NotifyChannel {
  return channel?.toUpperCase() === "SMS" ? "SMS" : "WHATSAPP";
}

function normalizeLanguage(lang?: string | null): NotifyLanguage {
  return lang?.toLowerCase() === "fr" ? "fr" : "ar";
}

function getPrismaErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== "object") return undefined;
  const record = err as { code?: unknown; cause?: { code?: unknown } };
  if (typeof record.code === "string") return record.code;
  if (record.cause && typeof record.cause.code === "string") return record.cause.code;
  return undefined;
}

/**
 * توحيد أرقام الهواتف الجزائرية إلى صيغة دولية (213XXXXXXXXX)
 */
export function normalizeDzPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("213")) return digits;
  if (digits.startsWith("0") && digits.length === 10) {
    return `213${digits.slice(1)}`;
  }
  if (digits.length === 9) {
    return `213${digits}`;
  }
  return digits;
}

function buildMessage(params: {
  lang: NotifyLanguage;
  status: string;
  order: NotifyOrderInput;
  merchant: NotifyMerchantInput;
}): string {
  const { lang, status, order, merchant } = params;
  const store = merchant.storeName || (lang === "ar" ? "متجرنا" : "notre boutique");
  const carrier = order.carrierName || (lang === "ar" ? "شركة التوصيل" : "le transporteur");
  const tracking = order.trackingCode ? ` (${order.trackingCode})` : "";
  const amount =
    typeof order.totalAmountDzd === "number" && order.totalAmountDzd > 0
      ? `${order.totalAmountDzd.toLocaleString("en-US")} DZD`
      : null;

  if (lang === "fr") {
    switch (status) {
      case "SHIPPED":
        return `Bonjour ${order.customerName}, votre commande chez ${store}${tracking} a été expédiée via ${carrier}.`;
      case "OUT_FOR_DELIVERY":
        return `Bonjour ${order.customerName}, votre commande${tracking} est en cours de livraison avec ${carrier}${
          amount ? ` (Montant: ${amount})` : ""
        }. Merci de garder votre téléphone disponible.`;
      case "FAILED_ATTEMPT":
        return `Bonjour ${order.customerName}, le livreur de ${carrier} n'a pas pu vous joindre pour votre commande${tracking}. Merci de répondre à l'appel.`;
      case "DELIVERED":
        return `Bonjour ${order.customerName}, votre commande${tracking} chez ${store} a bien été livrée. Merci pour votre confiance !`;
      default:
        return `Bonjour ${order.customerName}, mise à jour de votre commande${tracking} : ${status}.`;
    }
  }

  switch (status) {
    case "SHIPPED":
      return `مرحباً ${order.customerName}، تم شحن طلبك من ${store}${tracking} عبر ${carrier}.`;
    case "OUT_FOR_DELIVERY":
      return `مرحباً ${order.customerName}، طلبك${tracking} الآن مع موزع ${carrier}${
        amount ? ` (المبلغ: ${amount})` : ""
      }. يرجى إبقاء هاتفك متاحاً.`;
    case "FAILED_ATTEMPT":
      return `مرحباً ${order.customerName}، حاول موزع ${carrier} التواصل معك لتسليم طلبك${tracking} ولم يتمكن من ذلك. يرجى الرد على المكالمة.`;
    case "DELIVERED":
      return `مرحباً ${order.customerName}، تم تسليم طلبك${tracking} من ${store} بنجاح. شكراً لتعاملكم معنا!`;
    default:
      return `مرحباً ${order.customerName}، تم تحديث حالة طلبك${tracking} إلى: ${status}.`;
  }
}

async function sendViaWhatsApp(phone: string, message: string): Promise<void> {
  const apiUrl = process.env.WHATSAPP_API_URL;
  const apiToken = process.env.WHATSAPP_API_TOKEN;

  if (!apiUrl || !apiToken) {
    throw new Error("WHATSAPP_API_URL or WHATSAPP_API_TOKEN is missing");
  }

  const res = await fetch(apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiToken}`,
    },
    body: JSON.stringify({
      to: phone,
      text: message,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`WhatsApp API failed (${res.status}): ${body.slice(0, 200)}`);
  }
}

async function sendViaSms(phone: string, message: string): Promise<void> {
  const apiUrl = process.env.SMS_API_URL;
  const apiToken = process.env.SMS_API_TOKEN;

  if (!apiUrl || !apiToken) {
    throw new Error("SMS_API_URL or SMS_API_TOKEN is missing");
  }

  const res = await fetch(apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiToken}`,
    },
    body: JSON.stringify({
      to: `+${phone}`,
      message,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`SMS API failed (${res.status}): ${body.slice(0, 200)}`);
  }
}

export async function notifyCustomerOnStatusChange({
  order,
  merchant,
  newStatus,
  previousStatus,
}: NotifyCustomerParams): Promise<{ skipped: boolean; sentOk?: boolean; reason?: string }> {
  if (!merchant.autoNotifyEnabled) {
    return { skipped: true, reason: "auto_notify_disabled" };
  }

  if (previousStatus && previousStatus === newStatus) {
    return { skipped: true, reason: "status_unchanged" };
  }

  if (!NOTIFIABLE_STATUSES.has(newStatus)) {
    return { skipped: true, reason: "status_not_notifiable" };
  }

  const phone = normalizeDzPhone(order.customerPhone);
  if (!phone) {
    return { skipped: true, reason: "invalid_phone" };
  }

  const channel = normalizeChannel(merchant.notifyChannel);
  const lang = normalizeLanguage(merchant.notifyLanguage);
  const message = buildMessage({ lang, status: newStatus, order, merchant });

  const uniqueWhere = {
    orderId_status_channel: {
      orderId: order.id,
      status: newStatus,
      channel,
    },
  };

  // حجز الإشعار عبر القيد الفريد لمنع الإرسال المزدوج في الطلبات المتزامنة
  let claimed = false;
  try {
    await prisma.notificationLog.create({
      data: {
        merchantId: merchant.id,
        orderId: order.id,
        status: newStatus,
        channel,
        phone,
        message,
        sentOk: false,
        error: "pending_delivery",
      },
    });
    claimed = true;
  } catch (err) {
    if (getPrismaErrorCode(err) !== "P2002") {
      throw err;
    }

    const existing = await prisma.notificationLog.findUnique({
      where: uniqueWhere,
    });

    if (existing?.sentOk) {
      return { skipped: true, reason: "already_sent" };
    }

    // إذا كانت المحاولة السابقة معلقة أو فاشلة، نحاول الاستحواذ المشروط عليها فقط
    const takeover = await prisma.notificationLog.updateMany({
      where: {
        orderId: order.id,
        status: newStatus,
        channel,
        sentOk: false,
        OR: [{ error: null }, { error: { not: "sending_in_progress" } }],
      },
      data: {
        phone,
        message,
        error: "sending_in_progress",
      },
    });

    if (takeover.count === 0) {
      return { skipped: true, reason: "duplicate_in_progress" };
    }
    claimed = true;
  }

  if (!claimed) {
    return { skipped: true, reason: "duplicate_in_progress" };
  }

  let sentOk = false;
  let errorMessage: string | null = null;

  try {
    if (channel === "SMS") {
      await sendViaSms(phone, message);
    } else {
      await sendViaWhatsApp(phone, message);
    }
    sentOk = true;
  } catch (err) {
    sentOk = false;
    errorMessage = err instanceof Error ? err.message : "Unknown delivery error";
  }

  try {
    await prisma.notificationLog.update({
      where: uniqueWhere,
      data: {
        phone,
        message,
        sentOk,
        error: errorMessage,
      },
    });
  } catch (err) {
    if (getPrismaErrorCode(err) === "P2002") {
      return { skipped: true, sentOk: true, reason: "duplicate_conflict_ignored" };
    }
    throw err;
  }

  return { skipped: false, sentOk, reason: errorMessage ?? undefined };
}