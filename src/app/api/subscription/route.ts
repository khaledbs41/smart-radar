import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_PLATFORM_SETTINGS,
  evaluateMerchantSubscription,
  getDynamicPlans,
  getPlanById,
  type PlatformPricingSettings,
  type SubscriptionPlanId,
} from "@/lib/subscription";

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function toPrice(value: unknown, fallback: number): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : fallback;
}

function toStr(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function resolvePlatformSettings(carrierConfigs: unknown): PlatformPricingSettings {
  const root = asRecord(carrierConfigs);
  const saved = asRecord(
    root.platformPricing ?? root.subscriptionPricing ?? root
  );
  const plansRaw = asRecord(saved.plans);

  return {
    plans: {
      "1M": toPrice(
        plansRaw["1M"] ?? plansRaw.monthly30,
        DEFAULT_PLATFORM_SETTINGS.plans["1M"]
      ),
      "3M": toPrice(
        plansRaw["3M"] ?? plansRaw.quarterly90,
        DEFAULT_PLATFORM_SETTINGS.plans["3M"]
      ),
      "6M": toPrice(
        plansRaw["6M"] ?? plansRaw.semiAnnual180,
        DEFAULT_PLATFORM_SETTINGS.plans["6M"]
      ),
      "1Y": toPrice(
        plansRaw["1Y"] ?? plansRaw.annual365,
        DEFAULT_PLATFORM_SETTINGS.plans["1Y"]
      ),
    },
    ccpAccount: toStr(
      saved.ccpAccount,
      DEFAULT_PLATFORM_SETTINGS.ccpAccount
    ),
    ripNumber: toStr(
      saved.ripNumber ?? saved.rip,
      DEFAULT_PLATFORM_SETTINGS.ripNumber
    ),
    ccpName: toStr(
      saved.ccpName ?? saved.accountHolder,
      DEFAULT_PLATFORM_SETTINGS.ccpName
    ),
  };
}

async function findTargetMerchant(req?: NextRequest, body?: Record<string, unknown>) {
  const merchantId =
    toStr(body?.merchantId) ||
    toStr(req?.nextUrl.searchParams.get("merchantId"));
  const storeSecret =
    toStr(body?.storeSecret) ||
    toStr(req?.headers.get("x-store-secret")) ||
    toStr(req?.nextUrl.searchParams.get("storeSecret"));
  const email =
    toStr(body?.email) || toStr(req?.nextUrl.searchParams.get("email"));
  const phone =
    toStr(body?.phone) || toStr(req?.nextUrl.searchParams.get("phone"));

  const selectFields = {
    id: true,
    storeName: true,
    email: true,
    phone: true,
    subscriptionStatus: true,
    carrierConfigs: true,
  };

  if (merchantId) {
    return prisma.merchant.findUnique({ where: { id: merchantId }, select: selectFields });
  }
  if (storeSecret) {
    return prisma.merchant.findUnique({ where: { storeSecret }, select: selectFields });
  }
  if (email) {
    return prisma.merchant.findUnique({ where: { email }, select: selectFields });
  }
  if (phone) {
    return prisma.merchant.findUnique({ where: { phone }, select: selectFields });
  }

  return prisma.merchant.findFirst({ orderBy: { id: "asc" }, select: selectFields });
}

export async function GET(req: NextRequest) {
  try {
    const merchant = await findTargetMerchant(req);
    const settings = resolvePlatformSettings(merchant?.carrierConfigs);
    const plans = getDynamicPlans(settings.plans);
    const evaluation = evaluateMerchantSubscription({
      subscriptionStatus: merchant?.subscriptionStatus,
      carrierConfigs: merchant?.carrierConfigs,
    });

    const cfg = asRecord(merchant?.carrierConfigs);
    const paymentProof = asRecord(cfg.latestPaymentProof);

    return NextResponse.json({
      merchantId: merchant?.id ?? null,
      storeName: merchant?.storeName ?? null,
      subscription: evaluation,
      pricingSettings: settings,
      plans,
      paymentDetails: {
        ccpName: settings.ccpName,
        ccpAccount: settings.ccpAccount,
        ripNumber: settings.ripNumber,
      },
      latestPaymentProof: Object.keys(paymentProof).length ? paymentProof : null,
    });
  } catch (err) {
    console.error("GET /api/subscription error:", err);
    return NextResponse.json(
      { error: "تعذر جلب بيانات الاشتراك والأسعار." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object") {
      return NextResponse.json(
        { error: "صيغة البيانات المرسلة غير صالحة." },
        { status: 400 }
      );
    }

    const body = rawBody as Record<string, unknown>;
    const rawPlanId = toStr(body.planId).toUpperCase() as SubscriptionPlanId;
    const merchant = await findTargetMerchant(req, body);

    if (!merchant) {
      return NextResponse.json(
        { error: "لم يتم العثور على سجل التاجر." },
        { status: 404 }
      );
    }

    const settings = resolvePlatformSettings(merchant.carrierConfigs);
    const selectedPlan = getPlanById(rawPlanId, settings.plans);

    if (!selectedPlan) {
      return NextResponse.json(
        { error: "الباقة المختارة غير صالحة. اختر 1M أو 3M أو 6M أو 1Y." },
        { status: 400 }
      );
    }

    const paymentMethod = toStr(body.paymentMethod).toUpperCase() || "CCP";
    const paymentReference = toStr(
      body.paymentReference ?? body.reference ?? body.receiptNumber ?? body.transactionId
    );
    const senderName = toStr(body.senderName);
    const notes = toStr(body.notes);

    if (!paymentReference) {
      return NextResponse.json(
        { error: "يرجى إدخال رقم العملية أو مرجع إيصال الدفع." },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const rootConfigs = asRecord(merchant.carrierConfigs);
    const paymentProof = {
      planId: selectedPlan.id,
      planLabel: selectedPlan.label,
      durationDays: selectedPlan.durationDays,
      amountDzd: selectedPlan.priceDzd,
      paymentMethod,
      paymentReference,
      senderName: senderName || null,
      notes: notes || null,
      submittedAt: nowIso,
      status: "PENDING_REVIEW",
    };

    const updated = await prisma.merchant.update({
      where: { id: merchant.id },
      data: {
        subscriptionStatus: "PENDING_REVIEW",
        carrierConfigs: {
          ...rootConfigs,
          pendingPlanId: selectedPlan.id,
          receiptSubmittedAt: nowIso,
          latestPaymentProof: paymentProof,
        } as object,
      },
      select: {
        id: true,
        subscriptionStatus: true,
        carrierConfigs: true,
      },
    });

    const evaluation = evaluateMerchantSubscription({
      subscriptionStatus: updated.subscriptionStatus,
      carrierConfigs: updated.carrierConfigs,
    });

    return NextResponse.json({
      ok: true,
      message: "تم إرسال طلب الاشتراك وبيانات الدفع بنجاح وهو قيد المراجعة.",
      subscription: evaluation,
      paymentProof,
    });
  } catch (err) {
    console.error("POST /api/subscription error:", err);
    return NextResponse.json(
      { error: "حدث خطأ أثناء تسجيل طلب الاشتراك." },
      { status: 500 }
    );
  }
}