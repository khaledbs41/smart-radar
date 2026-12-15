import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  generateStoreSecret,
  hashSecretValue,
  normalizeIdentifier,
} from "@/lib/auth-helpers";

function parseJsonObj(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return {};
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const storeName = String(body.storeName ?? "").trim();
    const identifierRaw = String(
      body.identifier ?? body.email ?? body.phone ?? ""
    ).trim();
    const password = String(body.password ?? "");

    if (!identifierRaw || password.length < 6) {
      return NextResponse.json(
        {
          error:
            "أدخل البريد الإلكتروني أو رقم الهاتف وكلمة مرور لا تقل عن 6 أحرف",
        },
        { status: 400 }
      );
    }

    const isEmail = identifierRaw.includes("@");
    const normId = normalizeIdentifier(identifierRaw);

    const existing = await prisma.merchant.findFirst({
      where: isEmail ? { email: normId } : { phone: normId },
    });

    if (existing) {
      return NextResponse.json(
        {
          error: "هذا الحساب مسجل مسبقاً، يمكنك تسجيل الدخول مباشرة",
        },
        { status: 409 }
      );
    }

    const storeSecret = generateStoreSecret();
    const resolvedStoreName =
      storeName || (isEmail ? normId.split("@")[0] : `متجر ${normId}`);
    const resolvedEmail = isEmail
      ? normId
      : `${normId || "merchant"}@smart-radar.local`;
    const resolvedPhone = !isEmail ? normId : null;
    const passwordHash = hashSecretValue(password);

    const trialEndsAt = new Date(
      Date.now() + 7 * 24 * 60 * 60 * 1000
    ).toISOString();

    const merchant = await prisma.merchant.create({
      data: {
        storeSecret,
        storeName: resolvedStoreName,
        email: resolvedEmail,
        phone: resolvedPhone,
        passwordHash,
        subscriptionStatus: "ACTIVE",
        carrierConfigs: {
          planName: "PRO_TRIAL_7D",
          trialDays: 7,
          trialEndsAt,
          carriers: [],
        },
      } as never,
    });

    const cfg = parseJsonObj(merchant.carrierConfigs);

    return NextResponse.json(
      {
        ok: true,
        merchant: {
          id: merchant.id,
          storeSecret: merchant.storeSecret,
          storeName: merchant.storeName || resolvedStoreName,
          email: isEmail ? normId : null,
          phone: merchant.phone,
          subscriptionStatus: merchant.subscriptionStatus,
          planName: String(cfg.planName ?? "PRO_TRIAL_7D"),
          trialEndsAt,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "تعذر إنشاء الحساب حالياً، حاول مرة أخرى",
      },
      { status: 500 }
    );
  }
}