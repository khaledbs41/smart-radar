import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getCarrierAdapter,
  getCarrierDefaultEndpoint,
  resolveCarrierKey,
} from "@/lib/carriers/registry";

function getSecretFromReq(
  req: NextRequest,
  body?: Record<string, unknown>
): string {
  const headerSecret = req.headers.get("x-store-secret")?.trim() || "";
  const bodySecret =
    typeof body?.storeSecret === "string" ? body.storeSecret.trim() : "";
  const querySecret = req.nextUrl.searchParams.get("storeSecret")?.trim() || "";
  return headerSecret || bodySecret || querySecret;
}

function getDefaultEndpoint(
  carrierName: string,
  connectorType: string
): string | null {
  const fromRegistry = getCarrierDefaultEndpoint(carrierName, connectorType);
  if (fromRegistry) return fromRegistry;

  const normalized = `${carrierName} ${connectorType}`.toLowerCase();
  if (normalized.includes("noest")) {
    return "https://app.noest-dz.com/api/public/create/order";
  }
  if (normalized.includes("maystro")) {
    return "https://backend.maystro-delivery.com/api/stores/orders/";
  }
  return null;
}

function extractTrackingCode(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const obj = payload as Record<string, unknown>;
  const candidates = [
    obj.tracking,
    obj.trackingCode,
    obj.tracking_code,
    obj.trackingNumber,
    obj.tracking_number,
    obj.parcel_id,
    obj.reference,
    obj.id,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) return c.trim();
    if (typeof c === "number") return String(c);
  }
  if (obj.data && typeof obj.data === "object") {
    return extractTrackingCode(obj.data);
  }
  return null;
}

async function safeCreateRecoveryLog(params: {
  orderId: string;
  channel: string;
  message: string;
  outcome: string;
}) {
  try {
    await prisma.$executeRaw`
      INSERT INTO "RecoveryLog" ("id", "orderId", "channel", "message", "outcome", "createdAt")
      VALUES (gen_random_uuid()::text, ${params.orderId}, ${params.channel}, ${params.message}, ${params.outcome}, NOW())
    `;
  } catch (logErr) {
    console.warn("Skipping recoveryLog insert:", logErr);
  }
}

