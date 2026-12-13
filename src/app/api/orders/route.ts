import { sendOrderWhatsAppNotification } from "@/lib/whatsapp";
import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

type RiskResult = {
  riskScore: number;
  riskLevel: "LOW" | "MEDIUM" | "HIGH";
};

type OrderRow = Record<string, unknown>;

function resolveMerchantId(req: NextRequest, body?: OrderRow): string {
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

function normalizeOrderRow(row: OrderRow): OrderRow {
  const productSummary = String(row.productSummary ?? row.productName ?? "");
  const returnFee = Number(
    row.returnShippingFeeDzd ?? row.returnFeeDzd ?? row.returnShippingFee ?? 0
  );
  return {
    ...row,
    wilayaCode:
      row.wilayaCode === null || row.wilayaCode === undefined
        ? ""
        : String(row.wilayaCode),
    productSummary,
    carrierName:
      typeof row.carrierName === "string" && row.carrierName.trim()
        ? row.carrierName.trim()
        : "Yalidine",
    returnShippingFeeDzd: Number.isNaN(returnFee)
      ? 0
      : Math.max(0, Math.trunc(returnFee)),
    recoveryAttempts: Number(row.recoveryAttempts ?? 0),
    recoveryLogs: [],
  };
}

async function getOrderColumns(): Promise<Set<string>> {
  try {
    const rows = await prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'Order'
    `;
    return new Set(rows.map((r) => r.column_name));
  } catch {
    return new Set<string>();
  }
}

async function resolveDefaultCarrierForMerchant(
  merchantId: string
): Promise<string> {
  try {
    const tableCheck = await prisma.$queryRaw<Array<{ exists: boolean }>>`
      SELECT EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'CarrierConfig'
      ) AS "exists"
    `;
    if (tableCheck[0]?.exists) {
      const rows = await prisma.$queryRaw<Array<OrderRow>>`
        SELECT *
        FROM "CarrierConfig"
        WHERE "merchantId" = ${merchantId}
      `;
      const active = rows.find((r) => {
        const isEn =
          typeof r.enabled === "boolean"
            ? r.enabled
            : typeof r.isActive === "boolean"
              ? r.isActive
              : true;
        return isEn && typeof r.carrierName === "string" && r.carrierName.trim();
      });
      if (active && typeof active.carrierName === "string") {
        return active.carrierName.trim();
      }
      const anyCarrier = rows.find(
        (r) => typeof r.carrierName === "string" && r.carrierName.trim()
      );
      if (anyCarrier && typeof anyCarrier.carrierName === "string") {
        return anyCarrier.carrierName.trim();
      }
    }
  } catch {
    // تجاهل إذا لم يكن الجدول موجوداً
  }

  try {
    const merchantRows = await prisma.$queryRaw<Array<OrderRow>>`
      SELECT "settingsJson"
      FROM "Merchant"
      WHERE "id" = ${merchantId}
      LIMIT 1
    `;
    const rawSettings = merchantRows[0]?.settingsJson;
    if (typeof rawSettings === "string" && rawSettings.trim()) {
      const parsed = JSON.parse(rawSettings) as OrderRow;
      if (Array.isArray(parsed.carrierConfigs)) {
        for (const item of parsed.carrierConfigs) {
          if (item && typeof item === "object") {
            const c = item as OrderRow;
            const isEn = typeof c.enabled === "boolean" ? c.enabled : true;
            if (
              isEn &&
              typeof c.carrierName === "string" &&
              c.carrierName.trim()
            ) {
              return c.carrierName.trim();
            }
          }
        }
      }
    }
  } catch {
    // تجاهل خطأ القراءة من إعدادات التاجر
  }

  return "Yalidine";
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

    const rows = await prisma.$queryRaw<Array<OrderRow>>`
      SELECT *
      FROM "Order"
      WHERE "merchantId" = ${merchantId}
      ORDER BY "createdAt" DESC
    `;

    return NextResponse.json({
      merchantId,
      orders: rows.map(normalizeOrderRow),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load orders" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as OrderRow;
    const merchantId = resolveMerchantId(req, body);
    if (!isValidStoreSecret(merchantId)) {
      return NextResponse.json(
        { error: "Invalid or missing store secret" },
        { status: 401 }
      );
    }

    const customerName =
      String(body.customerName || "").trim() || "زبون تجريبي";
    const customerPhone =
      String(body.customerPhone || "").trim() || "0550000000";
    const wilayaCode = Number(body.wilayaCode || 41);
    const wilayaName = String(body.wilayaName || "").trim() || "سوق أهراس";
    const commune =
      typeof body.communeName === "string" && body.communeName.trim()
        ? body.communeName.trim()
        : typeof body.commune === "string" && body.commune.trim()
          ? body.commune.trim()
          : "غير محدد";
    const address =
      typeof body.address === "string" && body.address.trim()
        ? body.address.trim()
        : commune;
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
    const defaultCarrier = await resolveDefaultCarrierForMerchant(merchantId);
    const carrierName = body.carrierName
      ? String(body.carrierName).trim()
      : defaultCarrier;
    const trackingCode = body.trackingCode
      ? String(body.trackingCode).trim()
      : "";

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
    const risk = computeRisk({
      totalAmountDzd: safeAmount,
      wilayaCode: safeWilayaCode,
      recoveryAttempts: 0,
    });

    const cols = await getOrderColumns();
    const orderId = randomUUID();
    const colList: string[] = [];
    const valList: string[] = [];
    const params: unknown[] = [];

    const addField = (col: string, val: unknown, cast?: string) => {
      if (cols.size > 0 && !cols.has(col)) return;
      params.push(val);
      colList.push(`"${col}"`);
      valList.push(`$${params.length}${cast ? `::"${cast}"` : ""}`);
    };

    addField("id", orderId);
    addField("merchantId", merchantId);
    addField("customerName", customerName);
    addField("customerPhone", customerPhone);
    addField("wilayaCode", safeWilayaCode);
    addField("wilayaName", wilayaName);
    addField("commune", commune);
    addField("address", address);
    addField("productSummary", productSummary);
    addField("productName", productSummary);
    addField("quantity", quantity);
    addField("unitPriceDzd", safeUnitPrice);
    addField("shippingFeeDzd", shippingFeeDzd);
    addField("totalAmountDzd", safeAmount);
    addField("status", "PENDING_CONFIRMATION", "OrderStatus");
    addField("riskScore", risk.riskScore);
    addField("riskLevel", risk.riskLevel, "RiskLevel");
    addField("recoveryAttempts", 0);
    addField("carrierName", carrierName);
    addField("trackingCode", trackingCode);

    if (cols.size === 0 || cols.has("createdAt")) {
      colList.push(`"createdAt"`);
      valList.push(`NOW()`);
    }
    if (cols.size === 0 || cols.has("updatedAt")) {
      colList.push(`"updatedAt"`);
      valList.push(`NOW()`);
    }

    const sql = `INSERT INTO "Order" (${colList.join(", ")}) VALUES (${valList.join(", ")}) RETURNING *`;
    const rows = await prisma.$queryRawUnsafe<Array<OrderRow>>(
      sql,
      ...params
    );

    return NextResponse.json(
      { merchantId, order: normalizeOrderRow(rows[0] ?? { id: orderId }) },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create order" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as OrderRow;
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

    const existingRows = await prisma.$queryRaw<Array<OrderRow>>`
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

    const cols = await getOrderColumns();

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
        ? body.carrierName.trim() || currentCarrier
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

    const rawReturnFee =
      body.returnShippingFeeDzd ?? body.returnFeeDzd ?? body.returnShippingFee;
    const hasReturnFeeInput =
      rawReturnFee !== undefined && rawReturnFee !== null && rawReturnFee !== "";
    const parsedReturnFee = Number(rawReturnFee);
    const nextReturnFee = hasReturnFeeInput
      ? Number.isNaN(parsedReturnFee)
        ? 0
        : Math.max(0, Math.trunc(parsedReturnFee))
      : undefined;

    const rawShippingFee = body.shippingFeeDzd;
    const hasShippingFeeInput =
      rawShippingFee !== undefined &&
      rawShippingFee !== null &&
      rawShippingFee !== "";
    const parsedShippingFee = Number(rawShippingFee);
    const nextShippingFee = hasShippingFeeInput
      ? Number.isNaN(parsedShippingFee)
        ? 0
        : Math.max(0, Math.trunc(parsedShippingFee))
      : undefined;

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

    const setParts: string[] = [];
    const updateParams: unknown[] = [];

    const addSet = (col: string, val: unknown, cast?: string) => {
      if (cols.size > 0 && !cols.has(col)) return;
      updateParams.push(val);
      setParts.push(
        `"${col}" = $${updateParams.length}${cast ? `::"${cast}"` : ""}`
      );
    };

    addSet("status", nextStatus, "OrderStatus");
    addSet("carrierName", nextCarrier);
    addSet("trackingCode", nextTracking);
    addSet("deliveryNote", nextDeliveryNote);
    if (nextReturnFee !== undefined) {
      addSet("returnShippingFeeDzd", nextReturnFee);
      addSet("returnFeeDzd", nextReturnFee);
    }
    if (nextShippingFee !== undefined) {
      addSet("shippingFeeDzd", nextShippingFee);
    }
    addSet("recoveryAttempts", nextAttempts);
    addSet("riskScore", risk.riskScore);
    addSet("riskLevel", risk.riskLevel, "RiskLevel");

    if (cols.size === 0 || cols.has("updatedAt")) {
      setParts.push(`"updatedAt" = NOW()`);
    }

    updateParams.push(orderId);
    const idParam = `$${updateParams.length}`;
    updateParams.push(merchantId);
    const merchantParam = `$${updateParams.length}`;

    const updateSql = `UPDATE "Order" SET ${setParts.join(", ")} WHERE "id" = ${idParam} AND "merchantId" = ${merchantParam} RETURNING *`;
    const updatedRows = await prisma.$queryRawUnsafe<Array<OrderRow>>(
      updateSql,
      ...updateParams
    );

    const updatedOrder = normalizeOrderRow(
      updatedRows[0] ?? {
        ...cur,
        id: orderId,
        status: nextStatus,
        carrierName: nextCarrier,
        trackingCode: nextTracking,
        ...(nextReturnFee !== undefined
          ? { returnShippingFeeDzd: nextReturnFee }
          : {}),
        ...(nextShippingFee !== undefined
          ? { shippingFeeDzd: nextShippingFee }
          : {}),
      }
    );

    const normalizedStatus = String(updatedOrder.status ?? nextStatus).trim();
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

    let whatsappDebug: {
      attempted: boolean;
      status: string;
      error?: string;
    } = {
      attempted: false,
      status: statusChanged
        ? "not_triggered_status"
        : "status_unchanged",
    };

    if (statusChanged && triggerStatuses.has(normalizedStatus)) {
      const hasApiUrl = Boolean(process.env.WHATSAPP_QR_API_URL?.trim());
      const hasApiToken = Boolean(process.env.WHATSAPP_QR_TOKEN?.trim());

      if (!hasApiUrl || !hasApiToken) {
        whatsappDebug = {
          attempted: false,
          status: "skipped_missing_env",
          error: `Missing env: WHATSAPP_QR_API_URL=${hasApiUrl}, WHATSAPP_QR_TOKEN=${hasApiToken}`,
        };
        console.warn("[WhatsApp PATCH] Skipped:", whatsappDebug);
      } else {
        whatsappDebug = { attempted: true, status: "sending" };
        try {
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

          const customerPhone = String(
            updatedOrder.customerPhone ?? cur.customerPhone ?? ""
          ).trim();
          const customerName = String(
            updatedOrder.customerName ?? cur.customerName ?? ""
          ).trim();
          const productSummaryVal = String(
            updatedOrder.productSummary ?? cur.productSummary ?? ""
          ).trim();
          const quantityVal =
            Number(updatedOrder.quantity ?? cur.quantity ?? 1) || 1;
          const amountRaw = Number(
            updatedOrder.totalAmountDzd ?? cur.totalAmountDzd ?? 0
          );
          const totalAmountVal =
            Number.isNaN(amountRaw) || amountRaw <= 0 ? undefined : amountRaw;
          const wilayaNameVal = String(
            updatedOrder.wilayaName ?? cur.wilayaName ?? ""
          ).trim();
          const communeVal = String(
            updatedOrder.commune ?? cur.commune ?? ""
          ).trim();
          const carrierNameVal = String(
            updatedOrder.carrierName ?? cur.carrierName ?? ""
          ).trim();
          const trackingCodeVal = String(
            updatedOrder.trackingCode ?? cur.trackingCode ?? ""
          ).trim();
          const deliveryNoteVal = String(
            updatedOrder.deliveryNote ?? cur.deliveryNote ?? ""
          ).trim();

          await sendOrderWhatsAppNotification({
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

          whatsappDebug = { attempted: true, status: "sent" };
          console.log("[WhatsApp PATCH] Sent:", {
            orderId,
            status: normalizedStatus,
          });
        } catch (waError) {
          const errText =
            waError instanceof Error ? waError.message : String(waError);
          whatsappDebug = {
            attempted: true,
            status: "failed",
            error: errText,
          };
          console.error("[WhatsApp PATCH] Failed:", {
            orderId,
            status: normalizedStatus,
            error: errText,
          });
        }
      }
    }

    return NextResponse.json({
      merchantId,
      order: updatedOrder,
      whatsapp: whatsappDebug,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update order" },
      { status: 500 }
    );
  }
}