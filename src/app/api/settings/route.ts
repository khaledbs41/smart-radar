import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function resolveStoreSecret(req: NextRequest, body?: Record<string, unknown>): string {
  const headerSecret = req.headers.get("x-store-secret")?.trim();
  const bodySecret =
    typeof body?.storeSecret === "string" ? body.storeSecret.trim() : "";
  const querySecret = req.nextUrl.searchParams.get("storeSecret")?.trim() || "";
  return headerSecret || bodySecret || querySecret || "";
}

function isValidSecret(secret: string): boolean {
  return typeof secret === "string" && secret.trim().length >= 6;
}

export async function GET(req: NextRequest) {
  try {
    const storeSecret = resolveStoreSecret(req);
    if (!isValidSecret(storeSecret)) {
      return NextResponse.json(
        { error: "Invalid or missing store secret" },
        { status: 401 }
      );
    }

    const merchant = await prisma.merchant.findFirst({
      where: {
        OR: [{ id: storeSecret }, { storeSecret } as never],
      },
    });

    if (!merchant) {
      return NextResponse.json({
        merchantId: storeSecret,
        settings: {
          storeName: "",
          phone: "",
          email: "",
          whatsappPhoneNumberId: "",
          whatsappAccessToken: "",
          whatsappTemplateName: "",
          returnShippingFeeDzd: 0,
        },
      });
    }

    const rec = merchant as unknown as Record<string, unknown>;
    return NextResponse.json({
      merchantId: merchant.id,
      settings: {
        storeName: String(rec.storeName ?? ""),
        phone: String(rec.phone ?? ""),
        email: String(rec.email ?? ""),
        whatsappPhoneNumberId: String(rec.whatsappPhoneNumberId ?? ""),
        whatsappAccessToken: String(rec.whatsappAccessToken ?? ""),
        whatsappTemplateName: String(rec.whatsappTemplateName ?? ""),
        returnShippingFeeDzd: Number(rec.returnShippingFeeDzd ?? 0) || 0,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load settings" },
      { status: 500 }
    );
  }
}

async function saveSettings(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const storeSecret = resolveStoreSecret(req, body);
    if (!isValidSecret(storeSecret)) {
      return NextResponse.json(
        { error: "Invalid or missing store secret" },
        { status: 401 }
      );
    }

    const existing = await prisma.merchant.findFirst({
      where: {
        OR: [{ id: storeSecret }, { storeSecret } as never],
      },
    });

    const cur = (existing ?? {}) as unknown as Record<string, unknown>;
    const storeName =
      typeof body.storeName === "string" && body.storeName.trim()
        ? body.storeName.trim()
        : String(cur.storeName || "متجر الرادار الذكي");

    const email =
      typeof body.email === "string" && body.email.trim()
        ? body.email.trim()
        : String(
            cur.email ||
              `${storeSecret.replace(/[^a-zA-Z0-9_-]/g, "_")}@smartradar.dz`
          );

    const payload: Record<string, unknown> = {
      storeName,
      email,
    };

    if (typeof body.phone === "string") payload.phone = body.phone.trim();
    if (typeof body.whatsappPhoneNumberId === "string") {
      payload.whatsappPhoneNumberId = body.whatsappPhoneNumberId.trim();
    }
    if (typeof body.whatsappAccessToken === "string") {
      payload.whatsappAccessToken = body.whatsappAccessToken.trim();
    }
    if (typeof body.whatsappTemplateName === "string") {
      payload.whatsappTemplateName = body.whatsappTemplateName.trim();
    }
    if (body.returnShippingFeeDzd !== undefined) {
      const fee = Number(body.returnShippingFeeDzd);
      if (!Number.isNaN(fee)) {
        payload.returnShippingFeeDzd = Math.max(0, Math.trunc(fee));
      }
    }

    const saved = existing
      ? await prisma.merchant.update({
          where: { id: existing.id },
          data: payload as never,
        })
      : await prisma.merchant.create({
          data: {
            id: storeSecret,
            planName: "STARTER",
            ...payload,
          } as never,
        });

    const rec = saved as unknown as Record<string, unknown>;
    return NextResponse.json({
      merchantId: saved.id,
      settings: {
        storeName: String(rec.storeName ?? ""),
        phone: String(rec.phone ?? ""),
        email: String(rec.email ?? ""),
        whatsappPhoneNumberId: String(rec.whatsappPhoneNumberId ?? ""),
        whatsappAccessToken: String(rec.whatsappAccessToken ?? ""),
        whatsappTemplateName: String(rec.whatsappTemplateName ?? ""),
        returnShippingFeeDzd: Number(rec.returnShippingFeeDzd ?? 0) || 0,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save settings" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  return saveSettings(req);
}

export async function PUT(req: NextRequest) {
  return saveSettings(req);
}