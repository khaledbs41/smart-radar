import { NextRequest, NextResponse } from "next/server";
import { PrismaClient, DeliveryMode } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
const prisma = globalForPrisma.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

function getSecretFromReq(req: NextRequest, body?: Record<string, unknown>): string {
  const headerSecret = req.headers.get("x-store-secret")?.trim() || "";
  const bodySecret =
    typeof body?.storeSecret === "string" ? body.storeSecret.trim() : "";
  return headerSecret || bodySecret;
}

async function findOrCreateMerchantBySecret(secret: string, createIfMissing = false) {
  const merchants = await prisma.merchant.findMany({
    select: { id: true, settingsJson: true },
  });

  for (const m of merchants) {
    if (!m.settingsJson) continue;
    try {
      const parsed = JSON.parse(m.settingsJson) as Record<string, unknown>;
      if (parsed.storeSecret === secret || parsed.webhookSecret === secret) {
        return m;
      }
    } catch {
      // تجاهل JSON غير صالح
    }
  }

  if (!createIfMissing) return null;

  const safeSlug = secret.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "store";
  return prisma.merchant.create({
    data: {
      storeName: `متجر ${safeSlug}`,
      email: `${safeSlug}-${Date.now()}@smart-radar.local`,
      settingsJson: JSON.stringify({ storeSecret: secret }),
    },
    select: { id: true, settingsJson: true },
  });
}

export async function GET(req: NextRequest) {
  try {
    const storeSecret = getSecretFromReq(req);
    if (!storeSecret) {
      return NextResponse.json({ error: "Missing storeSecret" }, { status: 401 });
    }

    const merchant = await findOrCreateMerchantBySecret(storeSecret, false);
    if (!merchant) {
      return NextResponse.json({ configs: [] }, { status: 200 });
    }

    const configs = await prisma.carrierConfig.findMany({
      where: { merchantId: merchant.id },
      orderBy: { carrierName: "asc" },
    });

    return NextResponse.json({ configs }, { status: 200 });
  } catch (err) {
    console.error("GET /api/carriers/config error:", err);
    return NextResponse.json(
      { error: "Failed to load carrier configs" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const storeSecret = getSecretFromReq(req, body);
    if (!storeSecret) {
      return NextResponse.json({ error: "Missing storeSecret" }, { status: 401 });
    }

    const carrierName =
      typeof body.carrierName === "string" ? body.carrierName.trim() : "";
    if (!carrierName) {
      return NextResponse.json({ error: "carrierName is required" }, { status: 400 });
    }

    const carrierKey =
      typeof body.carrierKey === "string" && body.carrierKey.trim()
        ? body.carrierKey.trim()
        : carrierName.toLowerCase().replace(/[^a-z0-9]+/g, "_");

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

    const defaultDeliveryMode: DeliveryMode =
      body.defaultDeliveryMode === "STOP_DESK"
        ? DeliveryMode.STOP_DESK
        : DeliveryMode.HOME;

    const enabled = Boolean(body.enabled) && Boolean(apiKey || endpointUrl);

    const merchant = await findOrCreateMerchantBySecret(storeSecret, true);
    if (!merchant) {
      return NextResponse.json({ error: "Merchant not found" }, { status: 404 });
    }

    const saved = await prisma.carrierConfig.upsert({
      where: {
        merchantId_carrierKey: {
          merchantId: merchant.id,
          carrierKey,
        },
      },
      update: {
        carrierName,
        connectorType,
        endpointUrl,
        apiKey,
        apiSecret,
        hubId,
        defaultDeliveryMode,
        enabled,
      },
      create: {
        merchantId: merchant.id,
        carrierKey,
        carrierName,
        connectorType,
        endpointUrl,
        apiKey,
        apiSecret,
        hubId,
        defaultDeliveryMode,
        enabled,
      },
    });

    return NextResponse.json({ config: saved }, { status: 200 });
  } catch (err) {
    console.error("POST /api/carriers/config error:", err);
    return NextResponse.json(
      { error: "Failed to save carrier config" },
      { status: 500 }
    );
  }
}