import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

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
  const normalized = `${carrierName} ${connectorType}`.toLowerCase();
  if (normalized.includes("yalidine")) {
    return "https://api.yalidine.app/v1/parcels/";
  }
  if (normalized.includes("zr")) {
    return "https://procolis.com/api_v1/add_parcel";
  }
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
  merchantId: string,
  carrierKey: string,
  carrierName: string
): Promise<Record<string, unknown> | null> {
  try {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT *
      FROM "CarrierConfig"
      WHERE "merchantId" = ${merchantId}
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

    if (!storeSecret || storeSecret.trim().length < 6) {
      return NextResponse.json(
        { error: "Invalid or missing storeSecret" },
        { status: 401 }
      );
    }
    if (!orderId) {
      return NextResponse.json(
        { error: "orderId is required" },
        { status: 400 }
      );
    }

    const orderRows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT *
      FROM "Order"
      WHERE "id" = ${orderId}
      LIMIT 1
    `;
    const order = orderRows[0];

    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const orderMerchantId = String(order.merchantId || "");
    if (orderMerchantId && orderMerchantId !== storeSecret) {
      return NextResponse.json(
        { error: "Order does not belong to this store" },
        { status: 403 }
      );
    }

    const existingCarrier =
      typeof order.carrierName === "string" ? order.carrierName : "";
    const requestedCarrierName =
      typeof body.carrierName === "string" && body.carrierName.trim()
        ? body.carrierName.trim()
        : existingCarrier || "Yalidine";

    const carrierKey = requestedCarrierName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_");

    const config = await findCarrierConfigRaw(
      orderMerchantId || storeSecret,
      carrierKey,
      requestedCarrierName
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
      !config;

    const currentStatusStr = String(order.status || "PENDING_CONFIRMATION");
    const nextStatusValue =
      currentStatusStr === "PENDING_CONFIRMATION" ||
      currentStatusStr === "CONFIRMED"
        ? "SHIPPED"
        : currentStatusStr;

    if (isMockDispatch) {
      const mockTrackingCode =
        (typeof body.trackingCode === "string" && body.trackingCode.trim()) ||
        `MOCK-${requestedCarrierName
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, "")}-${Date.now()}`;

      await prisma.$executeRaw`
        UPDATE "Order"
        SET
          "carrierName" = ${requestedCarrierName},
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
        message: `محاكاة إرسال عبر ${requestedCarrierName} وتوليد رقم تتبع: ${mockTrackingCode}`,
        outcome: "DISPATCHED",
      });

      return NextResponse.json(
        {
          order: updatedRows[0] ?? {
            ...order,
            carrierName: requestedCarrierName,
            trackingCode: mockTrackingCode,
            status: nextStatusValue,
          },
          trackingCode: mockTrackingCode,
          mock: true,
        },
        { status: 200 }
      );
    }

    const targetUrl =
      (typeof config?.endpointUrl === "string" && config.endpointUrl.trim()) ||
      getDefaultEndpoint(
        requestedCarrierName,
        typeof config?.connectorType === "string" ? config.connectorType : ""
      );
    const hasCredentials = Boolean(apiKeyVal || apiSecretVal);
    const isEnabled = config?.enabled === undefined ? true : Boolean(config.enabled);

    if (!config || !isEnabled || !targetUrl || !hasCredentials) {
      return NextResponse.json(
        {
          error:
            "إعدادات الربط لهذه الشركة غير مكتملة أو غير مفعّلة. يرجى حفظ رابط الـ API ومفاتيح الحساب وتفعيل الشركة أولاً.",
        },
        { status: 400 }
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
        message: `فشل الإرسال إلى ${requestedCarrierName} (${carrierRes.status})`,
        outcome: "DISPATCH_FAILED",
      });
      return NextResponse.json(
        {
          error: `رفضت شركة التوصيل (${requestedCarrierName}) طلب الإرسال (${carrierRes.status})`,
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
        "carrierName" = ${requestedCarrierName},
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
      message: `تم إرسال الطرد عبر ${requestedCarrierName} وتوليد رقم التتبع: ${realTrackingCode}`,
      outcome: "DISPATCHED",
    });

    return NextResponse.json(
      {
        order: updatedRows[0] ?? {
          ...order,
          carrierName: requestedCarrierName,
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