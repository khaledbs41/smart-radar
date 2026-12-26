import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";


const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

type MerchantRow = {
  id: string;
  storeName: string | null;
  email: string | null;
  phone: string | null;
  storeSecret: string | null;
  subscriptionStatus: string | null;
  carrierConfigs: unknown;
  updatedAt: Date | string;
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
    req.headers.get("x-admin-key")?.trim() ||
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ||
    req.nextUrl.searchParams.get("adminKey")?.trim() ||
    ""
  );
}

function isAdminAuthorized(req: NextRequest): boolean {
  const expectedKeys = [
    process.env.ADMIN_SECRET_KEY?.trim(),
    process.env.ADMIN_SECRET?.trim(),
    process.env.SUBSCRIPTION_ADMIN_SECRET?.trim(),
  ].filter((v): v is string => Boolean(v));

  const provided = extractAdminKey(req);
  if (!expectedKeys.length) return provided.length > 0;
  return expectedKeys.includes(provided);
}

export async function GET(req: NextRequest) {
  await connection();
  try {
    if (!isAdminAuthorized(req)) {
      return NextResponse.json(
        { ok: false, error: "Ù…ÙØªØ§Ø­ Ø§Ù„Ø£Ø¯Ù…Ù† ØºÙŠØ± ØµØ­ÙŠØ­ Ø£Ùˆ Ù…ÙÙ‚ÙˆØ¯" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const query = toStr(req.nextUrl.searchParams.get("q")).toLowerCase();

    const merchants = await prisma.$queryRaw<MerchantRow[]>`
      SELECT
        "id",
        "storeName",
        "email",
        "phone",
        "storeSecret"::text AS "storeSecret",
        "subscriptionStatus"::text AS "subscriptionStatus",
        "carrierConfigs",
        "updatedAt"
      FROM "Merchant"
      ORDER BY "updatedAt" DESC
    `;

    const items = merchants
      .map((m) => {
        const cfg = asRecord(m.carrierConfigs);
        const proofRaw = asRecord(cfg.latestPaymentProof);
        const statusUpper = String(m.subscriptionStatus || "").toUpperCase();
        const proofStatusUpper = String(proofRaw.status || "").toUpperCase();

        const isPending =
          statusUpper === "PENDING_REVIEW" ||
          proofStatusUpper === "PENDING_REVIEW";

        if (!isPending) return null;

        const amountNum =
          typeof proofRaw.amountDzd === "number"
            ? proofRaw.amountDzd
            : Number(proofRaw.amountDzd);

        const updatedIso =
          m.updatedAt instanceof Date
            ? m.updatedAt.toISOString()
            : new Date(String(m.updatedAt || Date.now())).toISOString();

        const latestPaymentProof = {
          planId:
            toStr(proofRaw.planId) ||
            toStr(cfg.subscriptionPlanId) ||
            toStr(cfg.planId) ||
            null,
          amountDzd:
            Number.isFinite(amountNum) && amountNum > 0 ? amountNum : null,
          paymentMethod: toStr(proofRaw.paymentMethod) || "CCP",
          paymentReference:
            toStr(proofRaw.paymentReference) || "UPLOADED_RECEIPT",
          proofUrl: toStr(proofRaw.proofUrl) || null,
          proofFileName: toStr(proofRaw.proofFileName) || null,
          status: proofStatusUpper || "PENDING_REVIEW",
          submittedAt: toStr(proofRaw.submittedAt) || updatedIso,
        };

        return {
          id: m.id,
          merchantId: m.id,
          storeName: m.storeName,
          email: m.email,
          phone: m.phone,
          storeSecret: toStr(m.storeSecret) || null,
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
      { ok: false, error: "ØªØ¹Ø°Ø± Ø¬Ù„Ø¨ Ø§Ù„ÙˆØµÙˆÙ„ Ø§Ù„Ù…Ø¹Ù„Ù‚Ø©" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
