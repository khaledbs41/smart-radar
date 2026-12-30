import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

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
    const storeSecret = String(
      body.storeSecret ?? req.headers.get("x-store-secret") ?? ""
    ).trim();
    const activationCode = String(body.activationCode ?? "").trim();
    const planName = String(body.planName ?? body.plan ?? "1M").trim() || "1M";

    if (!storeSecret) {
      return NextResponse.json(
        { error: "مفتاح المتجر مطلوب لإرسال طلب الاشتراك" },
        { status: 400 }
      );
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

    const merchant = await prisma.merchant.findFirst({
      where: {
        OR: [{ storeSecret }, { id: storeSecret }],
      },
    });

    if (!merchant) {
      return NextResponse.json(
        { error: "المتجر غير موجود" },
        { status: 404 }
      );
    }

    const currentCfg = parseJsonObj(merchant.carrierConfigs);
    const nextCfg = {
      ...currentCfg,
      pendingPlanId: planName,
      planName,
      activationRequestedAt: new Date().toISOString(),
    };

    const currentStatus = String(merchant.subscriptionStatus || "").toUpperCase();
    const nextStatus = currentStatus === "ACTIVE" ? "ACTIVE" : "PENDING_REVIEW";

    const updated = await prisma.merchant.update({
      where: { id: merchant.id },
      data: {
        subscriptionStatus: nextStatus,
        carrierConfigs: nextCfg as never,
      } as never,
    });

    const rawEmail = updated.email;
    const cleanEmail =
      rawEmail && !rawEmail.endsWith("@smart-radar.local") ? rawEmail : null;

    return NextResponse.json({
      ok: true,
      requiresAdminApproval: nextStatus !== "ACTIVE",
      merchant: {
        id: updated.id,
        storeSecret: updated.storeSecret,
        storeName: updated.storeName || "متجري",
        email: cleanEmail,
        phone: updated.phone,
        subscriptionStatus: updated.subscriptionStatus,
        planName,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "تعذر إرسال طلب الاشتراك حالياً، حاول مرة أخرى",
      },
      { status: 500 }
    );
  }
}