import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendOrderWhatsAppNotification } from "@/lib/whatsapp";
import { notifyCustomerOnStatusChange } from "@/lib/notifyCustomer";

type WebhookPayload = Record<string, unknown>;
type OrderRow = Record<string, unknown>;

type MerchantNotifyRow = {
  id: string;
  storeName?: string | null;
  autoNotifyEnabled?: boolean | null;
  notifyChannel?: string | null;
  notifyLanguage?: string | null;
};

function mapCarrierStatusToOrderStatus(rawStatus: string): string | null {
  const s = rawStatus.trim().toLowerCase();
  if (!s) return null;

  if (
    s.includes("pending_confirmation") ||
    s.includes("pending") ||
    s.includes("en attente") ||
    s.includes("قيد التأكيد") ||
    s.includes("قيد التاكيد")
  ) {
    return "PENDING_CONFIRMATION";
  }

  if (
    s.includes("confirm") ||
    s.includes("confirme") ||
    s.includes("مؤكد")
  ) {
    return "CONFIRMED";
  }

  if (
    s.includes("return") ||
    s.includes("retour") ||
    s.includes("مرتجع") ||
    s.includes("rts")
  ) {
    return "RETURNED";
  }

  if (
    s.includes("no_answer") ||
    s.includes("no answer") ||
    s.includes("ne repond") ||
    s.includes("injoignable") ||
    s.includes("attempt") ||
    s.includes("عدم الرد") ||
    s.includes("لم يرد")
  ) {
    return "NO_ANSWER";
  }

  if (
    s.includes("postpon") ||
    s.includes("report") ||
    s.includes("مؤجل")
  ) {
    return "POSTPONED";
  }

  if (
    s.includes("deliver") ||
    s.includes("livre") ||
    s.includes("تسليم")
  ) {
    return "DELIVERED";
  }

  if (
    s.includes("ship") ||
    s.includes("transit") ||
    s.includes("exped") ||
    s.includes("شحن")
  ) {
    return "SHIPPED";
  }

  if (
    s.includes("cancel") ||
    s.includes("annul") ||
    s.includes("ملغي") ||
    s.includes("ملغى")
  ) {
    return "CANCELLED";
  }

  return null;
}

function isMissingRecoveryAttemptsColumn(err: unknown): boolean {
  const message =
    err instanceof Error ? err.message : typeof err === "string" ? err : "";
  return (
    message.includes("recoveryAttempts") &&
    (message.includes("42703") || message.includes("does not exist"))
  );
}

