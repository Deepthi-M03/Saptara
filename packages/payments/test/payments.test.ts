import { test } from "node:test";
import assert from "node:assert/strict";
import {
  verifyPaymentSignature, verifyWebhookSignature, verifySubscriptionSignature,
  RazorpayClient, RazorpayError, decide, handleWebhook, quoteUpgrade, nextPeriod, istDate,
  gstInclusiveSplit, DEFAULT_PRICES, type OrderSnapshot, type RazorpayPayment, type WebhookStore,
} from "../src/index.ts";

// Vectors computed independently with: printf '…' | openssl dgst -sha256 -hmac '…'
const KEY_SECRET = "test_key_secret_abc";
const PAY_SIG = "0036eab709a719c150f2a532ec7a54d78555469fcdc58d3464670680deddaf8c";
const WH_SECRET = "whsec_test_789";
const WH_BODY = '{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_X1","order_id":"order_O1","amount":1000,"status":"captured"}}}}';
const WH_SIG = "0e676ef6f97881cd8284de22eb40342c119fd3a0cb34c15b074302975eb9c043";

// ───────── signatures ─────────

test("checkout signature: valid vector accepted (matches openssl)", () => {
  assert.equal(verifyPaymentSignature({ orderId: "order_RzpTest123", paymentId: "pay_RzpTest456", signature: PAY_SIG }, KEY_SECRET), true);
  assert.equal(verifyPaymentSignature({ orderId: "order_RzpTest123", paymentId: "pay_RzpTest456", signature: PAY_SIG.toUpperCase() }, KEY_SECRET), true);
});

test("checkout signature: tampering with any field, wrong secret, or junk is rejected", () => {
  const base = { orderId: "order_RzpTest123", paymentId: "pay_RzpTest456", signature: PAY_SIG };
  assert.equal(verifyPaymentSignature({ ...base, orderId: "order_RzpTest124" }, KEY_SECRET), false);
  assert.equal(verifyPaymentSignature({ ...base, paymentId: "pay_other" }, KEY_SECRET), false);
  assert.equal(verifyPaymentSignature({ ...base, signature: PAY_SIG.replace(/.$/, "0") }, KEY_SECRET), false);
  assert.equal(verifyPaymentSignature(base, "wrong_secret"), false);
  for (const junk of ["", "abc", "z".repeat(64), PAY_SIG + "00"]) assert.equal(verifyPaymentSignature({ ...base, signature: junk }, KEY_SECRET), false);
  assert.throws(() => verifyPaymentSignature(base, ""), /not configured/);
});

test("subscription signature uses payment_id|subscription_id order", () => {
  // same secret + same string as the checkout vector, so the expected value is PAY_SIG
  assert.equal(verifySubscriptionSignature({ paymentId: "order_RzpTest123", subscriptionId: "pay_RzpTest456", signature: PAY_SIG }, KEY_SECRET), true);
  assert.equal(verifySubscriptionSignature({ paymentId: "pay_RzpTest456", subscriptionId: "order_RzpTest123", signature: PAY_SIG }, KEY_SECRET), false);
});

test("webhook signature is over the raw body; re-serialised JSON fails", () => {
  assert.equal(verifyWebhookSignature(WH_BODY, WH_SIG, WH_SECRET), true);
  assert.equal(verifyWebhookSignature(Buffer.from(WH_BODY), WH_SIG, WH_SECRET), true);
  assert.equal(verifyWebhookSignature(JSON.stringify(JSON.parse(WH_BODY), null, 2), WH_SIG, WH_SECRET), false);
  assert.equal(verifyWebhookSignature(WH_BODY.replace("1000", "100"), WH_SIG, WH_SECRET), false);
  assert.equal(verifyWebhookSignature(WH_BODY, undefined, WH_SECRET), false);
});

// ───────── fulfilment decisions ─────────

const order = (o: Partial<OrderSnapshot> = {}): OrderSnapshot =>
  ({ id: "po_1", gatewayOrderId: "order_O1", amountPaise: 1000, status: "ATTEMPTED", paidByPaymentId: null, ...o });
const pay = (o: Partial<RazorpayPayment> = {}): RazorpayPayment =>
  ({ id: "pay_X1", order_id: "order_O1", amount: 1000, currency: "INR", status: "captured", ...o });

