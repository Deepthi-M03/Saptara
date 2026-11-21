// Payments, subscriptions, invoices and refunds. Razorpay is the only path to "PAID":
// a verified checkout signature + server-side payment fetch, or a verified webhook.
import { randomUUID } from "node:crypto";
import {
  RazorpayClient, verifyPaymentSignature, verifySubscriptionSignature, verifyWebhookSignature,
  decide, handleWebhook, quoteUpgrade, nextPeriod, istDate, gstInclusiveSplit, type RazorpayPayment, type OrderSnapshot,
} from "../../../packages/payments/src/index.ts";
import { config, paymentsConfigured } from "./config.ts";
import type { Db, Queryable } from "./db/pg.ts";
import { HttpError, Router, bad, notFound, type Ctx } from "./http.ts";
import { V } from "./v.ts";
import type { Notifier } from "./notify.ts";
import { esc, htmlToPdf, REPORT_CSS } from "./pdf.ts";
import { hasMatrimonyAccess } from "./access.ts";

export type Product = "DAILY_PREDICTION" | "MATCH_ANALYSIS" | "LEGACY_SEARCH" | "AI_MATRIMONY" | "CONSULTATION";
type Tx = Queryable & { one: Db["one"] };

/** Product modules register how to validate a purchase target and how to grant it. */
export interface ProductHandler {
  /** Throw if the user may not buy this target; return the targetRef to lock on and a description. */
  prepare(t: Tx, userId: string, body: any): Promise<{ targetRef: string; analysisId?: string; description: string; listPricePaise?: number }>;
  /** Grant inside the payment transaction. Must be idempotent. */
  grant(t: Tx, order: any): Promise<void>;
  /** Undo a grant after a full refund. */
  revoke?(t: Tx, order: any): Promise<void>;
}

const PLAN_LABEL: Record<Product, { en: string; ta: string; ml: string }> = {
  DAILY_PREDICTION: { en: "Daily horoscope", ta: "தினசரி ராசி பலன்", ml: "ദിവസഫലം" },
  MATCH_ANALYSIS: { en: "Jathagam matching", ta: "ஜாதகப் பொருத்தம்", ml: "ജാതകപ്പൊരുത്തം" },
  LEGACY_SEARCH: { en: "Legacy Search (30 days)", ta: "பாரம்பரியத் தேடல் (30 நாட்கள்)", ml: "പരമ്പരാഗത തിരയൽ (30 ദിവസം)" },
  AI_MATRIMONY: { en: "AI Matrimony Analysis (30 days)", ta: "AI திருமணப் பகுப்பாய்வு (30 நாட்கள்)", ml: "AI വിവാഹ വിശകലനം (30 ദിവസം)" },
  CONSULTATION: { en: "Astrologer consultation", ta: "ஜோதிட ஆலோசனை", ml: "ജ്യോതിഷ കൺസൾട്ടേഷൻ" },
};
const DAY = 86_400_000;
const HOUR = 3_600_000;
/** Length of a free grant attached to an order (days and/or hours), or 0 for a normal paid period. */
const grantMs = (o: any) => (o.grantDays ?? 0) * DAY + (o.grantHours ?? 0) * HOUR;