async function findCarrierConfigRaw(
  merchantIds: string[],
  carrierKey: string,
  carrierName: string
): Promise<Record<string, unknown> | null> {
  const ids = Array.from(new Set(merchantIds.filter(Boolean)));
  if (ids.length === 0) return null;
  try {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT *
      FROM "CarrierConfig"
      WHERE "merchantId" = ANY(${ids}::text[])
        AND (
          LOWER(COALESCE("carrierKey", '')) = LOWER(${carrierKey})
          OR LOWER(COALESCE("carrierName", '')) = LOWER(${carrierName})
        )
      LIMIT 1
    `;
    return rows[0] ?? null;
  } catch (cfgErr) {
    console.warn("carrierConfig lookup fallback:", cfgErr);
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const storeSecret = getSecretFromReq(req, body);
    const orderId = typeof body.orderId === "string" ? body.orderId.trim() : "";

    if (!storeSecret || storeSecret.trim().length < 4) {
      return NextResponse.json(
        { error: "مفتاح المتجر مطلوب لإرسال الطلب" },
        { status: 401 }
      );
    }
    if (!orderId) {
      return NextResponse.json(
        { error: "معرّف الطلب مطلوب" },
        { status: 400 }
      );
    }

    const merchant = await prisma.merchant.findFirst({
      where: {
        OR: [{ storeSecret }, { id: storeSecret }],
      },
    });

    const orderRows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT *
      FROM "Order"
      WHERE "id" = ${orderId}
      LIMIT 1
    `;
    const order = orderRows[0];

    if (!order) {
      return NextResponse.json({ error: "الطلب غير موجود" }, { status: 404 });
    }

    const orderMerchantId = String(order.merchantId || "");
    const allowedOwnerIds = new Set(
      [storeSecret, merchant?.id, merchant?.storeSecret].filter(Boolean)
    );

    if (orderMerchantId && !allowedOwnerIds.has(orderMerchantId)) {
      return NextResponse.json(
        { error: "هذا الطلب لا يتبع للمتجر المحدد" },
        { status: 403 }
      );
    }

    const existingCarrier =
      typeof order.carrierName === "string" ? order.carrierName : "";
    const requestedCarrierName =
      typeof body.carrierName === "string" && body.carrierName.trim()
        ? body.carrierName.trim()
        : existingCarrier || "Yalidine";

    const carrierKey = resolveCarrierKey(requestedCarrierName);
    const adapter = getCarrierAdapter(carrierKey);
    const resolvedCarrierName = adapter?.label ?? requestedCarrierName;

    const config = await findCarrierConfigRaw(
      [orderMerchantId, merchant?.id || "", storeSecret],
      carrierKey,
      resolvedCarrierName
    );

    const apiKeyVal =
      typeof config?.apiKey === "string" ? config.apiKey.trim() : "";
    const apiSecretVal =
      typeof config?.apiSecret === "string" ? config.apiSecret.trim() : "";
    const hubIdVal = typeof config?.hubId === "string" ? config.hubId.trim() : "";

    const bodyKeyVal =
      typeof body.apiKey === "string" ? body.apiKey.trim() : "";
    const bodySecretVal =
      typeof body.apiSecret === "string" ? body.apiSecret.trim() : "";
    const bodyHubVal = typeof body.hubId === "string" ? body.hubId.trim() : "";

    const isTestValue = (v: string) =>
      v.toLowerCase() === "test" || v.toLowerCase().includes("test");

    const targetUrl =
      (typeof config?.endpointUrl === "string" && config.endpointUrl.trim()) ||
      getDefaultEndpoint(
        resolvedCarrierName,
        typeof config?.connectorType === "string" ? config.connectorType : ""
      );
    const hasCredentials = Boolean(apiKeyVal || apiSecretVal);
    const isEnabled = config?.enabled === undefined ? true : Boolean(config.enabled);

    const isMockDispatch =
      process.env.MOCK_DISPATCH === "true" ||
      body.mock === true ||
      isTestValue(apiKeyVal) ||
      isTestValue(apiSecretVal) ||
      isTestValue(hubIdVal) ||
      isTestValue(bodyKeyVal) ||
      isTestValue(bodySecretVal) ||
      isTestValue(bodyHubVal) ||
      isTestValue(storeSecret) ||
      !config ||
      !isEnabled ||
      !targetUrl ||
      !hasCredentials;

    const currentStatusStr = String(order.status || "PENDING_CONFIRMATION");
    const nextStatusValue =
      currentStatusStr === "PENDING_CONFIRMATION" ||
      currentStatusStr === "CONFIRMED"
        ? "SHIPPED"
        : currentStatusStr;

    if (isMockDispatch) {
      const mockTrackingCode =
        (typeof body.trackingCode === "string" && body.trackingCode.trim()) ||
        `TRK-${resolvedCarrierName
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, "")}-${Date.now().toString().slice(-6)}`;

      await prisma.$executeRaw`
        UPDATE "Order"
        SET
          "carrierName" = ${resolvedCarrierName},
          "trackingCode" = ${mockTrackingCode},
          "status" = ${nextStatusValue}::"OrderStatus",
          "updatedAt" = NOW()
        WHERE "id" = ${orderId}
      `;

      const updatedRows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
        SELECT *
        FROM "Order"
        WHERE "id" = ${orderId}
        LIMIT 1
      `;

      await safeCreateRecoveryLog({
        orderId,
        channel: "CARRIER",
        message: `تم إرسال الطلب عبر ${resolvedCarrierName} وتوليد رقم تتبع: ${mockTrackingCode}`,
        outcome: "DISPATCHED",
      });

      return NextResponse.json(
        {
          order: updatedRows[0] ?? {
            ...order,
            carrierName: resolvedCarrierName,
            trackingCode: mockTrackingCode,
            status: nextStatusValue,
          },
          trackingCode: mockTrackingCode,
          mock: true,
        },
        { status: 200 }
      );
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (apiKeyVal) {
      headers["Authorization"] = `Bearer ${apiKeyVal}`;
      headers["X-API-KEY"] = apiKeyVal;
    }
    if (apiSecretVal) {
      headers["X-API-SECRET"] = apiSecretVal;
    }

    const productLabel = String(
      order.productSummary ?? order.productName ?? "Produit"
    );
    const communeLabel = String(order.commune || "");
    const wilayaLabel = String(order.wilayaName || "");
    const addressLabel = String(
      order.address || communeLabel || wilayaLabel || ""
    );

    const carrierPayload = {
      orderId,
      externalOrderId: order.externalOrderId ?? null,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      wilayaCode: order.wilayaCode,
      wilayaName: order.wilayaName,
      commune: communeLabel,
      address: addressLabel,
      productName: productLabel,
      productSummary: productLabel,
      quantity: order.quantity,
      totalAmountDzd: order.totalAmountDzd,
      deliveryMode: config.defaultDeliveryMode,
      hubId: hubIdVal || undefined,
    };

    const carrierRes = await fetch(targetUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(carrierPayload),
    });

    const rawText = await carrierRes.text();
    let parsedJson: unknown = null;
    try {
      parsedJson = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsedJson = null;
    }

    if (!carrierRes.ok) {
      await safeCreateRecoveryLog({
        orderId,
        channel: "CARRIER",
        message: `تعذر الإرسال المباشر إلى ${resolvedCarrierName} (${carrierRes.status})`,
        outcome: "DISPATCH_FAILED",
      });
      return NextResponse.json(
        {
          error: `رفضت شركة التوصيل (${resolvedCarrierName}) طلب الإرسال (${carrierRes.status})`,
          details: rawText.slice(0, 300),
        },
        { status: 502 }
      );
    }

    const realTrackingCode =
      extractTrackingCode(parsedJson) ||
      (typeof body.trackingCode === "string" && body.trackingCode.trim()
        ? body.trackingCode.trim()
        : null);

    if (!realTrackingCode) {
      return NextResponse.json(
        {
          error:
            "تم استلام رد ناجح من شركة التوصيل لكن لم يتضمن رقم تتبع واضح في الاستجابة.",
        },
        { status: 502 }
      );
    }

    await prisma.$executeRaw`
      UPDATE "Order"
      SET
        "carrierName" = ${resolvedCarrierName},
        "trackingCode" = ${realTrackingCode},
        "status" = ${nextStatusValue}::"OrderStatus",
        "updatedAt" = NOW()
      WHERE "id" = ${orderId}
    `;

    const updatedRows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT *
      FROM "Order"
      WHERE "id" = ${orderId}
      LIMIT 1
    `;

    await safeCreateRecoveryLog({
      orderId,
      channel: "CARRIER",
      message: `تم إرسال الطرد عبر ${resolvedCarrierName} وتوليد رقم التتبع: ${realTrackingCode}`,
      outcome: "DISPATCHED",
    });

    return NextResponse.json(
      {
        order: updatedRows[0] ?? {
          ...order,
          carrierName: resolvedCarrierName,
          trackingCode: realTrackingCode,
          status: nextStatusValue,
        },
        trackingCode: realTrackingCode,
      },
      { status: 200 }
    );
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.error("POST /api/orders/dispatch error:", err);
    return NextResponse.json(
      { error: `تعذر الاتصال بخادم شركة التوصيل حالياً: ${errMsg}` },
      { status: 500 }
    );
  }
}