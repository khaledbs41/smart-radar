import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notifyCustomerOnStatusChange } from "@/lib/notifyCustomer";
import {
  getCarrierAdapter,
  normalizeProviderKey,
  type WebhookPayload,
} from "@/lib/carriers/registry";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ provider: string; token: string }> }
) {
  const { provider, token } = await context.params;
  if (!token || token.length < 6) {
    return NextResponse.json({ ok: false, error: "Invalid token" }, { status: 400 });
  }

  const adapter = getCarrierAdapter(provider);
  if (!adapter) {
    return NextResponse.json({ ok: false, error: "Unsupported carrier provider" }, { status: 404 });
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
    provider: adapter.key,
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
    const normalizedProvider = normalizeProviderKey(provider);
    const adapter = getCarrierAdapter(normalizedProvider);

    if (!token || token.trim().length < 6) {
      return NextResponse.json(
        { ok: false, error: "Invalid webhook token" },
        { status: 400 }
      );
    }

    if (!adapter) {
      return NextResponse.json(
        { ok: false, error: "Unsupported carrier provider", receivedProvider: provider },
        { status: 404 }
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

    const configAdapter = getCarrierAdapter(config.carrierKey || config.carrierName);
    const expectedKey = configAdapter?.key || normalizeProviderKey(config.carrierKey || config.carrierName);
    if (expectedKey && adapter.key !== expectedKey) {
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

    const parsed = adapter.parse(body);
    if (!parsed.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: "Unsupported or missing order status",
          receivedStatus: parsed.receivedStatus,
        },
        { status: 422 }
      );
    }

    const { trackingCode, externalOrderId, orderId, mappedStatus, note, carrierName } =
      parsed.data;

    if (!trackingCode && !externalOrderId && !orderId) {
      return NextResponse.json(
        { ok: false, error: "Missing trackingCode, externalOrderId, or orderId" },
        { status: 400 }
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

    const statusChanged = order.status !== mappedStatus;

    const updatedOrder = await prisma.order.update({
      where: { id: order.id },
      data: {
        status: mappedStatus,
        carrierName: carrierName || config.carrierName,
        trackingCode: trackingCode || order.trackingCode,
        deliveryNote: note ? note : order.deliveryNote,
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
      provider: adapter.key,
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