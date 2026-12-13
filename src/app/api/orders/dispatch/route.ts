import { NextRequest, NextResponse } from "next/server";
import { PrismaClient, OrderStatus } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
const prisma = globalForPrisma.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

function getSecretFromReq(
  req: NextRequest,
  body?: Record<string, unknown>
): string {
  const headerSecret = req.headers.get("x-store-secret")?.trim() || "";
  const bodySecret =
    typeof body?.storeSecret === "string" ? body.storeSecret.trim() : "";
  return headerSecret || bodySecret;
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

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const storeSecret = getSecretFromReq(req, body);
    const orderId = typeof body.orderId === "string" ? body.orderId.trim() : "";

    if (!storeSecret) {
      return NextResponse.json(
        { error: "Missing storeSecret" },
        { status: 401 }
      );
    }
    if (!orderId) {
      return NextResponse.json(
        { error: "orderId is required" },
        { status: 400 }
      );
    }

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { merchant: true },
    });

    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const requestedCarrierName =
      typeof body.carrierName === "string" && body.carrierName.trim()
        ? body.carrierName.trim()
        : order.carrierName || "";

    if (!requestedCarrierName) {
      return NextResponse.json(
        { error: "يرجى اختيار شركة توصيل قبل الإرسال" },
        { status: 400 }
      );
    }

    const carrierKey = requestedCarrierName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_");
    const config = await prisma.carrierConfig.findFirst({
      where: {
        merchantId: order.merchantId,
        OR: [
          { carrierKey },
          {
            carrierName: {
              equals: requestedCarrierName,
              mode: "insensitive",
            },
          },
        ],
      },
    });

    const isMockDispatch =
      process.env.MOCK_DISPATCH === "true" ||
      config?.apiKey === "test" ||
      config?.apiSecret === "test" ||
      storeSecret === "test";

    if (isMockDispatch) {
      const mockTrackingCode =
        (typeof body.trackingCode === "string" && body.trackingCode.trim()) ||
        `MOCK-${requestedCarrierName
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, "")}-${Date.now()}`;

      const updatedOrder = await prisma.order.update({
        where: { id: order.id },
        data: {
          carrierName: requestedCarrierName,
          trackingCode: mockTrackingCode,
          status:
            order.status === OrderStatus.PENDING_CONFIRMATION ||
            order.status === OrderStatus.CONFIRMED
              ? OrderStatus.SHIPPED
              : order.status,
        },
        include: { recoveryLogs: true },
      });

      await prisma.recoveryLog.create({
        data: {
          orderId: order.id,
          channel: "CARRIER",
          message: `محاكاة إرسال عبر ${requestedCarrierName} وتوليد رقم تتبع: ${mockTrackingCode}`,
          outcome: "DISPATCHED",
        },
      });

      return NextResponse.json(
        { order: updatedOrder, trackingCode: mockTrackingCode, mock: true },
        { status: 200 }
      );
    }

    const targetUrl =
      config?.endpointUrl ||
      getDefaultEndpoint(requestedCarrierName, config?.connectorType || "");
    const hasCredentials = Boolean(config?.apiKey || config?.apiSecret);

    if (!config || !config.enabled || !targetUrl || !hasCredentials) {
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
    if (config.apiKey) {
      headers["Authorization"] = `Bearer ${config.apiKey}`;
      headers["X-API-KEY"] = config.apiKey;
    }
    if (config.apiSecret) {
      headers["X-API-SECRET"] = config.apiSecret;
    }

    const carrierPayload = {
      orderId: order.id,
      externalOrderId: order.externalOrderId,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      wilayaCode: order.wilayaCode,
      wilayaName: order.wilayaName,
      commune: order.commune || "",
      address: order.address || order.commune || order.wilayaName,
      productName: order.productName,
      quantity: order.quantity,
      totalAmountDzd: order.totalAmountDzd,
      deliveryMode: config.defaultDeliveryMode,
      hubId: config.hubId || undefined,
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
      await prisma.recoveryLog.create({
        data: {
          orderId: order.id,
          channel: "CARRIER",
          message: `فشل الإرسال إلى ${requestedCarrierName} (${carrierRes.status})`,
          outcome: "DISPATCH_FAILED",
        },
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

    const updatedOrder = await prisma.order.update({
      where: { id: order.id },
      data: {
        carrierName: requestedCarrierName,
        trackingCode: realTrackingCode,
        status:
          order.status === OrderStatus.PENDING_CONFIRMATION ||
          order.status === OrderStatus.CONFIRMED
            ? OrderStatus.SHIPPED
            : order.status,
      },
      include: { recoveryLogs: true },
    });

    await prisma.recoveryLog.create({
      data: {
        orderId: order.id,
        channel: "CARRIER",
        message: `تم إرسال الطرد عبر ${requestedCarrierName} وتوليد رقم التتبع: ${realTrackingCode}`,
        outcome: "DISPATCHED",
      },
    });

    return NextResponse.json(
      { order: updatedOrder, trackingCode: realTrackingCode },
      { status: 200 }
    );
  } catch (err) {
    console.error("POST /api/orders/dispatch error:", err);
    return NextResponse.json(
      { error: "تعذر الاتصال بخادم شركة التوصيل حالياً" },
      { status: 500 }
    );
  }
}