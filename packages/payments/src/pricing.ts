export type ProductCode = "DAILY_PREDICTION" | "MATCH_ANALYSIS" | "LEGACY_SEARCH" | "AI_MATRIMONY";

/** Defaults; production reads SubscriptionPlan rows (admin-editable). Integer paise. */
export const DEFAULT_PRICES: Record<ProductCode, { pricePaise: number; periodDays?: number; tier: number }> = {
  DAILY_PREDICTION: { pricePaise: 100, tier: 0 },
  MATCH_ANALYSIS: { pricePaise: 1_000, tier: 0 },
  LEGACY_SEARCH: { pricePaise: 10_000, periodDays: 30, tier: 1 },
  AI_MATRIMONY: { pricePaise: 30_000, periodDays: 30, tier: 2 },
};

const DAY_MS = 86_400_000;

export interface ActiveSub { planCode: ProductCode; startsAt: Date; expiresAt: Date; pricePaidPaise: number }

/**
 * Upgrade quote, e.g. Legacy → AI. Unused value of the current plan is credited by the
 * remaining whole-or-partial time (millisecond precision), floored to the paisa so we
 * never over-credit. New plan period starts now.
 */
export function quoteUpgrade(
  current: ActiveSub,
  target: ProductCode,
  now: Date,
  prices = DEFAULT_PRICES,
): { amountPaise: number; listPricePaise: number; creditPaise: number; startsAt: Date; expiresAt: Date } {
  const cur = prices[current.planCode], tgt = prices[target];
  if (!cur.periodDays || !tgt.periodDays) throw new Error("upgrade only applies to monthly plans");
  if (tgt.tier <= cur.tier) throw new Error("target plan is not an upgrade");
  if (now >= current.expiresAt) throw new Error("current plan already expired; buy the new plan instead");
  const total = current.expiresAt.getTime() - current.startsAt.getTime();
  const remaining = current.expiresAt.getTime() - Math.max(now.getTime(), current.startsAt.getTime());
  const creditPaise = Math.floor((current.pricePaidPaise * remaining) / total);
  // Razorpay minimum order is ₹1; credit can never make the charge smaller than that.
  const amountPaise = Math.max(100, tgt.pricePaise - creditPaise);
  return {
    amountPaise,
    listPricePaise: tgt.pricePaise,
    creditPaise: tgt.pricePaise - amountPaise,
    startsAt: now,
    expiresAt: new Date(now.getTime() + tgt.periodDays * DAY_MS),
  };
}

/**
 * Renewal / new purchase of a monthly plan. Renewing early extends from the current
 * expiry (no lost days); renewing after expiry starts now.
 */
export function nextPeriod(plan: ProductCode, now: Date, currentExpiry: Date | null, prices = DEFAULT_PRICES) {
  const days = prices[plan].periodDays;
  if (!days) throw new Error(`${plan} is not a monthly plan`);
  const startsAt = currentExpiry && currentExpiry > now ? currentExpiry : now;
  return { startsAt, expiresAt: new Date(startsAt.getTime() + days * DAY_MS) };
}

/** "Today" for the ₹1 daily prediction is the calendar date in India, not UTC. */
export function istDate(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** GST split for invoices: prices are GST-inclusive at 18%. Returns integer paise. */
export function gstInclusiveSplit(totalPaise: number, ratePct = 18) {
  const taxable = Math.round((totalPaise * 100) / (100 + ratePct));
  return { taxablePaise: taxable, gstPaise: totalPaise - taxable, totalPaise };
}