test("captured payment for an open order → FULFIL", () => {
  assert.deepEqual(decide(order(), pay()), { action: "FULFIL" });
  assert.deepEqual(decide(order({ status: "FAILED" }), pay()), { action: "FULFIL" }); // retry after failure
  assert.deepEqual(decide(order({ status: "EXPIRED" }), pay()), { action: "FULFIL" }); // paid late: honour it
});

test("same payment seen twice (callback + webhook / replay) → ALREADY_FULFILLED, never double-grant", () => {
  assert.deepEqual(decide(order({ status: "PAID", paidByPaymentId: "pay_X1" }), pay()), { action: "ALREADY_FULFILLED" });
});

test("a second, different captured payment on a paid order is auto-refunded", () => {
  const d = decide(order({ status: "PAID", paidByPaymentId: "pay_X1" }), pay({ id: "pay_X2" }));
  assert.equal(d.action, "REFUND_DUPLICATE");
});

test("amount, order or currency mismatch is rejected (never granted)", () => {
  assert.deepEqual(decide(order(), pay({ amount: 100 })), { action: "REJECT", reason: "AMOUNT_MISMATCH" });
  assert.deepEqual(decide(order(), pay({ order_id: "order_OTHER" })), { action: "REJECT", reason: "ORDER_MISMATCH" });
  assert.deepEqual(decide(order(), pay({ currency: "USD" })), { action: "REJECT", reason: "CURRENCY_MISMATCH" });
});

test("failed / pending payments do not grant", () => {
  assert.deepEqual(decide(order(), pay({ status: "failed" })), { action: "RECORD_FAILURE" });
  assert.deepEqual(decide(order(), pay({ status: "authorized" })), { action: "WAIT" });
  assert.deepEqual(decide(order(), pay({ status: "created" })), { action: "WAIT" });
  // a late failure event for an already-paid order changes nothing
  assert.deepEqual(decide(order({ status: "PAID", paidByPaymentId: "pay_X1" }), pay({ id: "pay_X9", status: "failed" })), { action: "ALREADY_FULFILLED" });
});

// ───────── webhook handler ─────────

function memoryStore(): WebhookStore & { rows: string[] } {
  const rows: string[] = [];
  return { rows, async recordOnce(id) { if (rows.includes(id)) return false; rows.push(id); return true; } };
}
const deps = (store: WebhookStore, queued: string[]) => ({
  verify: (raw: Buffer | string, sig: unknown) => verifyWebhookSignature(raw, sig, WH_SECRET),
  store, enqueue: async (e: { eventId: string }) => { queued.push(e.eventId); },
});

test("webhook: valid → queued once; duplicate delivery → acknowledged, not re-queued", async () => {
  const store = memoryStore(), queued: string[] = [];
  assert.deepEqual(await handleWebhook({ rawBody: WH_BODY, signature: WH_SIG, eventId: "evt_1" }, deps(store, queued)), { status: 200, result: "ACCEPTED" });
  assert.deepEqual(await handleWebhook({ rawBody: WH_BODY, signature: WH_SIG, eventId: "evt_1" }, deps(store, queued)), { status: 200, result: "DUPLICATE" });
  assert.deepEqual(queued, ["evt_1"]);
});

test("webhook: forged signature → 401, logged as unverified, nothing queued", async () => {
  const store = memoryStore(), queued: string[] = [];
  const r = await handleWebhook({ rawBody: WH_BODY, signature: "0".repeat(64), eventId: "evt_2" }, deps(store, queued));
  assert.deepEqual(r, { status: 401, result: "BAD_SIGNATURE" });
  assert.deepEqual(queued, []);
  assert.deepEqual(store.rows, ["unverified:evt_2"]);
  // and a forged copy does not "use up" the real event id
  assert.equal((await handleWebhook({ rawBody: WH_BODY, signature: WH_SIG, eventId: "evt_2" }, deps(store, queued))).result, "ACCEPTED");
});

test("webhook: missing event id → rejected", async () => {
  const r = await handleWebhook({ rawBody: WH_BODY, signature: WH_SIG, eventId: undefined }, deps(memoryStore(), []));
  assert.equal(r.status, 401);
});

// ───────── REST client (shape only; live calls need test keys + network) ─────────

