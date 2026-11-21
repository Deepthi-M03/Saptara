import { createHmac, timingSafeEqual } from "node:crypto";

// ───────── signatures (the only thing that lets a payment unlock anything) ─────────

function hmacHex(secret: string, data: string | Buffer): string {
  return createHmac("sha256", secret).update(data).digest("hex");
}

function safeEqualHex(expectedHex: string, givenHex: unknown): boolean {
  if (typeof givenHex !== "string" || !/^[0-9a-f]{64}$/i.test(givenHex)) return false;
  return timingSafeEqual(Buffer.from(expectedHex, "hex"), Buffer.from(givenHex.toLowerCase(), "hex"));
}

/** Checkout handler result: HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
export function verifyPaymentSignature(
  p: { orderId: string; paymentId: string; signature: string },
  keySecret: string,
): boolean {
  if (!keySecret) throw new Error("RAZORPAY_KEY_SECRET not configured");
  return safeEqualHex(hmacHex(keySecret, `${p.orderId}|${p.paymentId}`), p.signature);
}

/** Subscription checkout: HMAC_SHA256(payment_id + "|" + subscription_id, key_secret). */
export function verifySubscriptionSignature(
  p: { paymentId: string; subscriptionId: string; signature: string },
  keySecret: string,
): boolean {
  if (!keySecret) throw new Error("RAZORPAY_KEY_SECRET not configured");
  return safeEqualHex(hmacHex(keySecret, `${p.paymentId}|${p.subscriptionId}`), p.signature);
}

/**
 * Webhook: HMAC_SHA256(raw request body, webhook_secret) === X-Razorpay-Signature.
 * Must be computed over the RAW bytes. Re-serialised JSON will not match.
 */
export function verifyWebhookSignature(rawBody: Buffer | string, signature: unknown, webhookSecret: string): boolean {
  if (!webhookSecret) throw new Error("RAZORPAY_WEBHOOK_SECRET not configured");
  return safeEqualHex(hmacHex(webhookSecret, rawBody), signature);
}

// ───────── thin REST client (server-side only; secret never leaves the API) ─────────

export interface RazorpayOrder { id: string; amount: number; currency: string; receipt: string; status: string }
export interface RazorpayPayment {
  id: string; order_id: string; amount: number; currency: string;
  status: "created" | "authorized" | "captured" | "refunded" | "failed";
  method?: string; vpa?: string | null; bank?: string | null;
  card?: { last4?: string; network?: string } | null;
  fee?: number | null; tax?: number | null;
  error_code?: string | null; error_description?: string | null;
}
export interface RazorpayRefund { id: string; payment_id: string; amount: number; status: string }

export class RazorpayError extends Error {
  readonly status: number;
  readonly body: unknown;
  constructor(status: number, body: unknown) {
    super(`Razorpay API error ${status}`);
    this.status = status;
    this.body = body;
  }
}

export class RazorpayClient {
  private readonly auth: string;
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;
  constructor(keyId: string, keySecret: string, fetchImpl: typeof fetch = fetch, baseUrl = "https://api.razorpay.com/v1") {
    if (!keyId || !keySecret) throw new Error("Razorpay credentials missing (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET)");
    this.fetchImpl = fetchImpl;
    this.baseUrl = baseUrl;
    this.auth = "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  }

  // Idempotency is enforced on OUR side: one live PaymentOrder per purchase (DB partial unique
  // index) and receipt = PaymentOrder.id, so a retried request reuses the stored gateway order.
  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { Authorization: this.auth, "Content-Type": "application/json" };
    const res = await this.fetchImpl(this.baseUrl + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new RazorpayError(res.status, json);
    return json as T;
  }

  /** `receipt` = our PaymentOrder.id, so every gateway order maps back to exactly one of ours. */
  createOrder(p: { amountPaise: number; receipt: string; notes?: Record<string, string> }): Promise<RazorpayOrder> {
    if (!Number.isInteger(p.amountPaise) || p.amountPaise < 100) throw new Error("amount must be an integer ≥ 100 paise");
    return this.call("POST", "/orders", { amount: p.amountPaise, currency: "INR", receipt: p.receipt, notes: p.notes ?? {} });
  }
  fetchPayment(paymentId: string): Promise<RazorpayPayment> {
    return this.call("GET", `/payments/${encodeURIComponent(paymentId)}`);
  }
  refund(p: { paymentId: string; amountPaise: number; reason: string; receipt: string }): Promise<RazorpayRefund> {
    return this.call("POST", `/payments/${encodeURIComponent(p.paymentId)}/refund`,
      { amount: p.amountPaise, speed: "normal", notes: { reason: p.reason }, receipt: p.receipt });
  }
  /** Recurring plan via UPI AutoPay / card e-mandate. Customer authorises the mandate in checkout. */
  createSubscription(p: { planId: string; totalCount: number; startAt?: number; notes?: Record<string, string> }): Promise<{ id: string; status: string; short_url?: string }> {
    return this.call("POST", "/subscriptions", { plan_id: p.planId, total_count: p.totalCount, customer_notify: 1, ...(p.startAt ? { start_at: p.startAt } : {}), notes: p.notes ?? {} });
  }
  cancelSubscription(subscriptionId: string, atCycleEnd = true): Promise<unknown> {
    return this.call("POST", `/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, { cancel_at_cycle_end: atCycleEnd ? 1 : 0 });
  }
}
