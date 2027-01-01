import { OrderStatus } from "@prisma/client";

export type WebhookPayload = Record<string, unknown>;

export interface NormalizedCarrierWebhook {
  providerKey: string;
  carrierLabel: string;
  trackingCode: string;
  externalOrderId: string;
  orderId: string;
  rawStatus: string;
  mappedStatus: OrderStatus;
  note: string;
  carrierName?: string;
}

export interface CarrierAdapter {
  key: string;
  label: string;
  aliases: string[];
  defaultEndpoint?: string;
  parse: (body: WebhookPayload) =>
    | { ok: true; data: Omit<NormalizedCarrierWebhook, "providerKey" | "carrierLabel"> }
    | { ok: false; receivedStatus: string };
}

function readFirstString(body: WebhookPayload, keys: string[]): string {
  for (const key of keys) {
    const val = body[key];
    if (typeof val === "string" && val.trim()) {
      return val.trim();
    }
  }
  return "";
}

export function normalizeProviderKey(raw: string): string {
  return decodeURIComponent(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

export function mapCarrierStatusToOrderStatus(rawStatus: string): OrderStatus | null {
  const s = rawStatus.trim().toLowerCase();
  if (!s) return null;

  if (
    [
      "delivered",
      "livree",
      "livre",
      "paid",
      "completed",
      "تم التوصيل",
      "مسلم",
      "تسليم",
    ].some((k) => s.includes(k))
  ) {
    return OrderStatus.DELIVERED;
  }

  if (
    [
      "return",
      "returned",
      "retour",
      "retournee",
      "rts",
      "failed_delivery",
      "مرتجع",
      "راجع",
    ].some((k) => s.includes(k))
  ) {
    return OrderStatus.RETURNED;
  }

  if (
    [
      "cancel",
      "cancelled",
      "canceled",
      "annule",
      "annulee",
      "ملغى",
      "ملغي",
    ].some((k) => s.includes(k))
  ) {
    return OrderStatus.CANCELLED;
  }

  if (
    [
      "shipped",
      "in_transit",
      "transit",
      "out_for_delivery",
      "en_livraison",
      "en attente de livraison",
      "expedie",
      "expediee",
      "picked_up",
      "قيد التوصيل",
      "في الطريق",
      "شحن",
    ].some((k) => s.includes(k))
  ) {
    return OrderStatus.SHIPPED;
  }

  if (
    ["confirmed", "confirme", "confirmee", "مؤكد"].some((k) => s.includes(k))
  ) {
    return OrderStatus.CONFIRMED;
  }

  if (
    ["pending", "en_attente", "en attente", "قيد الانتظار", "قيد التأكيد"].some((k) =>
      s.includes(k)
    )
  ) {
    return OrderStatus.PENDING_CONFIRMATION;
  }

  return null;
}

function buildStandardAdapter(
  key: string,
  label: string,
  options: { aliases?: string[]; defaultEndpoint?: string } = {}
): CarrierAdapter {
  const aliases = options.aliases ?? [];
  return {
    key,
    label,
    aliases,
    defaultEndpoint: options.defaultEndpoint,
    parse(body) {
      const trackingCode = readFirstString(body, [
        "trackingCode",
        "tracking_code",
        "tracking",
        "tracking_number",
        "parcelCode",
        "parcel_code",
        "barcode",
      ]);
      const externalOrderId = readFirstString(body, [
        "externalOrderId",
        "external_order_id",
        "reference",
      ]);
      const orderId = readFirstString(body, ["orderId", "order_id"]);
      const rawStatus = readFirstString(body, [
        "status",
        "state",
        "event",
        "situation",
        "reason",
      ]);
      const note = readFirstString(body, ["deliveryNote", "delivery_note", "note", "reason"]);
      const carrierName = readFirstString(body, ["carrierName", "carrier_name"]) || undefined;

      const mappedStatus = mapCarrierStatusToOrderStatus(rawStatus);
      if (!mappedStatus) {
        return { ok: false, receivedStatus: rawStatus };
      }

      return {
        ok: true,
        data: {
          trackingCode,
          externalOrderId,
          orderId,
          rawStatus,
          mappedStatus,
          note,
          carrierName,
        },
      };
    },
  };
}

const ADAPTER_LIST: CarrierAdapter[] = [
  buildStandardAdapter("yalidine", "Yalidine", {
    aliases: ["yal", "yalidine_express"],
    defaultEndpoint: "https://api.yalidine.app/v1/parcels/",
  }),
  buildStandardAdapter("zr_express", "ZR Express", {
    aliases: ["zr", "zrexpress", "zr_express_dz"],
    defaultEndpoint: "https://procolis.com/api_v1/add_parcel",
  }),
  buildStandardAdapter("noest", "Noest Express", {
    aliases: ["noest_express"],
  }),
  buildStandardAdapter("maystro", "Maystro Delivery", {
    aliases: ["maystro_delivery"],
  }),
  buildStandardAdapter("ecotrack", "Ecotrack", {
    aliases: ["anderson", "anderson_ecotrack"],
  }),
  buildStandardAdapter("guepex", "Guepex", {
    aliases: ["dhd", "guepex_dz"],
  }),
  buildStandardAdapter("procolis", "Procolis", {
    aliases: ["pro_colis"],
  }),
  buildStandardAdapter("kazi_tour", "Kazi Tour", {
    aliases: ["kazitour"],
  }),
  buildStandardAdapter("ecom_delivery", "Ecom Delivery", {
    aliases: ["ecom", "ecomdelivery", "e_com", "ecom_dz"],
  }),
];

const ADAPTER_BY_KEY = new Map<string, CarrierAdapter>();
for (const adapter of ADAPTER_LIST) {
  ADAPTER_BY_KEY.set(adapter.key, adapter);
  for (const alias of adapter.aliases) {
    ADAPTER_BY_KEY.set(normalizeProviderKey(alias), adapter);
  }
}

export function getCarrierAdapter(provider: string): CarrierAdapter | null {
  const key = normalizeProviderKey(provider);
  if (!key) return null;
  if (ADAPTER_BY_KEY.has(key)) return ADAPTER_BY_KEY.get(key) ?? null;

  // مطابقة مرنة للأسماء المركبة مثل "zr_express_api" أو "yalidine_v1"
  for (const adapter of ADAPTER_LIST) {
    if (key.includes(adapter.key)) return adapter;
    if (adapter.aliases.some((a) => key.includes(normalizeProviderKey(a)))) {
      return adapter;
    }
  }
  return null;
}

export function resolveCarrierKey(raw: string): string {
  const adapter = getCarrierAdapter(raw);
  if (adapter) return adapter.key;
  return normalizeProviderKey(raw).replace(/[^a-z0-9]+/g, "_");
}

export function getCarrierDefaultEndpoint(carrierName: string, connectorType = ""): string | null {
  const combined = `${carrierName} ${connectorType}`.trim();
  const adapter = getCarrierAdapter(combined) ?? getCarrierAdapter(carrierName);
  if (adapter?.defaultEndpoint) return adapter.defaultEndpoint;

  const lower = combined.toLowerCase();
  if (lower.includes("yalidine")) return "https://api.yalidine.app/v1/parcels/";
  if (lower.includes("zr")) return "https://procolis.com/api_v1/add_parcel";
  return null;
}

export const SUPPORTED_CARRIERS = ADAPTER_LIST.map(({ key, label, defaultEndpoint }) => ({
  key,
  label,
  defaultEndpoint,
}));