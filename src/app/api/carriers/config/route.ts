import { NextRequest, NextResponse } from "next/server";
import { randomBytes, randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { resolveCarrierKey } from "@/lib/carriers/registry";

type RowMap = Record<string, unknown>;

type SavedCarrierConfig = {
  id: string;
  merchantId: string;
  carrierKey: string;
  carrierName: string;
  connectorType: string;
  endpointUrl: string | null;
  apiKey: string | null;
  apiSecret: string | null;
  webhookToken: string | null;
  hubId: string | null;
  defaultDeliveryMode: "HOME" | "STOP_DESK";
  enabled: boolean;
  updatedAt: string;
};

function generateWebhookToken(): string {
  return `wh_${randomBytes(12).toString("hex")}`;
}

function getSecretFromReq(req: NextRequest, body?: RowMap): string {
  const headerSecret = req.headers.get("x-store-secret")?.trim() || "";
  const bodySecret =
    typeof body?.storeSecret === "string" ? body.storeSecret.trim() : "";
  return headerSecret || bodySecret;
}

function buildCarrierKey(carrierName: string, rawKey?: unknown): string {
  const candidate =
    typeof rawKey === "string" && rawKey.trim() ? rawKey.trim() : carrierName;
  const resolved = resolveCarrierKey(candidate);
  if (resolved) return resolved;

  if (typeof rawKey === "string" && rawKey.trim()) {
    const cleaned = rawKey
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (cleaned) return cleaned;
  }

  const ascii = carrierName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (ascii) return ascii;

  let hash = 0;
  for (let i = 0; i < carrierName.length; i++) {
    hash = (hash * 31 + carrierName.charCodeAt(i)) >>> 0;
  }
  return `custom_carrier_${hash.toString(36)}`;
}

function parseJsonObj(raw: unknown): RowMap {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return raw as RowMap;
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as RowMap)
        : {};
    } catch {
      return {};
    }
  }
  return {};
}

function normalizeConfigRow(row: RowMap, merchantId: string): SavedCarrierConfig {
  const rawDelivery =
    row.defaultDeliveryMode ?? row.deliveryMode ?? row.deliveryType ?? "HOME";
  const isStopDesk =
    rawDelivery === "STOP_DESK" || rawDelivery === "stop_desk";
  const defaultDeliveryModeVal: "HOME" | "STOP_DESK" = isStopDesk
    ? "STOP_DESK"
    : "HOME";

  const enabledVal =
    typeof row.enabled === "boolean"
      ? row.enabled
      : typeof row.isActive === "boolean"
        ? row.isActive
        : true;

  const rawToken =
    typeof row.webhookToken === "string" && row.webhookToken.trim()
      ? row.webhookToken.trim()
      : null;

  return {
    id: typeof row.id === "string" && row.id ? row.id : randomUUID(),
    merchantId,
    carrierKey:
      typeof row.carrierKey === "string" && row.carrierKey
        ? buildCarrierKey(String(row.carrierName || row.carrierKey), row.carrierKey)
        : buildCarrierKey(String(row.carrierName || "carrier")),
    carrierName: String(row.carrierName || "").trim(),
    connectorType:
      typeof row.connectorType === "string" && row.connectorType.trim()
        ? row.connectorType.trim()
        : "CUSTOM_HTTP",
    endpointUrl:
      typeof row.endpointUrl === "string" && row.endpointUrl.trim()
        ? row.endpointUrl.trim()
        : null,
    apiKey:
      typeof row.apiKey === "string" && row.apiKey.trim()
        ? row.apiKey.trim()
        : null,
    apiSecret:
      typeof row.apiSecret === "string" && row.apiSecret.trim()
        ? row.apiSecret.trim()
        : null,
    webhookToken: rawToken,
    hubId:
      typeof row.hubId === "string" && row.hubId.trim()
        ? row.hubId.trim()
        : null,
    defaultDeliveryMode: defaultDeliveryModeVal,
    enabled: enabledVal,
    updatedAt:
      row.updatedAt instanceof Date
        ? row.updatedAt.toISOString()
        : typeof row.updatedAt === "string" && row.updatedAt
          ? row.updatedAt
          : new Date().toISOString(),
  };
}

function readMerchantConfigsFromJson(
  carrierConfigsRaw: unknown,
  merchantId: string
): SavedCarrierConfig[] {
  if (Array.isArray(carrierConfigsRaw)) {
    return carrierConfigsRaw
      .filter((item): item is RowMap => Boolean(item && typeof item === "object"))
      .map((item) => normalizeConfigRow(item, merchantId))
      .filter((c) => Boolean(c.carrierName));
  }
  const obj = parseJsonObj(carrierConfigsRaw);
  const list = Array.isArray(obj.carriers) ? obj.carriers : [];
  return list
    .filter((item): item is RowMap => Boolean(item && typeof item === "object"))
    .map((item) => normalizeConfigRow(item, merchantId))
    .filter((c) => Boolean(c.carrierName));
}

