import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";

type RowMap = Record<string, unknown>;

type SavedCarrierConfig = {
  id: string;
  merchantId: string;
  carrierKey: string;
  carrierName: string;
  connectorType: string;
  endpointUrl: string | null;
  apiKey: string | null;
  apiSecret: string | null;
  hubId: string | null;
  defaultDeliveryMode: "HOME" | "STOP_DESK";
  enabled: boolean;
  updatedAt: string;
};

function getSecretFromReq(req: NextRequest, body?: RowMap): string {
  const headerSecret = req.headers.get("x-store-secret")?.trim() || "";
  const bodySecret =
    typeof body?.storeSecret === "string" ? body.storeSecret.trim() : "";
  return headerSecret || bodySecret;
}

function buildCarrierKey(carrierName: string, rawKey?: unknown): string {
  if (typeof rawKey === "string" && rawKey.trim()) {
    const cleaned = rawKey
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (cleaned) return cleaned;
  }

  const ascii = carrierName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (ascii) return ascii;

  let hash = 0;
  for (let i = 0; i < carrierName.length; i++) {
    hash = (hash * 31 + carrierName.charCodeAt(i)) >>> 0;
  }
  return `custom_carrier_${hash.toString(36)}`;
}

function parseSettings(raw: unknown): RowMap {
  if (typeof raw !== "string" || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as RowMap) : {};
  } catch {
    return {};
  }
}

function readMerchantConfigsFromSettings(
  settings: RowMap,
  merchantId: string
): SavedCarrierConfig[] {
  const list = Array.isArray(settings.carrierConfigs)
    ? settings.carrierConfigs
    : [];
  return list
    .filter((item): item is RowMap => Boolean(item && typeof item === "object"))
    .map((item) => {
      const defaultDeliveryMode: "HOME" | "STOP_DESK" =
        item.defaultDeliveryMode === "STOP_DESK" ? "STOP_DESK" : "HOME";
      return {
        id: typeof item.id === "string" && item.id ? item.id : randomUUID(),
        merchantId,
        carrierKey:
          typeof item.carrierKey === "string" && item.carrierKey
            ? item.carrierKey
            : buildCarrierKey(String(item.carrierName || "carrier")),
        carrierName: String(item.carrierName || "").trim(),
        connectorType:
          typeof item.connectorType === "string" && item.connectorType.trim()
            ? item.connectorType.trim()
            : "CUSTOM_HTTP",
        endpointUrl:
          typeof item.endpointUrl === "string" && item.endpointUrl.trim()
            ? item.endpointUrl.trim()
            : null,
        apiKey:
          typeof item.apiKey === "string" && item.apiKey.trim()
            ? item.apiKey.trim()
            : null,
        apiSecret:
          typeof item.apiSecret === "string" && item.apiSecret.trim()
            ? item.apiSecret.trim()
            : null,
        hubId:
          typeof item.hubId === "string" && item.hubId.trim()
            ? item.hubId.trim()
            : null,
        defaultDeliveryMode,
        enabled:
          typeof item.enabled === "boolean"
            ? item.enabled
            : Boolean(item.apiKey || item.endpointUrl || item.hubId),
        updatedAt:
          typeof item.updatedAt === "string" && item.updatedAt
            ? item.updatedAt
            : new Date().toISOString(),
      };
    })
    .filter((c) => Boolean(c.carrierName));
}

async function getTableColumns(tableName: string): Promise<Set<string>> {
  try {
    const rows = await prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ${tableName}
    `;
    return new Set(rows.map((r) => r.column_name));
  } catch {
    return new Set<string>();
  }
}

async function tableExists(tableName: string): Promise<boolean> {
  try {
    const rows = await prisma.$queryRaw<Array<{ exists: boolean }>>`
      SELECT EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = ${tableName}
      ) AS "exists"
    `;
    return Boolean(rows[0]?.exists);
  } catch {
    return false;
  }
}

async function ensureCarrierConfigTable(): Promise<boolean> {
  if (await tableExists("CarrierConfig")) return true;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "CarrierConfig" (
        "id" TEXT PRIMARY KEY,
        "merchantId" TEXT NOT NULL,
        "carrierKey" TEXT NOT NULL,
        "carrierName" TEXT NOT NULL,
        "connectorType" TEXT DEFAULT 'CUSTOM_HTTP',
        "endpointUrl" TEXT,
        "apiKey" TEXT,
        "apiSecret" TEXT,
        "hubId" TEXT,
        "defaultDeliveryMode" TEXT DEFAULT 'HOME',
        "enabled" BOOLEAN DEFAULT true,
        "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP
      )
    `);
    return await tableExists("CarrierConfig");
  } catch {
    return false;
  }
}

