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

function parseJsonObject(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

function extractBlacklist(
  recBlacklist: unknown,
  extra: Record<string, unknown>
): string[] {
  if (Array.isArray(recBlacklist)) {
    return recBlacklist.map((item) => String(item));
  }
  if (Array.isArray(extra.blacklist)) {
    return extra.blacklist.map((item) => String(item));
  }
  if (Array.isArray(extra.blockedPhones)) {
    return extra.blockedPhones.map((item) => String(item));
  }
  return [];
}

function buildSettingsResponse(merchantId: string, rec: Record<string, unknown>) {
  const extra = parseJsonObject(rec.carrierConfigs);
  const nestedSettings = parseJsonObject(extra.settingsJson);
  const merged = { ...nestedSettings, ...extra };

  const returnShipFeeDzd =
    typeof rec.returnShipFeeDzd === "number"
      ? rec.returnShipFeeDzd
      : Number(rec.returnShipFeeDzd ?? merged.returnShipFeeDzd ?? 0) || 0;

  const blacklist = extractBlacklist(rec.blacklist, merged);
  const carrierConfigsList = Array.isArray(merged.carrierConfigsList)
    ? merged.carrierConfigsList
    : Array.isArray(merged.carrierConfigs)
      ? merged.carrierConfigs
      : [];

  const settingsObj = {
    storeName: String(rec.storeName ?? ""),
    phone: String(rec.phone ?? ""),
    email: String(rec.email ?? ""),
    planName: String(merged.planName ?? "STARTER"),
    whatsappEnabled: Boolean(merged.whatsappEnabled ?? false),
    whatsappPhoneId: String(merged.whatsappPhoneId ?? ""),
    whatsappAccessToken: String(merged.whatsappAccessToken ?? ""),
    whatsappTemplate: String(merged.whatsappTemplate ?? ""),
    returnShipFeeDzd,
    carrierConfigs: carrierConfigsList,
    blacklist,
    settingsJson:
      typeof merged.settingsJson === "string"
        ? merged.settingsJson
        : JSON.stringify({
            returnShipFeeDzd,
            carrierConfigs: carrierConfigsList,
            blacklist,
          }),
  };

  return {
    merchantId,
    settings: settingsObj,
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
      where: {
        OR: [{ id: storeSecret }, { storeSecret }],
      },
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
      where: {
        OR: [{ id: storeSecret }, { storeSecret }],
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

    const currentConfigs = parseJsonObject(cur.carrierConfigs);
    const nextConfigs: Record<string, unknown> = { ...currentConfigs };

    if (typeof body.planName === "string" && body.planName.trim()) {
      nextConfigs.planName = body.planName.trim();
    } else if (!nextConfigs.planName) {
      nextConfigs.planName = "STARTER";
    }

    if (typeof body.whatsappEnabled === "boolean") {
      nextConfigs.whatsappEnabled = body.whatsappEnabled;
    }
    if (typeof body.whatsappPhoneId === "string") {
      nextConfigs.whatsappPhoneId = body.whatsappPhoneId.trim();
    }
    if (typeof body.whatsappAccessToken === "string") {
      nextConfigs.whatsappAccessToken = body.whatsappAccessToken.trim();
    }
    if (typeof body.whatsappTemplate === "string") {
      nextConfigs.whatsappTemplate = body.whatsappTemplate.trim();
    }

    let returnShipFeeDzd =
      typeof cur.returnShipFeeDzd === "number"
        ? cur.returnShipFeeDzd
        : Number(cur.returnShipFeeDzd ?? nextConfigs.returnShipFeeDzd ?? 0) || 0;

    if (body.returnShipFeeDzd !== undefined) {
      const fee = Number(body.returnShipFeeDzd);
      if (!Number.isNaN(fee)) {
        returnShipFeeDzd = Math.max(0, Math.trunc(fee));
      }
    }

    let blacklist = extractBlacklist(cur.blacklist, nextConfigs);
    if (Array.isArray(body.blacklist)) {
      blacklist = body.blacklist.map((item) => String(item));
    }

    if (Array.isArray(body.carrierConfigs)) {
      nextConfigs.carrierConfigsList = body.carrierConfigs;
    }

    if (typeof body.settingsJson === "string" && body.settingsJson.trim()) {
      const parsedBodyJson = parseJsonObject(body.settingsJson);
      Object.assign(nextConfigs, parsedBodyJson);
      if (parsedBodyJson.returnShipFeeDzd !== undefined) {
        const parsedFee = Number(parsedBodyJson.returnShipFeeDzd);
        if (!Number.isNaN(parsedFee)) {
          returnShipFeeDzd = Math.max(0, Math.trunc(parsedFee));
        }
      }
      if (Array.isArray(parsedBodyJson.blacklist) && !Array.isArray(body.blacklist)) {
        blacklist = parsedBodyJson.blacklist.map((item) => String(item));
      }
      nextConfigs.settingsJson = body.settingsJson.trim();
    }

    nextConfigs.returnShipFeeDzd = returnShipFeeDzd;
    nextConfigs.blacklist = blacklist;

    const dataPayload: Record<string, unknown> = {
      storeName,
      email,
      returnShipFeeDzd,
      blacklist,
      carrierConfigs: nextConfigs,
    };

    if (typeof body.phone === "string") {
      dataPayload.phone = body.phone.trim() || null;
    }

    const saved = existing
      ? await prisma.merchant.update({
          where: { id: existing.id },
          data: dataPayload as never,
        })
      : await prisma.merchant.create({
          data: {
            id: storeSecret,
            storeSecret,
            ...dataPayload,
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