test("client: createOrder sends integer paise in INR with Basic auth, rejects < ₹1", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fake = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ id: "order_1", amount: 1000, currency: "INR", receipt: "po_1", status: "created" }), { status: 200 });
  }) as unknown as typeof fetch;
  const c = new RazorpayClient("rzp_test_k", "s3cret", fake);
  const o = await c.createOrder({ amountPaise: 1000, receipt: "po_1" });
  assert.equal(o.id, "order_1");
  assert.equal(calls[0]!.url, "https://api.razorpay.com/v1/orders");
  assert.equal((calls[0]!.init.headers as Record<string, string>).Authorization, "Basic " + Buffer.from("rzp_test_k:s3cret").toString("base64"));
  assert.deepEqual(JSON.parse(calls[0]!.init.body as string), { amount: 1000, currency: "INR", receipt: "po_1", notes: {} });
  assert.throws(() => c.createOrder({ amountPaise: 99, receipt: "x" }), /≥ 100 paise/);
  assert.throws(() => c.createOrder({ amountPaise: 10.5, receipt: "x" }), /integer/);
});

test("client: gateway errors surface as RazorpayError with status", async () => {
  const fake = (async () => new Response(JSON.stringify({ error: { code: "BAD_REQUEST_ERROR" } }), { status: 400 })) as unknown as typeof fetch;
  await assert.rejects(new RazorpayClient("k", "s", fake).fetchPayment("pay_1"), (e: unknown) => e instanceof RazorpayError && e.status === 400);
  assert.throws(() => new RazorpayClient("", "s"), /credentials missing/);
});

// ───────── pricing ─────────

test("prices match the brief: ₹1, ₹10, ₹100/month, ₹300/month", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(DEFAULT_PRICES).map(([k, v]) => [k, v.pricePaise])),
    { DAILY_PREDICTION: 100, MATCH_ANALYSIS: 1000, LEGACY_SEARCH: 10000, AI_MATRIMONY: 30000 });
});

test("upgrade Legacy → AI with 20 of 30 days left: credit ₹66.66, pay ₹233.34", () => {
  const start = new Date("2026-11-01T00:00:00Z");
  const q = quoteUpgrade({ planCode: "LEGACY_SEARCH", startsAt: start, expiresAt: new Date("2026-12-01T00:00:00Z"), pricePaidPaise: 10000 },
    "AI_MATRIMONY", new Date("2026-11-11T00:00:00Z"));
  assert.equal(q.creditPaise, 6666);
  assert.equal(q.amountPaise, 23334);
  assert.equal(q.amountPaise + q.creditPaise, q.listPricePaise);
  assert.equal(q.expiresAt.toISOString(), "2026-12-11T00:00:00.000Z");
});

test("upgrade on day 1 credits the full ₹100; downgrade / expired are refused", () => {
  const s = { planCode: "LEGACY_SEARCH" as const, startsAt: new Date("2026-11-01T00:00:00Z"), expiresAt: new Date("2026-12-01T00:00:00Z"), pricePaidPaise: 10000 };
  assert.equal(quoteUpgrade(s, "AI_MATRIMONY", s.startsAt).amountPaise, 20000);
  assert.throws(() => quoteUpgrade({ ...s, planCode: "AI_MATRIMONY" }, "LEGACY_SEARCH", s.startsAt), /not an upgrade/);
  assert.throws(() => quoteUpgrade(s, "AI_MATRIMONY", new Date("2026-12-02T00:00:00Z")), /expired/);
});

test("early renewal stacks onto current expiry; late renewal starts now", () => {
  const now = new Date("2026-11-06T10:00:00Z");
  assert.equal(nextPeriod("LEGACY_SEARCH", now, new Date("2026-11-10T00:00:00Z")).expiresAt.toISOString(), "2026-12-10T00:00:00.000Z");
  assert.equal(nextPeriod("LEGACY_SEARCH", now, new Date("2026-11-01T00:00:00Z")).startsAt.toISOString(), now.toISOString());
  assert.throws(() => nextPeriod("MATCH_ANALYSIS", now, null), /not a monthly plan/);
});

test("daily prediction date is IST: 20:00 UTC on Nov 5 is already Nov 6 in India", () => {
  assert.equal(istDate(new Date("2026-11-05T20:00:00Z")), "2026-11-06");
  assert.equal(istDate(new Date("2026-11-05T18:00:00Z")), "2026-11-05");
});

test("GST-inclusive split sums exactly", () => {
  for (const p of [100, 1000, 10000, 30000, 23334]) {
    const s = gstInclusiveSplit(p);
    assert.equal(s.taxablePaise + s.gstPaise, p);
  }
  assert.deepEqual(gstInclusiveSplit(1000), { taxablePaise: 847, gstPaise: 153, totalPaise: 1000 });
});
