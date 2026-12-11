export type OrderWhatsAppInput = {
  customerPhone: string;
  customerName?: string;
  orderId: string;
  status: string;
  event?: string;
  locale?: string;
  storeName?: string;
  productSummary?: string;
  quantity?: number;
  totalAmountDzd?: number;
  wilayaName?: string;
  commune?: string;
  carrierName?: string;
  trackingCode?: string;
  deliveryNote?: string;
  merchantWhatsAppPhone?: string;
};

export type OrderWhatsAppResult = {
  ok: boolean;
  messageId?: string;
  error?: string;
  raw?: unknown;
};

type SupportedLocale = "ar" | "fr" | "en";

type CanonicalOrderStatus =
  | "PENDING_CONFIRMATION"
  | "CONFIRMED"
  | "SHIPPED"
  | "DELIVERED"
  | "RETURNED"
  | "CANCELLED"
  | "NO_ANSWER"
  | "POSTPONED";

function resolveLocale(rawLocale?: string): SupportedLocale {
  const normalized = (rawLocale || "").trim().toLowerCase();
  if (normalized.startsWith("fr")) return "fr";
  if (normalized.startsWith("en")) return "en";
  return "ar";
}

function normalizeAlgerianPhone(rawPhone: string): string {
  const digitsOnly = rawPhone.replace(/\D+/g, "");
  if (!digitsOnly) return "";

  if (digitsOnly.startsWith("00213")) {
    return digitsOnly.slice(2);
  }
  if (digitsOnly.startsWith("213")) {
    return digitsOnly;
  }
  if (digitsOnly.startsWith("0") && digitsOnly.length === 10) {
    return `213${digitsOnly.slice(1)}`;
  }
  if (digitsOnly.length === 9 && /^[567]\d{8}$/.test(digitsOnly)) {
    return `213${digitsOnly}`;
  }
  return digitsOnly;
}

function resolveStoreDisplayName(storeName?: string, locale: SupportedLocale = "ar"): string {
  const clean = (storeName || "").trim();
  if (!clean || /^store[_-]?check/i.test(clean) || /^merchant/i.test(clean)) {
    if (locale === "fr") return "notre boutique";
    if (locale === "en") return "our store";
    return "متجرنا";
  }
  return clean;
}

function formatShortOrderRef(orderId: string): string {
  const compact = orderId.replace(/[^a-zA-Z0-9]/g, "");
  return compact.slice(-8).toUpperCase() || orderId.slice(0, 8);
}

function resolveCanonicalStatus(rawStatus: string, rawEvent?: string): CanonicalOrderStatus {
  const candidate = `${rawStatus} ${rawEvent || ""}`.trim().toLowerCase();

  if (
    candidate.includes("delivered") ||
    candidate.includes("تم التسليم") ||
    candidate.includes("مستلم") ||
    candidate.includes("livré")
  ) {
    return "DELIVERED";
  }
  if (
    candidate.includes("returned") ||
    candidate.includes("مرتجع") ||
    candidate.includes("راجع") ||
    candidate.includes("retourné")
  ) {
    return "RETURNED";
  }
  if (
    candidate.includes("cancelled") ||
    candidate.includes("canceled") ||
    candidate.includes("ملغي") ||
    candidate.includes("ملغى") ||
    candidate.includes("annulé")
  ) {
    return "CANCELLED";
  }
  if (
    candidate.includes("shipped") ||
    candidate.includes("تم الشحن") ||
    candidate.includes("قيد التوصيل") ||
    candidate.includes("في الطريق") ||
    candidate.includes("expédié")
  ) {
    return "SHIPPED";
  }
  if (
    candidate.includes("confirmed") ||
    candidate.includes("مؤكد") ||
    candidate.includes("confirmé")
  ) {
    return "CONFIRMED";
  }
  if (candidate.includes("no_answer") || candidate.includes("عدم الرد")) {
    return "NO_ANSWER";
  }
  if (candidate.includes("postponed") || candidate.includes("مؤجل")) {
    return "POSTPONED";
  }
  return "PENDING_CONFIRMATION";
}

