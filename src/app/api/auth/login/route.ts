import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizeIdentifier, verifySecretValue } from "@/lib/auth-helpers";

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
    const identifierRaw = String(
      body.identifier ?? body.email ?? body.phone ?? ""
    ).trim();
    const password = String(body.password ?? "");

    if (!identifierRaw || !password) {
      return NextResponse.json(
        {
          error: "البريد الإلكتروني أو رقم الهاتف وكلمة المرور مطلوبان",
        },
        { status: 400 }
      );
    }

    const isEmail = identifierRaw.includes("@");
    const normId = normalizeIdentifier(identifierRaw);
    const lookupEmail = isEmail ? normId : `${normId}@smart-radar.local`;

    const merchant = await prisma.merchant.findFirst({
      where: isEmail
        ? { email: normId }
        : { OR: [{ phone: normId }, { email: lookupEmail }] },
    });

    if (!merchant || !merchant.passwordHash) {
      return NextResponse.json(
        { error: "بيانات الدخول غير صحيحة" },
        { status: 401 }
      );
    }

    if (!verifySecretValue(password, merchant.passwordHash)) {
      return NextResponse.json(
        { error: "بيانات الدخول غير صحيحة" },
        { status: 401 }
      );
    }

    const cfg = parseJsonObj(merchant.carrierConfigs);
    const rawEmail = merchant.email;
    const cleanEmail =
      rawEmail && !rawEmail.endsWith("@smart-radar.local") ? rawEmail : null;

    return NextResponse.json({
      ok: true,
      merchant: {
        id: merchant.id,
        storeSecret: merchant.storeSecret,
        storeName: merchant.storeName || "متجري",
        email: cleanEmail,
        phone: merchant.phone,
        subscriptionStatus: merchant.subscriptionStatus,
        planName: String(cfg.planName ?? "PRO"),
        trialEndsAt:
          typeof cfg.trialEndsAt === "string" ? cfg.trialEndsAt : null,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "تعذر تسجيل الدخول حالياً، حاول مرة أخرى",
      },
      { status: 500 }
    );
  }
}