async function findMerchantBySecret(secret: string) {
  const clean = secret.trim();
  if (!clean) return null;

  const direct = await prisma.merchant.findFirst({
    where: {
      OR: [{ id: clean }, { storeName: clean }],
    },
    select: {
      id: true,
      storeName: true,
      carrierConfigs: true,
    },
  });
  if (direct) return direct;

  try {
    const rawMatches = await prisma.$queryRaw<
      Array<{ id: string; storeName: string; carrierConfigs: unknown }>
    >`
      SELECT "id", "storeName", "carrierConfigs"
      FROM "Merchant"
      WHERE "id" = ${clean}
         OR "storeName" = ${clean}
         OR "carrierConfigs"::text ILIKE ${"%" + clean + "%"}
         OR COALESCE("settingsJson"::text, '') ILIKE ${"%" + clean + "%"}
      LIMIT 10
    `;
    const matched = rawMatches.find((m) => {
      if (m.id === clean || m.storeName === clean) return true;
      const parsed = parseJsonObj(m.carrierConfigs);
      const storeSettingsObj = parseJsonObj(parsed.storeSettings);
      return (
        parsed.storeSecret === clean || storeSettingsObj.storeSecret === clean
      );
    });
    if (matched) return matched;
  } catch {
    // fallback إذا اختلف مخطط الأعمدة
  }

  const list = await prisma.merchant.findMany({
    select: {
      id: true,
      storeName: true,
      carrierConfigs: true,
    },
    take: 250,
  });

  return (
    list.find((m) => {
      if (m.id === clean || m.storeName === clean) return true;
      const parsed = parseJsonObj(m.carrierConfigs);
      const storeSettingsObj = parseJsonObj(parsed.storeSettings);
      return (
        parsed.storeSecret === clean || storeSettingsObj.storeSecret === clean
      );
    }) ?? null
  );
}

async function syncConfigsToMerchantJson(
  merchantId: string,
  currentRaw: unknown,
  config: SavedCarrierConfig,
  fallbackStoreSecret?: string
) {
  const existingList = readMerchantConfigsFromJson(currentRaw, merchantId);
  const previous = existingList.find(
    (item) =>
      item.carrierKey === config.carrierKey ||
      item.carrierName.toLowerCase() === config.carrierName.toLowerCase()
  );

  const mergedConfig: SavedCarrierConfig = {
    ...config,
    webhookToken: config.webhookToken ?? previous?.webhookToken ?? null,
  };

  const filtered = existingList.filter(
    (item) =>
      item.carrierKey !== config.carrierKey &&
      item.carrierName.toLowerCase() !== config.carrierName.toLowerCase()
  );
  const nextList = [...filtered, mergedConfig].sort((a, b) =>
    a.carrierName.localeCompare(b.carrierName)
  );

  const currentObj = parseJsonObj(currentRaw);
  const storeSettingsObj = parseJsonObj(currentObj.storeSettings);

  let dbSecret: string | undefined;
  try {
    const currentMerchant = await prisma.merchant.findUnique({
      where: { id: merchantId },
      select: { storeSecret: true },
    });
    if (
      typeof currentMerchant?.storeSecret === "string" &&
      currentMerchant.storeSecret.trim()
    ) {
      dbSecret = currentMerchant.storeSecret.trim();
    }
  } catch {
    // تجاهل في حال عدم وجود العمود في نسخة schema
  }

  const safeSecret =
    dbSecret ||
    (typeof currentObj.storeSecret === "string" &&
      currentObj.storeSecret.trim()) ||
    (typeof storeSettingsObj.storeSecret === "string" &&
      storeSettingsObj.storeSecret.trim()) ||
    (fallbackStoreSecret && fallbackStoreSecret.trim()) ||
    undefined;

  const nextPayload = {
    ...currentObj,
    ...(safeSecret ? { storeSecret: safeSecret } : {}),
    carriers: nextList,
  };

  try {
    await prisma.merchant.update({
      where: { id: merchantId },
      data: {
        carrierConfigs: nextPayload as never,
        ...(safeSecret ? { storeSecret: safeSecret } : {}),
      },
    });
  } catch {
    await prisma.merchant.update({
      where: { id: merchantId },
      data: {
        carrierConfigs: nextPayload as never,
      },
    });
  }
}