async function findOrCreateMerchantRecord(
  secret: string,
  createIfMissing: boolean
): Promise<{ id: string; settings: RowMap; rawRow: RowMap } | null> {
  try {
    const merchants = await prisma.$queryRaw<Array<RowMap>>`
      SELECT *
      FROM "Merchant"
    `;

    for (const m of merchants) {
      const idVal = typeof m.id === "string" ? m.id : "";
      if (!idVal) continue;
      const settings = parseSettings(m.settingsJson ?? m.settings_json);
      if (
        idVal === secret ||
        settings.storeSecret === secret ||
        settings.webhookSecret === secret
      ) {
        return { id: idVal, settings, rawRow: m };
      }
    }
  } catch {
    // تجاهل خطأ القراءة إذا اختلف الجدول
  }

  if (!createIfMissing) return null;

  const merchantCols = await getTableColumns("Merchant");
  const safeSlug =
    secret.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "store";
  const newId = randomUUID();
  const initialSettings: RowMap = { storeSecret: secret, carrierConfigs: [] };

  const cols: string[] = [];
  const vals: string[] = [];
  const params: unknown[] = [];

  const addCol = (col: string, val: unknown) => {
    if (merchantCols.size > 0 && !merchantCols.has(col)) return;
    params.push(val);
    cols.push(`"${col}"`);
    vals.push(`$${params.length}`);
  };

  addCol("id", newId);
  addCol("storeName", `متجر ${safeSlug}`);
  addCol("email", `${safeSlug}-${Date.now()}@smart-radar.local`);
  addCol("planName", "STARTER");
  addCol("settingsJson", JSON.stringify(initialSettings));

  if (merchantCols.size === 0 || merchantCols.has("createdAt")) {
    cols.push(`"createdAt"`);
    vals.push(`NOW()`);
  }
  if (merchantCols.size === 0 || merchantCols.has("updatedAt")) {
    cols.push(`"updatedAt"`);
    vals.push(`NOW()`);
  }

  if (cols.length > 0) {
    try {
      const sql = `INSERT INTO "Merchant" (${cols.join(", ")}) VALUES (${vals.join(", ")}) RETURNING *`;
      const created = await prisma.$queryRawUnsafe<Array<RowMap>>(
        sql,
        ...params
      );
      if (created[0]?.id) {
        return {
          id: String(created[0].id),
          settings: initialSettings,
          rawRow: created[0],
        };
      }
    } catch {
      // نكمل بإرجاع سجل ذاكرة احتياطي إذا تعذر الإدراج في Merchant
    }
  }

  return { id: newId, settings: initialSettings, rawRow: { id: newId } };
}

async function saveConfigIntoMerchantSettings(
  merchantId: string,
  currentSettings: RowMap,
  config: SavedCarrierConfig
): Promise<void> {
  const existingList = readMerchantConfigsFromSettings(
    currentSettings,
    merchantId
  );
  const filtered = existingList.filter(
    (item) =>
      item.carrierKey !== config.carrierKey &&
      item.carrierName.toLowerCase() !== config.carrierName.toLowerCase()
  );
  const nextList = [...filtered, config].sort((a, b) =>
    a.carrierName.localeCompare(b.carrierName)
  );
  const nextSettings: RowMap = {
    ...currentSettings,
    storeSecret: currentSettings.storeSecret,
    carrierConfigs: nextList,
  };

  const merchantCols = await getTableColumns("Merchant");
  if (merchantCols.has("settingsJson")) {
    await prisma.$executeRawUnsafe(
      `UPDATE "Merchant" SET "settingsJson" = $1${merchantCols.has("updatedAt") ? `, "updatedAt" = NOW()` : ""} WHERE "id" = $2`,
      JSON.stringify(nextSettings),
      merchantId
    );
  }
}

