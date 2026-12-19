import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_PLATFORM_SETTINGS,
  type PlatformPricingSettings,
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

function extractKeyFromRequest(
  req: NextRequest,
  body?: Record<string, unknown>
): string {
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
  return extractKeyFromRequest(req, body) === expectedKey;
}

function normalizeSettings(raw: unknown): PlatformPricingSettings {
  const root = asRecord(raw);
  const saved = asRecord(
    root.platformPricing ?? root.subscriptionPricing ?? root
  );
  const plansRaw = asRecord(saved.plans);

  return {
    ...DEFAULT_PLATFORM_SETTINGS,
    ...saved,
    plans: {
      ...DEFAULT_PLATFORM_SETTINGS.plans,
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
    ccpName: toStr(
      saved.ccpName ?? saved.accountHolder,
      DEFAULT_PLATFORM_SETTINGS.ccpName
    ),
    ccpAccount: toStr(saved.ccpAccount, DEFAULT_PLATFORM_SETTINGS.ccpAccount),
    ripNumber: toStr(
      saved.ripNumber ?? saved.rip,
      DEFAULT_PLATFORM_SETTINGS.ripNumber
    ),
  } as PlatformPricingSettings;
}

export async function GET(req: NextRequest) {
  try {
    if (!isAuthorized(req)) {
      return NextResponse.json(
        { error: "غير مصرح: مفتاح الأدمن السري غير صحيح." },
        { status: 401 }
      );
    }

    const merchant = await prisma.merchant.findFirst({
      orderBy: { id: "asc" },
      select: { carrierConfigs: true },
    });

    const settings = normalizeSettings(merchant?.carrierConfigs);
    return NextResponse.json({ settings });
  } catch (err) {
    console.error("GET /api/admin/settings error:", err);
    return NextResponse.json(
      { error: "تعذر جلب الإعدادات من قاعدة البيانات." },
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
    if (!isAuthorized(req, body)) {
      return NextResponse.json(
        { error: "غير مصرح: مفتاح الأدمن السري غير صحيح." },
        { status: 401 }
      );
    }

    const {
      adminKey: _adminKey,
      adminSecret: _adminSecret,
      secretKey: _secretKey,
      ...safeBody
    } = body;

    const merchant = await prisma.merchant.findFirst({
      orderBy: { id: "asc" },
      select: { id: true, carrierConfigs: true },
    });

    if (!merchant) {
      return NextResponse.json(
        { error: "لم يتم العثور على سجل تاجر لحفظ الإعدادات." },
        { status: 404 }
      );
    }

    const current = normalizeSettings(merchant.carrierConfigs);
    const plansBody = asRecord(safeBody.plans);

    const nextSettings: PlatformPricingSettings = {
      ...current,
      ...safeBody,
      plans: {
        ...current.plans,
        "1M": toPrice(plansBody["1M"], current.plans["1M"]),
        "3M": toPrice(plansBody["3M"], current.plans["3M"]),
        "6M": toPrice(plansBody["6M"], current.plans["6M"]),
        "1Y": toPrice(plansBody["1Y"], current.plans["1Y"]),
      },
      ccpName: toStr(safeBody.ccpName, current.ccpName),
      ccpAccount: toStr(safeBody.ccpAccount, current.ccpAccount),
      ripNumber: toStr(safeBody.ripNumber, current.ripNumber),
    } as PlatformPricingSettings;

    const rootConfigs = asRecord(merchant.carrierConfigs);
    const updated = await prisma.merchant.update({
      where: { id: merchant.id },
      data: {
        carrierConfigs: {
          ...rootConfigs,
          platformPricing: nextSettings,
          subscriptionPricing: nextSettings,
        } as object,
      },
      select: { carrierConfigs: true },
    });

    const settings = normalizeSettings(updated.carrierConfigs);
    return NextResponse.json({
      ok: true,
      message: "تم حفظ الأسعار وبيانات الدفع بنجاح.",
      settings,
    });
  } catch (err) {
    console.error("POST /api/admin/settings error:", err);
    return NextResponse.json(
      { error: "حدث خطأ أثناء حفظ الإعدادات." },
      { status: 500 }
    );
  }
}