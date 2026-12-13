import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  hashSecretValue,
  normalizeIdentifier,
  verifySecretValue,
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
    const identifierRaw = String(body.identifier ?? "").trim();
    const code = String(body.code ?? "").trim();
    const newPassword = String(body.newPassword ?? "");

    if (!identifierRaw || !code || newPassword.length < 6) {
      return NextResponse.json(
        {
          error:
            "أدخل المعرّف ورمز الاستعادة وكلمة السر الجديدة (6 أحرف فأكثر)",
        },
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
        { error: "رمز الاستعادة غير صحيح أو منتهي الصلاحية" },
        { status: 400 }
      );
    }

    const currentSettings = parseSettings(
      merchant.settingsJson ?? merchant.settings_json
    );
    const storedHash =
      typeof merchant.resetTokenHash === "string"
        ? merchant.resetTokenHash
        : typeof currentSettings.resetTokenHash === "string"
          ? currentSettings.resetTokenHash
          : "";
    const expiresRaw =
      merchant.resetExpiresAt ?? currentSettings.resetExpiresAt ?? null;
    const expiresTime = expiresRaw ? new Date(String(expiresRaw)).getTime() : 0;

    if (
      !expiresTime ||
      expiresTime < Date.now() ||
      !verifySecretValue(code, storedHash)
    ) {
      return NextResponse.json(
        { error: "رمز الاستعادة غير صحيح أو منتهي الصلاحية" },
        { status: 400 }
      );
    }

    const nextSettings = {
      ...currentSettings,
      passwordHash: hashSecretValue(newPassword),
      resetTokenHash: null,
      resetExpiresAt: null,
    };

    await prisma.merchant.update({
      where: { id: merchant.id },
      data: {
        settingsJson: JSON.stringify(nextSettings),
      } as never,
    });

    return NextResponse.json({
      ok: true,
      message: "تم تحديث كلمة السر بنجاح، يمكنك الآن تسجيل الدخول",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Reset password error" },
      { status: 500 }
    );
  }
}