import { NextRequest, NextResponse } from "next/server";
import { OrderStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { notifyCustomerOnStatusChange } from "@/lib/notifyCustomer";

type WebhookPayload = {
  trackingCode?: string;
  tracking_code?: string;
  parcelCode?: string;
  orderId?: string;
  externalOrderId?: string;
  external_order_id?: string;
  status?: string;
  state?: string;
  event?: string;
  note?: string;
  deliveryNote?: string;
  carrierName?: string;
};

function normalizeProvider(raw: string): string {
  return decodeURIComponent(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

function mapCarrierStatusToOrderStatus(rawStatus: string): OrderStatus | null {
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
      "expedie",
      "picked_up",
      "قيد التوصيل",
      "في الطريق",
    ].some((k) => s.includes(k))
  ) {
    return OrderStatus.SHIPPED;
  }

  if (
    ["confirmed", "confirme", "confirmee", "مؤكد"].some((k) => s.includes(k))
  ) {
    return OrderStatus.CONFIRMED;
  }

  if (["pending", "en_attente", "قيد الانتظار"].some((k) => s.includes(k))) {
    return OrderStatus.PENDING_CONFIRMATION;
  }

  return null;
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ provider: string; token: string }> }
) {
  const { provider, token } = await context.params;
  if (!token || token.length < 6) {
    return NextResponse.json({ ok: false, error: "Invalid token" }, { status: 400 });
  }

  const config = await prisma.carrierConfig.findUnique({
    where: { webhookToken: token },
    select: { id: true, carrierKey: true, carrierName: true, enabled: true },
  });

  if (!config || config.enabled === false) {
    return NextResponse.json({ ok: false, error: "Webhook not found" }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    provider: normalizeProvider(provider),
    carrierName: config.carrierName,
    ready: true,
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ provider: string; token: string }> }
) {
  try {
    const { provider, token } = await context.params;
    const normalizedProvider = normalizeProvider(provider);

    if (!token || token.trim().length < 6) {
      return NextResponse.json(
        { ok: false, error: "Invalid webhook token" },
        { status: 400 }
      );
    }

    const config = await prisma.carrierConfig.findUnique({
      where: { webhookToken: token.trim() },
      select: {
        id: true,
        merchantId: true,
        carrierKey: true,
        carrierName: true,
        enabled: true,
      },
    });

    if (!config) {
      return NextResponse.json(
        { ok: false, error: "Unknown webhook token" },
        { status: 404 }
      );
    }

    if (config.enabled === false) {
      return NextResponse.json(
        { ok: false, error: "Carrier integration is disabled" },
        { status: 403 }
      );
    }

    const configKey = normalizeProvider(config.carrierKey || config.carrierName);
    if (normalizedProvider && configKey && normalizedProvider !== configKey) {
      return NextResponse.json(
        { ok: false, error: "Provider mismatch for this webhook token" },
        { status: 400 }
      );
    }

    const body = (await req.json().catch(() => null)) as WebhookPayload | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON payload" },
        { status: 400 }
      );
    }

    const trackingCode = (
      body.trackingCode ||
      body.tracking_code ||
      body.parcelCode ||
      ""
    ).trim();
    const externalOrderId = (
      body.externalOrderId ||
      body.external_order_id ||
      ""
    ).trim();
    const orderId = (body.orderId || "").trim();

    if (!trackingCode && !externalOrderId && !orderId) {
      return NextResponse.json(
        { ok: false, error: "Missing trackingCode, externalOrderId, or orderId" },
        { status: 400 }
      );
    }

    const rawStatus = String(body.status || body.state || body.event || "");
    const mappedStatus = mapCarrierStatusToOrderStatus(rawStatus);
    if (!mappedStatus) {
      return NextResponse.json(
        { ok: false, error: "Unsupported or missing order status", receivedStatus: rawStatus },
        { status: 422 }
      );
    }

    const orFilters = [
      trackingCode ? { trackingCode } : null,
      externalOrderId ? { externalOrderId } : null,
      orderId ? { id: orderId } : null,
    ].filter((item): item is NonNullable<typeof item> => item !== null);

    const order = await prisma.order.findFirst({
      where: {
        merchantId: config.merchantId,
        OR: orFilters,
      },
      select: {
    id: true,
    merchantId: true,
    status: true,
    trackingCode: true,
    deliveryNote: true,
    customerName: true,
    customerPhone: true,
    carrierName: true,
    totalAmountDzd: true,
  },
    });

    if (!order) {
      return NextResponse.json(
        { ok: false, error: "Order not found for this merchant" },
        { status: 404 }
      );
    }

    const nextNote = (body.deliveryNote || body.note || "").trim();
    const statusChanged = order.status !== mappedStatus;

    const updatedOrder = await prisma.order.update({
      where: { id: order.id },
      data: {
        status: mappedStatus,
        carrierName: body.carrierName?.trim() || config.carrierName,
        trackingCode: trackingCode || order.trackingCode,
        deliveryNote: nextNote ? nextNote : order.deliveryNote,
      },
      select: {
        id: true,
        status: true,
        trackingCode: true,
        carrierName: true,
        updatedAt: true,
      },
    });

    await prisma.carrierConfig.update({
      where: { id: config.id },
      data: { lastSyncedAt: new Date() },
    });

    if (statusChanged) {
  try {
    const merchant = await prisma.merchant.findUnique({
      where: { id: config.merchantId },
      select: {
        id: true,
        storeName: true,
        autoNotifyEnabled: true,
        notifyChannel: true,
        notifyLanguage: true,
      },
    });

    if (merchant) {
      await notifyCustomerOnStatusChange({
        order: {
          id: order.id,
          merchantId: order.merchantId,
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          trackingCode: updatedOrder.trackingCode,
          carrierName: updatedOrder.carrierName,
          totalAmountDzd: order.totalAmountDzd,
        },
        merchant,
        newStatus: mappedStatus,
        previousStatus: order.status,
      });
    }
  } catch (err) {
    console.error("[carrier-webhook] notification error (ignored):", err);
  }
}

    return NextResponse.json({
      ok: true,
      order: updatedOrder,
      statusChanged,
      deduplicatedNotification: !statusChanged,
    });
  } catch (error) {
    console.error("[carrier-webhook-dynamic] error:", error);
    return NextResponse.json(
      { ok: false, error: "Internal webhook error" },
      { status: 500 }
    );
  }
}