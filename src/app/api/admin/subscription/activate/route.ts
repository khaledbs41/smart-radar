import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  computeNextSubscriptionEnd,
  DEFAULT_PLATFORM_SETTINGS,
  evaluateMerchantSubscription,
  extractSubscriptionConfig,
  getPlanById,
  type SubscriptionPlanId,
} from "@/lib/subscription";

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function toStr(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function toPrice(value: unknown, fallback: number): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : fallback;
}

function extractAdminKey(req: NextRequest, body?: Record<string, unknown>): string {
  const headerKey =
    req.headers.get("x-admin-secret")?.trim() ||
    req.headers.get("x-admin-key")?.trim() ||
    req.headers.get("admin-secret-key")?.trim() ||
    "";

  const authHeader = req.headers.get("authorization")?.trim() || "";
  const bearerKey = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const bodyKey =
    toStr(body?.adminKey) ||
    toStr(body?.adminSecret) ||
    toStr(body?.secretKey) ||
    "";

  return headerKey || bearerKey || bodyKey;
}

function isAuthorized(req: NextRequest, body?: Record<string, unknown>): boolean {
  const expectedKey = process.env.ADMIN_SECRET_KEY?.trim();
  if (!expectedKey) return false;
  return extractAdminKey(req, body) === expectedKey;
}

function resolveCustomPrices(
  carrierConfigs: unknown
): Partial<Record<SubscriptionPlanId, number>> {
  const root = asRecord(carrierConfigs);
  const saved = asRecord(root.platformPricing ?? root.subscriptionPricing ?? root);
  const plansRaw = asRecord(saved.plans);

  return {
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
  };
}

async function findMerchantToActivate(body: Record<string, unknown>) {
  const merchantId = toStr(body.merchantId);
  const storeSecret = toStr(body.storeSecret);
  const email = toStr(body.email).toLowerCase();
  const phone = toStr(body.phone);

  const selectFields = {
    id: true,
    storeSecret: true,
    storeName: true,
    email: true,
    phone: true,
    subscriptionStatus: true,
    carrierConfigs: true,
  };

  if (merchantId) {
    return prisma.merchant.findUnique({ where: { id: merchantId }, select: selectFields });
  }

  const candidates = await prisma.merchant.findMany({
    select: selectFields,
    orderBy: { id: "asc" },
    take: 200,
  });

  if (storeSecret) {
    const bySecret = candidates.find((m) => {
      if (m.storeSecret === storeSecret || m.id === storeSecret || m.storeName === storeSecret) return true;
      const cfg = asRecord(m.carrierConfigs);
      const settings = asRecord(cfg.storeSettings);
      return cfg.storeSecret === storeSecret || settings.storeSecret === storeSecret;
    });
    if (bySecret) return bySecret;
  }

  if (email) {
    const byEmail = candidates.find((m) => (m.email || "").toLowerCase() === email);
    if (byEmail) return byEmail;
  }

  if (phone) {
    const byPhone = candidates.find((m) => (m.phone || "").trim() === phone);
    if (byPhone) return byPhone;
  }

  return candidates[0] ?? null;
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
    if (!isAuthorized(req, body)) {
      return NextResponse.json(
        { error: "غير مصرح: مفتاح الأدمن السري غير صحيح." },
        { status: 401 }
      );
    }

    const merchant = await findMerchantToActivate(body);
    if (!merchant) {
      return NextResponse.json(
        { error: "لم يتم العثور على سجل التاجر المطلوب تفعيله." },
        { status: 404 }
      );
    }

    const currentSubConfig = extractSubscriptionConfig(merchant.carrierConfigs);
    const requestedPlanId = toStr(
      body.planId ?? currentSubConfig.pendingPlanId
    ).toUpperCase() as SubscriptionPlanId;

    const customPrices = resolveCustomPrices(merchant.carrierConfigs);
    const plan = getPlanById(requestedPlanId, customPrices);

    if (!plan) {
      return NextResponse.json(
        { error: "يرجى تحديد باقة صالحة (1M أو 3M أو 6M أو 1Y)." },
        { status: 400 }
      );
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const nextEndsAt = computeNextSubscriptionEnd({
      durationDays: plan.durationDays,
      currentSubscriptionEndsAt: currentSubConfig.subscriptionEndsAt,
      nowMs,
    });

    const rootConfigs = asRecord(merchant.carrierConfigs);
    const existingProof = asRecord(rootConfigs.latestPaymentProof);

    const updated = await prisma.merchant.update({
      where: { id: merchant.id },
      data: {
        subscriptionStatus: "ACTIVE",
        carrierConfigs: {
          ...rootConfigs,
          planId: plan.id,
          planName: plan.id,
          subscriptionEndsAt: nextEndsAt,
          pendingPlanId: null,
          activatedAt: nowIso,
          latestPaymentProof: Object.keys(existingProof).length
            ? {
                ...existingProof,
                status: "APPROVED",
                approvedAt: nowIso,
              }
            : existingProof,
        } as object,
      },
      select: {
        id: true,
        storeName: true,
        subscriptionStatus: true,
        carrierConfigs: true,
      },
    });

    const evaluation = evaluateMerchantSubscription({
      subscriptionStatus: updated.subscriptionStatus,
      carrierConfigs: updated.carrierConfigs,
      nowMs,
    });

    return NextResponse.json({
      ok: true,
      message: `تم تفعيل اشتراك التاجر (${plan.label}) حتى ${new Date(
        nextEndsAt
      ).toLocaleDateString("ar-DZ")}.`,
      merchantId: updated.id,
      plan,
      subscriptionEndsAt: nextEndsAt,
      subscription: evaluation,
    });
  } catch (err) {
    console.error("POST /api/admin/subscription/activate error:", err);
    return NextResponse.json(
      { error: "حدث خطأ أثناء تفعيل الاشتراك." },
      { status: 500 }
    );
  }
}