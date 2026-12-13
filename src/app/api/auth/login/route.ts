import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizeIdentifier, verifySecretValue } from "@/lib/auth-helpers";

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
    const password = String(body.password ?? "");

    if (!identifierRaw || !password) {
      return NextResponse.json(
        { error: "البريد الإلكتروني أو رقم الهاتف وكلمة السر مطلوبان" },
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

    if (!merchant) {
      return NextResponse.json(
        { error: "بيانات الدخول غير صحيحة" },
        { status: 401 }
      );
    }

    const settings = parseSettings(merchant.settingsJson ?? merchant.settings_json);
    const storedHash =
      typeof merchant.passwordHash === "string"
        ? merchant.passwordHash
        : typeof settings.passwordHash === "string"
          ? settings.passwordHash
          : "";

    if (!verifySecretValue(password, storedHash)) {
      return NextResponse.json(
        { error: "بيانات الدخول غير صحيحة" },
        { status: 401 }
      );
    }

    const id = String(merchant.id ?? "");
    const storeSecret =
      typeof merchant.storeSecret === "string" && merchant.storeSecret
        ? merchant.storeSecret
        : typeof settings.storeSecret === "string" && settings.storeSecret
          ? settings.storeSecret
          : id;

    const subscriptionStatus =
      typeof merchant.subscriptionStatus === "string" && merchant.subscriptionStatus
        ? merchant.subscriptionStatus
        : typeof settings.subscriptionStatus === "string" && settings.subscriptionStatus
          ? settings.subscriptionStatus
          : "ACTIVE";

    const rawEmail = typeof merchant.email === "string" ? merchant.email : null;
    const cleanEmail =
      rawEmail && !rawEmail.endsWith("@smart-radar.local") ? rawEmail : null;

    return NextResponse.json({
      ok: true,
      merchant: {
        id,
        storeSecret,
        storeName:
          typeof merchant.storeName === "string" && merchant.storeName
            ? merchant.storeName
            : "متجري",
        email: cleanEmail,
        phone: typeof merchant.phone === "string" ? merchant.phone : null,
        subscriptionStatus,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Login error" },
      { status: 500 }
    );
  }
}