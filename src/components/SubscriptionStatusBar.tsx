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

function formatDateAr(endsAt?: string | null): string {
  if (!endsAt) return "غير محدد";
  const d = new Date(endsAt);
  if (Number.isNaN(d.getTime())) return "غير محدد";
  return d.toLocaleDateString("ar-DZ", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function statusBadge(status?: string | null) {
  const s = (status || "TRIAL").toUpperCase();
  if (s === "ACTIVE") return { label: "نشط", cls: "bg-emerald-100 text-emerald-800 border-emerald-200" };
  if (s === "PENDING_REVIEW") return { label: "قيد المراجعة", cls: "bg-amber-100 text-amber-800 border-amber-200" };
  if (s === "EXPIRED") return { label: "منتهي", cls: "bg-red-100 text-red-800 border-red-200" };
  return { label: "تجريبي", cls: "bg-blue-100 text-blue-800 border-blue-200" };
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
  const [planId, setPlanId] = useState<string | null>(initialPlanId ?? null);

  useEffect(() => {
    if (initialStatus !== undefined) setStatus(initialStatus);
    if (initialEndsAt !== undefined) setEndsAt(initialEndsAt);
    if (initialPlanId !== undefined) setPlanId(initialPlanId);
  }, [initialStatus, initialEndsAt, initialPlanId]);

  useEffect(() => {
    let cancelled = false;
    try {
      const session = loadStoreSession();
      const effectiveSecret = (storeSecret || session?.storeSecret || "").trim();
      const effectiveMerchantId = (session?.merchantId || "").trim();
      if (!effectiveSecret && !effectiveMerchantId) return;
      if (initialStatus && initialEndsAt) return;

      const params = new URLSearchParams();
      if (effectiveSecret) params.set("storeSecret", effectiveSecret);
      if (effectiveMerchantId) params.set("merchantId", effectiveMerchantId);
      const qs = params.toString() ? `?${params.toString()}` : "";

      fetch(`/api/settings${qs}`, {
        headers: buildStoreHeaders({
          storeSecret: effectiveSecret,
          merchantId: effectiveMerchantId,
        }),
        cache: "no-store",
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (cancelled || !data) return;
          const sub = data.subscription ?? data;
          if (typeof sub.status === "string") setStatus(sub.status);
          if (typeof sub.subscriptionEndsAt === "string") setEndsAt(sub.subscriptionEndsAt);
          if (typeof sub.planId === "string") setPlanId(sub.planId);
        })
        .catch(() => {});
    } catch {}

    return () => {
      cancelled = true;
    };
  }, [storeSecret, initialStatus, initialEndsAt]);

  const badge = statusBadge(status);
  const remainingDays = calcRemainingDays(endsAt);

  return (
    <div
      dir="rtl"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm"
    >
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}>
          {badge.label}
        </span>
        {planId ? (
          <span className="text-slate-600">
            الباقة: <strong className="text-slate-900">{planId}</strong>
          </span>
        ) : null}
        <span className="text-slate-600">
          المتبقي:{" "}
          <strong className="text-slate-900">
            {remainingDays !== null ? `${remainingDays} يوم` : "—"}
          </strong>
        </span>
        <span className="text-slate-600">
          ينتهي في: <strong className="text-slate-900">{formatDateAr(endsAt)}</strong>
        </span>
      </div>

      {onOpenSubscription ? (
        <button
          type="button"
          onClick={onOpenSubscription}
          className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
        >
          إدارة الباقة والتجديد
        </button>
      ) : null}
    </div>
  );
}