function normalizeConfigRow(row: RowMap, merchantId: string): SavedCarrierConfig {
  const rawDelivery =
    row.defaultDeliveryMode ?? row.deliveryMode ?? row.deliveryType ?? "HOME";
  const isStopDesk =
    rawDelivery === "STOP_DESK" || rawDelivery === "stop_desk";
  const defaultDeliveryModeVal: "HOME" | "STOP_DESK" = isStopDesk
    ? "STOP_DESK"
    : "HOME";

  const enabledVal =
    typeof row.enabled === "boolean"
      ? row.enabled
      : typeof row.isActive === "boolean"
        ? row.isActive
        : true;

  return {
    id: typeof row.id === "string" && row.id ? row.id : randomUUID(),
    merchantId,
    carrierKey:
      typeof row.carrierKey === "string" && row.carrierKey
        ? row.carrierKey
        : buildCarrierKey(String(row.carrierName || "carrier")),
    carrierName: String(row.carrierName || "").trim(),
    connectorType:
      typeof row.connectorType === "string" && row.connectorType.trim()
        ? row.connectorType.trim()
        : "CUSTOM_HTTP",
    endpointUrl:
      typeof row.endpointUrl === "string" && row.endpointUrl.trim()
        ? row.endpointUrl.trim()
        : null,
    apiKey:
      typeof row.apiKey === "string" && row.apiKey.trim()
        ? row.apiKey.trim()
        : null,
    apiSecret:
      typeof row.apiSecret === "string" && row.apiSecret.trim()
        ? row.apiSecret.trim()
        : null,
    hubId:
      typeof row.hubId === "string" && row.hubId.trim()
        ? row.hubId.trim()
        : null,
    defaultDeliveryMode: defaultDeliveryModeVal,
    enabled: enabledVal,
    updatedAt:
      typeof row.updatedAt === "string" && row.updatedAt
        ? row.updatedAt
        : new Date().toISOString(),
  };
}

