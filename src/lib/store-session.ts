"use client";

export const STORE_SECRET_STORAGE_KEY = "smart_radar_store_secret";
export const MERCHANT_ID_STORAGE_KEY = "smart_radar_merchant_id";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export interface StoreSessionKeys {
  storeSecret: string;
  merchantId: string;
}

function readCookie(name: string): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${encodeURIComponent(name)}=`));
  return match ? decodeURIComponent(match.split("=").slice(1).join("=")).trim() : "";
}

function writeCookie(name: string, value: string): void {
  if (typeof document === "undefined") return;
  const isHttps = typeof window !== "undefined" && window.location.protocol === "https:";
  const secureFlag = isHttps ? "; Secure" : "";

  if (!value) {
    document.cookie = `${encodeURIComponent(name)}=; Path=/; Max-Age=0; SameSite=Lax${secureFlag}`;
    return;
  }

  document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secureFlag}`;
}

export function saveStoreSession(keys: Partial<StoreSessionKeys>): void {
  if (typeof window === "undefined") return;

  const storeSecret = keys.storeSecret?.trim() ?? "";
  const merchantId = keys.merchantId?.trim() ?? "";

  try {
    if (storeSecret) {
      window.localStorage.setItem(STORE_SECRET_STORAGE_KEY, storeSecret);
      writeCookie(STORE_SECRET_STORAGE_KEY, storeSecret);
    }
    if (merchantId) {
      window.localStorage.setItem(MERCHANT_ID_STORAGE_KEY, merchantId);
      writeCookie(MERCHANT_ID_STORAGE_KEY, merchantId);
    }

    const url = new URL(window.location.href);
    if (storeSecret) {
      url.searchParams.set("storeSecret", storeSecret);
    }
    if (merchantId) {
      url.searchParams.set("merchantId", merchantId);
    }
    window.history.replaceState({}, "", url.toString());
  } catch {
    // تجاهل أخطاء التخزين في الأوضاع المقيدة
  }
}

export function loadStoreSession(): StoreSessionKeys {
  if (typeof window === "undefined") {
    return { storeSecret: "", merchantId: "" };
  }

  const params = new URLSearchParams(window.location.search);
  const querySecret = params.get("storeSecret")?.trim() ?? "";
  const queryMerchantId = params.get("merchantId")?.trim() ?? "";

  let storageSecret = "";
  let storageMerchantId = "";

  try {
    storageSecret = window.localStorage.getItem(STORE_SECRET_STORAGE_KEY)?.trim() ?? "";
    storageMerchantId = window.localStorage.getItem(MERCHANT_ID_STORAGE_KEY)?.trim() ?? "";
  } catch {
    // تجاهل أخطاء الوصول إلى localStorage
  }

  const cookieSecret = readCookie(STORE_SECRET_STORAGE_KEY);
  const cookieMerchantId = readCookie(MERCHANT_ID_STORAGE_KEY);

  const storeSecret = querySecret || storageSecret || cookieSecret;
  const merchantId = queryMerchantId || storageMerchantId || cookieMerchantId;

  if (storeSecret || merchantId) {
    saveStoreSession({ storeSecret, merchantId });
  }

  return { storeSecret, merchantId };
}

export function clearStoreSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORE_SECRET_STORAGE_KEY);
    window.localStorage.removeItem(MERCHANT_ID_STORAGE_KEY);
    writeCookie(STORE_SECRET_STORAGE_KEY, "");
    writeCookie(MERCHANT_ID_STORAGE_KEY, "");

    const url = new URL(window.location.href);
    url.searchParams.delete("storeSecret");
    url.searchParams.delete("merchantId");
    window.history.replaceState({}, "", url.toString());
  } catch {
    // تجاهل أخطاء التنظيف
  }
}

export function buildStoreHeaders(keys: StoreSessionKeys): HeadersInit {
  const headers: Record<string, string> = {};
  if (keys.storeSecret) headers["x-store-secret"] = keys.storeSecret;
  if (keys.merchantId) headers["x-merchant-id"] = keys.merchantId;
  return headers;
}