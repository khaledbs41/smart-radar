import { NextRequest, NextResponse } from "next/server";
import { OrderStatus } from "@prisma/client";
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
    const recLogModel = (
      prisma as unknown as {
        recoveryLog?: {
          create: (args: { data: Record<string, unknown> }) => Promise<unknown>;
        };
      }
    ).recoveryLog;
    if (!recLogModel) return;
    await recLogModel.create({
      data: {
        orderId: params.orderId,
        channel: params.channel,
        message: params.message,
        outcome: params.outcome,
      },
    });
  } catch (logErr) {
    console.warn("Skipping recoveryLog insert:", logErr);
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

    const orderRecord = await prisma.order.findUnique({
      where: { id: orderId },
    });

    if (!orderRecord) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const orderAsMap = orderRecord as unknown as Record<string, unknown>;
    const orderMerchantId = String(orderAsMap.merchantId || "");
    if (orderMerchantId && orderMerchantId !== storeSecret) {
      return NextResponse.json(
        { error: "Order does not belong to this store" },
        { status: 403 }
      );
    }

    const existingCarrier =
      typeof orderAsMap.carrierName === "string" ? orderAsMap.carrierName : "";
    const requestedCarrierName =
      typeof body.carrierName === "string" && body.carrierName.trim()
        ? body.carrierName.trim()
        : existingCarrier || "Yalidine";

    const carrierKey = requestedCarrierName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_");

    let config: Record<string, unknown> | null = null;
    try {
      const carrierConfigModel = (
        prisma as unknown as {
          carrierConfig?: {
            findFirst: (
              args: Record<string, unknown>
            ) => Promise<Record<string, unknown> | null>;
          };
        }
      ).carrierConfig;

      if (carrierConfigModel) {
        config = await carrierConfigModel.findFirst({
          where: {
            merchantId: orderMerchantId || storeSecret,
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
      }
    } catch (cfgErr) {
      console.warn("carrierConfig lookup fallback:", cfgErr);
    }

    const apiKeyVal = typeof config?.apiKey === "string" ? config.apiKey.trim() : "";
    const apiSecretVal =
      typeof config?.apiSecret === "string" ? config.apiSecret.trim() : "";
    const hubIdVal = typeof config?.hubId === "string" ? config.hubId.trim() : "";

    const isMockDispatch =
      process.env.MOCK_DISPATCH === "true" ||
      apiKeyVal === "test" ||
      apiSecretVal === "test" ||
      hubIdVal === "test" ||
      storeSecret === "test";

    const currentStatusStr = String(orderAsMap.status || "PENDING_CONFIRMATION");
    const nextStatusValue =
      currentStatusStr === "PENDING_CONFIRMATION" ||
      currentStatusStr === "CONFIRMED"
        ? OrderStatus.SHIPPED
        : (orderRecord.status as OrderStatus);

    if (isMockDispatch) {
      const mockTrackingCode =
        (typeof body.trackingCode === "string" && body.trackingCode.trim()) ||
        `MOCK-${requestedCarrierName
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, "")}-${Date.now()}`;

      const updatedOrder = await prisma.order.update({
        where: { id: orderRecord.id },
        data: {
          carrierName: requestedCarrierName,
          trackingCode: mockTrackingCode,
          status: nextStatusValue,
        },
      });

      await safeCreateRecoveryLog({
        orderId: orderRecord.id,
        channel: "CARRIER",
        message: `محاكاة إرسال عبر ${requestedCarrierName} وتوليد رقم تتبع: ${mockTrackingCode}`,
        outcome: "DISPATCHED",
      });

      return NextResponse.json(
        { order: updatedOrder, trackingCode: mockTrackingCode, mock: true },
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
    if (apiKeyVal) {
      headers["Authorization"] = `Bearer ${apiKeyVal}`;
      headers["X-API-KEY"] = apiKeyVal;
    }
    if (apiSecretVal) {
      headers["X-API-SECRET"] = apiSecretVal;
    }

    const productLabel = String(
      orderAsMap.productSummary ?? orderAsMap.productName ?? "Produit"
    );
    const communeLabel = String(orderAsMap.commune || "");
    const wilayaLabel = String(orderAsMap.wilayaName || "");
    const addressLabel = String(
      orderAsMap.address || communeLabel || wilayaLabel || ""
    );

    const carrierPayload = {
      orderId: orderRecord.id,
      externalOrderId: orderAsMap.externalOrderId ?? null,
      customerName: orderRecord.customerName,
      customerPhone: orderRecord.customerPhone,
      wilayaCode: orderRecord.wilayaCode,
      wilayaName: orderRecord.wilayaName,
      commune: communeLabel,
      address: addressLabel,
      productName: productLabel,
      productSummary: productLabel,
      quantity: orderRecord.quantity,
      totalAmountDzd: orderRecord.totalAmountDzd,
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
        orderId: orderRecord.id,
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

    const updatedOrder = await prisma.order.update({
      where: { id: orderRecord.id },
      data: {
        carrierName: requestedCarrierName,
        trackingCode: realTrackingCode,
        status: nextStatusValue,
      },
    });

    await safeCreateRecoveryLog({
      orderId: orderRecord.id,
      channel: "CARRIER",
      message: `تم إرسال الطرد عبر ${requestedCarrierName} وتوليد رقم التتبع: ${realTrackingCode}`,
      outcome: "DISPATCHED",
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