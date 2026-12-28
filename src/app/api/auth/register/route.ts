import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  generateStoreSecret,
  hashSecretValue,
  normalizeIdentifier,
} from "@/lib/auth-helpers";

type MerchantRow = Record<string, unknown>;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawStoreName = String(body.storeName ?? "").trim();
    const storeName = rawStoreName || null;

    const identifierRaw = String(
      body.identifier ?? body.email ?? body.phone ?? ""
    ).trim();
    const password = String(body.password ?? "");

    if (!identifierRaw || password.length < 6) {
      return NextResponse.json(
        {
          error:
            "أدخل البريد الإلكتروني أو رقم الهاتف وكلمة سر لا تقل عن 6 أحرف",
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
    const resolvedEmail = isEmail
      ? normId
      : `${normId || "merchant"}@smart-radar.local`;
    const resolvedPhone = !isEmail ? normId : null;
    const passwordHash = hashSecretValue(password);
    const trialEndsAt = new Date(
      Date.now() + 7 * 24 * 60 * 60 * 1000
    ).toISOString();

    const carrierConfigsPayload = {
      passwordHash,
      planName: "PRO_TRIAL_7D",
      trialEndsAt,
      carriers: [],
    };

    const merchant = (await prisma.merchant.create({
      data: {
        storeSecret,
        storeName,
        email: resolvedEmail,
        phone: resolvedPhone,
        subscriptionStatus: "TRIAL",
        carrierConfigs: carrierConfigsPayload as never,
      } as never,
    })) as unknown as MerchantRow;

    const id = String(merchant.id ?? "");

    return NextResponse.json(
      {
        ok: true,
        merchant: {
          id,
          storeSecret,
          storeName:
            typeof merchant.storeName === "string" && merchant.storeName.trim()
              ? merchant.storeName.trim()
              : null,
          email: isEmail ? normId : null,
          phone: resolvedPhone,
          subscriptionStatus: String(merchant.subscriptionStatus ?? "TRIAL"),
          planName: "PRO_TRIAL_7D",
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