import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function toStr(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function extractAdminKey(req: NextRequest): string {
  return (
    req.headers.get("x-admin-secret")?.trim() ||
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ||
    req.nextUrl.searchParams.get("adminKey")?.trim() ||
    ""
  );
}

function isAdminAuthorized(req: NextRequest): boolean {
  const configured =
    process.env.ADMIN_SECRET?.trim() ||
    process.env.SUBSCRIPTION_ADMIN_SECRET?.trim() ||
    "";
  const provided = extractAdminKey(req);

  if (!configured) {
    return provided.length > 0;
  }
  return provided === configured;
}

export async function GET(req: NextRequest) {
  try {
    if (!isAdminAuthorized(req)) {
      return NextResponse.json(
        { ok: false, error: "مفتاح الأدمن غير صحيح أو مفقود" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const query = toStr(req.nextUrl.searchParams.get("q")).toLowerCase();

    const merchants = await prisma.merchant.findMany({
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        storeName: true,
        email: true,
        phone: true,
        storeSecret: true,
        subscriptionStatus: true,
        carrierConfigs: true,
        updatedAt: true,
      },
    });

    const items = merchants
      .map((m) => {
        const cfg = asRecord(m.carrierConfigs);
        const proofRaw = asRecord(cfg.latestPaymentProof);
        const statusUpper = String(m.subscriptionStatus || "").toUpperCase();
        const proofStatusUpper = String(proofRaw.status || "").toUpperCase();

        const isPending =
          statusUpper === "PENDING_REVIEW" || proofStatusUpper === "PENDING_REVIEW";

        if (!isPending) return null;

        const amountNum =
          typeof proofRaw.amountDzd === "number"
            ? proofRaw.amountDzd
            : Number(proofRaw.amountDzd);

        const latestPaymentProof = {
          planId: toStr(proofRaw.planId) || toStr(cfg.subscriptionPlanId) || null,
          amountDzd: Number.isFinite(amountNum) && amountNum > 0 ? amountNum : null,
          paymentMethod: toStr(proofRaw.paymentMethod) || "CCP",
          paymentReference:
            toStr(proofRaw.paymentReference) || "UPLOADED_RECEIPT",
          proofUrl: toStr(proofRaw.proofUrl) || null,
          proofFileName: toStr(proofRaw.proofFileName) || null,
          status: proofStatusUpper || "PENDING_REVIEW",
          submittedAt: toStr(proofRaw.submittedAt) || m.updatedAt.toISOString(),
        };

        return {
          id: m.id,
          merchantId: m.id,
          storeName: m.storeName,
          email: m.email,
          phone: m.phone,
          storeSecret: m.storeSecret,
          subscriptionStatus: m.subscriptionStatus,
          trialEndsAt: toStr(cfg.trialEndsAt) || null,
          subscriptionEndsAt: toStr(cfg.subscriptionEndsAt) || null,
          latestPaymentProof,
        };
      })
      .filter((item): item is NonNullable<typeof item> => {
        if (!item) return false;
        if (!query) return true;
        const haystack = [
          item.id,
          item.storeName,
          item.email,
          item.phone,
          item.storeSecret,
          item.latestPaymentProof.paymentReference,
          item.latestPaymentProof.planId,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(query);
      });

    return NextResponse.json(
      {
        ok: true,
        count: items.length,
        merchants: items,
        items,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("GET /api/admin/subscription/pending error:", err);
    return NextResponse.json(
      { ok: false, error: "تعذر جلب الوصول المعلقة" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}