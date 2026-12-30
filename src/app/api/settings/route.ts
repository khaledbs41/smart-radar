import crypto from "crypto";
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

function pickFirstString(...values: unknown[]): string | null {
  for (const v of values) {
    const s = asString(v);
    if (s) return s;
  }
  return null;
}

function extractPrismaErrorInfo(err: unknown): { code?: string; message: string } {
  if (err && typeof err === "object") {
    const rec = err as { code?: unknown; message?: unknown };
    return {
      code: typeof rec.code === "string" ? rec.code : undefined,
      message:
        typeof rec.message === "string"
          ? rec.message
          : "خطأ غير معروف في قاعدة البيانات.",
    };
  }
  return { message: "خطأ غير معروف في قاعدة البيانات." };
}

function buildSubscriptionPayload(
  configs: Record<string, unknown>,
  settings: Record<string, unknown>,
  dbStatus?: string | null,
  dbEndsAt?: unknown
) {
  const nestedSub = asRecord(configs.subscription);
  const nestedData = asRecord(nestedSub.data);

  const rawStatus =
    pickFirstString(
      dbStatus,
      configs.subscriptionStatus,
      nestedSub.effectiveStatus,
      nestedSub.status,
      nestedSub.rawStatus,
      settings.subscriptionStatus
    ) ?? "TRIAL";

  const endsAt = pickFirstString(
    dbEndsAt instanceof Date ? dbEndsAt.toISOString() : dbEndsAt,
    configs.subscriptionEndsAt,
    configs.endsAt,
    configs.expiresAt,
    configs.currentPeriodEnd,
    configs.subscriptionEnd,
    nestedSub.subscriptionEndsAt,
    nestedSub.endsAt,
    nestedSub.expiresAt,
    nestedSub.currentPeriodEnd,
    nestedData.subscriptionEndsAt,
    nestedData.endsAt,
    settings.subscriptionEndsAt,
    settings.endsAt,
    settings.expiresAt
  );

  const planId = pickFirstString(
    configs.subscriptionPlanId,
    configs.planId,
    nestedSub.planId,
    nestedData.planId,
    settings.planId,
    settings.planName,
    configs.planName
  );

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

const merchantSelect = {
  id: true,
  storeName: true,
  storeSecret: true,
  subscriptionStatus: true,
  carrierConfigs: true,
};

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

  if (merchantId) {
    return prisma.merchant.findUnique({ where: { id: merchantId }, select: merchantSelect });
  }
  if (storeSecret) {
    const bySecret = await prisma.merchant.findFirst({
      where: { storeSecret },
      select: merchantSelect,
    });
    if (bySecret) return bySecret;

    const byId = await prisma.merchant.findUnique({
      where: { id: storeSecret },
      select: merchantSelect,
    });
    if (byId) return byId;

    return prisma.merchant.findFirst({
      where: { storeName: storeSecret },
      select: merchantSelect,
    });
  }
  return prisma.merchant.findFirst({ orderBy: { id: "asc" }, select: merchantSelect });
}

async function createMerchantOrThrow(params: {
  storeSecret?: string;
  storeName?: string;
  incoming?: Record<string, unknown>;
}) {
  const secret =
    (params.storeSecret || "").trim() || `sr_${crypto.randomBytes(8).toString("hex")}`;
  const cleanName = (params.storeName || "").trim() || "متجر جديد";
  const trialEndsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const normalizedSecret = secret.replace(/[^a-zA-Z0-9_-]/g, "").toLowerCase();
  const fallbackEmail = `store_${normalizedSecret || crypto.randomBytes(6).toString("hex")}@smart-radar.local`;

  const initialConfigs = {
    ...(params.incoming ?? {}),
    subscriptionStatus: "TRIAL",
    subscriptionPlanId: "PRO_TRIAL_7D",
    subscriptionEndsAt: trialEndsAt,
    storeSettings: {
      ...(params.incoming ?? {}),
      storeName: cleanName,
    },
  };

  return prisma.merchant.create({
    data: {
      storeName: cleanName,
      storeSecret: secret,
      email: fallbackEmail,
      subscriptionStatus: "TRIAL",
      carrierConfigs: initialConfigs as object,
    },
    select: merchantSelect,
  });
}

