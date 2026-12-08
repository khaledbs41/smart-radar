import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

type RiskResult = {
  riskScore: number;
  riskLevel: "LOW" | "MEDIUM" | "HIGH";
};

function resolveMerchantId(req: NextRequest, body?: Record<string, unknown>): string {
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

  const remoteWilayas = [1, 3, 7, 8, 11, 30, 32, 33, 37, 45, 47, 50, 52, 53, 55, 56, 57, 58];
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

export async function GET(req: NextRequest) {
  try {
    const merchantId = resolveMerchantId(req);
    if (!isValidStoreSecret(merchantId)) {
      return NextResponse.json(
        { error: "Invalid or missing store secret" },
        { status: 401 }
      );
    }

    const orders = await prisma.order.findMany({
      where: { merchantId },
      include: {
        recoveryLogs: true,
      },
      orderBy: { createdAt: "desc" },
    });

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

    const customerName = String(body.customerName || "").trim();
    const customerPhone = String(body.customerPhone || "").trim();
    const wilayaCode = Number(body.wilayaCode || 41);
    const wilayaName = String(body.wilayaName || "").trim() || "سوق أهراس";
    const communeName = body.communeName ? String(body.communeName).trim() : null;
    const productName = String(body.productName || body.productSummary || "").trim();
    const productSummary = String(body.productSummary || body.productName || "").trim();
    const totalAmountDzd = Number(body.totalAmountDzd || 0);
    const unitPriceDzd = Number(body.unitPriceDzd || totalAmountDzd);
    const carrierName = body.carrierName
      ? String(body.carrierName).trim()
      : "Yalidine";
    const trackingCode = body.trackingCode
      ? String(body.trackingCode).trim()
      : null;

    if (
      !customerName ||
      !customerPhone ||
      !productSummary ||
      Number.isNaN(totalAmountDzd) ||
      totalAmountDzd <= 0
    ) {
      return NextResponse.json(
        { error: "Missing or invalid required order fields" },
        { status: 400 }
      );
    }

    await prisma.merchant.upsert({
      where: { id: merchantId },
      update: {},
      create: {
        id: merchantId,
        storeName: "متجر جديد",
        email: `${merchantId.replace(/[^a-zA-Z0-9_-]/g, "_")}@smartradar.dz`,
        planName: "STARTER",
      },
    });

    const safeWilayaCode = Number.isNaN(wilayaCode) ? 41 : Math.trunc(wilayaCode);
    const safeAmount = Math.trunc(totalAmountDzd);
    const safeUnitPrice = Number.isNaN(unitPriceDzd) ? safeAmount : Math.trunc(unitPriceDzd);
    const risk = computeRisk({
      totalAmountDzd: safeAmount,
      wilayaCode: safeWilayaCode,
      recoveryAttempts: 0,
    });

    const orderCreateData = {
      merchantId,
      customerName,
      customerPhone,
      wilayaCode: String(safeWilayaCode),
      wilayaName,
      communeName,
      productName: productName || productSummary,
      productSummary,
      unitPriceDzd: safeUnitPrice,
      totalAmountDzd: safeAmount,
      status: "PENDING_CONFIRMATION",
      riskScore: risk.riskScore,
      riskLevel: risk.riskLevel,
      carrierName,
      trackingCode,
      recoveryAttempts: 0,
    };

    const created = await prisma.order.create({
      data: orderCreateData as never,
      include: {
        recoveryLogs: true,
      },
    });

    return NextResponse.json({ merchantId, order: created }, { status: 201 });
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
      return NextResponse.json(
        { error: "Missing orderId" },
        { status: 400 }
      );
    }

    const cur = await prisma.order.findFirst({
      where: { id: orderId, merchantId },
      include: { recoveryLogs: true },
    });

    if (!cur) {
      return NextResponse.json(
        { error: "Order not found for this merchant" },
        { status: 404 }
      );
    }

    const curRecord = cur as unknown as Record<string, unknown>;
    const curStatus = typeof curRecord.status === "string" ? curRecord.status : "PENDING_CONFIRMATION";
    const curCarrier = typeof curRecord.carrierName === "string" ? curRecord.carrierName : null;
    const curTracking = typeof curRecord.trackingCode === "string" ? curRecord.trackingCode : null;
    const curNotes = typeof curRecord.confirmationNotes === "string" ? curRecord.confirmationNotes : null;
    const curAttempts = typeof curRecord.recoveryAttempts === "number" ? curRecord.recoveryAttempts : 0;
    const curLastFollowUp = curRecord.lastFollowUpAt ?? null;
    const curAmount = typeof curRecord.totalAmountDzd === "number" ? curRecord.totalAmountDzd : 0;
    const rawWilayaCode = curRecord.wilayaCode;
    const curWilayaCode =
      typeof rawWilayaCode === "number"
        ? rawWilayaCode
        : Number(rawWilayaCode || 41) || 41;

    const nextStatus =
      typeof body.status === "string" && body.status.trim()
        ? body.status.trim()
        : curStatus;
    const nextCarrier =
      typeof body.carrierName === "string"
        ? body.carrierName.trim() || null
        : curCarrier;
    const nextTracking =
      typeof body.trackingCode === "string"
        ? body.trackingCode.trim() || null
        : curTracking;
    const nextNotes =
      typeof body.confirmationNotes === "string"
        ? body.confirmationNotes
        : curNotes;

    const incAttempt = Boolean(body.incrementAttempt);
    const nextAttempts = curAttempts + (incAttempt ? 1 : 0);
    const outcomeVal =
      typeof body.outcome === "string" && body.outcome.trim()
        ? body.outcome.trim()
        : nextStatus;

    const risk = computeRisk({
      totalAmountDzd: curAmount,
      wilayaCode: curWilayaCode,
      recoveryAttempts: nextAttempts,
      outcome: outcomeVal,
    });

    const logChannel =
      typeof body.channel === "string" && body.channel.trim()
        ? body.channel.trim()
        : "DASHBOARD";

    const orderUpdateData = {
      status: nextStatus,
      carrierName: nextCarrier,
      trackingCode: nextTracking,
      confirmationNotes: nextNotes,
      recoveryAttempts: nextAttempts,
      lastFollowUpAt: incAttempt ? new Date() : curLastFollowUp,
      riskScore: risk.riskScore,
      riskLevel: risk.riskLevel,
      recoveryLogs: {
        create: {
          channel: logChannel,
          outcome: outcomeVal,
        },
      },
    };

    const updated = await prisma.order.update({
      where: { id: cur.id },
      data: orderUpdateData as never,
      include: {
        recoveryLogs: true,
      },
    });

    return NextResponse.json({ merchantId, order: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update order" },
      { status: 500 }
    );
  }
}