function buildOrderMessage(input: OrderWhatsAppInput): string {
  const locale = resolveLocale(input.locale);
  const store = resolveStoreDisplayName(input.storeName, locale);
  const shortRef = formatShortOrderRef(input.orderId);
  const statusKey = resolveCanonicalStatus(input.status, input.event);

  if (locale === "fr") {
    const customer = (input.customerName || "").trim() || "cher client";
    const infoLines: string[] = [];
    if (input.productSummary?.trim()) {
      const qtyText =
        input.quantity && input.quantity > 1 ? ` (Qté : ${input.quantity})` : "";
      infoLines.push(`• Produit : ${input.productSummary.trim()}${qtyText}`);
    }
    if (typeof input.totalAmountDzd === "number" && input.totalAmountDzd > 0) {
      infoLines.push(
        `• Montant total : ${input.totalAmountDzd.toLocaleString("fr-DZ")} DZD`
      );
    }
    const locationParts = [input.wilayaName?.trim(), input.commune?.trim()].filter(
      Boolean
    );
    if (locationParts.length > 0) {
      infoLines.push(`• Destination : ${locationParts.join(" - ")}`);
    }
    if (input.carrierName?.trim()) {
      infoLines.push(`• Transporteur : ${input.carrierName.trim()}`);
    }
    if (input.trackingCode?.trim()) {
      infoLines.push(`• Suivi : ${input.trackingCode.trim()}`);
    }
    if (input.deliveryNote?.trim()) {
      infoLines.push(`• Note : ${input.deliveryNote.trim()}`);
    }

    const detailsBlock =
      infoLines.length > 0 ? `\n\n📋 Détails de la commande :\n${infoLines.join("\n")}` : "";

    let statusSection = "";
    switch (statusKey) {
      case "PENDING_CONFIRMATION":
        statusSection =
          `⏳ *Commande en attente de confirmation*\n` +
          `Votre commande *#${shortRef}* chez *${store}* a bien été reçue et est en cours de vérification.`;
        break;
      case "CONFIRMED":
        statusSection =
          `✅ *Commande confirmée*\n` +
          `Votre commande *#${shortRef}* chez *${store}* est confirmée et en cours de préparation.`;
        break;
      case "SHIPPED":
        statusSection =
          `🚚 *Commande expédiée*\n` +
          `Votre commande *#${shortRef}* chez *${store}* est en route vers vous.`;
        break;
      case "DELIVERED":
        statusSection =
          `📦 *Commande livrée*\n` +
          `Votre commande *#${shortRef}* chez *${store}* a été livrée. Merci pour votre confiance.`;
        break;
      case "RETURNED":
        statusSection =
          `↩️ *Commande retournée*\n` +
          `Votre commande *#${shortRef}* chez *${store}* a été enregistrée comme retournée.`;
        break;
      case "CANCELLED":
        statusSection =
          `❌ *Commande annulée*\n` +
          `Votre commande *#${shortRef}* chez *${store}* a été annulée.`;
        break;
      case "NO_ANSWER":
        statusSection =
          `📞 *Tentative d'appel*\n` +
          `Nous avons essayé de vous joindre concernant la commande *#${shortRef}* chez *${store}*.`;
        break;
      case "POSTPONED":
        statusSection =
          `🗓️ *Livraison reportée*\n` +
          `La livraison de la commande *#${shortRef}* chez *${store}* a été reportée.`;
        break;
    }

    const contactLine = input.merchantWhatsAppPhone?.trim()
      ? `\n\nContact : ${input.merchantWhatsAppPhone.trim()}`
      : "";

    return `Bonjour *${customer}*,\n\n${statusSection}${detailsBlock}${contactLine}`;
  }

  if (locale === "en") {
    const customer = (input.customerName || "").trim() || "valued customer";
    const infoLines: string[] = [];
    if (input.productSummary?.trim()) {
      const qtyText =
        input.quantity && input.quantity > 1 ? ` (Qty: ${input.quantity})` : "";
      infoLines.push(`• Product: ${input.productSummary.trim()}${qtyText}`);
    }
    if (typeof input.totalAmountDzd === "number" && input.totalAmountDzd > 0) {
      infoLines.push(
        `• Total: ${input.totalAmountDzd.toLocaleString("en-US")} DZD`
      );
    }
    const locationParts = [input.wilayaName?.trim(), input.commune?.trim()].filter(
      Boolean
    );
    if (locationParts.length > 0) {
      infoLines.push(`• Destination: ${locationParts.join(" - ")}`);
    }
    if (input.carrierName?.trim()) {
      infoLines.push(`• Carrier: ${input.carrierName.trim()}`);
    }
    if (input.trackingCode?.trim()) {
      infoLines.push(`• Tracking: ${input.trackingCode.trim()}`);
    }
    if (input.deliveryNote?.trim()) {
      infoLines.push(`• Note: ${input.deliveryNote.trim()}`);
    }

    const detailsBlock =
      infoLines.length > 0 ? `\n\n📋 Order details:\n${infoLines.join("\n")}` : "";

    let statusSection = "";
    switch (statusKey) {
      case "PENDING_CONFIRMATION":
        statusSection =
          `⏳ *Pending confirmation*\n` +
          `Order *#${shortRef}* at *${store}* has been received and is pending confirmation.`;
        break;
      case "CONFIRMED":
        statusSection =
          `✅ *Order confirmed*\n` +
          `Order *#${shortRef}* at *${store}* is confirmed and being prepared.`;
        break;
      case "SHIPPED":
        statusSection =
          `🚚 *Order shipped*\n` +
          `Order *#${shortRef}* at *${store}* is on its way to you.`;
        break;
      case "DELIVERED":
        statusSection =
          `📦 *Order delivered*\n` +
          `Order *#${shortRef}* at *${store}* has been delivered. Thank you!`;
        break;
      case "RETURNED":
        statusSection =
          `↩️ *Order returned*\n` +
          `Order *#${shortRef}* at *${store}* has been marked as returned.`;
        break;
      case "CANCELLED":
        statusSection =
          `❌ *Order cancelled*\n` +
          `Order *#${shortRef}* at *${store}* has been cancelled.`;
        break;
      case "NO_ANSWER":
        statusSection =
          `📞 *Call attempt*\n` +
          `We tried to reach you regarding order *#${shortRef}* at *${store}*.`;
        break;
      case "POSTPONED":
        statusSection =
          `🗓️ *Delivery postponed*\n` +
          `Delivery for order *#${shortRef}* at *${store}* has been postponed.`;
        break;
    }

    const contactLine = input.merchantWhatsAppPhone?.trim()
      ? `\n\nContact: ${input.merchantWhatsAppPhone.trim()}`
      : "";

    return `Hello *${customer}*,\n\n${statusSection}${detailsBlock}${contactLine}`;
  }

  // الافتراضي: اللغة العربية
  const customer = (input.customerName || "").trim() || "عميلنا العزيز";
  const infoLines: string[] = [];
  if (input.productSummary?.trim()) {
    const qtyText =
      input.quantity && input.quantity > 1 ? ` (الكمية: ${input.quantity})` : "";
    infoLines.push(`• المنتج: ${input.productSummary.trim()}${qtyText}`);
  }
  if (typeof input.totalAmountDzd === "number" && input.totalAmountDzd > 0) {
    infoLines.push(
      `• المبلغ الإجمالي: ${input.totalAmountDzd.toLocaleString("fr-DZ")} دج`
    );
  }
  const locationParts = [input.wilayaName?.trim(), input.commune?.trim()].filter(
    Boolean
  );
  if (locationParts.length > 0) {
    infoLines.push(`• الوجهة: ${locationParts.join(" - ")}`);
  }
  if (input.carrierName?.trim()) {
    infoLines.push(`• شركة التوصيل: ${input.carrierName.trim()}`);
  }
  if (input.trackingCode?.trim()) {
    infoLines.push(`• رقم التتبع: ${input.trackingCode.trim()}`);
  }
  if (input.deliveryNote?.trim()) {
    infoLines.push(`• ملاحظة: ${input.deliveryNote.trim()}`);
  }

  const detailsBlock =
    infoLines.length > 0 ? `\n\n📋 تفاصيل الطلب:\n${infoLines.join("\n")}` : "";

  let statusSection = "";
  switch (statusKey) {
    case "PENDING_CONFIRMATION":
      statusSection =
        `⏳ *طلبك قيد التأكيد*\n` +
        `تم استلام طلبكم رقم *#${shortRef}* لدى *${store}*، وفريقنا بصدد مراجعته وتأكيد التفاصيل معكم قريباً.`;
      break;

    case "CONFIRMED":
      statusSection =
        `✅ *تم تأكيد طلبك*\n` +
        `تم تأكيد طلبكم رقم *#${shortRef}* لدى *${store}* بنجاح، وهو الآن قيد التحضير والتغليف تمهيداً للشحن.`;
      break;

    case "SHIPPED":
      statusSection =
        `🚚 *تم شحن طلبك*\n` +
        `خرج طلبكم رقم *#${shortRef}* من *${store}* وهو في طريقه إليكم، يرجى إبقاء هاتفكم متاحاً للرد على موصل الطرود.`;
      break;

    case "DELIVERED":
      statusSection =
        `📦 *تم تسليم طلبك بنجاح*\n` +
        `نؤكد لكم استلام طلبكم رقم *#${shortRef}* من *${store}*. نشكركم على ثقتكم ونتمنى لكم تجربة موفقة.`;
      break;

    case "RETURNED":
      statusSection =
        `↩️ *إشعار بخصوص طلب مرتجع*\n` +
        `نُعلمكم أن الطلب رقم *#${shortRef}* لدى *${store}* قد تم تسجيله كمرتجع. إذا كان هناك أي استفسار أو رغبة في إعادة الجدولة فيمكنكم مراسلتنا.`;
      break;

    case "CANCELLED":
      statusSection =
        `❌ *تم إلغاء الطلب*\n` +
        `نُعلمكم بأنه تم إلغاء الطلب رقم *#${shortRef}* لدى *${store}*. إذا تم الإلغاء بالخطأ أو كنتم ترغبون في إعادة طلبه فنحن في خدمتكم.`;
      break;

    case "NO_ANSWER":
      statusSection =
        `📞 *محاولة اتصال بخصوص طلبك*\n` +
        `حاولنا التواصل معكم بخصوص الطلب رقم *#${shortRef}* لدى *${store}* ولم نتمكن من الوصول. يرجى الرد على هذه الرسالة لتأكيد موعد التسليم.`;
      break;

    case "POSTPONED":
      statusSection =
        `🗓️ *تم تأجيل موعد تسليم طلبك*\n` +
        `تم تأجيل تسليم الطلب رقم *#${shortRef}* لدى *${store}* حسب الترتيب، وسنتواصل معكم لتحديد الموعد الأنسب.`;
      break;
  }

  const contactLine = input.merchantWhatsAppPhone?.trim()
    ? `\n\nللتواصل والاستفسار: ${input.merchantWhatsAppPhone.trim()}`
    : "";

  return `مرحباً *${customer}*،\n\n${statusSection}${detailsBlock}${contactLine}`;
}

