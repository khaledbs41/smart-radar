"use client";

import { loadStoreSession, buildStoreHeaders } from "@/lib/store-session";
import React, { useEffect, useState } from "react";

export type SubscriptionStatusBarProps = {
  storeSecret?: string;
  status?: string | null;
  endsAt?: string | null;
  planId?: string | null;
  onOpenSubscription?: () => void;
};

function calcRemainingDays(endsAt?: string | null): number | null {
  if (!endsAt) return null;
  const targetMs = Date.parse(endsAt);
  if (!Number.isFinite(targetMs)) return null;
  return Math.max(0, Math.ceil((targetMs - Date.now()) / 86_400_000));
}

function statusBadge(status?: string | null) {
  const s = (status || "TRIAL").toUpperCase();
  if (s === "ACTIVE") {
    return {
      label: "نشط",
      cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
    };
  }
  if (s === "PENDING_REVIEW") {
    return {
      label: "مراجعة",
      cls: "bg-amber-500/15 text-amber-300 border-amber-500/40",
    };
  }
  if (s === "EXPIRED") {
    return {
      label: "منتهي",
      cls: "bg-rose-500/15 text-rose-300 border-rose-500/40",
    };
  }
  return {
    label: "تجريبي",
    cls: "bg-sky-500/15 text-sky-300 border-sky-500/40",
  };
}

function pickEndsAt(data: Record<string, unknown>): string | null {
  const sub =
    data.subscription && typeof data.subscription === "object"
      ? (data.subscription as Record<string, unknown>)
      : {};

  const candidates = [
    sub.subscriptionEndsAt,
    sub.trialEndsAt,
    sub.expiresAt,
    data.subscriptionEndsAt,
    data.trialEndsAt,
    data.expiresAt,
  ];

  for (const val of candidates) {
    if (typeof val === "string" && val.trim() && Number.isFinite(Date.parse(val))) {
      return val.trim();
    }
  }
  return null;
}

export default function SubscriptionStatusBar({
  storeSecret,
  status: initialStatus,
  endsAt: initialEndsAt,
  planId: initialPlanId,
  onOpenSubscription,
}: SubscriptionStatusBarProps) {
  const [status, setStatus] = useState<string | null>(initialStatus ?? null);
  const [endsAt, setEndsAt] = useState<string | null>(initialEndsAt ?? null);

  useEffect(() => {
    if (initialStatus !== undefined) setStatus(initialStatus);
    if (initialEndsAt !== undefined) setEndsAt(initialEndsAt);
    void initialPlanId;
  }, [initialStatus, initialEndsAt, initialPlanId]);

  useEffect(() => {
    let cancelled = false;

    async function loadSubscription() {
      try {
        const session = loadStoreSession();
        const effectiveSecret = (storeSecret || session?.storeSecret || "").trim();
        const effectiveMerchantId = (session?.merchantId || "").trim();
        if (!effectiveSecret && !effectiveMerchantId) return;

        const params = new URLSearchParams();
        if (effectiveSecret) params.set("storeSecret", effectiveSecret);
        if (effectiveMerchantId) params.set("merchantId", effectiveMerchantId);
        const qs = params.toString() ? `?${params.toString()}` : "";

        const headers = buildStoreHeaders({
          storeSecret: effectiveSecret,
          merchantId: effectiveMerchantId,
        });

        const settingsRes = await fetch(`/api/settings${qs}`, {
          headers,
          cache: "no-store",
        });

        let data: Record<string, unknown> | null = null;
        if (settingsRes.ok) {
          data = (await settingsRes.json().catch(() => null)) as Record<
            string,
            unknown
          > | null;
        }

        let resolvedEndsAt = data ? pickEndsAt(data) : null;
        const subObj =
          data?.subscription && typeof data.subscription === "object"
            ? (data.subscription as Record<string, unknown>)
            : {};

        let resolvedStatus =
          (typeof subObj.effectiveStatus === "string" && subObj.effectiveStatus) ||
          (typeof subObj.status === "string" && subObj.status) ||
          (typeof data?.subscriptionStatus === "string" && data.subscriptionStatus) ||
          null;

        if (!resolvedEndsAt) {
          const subRes = await fetch(`/api/subscription${qs}`, {
            headers,
            cache: "no-store",
          });
          if (subRes.ok) {
            const subData = (await subRes.json().catch(() => null)) as Record<
              string,
              unknown
            > | null;
            if (subData) {
              resolvedEndsAt = pickEndsAt(subData);
              const sSub =
                subData.subscription && typeof subData.subscription === "object"
                  ? (subData.subscription as Record<string, unknown>)
                  : {};
              resolvedStatus =
                (typeof sSub.effectiveStatus === "string" && sSub.effectiveStatus) ||
                (typeof subData.subscriptionStatus === "string" &&
                  subData.subscriptionStatus) ||
                resolvedStatus;
            }
          }
        }

        if (cancelled) return;
        if (resolvedStatus) setStatus(resolvedStatus);
        if (resolvedEndsAt) setEndsAt(resolvedEndsAt);
      } catch {}
    }

    void loadSubscription();
    return () => {
      cancelled = true;
    };
  }, [storeSecret, initialStatus, initialEndsAt]);

  const badge = statusBadge(status);
  const remainingDays = calcRemainingDays(endsAt);

  return (
    <div
      dir="rtl"
      className="flex items-center gap-1.5 whitespace-nowrap text-[11px] text-slate-300"
    >
      <span
        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
      >
        {badge.label}
      </span>
      <span className="font-semibold text-slate-200">
        {remainingDays !== null ? `${remainingDays}ي` : "—"}
      </span>
      {onOpenSubscription ? (
        <button
          type="button"
          onClick={onOpenSubscription}
          className="rounded-md border border-slate-700 bg-slate-800/90 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-700"
        >
          الباقة
        </button>
      ) : null}
    </div>
  );
}