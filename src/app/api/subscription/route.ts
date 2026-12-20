import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_PLATFORM_SETTINGS,
  evaluateMerchantSubscription,
  getPlanById,
  type PlatformPricingSettings,
  type SubscriptionPlanId,
} from "@/lib/subscription";

const TRIAL_DAYS = 7;

const FALLBACK_PAYMENT_INFO = {
  ccpName: "خالد بوصييود",
  ccpAccount: "10838498 clé 64",
  ripNumber: "00799999001083849882",
};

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

function toSafeJson<T>(value: T, fallback: T): T {
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return fallback;
  }
}

function isPlaceholder(val: string, kind: "name" | "ccp" | "rip"): boolean {
  const v = val.trim().toLowerCase();
  if (!v) return true;
  if (kind === "name") return v.includes("الاسم واللقب") || v === "غير مسجل";
  if (kind === "ccp") return v.startsWith("0000000000") || v === "غير مسجل";
  if (kind === "rip") return v.startsWith("00799999000000000000") || v === "غير مسجل";
  return false;
}

function resolvePlatformSettings(carrierConfigs: unknown): PlatformPricingSettings {
  const root = asRecord(carrierConfigs);
  const saved = asRecord(root.platformPricing ?? root.subscriptionPricing ?? root);
  const plansRaw = asRecord(saved.plans);

  const rawName = toStr(saved.ccpName ?? saved.accountHolder, DEFAULT_PLATFORM_SETTINGS.ccpName);
  const rawCcp = toStr(saved.ccpAccount, DEFAULT_PLATFORM_SETTINGS.ccpAccount);
  const rawRip = toStr(saved.ripNumber ?? saved.rip, DEFAULT_PLATFORM_SETTINGS.ripNumber);

  return {
    plans: {
      "1M": toPrice(plansRaw["1M"] ?? plansRaw.monthly30, DEFAULT_PLATFORM_SETTINGS.plans["1M"]),
      "3M": toPrice(plansRaw["3M"] ?? plansRaw.quarterly90, DEFAULT_PLATFORM_SETTINGS.plans["3M"]),
      "6M": toPrice(plansRaw["6M"] ?? plansRaw.semiAnnual180, DEFAULT_PLATFORM_SETTINGS.plans["6M"]),
      "1Y": toPrice(plansRaw["1Y"] ?? plansRaw.annual365, DEFAULT_PLATFORM_SETTINGS.plans["1Y"]),
    },
    ccpName: isPlaceholder(rawName, "name") ? FALLBACK_PAYMENT_INFO.ccpName : rawName,
    ccpAccount: isPlaceholder(rawCcp, "ccp") ? FALLBACK_PAYMENT_INFO.ccpAccount : rawCcp,
    ripNumber: isPlaceholder(rawRip, "rip") ? FALLBACK_PAYMENT_INFO.ripNumber : rawRip,
  };
}

async function findMerchant(req: NextRequest, body?: Record<string, unknown>) {
  const merchantId =
    toStr(body?.merchantId) || toStr(req.nextUrl.searchParams.get("merchantId"));
  const storeSecret =
    toStr(body?.storeSecret) ||
    toStr(req.headers.get("x-store-secret")) ||
    toStr(req.nextUrl.searchParams.get("storeSecret"));
  const email = toStr(body?.email) || toStr(req.nextUrl.searchParams.get("email"));
  const phone = toStr(body?.phone) || toStr(req.nextUrl.searchParams.get("phone"));

  const selectFields = {
    id: true,
    storeName: true,
    email: true,
    phone: true,
    storeSecret: true,
    subscriptionStatus: true,
    carrierConfigs: true,
    createdAt: true,
  };

  if (merchantId) {
    return prisma.merchant.findUnique({ where: { id: merchantId }, select: selectFields });
  }
  if (storeSecret) {
    return prisma.merchant.findFirst({ where: { storeSecret }, select: selectFields });
  }
  if (email) {
    return prisma.merchant.findUnique({ where: { email }, select: selectFields });
  }
  if (phone) {
    return prisma.merchant.findFirst({ where: { phone }, select: selectFields });
  }
  return prisma.merchant.findFirst({
    orderBy: { createdAt: "desc" },
    select: selectFields,
  });
}

