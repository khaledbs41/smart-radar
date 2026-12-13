import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";

type RowMap = Record<string, unknown>;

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

  // في حال كان اسم الشركة عربياً بالكامل أو رموزاً فقط، نولّد مفتاحاً ثابتاً ومميزاً
  let hash = 0;
  for (let i = 0; i < carrierName.length; i++) {
    hash = (hash * 31 + carrierName.charCodeAt(i)) >>> 0;
  }
  return `custom_carrier_${hash.toString(36)}`;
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

async function findOrCreateMerchantBySecret(
  secret: string,
  createIfMissing = false
): Promise<{ id: string } | null> {
  try {
    const merchants = await prisma.$queryRaw<Array<RowMap>>`
      SELECT *
      FROM "Merchant"
    `;

    for (const m of merchants) {
      const idVal = typeof m.id === "string" ? m.id : "";
      if (!idVal) continue;
      if (idVal === secret) return { id: idVal };

      const rawSettings = m.settingsJson ?? m.settings_json;
      if (typeof rawSettings === "string" && rawSettings.trim()) {
        try {
          const parsed = JSON.parse(rawSettings) as RowMap;
          if (parsed.storeSecret === secret || parsed.webhookSecret === secret) {
            return { id: idVal };
          }
        } catch {
          // تجاهل JSON غير صالح
        }
      }
    }
  } catch {
    // إذا فشل الاستعلام المباشر، نكمل حسب createIfMissing
  }

  if (!createIfMissing) return null;

  const merchantCols = await getTableColumns("Merchant");
  const safeSlug =
    secret.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "store";
  const newId = randomUUID();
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
  addCol("settingsJson", JSON.stringify({ storeSecret: secret }));

  if (merchantCols.size === 0 || merchantCols.has("createdAt")) {
    cols.push(`"createdAt"`);
    vals.push(`NOW()`);
  }
  if (merchantCols.size === 0 || merchantCols.has("updatedAt")) {
    cols.push(`"updatedAt"`);
    vals.push(`NOW()`);
  }

  if (cols.length > 0) {
    const sql = `INSERT INTO "Merchant" (${cols.join(", ")}) VALUES (${vals.join(", ")}) RETURNING "id"`;
    const created = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
      sql,
      ...params
    );
    if (created[0]?.id) return { id: created[0].id };
  }

  return { id: newId };
}

function normalizeConfigRow(row: RowMap): RowMap {
  const deliveryModeVal =
    row.defaultDeliveryMode ?? row.deliveryMode ?? row.deliveryType ?? "HOME";
  const enabledVal =
    typeof row.enabled === "boolean"
      ? row.enabled
      : typeof row.isActive === "boolean"
        ? row.isActive
        : true;

  return {
    ...row,
    defaultDeliveryMode: deliveryModeVal,
    enabled: enabledVal,
  };
}

export async function GET(req: NextRequest) {
  try {
    const storeSecret = getSecretFromReq(req);
    if (!storeSecret) {
      return NextResponse.json({ error: "Missing storeSecret" }, { status: 401 });
    }

    const merchant = await findOrCreateMerchantBySecret(storeSecret, false);
    if (!merchant) {
      return NextResponse.json({ configs: [] }, { status: 200 });
    }

    const rows = await prisma.$queryRaw<Array<RowMap>>`
      SELECT *
      FROM "CarrierConfig"
      WHERE "merchantId" = ${merchant.id}
      ORDER BY "carrierName" ASC
    `;

    return NextResponse.json(
      { configs: rows.map(normalizeConfigRow) },
      { status: 200 }
    );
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
    const isStopDesk =
      rawDelivery === "STOP_DESK" || rawDelivery === "stop_desk";
    const defaultDeliveryMode = isStopDesk ? "STOP_DESK" : "HOME";

    const enabled =
      body.enabled === undefined
        ? Boolean(apiKey || endpointUrl || hubId)
        : Boolean(body.enabled);

    const merchant = await findOrCreateMerchantBySecret(storeSecret, true);
    if (!merchant) {
      return NextResponse.json(
        { error: "Merchant not found" },
        { status: 404 }
      );
    }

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

      const addSet = (col: string, val: unknown, cast?: string) => {
        if (cols.size > 0 && !cols.has(col)) return;
        updateParams.push(val);
        setParts.push(
          `"${col}" = $${updateParams.length}${cast ? `::"${cast}"` : ""}`
        );
      };

      addSet("carrierKey", carrierKey);
      addSet("carrierName", carrierName);
      addSet("connectorType", connectorType);
      addSet("endpointUrl", endpointUrl);
      addSet("apiKey", apiKey);
      addSet("apiSecret", apiSecret);
      addSet("hubId", hubId);
      addSet("defaultDeliveryMode", defaultDeliveryMode, "DeliveryMode");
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

      return NextResponse.json(
        {
          config: normalizeConfigRow(
            updated[0] ?? {
              ...existing,
              carrierKey,
              carrierName,
              connectorType,
              endpointUrl,
              apiKey,
              apiSecret,
              hubId,
              defaultDeliveryMode,
              enabled,
            }
          ),
        },
        { status: 200 }
      );
    }

    const newId = randomUUID();
    const colList: string[] = [];
    const valList: string[] = [];
    const insertParams: unknown[] = [];

    const addInsert = (col: string, val: unknown, cast?: string) => {
      if (cols.size > 0 && !cols.has(col)) return;
      insertParams.push(val);
      colList.push(`"${col}"`);
      valList.push(`$${insertParams.length}${cast ? `::"${cast}"` : ""}`);
    };

    addInsert("id", newId);
    addInsert("merchantId", merchant.id);
    addInsert("carrierKey", carrierKey);
    addInsert("carrierName", carrierName);
    addInsert("connectorType", connectorType);
    addInsert("endpointUrl", endpointUrl);
    addInsert("apiKey", apiKey);
    addInsert("apiSecret", apiSecret);
    addInsert("hubId", hubId);
    addInsert("defaultDeliveryMode", defaultDeliveryMode, "DeliveryMode");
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

    return NextResponse.json(
      {
        config: normalizeConfigRow(
          inserted[0] ?? {
            id: newId,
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
          }
        ),
      },
      { status: 200 }
    );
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