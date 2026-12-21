import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_PLATFORM_SETTINGS,
  evaluateMerchantSubscription,
  getPlanById,
  type PlatformPricingSettings,
  type SubscriptionPlanId,
} from "@/lib/subscription";

const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const MAX_INLINE_PROOF_BYTES = Math.floor(1.5 * 1024 * 1024);
const ALLOWED_MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function toStr(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function toPrice(value: unknown, fallback: number): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : fallback;
}

function toSafeJson<T>(value: T, fallback: T): T {
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return fallback;
  }
}

function resolvePlatformSettings(carrierConfigs: unknown): PlatformPricingSettings {
  const root = asRecord(carrierConfigs);
  const saved = asRecord(root.platformPricing ?? root.subscriptionPricing ?? root);
  const plansRaw = asRecord(saved.plans);

  return {
    plans: {
      "1M": toPrice(plansRaw["1M"] ?? plansRaw.monthly30, DEFAULT_PLATFORM_SETTINGS.plans["1M"]),
      "3M": toPrice(plansRaw["3M"] ?? plansRaw.quarterly90, DEFAULT_PLATFORM_SETTINGS.plans["3M"]),
      "6M": toPrice(plansRaw["6M"] ?? plansRaw.semiAnnual180, DEFAULT_PLATFORM_SETTINGS.plans["6M"]),
      "1Y": toPrice(plansRaw["1Y"] ?? plansRaw.annual365, DEFAULT_PLATFORM_SETTINGS.plans["1Y"]),
    },
    ccpAccount: toStr(saved.ccpAccount, DEFAULT_PLATFORM_SETTINGS.ccpAccount),
    ripNumber: toStr(saved.ripNumber ?? saved.rip, DEFAULT_PLATFORM_SETTINGS.ripNumber),
    ccpName: toStr(saved.ccpName ?? saved.accountHolder, DEFAULT_PLATFORM_SETTINGS.ccpName),
  };
}

async function parsePayload(req: NextRequest): Promise<{
  fields: Record<string, unknown>;
  file: File | null;
}> {
  const contentType = req.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData().catch(() => null);
    if (!formData) return { fields: {}, file: null };

    const fields: Record<string, unknown> = {};
    let file: File | null = null;

    for (const [key, val] of formData.entries()) {
      if (val instanceof File) {
        if (val.size > 0 && (key === "file" || key === "proof" || key === "receipt")) {
          file = val;
        }
      } else {
        fields[key] = val;
      }
    }
    return { fields, file };
  }

  const rawBody = await req.json().catch(() => null);
  if (!rawBody || typeof rawBody !== "object") {
    return { fields: {}, file: null };
  }
  return { fields: rawBody as Record<string, unknown>, file: null };
}

async function findTargetMerchant(req: NextRequest, body: Record<string, unknown>) {
  const merchantId = toStr(body.merchantId) || toStr(req.nextUrl.searchParams.get("merchantId"));
  const storeSecret =
    toStr(body.storeSecret) ||
    toStr(req.headers.get("x-store-secret")) ||
    toStr(req.nextUrl.searchParams.get("storeSecret"));
  const email = toStr(body.email) || toStr(req.nextUrl.searchParams.get("email"));
  const phone = toStr(body.phone) || toStr(req.nextUrl.searchParams.get("phone"));

  const selectFields = {
    id: true,
    storeName: true,
    email: true,
    phone: true,
    subscriptionStatus: true,
    carrierConfigs: true,
  };

  if (merchantId) {
    return prisma.merchant.findUnique({ where: { id: merchantId }, select: selectFields });
  }
  if (storeSecret) {
    return prisma.merchant.findFirst({ where: { storeSecret }, select: selectFields });
  }
  if (email) {
    return prisma.merchant.findUnique({ where: { email }, select: selectFields });
  }
  if (phone) {
    return prisma.merchant.findFirst({ where: { phone }, select: selectFields });
  }
  return null;
}

