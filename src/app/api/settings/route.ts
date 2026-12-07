import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

type CarrierConfig = {
name: string;
active: boolean;
defaultFeeDzd: number;
};

type MerchantSettings = {
merchantId: string;
carrierConfigs: CarrierConfig[];
returnShipFeeDzd: number;
blacklist: string[];
updatedAt: string;
};

function resolveMerchantId(req: NextRequest, body?: Record<string, unknown>): string {
const headerSecret = req.headers.get("x-store-secret")?.trim();
const bodySecret = typeof body?.storeSecret === "string" ? body.storeSecret.trim() : "";
const querySecret = req.nextUrl.searchParams.get("storeSecret")?.trim() || "";
return headerSecret || bodySecret || querySecret || "";
}

function defaultSettings(merchantId: string): MerchantSettings {
return {
merchantId,
carrierConfigs: [
  { name: "Yalidine", active: true, defaultFeeDzd: 600 },
  { name: "ZR Express", active: true, defaultFeeDzd: 550 },
  { name: "Noest", active: false, defaultFeeDzd: 500 },
],
returnShipFeeDzd: 350,
blacklist: [],
updatedAt: new Date().toISOString(),
};
}

function parseSettings(raw: string | null | undefined, merchantId: string): MerchantSettings {
const fallback = defaultSettings(merchantId);
if (!raw) return fallback;
try {
const parsed = JSON.parse(raw) as Partial<MerchantSettings>;
return {
  merchantId,
  carrierConfigs: Array.isArray(parsed.carrierConfigs) ? parsed.carrierConfigs : fallback.carrierConfigs,
  returnShipFeeDzd: typeof parsed.returnShipFeeDzd === "number" && !Number.isNaN(parsed.returnShipFeeDzd) ? parsed.returnShipFeeDzd : fallback.returnShipFeeDzd,
  blacklist: Array.isArray(parsed.blacklist) ? parsed.blacklist : fallback.blacklist,
  updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : fallback.updatedAt,
};
} catch {
return fallback;
}
}

export async function GET(req: NextRequest) {
try {
const merchantId = resolveMerchantId(req);
if (merchantId.trim().length < 6) {
  return NextResponse.json({ error: "Invalid store secret" }, { status: 401 });
}
const rows = await prisma.$queryRaw<Array<{ settingsJson: string | null }>>`
  SELECT "settingsJson" FROM "Merchant" WHERE "id" = ${merchantId} LIMIT 1
`;
const settings = parseSettings(rows[0]?.settingsJson, merchantId);
return NextResponse.json({ merchantId, settings });
} catch (err) {
return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to load settings" }, { status: 500 });
}
}

async function saveSettings(req: NextRequest) {
try {
const body = (await req.json()) as Record<string, unknown>;
const merchantId = resolveMerchantId(req, body);
if (merchantId.trim().length < 6) {
  return NextResponse.json({ error: "Invalid store secret" }, { status: 401 });
}

const rows = await prisma.$queryRaw<Array<{ id: string; settingsJson: string | null }>>`
  SELECT "id", "settingsJson" FROM "Merchant" WHERE "id" = ${merchantId} LIMIT 1
`;
const existing = rows[0] || null;
const cur = parseSettings(existing?.settingsJson, merchantId);

const nextCarrierConfigs: CarrierConfig[] = Array.isArray(body.carrierConfigs)
  ? body.carrierConfigs.map((item) => {
      const row = (item || {}) as Record<string, unknown>;
      return {
        name: String(row.name || "Carrier").trim() || "Carrier",
        active: Boolean(row.active),
        defaultFeeDzd: typeof row.defaultFeeDzd === "number" && !Number.isNaN(row.defaultFeeDzd) ? Math.max(0, row.defaultFeeDzd) : 500,
      };
    })
  : cur.carrierConfigs;

const nextFee = typeof body.returnShipFeeDzd === "number" && !Number.isNaN(body.returnShipFeeDzd) ? Math.max(0, body.returnShipFeeDzd) : cur.returnShipFeeDzd;
const nextBlacklist = Array.isArray(body.blacklist) ? body.blacklist.map((x) => String(x || "").replace(/\D/g, "")).filter(Boolean) : cur.blacklist;

const updated: MerchantSettings = {
  merchantId,
  carrierConfigs: nextCarrierConfigs,
  returnShipFeeDzd: nextFee,
  blacklist: Array.from(new Set(nextBlacklist)),
  updatedAt: new Date().toISOString(),
};

const jsonStr = JSON.stringify(updated);
const safeSlug = merchantId.replace(/[^a-zA-Z0-9_-]/g, "_");
const email = safeSlug + "@smartradar.dz";
const now = new Date();

if (existing) {
  await prisma.$executeRaw`
    UPDATE "Merchant"
    SET "settingsJson" = ${jsonStr}, "updatedAt" = ${now}
    WHERE "id" = ${merchantId}
  `;
} else {
  await prisma.$executeRaw`
    INSERT INTO "Merchant" ("id", "storeName", "email", "planName", "settingsJson", "createdAt", "updatedAt")
    VALUES (${merchantId}, ${safeSlug}, ${email}, 'STARTER', ${jsonStr}, ${now}, ${now})
  `;
}

return NextResponse.json({ merchantId, settings: updated });
} catch (err) {
return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to save settings" }, { status: 500 });
}
}

export async function POST(req: NextRequest) {
return saveSettings(req);
}

export async function PATCH(req: NextRequest) {
return saveSettings(req);
}
