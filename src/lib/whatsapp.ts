export type OrderWhatsAppEvent =
  | "NO_ANSWER"
  | "CANCELLED"
  | "CONFIRMED"
  | "RETURNED"
  | "SHIPPED"
  | string;

export interface SendOrderWhatsAppParams {
  customerPhone: string;
  customerName?: string;
  orderId?: string | number;
  status?: string;
  event?: OrderWhatsAppEvent;
  storeName?: string;
  merchantWhatsAppPhone?: string;
  templateName?: string;
  phoneNumberId?: string;
  accessToken?: string;
  messageBody?: string;
}

export interface WhatsAppSendResult {
  ok: boolean;
  provider: "qr_gateway" | "meta_cloud" | "none";
  messageId?: string;
  error?: string;
  raw?: unknown;
}

export function normalizePhoneForWhatsApp(raw?: string | null): string {
  const digitsOnly = String(raw ?? "").replace(/\D/g, "").trim();
  if (!digitsOnly) return "";

  if (digitsOnly.startsWith("00")) {
    return digitsOnly.slice(2);
  }
  if (/^(05|06|07)\d{8}$/.test(digitsOnly)) {
    return `213${digitsOnly.slice(1)}`;
  }
  if (/^213(5|6|7)\d{8}$/.test(digitsOnly)) {
    return digitsOnly;
  }
  return digitsOnly;
}

function buildDefaultOrderMessage(params: SendOrderWhatsAppParams): string {
  if (params.messageBody && params.messageBody.trim()) {
    return params.messageBody.trim();
  }

  const store = params.storeName?.trim() || "متجرنا";
  const customer = params.customerName?.trim() || "الزبون الكريم";
  const orderRef = params.orderId ? ` رقم #${params.orderId}` : "";
  const statusUpper = (params.status || params.event || "").toUpperCase();
  const merchantContact = params.merchantWhatsAppPhone?.trim()
    ? `\nللتواصل مع المتجر عبر واتساب: ${params.merchantWhatsAppPhone.trim()}`
    : "";

  if (statusUpper.includes("CANCEL")) {
    return `مرحباً ${customer}، نحيطكم علماً أنه تم إلغاء طلبكم${orderRef} لدى ${store}. لأي استفسار يرجى مراسلتنا.${merchantContact}`;
  }

  if (statusUpper.includes("CONFIRM")) {
    return `مرحباً ${customer}، تم تأكيد طلبكم${orderRef} لدى ${store} وهو قيد التجهيز والشحن.${merchantContact}`;
  }

  if (statusUpper.includes("SHIP")) {
    return `مرحباً ${customer}، تم شحن طلبكم${orderRef} لدى ${store} وهو في طريقه إليكم.${merchantContact}`;
  }

  if (statusUpper.includes("RETURN")) {
    return `مرحباً ${customer}، نود المتابعة بخصوص طلبكم${orderRef} لدى ${store}. يرجى التواصل معنا لتوضيح التفاصيل.${merchantContact}`;
  }

  return `مرحباً ${customer}، حاولنا الاتصال بكم بخصوص طلبكم${orderRef} لدى ${store} ولم نتمكن من الوصول إليكم. يرجى تأكيد توفركم أو الرد علينا لإتمام التوصيل.${merchantContact}`;
}

function resolveUltraMsgEndpoint(
  gatewayUrl: string,
  instanceId?: string
): string {
  const cleanUrl = gatewayUrl.replace(/\/+$/, "");
  if (cleanUrl.includes("/messages/chat")) {
    return cleanUrl;
  }
  if (cleanUrl.includes("instance")) {
    return `${cleanUrl}/messages/chat`;
  }
  if (instanceId) {
    const cleanInstance = instanceId.startsWith("instance")
      ? instanceId
      : `instance${instanceId}`;
    return `${cleanUrl}/${cleanInstance}/messages/chat`;
  }
  return cleanUrl;
}

async function sendViaQrGateway(
  toDigits: string,
  body: string
): Promise<WhatsAppSendResult> {
  const gatewayUrl = process.env.WHATSAPP_QR_API_URL?.trim();
  const instanceId = process.env.WHATSAPP_QR_INSTANCE_ID?.trim();
  const token = process.env.WHATSAPP_QR_TOKEN?.trim();

  if (!gatewayUrl || !token) {
    const errMsg =
      "Missing WHATSAPP_QR_API_URL or WHATSAPP_QR_TOKEN in environment variables.";
    console.error("[WhatsApp]", errMsg);
    return {
      ok: false,
      provider: "qr_gateway",
      error: errMsg,
    };
  }

  const endpoint = resolveUltraMsgEndpoint(gatewayUrl, instanceId);
  const isUltraMsgStyle = endpoint.includes("ultramsg.com");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const payload = isUltraMsgStyle
      ? {
          token,
          to: toDigits,
          body,
        }
      : {
          to: toDigits,
          phone: toDigits,
          message: body,
          body,
          instanceId,
        };

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      messageId?: string;
      sent?: string | boolean;
      error?: string;
      message?: string;
    };

    const sentFlag = data?.sent;
    const explicitlyFailed =
      sentFlag === false ||
      (typeof sentFlag === "string" && sentFlag.toLowerCase() === "false");

    if (!res.ok || explicitlyFailed) {
      const errMsg =
        data?.error ||
        data?.message ||
        `QR gateway failed (HTTP ${res.status}, sent=${String(sentFlag)})`;
      console.error("[WhatsApp] Send failed:", {
        endpoint,
        to: toDigits,
        status: res.status,
        data,
      });
      return {
        ok: false,
        provider: "qr_gateway",
        error: errMsg,
        raw: data,
      };
    }

    const messageId = data?.id || data?.messageId;
    console.log("[WhatsApp] Sent successfully:", {
      to: toDigits,
      messageId: messageId ? String(messageId) : undefined,
      sent: sentFlag,
    });

    return {
      ok: true,
      provider: "qr_gateway",
      messageId: messageId ? String(messageId) : undefined,
      raw: data,
    };
  } catch (err) {
    const errMsg =
      err instanceof Error
        ? err.message
        : "Failed to reach WhatsApp QR gateway.";
    console.error("[WhatsApp] Network/timeout error:", {
      endpoint,
      to: toDigits,
      error: errMsg,
    });
    return {
      ok: false,
      provider: "qr_gateway",
      error: errMsg,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendOrderWhatsAppNotification(
  params: SendOrderWhatsAppParams
): Promise<WhatsAppSendResult> {
  const toDigits = normalizePhoneForWhatsApp(params.customerPhone);
  if (!toDigits || toDigits.length < 8) {
    const errMsg = "Invalid or missing customer phone number.";
    console.error("[WhatsApp]", errMsg, { rawPhone: params.customerPhone });
    return {
      ok: false,
      provider: "none",
      error: errMsg,
    };
  }

  const messageText = buildDefaultOrderMessage(params);
  return sendViaQrGateway(toDigits, messageText);
}

export async function sendWhatsAppMessage(
  toPhone: string,
  messageOrOptions?: string | Partial<SendOrderWhatsAppParams>
): Promise<WhatsAppSendResult> {
  if (typeof messageOrOptions === "string") {
    return sendOrderWhatsAppNotification({
      customerPhone: toPhone,
      messageBody: messageOrOptions,
    });
  }

  return sendOrderWhatsAppNotification({
    customerPhone: toPhone,
    ...(messageOrOptions ?? {}),
  });
}

export default sendOrderWhatsAppNotification;