async function saveProofFileIfPresent(merchantId: string, file: File | null) {
  if (!file) {
    return { proofUrl: null as string | null, proofFileName: null as string | null };
  }

  const ext = ALLOWED_MIME_EXT[file.type];
  if (!ext) {
    throw new Error("صيغة الملف غير مدعومة. يُسمح بـ JPG أو PNG أو WEBP أو PDF.");
  }
  if (file.size > MAX_PROOF_BYTES) {
    throw new Error("حجم ملف الوصل يتجاوز الحد المسموح (5MB).");
  }

  const safeName = `${merchantId}-${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  try {
    const dirPath = path.join(process.cwd(), "public", "uploads", "proofs");
    await mkdir(dirPath, { recursive: true });
    await writeFile(path.join(dirPath, safeName), buffer);

    return {
      proofUrl: `/uploads/proofs/${safeName}`,
      proofFileName: file.name || safeName,
    };
  } catch {
    if (buffer.byteLength <= MAX_INLINE_PROOF_BYTES) {
      const base64 = buffer.toString("base64");
      return {
        proofUrl: `data:${file.type};base64,${base64}`,
        proofFileName: file.name || safeName,
      };
    }

    return {
      proofUrl: null as string | null,
      proofFileName: file.name || safeName,
    };
  }
}

export async function POST(req: NextRequest) {
  try {
    const { fields, file } = await parsePayload(req);
    if (!Object.keys(fields).length && !file) {
      return NextResponse.json(
        { error: "صيغة البيانات المرسلة غير صالحة." },
        { status: 400 }
      );
    }

    const merchant = await findTargetMerchant(req, fields);
    if (!merchant) {
      return NextResponse.json(
        { error: "لم يتم العثور على سجل التاجر أو مفتاح المتجر غير صحيح." },
        { status: 404 }
      );
    }

    const rawPlanId = toStr(fields.planId).toUpperCase() as SubscriptionPlanId;
    const settings = resolvePlatformSettings(merchant.carrierConfigs);
    const selectedPlan = getPlanById(rawPlanId, settings.plans);
    if (!selectedPlan) {
      return NextResponse.json(
        { error: "الباقة المختارة غير صالحة. اختر 1M أو 3M أو 6M أو 1Y." },
        { status: 400 }
      );
    }

    const paymentMethod = toStr(fields.paymentMethod).toUpperCase() || "CCP";
    const paymentReference = toStr(
      fields.paymentReference ??
        fields.reference ??
        fields.receiptNumber ??
        fields.transactionId
    );
    const senderName = toStr(fields.senderName);
    const notes = toStr(fields.notes);

    if (!paymentReference && !file) {
      return NextResponse.json(
        { error: "يرجى إدخال رقم العملية أو إرفاق صورة الوصل." },
        { status: 400 }
      );
    }

    let uploaded = { proofUrl: null as string | null, proofFileName: null as string | null };
    try {
      uploaded = await saveProofFileIfPresent(merchant.id, file);
    } catch (fileErr) {
      const msg = fileErr instanceof Error ? fileErr.message : "تعذر حفظ ملف الوصل.";
      if (msg.includes("صيغة الملف") || msg.includes("يتجاوز الحد")) {
        return NextResponse.json({ error: msg }, { status: 400 });
      }
      console.warn("Proof file storage fallback:", fileErr);
    }

    const nowIso = new Date().toISOString();
    const rootConfigs = toSafeJson(asRecord(merchant.carrierConfigs), {});
    const prevHistory = Array.isArray(rootConfigs.paymentProofHistory)
      ? rootConfigs.paymentProofHistory
      : [];

    const paymentProof = {
      id: randomUUID(),
      planId: selectedPlan.id,
      planLabel: selectedPlan.label,
      durationDays: selectedPlan.durationDays,
      amountDzd: selectedPlan.priceDzd,
      paymentMethod,
      paymentReference: paymentReference || uploaded.proofFileName || "UPLOADED_RECEIPT",
      senderName: senderName || null,
      notes: notes || null,
      proofUrl: uploaded.proofUrl ?? (toStr(fields.proofUrl) || null),
      proofFileName: uploaded.proofFileName,
      submittedAt: nowIso,
      status: "PENDING_REVIEW",
    };

    const nextCarrierConfigs = toSafeJson(
      {
        ...rootConfigs,
        pendingPlanId: selectedPlan.id,
        receiptSubmittedAt: nowIso,
        latestPaymentProof: paymentProof,
        paymentProofHistory: [paymentProof, ...prevHistory].slice(0, 20),
      },
      {}
    );

    const updated = await prisma.merchant.update({
      where: { id: merchant.id },
      data: {
        subscriptionStatus: "PENDING_REVIEW",
        carrierConfigs: nextCarrierConfigs as object,
      },
      select: {
        id: true,
        subscriptionStatus: true,
        carrierConfigs: true,
      },
    });

    const evaluation = evaluateMerchantSubscription({
      subscriptionStatus: updated.subscriptionStatus,
      carrierConfigs: updated.carrierConfigs,
    });

    return NextResponse.json({
      ok: true,
      message: "تم رفع إثبات الدفع بنجاح وهو الآن قيد المراجعة.",
      subscription: evaluation,
      paymentProof,
    });
  } catch (err) {
    console.error("POST /api/subscription/proof error:", err);
    const detail = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      {
        error: "حدث خطأ أثناء حفظ إثبات الدفع.",
        ...(process.env.NODE_ENV !== "production" ? { detail } : {}),
      },
      { status: 500 }
    );
  }
}