import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function buildSubscriptionPayload(configs: Record<string, unknown>, settings: Record<string, unknown>) {
  const nestedSub = asRecord(configs.subscription);

  const rawStatus =
    asString(configs.subscriptionStatus) ??
    asString(nestedSub.rawStatus) ??
    asString(nestedSub.status) ??
    asString(settings.subscriptionStatus) ??
    "TRIAL";

  const endsAt =
    asString(configs.subscriptionEndsAt) ??
    asString(nestedSub.subscriptionEndsAt) ??
    asString(nestedSub.endsAt) ??
    asString(settings.subscriptionEndsAt) ??
    null;

  const planId =
    asString(configs.subscriptionPlanId) ??
    asString(nestedSub.planId) ??
    asString(settings.planName) ??
    asString(configs.planName) ??
    null;

  const endsMs = endsAt ? Date.parse(endsAt) : Number.NaN;
  const isExpiredByDate = Number.isFinite(endsMs) && endsMs <= Date.now();
  const normalizedRaw = rawStatus.toUpperCase();

  let effectiveStatus = normalizedRaw;
  if (normalizedRaw === "ACTIVE" && isExpiredByDate) {
    effectiveStatus = "EXPIRED";
  }

  const remainingDays = Number.isFinite(endsMs)
    ? Math.max(0, Math.ceil((endsMs - Date.now()) / (1000 * 60 * 60 * 24)))
    : null;

  return {
    status: effectiveStatus,
    effectiveStatus,
    rawStatus: normalizedRaw,
    planId,
    subscriptionEndsAt: endsAt,
    remainingDays,
    accessAllowed: effectiveStatus === "ACTIVE" || effectiveStatus === "TRIAL",
  };
}

async function resolveMerchant(req: NextRequest, body?: Record<string, unknown>) {
  const { searchParams } = new URL(req.url);
  const merchantId =
    (typeof body?.merchantId === "string" && body.merchantId.trim()) ||
    searchParams.get("merchantId")?.trim() ||
    "";
  const storeSecret =
    (typeof body?.storeSecret === "string" && body.storeSecret.trim()) ||
    searchParams.get("storeSecret")?.trim() ||
    req.headers.get("x-store-secret")?.trim() ||
    "";

  const select = {
    id: true,
    storeName: true,
    carrierConfigs: true,
  };

  if (merchantId) {
    return prisma.merchant.findUnique({ where: { id: merchantId }, select });
  }
  if (storeSecret) {
    const bySecret = await prisma.merchant.findUnique({ where: { storeSecret }, select });
    if (bySecret) return bySecret;
    return prisma.merchant.findUnique({ where: { id: storeSecret }, select });
  }
  return prisma.merchant.findFirst({ orderBy: { id: "asc" }, select });
}

export async function GET(req: NextRequest) {
  try {
    const merchant = await resolveMerchant(req);
    if (!merchant) {
      return NextResponse.json({ error: "لم يتم العثور على المتجر." }, { status: 404 });
    }
    const configs = asRecord(merchant.carrierConfigs);
    const settings = asRecord(configs.storeSettings);
    const subscription = buildSubscriptionPayload(configs, settings);

    return NextResponse.json({
      merchantId: merchant.id,
      storeName: merchant.storeName,
      subscriptionStatus: subscription.effectiveStatus,
      subscriptionEndsAt: subscription.subscriptionEndsAt,
      planId: subscription.planId,
      subscription,
      settings,
    });
  } catch (err) {
    console.error("GET /api/settings error:", err);
    return NextResponse.json({ error: "تعذر قراءة إعدادات المتجر." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object") {
      return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 });
    }

    const body = rawBody as Record<string, unknown>;
    const merchant = await resolveMerchant(req, body);
    if (!merchant) {
      return NextResponse.json({ error: "لم يتم العثور على المتجر." }, { status: 404 });
    }

    const { merchantId: _m, storeSecret: _s, ...incoming } = body;
    const rootConfigs = asRecord(merchant.carrierConfigs);
    const prevSettings = asRecord(rootConfigs.storeSettings);
    const nextSettings = { ...prevSettings, ...incoming };

    const updated = await prisma.merchant.update({
      where: { id: merchant.id },
      data: {
        carrierConfigs: {
          ...rootConfigs,
          ...incoming,
          storeSettings: nextSettings,
        } as object,
      },
      select: {
        id: true,
        carrierConfigs: true,
      },
    });

    const updatedConfigs = asRecord(updated.carrierConfigs);
    const subscription = buildSubscriptionPayload(updatedConfigs, nextSettings);

    return NextResponse.json({
      ok: true,
      merchantId: updated.id,
      subscriptionStatus: subscription.effectiveStatus,
      subscriptionEndsAt: subscription.subscriptionEndsAt,
      planId: subscription.planId,
      subscription,
      settings: nextSettings,
    });
  } catch (err) {
    console.error("PATCH /api/settings error:", err);
    return NextResponse.json(
      { error: "تعذر حفظ إعدادات المتجر، حاول مرة أخرى." },
      { status: 500 }
    );
  }
}