export async function GET(req: NextRequest) {
  try {
    const storeSecret = getSecretFromReq(req);
    if (!storeSecret) {
      return NextResponse.json(
        { error: "مفتاح المتجر مطلوب" },
        { status: 401 }
      );
    }

    const merchant = await findMerchantBySecret(storeSecret);
    if (!merchant) {
      return NextResponse.json({ configs: [] }, { status: 200 });
    }

    const fromJson = readMerchantConfigsFromJson(
      merchant.carrierConfigs,
      merchant.id
    );
    const rows = await prisma.carrierConfig.findMany({
      where: { merchantId: merchant.id },
      orderBy: { carrierName: "asc" },
    });

    const merged = new Map<string, SavedCarrierConfig>();
    for (const item of fromJson) {
      merged.set(item.carrierKey, item);
    }
    for (const r of rows) {
      const norm = normalizeConfigRow(r as unknown as RowMap, merchant.id);
      const prev = merged.get(norm.carrierKey);
      merged.set(norm.carrierKey, {
        ...norm,
        webhookToken: norm.webhookToken ?? prev?.webhookToken ?? null,
      });
    }

    const configs = Array.from(merged.values()).sort((a, b) =>
      a.carrierName.localeCompare(b.carrierName)
    );
    return NextResponse.json({ configs }, { status: 200 });
  } catch (err) {
    console.error("GET /api/carriers/config error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "تعذر تحميل إعدادات شركات التوصيل",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as RowMap;
    const storeSecret = getSecretFromReq(req, body);
    if (!storeSecret) {
      return NextResponse.json(
        { error: "مفتاح المتجر مطلوب" },
        { status: 401 }
      );
    }

    const carrierName =
      typeof body.carrierName === "string" ? body.carrierName.trim() : "";
    if (!carrierName) {
      return NextResponse.json(
        { error: "اسم شركة التوصيل مطلوب" },
        { status: 400 }
      );
    }

    const merchant = await findMerchantBySecret(storeSecret);
    if (!merchant) {
      return NextResponse.json(
        { error: "المتجر غير موجود، يرجى تسجيل الدخول أولاً" },
        { status: 404 }
      );
    }

    const carrierKey = buildCarrierKey(carrierName, body.carrierKey);
    const connectorType =
      typeof body.connectorType === "string" && body.connectorType.trim()
        ? body.connectorType.trim()
        : "CUSTOM_HTTP";
    const endpointUrl =
      typeof body.endpointUrl === "string" && body.endpointUrl.trim()
        ? body.endpointUrl.trim()
        : null;
    const apiKey =
      typeof body.apiKey === "string" && body.apiKey.trim()
        ? body.apiKey.trim()
        : null;
    const apiSecret =
      typeof body.apiSecret === "string" && body.apiSecret.trim()
        ? body.apiSecret.trim()
        : null;
    const hubId =
      typeof body.hubId === "string" && body.hubId.trim()
        ? body.hubId.trim()
        : null;

    const rawDelivery =
      body.defaultDeliveryMode ?? body.deliveryMode ?? body.deliveryType;
    const defaultDeliveryMode: "HOME" | "STOP_DESK" =
      rawDelivery === "STOP_DESK" || rawDelivery === "stop_desk"
        ? "STOP_DESK"
        : "HOME";

    const enabled =
      body.enabled === undefined
        ? Boolean(apiKey || endpointUrl || hubId)
        : Boolean(body.enabled);

    const rotateToken = body.rotateWebhookToken === true;

    const existing = await prisma.carrierConfig.findFirst({
      where: {
        merchantId: merchant.id,
        OR: [
          { carrierKey },
          { carrierName: { equals: carrierName, mode: "insensitive" } },
        ],
      },
    });

    const existingToken =
      typeof existing?.webhookToken === "string" && existing.webhookToken.trim()
        ? existing.webhookToken.trim()
        : null;

    const nextWebhookToken =
      rotateToken || !existingToken ? generateWebhookToken() : existingToken;

    const record = existing
      ? await prisma.carrierConfig.update({
          where: { id: existing.id },
          data: {
            carrierKey,
            carrierName,
            connectorType,
            endpointUrl,
            apiKey,
            apiSecret,
            webhookToken: nextWebhookToken,
            hubId,
            defaultDeliveryMode,
            enabled,
          },
        })
      : await prisma.carrierConfig.create({
          data: {
            id: randomUUID(),
            merchantId: merchant.id,
            carrierKey,
            carrierName,
            connectorType,
            endpointUrl,
            apiKey,
            apiSecret,
            webhookToken: nextWebhookToken,
            hubId,
            defaultDeliveryMode,
            enabled,
          },
        });

    const normalized = normalizeConfigRow(
      record as unknown as RowMap,
      merchant.id
    );

    await syncConfigsToMerchantJson(
      merchant.id,
      merchant.carrierConfigs,
      normalized,
      storeSecret
    );

    return NextResponse.json({ config: normalized }, { status: 200 });
  } catch (err) {
    console.error("POST /api/carriers/config error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "تعذر حفظ إعدادات شركة التوصيل",
      },
      { status: 500 }
    );
  }
}