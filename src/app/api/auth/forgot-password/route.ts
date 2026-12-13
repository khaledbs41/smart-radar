import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  generateResetCode,
  hashSecretValue,
  normalizeIdentifier,
} from "@/lib/auth-helpers";

type MerchantRow = Record<string, unknown>;

function parseSettings(raw: unknown): Record<string, unknown> {
  if (typeof raw !== "string" || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const identifierRaw = String(
      body.identifier ?? body.email ?? body.phone ?? ""
    ).trim();

    if (!identifierRaw) {
      return NextResponse.json(
        { error: "أدخل البريد الإلكتروني أو رقم الهاتف لاستعادة كلمة السر" },
        { status: 400 }
      );
    }

    const isEmail = identifierRaw.includes("@");
    const normId = normalizeIdentifier(identifierRaw);
    const lookupEmail = isEmail ? normId : `${normId}@smart-radar.local`;

    const merchant = (await prisma.merchant.findFirst({
      where: isEmail
        ? { email: normId }
        : { OR: [{ phone: normId }, { email: lookupEmail }] },
    })) as unknown as MerchantRow | null;

    if (!merchant || typeof merchant.id !== "string") {
      return NextResponse.json(
        { error: "لم يتم العثور على حساب بهذا البريد أو الرقم" },
        { status: 404 }
      );
    }

    const resetCode = generateResetCode();
    const expiresAtIso = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const currentSettings = parseSettings(
      merchant.settingsJson ?? merchant.settings_json
    );

    const nextSettings = {
      ...currentSettings,
      resetTokenHash: hashSecretValue(resetCode),
      resetExpiresAt: expiresAtIso,
    };

    await prisma.merchant.update({
      where: { id: merchant.id },
      data: {
        settingsJson: JSON.stringify(nextSettings),
      } as never,
    });

    return NextResponse.json({
      ok: true,
      message: "تم إنشاء رمز الاستعادة (صالح لمدة 15 دقيقة)",
      devResetCode: resetCode,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Forgot password error" },
      { status: 500 }
    );
  }
}