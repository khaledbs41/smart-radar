import { sendOrderWhatsAppNotification } from "@/lib/whatsapp";
import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

type RiskResult = {
  riskScore: number;
  riskLevel: "LOW" | "MEDIUM" | "HIGH";
};

function resolveMerchantId(
  req: NextRequest,
  body?: Record<string, unknown>
): string {
  const headerSecret = req.headers.get("x-store-secret")?.trim();
  const bodySecret =
    typeof body?.storeSecret === "string" ? body.storeSecret.trim() : "";
  const querySecret = req.nextUrl.searchParams.get("storeSecret")?.trim() || "";
  return headerSecret || bodySecret || querySecret || "";
}

function isValidStoreSecret(secret: string): boolean {
  return typeof secret === "string" && secret.trim().length >= 6;
}

function computeRisk(params: {
  totalAmountDzd: number;
  wilayaCode: number;
  recoveryAttempts?: number;
  outcome?: string;
}): RiskResult {
  let score = 15;
  if (params.totalAmountDzd >= 15000) score += 25;
  else if (params.totalAmountDzd >= 8000) score += 12;

  const remoteWilayas = [
    1, 3, 7, 8, 11, 30, 32, 33, 37, 45, 47, 50, 52, 53, 55, 56, 57, 58,
  ];
  if (remoteWilayas.includes(params.wilayaCode)) score += 15;

  const attempts = params.recoveryAttempts ?? 0;
  if (attempts >= 2) score += 20;
  else if (attempts === 1) score += 10;

  if (params.outcome === "NO_ANSWER" || params.outcome === "POSTPONED") {
    score += 10;
  }

  const clamped = Math.max(5, Math.min(95, score));
  const riskLevel: "LOW" | "MEDIUM" | "HIGH" =
    clamped >= 65 ? "HIGH" : clamped >= 35 ? "MEDIUM" : "LOW";

  return { riskScore: clamped, riskLevel };
}

function normalizeOrderRow(row: Record<string, unknown>) {
  const productSummary = String(row.productSummary ?? row.productName ?? "");
  return {
    ...row,
    wilayaCode:
      row.wilayaCode === null || row.wilayaCode === undefined
        ? ""
        : String(row.wilayaCode),
    productSummary,
    recoveryAttempts: Number(row.recoveryAttempts ?? 0),
    recoveryLogs: [],
  };
}

