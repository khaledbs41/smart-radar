export type SubscriptionPlanId = "1M" | "3M" | "6M" | "1Y";

export type SubscriptionPlan = {
  id: SubscriptionPlanId;
  label: string;
  durationDays: number;
  priceDzd: number;
  badge?: string;
};

export type PlatformPricingSettings = {
  plans: Record<SubscriptionPlanId, number>;
  ccpAccount: string;
  ripNumber: string;
  ccpName: string;
};

export const DEFAULT_PLATFORM_SETTINGS: PlatformPricingSettings = {
  plans: {
    "1M": 2500,
    "3M": 6500,
    "6M": 12000,
    "1Y": 21000,
  },
  ccpAccount: "0000000000 مفتاح 00",
  ripNumber: "00799999000000000000",
  ccpName: "الاسم واللقب هنا",
};

export const BASE_PLANS_INFO: Omit<SubscriptionPlan, "priceDzd">[] = [
  { id: "1M", label: "شهر واحد", durationDays: 30 },
  { id: "3M", label: "3 أشهر", durationDays: 90, badge: "الأكثر طلباً" },
  { id: "6M", label: "6 أشهر", durationDays: 180 },
  { id: "1Y", label: "سنة كاملة", durationDays: 365, badge: "أفضل توفير" },
];

export function getDynamicPlans(
  customPrices?: Partial<Record<SubscriptionPlanId, number>>
): SubscriptionPlan[] {
  return BASE_PLANS_INFO.map((plan) => ({
    ...plan,
    priceDzd: customPrices?.[plan.id] ?? DEFAULT_PLATFORM_SETTINGS.plans[plan.id],
  }));
}

export function getPlanById(
  planId: string,
  customPrices?: Partial<Record<SubscriptionPlanId, number>>
): SubscriptionPlan | undefined {
  return getDynamicPlans(customPrices).find((p) => p.id === planId);
}

export type SubscriptionEvaluation = {
  accessAllowed: boolean;
  effectiveStatus: "TRIAL" | "ACTIVE" | "EXPIRED" | "PENDING_REVIEW";
  rawStatus: string;
  planId: string;
  trialEndsAt: string | null;
  subscriptionEndsAt: string | null;
  activeUntil: string | null;
  remainingDays: number;
  isExpired: boolean;
};

export function extractSubscriptionConfig(carrierConfigs: unknown): {
  trialEndsAt: string | null;
  subscriptionEndsAt: string | null;
  planId: string;
  receiptSubmittedAt: string | null;
  pendingPlanId: string | null;
} {
  const cfg =
    carrierConfigs && typeof carrierConfigs === "object" && !Array.isArray(carrierConfigs)
      ? (carrierConfigs as Record<string, unknown>)
      : {};

  return {
    trialEndsAt: typeof cfg.trialEndsAt === "string" ? cfg.trialEndsAt : null,
    subscriptionEndsAt:
      typeof cfg.subscriptionEndsAt === "string" ? cfg.subscriptionEndsAt : null,
    planId: typeof cfg.planName === "string" ? cfg.planName : "PRO_TRIAL_7D",
    receiptSubmittedAt:
      typeof cfg.receiptSubmittedAt === "string" ? cfg.receiptSubmittedAt : null,
    pendingPlanId: typeof cfg.pendingPlanId === "string" ? cfg.pendingPlanId : null,
  };
}

export function evaluateMerchantSubscription(params: {
  subscriptionStatus?: string | null;
  carrierConfigs?: unknown;
  nowMs?: number;
}): SubscriptionEvaluation {
  const now = params.nowMs ?? Date.now();
  const rawStatus = String(params.subscriptionStatus ?? "TRIAL").toUpperCase();
  const { trialEndsAt, subscriptionEndsAt, planId } = extractSubscriptionConfig(
    params.carrierConfigs
  );

  const subEndMs = subscriptionEndsAt ? Date.parse(subscriptionEndsAt) : NaN;
  const trialEndMs = trialEndsAt ? Date.parse(trialEndsAt) : NaN;

  if (!Number.isNaN(subEndMs) && subEndMs > now) {
    const remainingDays = Math.max(0, Math.ceil((subEndMs - now) / (1000 * 60 * 60 * 24)));
    return {
      accessAllowed: true,
      effectiveStatus: "ACTIVE",
      rawStatus,
      planId,
      trialEndsAt,
      subscriptionEndsAt,
      activeUntil: new Date(subEndMs).toISOString(),
      remainingDays,
      isExpired: false,
    };
  }

  if (!Number.isNaN(subEndMs) && subEndMs <= now) {
    return {
      accessAllowed: false,
      effectiveStatus: "EXPIRED",
      rawStatus,
      planId,
      trialEndsAt,
      subscriptionEndsAt,
      activeUntil: new Date(subEndMs).toISOString(),
      remainingDays: 0,
      isExpired: true,
    };
  }

  if (!Number.isNaN(trialEndMs)) {
    if (trialEndMs > now) {
      const remainingDays = Math.max(0, Math.ceil((trialEndMs - now) / (1000 * 60 * 60 * 24)));
      return {
        accessAllowed: true,
        effectiveStatus: rawStatus === "PENDING_REVIEW" ? "PENDING_REVIEW" : "TRIAL",
        rawStatus,
        planId,
        trialEndsAt,
        subscriptionEndsAt,
        activeUntil: new Date(trialEndMs).toISOString(),
        remainingDays,
        isExpired: false,
      };
    }

    return {
      accessAllowed: false,
      effectiveStatus: "EXPIRED",
      rawStatus,
      planId,
      trialEndsAt,
      subscriptionEndsAt,
      activeUntil: new Date(trialEndMs).toISOString(),
      remainingDays: 0,
      isExpired: true,
    };
  }

  return {
    accessAllowed: false,
    effectiveStatus: "EXPIRED",
    rawStatus,
    planId,
    trialEndsAt: null,
    subscriptionEndsAt: null,
    activeUntil: null,
    remainingDays: 0,
    isExpired: true,
  };
}

export function computeNextSubscriptionEnd(params: {
  durationDays: number;
  currentSubscriptionEndsAt?: string | null;
  nowMs?: number;
}): string {
  const now = params.nowMs ?? Date.now();
  const currentEndMs = params.currentSubscriptionEndsAt
    ? Date.parse(params.currentSubscriptionEndsAt)
    : NaN;

  const baseMs = !Number.isNaN(currentEndMs) && currentEndMs > now ? currentEndMs : now;
  return new Date(baseMs + params.durationDays * 24 * 60 * 60 * 1000).toISOString();
}