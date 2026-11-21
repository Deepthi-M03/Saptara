// TEST DOUBLE ONLY — a local stand-in for Razorpay's REST API used by automated tests.
// It signs payments and webhooks with the configured test secrets exactly as Razorpay documents,
// so the production code paths (signature check, server-side fetch, webhook verification) run unchanged.
import http from "node:http";
import { createHmac, randomBytes } from "node:crypto";

export interface FakeOpts { keySecret: string; webhookSecret: string; webhookUrl: string }
export function startFakeRazorpay(o: FakeOpts) {
  const orders = new Map<string, any>(), payments = new Map<string, any>(), refunds = new Map<string, any>(), subs = new Map<string, any>();
  const id = (p: string) => `${p}_${randomBytes(7).toString("hex")}`;
  const deliveries: { event: string; status: number }[] = [];
  async function webhook(event: string, payload: any, { eventId = id("evt"), times = 1, badSig = false } = {}) {
    const body = JSON.stringify({ entity: "event", event, payload, created_at: Math.floor(Date.now() / 1000) });
    let status = 0;
    for (let i = 0; i < times; i++) {
      const sig = badSig ? "0".repeat(64) : createHmac("sha256", o.webhookSecret).update(body).digest("hex");
      const res = await fetch(o.webhookUrl, { method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": sig, "x-razorpay-event-id": eventId }, body });
      status = res.status; deliveries.push({ event, status });
    }
    return status;
  }
  /** Simulate a customer completing (or failing) checkout for an order. */
  async function pay(orderId: string, opts: { outcome?: "success" | "fail"; method?: string; amount?: number; webhook?: boolean; webhookTimes?: number } = {}) {
    const ord = orders.get(orderId); if (!ord) throw new Error("unknown order " + orderId);
    const p = { id: id("pay"), entity: "payment", order_id: orderId, amount: opts.amount ?? ord.amount, currency: "INR", method: opts.method ?? "upi", vpa: "asha@okicici",
      status: opts.outcome === "fail" ? "failed" : "captured", fee: 2, tax: 0, error_code: opts.outcome === "fail" ? "BAD_REQUEST_ERROR" : null, error_description: opts.outcome === "fail" ? "Payment declined by bank" : null };
    payments.set(p.id, p);
    if (p.status === "captured") ord.status = "paid";
    if (opts.webhook !== false) await webhook(p.status === "captured" ? "payment.captured" : "payment.failed", { payment: { entity: p } }, { times: opts.webhookTimes ?? 1 });
    const signature = createHmac("sha256", o.keySecret).update(`${orderId}|${p.id}`).digest("hex");
    return { razorpay_order_id: orderId, razorpay_payment_id: p.id, razorpay_signature: signature, payment: p };
  }
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
    const send = (s: number, j: unknown) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(j)); };
    const url = new URL(req.url!, "http://x"); const p = url.pathname;
    if (!String(req.headers.authorization).startsWith("Basic ") && !p.startsWith("/test/")) return send(401, { error: { code: "BAD_REQUEST_ERROR", description: "auth" } });
    let m;
    if (req.method === "POST" && p === "/v1/orders") { const ord = { id: id("order"), entity: "order", amount: body.amount, currency: body.currency, receipt: body.receipt, status: "created", notes: body.notes }; orders.set(ord.id, ord); return send(200, ord); }
    if (req.method === "GET" && (m = /^\/v1\/payments\/([^/]+)$/.exec(p))) { const pay = payments.get(m[1]!); return pay ? send(200, pay) : send(404, { error: { code: "BAD_REQUEST_ERROR", description: "not found" } }); }
    if (req.method === "POST" && (m = /^\/v1\/payments\/([^/]+)\/refund$/.exec(p))) {
      const pay = payments.get(m[1]!); if (!pay) return send(404, {});
      const r = { id: id("rfnd"), entity: "refund", payment_id: pay.id, amount: body.amount, status: "pending", receipt: body.receipt }; refunds.set(r.id, r);
      setTimeout(() => { r.status = "processed"; webhook("refund.processed", { refund: { entity: r }, payment: { entity: pay } }); }, 0); // deliberately races the API response
      return send(200, r);
    }
    if (req.method === "POST" && p === "/v1/subscriptions") { const s = { id: id("sub"), plan_id: body.plan_id, status: "created" }; subs.set(s.id, s); return send(200, s); }
    if (req.method === "POST" && (m = /^\/v1\/subscriptions\/([^/]+)\/cancel$/.exec(p))) { const s = subs.get(m[1]!); if (s) s.status = "cancelled"; return send(200, s ?? {}); }
    if (req.method === "POST" && p === "/test/pay") { try { const r = await pay(body.order_id, body); return send(200, r); } catch (e) { return send(400, { error: String(e) }); } }
    send(404, { error: { code: "NOT_FOUND" } });
  });
  return new Promise<{ url: string; close: () => void; pay: typeof pay; webhook: typeof webhook; orders: typeof orders; payments: typeof payments; refunds: typeof refunds; subs: typeof subs; deliveries: typeof deliveries; port: number }>((resolve) => {
    server.listen(0, () => { const port = (server.address() as any).port; resolve({ url: `http://localhost:${port}/v1`, port, close: () => server.close(), pay, webhook, orders, payments, refunds, subs, deliveries }); });
  });
}