function ensureTrialEndDate(
  cfg: Record<string, unknown>,
  createdAt?: Date | string | null
): string {
  const existing =
    (typeof cfg.trialEndsAt === "string" && cfg.trialEndsAt.trim()) ||
    (typeof cfg.subscriptionEndsAt === "string" && cfg.subscriptionEndsAt.trim()) ||
    "";
  if (existing && Number.isFinite(Date.parse(existing))) {
    return new Date(existing).toISOString();
  }
  const baseMs = createdAt ? Date.parse(String(createdAt)) : Date.now();
  const safeBaseMs = Number.isFinite(baseMs) ? baseMs : Date.now();
  return new Date(safeBaseMs + TRIAL_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export async function GET(req: NextRequest) {
  try {
    const merchant = await findMerchant(req);
    const cfg = asRecord(merchant?.carrierConfigs);
    const settings = resolvePlatformSettings(merchant?.carrierConfigs);

    const status = String(merchant?.subscriptionStatus ?? "TRIAL").toUpperCase();
    const trialEndsAt = ensureTrialEndDate(cfg, merchant?.createdAt);
    const subscriptionEndsAt =
      typeof cfg.subscriptionEndsAt === "string" && cfg.subscriptionEndsAt.trim()
        ? cfg.subscriptionEndsAt
        : status === "TRIAL" || status === "PENDING_REVIEW"
          ? trialEndsAt
          : null;

    const normalizedConfigs = {
      ...cfg,
      trialEndsAt,
      ...(subscriptionEndsAt ? { subscriptionEndsAt } : {}),
    };

    const evaluation = evaluateMerchantSubscription({
      subscriptionStatus: status,
      carrierConfigs: normalizedConfigs,
    });

    const paymentProof = asRecord(cfg.latestPaymentProof);

    return NextResponse.json({
      ok: true,
      merchant: merchant
        ? {
            id: merchant.id,
            storeName: merchant.storeName,
            email: merchant.email,
            phone: merchant.phone,
            storeSecret: merchant.storeSecret,
            subscriptionStatus: status,
          }
        : null,
      subscriptionStatus: status,
      trialEndsAt,
      subscriptionEndsAt,
      subscription: {
        ...evaluation,
        trialEndsAt: evaluation.trialEndsAt ?? trialEndsAt,
        subscriptionEndsAt: evaluation.subscriptionEndsAt ?? subscriptionEndsAt,
      },
      settings,
      paymentInfo: {
        ccpName: settings.ccpName,
        ccpAccount: settings.ccpAccount,
        ripNumber: settings.ripNumber,
        ripAccount: settings.ripNumber,
      },
      latestPaymentProof: Object.keys(paymentProof).length ? paymentProof : null,
    });
  } catch (err) {
    console.error("GET /api/subscription error:", err);
    return NextResponse.json(
      { ok: false, error: "تعذر جلب بيانات الاشتراك" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const merchant = await findMerchant(req, body);

    if (!merchant) {
      return NextResponse.json(
        { ok: false, error: "لم يتم العثور على حساب المتجر" },
        { status: 404 }
      );
    }

    const rawPlanId = toStr(body.planId).toUpperCase() as SubscriptionPlanId;
    const plan = getPlanById(rawPlanId);
    const planId: SubscriptionPlanId = plan ? plan.id : "1M";

    const cfg = asRecord(merchant.carrierConfigs);
    const settings = resolvePlatformSettings(merchant.carrierConfigs);
    const amountDzd = toPrice(body.amountDzd, settings.plans[planId]);
    const paymentMethod = toStr(body.paymentMethod).toUpperCase() || "CCP";
    const paymentReference = toStr(body.paymentReference) || `REF-${Date.now()}`;
    const proofUrl = toStr(body.proofUrl) || null;
    const submittedAt = new Date().toISOString();

    const trialEndsAt = ensureTrialEndDate(cfg, merchant.createdAt);

    const paymentProof = {
      merchantId: merchant.id,
      storeName: merchant.storeName,
      email: merchant.email,
      phone: merchant.phone,
      storeSecret: merchant.storeSecret,
      planId,
      amountDzd,
      paymentMethod,
      paymentReference,
      proofUrl,
      status: "PENDING_REVIEW",
      submittedAt,
    };

    const prevHistory = Array.isArray(cfg.paymentProofHistory)
      ? cfg.paymentProofHistory
      : [];

    const nextConfigs = toSafeJson(
      {
        ...cfg,
        trialEndsAt,
        subscriptionPlanId: planId,
        latestPaymentProof: paymentProof,
        paymentProofHistory: [paymentProof, ...prevHistory].slice(0, 20),
      },
      cfg
    );

    const updated = await prisma.merchant.update({
      where: { id: merchant.id },
      data: {
        subscriptionStatus: "PENDING_REVIEW",
        carrierConfigs: nextConfigs as never,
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
    });

    return NextResponse.json({
      ok: true,
      merchantId: updated.id,
      subscriptionStatus: updated.subscriptionStatus,
      trialEndsAt,
      subscription: {
        ...evaluation,
        trialEndsAt: evaluation.trialEndsAt ?? trialEndsAt,
      },
      paymentProof,
    });
  } catch (err) {
    console.error("POST /api/subscription error:", err);
    return NextResponse.json(
      { ok: false, error: "تعذر تحديث حالة الاشتراك" },
      { status: 500 }
    );
  }
}