export function makeBilling(db: Db, notifier: Notifier, log: (o: object) => void) {
  const handlers = new Map<Product, ProductHandler>();
  const gateway = () => {
    if (!paymentsConfigured()) throw new HttpError(503, "PAYMENTS_NOT_CONFIGURED", "Online payments are not configured yet. Please try again later.");
    return new RazorpayClient(config.razorpay.keyId, config.razorpay.keySecret, fetch, config.razorpay.apiBase);
  };
  const audit = (t: Queryable, actorId: string, action: string, targetType: string, targetId: string, before: unknown, after: unknown, ip?: string) =>
    t.query(`INSERT INTO "AdminAuditLog"("actorId",action,"targetType","targetId",before,after,ip) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [actorId, action, targetType, targetId, before ?? null, after ?? null, ip ?? null]);

  // ───── subscriptions as products ─────
  async function activeSub(t: Queryable, userId: string, plan: Product) {
    return (await t.query(`SELECT * FROM "UserSubscription" WHERE "userId"=$1 AND "planCode"=$2 AND status='ACTIVE' AND "expiresAt">now()`, [userId, plan]))[0] ?? null;
  }
  for (const plan of ["LEGACY_SEARCH", "AI_MATRIMONY"] as const) {
    handlers.set(plan, {
      async prepare(t, userId) {
        if (plan === "LEGACY_SEARCH" && (await activeSub(t, userId, "AI_MATRIMONY")))
          throw bad("ALREADY_INCLUDED", "Your AI Matrimony plan already includes Legacy Search.");
        const own = await activeSub(t, userId, plan);
        if (own && own.expiresAt.getTime() - Date.now() > 60 * DAY) throw bad("RENEW_LIMIT", "You can renew up to 60 days in advance.");
        if (plan === "AI_MATRIMONY" && !own) {
          const legacy = await activeSub(t, userId, "LEGACY_SEARCH");
          if (legacy) return { targetRef: `upgrade:${legacy.id}`, description: "Upgrade from Legacy Search" };
        }
        // The lock key changes with every period, so each renewal / re-purchase is its own purchase,
        // while two clicks for the same period still collapse into one order.
        if (own) return { targetRef: `renew:${own.id}:${own.expiresAt.getTime()}`, description: "Renewal" };
        const last = (await t.query(`SELECT id FROM "UserSubscription" WHERE "userId"=$1 AND "planCode"=$2 ORDER BY "createdAt" DESC LIMIT 1`, [userId, plan]))[0];
        return { targetRef: `new:${plan}:${last?.id ?? "first"}`, description: "New subscription" };
      },
      async grant(t, o) {
        const [kind, ref] = o.targetRef.split(":") as [string, string];
        const now = new Date();
        if (kind === "renew") {
          const cur = (await t.query(`SELECT * FROM "UserSubscription" WHERE id=$1 FOR UPDATE`, [ref]))[0];
          if (cur && cur.status === "ACTIVE" && cur.expiresAt > now) {
            const expiresAt = grantMs(o) ? new Date(cur.expiresAt.getTime() + grantMs(o)) : nextPeriod(plan, now, cur.expiresAt).expiresAt;
            await t.query(`UPDATE "UserSubscription" SET "expiresAt"=$2, "remindedAt"=NULL WHERE id=$1`, [cur.id, expiresAt]);
            return;
          }
        }
        if (kind === "upgrade") await t.query(`UPDATE "UserSubscription" SET status='UPGRADED', "cancelledAt"=now() WHERE id=$1 AND status='ACTIVE'`, [ref]);
        // lapsed renewal or new purchase: close any stale ACTIVE row, start a fresh period now
        await t.query(`UPDATE "UserSubscription" SET status='EXPIRED' WHERE "userId"=$1 AND "planCode"=$2 AND status='ACTIVE'`, [o.userId, plan]);
        const p = grantMs(o) ? { startsAt: now, expiresAt: new Date(now.getTime() + grantMs(o)) } : nextPeriod(plan, now, null);
        await t.query(`INSERT INTO "UserSubscription"("userId","planCode",status,"startsAt","expiresAt","orderId") VALUES ($1,$2,'ACTIVE',$3,$4,$5)`, [o.userId, plan, p.startsAt, p.expiresAt, o.id]);
      },
      async revoke(t, o) {
        await t.query(`UPDATE "UserSubscription" SET status='CANCELLED', "cancelledAt"=now(), "autoRenew"=false WHERE "userId"=$1 AND "planCode"=$2 AND status='ACTIVE'`, [o.userId, plan]);
      },
    });
  }

  async function price(product: Product): Promise<number> {
    const p = await db.one(`SELECT "pricePaise", "isActive" FROM "SubscriptionPlan" WHERE code=$1`, [product]);
    if (!p || !p.isActive) throw bad("UNAVAILABLE", "This service is not available right now.");
    return p.pricePaise;
  }

  const USABLE = (p: string) => `"isActive" AND now() BETWEEN "validFrom" AND "validUntil" AND ((coalesce(cardinality("appliesTo"),0)=0 AND ${p}::text<>'CONSULTATION') OR ${p}::text=ANY("appliesTo"::text[])) AND ("maxRedemptions" IS NULL OR redeemed < "maxRedemptions")`;
  /** Offer code typed by the user, or else the user's best personal gift coupon (applied automatically). */
  async function applyDiscount(t: Tx, code: string | undefined, product: Product, amount: number, userId: string) {
    let d: any;
    if (code) {
      d = await t.one(`SELECT * FROM "DiscountCode" WHERE code=$1 AND ${USABLE("$2")} AND ("userId" IS NULL OR "userId"=$3)`, [code.toUpperCase(), product, userId]);
      if (!d) throw bad("INVALID_CODE", "This offer code is not valid.");
    } else {
      d = await t.one(`SELECT * FROM "DiscountCode" WHERE "userId"=$2 AND ${USABLE("$1")} ORDER BY coalesce("amountOffPaise",0) DESC, coalesce("percentOff",0) DESC, "validUntil" LIMIT 1`, [product, userId]);
      if (!d) return { amount, code: null };
    }
    const off = d.percentOff ? Math.floor((amount * d.percentOff) / 100) : (d.amountOffPaise ?? 0);
    const left = amount - off;
    return { amount: left <= 0 ? 0 : Math.max(100, left), code: d.code }; // 100% off → free; otherwise Razorpay minimum ₹1
  }

  /** Price quote shown before "Continue to payment" (exact amount, incl. upgrade credit). */
  async function setting(t: Queryable, key: string, dflt: number): Promise<number> {
    const r = (await t.query(`SELECT value FROM "AppSetting" WHERE key=$1`, [key]))[0];
    return r ? Number(r.value) : dflt;
  }
  /**
   * Why (if at all) this purchase is free for this user, in priority order:
   * ADMIN (administrators never pay) → TRIAL (first use) → GRANT (credit given by an admin).
   */
  async function freeAccess(t: Queryable, userId: string, product: Product, targetRef: string): Promise<{ reason: string; days?: number; creditId?: string } | null> {
    const admin = (await t.query(`SELECT 1 FROM "UserRole" WHERE "userId"=$1 AND role='ADMIN'`, [userId])).length > 0;
    const monthly = product === "LEGACY_SEARCH" || product === "AI_MATRIMONY";
    if (admin) return { reason: "ADMIN", ...(monthly ? { days: 30 } : {}) };
    if (monthly) {
      const days = await setting(t, `trial.${product}.days`, 0);
      const had = (await t.query(`SELECT 1 FROM "UserSubscription" WHERE "userId"=$1 AND "planCode"=$2 LIMIT 1`, [userId, product])).length > 0;
      if (days > 0 && !had && !targetRef.startsWith("upgrade:")) return { reason: "TRIAL", days };
      return null; // monthly grants are applied directly by the admin (see grantFree)
    }
    const uses = await setting(t, `trial.${product}.freeUses`, 0);
    const used = (await t.query(`SELECT count(*)::int AS n FROM "PaymentOrder" WHERE "userId"=$1 AND "productCode"=$2 AND status IN ('PAID','PARTIALLY_REFUNDED','REFUNDED')`, [userId, product]))[0].n;
    if (used < uses) return { reason: "TRIAL" };
    const credit = (await t.query(`SELECT id FROM "FreeCredit" WHERE "userId"=$1 AND "productCode"=$2 AND remaining>0 AND ("expiresAt" IS NULL OR "expiresAt">now()) ORDER BY "expiresAt" NULLS LAST LIMIT 1`, [userId, product]))[0];
    if (credit) return { reason: "GRANT", creditId: credit.id };
    return null;
  }

  /** Fulfil a ₹0 purchase immediately (no gateway). Recorded as a PAID order with gateway='free'. */
  async function fulfilFree(userId: string, product: Product, q: any, idem: string, reason: string, opts: { grantDays?: number | null; grantHours?: number | null; creditId?: string | null } = {}) {
    return db.tx(async (t) => {
      await t.query(`UPDATE "PaymentOrder" SET status='EXPIRED' WHERE "userId"=$1 AND "productCode"=$2 AND "targetRef"=$3 AND status IN ('CREATED','ATTEMPTED')`, [userId, product, q.targetRef]);
      const o = await t.one(`INSERT INTO "PaymentOrder"("userId","productCode","targetRef","idempotencyKey","amountPaise","listPricePaise","creditPaise","discountCode","analysisId",status,gateway,"fulfilledAt","freeReason","grantDays","grantHours")
        VALUES ($1,$2,$3,$4,0,$5,$6,$7,$8,'PAID','free',now(),$9,$10,$11) RETURNING *`, [userId, product, q.targetRef, idem, q.listPricePaise, q.creditPaise ?? 0, q.discountCode ?? null, q.analysisId ?? null, reason, opts.grantDays ?? null, opts.grantHours ?? null]);
      await handlers.get(product)!.grant(t, o);
      if (opts.creditId) {
        const r = await t.one(`UPDATE "FreeCredit" SET remaining=remaining-1 WHERE id=$1 AND remaining>0 RETURNING id`, [opts.creditId]);
        if (!r) throw new HttpError(409, "CREDIT_USED", "That free credit was just used. Please try again.");
      }
      if (q.discountCode) await t.query(`UPDATE "DiscountCode" SET redeemed=redeemed+1 WHERE code=$1`, [q.discountCode]);
      return o!;
    });
  }

  /**
   * Admin: give a user free access.
   *  - one-time products (daily prediction, matching): N free uses, or unlimited use for a number of days/hours
   *  - monthly plans: free for a number of days and/or hours
   */
  async function grantFree(userId: string, product: Product, p: { uses?: number; days?: number; hours?: number; reason: string }, adminId: string, ip?: string) {
    const ms = (p.days ?? 0) * DAY + (p.hours ?? 0) * HOUR;
    const span = [p.days ? `${p.days} day${p.days > 1 ? "s" : ""}` : "", p.hours ? `${p.hours} hour${p.hours > 1 ? "s" : ""}` : ""].filter(Boolean).join(" ");
    if (product === "DAILY_PREDICTION" || product === "MATCH_ANALYSIS") {
      if (!p.uses && !ms) throw bad("VALIDATION", "Give free uses, or a number of free days or hours.", { uses: "REQUIRED" });
      // "free for N days/hours" = unlimited uses until the time runs out
      const r = await db.one(`INSERT INTO "FreeCredit"("userId","productCode",remaining,"expiresAt",reason,"grantedBy") VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [userId, product, p.uses ?? 100000, ms ? new Date(Date.now() + ms) : null, p.reason, adminId]);
      await audit(db, adminId, "FREE_CREDIT_GRANTED", "User", userId, null, { product, uses: p.uses ?? null, days: p.days ?? null, hours: p.hours ?? null, reason: p.reason }, ip);
      await notifyGrant(userId, product, p.uses ? `${p.uses} free ${p.uses > 1 ? "uses" : "use"}${span ? ` (valid ${span})` : ""}` : `free access for ${span}`);
      return r;
    }
    if (!ms) throw bad("VALIDATION", "Give at least 1 free day or hour.", { days: "REQUIRED" });
    if (!(await hasMatrimonyAccess(db, userId))) throw bad("MATRIMONY_ACCESS", "Turn on Matrimony access for this user first.");
    const prep = await db.tx((t) => handlers.get(product)!.prepare(t, userId, {}));
    const o = await fulfilFree(userId, product, { ...prep, listPricePaise: await price(product), creditPaise: 0 }, `grant_${randomUUID().replace(/-/g, "")}`.slice(0, 64), "GRANT", { grantDays: p.days ?? null, grantHours: p.hours ?? null });
    await audit(db, adminId, "FREE_PLAN_GRANTED", "User", userId, null, { product, days: p.days ?? null, hours: p.hours ?? null, reason: p.reason, orderId: o.id }, ip);
    await notifyGrant(userId, product, `free access for ${span}`);
    return o;
  }

  /** Admin: a single-use gift coupon worth a fixed amount, for one user. Applied automatically at their next checkout. */
  async function giftCoupon(userId: string, g: { amountPaise: number; product: Product | "ANY"; validDays: number; note: string | null }, adminId: string, ip?: string) {
    const code = "GIFT-" + randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
    const row = await db.one(`INSERT INTO "DiscountCode"(code,"amountOffPaise","appliesTo","maxRedemptions","validFrom","validUntil","userId",note,"createdBy")
      VALUES ($1,$2,$3::"ProductCode"[],1,now(),now() + make_interval(days => $4::int),$5,$6,$7) RETURNING code, "amountOffPaise", "appliesTo"::text[] AS "appliesTo", "validUntil"`,
      [code, g.amountPaise, g.product === "ANY" ? [] : [g.product], g.validDays, userId, g.note, adminId]);
    await audit(db, adminId, "COUPON_GIFTED", "User", userId, null, { code, amountPaise: g.amountPaise, product: g.product, validDays: g.validDays, note: g.note }, ip);
    const amt = `₹${g.amountPaise / 100}`;
    await notifier.notify(userId, "ANNOUNCEMENT", { en: `A ${amt} gift from Saptara`, ta: `சப்தாராவின் ${amt} பரிசு`, ml: `സപ്താരയുടെ ${amt} സമ്മാനം` },
      { en: `You have a ${amt} coupon (${code}). It is applied automatically at your next payment.`, ta: `உங்களுக்கு ${amt} கூப்பன் (${code}) கிடைத்துள்ளது. அடுத்த கட்டணத்தில் தானாகக் கழிக்கப்படும்.`, ml: `നിങ്ങൾക്ക് ${amt} കൂപ്പൺ (${code}) ലഭിച്ചു. അടുത്ത പേയ്മെന്റിൽ സ്വയം കുറയ്ക്കും.` }, { link: "/app/subscription" });
    return row;
  }
  async function notifyGrant(userId: string, product: Product, what: string) {
    await notifier.notify(userId, "ANNOUNCEMENT", { en: "A gift from Saptara", ta: "சப்தாராவின் பரிசு", ml: "സപ്താരയുടെ സമ്മാനം" },
      { en: `You have received ${what} of ${PLAN_LABEL[product].en}.`, ta: `உங்களுக்கு ${PLAN_LABEL[product].ta} இலவசமாக வழங்கப்பட்டுள்ளது (${what}).`, ml: `നിങ്ങൾക്ക് ${PLAN_LABEL[product].ml} സൗജന്യമായി ലഭിച്ചു (${what}).` }, { link: "/app/subscription" });
  }

  async function quote(userId: string, product: Product, body: any) {
    const h = handlers.get(product); if (!h) throw bad("UNKNOWN_PRODUCT");
    if ((product === "LEGACY_SEARCH" || product === "AI_MATRIMONY") && !(await hasMatrimonyAccess(db, userId)))
      throw new HttpError(403, "MATRIMONY_ACCESS", "Matrimony is not enabled for your account. Please contact Saptara support.");
    return db.tx(async (t) => {
      const prep = await h.prepare(t, userId, body);
      const planPrice = await price(product); // also checks the service is switched on
      let list = prep.listPricePaise ?? planPrice, credit = 0;
      if (prep.targetRef.startsWith("upgrade:")) {
        const legacy = (await t.query(`SELECT s.*, coalesce(o."amountPaise", $2::int) AS paid FROM "UserSubscription" s LEFT JOIN "PaymentOrder" o ON o.id=s."orderId" WHERE s.id=$1`, [prep.targetRef.slice(8), await price("LEGACY_SEARCH")]))[0];
        const q = quoteUpgrade({ planCode: "LEGACY_SEARCH", startsAt: legacy.startsAt, expiresAt: legacy.expiresAt, pricePaidPaise: legacy.paid }, "AI_MATRIMONY", new Date(),
          { DAILY_PREDICTION: { pricePaise: 100, tier: 0 }, MATCH_ANALYSIS: { pricePaise: 1000, tier: 0 }, LEGACY_SEARCH: { pricePaise: await price("LEGACY_SEARCH"), periodDays: 30, tier: 1 }, AI_MATRIMONY: { pricePaise: list, periodDays: 30, tier: 2 } });
        credit = q.creditPaise;
      }
      const base = { ...prep, listPricePaise: list, creditPaise: credit, label: PLAN_LABEL[product] };
      // Consultations pay a real person: no trials or free grants (offer codes made for consultations still work).
      const free = product === "CONSULTATION" ? null : await freeAccess(t, userId, product, prep.targetRef);
      if (free) return { ...base, amountPaise: 0, discountCode: null, freeReason: free.reason, grantDays: free.days ?? null, creditId: free.creditId ?? null };
      const disc = await applyDiscount(t, body?.discountCode, product, list - credit, userId);
      return { ...base, amountPaise: disc.amount, discountCode: disc.code, freeReason: disc.amount === 0 ? "COUPON" : null, grantDays: null, creditId: null };
    });
  }

  async function createCheckout(c: Ctx) {
    const v = new V(c.body);
    const product = v.oneOf("product", ["DAILY_PREDICTION", "MATCH_ANALYSIS", "LEGACY_SEARCH", "AI_MATRIMONY", "CONSULTATION"] as const);
    const idem = v.str("idempotencyKey", { re: /^[A-Za-z0-9_-]{8,64}$/ });
    v.done();
    const userId = c.user!.id;
    // Same key from the same user → same order (double-click / network retry safe).
    const prior = await db.one(`SELECT * FROM "PaymentOrder" WHERE "userId"=$1 AND "idempotencyKey"=$2`, [userId, idem]);
    if (prior?.gateway === "free") return { free: true, freeReason: prior.freeReason, order: { id: prior.id, status: prior.status, productCode: prior.productCode, targetRef: prior.targetRef, analysisId: prior.analysisId } };
    if (prior) return checkoutPayload(c, prior);
    const q: any = await quote(userId, product, c.body);
    if (q.amountPaise === 0) {
      const o = await fulfilFree(userId, product, q, idem, q.freeReason, { grantDays: q.grantDays, creditId: q.creditId });
      return { free: true, freeReason: q.freeReason, order: { id: o.id, status: o.status, productCode: o.productCode, targetRef: o.targetRef, analysisId: o.analysisId } };
    }
    const rz = gateway();
    // Reuse a still-open order for the same purchase instead of creating a second one.
    const open = await db.one(`SELECT * FROM "PaymentOrder" WHERE "userId"=$1 AND "productCode"=$2 AND "targetRef"=$3 AND status IN ('CREATED','ATTEMPTED','PAID')`, [userId, product, q.targetRef]);
    if (open?.status === "PAID") throw new HttpError(409, "ALREADY_PAID", "You have already paid for this.");
    if (open && open.amountPaise === q.amountPaise && Date.now() - open.createdAt.getTime() < 6 * 3600_000) return checkoutPayload(c, open);
    if (open) await db.query(`UPDATE "PaymentOrder" SET status='EXPIRED' WHERE id=$1 AND status IN ('CREATED','ATTEMPTED')`, [open.id]);
    const id = randomUUID();
    const order = await db.one(`INSERT INTO "PaymentOrder"(id,"userId","productCode","targetRef","idempotencyKey","amountPaise","listPricePaise","creditPaise","discountCode","analysisId")
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`, [id, userId, product, q.targetRef, idem, q.amountPaise, q.listPricePaise, q.creditPaise, q.discountCode, q.analysisId ?? null]);
    try {
      const g = await rz.createOrder({ amountPaise: q.amountPaise, receipt: id, notes: { product, userId } });
      const updated = await db.one(`UPDATE "PaymentOrder" SET "gatewayOrderId"=$2 WHERE id=$1 RETURNING *`, [id, g.id]);
      return checkoutPayload(c, updated);
    } catch (e) {
      await db.query(`UPDATE "PaymentOrder" SET status='FAILED' WHERE id=$1`, [id]);
      log({ level: "error", msg: "razorpay createOrder failed", err: String(e) });
      throw new HttpError(502, "GATEWAY_ERROR", "Could not reach the payment gateway. Please try again.");
    }
  }

  async function checkoutPayload(c: Ctx, o: any) {
    if (o.status === "PAID") throw new HttpError(409, "ALREADY_PAID", "You have already paid for this.");
    if (!o.gatewayOrderId) throw new HttpError(409, "ORDER_FAILED", "This payment attempt failed. Please start again.");
    const u = await db.one(`SELECT "fullName", email, mobile FROM "User" WHERE id=$1`, [c.user!.id]);
    const lang = (c.user!.preferredLanguage ?? "en") as "en";
    return {
      orderId: o.id, gatewayOrderId: o.gatewayOrderId, keyId: config.razorpay.keyId, amountPaise: o.amountPaise, currency: "INR",
      listPricePaise: o.listPricePaise, creditPaise: o.creditPaise, product: o.productCode,
      name: "Saptara", description: PLAN_LABEL[o.productCode as Product][lang],
      prefill: { name: u!.fullName, email: u!.email ?? undefined, contact: u!.mobile ?? undefined },
      image: config.appUrl.startsWith("https://") ? `${config.appUrl.replace(/\/$/, "")}/icons/app-icon-512.png` : undefined,
    };
  }

  // ───── the single fulfilment path ─────
  async function processPayment(payment: RazorpayPayment, source: "checkout" | "webhook", signatureVerified: boolean) {
    const result = await db.tx(async (t) => {
      const o = await t.one(`SELECT * FROM "PaymentOrder" WHERE "gatewayOrderId"=$1 FOR UPDATE`, [payment.order_id]);
      if (!o) return { action: "UNKNOWN_ORDER" as const };
      const paidBy = await t.one(`SELECT "gatewayPaymentId" FROM "PaymentTransaction" WHERE "orderId"=$1 AND status='CAPTURED' ORDER BY "createdAt" LIMIT 1`, [o.id]);
      const snap: OrderSnapshot = { id: o.id, gatewayOrderId: o.gatewayOrderId, amountPaise: o.amountPaise, status: o.status, paidByPaymentId: paidBy?.gatewayPaymentId ?? null };
      const d = decide(snap, payment);
      const txStatus = payment.status === "captured" ? "CAPTURED" : payment.status === "failed" ? "FAILED" : payment.status === "authorized" ? "AUTHORIZED" : payment.status === "refunded" ? "REFUNDED" : "CREATED";
      const vpa = payment.vpa ? payment.vpa.replace(/^(.{2}).*(@.*)$/, "$1***$2") : null;
      const txn = await t.one(`INSERT INTO "PaymentTransaction"("orderId","gatewayPaymentId",status,method,"vpaMasked","cardLast4","cardNetwork",bank,"amountPaise","feePaise","taxPaise","errorCode","errorDescription","signatureVerified",raw)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
        ON CONFLICT ("gatewayPaymentId") DO UPDATE SET status=CASE WHEN "PaymentTransaction".status IN ('CAPTURED','REFUNDED') AND EXCLUDED.status NOT IN ('REFUNDED') THEN "PaymentTransaction".status ELSE EXCLUDED.status END,
          "signatureVerified"="PaymentTransaction"."signatureVerified" OR EXCLUDED."signatureVerified", "updatedAt"=now()
        RETURNING id`, [o.id, payment.id, txStatus, payment.method ?? null, vpa, payment.card?.last4 ?? null, payment.card?.network ?? null, payment.bank ?? null,
        payment.amount, payment.fee ?? null, payment.tax ?? null, payment.error_code ?? null, payment.error_description?.slice(0, 400) ?? null, signatureVerified,
        { id: payment.id, status: payment.status, method: payment.method, amount: payment.amount, source }]);
      if (d.action === "FULFIL") {
        await t.query(`UPDATE "PaymentOrder" SET status='PAID', "fulfilledAt"=now() WHERE id=$1`, [o.id]);
        await handlers.get(o.productCode)!.grant(t, o);
        if (o.discountCode) await t.query(`UPDATE "DiscountCode" SET redeemed=redeemed+1 WHERE code=$1`, [o.discountCode]);
        const u = await t.one(`SELECT "fullName" FROM "User" WHERE id=$1`, [o.userId]);
        const now = new Date(); const fyStart = now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
        const seq = await t.one(`SELECT nextval('invoice_seq') AS n`);
        const split = gstInclusiveSplit(o.amountPaise);
        await t.query(`INSERT INTO "Invoice"(number,"orderId","userId","billedName","taxablePaise","gstPaise","totalPaise") VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [`SPT/${fyStart}-${String(fyStart + 1).slice(2)}/${String(seq!.n).padStart(6, "0")}`, o.id, o.userId, u!.fullName, split.taxablePaise, split.gstPaise, split.totalPaise]);
      } else if (d.action === "RECORD_FAILURE") {
        await t.query(`UPDATE "PaymentOrder" SET status='FAILED' WHERE id=$1 AND status IN ('CREATED','ATTEMPTED')`, [o.id]);
      } else if (d.action === "WAIT") {
        await t.query(`UPDATE "PaymentOrder" SET status='ATTEMPTED' WHERE id=$1 AND status='CREATED'`, [o.id]);
      } else if (d.action === "REJECT") {
        log({ level: "error", msg: "payment rejected", reason: d.reason, order: o.id, payment: payment.id });
      }
      return { action: d.action, order: o, txnId: txn!.id, reason: (d as any).reason };
    });

    if (result.action === "FULFIL") {
      const o = result.order;
      await notifier.notify(o.userId, "PAYMENT_SUCCESS",
        { en: "Payment successful", ta: "பணம் செலுத்துதல் வெற்றி", ml: "പേയ്‌മെന്റ് വിജയിച്ചു" },
        { en: `₹${(o.amountPaise / 100).toFixed(2)} received for ${PLAN_LABEL[o.productCode as Product].en}.`, ta: `${PLAN_LABEL[o.productCode as Product].ta}க்கு ₹${(o.amountPaise / 100).toFixed(2)} பெறப்பட்டது.`, ml: `${PLAN_LABEL[o.productCode as Product].ml}ന് ₹${(o.amountPaise / 100).toFixed(2)} ലഭിച്ചു.` },
        { link: "/app/payments", orderId: o.id });
    } else if (result.action === "RECORD_FAILURE" && source === "webhook") {
      await notifier.notify(result.order.userId, "PAYMENT_FAILED",
        { en: "Payment failed", ta: "பணம் செலுத்துதல் தோல்வி", ml: "പേയ്‌മെന്റ് പരാജയപ്പെട്ടു" },
        { en: "Your payment did not go through. No money was taken for this attempt; you can retry from Payment history.", ta: "உங்கள் பணம் செலுத்துதல் நிறைவடையவில்லை. மீண்டும் முயற்சிக்கலாம்.", ml: "നിങ്ങളുടെ പേയ്‌മെന്റ് പൂർത്തിയായില്ല. വീണ്ടും ശ്രമിക്കാം." },
        { link: "/app/payments", orderId: result.order.id });
    } else if (result.action === "REFUND_DUPLICATE") {
      await refund(result.order.id, payment.id, payment.amount, "Automatic refund: duplicate payment for an already-paid order", null).catch((e) => log({ level: "error", msg: "duplicate auto-refund failed", err: String(e) }));
    }
    return result;
  }

  async function refund(orderId: string, gatewayPaymentId: string, amountPaise: number, reason: string, adminId: string | null, ip?: string) {
    const txn = await db.one(`SELECT t.*, o."amountPaise" AS "orderAmount" FROM "PaymentTransaction" t JOIN "PaymentOrder" o ON o.id=t."orderId" WHERE t."gatewayPaymentId"=$1 AND t."orderId"=$2 AND t.status='CAPTURED'`, [gatewayPaymentId, orderId]);
    if (!txn) throw bad("NOT_REFUNDABLE", "No captured payment to refund.");
    const already = await db.one(`SELECT coalesce(sum("amountPaise"),0)::int AS s FROM "Refund" WHERE "transactionId"=$1 AND status<>'FAILED'`, [txn.id]);
    if (amountPaise < 100 || amountPaise + already!.s > txn.amountPaise) throw bad("REFUND_AMOUNT", "Refund amount exceeds the refundable balance.");
    const row = await db.one(`INSERT INTO "Refund"("orderId","transactionId","amountPaise",reason,"initiatedBy") VALUES ($1,$2,$3,$4,$5) RETURNING id`, [orderId, txn.id, amountPaise, reason.slice(0, 200), adminId]);
    try {
      const r = await gateway().refund({ paymentId: gatewayPaymentId, amountPaise, reason, receipt: row!.id });
      await db.query(`UPDATE "Refund" SET "gatewayRefundId"=$2 WHERE id=$1 AND "gatewayRefundId" IS NULL`, [row!.id, r.id]);
      if (r.status === "processed") await onRefundProcessed(r.id, row!.id);
    } catch (e) {
      await db.query(`UPDATE "Refund" SET status='FAILED' WHERE id=$1`, [row!.id]);
      throw new HttpError(502, "GATEWAY_ERROR", "Refund request failed at the gateway: " + String((e as any)?.body?.error?.description ?? e));
    }
    if (adminId) await audit(db, adminId, "REFUND_ISSUED", "PaymentOrder", orderId, null, { amountPaise, reason, refundId: row!.id }, ip);
    return db.one(`SELECT * FROM "Refund" WHERE id=$1`, [row!.id]);
  }

  async function onRefundProcessed(gatewayRefundId: string, receipt?: string) {
    await db.tx(async (t) => {
      // Match on the gateway refund id, or on our own id sent as the refund receipt (the webhook can
      // arrive before we have stored the gateway id).
      const r = await t.one(`UPDATE "Refund" SET status='PROCESSED', "gatewayRefundId"=$1 WHERE ("gatewayRefundId"=$1 OR ($2::text IS NOT NULL AND id::text=$2)) AND status<>'PROCESSED' RETURNING *`, [gatewayRefundId, receipt ?? null]);
      if (!r) return;
      const o = await t.one(`SELECT * FROM "PaymentOrder" WHERE id=$1 FOR UPDATE`, [r.orderId]);
      if (!o) return;
      const total = await t.one(`SELECT coalesce(sum("amountPaise"),0)::int AS s FROM "Refund" WHERE "orderId"=$1 AND status='PROCESSED'`, [o.id]);
      const paidTotal = await t.one(`SELECT coalesce(sum("amountPaise"),0)::int AS s FROM "PaymentTransaction" WHERE "orderId"=$1 AND status IN ('CAPTURED','REFUNDED')`, [o.id]);
      const isDuplicateRefund = paidTotal!.s > o.amountPaise && total!.s <= paidTotal!.s - o.amountPaise;
      if (isDuplicateRefund) return; // refund of an extra payment; the purchase itself stands
      const full = total!.s >= o.amountPaise;
      await t.query(`UPDATE "PaymentOrder" SET status=$2 WHERE id=$1`, [o.id, full ? "REFUNDED" : "PARTIALLY_REFUNDED"]);
      if (full) {
        await t.query(`UPDATE "PaymentTransaction" SET status='REFUNDED' WHERE id=$1`, [r.transactionId]);
        await handlers.get(o.productCode)!.revoke?.(t, o);
      }
      await notifier.notify(o.userId, "REFUND", { en: "Refund processed", ta: "பணம் திருப்பி அளிக்கப்பட்டது", ml: "റീഫണ്ട് പൂർത്തിയായി" },
        { en: `₹${(r.amountPaise / 100).toFixed(2)} has been refunded to your original payment method.`, ta: `₹${(r.amountPaise / 100).toFixed(2)} உங்கள் கணக்கிற்குத் திருப்பி அளிக்கப்பட்டது.`, ml: `₹${(r.amountPaise / 100).toFixed(2)} നിങ്ങളുടെ അക്കൗണ്ടിലേക്ക് തിരികെ നൽകി.` }, { link: "/app/payments" });
    });
  }

  async function onWebhookEvent(evt: { type: string; payload: any }) {
    const p = evt.payload?.payload ?? {};
    switch (evt.type) {
      case "payment.captured": case "payment.failed": case "order.paid":
        if (p.payment?.entity?.order_id) await processPayment(p.payment.entity, "webhook", true);
        break;
      case "refund.processed": if (p.refund?.entity?.id) await onRefundProcessed(p.refund.entity.id, p.refund.entity.receipt); break;
      case "refund.failed": if (p.refund?.entity?.id) await db.query(`UPDATE "Refund" SET status='FAILED' WHERE "gatewayRefundId"=$1`, [p.refund.entity.id]); break;
      case "subscription.charged": {
        const s = p.subscription?.entity, pay = p.payment?.entity;
        if (!s?.id || !pay?.id) break;
        await db.tx(async (t) => {
          const sub = await t.one(`SELECT * FROM "UserSubscription" WHERE "razorpaySubscriptionId"=$1 FOR UPDATE`, [s.id]);
          if (!sub) return;
          const seen = await t.one(`SELECT 1 FROM "PaymentTransaction" WHERE "gatewayPaymentId"=$1`, [pay.id]);
          if (seen) return; // replay
          const plan = sub.planCode as Product;
          const order = await t.one(`INSERT INTO "PaymentOrder"("userId","productCode","targetRef","idempotencyKey","amountPaise","listPricePaise",status,"gatewayOrderId","fulfilledAt")
            VALUES ($1,$2,$3,$4,$5,$5,'PAID',$6,now()) RETURNING *`, [sub.userId, plan, `autorenew:${pay.id}`, `ar_${pay.id}`.slice(0, 64), pay.amount, pay.order_id ?? null]);
          await t.query(`INSERT INTO "PaymentTransaction"("orderId","gatewayPaymentId",status,method,"amountPaise","signatureVerified",raw) VALUES ($1,$2,'CAPTURED',$3,$4,true,$5)`,
            [order!.id, pay.id, pay.method ?? null, pay.amount, { id: pay.id, source: "subscription.charged" }]);
          const p2 = nextPeriod(plan as "LEGACY_SEARCH" | "AI_MATRIMONY", new Date(), sub.expiresAt > new Date() ? sub.expiresAt : null);
          await t.query(`UPDATE "UserSubscription" SET "expiresAt"=$2, status='ACTIVE', "remindedAt"=NULL WHERE id=$1`, [sub.id, p2.expiresAt]);
          const split = gstInclusiveSplit(pay.amount); const seq = await t.one(`SELECT nextval('invoice_seq') AS n`);
          const now = new Date(); const fy = now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
          const u = await t.one(`SELECT "fullName" FROM "User" WHERE id=$1`, [sub.userId]);
          await t.query(`INSERT INTO "Invoice"(number,"orderId","userId","billedName","taxablePaise","gstPaise","totalPaise") VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [`SPT/${fy}-${String(fy + 1).slice(2)}/${String(seq!.n).padStart(6, "0")}`, order!.id, sub.userId, u!.fullName, split.taxablePaise, split.gstPaise, split.totalPaise]);
        });
        break;
      }
      case "subscription.activated": {
        const s = p.subscription?.entity;
        if (s?.id) await db.query(`UPDATE "UserSubscription" SET "autoRenew"=true WHERE "razorpaySubscriptionId"=$1`, [s.id]);
        break;
      }
      case "subscription.cancelled": case "subscription.halted": case "subscription.completed": {
        const s = p.subscription?.entity;
        if (s?.id) await db.query(`UPDATE "UserSubscription" SET "autoRenew"=false WHERE "razorpaySubscriptionId"=$1`, [s.id]);
        break;
      }
    }
  }

  // ───── scheduled jobs ─────
  async function expireAndRemind() {
    const expired = await db.query(`UPDATE "UserSubscription" SET status='EXPIRED' WHERE status='ACTIVE' AND "expiresAt" <= now() RETURNING "userId","planCode"`);
    for (const s of expired) await notifier.notify(s.userId, "SUB_EXPIRED", { en: "Subscription expired", ta: "சந்தா காலாவதியானது", ml: "സബ്സ്ക്രിപ്ഷൻ കാലഹരണപ്പെട്ടു" },
      { en: `${PLAN_LABEL[s.planCode as Product].en} has expired. Renew any time from My Subscription.`, ta: `${PLAN_LABEL[s.planCode as Product].ta} காலாவதியானது. எப்போது வேண்டுமானாலும் புதுப்பிக்கலாம்.`, ml: `${PLAN_LABEL[s.planCode as Product].ml} കാലഹരണപ്പെട്ടു. എപ്പോൾ വേണമെങ്കിലും പുതുക്കാം.` }, { link: "/app/subscription" });
    const soon = await db.query(`UPDATE "UserSubscription" SET "remindedAt"=now() WHERE status='ACTIVE' AND "autoRenew"=false AND "remindedAt" IS NULL AND "expiresAt" <= now() + interval '3 days' RETURNING "userId","planCode","expiresAt"`);
    for (const s of soon) await notifier.notify(s.userId, "SUB_EXPIRING", { en: "Subscription ending soon", ta: "சந்தா விரைவில் முடிகிறது", ml: "സബ്സ്ക്രിപ്ഷൻ ഉടൻ അവസാനിക്കും" },
      { en: `${PLAN_LABEL[s.planCode as Product].en} ends on ${istDate(s.expiresAt)}. It will not renew automatically.`, ta: `${PLAN_LABEL[s.planCode as Product].ta} ${istDate(s.expiresAt)} அன்று முடிகிறது. தானாகப் புதுப்பிக்கப்படாது.`, ml: `${PLAN_LABEL[s.planCode as Product].ml} ${istDate(s.expiresAt)}ന് അവസാനിക്കും. സ്വയമേവ പുതുക്കില്ല.` }, { link: "/app/subscription" });
    // orders abandoned for >24h are closed so the user can start fresh
    await db.query(`UPDATE "PaymentOrder" SET status='EXPIRED' WHERE status IN ('CREATED','ATTEMPTED') AND "createdAt" < now() - interval '24 hours'`);
    return { expired: expired.length, reminded: soon.length };
  }

  async function invoiceHtml(invoiceId: string, userId: string | null) {
    const inv = await db.one(`SELECT i.*, o."productCode", o."listPricePaise", o."creditPaise", o."discountCode", u.email, u.mobile FROM "Invoice" i JOIN "PaymentOrder" o ON o.id=i."orderId" JOIN "User" u ON u.id=i."userId" WHERE i.id=$1 ${userId ? `AND i."userId"=$2` : ""}`, userId ? [invoiceId, userId] : [invoiceId]);
    if (!inv) throw notFound("Invoice not found");
    const rs = (p: number) => "₹" + (p / 100).toFixed(2);
    return `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${esc(inv.number)}</title><style>${REPORT_CSS}</style></head><body>
      <div class="brand"><div><h1>Saptara</h1><div class="muted">${esc(config.company.name)}${config.company.gstin ? " · GSTIN " + esc(config.company.gstin) : ""}<br>${esc(config.company.address)}</div></div>
      <div style="text-align:right"><b>Tax invoice</b><br>${esc(inv.number)}<br>${istDate(inv.issuedAt)}</div></div>
      <p><b>Billed to:</b> ${esc(inv.billedName)}<br><span class="muted">${esc(inv.email ?? "")} ${esc(inv.mobile ?? "")}</span></p>
      <table><tr><th>Description</th><th style="text-align:right">Amount</th></tr>
      <tr><td>${esc(PLAN_LABEL[inv.productCode as Product].en)} (SAC 999799)</td><td style="text-align:right">${rs(inv.listPricePaise)}</td></tr>
      ${inv.creditPaise ? `<tr><td>Credit for unused plan</td><td style="text-align:right">−${rs(inv.creditPaise)}</td></tr>` : ""}
      ${inv.totalPaise < inv.listPricePaise - inv.creditPaise ? `<tr><td>Offer ${esc(inv.discountCode)}</td><td style="text-align:right">−${rs(inv.listPricePaise - inv.creditPaise - inv.totalPaise)}</td></tr>` : ""}
      <tr><td>Taxable value</td><td style="text-align:right">${rs(inv.taxablePaise)}</td></tr>
      <tr><td>GST @ 18% (included)</td><td style="text-align:right">${rs(inv.gstPaise)}</td></tr>
      <tr><th>Total paid</th><th style="text-align:right">${rs(inv.totalPaise)}</th></tr></table>
      <p class="disclaimer">GST treatment (CGST+SGST vs IGST by place of supply) must be confirmed with your accountant before going live. This invoice was generated electronically.</p></body></html>`;
  }

  function routes(r: Router) {
    r.get("/api/plans", async () => db.query(`SELECT code, "billingType", "pricePaise", "periodDays", tier, names, features, "isActive" FROM "SubscriptionPlan" WHERE "isActive" ORDER BY tier, "pricePaise"`));
    r.get("/api/billing/config", async () => ({ paymentsEnabled: paymentsConfigured(), keyId: config.razorpay.keyId || null, autoRenewAvailable: !!(config.razorpay.planLegacy && config.razorpay.planAi) }));
    r.post("/api/billing/quote", async (c) => {
      const v = new V(c.body); const product = v.oneOf("product", ["DAILY_PREDICTION", "MATCH_ANALYSIS", "LEGACY_SEARCH", "AI_MATRIMONY", "CONSULTATION"] as const); v.done();
      const q = await quote(c.user!.id, product, c.body);
      return { product, amountPaise: q.amountPaise, listPricePaise: q.listPricePaise, creditPaise: q.creditPaise, discountCode: q.discountCode, description: q.description, label: q.label, freeReason: (q as any).freeReason ?? null, grantDays: (q as any).grantDays ?? null };
    }, { auth: true });
    r.post("/api/checkout", createCheckout, { auth: true, rate: ["checkout", 20] });
    r.get("/api/billing/free", async (c) => {
      const out: Record<string, unknown> = {};
      for (const product of ["DAILY_PREDICTION", "MATCH_ANALYSIS", "LEGACY_SEARCH", "AI_MATRIMONY"] as Product[]) out[product] = await db.tx((t) => freeAccess(t, c.user!.id, product, ""));
      const credits = await db.query(`SELECT "productCode", remaining, "expiresAt", reason FROM "FreeCredit" WHERE "userId"=$1 AND remaining>0 AND ("expiresAt" IS NULL OR "expiresAt">now())`, [c.user!.id]);
      return { free: out, credits };
    }, { auth: true });
    r.get("/api/billing/coupons", async (c) => db.query(`SELECT code, "amountOffPaise", "percentOff", "appliesTo"::text[] AS "appliesTo", "validUntil", note FROM "DiscountCode"
      WHERE "userId"=$1 AND "isActive" AND now() < "validUntil" AND ("maxRedemptions" IS NULL OR redeemed < "maxRedemptions") ORDER BY "validUntil"`, [c.user!.id]), { auth: true });
    r.post("/api/checkout/verify", async (c) => {
      const v = new V(c.body);
      const orderId = v.str("razorpay_order_id", { max: 40 }); const paymentId = v.str("razorpay_payment_id", { max: 40 }); const signature = v.str("razorpay_signature", { max: 128 });
      v.done();
      const o = await db.one(`SELECT id, "userId" FROM "PaymentOrder" WHERE "gatewayOrderId"=$1`, [orderId]);
      if (!o || o.userId !== c.user!.id) throw notFound("Order not found");
      if (!verifyPaymentSignature({ orderId, paymentId, signature }, config.razorpay.keySecret)) throw bad("BAD_SIGNATURE", "Payment could not be verified.");
      // Signature proves the IDs came from Razorpay; the payment status/amount comes from Razorpay's API.
      const payment = await gateway().fetchPayment(paymentId);
      const res = await processPayment(payment, "checkout", true);
      const order = await db.one(`SELECT id, status, "productCode", "targetRef", "analysisId" FROM "PaymentOrder" WHERE id=$1`, [o.id]);
      return { result: res.action, order };
    }, { auth: true });
    r.post("/api/checkout/failed", async (c) => {
      // Informational only (user closed checkout / bank declined). Never changes paid state.
      const v = new V(c.body); const orderId = v.str("orderId", { max: 40 }); v.done();
      await db.query(`UPDATE "PaymentOrder" SET status='ATTEMPTED' WHERE id=$1 AND "userId"=$2 AND status='CREATED'`, [orderId, c.user!.id]);
      return { ok: true };
    }, { auth: true });
    r.get("/api/checkout/orders/:id", async (c) => {
      const o = await db.one(`SELECT id, status, "productCode", "targetRef", "analysisId", "amountPaise" FROM "PaymentOrder" WHERE id=$1 AND "userId"=$2`, [c.params.id, c.user!.id]);
      if (!o) throw notFound();
      return o;
    }, { auth: true });

    r.post("/api/webhooks/razorpay", async (c) => {
      if (!paymentsConfigured()) throw new HttpError(503, "PAYMENTS_NOT_CONFIGURED");
      const out = await handleWebhook(
        { rawBody: c.rawBody!, signature: c.req.headers["x-razorpay-signature"], eventId: c.req.headers["x-razorpay-event-id"] },
        {
          verify: (raw, sig) => verifyWebhookSignature(raw, sig, config.razorpay.webhookSecret),
          store: { async recordOnce(eventId, eventType, payload, ok) {
            const r = await db.query(`INSERT INTO "PaymentWebhook"(gateway,"eventId","eventType","signatureOk",payload) VALUES ('razorpay',$1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id`, [eventId, eventType, ok, payload ?? {}]);
            return r.length > 0;
          } },
          enqueue: async (evt) => {
            try { await onWebhookEvent(evt); await db.query(`UPDATE "PaymentWebhook" SET "processedAt"=now() WHERE gateway='razorpay' AND "eventId"=$1`, [evt.eventId]); }
            catch (e) {
              await db.query(`UPDATE "PaymentWebhook" SET error=$2 WHERE gateway='razorpay' AND "eventId"=$1`, [evt.eventId, String(e).slice(0, 400)]);
              // let Razorpay retry: remove the dedupe row so the next delivery is processed
              await db.query(`DELETE FROM "PaymentWebhook" WHERE gateway='razorpay' AND "eventId"=$1 AND "processedAt" IS NULL`, [evt.eventId]);
              throw e;
            }
          },
        });
      c.res.statusCode = out.status;
      return { result: out.result };
    }, { raw: true, csrf: false, maxBody: 256_000 });

    r.get("/api/billing/subscriptions", async (c) => db.query(`SELECT s.id, s."planCode", s.status, s."startsAt", s."expiresAt", s."autoRenew", s."cancelledAt", p."pricePaise", p.names
        FROM "UserSubscription" s JOIN "SubscriptionPlan" p ON p.code=s."planCode" WHERE s."userId"=$1 ORDER BY s."createdAt" DESC`, [c.user!.id]), { auth: true });
    r.post("/api/billing/subscriptions/:id/cancel-autorenew", async (c) => {
      const s = await db.one(`SELECT * FROM "UserSubscription" WHERE id=$1 AND "userId"=$2`, [c.params.id, c.user!.id]);
      if (!s) throw notFound();
      if (s.razorpaySubscriptionId && s.autoRenew) await gateway().cancelSubscription(s.razorpaySubscriptionId, true);
      await db.query(`UPDATE "UserSubscription" SET "autoRenew"=false WHERE id=$1`, [s.id]);
      return { ok: true, activeUntil: s.expiresAt };
    }, { auth: true });
    r.post("/api/billing/autorenew", async (c) => {
      const v = new V(c.body); const plan = v.oneOf("plan", ["LEGACY_SEARCH", "AI_MATRIMONY"] as const); v.done();
      const planId = plan === "LEGACY_SEARCH" ? config.razorpay.planLegacy : config.razorpay.planAi;
      if (!planId) throw new HttpError(503, "AUTORENEW_UNAVAILABLE", "Automatic renewal is not available. Please renew manually.");
      const sub = await activeSub(db, c.user!.id, plan);
      if (!sub) throw bad("NO_ACTIVE_PLAN", "Buy the plan first; you can then turn on automatic renewal.");
      const rs = await gateway().createSubscription({ planId, totalCount: 12, startAt: Math.floor(sub.expiresAt.getTime() / 1000), notes: { userId: c.user!.id, subId: sub.id } });
      await db.query(`UPDATE "UserSubscription" SET "razorpaySubscriptionId"=$2 WHERE id=$1`, [sub.id, rs.id]);
      return { subscriptionId: rs.id, keyId: config.razorpay.keyId, firstChargeOn: istDate(sub.expiresAt) };
    }, { auth: true });
    r.post("/api/billing/autorenew/verify", async (c) => {
      const v = new V(c.body); const paymentId = v.str("razorpay_payment_id"); const subscriptionId = v.str("razorpay_subscription_id"); const signature = v.str("razorpay_signature"); v.done();
      if (!verifySubscriptionSignature({ paymentId, subscriptionId, signature }, config.razorpay.keySecret)) throw bad("BAD_SIGNATURE", "Could not verify the mandate.");
      await db.query(`UPDATE "UserSubscription" SET "autoRenew"=true WHERE "razorpaySubscriptionId"=$1 AND "userId"=$2`, [subscriptionId, c.user!.id]);
      return { ok: true };
    }, { auth: true });

    r.get("/api/billing/payments", async (c) => db.query(`SELECT o.id, o."productCode", o."targetRef", o."amountPaise", o.status, o."createdAt", o."fulfilledAt", o."analysisId", o."freeReason",
        (SELECT json_agg(json_build_object('id',t."gatewayPaymentId",'status',t.status,'method',t.method,'error',t."errorDescription",'at',t."createdAt") ORDER BY t."createdAt") FROM "PaymentTransaction" t WHERE t."orderId"=o.id) AS attempts,
        (SELECT json_build_object('id',i.id,'number',i.number) FROM "Invoice" i WHERE i."orderId"=o.id) AS invoice,
        (SELECT json_agg(json_build_object('amountPaise',r."amountPaise",'status',r.status,'at',r."createdAt")) FROM "Refund" r WHERE r."orderId"=o.id) AS refunds
      FROM "PaymentOrder" o WHERE o."userId"=$1 ORDER BY o."createdAt" DESC LIMIT 200`, [c.user!.id]), { auth: true });
    r.get("/api/billing/invoices/:id", async (c) => {
      const html = await invoiceHtml(c.params.id, c.user!.id);
      const pdf = c.query.get("format") === "pdf" ? await htmlToPdf(html) : null;
      c.res.setHeader("Content-Type", pdf ? "application/pdf" : "text/html; charset=utf-8");
      if (pdf) c.res.setHeader("Content-Disposition", `attachment; filename="saptara-invoice.pdf"`);
      c.res.end(pdf ?? html);
    }, { auth: true });
  }

  return { routes, giftCoupon, handlers, processPayment, refund, expireAndRemind, invoiceHtml, audit, onWebhookEvent, grantFree };
}
export type Billing = ReturnType<typeof makeBilling>;