export async function GET(req: NextRequest) {
  try {
    const merchant = await resolveMerchant(req);
    if (!merchant) {
      return NextResponse.json({ error: "لم يتم العثور على المتجر." }, { status: 404 });
    }

    const configs = asRecord(merchant.carrierConfigs);
    const settings = asRecord(configs.storeSettings);
    const subscription = buildSubscriptionPayload(
      configs,
      settings,
      merchant.subscriptionStatus
    );

    return NextResponse.json({
      merchantId: merchant.id,
      storeName: merchant.storeName,
      storeSecret: merchant.storeSecret,
      subscriptionStatus: subscription.effectiveStatus,
      subscriptionEndsAt: subscription.subscriptionEndsAt,
      planId: subscription.planId,
      subscription,
      settings,
    });
  } catch (err) {
    const info = extractPrismaErrorInfo(err);
    console.error("GET /api/settings error:", info);
    return NextResponse.json(
      { error: "تعذر قراءة إعدادات المتجر.", code: info.code },
      { status: 500 }
    );
  }
}

async function upsertMerchantSettings(req: NextRequest) {
  const rawBody = await req.json().catch(() => null);
  if (!rawBody || typeof rawBody !== "object") {
    return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 });
  }

  const body = rawBody as Record<string, unknown>;
  const { merchantId: _m, storeSecret: rawSecret, ...incoming } = body;
  const headerSecret = req.headers.get("x-store-secret")?.trim() || "";
  const resolvedSecret =
    (typeof rawSecret === "string" && rawSecret.trim()) || headerSecret || "";

  let merchant = await resolveMerchant(req, body);
  if (!merchant) {
    merchant = await createMerchantOrThrow({
      storeSecret: resolvedSecret || undefined,
      storeName: asString(incoming.storeName) ?? undefined,
      incoming,
    });
  }

  const rootConfigs = asRecord(merchant.carrierConfigs);
  const prevSettings = asRecord(rootConfigs.storeSettings);
  const nextStoreName = asString(incoming.storeName) ?? merchant.storeName;
  const nextSettings = {
    ...prevSettings,
    ...incoming,
    storeName: nextStoreName,
  };

  const updated = await prisma.merchant.update({
    where: { id: merchant.id },
    data: {
      storeName: nextStoreName,
      ...(resolvedSecret && !merchant.storeSecret ? { storeSecret: resolvedSecret } : {}),
      carrierConfigs: {
        ...rootConfigs,
        ...incoming,
        storeSettings: nextSettings,
      } as object,
    },
    select: merchantSelect,
  });

  const updatedConfigs = asRecord(updated.carrierConfigs);
  const subscription = buildSubscriptionPayload(
    updatedConfigs,
    nextSettings,
    updated.subscriptionStatus
  );

  return NextResponse.json({
    ok: true,
    merchantId: updated.id,
    storeName: updated.storeName,
    storeSecret: updated.storeSecret,
    subscriptionStatus: subscription.effectiveStatus,
    subscriptionEndsAt: subscription.subscriptionEndsAt,
    planId: subscription.planId,
    subscription,
    settings: nextSettings,
  });
}

export async function POST(req: NextRequest) {
  try {
    return await upsertMerchantSettings(req);
  } catch (err) {
    const info = extractPrismaErrorInfo(err);
    console.error("POST /api/settings error:", info);
    const status = info.code === "P2002" ? 409 : 500;
    return NextResponse.json(
      {
        error:
          info.code === "P2002"
            ? "مفتاح المتجر مستخدم مسبقاً."
            : "تعذر حفظ إعدادات المتجر، حاول مرة أخرى.",
        code: info.code,
        detail: info.message,
      },
      { status }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    return await upsertMerchantSettings(req);
  } catch (err) {
    const info = extractPrismaErrorInfo(err);
    console.error("PATCH /api/settings error:", info);
    const status = info.code === "P2002" ? 409 : 500;
    return NextResponse.json(
      {
        error:
          info.code === "P2002"
            ? "مفتاح المتجر مستخدم مسبقاً."
            : "تعذر حفظ إعدادات المتجر، حاول مرة أخرى.",
        code: info.code,
        detail: info.message,
      },
      { status }
    );
  }
}