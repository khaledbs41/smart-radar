import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function resolveStoreSecret(
  req: NextRequest,
  body?: Record<string, unknown>
): string {
  const headerSecret = req.headers.get("x-store-secret")?.trim();
  const bodySecret =
    typeof body?.storeSecret === "string" ? body.storeSecret.trim() : "";
  const querySecret = req.nextUrl.searchParams.get("storeSecret")?.trim() || "";
  return headerSecret || bodySecret || querySecret || "";
}

function isValidSecret(secret: string): boolean {
  return typeof secret === "string" && secret.trim().length >= 6;
}

function parseExtraSettings(rawJson: unknown): Record<string, unknown> {
  if (typeof rawJson !== "string" || !rawJson.trim()) {
    return {};
  }
  try {
    const parsed = JSON.parse(rawJson);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function extractBlacklist(extra: Record<string, unknown>): unknown[] {
  if (Array.isArray(extra.blacklist)) {
    return extra.blacklist;
  }
  if (Array.isArray(extra.blockedPhones)) {
    return extra.blockedPhones;
  }
  return [];
}

function buildSettingsResponse(merchantId: string, rec: Record<string, unknown>) {
  const extra = parseExtraSettings(rec.settingsJson);
  const returnShipFeeDzd =
    typeof extra.returnShipFeeDzd === "number"
      ? extra.returnShipFeeDzd
      : Number(extra.returnShipFeeDzd ?? 0) || 0;

  return {
    merchantId,
    settings: {
      storeName: String(rec.storeName ?? ""),
      phone: String(rec.phone ?? ""),
      email: String(rec.email ?? ""),
      planName: String(rec.planName ?? "STARTER"),
      whatsappEnabled: Boolean(rec.whatsappEnabled ?? false),
      whatsappPhoneId: String(rec.whatsappPhoneId ?? ""),
      whatsappAccessToken: String(rec.whatsappAccessToken ?? ""),
      whatsappTemplate: String(rec.whatsappTemplate ?? ""),
      returnShipFeeDzd,
      carrierConfigs: Array.isArray(extra.carrierConfigs)
        ? extra.carrierConfigs
        : [],
      blacklist: extractBlacklist(extra),
      settingsJson: String(rec.settingsJson ?? ""),
    },
  };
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
      where: { id: storeSecret },
    });

    if (!merchant) {
      return NextResponse.json(
        buildSettingsResponse(storeSecret, { planName: "STARTER" })
      );
    }

    return NextResponse.json(
      buildSettingsResponse(
        merchant.id,
        merchant as unknown as Record<string, unknown>
      )
    );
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
      where: { id: storeSecret },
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

    if (typeof body.phone === "string") {
      payload.phone = body.phone.trim() || null;
    }
    if (typeof body.planName === "string" && body.planName.trim()) {
      payload.planName = body.planName.trim();
    }
    if (typeof body.whatsappEnabled === "boolean") {
      payload.whatsappEnabled = body.whatsappEnabled;
    }
    if (typeof body.whatsappPhoneId === "string") {
      payload.whatsappPhoneId = body.whatsappPhoneId.trim() || null;
    }
    if (typeof body.whatsappAccessToken === "string") {
      payload.whatsappAccessToken = body.whatsappAccessToken.trim() || null;
    }
    if (typeof body.whatsappTemplate === "string") {
      payload.whatsappTemplate = body.whatsappTemplate.trim() || null;
    }

    const currentExtra = parseExtraSettings(cur.settingsJson);
    const nextExtra: Record<string, unknown> = { ...currentExtra };
    let shouldUpdateSettingsJson = false;

    if (body.returnShipFeeDzd !== undefined) {
      const fee = Number(body.returnShipFeeDzd);
      if (!Number.isNaN(fee)) {
        nextExtra.returnShipFeeDzd = Math.max(0, Math.trunc(fee));
        shouldUpdateSettingsJson = true;
      }
    }
    if (Array.isArray(body.carrierConfigs)) {
      nextExtra.carrierConfigs = body.carrierConfigs;
      shouldUpdateSettingsJson = true;
    }
    if (Array.isArray(body.blacklist)) {
      nextExtra.blacklist = body.blacklist;
      shouldUpdateSettingsJson = true;
    }

    if (typeof body.settingsJson === "string" && body.settingsJson.trim()) {
      const parsedBodyJson = parseExtraSettings(body.settingsJson);
      const mergedExtra: Record<string, unknown> = {
        ...nextExtra,
        ...parsedBodyJson,
      };
      if (Array.isArray(body.blacklist)) {
        mergedExtra.blacklist = body.blacklist;
      }
      payload.settingsJson = JSON.stringify(mergedExtra);
    } else if (typeof body.settingsJson === "string") {
      payload.settingsJson = null;
    } else if (shouldUpdateSettingsJson) {
      payload.settingsJson = JSON.stringify(nextExtra);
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

    return NextResponse.json(
      buildSettingsResponse(
        saved.id,
        saved as unknown as Record<string, unknown>
      )
    );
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

export async function PATCH(req: NextRequest) {
  return saveSettings(req);
}