export async function GET(req: NextRequest) {
  try {
    const storeSecret = getSecretFromReq(req);
    if (!storeSecret) {
      return NextResponse.json({ error: "Missing storeSecret" }, { status: 401 });
    }

    const merchant = await findOrCreateMerchantRecord(storeSecret, false);
    if (!merchant) {
      return NextResponse.json({ configs: [] }, { status: 200 });
    }

    const fromSettings = readMerchantConfigsFromSettings(
      merchant.settings,
      merchant.id
    );

    if (await tableExists("CarrierConfig")) {
      const rows = await prisma.$queryRaw<Array<RowMap>>`
        SELECT *
        FROM "CarrierConfig"
        WHERE "merchantId" = ${merchant.id}
        ORDER BY "carrierName" ASC
      `;
      const merged = new Map<string, SavedCarrierConfig>();
      for (const item of fromSettings) {
        merged.set(item.carrierKey, item);
      }
      for (const r of rows) {
        const norm = normalizeConfigRow(r, merchant.id);
        merged.set(norm.carrierKey, norm);
      }
      const configs = Array.from(merged.values()).sort((a, b) =>
        a.carrierName.localeCompare(b.carrierName)
      );
      return NextResponse.json({ configs }, { status: 200 });
    }

    return NextResponse.json({ configs: fromSettings }, { status: 200 });
  } catch (err) {
    console.error("GET /api/carriers/config error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load carrier configs",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as RowMap;
    const storeSecret = getSecretFromReq(req, body);
    if (!storeSecret) {
      return NextResponse.json({ error: "Missing storeSecret" }, { status: 401 });
    }

    const carrierName =
      typeof body.carrierName === "string" ? body.carrierName.trim() : "";
    if (!carrierName) {
      return NextResponse.json(
        { error: "carrierName is required" },
        { status: 400 }
      );
    }

    const carrierKey = buildCarrierKey(carrierName, body.carrierKey);
    const connectorType =
      typeof body.connectorType === "string" && body.connectorType.trim()
        ? body.connectorType.trim()
        : "CUSTOM_HTTP";

    const endpointUrl =
      typeof body.endpointUrl === "string" && body.endpointUrl.trim()
        ? body.endpointUrl.trim()
        : null;

    const apiKey =
      typeof body.apiKey === "string" && body.apiKey.trim()
        ? body.apiKey.trim()
        : null;

    const apiSecret =
      typeof body.apiSecret === "string" && body.apiSecret.trim()
        ? body.apiSecret.trim()
        : null;

    const hubId =
      typeof body.hubId === "string" && body.hubId.trim()
        ? body.hubId.trim()
        : null;

    const rawDelivery =
      body.defaultDeliveryMode ?? body.deliveryMode ?? body.deliveryType;
    const defaultDeliveryMode: "HOME" | "STOP_DESK" =
      rawDelivery === "STOP_DESK" || rawDelivery === "stop_desk"
        ? "STOP_DESK"
        : "HOME";

    const enabled =
      body.enabled === undefined
        ? Boolean(apiKey || endpointUrl || hubId)
        : Boolean(body.enabled);

    const merchant = await findOrCreateMerchantRecord(storeSecret, true);
    if (!merchant) {
      return NextResponse.json(
        { error: "Merchant not found" },
        { status: 404 }
      );
    }

    const savedConfig: SavedCarrierConfig = {
      id: randomUUID(),
      merchantId: merchant.id,
      carrierKey,
      carrierName,
      connectorType,
      endpointUrl,
      apiKey,
      apiSecret,
      hubId,
      defaultDeliveryMode,
      enabled,
      updatedAt: new Date().toISOString(),
    };

    const hasTable = await ensureCarrierConfigTable();
    if (hasTable) {
      const cols = await getTableColumns("CarrierConfig");
      const existingRows = await prisma.$queryRaw<Array<RowMap>>`
        SELECT *
        FROM "CarrierConfig"
        WHERE "merchantId" = ${merchant.id}
          AND ("carrierKey" = ${carrierKey} OR LOWER("carrierName") = LOWER(${carrierName}))
        LIMIT 1
      `;
      const existing = existingRows[0];

      if (existing && typeof existing.id === "string") {
        const setParts: string[] = [];
        const updateParams: unknown[] = [];

        const addSet = (col: string, val: unknown) => {
          if (cols.size > 0 && !cols.has(col)) return;
          updateParams.push(val);
          setParts.push(`"${col}" = $${updateParams.length}`);
        };

        addSet("carrierKey", carrierKey);
        addSet("carrierName", carrierName);
        addSet("connectorType", connectorType);
        addSet("endpointUrl", endpointUrl);
        addSet("apiKey", apiKey);
        addSet("apiSecret", apiSecret);
        addSet("hubId", hubId);
        addSet("defaultDeliveryMode", defaultDeliveryMode);
        addSet("enabled", enabled);
        addSet("isActive", enabled);

        if (cols.size === 0 || cols.has("updatedAt")) {
          setParts.push(`"updatedAt" = NOW()`);
        }

        updateParams.push(existing.id);
        const idPlaceholder = `$${updateParams.length}`;

        const updateSql = `UPDATE "CarrierConfig" SET ${setParts.join(", ")} WHERE "id" = ${idPlaceholder} RETURNING *`;
        const updated = await prisma.$queryRawUnsafe<Array<RowMap>>(
          updateSql,
          ...updateParams
        );
        const normalized = normalizeConfigRow(
          updated[0] ?? { ...existing, ...savedConfig, id: existing.id },
          merchant.id
        );
        return NextResponse.json({ config: normalized }, { status: 200 });
      }

      const colList: string[] = [];
      const valList: string[] = [];
      const insertParams: unknown[] = [];

      const addInsert = (col: string, val: unknown) => {
        if (cols.size > 0 && !cols.has(col)) return;
        insertParams.push(val);
        colList.push(`"${col}"`);
        valList.push(`$${insertParams.length}`);
      };

      addInsert("id", savedConfig.id);
      addInsert("merchantId", merchant.id);
      addInsert("carrierKey", carrierKey);
      addInsert("carrierName", carrierName);
      addInsert("connectorType", connectorType);
      addInsert("endpointUrl", endpointUrl);
      addInsert("apiKey", apiKey);
      addInsert("apiSecret", apiSecret);
      addInsert("hubId", hubId);
      addInsert("defaultDeliveryMode", defaultDeliveryMode);
      addInsert("enabled", enabled);
      addInsert("isActive", enabled);

      if (cols.size === 0 || cols.has("createdAt")) {
        colList.push(`"createdAt"`);
        valList.push(`NOW()`);
      }
      if (cols.size === 0 || cols.has("updatedAt")) {
        colList.push(`"updatedAt"`);
        valList.push(`NOW()`);
      }

      const insertSql = `INSERT INTO "CarrierConfig" (${colList.join(", ")}) VALUES (${valList.join(", ")}) RETURNING *`;
      const inserted = await prisma.$queryRawUnsafe<Array<RowMap>>(
        insertSql,
        ...insertParams
      );
      const normalized = normalizeConfigRow(
        inserted[0] ?? savedConfig,
        merchant.id
      );
      return NextResponse.json({ config: normalized }, { status: 200 });
    }

    await saveConfigIntoMerchantSettings(
      merchant.id,
      merchant.settings,
      savedConfig
    );
    return NextResponse.json({ config: savedConfig }, { status: 200 });
  } catch (err) {
    console.error("POST /api/carriers/config error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to save carrier config",
      },
      { status: 500 }
    );
  }
}