// Pure decision logic for "a payment happened, what do we do?". The API wraps these in a
// single DB transaction (SELECT … FOR UPDATE on the PaymentOrder row). Keeping the
// decisions pure means every edge case below is unit-tested without a database.

import type { RazorpayPayment } from "./razorpay.ts";

export type OrderStatus = "CREATED" | "ATTEMPTED" | "PAID" | "FAILED" | "EXPIRED" | "REFUNDED" | "PARTIALLY_REFUNDED";

export interface OrderSnapshot {
  id: string;
  gatewayOrderId: string;
  amountPaise: number;
  status: OrderStatus;
  /** gateway payment id that fulfilled this order, if any */
  paidByPaymentId: string | null;
}

export type Decision =
  | { action: "FULFIL" } // mark PAID, grant the product, create invoice, notify
  | { action: "ALREADY_FULFILLED" } // same payment seen again (callback + webhook, or replay)
  | { action: "REFUND_DUPLICATE"; reason: string } // a second, different payment captured for a paid order
  | { action: "RECORD_FAILURE" } // keep order open for retry; store error
  | { action: "WAIT" } // authorized/created: not final yet
  | { action: "REJECT"; reason: string }; // mismatch: alert, do not grant

/** Decide from the gateway's own view of the payment (fetched server-side or from a verified webhook). */
export function decide(order: OrderSnapshot, payment: RazorpayPayment): Decision {
  if (payment.order_id !== order.gatewayOrderId) return { action: "REJECT", reason: "ORDER_MISMATCH" };
  if (payment.currency !== "INR") return { action: "REJECT", reason: "CURRENCY_MISMATCH" };

  switch (payment.status) {
    case "failed":
      return order.status === "PAID" ? { action: "ALREADY_FULFILLED" } : { action: "RECORD_FAILURE" };
    case "created":
    case "authorized":
      return { action: "WAIT" }; // orders are created with auto-capture; capture event follows
    case "refunded":
      return { action: "ALREADY_FULFILLED" }; // refunds are driven by refund.* events
    case "captured":
      if (payment.amount !== order.amountPaise) return { action: "REJECT", reason: "AMOUNT_MISMATCH" };
      if (order.status === "PAID" || order.paidByPaymentId) {
        return order.paidByPaymentId === payment.id
          ? { action: "ALREADY_FULFILLED" }
          : { action: "REFUND_DUPLICATE", reason: "Order already paid by " + order.paidByPaymentId };
      }
      if (order.status === "REFUNDED" || order.status === "PARTIALLY_REFUNDED")
        return { action: "REFUND_DUPLICATE", reason: "Payment captured on a refunded order" };
      // CREATED / ATTEMPTED / FAILED (user retried after a failure) / EXPIRED (paid late) → grant
      return { action: "FULFIL" };
  }
}

/** Webhook events we act on; everything else is stored and acknowledged. */
export const HANDLED_EVENTS = new Set([
  "payment.captured", "payment.failed", "order.paid",
  "refund.processed", "refund.failed",
  "subscription.activated", "subscription.charged", "subscription.halted", "subscription.cancelled", "subscription.completed",
]);

export interface WebhookStore {
  /** Insert (gateway,eventId); returns false if it already existed (UNIQUE constraint). */
  recordOnce(eventId: string, eventType: string, payload: unknown, signatureOk: boolean): Promise<boolean>;
}

export type WebhookOutcome =
  | { status: 401; result: "BAD_SIGNATURE" }
  | { status: 200; result: "DUPLICATE" | "IGNORED" | "ACCEPTED" };

/**
 * Webhook entry point. Always answers fast; real work (decide + fulfil) is queued.
 * Bad signatures are still recorded (signatureOk=false) for audit but never processed.
 */
export async function handleWebhook(
  p: { rawBody: Buffer | string; signature: unknown; eventId: unknown },
  deps: { verify: (raw: Buffer | string, sig: unknown) => boolean; store: WebhookStore; enqueue: (evt: { eventId: string; type: string; payload: unknown }) => Promise<void> },
): Promise<WebhookOutcome> {
  const ok = deps.verify(p.rawBody, p.signature);
  let parsed: { event?: unknown } | null = null;
  try { parsed = JSON.parse(p.rawBody.toString()); } catch { /* recorded below */ }
  const eventId = typeof p.eventId === "string" && p.eventId.length > 0 && p.eventId.length <= 60 ? p.eventId : null;
  const type = typeof parsed?.event === "string" ? parsed.event : "unknown";
  if (!ok || !eventId || !parsed) {
    if (eventId) await deps.store.recordOnce(`unverified:${eventId}`, type, null, false);
    return { status: 401, result: "BAD_SIGNATURE" };
  }
  const fresh = await deps.store.recordOnce(eventId, type, parsed, true);
  if (!fresh) return { status: 200, result: "DUPLICATE" };
  if (!HANDLED_EVENTS.has(type)) return { status: 200, result: "IGNORED" };
  await deps.enqueue({ eventId, type, payload: parsed });
  return { status: 200, result: "ACCEPTED" };
}
