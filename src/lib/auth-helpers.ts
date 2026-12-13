import crypto from "crypto";

export function normalizeIdentifier(input: string): string {
  const trimmed = input.trim().toLowerCase();
  if (trimmed.includes("@")) return trimmed;
  return trimmed.replace(/\D/g, "");
}

export function hashSecretValue(raw: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(raw, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifySecretValue(raw: string, stored: string | null | undefined): boolean {
  if (!stored || !stored.includes(":")) return false;
  const [salt, keyHex] = stored.split(":");
  const derived = crypto.scryptSync(raw, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function generateStoreSecret(): string {
  return "sr_live_dz_" + crypto.randomUUID().replace(/-/g, "");
}

export function generateResetCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}