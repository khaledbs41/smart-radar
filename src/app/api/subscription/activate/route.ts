import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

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
    const storeSecret = String(
      body.storeSecret ?? req.headers.get("x-store-secret") ?? ""
    ).trim();
    const activationCode = String(body.activationCode ?? "").trim();

    if (!storeSecret) {
      return NextResponse.json({ error: "storeSecret مطلوب" }, { status: 400 });
    }

    const expectedActivationCode = (
      process.env.SUBSCRIPTION_ACTIVATION_CODE || ""
    ).trim();
    if (expectedActivationCode && activationCode !== expectedActivationCode) {
      return NextResponse.json(
        { error: "رمز التفعيل غير صحيح" },
        { status: 403 }
      );
    }

    const merchants = (await prisma.merchant.findMany()) as unknown as MerchantRow[];
    const merchant = merchants.find((m) => {
      const s = parseSettings(m.settingsJson ?? m.settings_json);
      return (
        String(m.id ?? "") === storeSecret ||
        String(m.storeSecret ?? "") === storeSecret ||
        String(s.storeSecret ?? "") === storeSecret
      );
    });

    if (!merchant || typeof merchant.id !== "string") {
      return NextResponse.json({ error: "المتجر غير موجود" }, { status: 404 });
    }

    const currentSettings = parseSettings(
      merchant.settingsJson ?? merchant.settings_json
    );
    const nextSettings = {
      ...currentSettings,
      storeSecret:
        typeof currentSettings.storeSecret === "string" && currentSettings.storeSecret
          ? currentSettings.storeSecret
          : storeSecret,
      subscriptionStatus: "ACTIVE",
    };

    await prisma.merchant.update({
      where: { id: merchant.id },
      data: {
        settingsJson: JSON.stringify(nextSettings),
      } as never,
    });

    const rawEmail = typeof merchant.email === "string" ? merchant.email : null;
    const cleanEmail =
      rawEmail && !rawEmail.endsWith("@smart-radar.local") ? rawEmail : null;

    return NextResponse.json({
      ok: true,
      merchant: {
        id: merchant.id,
        storeSecret: String(nextSettings.storeSecret),
        storeName:
          typeof merchant.storeName === "string" && merchant.storeName
            ? merchant.storeName
            : "متجري",
        email: cleanEmail,
        phone: typeof merchant.phone === "string" ? merchant.phone : null,
        subscriptionStatus: "ACTIVE",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Subscription activation error",
      },
      { status: 500 }
    );
  }
}