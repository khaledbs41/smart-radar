export interface SendWhatsAppTemplateInput {
  phoneNumberId: string;
  accessToken: string;
  toPhone: string;
  templateName: string;
  languageCode?: string;
}

export interface SendWhatsAppResult {
  ok: boolean;
  status: number;
  data?: unknown;
  error?: string;
}

export function normalizePhoneForWhatsApp(
  rawPhone: string,
  defaultCountryCode = "213"
): string {
  const digitsOnly = rawPhone.replace(/\D/g, "");
  if (!digitsOnly) return "";

  if (digitsOnly.startsWith("00")) {
    return digitsOnly.slice(2);
  }
  if (digitsOnly.startsWith(defaultCountryCode)) {
    return digitsOnly;
  }
  if (digitsOnly.startsWith("0")) {
    return `${defaultCountryCode}${digitsOnly.slice(1)}`;
  }
  return `${defaultCountryCode}${digitsOnly}`;
}

export async function sendWhatsAppTemplateMessage(
  input: SendWhatsAppTemplateInput
): Promise<SendWhatsAppResult> {
  const phoneNumberId = input.phoneNumberId.trim();
  const accessToken = input.accessToken.trim();
  const templateName = input.templateName.trim();
  const languageCode = (input.languageCode || "ar").trim();
  const recipient = normalizePhoneForWhatsApp(input.toPhone);

  if (!phoneNumberId || !accessToken || !templateName || !recipient) {
    return {
      ok: false,
      status: 400,
      error: "Missing WhatsApp configuration or valid recipient phone number",
    };
  }

  const url = `https://graph.facebook.com/v20.0/${encodeURIComponent(
    phoneNumberId
  )}/messages`;

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: recipient,
        type: "template",
        template: {
          name: templateName,
          language: {
            code: languageCode,
          },
        },
      }),
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        data,
        error:
          typeof data?.error?.message === "string"
            ? data.error.message
            : `WhatsApp API error (${response.status})`,
      };
    }

    return {
      ok: true,
      status: response.status,
      data,
    };
  } catch (err) {
    return {
      ok: false,
      status: 500,
      error: err instanceof Error ? err.message : "Failed to send WhatsApp message",
    };
  }
}