export async function sendOrderWhatsAppNotification(
  input: OrderWhatsAppInput
): Promise<OrderWhatsAppResult> {
  const apiUrlRaw = process.env.WHATSAPP_QR_API_URL?.trim();
  const token = process.env.WHATSAPP_QR_TOKEN?.trim();
  const instanceId = process.env.WHATSAPP_QR_INSTANCE_ID?.trim();

  if (!apiUrlRaw || !token) {
    return {
      ok: false,
      error: "Missing WHATSAPP_QR_API_URL or WHATSAPP_QR_TOKEN",
    };
  }

  const normalizedPhone = normalizeAlgerianPhone(input.customerPhone || "");
  if (!normalizedPhone || normalizedPhone.length < 9) {
    return {
      ok: false,
      error: `Invalid customer phone: ${input.customerPhone}`,
    };
  }

  const messageBody = buildOrderMessage(input);

  const baseUrl = apiUrlRaw.replace(/\/+$/, "");
  const endpoint = baseUrl.includes("/messages/chat")
    ? baseUrl
    : instanceId && !baseUrl.includes(instanceId)
      ? `${baseUrl}/${instanceId}/messages/chat`
      : `${baseUrl}/messages/chat`;

  try {
    const params = new URLSearchParams({
      token,
      to: normalizedPhone,
      body: messageBody,
      priority: "10",
    });

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
    });

    const rawText = await response.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parsed = null;
    }

    if (!response.ok) {
      return {
        ok: false,
        error: `UltraMsg HTTP ${response.status}`,
        raw: parsed ?? rawText,
      };
    }

    const sentFlag =
      parsed?.sent === true ||
      parsed?.sent === "true" ||
      Boolean(parsed?.id) ||
      Boolean(parsed?.message);

    if (!sentFlag && parsed?.error) {
      return {
        ok: false,
        error: String(parsed.error),
        raw: parsed,
      };
    }

    const messageId =
      typeof parsed?.id === "string" || typeof parsed?.id === "number"
        ? String(parsed.id)
        : undefined;

    return {
      ok: true,
      messageId,
      raw: parsed ?? rawText,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}