async function getOrderColumns(): Promise<Set<string>> {
  try {
    const cols = await prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'Order'
    `;
    return new Set(cols.map((c) => c.column_name));
  } catch {
    return new Set(["productName"]);
  }
}

export async function GET(req: NextRequest) {
  try {
    const merchantId = resolveMerchantId(req);
    if (!isValidStoreSecret(merchantId)) {
      return NextResponse.json(
        { error: "Invalid or missing store secret" },
        { status: 401 }
      );
    }

    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT *
      FROM "Order"
      WHERE "merchantId" = ${merchantId}
      ORDER BY "createdAt" DESC
    `;

    const orders = rows.map(normalizeOrderRow);
    return NextResponse.json({ merchantId, orders });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load orders" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const merchantId = resolveMerchantId(req, body);
    if (!isValidStoreSecret(merchantId)) {
      return NextResponse.json(
        { error: "Invalid or missing store secret" },
        { status: 401 }
      );
    }

    const isWebhookTest = Boolean(body.test === true || body.isTest === true);

    const customerName =
      String(body.customerName || "").trim() ||
      (isWebhookTest ? "زبون تجريبي" : "زبون تجريبي");
    const customerPhone =
      String(body.customerPhone || "").trim() || "0550000000";
    const wilayaCode = Number(body.wilayaCode || 41);
    const wilayaName = String(body.wilayaName || "").trim() || "سوق أهراس";
    const commune =
      typeof body.communeName === "string" && body.communeName.trim()
        ? body.communeName.trim()
        : typeof body.commune === "string" && body.commune.trim()
          ? body.commune.trim()
          : null;
    const address =
      typeof body.address === "string" && body.address.trim()
        ? body.address.trim()
        : null;
    const productSummary =
      String(body.productSummary || body.productName || "").trim() ||
      "Produit";
    const quantityRaw = Number(body.quantity ?? 1);
    const quantity =
      Number.isNaN(quantityRaw) || quantityRaw <= 0
        ? 1
        : Math.trunc(quantityRaw);
    const amountInput = Number(body.totalAmountDzd || 0);
    const totalAmountDzd =
      Number.isNaN(amountInput) || amountInput <= 0 ? 2500 : amountInput;
    const unitPriceDzd = Number(body.unitPriceDzd || totalAmountDzd);
    const shippingFeeRaw = Number(body.shippingFeeDzd ?? 0);
    const shippingFeeDzd = Number.isNaN(shippingFeeRaw)
      ? 0
      : Math.max(0, Math.trunc(shippingFeeRaw));
    const carrierName = body.carrierName
      ? String(body.carrierName).trim()
      : "Yalidine";
    const trackingCode = body.trackingCode
      ? String(body.trackingCode).trim()
      : null;

    try {
      const fallbackEmail = `${merchantId.replace(/[^a-zA-Z0-9_-]/g, "_")}@smartradar.dz`;
      await prisma.$executeRaw`
        INSERT INTO "Merchant" ("id", "storeName", "email", "planName", "createdAt", "updatedAt")
        VALUES (${merchantId}, ${"متجر جديد"}, ${fallbackEmail}, ${"STARTER"}, NOW(), NOW())
        ON CONFLICT ("id") DO NOTHING
      `;
    } catch {
      // تجاهل إذا كان جدول Merchant مختلفاً أو السجل موجوداً
    }

    const safeWilayaCode = Number.isNaN(wilayaCode)
      ? 41
      : Math.trunc(wilayaCode);
    const safeAmount = Math.trunc(totalAmountDzd);
    const safeUnitPrice = Number.isNaN(unitPriceDzd)
      ? safeAmount
      : Math.trunc(unitPriceDzd);
    const safeCommune = commune || "غير محدد";
    const safeAddress = address || safeCommune;
    const safeTracking = trackingCode || "";
    const risk = computeRisk({
      totalAmountDzd: safeAmount,
      wilayaCode: safeWilayaCode,
      recoveryAttempts: 0,
    });

    const orderId = randomUUID();
    const columns = await getOrderColumns();
    const hasProductSummary = columns.has("productSummary");
    const hasProductName = columns.has("productName");

    let rows: Array<Record<string, unknown>> = [];

    if (hasProductSummary && hasProductName) {
      rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
        INSERT INTO "Order" (
          "id",
          "merchantId",
          "customerName",
          "customerPhone",
          "wilayaCode",
          "wilayaName",
          "commune",
          "address",
          "productSummary",
          "productName",
          "quantity",
          "unitPriceDzd",
          "shippingFeeDzd",
          "totalAmountDzd",
          "status",
          "riskScore",
          "riskLevel",
          "recoveryAttempts",
          "carrierName",
          "trackingCode",
          "createdAt",
          "updatedAt"
        )
        VALUES (
          ${orderId},
          ${merchantId},
          ${customerName},
          ${customerPhone},
          ${safeWilayaCode},
          ${wilayaName},
          ${safeCommune},
          ${safeAddress},
          ${productSummary},
          ${productSummary},
          ${quantity},
          ${safeUnitPrice},
          ${shippingFeeDzd},
          ${safeAmount},
          ${"PENDING_CONFIRMATION"}::"OrderStatus",
          ${risk.riskScore},
          ${risk.riskLevel}::"RiskLevel",
          ${0},
          ${carrierName},
          ${safeTracking},
          NOW(),
          NOW()
        )
        RETURNING *
      `;
    } else if (hasProductSummary) {
      rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
        INSERT INTO "Order" (
          "id",
          "merchantId",
          "customerName",
          "customerPhone",
          "wilayaCode",
          "wilayaName",
          "commune",
          "address",
          "productSummary",
          "quantity",
          "unitPriceDzd",
          "shippingFeeDzd",
          "totalAmountDzd",
          "status",
          "riskScore",
          "riskLevel",
          "recoveryAttempts",
          "carrierName",
          "trackingCode",
          "createdAt",
          "updatedAt"
        )
        VALUES (
          ${orderId},
          ${merchantId},
          ${customerName},
          ${customerPhone},
          ${safeWilayaCode},
          ${wilayaName},
          ${safeCommune},
          ${safeAddress},
          ${productSummary},
          ${quantity},
          ${safeUnitPrice},
          ${shippingFeeDzd},
          ${safeAmount},
          ${"PENDING_CONFIRMATION"}::"OrderStatus",
          ${risk.riskScore},
          ${risk.riskLevel}::"RiskLevel",
          ${0},
          ${carrierName},
          ${safeTracking},
          NOW(),
          NOW()
        )
        RETURNING *
      `;
    } else {
      rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
        INSERT INTO "Order" (
          "id",
          "merchantId",
          "customerName",
          "customerPhone",
          "wilayaCode",
          "wilayaName",
          "commune",
          "address",
          "productName",
          "quantity",
          "unitPriceDzd",
          "shippingFeeDzd",
          "totalAmountDzd",
          "status",
          "riskScore",
          "riskLevel",
          "recoveryAttempts",
          "carrierName",
          "trackingCode",
          "createdAt",
          "updatedAt"
        )
        VALUES (
          ${orderId},
          ${merchantId},
          ${customerName},
          ${customerPhone},
          ${safeWilayaCode},
          ${wilayaName},
          ${safeCommune},
          ${safeAddress},
          ${productSummary},
          ${quantity},
          ${safeUnitPrice},
          ${shippingFeeDzd},
          ${safeAmount},
          ${"PENDING_CONFIRMATION"}::"OrderStatus",
          ${risk.riskScore},
          ${risk.riskLevel}::"RiskLevel",
          ${0},
          ${carrierName},
          ${safeTracking},
          NOW(),
          NOW()
        )
        RETURNING *
      `;
    }

    const createdOrder = normalizeOrderRow(rows[0] ?? { id: orderId });
    return NextResponse.json({ merchantId, order: createdOrder }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create order" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const merchantId = resolveMerchantId(req, body);
    if (!isValidStoreSecret(merchantId)) {
      return NextResponse.json(
        { error: "Invalid or missing store secret" },
        { status: 401 }
      );
    }

    const orderId = typeof body.orderId === "string" ? body.orderId.trim() : "";
    if (!orderId) {
      return NextResponse.json({ error: "Missing orderId" }, { status: 400 });
    }

    const existingRows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT *
      FROM "Order"
      WHERE "id" = ${orderId} AND "merchantId" = ${merchantId}
      LIMIT 1
    `;

    const cur = existingRows[0];
    if (!cur) {
      return NextResponse.json(
        { error: "Order not found for this merchant" },
        { status: 404 }
      );
    }

    const incAttempt = Boolean(body.incrementAttempt);
    const currentAttempts = Number(cur.recoveryAttempts ?? 0);
    const nextAttempts =
      (Number.isNaN(currentAttempts) ? 0 : currentAttempts) +
      (incAttempt ? 1 : 0);

    const rawWilayaCode = Number(cur.wilayaCode || 41);
    const safeWilayaCode = Number.isNaN(rawWilayaCode)
      ? 41
      : Math.trunc(rawWilayaCode);
    const currentTotal = Number(cur.totalAmountDzd || 0);
    const safeTotal = Number.isNaN(currentTotal) ? 0 : Math.trunc(currentTotal);

    const currentStatus = String(cur.status || "PENDING_CONFIRMATION").trim();
    const nextStatus =
      typeof body.status === "string" && body.status.trim()
        ? body.status.trim()
        : currentStatus;

    const currentCarrier =
      typeof cur.carrierName === "string" ? cur.carrierName : null;
    const nextCarrier =
      typeof body.carrierName === "string"
        ? body.carrierName.trim() || null
        : currentCarrier;

    const currentTracking =
      typeof cur.trackingCode === "string" ? cur.trackingCode : null;
    const nextTracking =
      typeof body.trackingCode === "string"
        ? body.trackingCode.trim() || null
        : currentTracking;

    const currentNote =
      typeof cur.deliveryNote === "string" ? cur.deliveryNote : null;
    const nextDeliveryNote =
      typeof body.deliveryNote === "string"
        ? body.deliveryNote.trim() || null
        : typeof body.confirmationNotes === "string"
          ? body.confirmationNotes.trim() || null
          : currentNote;

    const outcomeVal =
      typeof body.outcome === "string" && body.outcome.trim()
        ? body.outcome.trim()
        : nextStatus;

    const localeVal =
      typeof body.locale === "string" && body.locale.trim()
        ? body.locale.trim()
        : typeof body.lang === "string" && body.lang.trim()
          ? body.lang.trim()
          : req.headers.get("x-locale")?.trim() ||
            req.headers.get("x-lang")?.trim() ||
            "ar";

    const risk = computeRisk({
      totalAmountDzd: safeTotal,
      wilayaCode: safeWilayaCode,
      recoveryAttempts: nextAttempts,
      outcome: outcomeVal,
    });

    const updatedRows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      UPDATE "Order"
      SET
        "status" = ${nextStatus}::"OrderStatus",
        "carrierName" = ${nextCarrier},
        "trackingCode" = ${nextTracking},
        "deliveryNote" = ${nextDeliveryNote},
        "recoveryAttempts" = ${nextAttempts},
        "riskScore" = ${risk.riskScore},
        "riskLevel" = ${risk.riskLevel}::"RiskLevel",
        "updatedAt" = NOW()
      WHERE "id" = ${orderId} AND "merchantId" = ${merchantId}
      RETURNING *
    `;

    const updatedOrder = normalizeOrderRow(
      updatedRows[0] ?? { ...cur, id: orderId }
    );
    const updatedRecord: Record<string, unknown> = updatedOrder;
    const curRecord: Record<string, unknown> = cur;

    const normalizedStatus = String(
      updatedRecord.status ?? curRecord.status ?? nextStatus
    ).trim();
    const statusChanged = normalizedStatus !== currentStatus;

    const triggerStatuses = new Set([
      "PENDING_CONFIRMATION",
      "CONFIRMED",
      "SHIPPED",
      "DELIVERED",
      "RETURNED",
      "CANCELLED",
      "NO_ANSWER",
      "POSTPONED",
      "قيد التأكيد",
      "قيد التاكيد",
      "مؤكد",
      "تم الشحن",
      "تم التسليم",
      "مرتجع",
      "ملغي",
      "ملغى",
      "عدم الرد",
      "مؤجل",
    ]);

    if (statusChanged && triggerStatuses.has(normalizedStatus)) {
      try {
        const isQrGatewayConfigured = Boolean(
          process.env.WHATSAPP_QR_API_URL?.trim() &&
            process.env.WHATSAPP_QR_TOKEN?.trim()
        );

        let storeName: string | undefined;
        try {
          const merchantRows = await prisma.$queryRaw<
            Array<{ id: string; storeName?: string | null }>
          >`
            SELECT "id", "storeName"
            FROM "Merchant"
            WHERE "id" = ${merchantId}
            LIMIT 1
          `;
          storeName = merchantRows[0]?.storeName?.trim() || undefined;
        } catch {
          // نكمل الإرسال من متغيرات البيئة حتى لو اختلف شكل جدول Merchant
        }

        if (isQrGatewayConfigured) {
          const customerPhone = String(
            updatedRecord.customerPhone ??
              curRecord.customerPhone ??
              updatedRecord.phone ??
              curRecord.phone ??
              ""
          ).trim();
          const customerName = String(
            updatedRecord.customerName ?? curRecord.customerName ?? ""
          ).trim();

          const productSummaryVal = String(
            updatedRecord.productSummary ??
              curRecord.productSummary ??
              updatedRecord.productName ??
              curRecord.productName ??
              ""
          ).trim();

          const quantityVal =
            Number(updatedRecord.quantity ?? curRecord.quantity ?? 1) || 1;

          const amountRaw = Number(
            updatedRecord.totalAmountDzd ?? curRecord.totalAmountDzd ?? 0
          );
          const totalAmountVal =
            Number.isNaN(amountRaw) || amountRaw <= 0 ? undefined : amountRaw;

          const wilayaNameVal = String(
            updatedRecord.wilayaName ?? curRecord.wilayaName ?? ""
          ).trim();

          const communeVal = String(
            updatedRecord.commune ?? curRecord.commune ?? ""
          ).trim();

          const carrierNameVal = String(
            updatedRecord.carrierName ?? curRecord.carrierName ?? ""
          ).trim();

          const trackingCodeVal = String(
            updatedRecord.trackingCode ?? curRecord.trackingCode ?? ""
          ).trim();

          const deliveryNoteVal = String(
            updatedRecord.deliveryNote ?? curRecord.deliveryNote ?? ""
          ).trim();

          const waResult = await sendOrderWhatsAppNotification({
            customerPhone,
            customerName,
            orderId,
            status: normalizedStatus,
            event: outcomeVal,
            locale: localeVal,
            storeName,
            productSummary: productSummaryVal || undefined,
            quantity: quantityVal,
            totalAmountDzd: totalAmountVal,
            wilayaName: wilayaNameVal || undefined,
            commune: communeVal || undefined,
            carrierName: carrierNameVal || undefined,
            trackingCode: trackingCodeVal || undefined,
            deliveryNote: deliveryNoteVal || undefined,
          });

          if (!waResult.ok) {
            console.error("[WhatsApp PATCH] Send failed:", {
              merchantId,
              orderId,
              status: normalizedStatus,
              error: waResult.error,
              raw: waResult.raw,
            });
          } else {
            console.log("[WhatsApp PATCH] Sent successfully:", {
              merchantId,
              orderId,
              status: normalizedStatus,
              messageId: waResult.messageId,
            });
          }
        } else {
          console.warn("[WhatsApp PATCH] Skipped - missing QR env vars:", {
            merchantId,
            orderId,
          });
        }
      } catch (waError) {
        console.error("[WhatsApp PATCH] Unexpected error:", {
          merchantId,
          orderId,
          error: waError instanceof Error ? waError.message : String(waError),
        });
      }
    }

    return NextResponse.json({ merchantId, order: updatedOrder });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update order" },
      { status: 500 }
    );
  }
}