export async function POST(req: NextRequest) {
  try {
    const expectedSecret = process.env.CARRIER_WEBHOOK_SECRET?.trim();
    const providedSecret =
      req.headers.get("x-webhook-secret")?.trim() ||
      req.nextUrl.searchParams.get("secret")?.trim() ||
      "";

    if (expectedSecret && providedSecret !== expectedSecret) {
      return NextResponse.json({ error: "Unauthorized webhook" }, { status: 401 });
    }

    const body = (await req.json()) as WebhookPayload;
    const trackingCode = String(
      body.trackingCode ?? body.tracking ?? body.parcel_code ?? ""
    ).trim();
    const orderIdInput = String(
      body.orderId ?? body.order_id ?? body.reference ?? ""
    ).trim();
    const rawEventStatus = String(
      body.status ?? body.event ?? body.state ?? body.reason ?? ""
    ).trim();

    const mappedStatus = mapCarrierStatusToOrderStatus(rawEventStatus);
    if (!mappedStatus) {
      return NextResponse.json(
        {
          ok: true,
          ignored: true,
          reason: "Unmapped carrier status",
          rawEventStatus,
        },
        { status: 200 }
      );
    }

    if (!trackingCode && !orderIdInput) {
      return NextResponse.json(
        { error: "Missing trackingCode or orderId" },
        { status: 400 }
      );
    }

    const rows = trackingCode
      ? await prisma.$queryRaw<Array<OrderRow>>`
          SELECT * FROM "Order" WHERE "trackingCode" = ${trackingCode} LIMIT 1
        `
      : await prisma.$queryRaw<Array<OrderRow>>`
          SELECT * FROM "Order" WHERE "id" = ${orderIdInput} LIMIT 1
        `;

    const order = rows[0];
    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const orderId = String(order.id);
    const merchantId = String(order.merchantId ?? "");
    const currentStatus = String(order.status ?? "").trim();
    const statusChanged = mappedStatus !== currentStatus;

    const currentAttempts = Number(order.recoveryAttempts ?? 0) || 0;
    const nextAttempts =
      mappedStatus === "NO_ANSWER" ? currentAttempts + 1 : currentAttempts;

    const nextCarrier =
      typeof body.carrierName === "string" && body.carrierName.trim()
        ? body.carrierName.trim()
        : typeof order.carrierName === "string" && order.carrierName.trim()
          ? order.carrierName.trim()
          : null;

    const nextTracking =
      trackingCode ||
      (typeof order.trackingCode === "string" && order.trackingCode.trim()
        ? order.trackingCode.trim()
        : null);

    const noteFromPayload =
      typeof body.note === "string" && body.note.trim()
        ? body.note.trim()
        : typeof body.reason === "string" && body.reason.trim()
          ? body.reason.trim()
          : null;

    const nextDeliveryNote =
      noteFromPayload ||
      (typeof order.deliveryNote === "string" && order.deliveryNote.trim()
        ? order.deliveryNote.trim()
        : null);

    try {
      await prisma.$executeRaw`
        UPDATE "Order"
        SET
          "status" = ${mappedStatus}::"OrderStatus",
          "carrierName" = ${nextCarrier},
          "trackingCode" = ${nextTracking},
          "deliveryNote" = ${nextDeliveryNote},
          "recoveryAttempts" = ${nextAttempts},
          "updatedAt" = NOW()
        WHERE "id" = ${orderId}
      `;
    } catch (updateErr) {
      if (!isMissingRecoveryAttemptsColumn(updateErr)) {
        throw updateErr;
      }

      await prisma.$executeRaw`
        UPDATE "Order"
        SET
          "status" = ${mappedStatus}::"OrderStatus",
          "carrierName" = ${nextCarrier},
          "trackingCode" = ${nextTracking},
          "deliveryNote" = ${nextDeliveryNote},
          "updatedAt" = NOW()
        WHERE "id" = ${orderId}
      `;
    }

    let merchantRow: MerchantNotifyRow | null = null;
    if (merchantId) {
      try {
        const merchantRows = await prisma.$queryRaw<Array<MerchantNotifyRow>>`
          SELECT
            "id",
            "storeName",
            "autoNotifyEnabled",
            "notifyChannel",
            "notifyLanguage"
          FROM "Merchant"
          WHERE "id" = ${merchantId}
          LIMIT 1
        `;
        merchantRow = merchantRows[0] ?? null;
      } catch {
        try {
          const fallbackRows = await prisma.$queryRaw<Array<MerchantNotifyRow>>`
            SELECT "id", "storeName"
            FROM "Merchant"
            WHERE "id" = ${merchantId}
            LIMIT 1
          `;
          merchantRow = fallbackRows[0] ?? null;
        } catch {
          merchantRow = null;
        }
      }
    }

    const amountRaw = Number(order.totalAmountDzd ?? 0);
    const totalAmountVal =
      Number.isNaN(amountRaw) || amountRaw <= 0 ? undefined : amountRaw;

    let autoNotificationResult: {
      skipped: boolean;
      sentOk?: boolean;
      reason?: string;
    } = {
      skipped: true,
      reason: statusChanged ? "missing_merchant" : "status_unchanged",
    };

    if (statusChanged && merchantRow) {
      try {
        autoNotificationResult = await notifyCustomerOnStatusChange({
          order: {
            id: orderId,
            merchantId,
            customerName: String(order.customerName ?? "").trim(),
            customerPhone: String(order.customerPhone ?? "").trim(),
            trackingCode: nextTracking,
            carrierName: nextCarrier,
            productSummary:
              String(order.productSummary ?? order.productName ?? "").trim() ||
              undefined,
            totalAmountDzd: totalAmountVal,
          },
          merchant: {
            id: merchantRow.id,
            storeName: merchantRow.storeName,
            autoNotifyEnabled: merchantRow.autoNotifyEnabled ?? true,
            notifyChannel: merchantRow.notifyChannel ?? "WHATSAPP",
            notifyLanguage: merchantRow.notifyLanguage ?? "ar",
          },
          newStatus: mappedStatus,
          previousStatus: currentStatus,
        });
      } catch (notifyErr) {
        const errText =
          notifyErr instanceof Error ? notifyErr.message : String(notifyErr);
        autoNotificationResult = {
          skipped: false,
          sentOk: false,
          reason: errText,
        };
        console.error("[Auto Notify Webhook] Failed:", {
          orderId,
          previousStatus: currentStatus,
          newStatus: mappedStatus,
          error: errText,
        });
      }
    }

    let whatsappResult: {
      attempted: boolean;
      sent: boolean;
      status: string;
      error?: string;
    } = {
      attempted: false,
      sent: false,
      status: statusChanged ? "not_triggered" : "status_unchanged",
    };

    if (statusChanged) {
      const hasApiUrl = Boolean(process.env.WHATSAPP_QR_API_URL?.trim());
      const hasApiToken = Boolean(process.env.WHATSAPP_QR_TOKEN?.trim());

      if (!hasApiUrl || !hasApiToken) {
        whatsappResult = {
          attempted: false,
          sent: false,
          status: "skipped_missing_env",
          error: `Missing env: WHATSAPP_QR_API_URL=${hasApiUrl}, WHATSAPP_QR_TOKEN=${hasApiToken}`,
        };
      } else {
        whatsappResult = {
          attempted: true,
          sent: false,
          status: "sending",
        };
        try {
          await sendOrderWhatsAppNotification({
            customerPhone: String(order.customerPhone ?? "").trim(),
            customerName: String(order.customerName ?? "").trim(),
            orderId,
            status: mappedStatus,
            event: rawEventStatus || mappedStatus,
            locale:
              merchantRow?.notifyLanguage?.toLowerCase() === "fr" ? "fr" : "ar",
            storeName: merchantRow?.storeName?.trim() || undefined,
            productSummary:
              String(order.productSummary ?? order.productName ?? "").trim() ||
              undefined,
            quantity: Number(order.quantity ?? 1) || 1,
            totalAmountDzd: totalAmountVal,
            wilayaName: String(order.wilayaName ?? "").trim() || undefined,
            commune: String(order.commune ?? "").trim() || undefined,
            carrierName: nextCarrier || undefined,
            trackingCode: nextTracking || undefined,
            deliveryNote: nextDeliveryNote || undefined,
          });

          whatsappResult = {
            attempted: true,
            sent: true,
            status: "sent",
          };
        } catch (waError) {
          const errText =
            waError instanceof Error ? waError.message : String(waError);
          whatsappResult = {
            attempted: true,
            sent: false,
            status: "failed",
            error: errText,
          };
          console.error("[WhatsApp Carrier Webhook] Failed:", {
            orderId,
            previousStatus: currentStatus,
            newStatus: mappedStatus,
            error: errText,
          });
        }
      }
    }

    return NextResponse.json({
      ok: true,
      orderId,
      previousStatus: currentStatus,
      newStatus: mappedStatus,
      statusChanged,
      notification: autoNotificationResult,
      whatsapp: whatsappResult,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Carrier webhook error" },
      { status: 500 }
    );
  }
}