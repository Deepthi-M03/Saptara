// End-to-end API tests against a real PostgreSQL database and the real HTTP server, with a
// Razorpay test double. Run: DATABASE_ADMIN_URL=postgresql://user:pass@localhost:5432/postgres node --test tests/api.test.ts
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startFakeRazorpay } from "./fake-razorpay.ts";
import { startFakeGoogle } from "./fake-google.ts";

const ADMIN_URL = process.env.DATABASE_ADMIN_URL ?? "postgresql://postgres:localtest@localhost:5432/postgres";
const DB = `saptara_test_${randomBytes(4).toString("hex")}`;
const DB_URL = ADMIN_URL.replace(/\/[^/]*$/, `/${DB}`);
const KEY_SECRET = "rzp_test_secret_abc123", WH_SECRET = "whsec_test_456";
Object.assign(process.env, {
  NODE_ENV: "test", DATABASE_URL: DB_URL, SESSION_SECRET: "s".repeat(40), TOKEN_HMAC_SECRET: "o".repeat(40), DEV_ECHO_LINKS: "true", GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "gsecret",
  RAZORPAY_KEY_ID: "rzp_test_key", RAZORPAY_KEY_SECRET: KEY_SECRET, RAZORPAY_WEBHOOK_SECRET: WH_SECRET, RAZORPAY_PLAN_LEGACY: "plan_legacy", RAZORPAY_PLAN_AI: "plan_ai",
  STORAGE_DIR: `/tmp/${DB}`, SMS_PROVIDER: "console", EMAIL_PROVIDER: "console",
});

let base = "", google: Awaited<ReturnType<typeof startFakeGoogle>>, fake: Awaited<ReturnType<typeof startFakeRazorpay>>, server: any, db: any, jobs: any;
const fakeOpts = { keySecret: KEY_SECRET, webhookSecret: WH_SECRET, webhookUrl: "" };

class Client {
  cookies = new Map<string, string>();
  async req(method: string, path: string, body?: unknown, raw?: { data: Buffer; type: string }) {
    const headers: Record<string, string> = { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ") };
    if (method !== "GET" && !this.cookies.has("csrf")) { await this.req("GET", "/api/health"); headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "); }
    if (method !== "GET") headers["x-csrf-token"] = this.cookies.get("csrf")!;
    if (body !== undefined) headers["content-type"] = "application/json";
    if (raw) headers["content-type"] = raw.type;
    const res = await fetch(base + path, { method, headers, body: raw ? raw.data : body !== undefined ? JSON.stringify(body) : undefined });
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(";"); const i = kv!.indexOf("="); const v = kv!.slice(i + 1); if (v) this.cookies.set(kv!.slice(0, i), v); else this.cookies.delete(kv!.slice(0, i)); }
    const text = await res.text(); let json: any = null; try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json, headers: res.headers };
  }
  get = (p: string) => this.req("GET", p); post = (p: string, b: unknown = {}) => this.req("POST", p, b); put = (p: string, b: unknown) => this.req("PUT", p, b); patch = (p: string, b: unknown) => this.req("PATCH", p, b); del = (p: string) => this.req("DELETE", p);
}
/** Test accounts are keyed by a short handle: "9111111111" → u9111111111@example.com */
const mail = (handle: string) => `u${handle.replace(/\D/g, "")}@example.com`;
async function newUser(name: string, handle: string, password = "secret123") {
  const c = new Client();
  const r = await c.post("/api/auth/register", { fullName: name, email: mail(handle), password, language: "en", consents: { terms: true, astrology: true } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return c;
}
/** Simulates the browser: create checkout → customer pays at Razorpay → verify. */
async function buy(c: Client, product: string, extra: Record<string, unknown> = {}, opts: { outcome?: "success" | "fail"; webhook?: boolean } = {}) {
  const co = await c.post("/api/checkout", { product, idempotencyKey: "k" + randomBytes(8).toString("hex"), ...extra });
  assert.equal(co.status, 200, `${product}: ${JSON.stringify(co.body)}`);
  const paid = await fake.pay(co.body.gatewayOrderId, opts);
  if (opts.outcome === "fail") return { co, paid, verify: null };
  const verify = await c.post("/api/checkout/verify", { razorpay_order_id: paid.razorpay_order_id, razorpay_payment_id: paid.razorpay_payment_id, razorpay_signature: paid.razorpay_signature });
  return { co, paid, verify };
}
const birth = { gender: "FEMALE", dateOfBirth: "1997-03-21", birthTime: "06:45", placeName: "Madurai", country: "IN", state: "Tamil Nadu", district: "Madurai", latitude: 9.93, longitude: 78.12, timezone: "Asia/Kolkata", consent: true };
const person = (name: string, dob: string, place = { name: "Chennai", latitude: 13.08, longitude: 80.27, timezone: "Asia/Kolkata" }) => ({ name, dateOfBirth: dob, birthTime: "07:30", birthPlace: place });

before(async () => {
  const { createPool } = await import("../apps/server/src/db/pg.ts");
  const admin = createPool(ADMIN_URL, 1); await admin.query(`CREATE DATABASE ${DB}`); await admin.end();
  const { migrate } = await import("../scripts/migrate.ts");
  await migrate(DB_URL, { log: () => {} });
  fake = await startFakeRazorpay(fakeOpts);
  google = await startFakeGoogle({ clientId: "test-client.apps.googleusercontent.com", clientSecret: "gsecret" });
  process.env.RAZORPAY_API_BASE = fake.url;
  const { config } = await import("../apps/server/src/config.ts"); config.razorpay.apiBase = fake.url;
  Object.assign(config.google, { authUrl: google.url + "/auth", tokenUrl: google.url + "/token", jwksUrl: google.url + "/certs" });
  const { buildApp } = await import("../apps/server/src/main.ts");
  db = createPool(DB_URL, 5);
  const app = buildApp(db, { log: () => {} });
  server = app.server; jobs = app.jobs;
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
  fakeOpts.webhookUrl = base + "/api/webhooks/razorpay";
  // The original payment tests assume every purchase is charged: switch first-time trials off here;
  // the "free access" tests at the end switch them back on.
  await db.query(`UPDATE "AppSetting" SET value='0' WHERE key LIKE 'trial.%'`);
});
after(async () => {
  server?.close(); fake?.close(); google?.close(); await db?.end();
  const { closePdf } = await import("../apps/server/src/pdf.ts"); await closePdf();
  const { createPool } = await import("../apps/server/src/db/pg.ts");
  const admin = createPool(ADMIN_URL, 1); await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`); await admin.end();
});

// ─────────────── registration & auth ───────────────
let asha: Client;
test("registration: e-mail + password creates an active account and logs in straight away (no OTP)", async () => {
  asha = await newUser("Asha Jayaraman", "98765 43210");
  const me = await asha.get("/api/auth/me");
  assert.equal(me.body.email, "u9876543210@example.com");
  assert.equal(me.body.status, "ACTIVE");
  assert.equal(me.body.hasPassword, true);
  const notes = await asha.get("/api/notifications");
  assert.ok(notes.body.some((n: any) => n.type === "REGISTRATION"));
});
test("registration: e-mail confirmation link verifies the address", async () => {
  const c = new Client();
  const r = await c.post("/api/auth/register", { fullName: "Verify Me", email: "Verify.Me@Example.com", password: "secret123", consents: { terms: true } });
  assert.equal(r.status, 200); assert.equal(r.body.emailVerifiedAt, null);
  const token = new URL(r.body.devVerifyLink).searchParams.get("token");
  assert.equal((await new Client().post("/api/auth/email/verify", { token })).status, 200);
  assert.equal((await new Client().post("/api/auth/email/verify", { token })).body.error.code, "LINK_EXPIRED", "one-time link");
  assert.ok((await c.get("/api/auth/me")).body.emailVerifiedAt);
});
test("registration: duplicate e-mail, weak password, bad e-mail and missing consent are rejected", async () => {
  const c = new Client();
  assert.equal((await c.post("/api/auth/register", { fullName: "Other", email: "U9876543210@example.com", password: "secret123", consents: { terms: true } })).status, 409);
  assert.equal((await c.post("/api/auth/register", { fullName: "Other", email: "other@example.com", password: "short", consents: { terms: true } })).body.error.code, "WEAK_PASSWORD");
  assert.equal((await c.post("/api/auth/register", { fullName: "Other", email: "not-an-email", password: "secret123", consents: { terms: true } })).status, 400);
  assert.equal((await c.post("/api/auth/register", { fullName: "Other", email: "other@example.com", password: "secret123" })).status, 400);
  assert.equal((await c.get("/api/auth/providers")).body.google, true);
  assert.equal((await c.post("/api/auth/otp/send", { identifier: "x", purpose: "LOGIN" })).status, 404, "OTP endpoints are gone");
});
test("login, logout, wrong password; password reset by e-mail link revokes sessions", async () => {
  const c = new Client();
  assert.equal((await c.post("/api/auth/login", { email: mail("9876543210"), password: "nope1234" })).status, 401);
  assert.equal((await c.post("/api/auth/login", { email: mail("9876543210").toUpperCase(), password: "secret123" })).status, 200);
  assert.equal((await c.post("/api/auth/logout")).status, 200);
  assert.equal((await c.get("/api/jathagam/birth-details")).status, 401);
  assert.deepEqual((await c.post("/api/auth/password/forgot", { email: "nobody@example.com" })).body, { sent: true }, "unknown e-mail gives the same answer");
  const f = await c.post("/api/auth/password/forgot", { email: mail("9876543210") });
  const token = new URL(f.body.devLink).searchParams.get("token")!;
  assert.equal(new URL(f.body.devLink).pathname, "/reset-password");
  assert.equal((await c.post("/api/auth/password/reset", { token: "x".repeat(43), password: "newpass123" })).body.error.code, "LINK_EXPIRED");
  assert.equal((await c.post("/api/auth/password/reset", { token, password: "newpass123" })).status, 200);
  assert.equal((await c.post("/api/auth/password/reset", { token, password: "another123" })).status, 400, "link works once");
  assert.equal((await asha.get("/api/jathagam/birth-details")).status, 401, "old session revoked");
  assert.equal((await asha.post("/api/auth/login", { email: mail("9876543210"), password: "newpass123" })).status, 200);
});
test("Google sign-in: new account, returning user, linking by e-mail, forged state refused", async () => {
  const c = new Client();
  const start = await fetch(base + "/api/auth/google/start?next=/app/jathagam", { redirect: "manual", headers: { cookie: "" } });
  assert.equal(start.status, 302);
  const authUrl = start.headers.get("location")!;
  assert.match(authUrl, /^http:\/\/localhost:\d+\/auth\?/); assert.match(authUrl, /code_challenge_method=S256/); assert.match(authUrl, /scope=openid\+email\+profile/);
  const gCookie = start.headers.getSetCookie().find((x) => x.startsWith("g_oauth="))!.split(";")[0]!;
  const back = new URL(google.authorize(authUrl, { sub: "g-100", email: "Priya.Nair@gmail.com", name: "Priya Nair" }));
  const cb = await fetch(base + back.pathname + back.search, { redirect: "manual", headers: { cookie: gCookie } });
  assert.equal(cb.status, 302); assert.equal(cb.headers.get("location"), "/app/jathagam");
  const sid = cb.headers.getSetCookie().find((x) => x.startsWith("sid="))!.split(";")[0]!.slice(4);
  c.cookies.set("sid", sid);
  const me = (await c.get("/api/auth/me")).body;
  assert.equal(me.email, "priya.nair@gmail.com"); assert.equal(me.fullName, "Priya Nair"); assert.ok(me.emailVerifiedAt); assert.equal(me.hasPassword, false); assert.equal(me.googleLinked, true);
  assert.equal((await c.post("/api/auth/login", { email: "priya.nair@gmail.com", password: "whatever1" })).body.error.code, "USE_GOOGLE");
  // Google-only users can set a password later without a "current" one
  assert.equal((await c.post("/api/account/password", { password: "fromgoogle1" })).status, 200);

  async function googleLogin(profile: any, cookieOverride?: string) {
    const s = await fetch(base + "/api/auth/google/start", { redirect: "manual" });
    const ck = cookieOverride ?? s.headers.getSetCookie().find((x) => x.startsWith("g_oauth="))!.split(";")[0]!;
    const u = new URL(google.authorize(s.headers.get("location")!, profile));
    return fetch(base + u.pathname + u.search, { redirect: "manual", headers: { cookie: ck } });
  }
  // returning user → same account
  const again = await googleLogin({ sub: "g-100", email: "priya.nair@gmail.com", name: "Priya" });
  assert.equal(again.headers.get("location"), "/app");
  assert.equal((await db.one(`SELECT count(*)::int AS n FROM "User" WHERE email='priya.nair@gmail.com'`)).n, 1);
  // existing e-mail/password account gets linked, not duplicated
  const link = await googleLogin({ sub: "g-200", email: mail("9876543210"), name: "Asha J" });
  assert.equal(link.headers.get("location"), "/app");
  assert.equal((await db.one(`SELECT "googleSub" FROM "User" WHERE email=$1`, [mail("9876543210")])).googleSub, "g-200");
  // unverified Google e-mail is refused
  assert.equal((await googleLogin({ sub: "g-300", email: "x@example.com", name: "X", email_verified: false })).headers.get("location"), "/login?error=GOOGLE_EMAIL_UNVERIFIED");
  // forged / missing state cookie is refused
  assert.equal((await googleLogin({ sub: "g-400", email: "y@example.com", name: "Y" }, "g_oauth=forged.value")).headers.get("location"), "/login?error=GOOGLE_STATE");
  // cancelled on Google's screen
  assert.equal((await fetch(base + "/api/auth/google/callback?error=access_denied", { redirect: "manual" })).headers.get("location"), "/login?error=GOOGLE_CANCELLED");
});
test("Google sign-in: ID tokens with a bad signature, audience or nonce are rejected", async () => {
  const { verifyIdToken } = await import("../apps/server/src/google.ts");
  const now = Math.floor(Date.now() / 1000);
  const ok = { iss: "https://accounts.google.com", aud: "test-client.apps.googleusercontent.com", exp: now + 600, nonce: "n1", sub: "s", email: "a@b.co", email_verified: true };
  assert.equal((await verifyIdToken(google.idToken(ok), "n1")).sub, "s");
  await assert.rejects(verifyIdToken(google.idToken(ok, { aud: "someone-else" }), "n1"), /AUDIENCE/);
  await assert.rejects(verifyIdToken(google.idToken(ok), "other-nonce"), /NONCE/);
  await assert.rejects(verifyIdToken(google.idToken(ok, { exp: now - 3600 }), "n1"), /EXPIRED/);
  await assert.rejects(verifyIdToken(google.idToken(ok, { iss: "https://evil.example" }), "n1"), /ISSUER/);
  const t = google.idToken(ok).split("."); t[1] = Buffer.from(JSON.stringify({ ...ok, sub: "attacker" })).toString("base64url");
  await assert.rejects(verifyIdToken(t.join("."), "n1"), /SIGNATURE/);
});
test("Google sign-in: not configured → friendly message instead of an error page", async () => {
  const { config } = await import("../apps/server/src/config.ts");
  const saved = config.google.clientId; config.google.clientId = "";
  try {
    const r = await fetch(base + "/api/auth/google/start", { redirect: "manual" });
    assert.equal(r.headers.get("location"), "/login?error=GOOGLE_NOT_CONFIGURED");
    assert.equal((await new Client().get("/api/auth/providers")).body.google, false);
  } finally { config.google.clientId = saved; }
});
test("CSRF: state-changing request without the header is refused", async () => {
  const res = await fetch(base + "/api/auth/logout", { method: "POST", headers: { cookie: [...asha.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } });
  assert.equal(res.status, 403);
});
test("security headers are present", async () => {
  const r = await fetch(base + "/api/health");
  assert.match(r.headers.get("content-security-policy")!, /frame-ancestors 'none'/);
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
});

// ─────────────── jathagam ───────────────
test("birth details: chart is calculated (moon star, rasi, lagna) and stored", async () => {
  const r = await asha.put("/api/jathagam/birth-details", birth);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(r.body.horoscope.nakshatra >= 1 && r.body.horoscope.nakshatra <= 27);
  const g = await asha.get("/api/jathagam/birth-details");
  assert.equal(g.body.birthDetails.placeName, "Madurai");
  assert.equal((await asha.put("/api/jathagam/birth-details", { ...birth, dateOfBirth: "2999-01-01" })).status, 400);
});
test("₹1 daily prediction: pay once → visible; second purchase for same date refused", async () => {
  const d = await asha.get("/api/jathagam/daily");
  assert.equal((await asha.get(`/api/jathagam/daily/${d.body.today}`)).status, 402);
  const { co, verify } = await buy(asha, "DAILY_PREDICTION", { date: d.body.today });
  assert.equal(co.body.amountPaise, 100);
  assert.equal(verify!.body.order.status, "PAID");
  const p = await asha.get(`/api/jathagam/daily/${d.body.today}`);
  assert.equal(p.status, 200);
  for (const l of ["en", "ta", "ml"]) assert.ok(p.body.content[l].career.length > 10);
  assert.equal((await asha.post("/api/checkout", { product: "DAILY_PREDICTION", date: d.body.today, idempotencyKey: "again123456" })).status, 409);
  assert.equal((await asha.post("/api/checkout", { product: "DAILY_PREDICTION", date: "2020-01-01", idempotencyKey: "olddate12345" })).body.error.code, "DATE_NOT_ALLOWED");
  const inv = (await asha.get("/api/billing/payments")).body[0].invoice;
  assert.match(inv.number, /^SPT\/\d{4}-\d{2}\/\d{6}$/);
  const html = await asha.get(`/api/billing/invoices/${inv.id}`);
  assert.match(html.body, /Tax invoice/);
});

let analysisId = "";
test("₹10 matching: invalid details → 422, nothing to pay for", async () => {
  const r = await asha.post("/api/jathagam/matches", { tradition: "TAMIL", bride: { ...person("Meena", "1998-02-30") }, groom: person("Karthik", "1994-05-10") });
  assert.equal(r.status, 422);
  assert.equal(r.body.error.code, "INVALID_BIRTH_DETAILS");
  const mism = await asha.post("/api/jathagam/matches", { tradition: "TAMIL", bride: { ...person("Meena", "1998-01-15"), nakshatra: 1, rasi: 5 }, groom: person("Karthik", "1994-05-10") });
  assert.equal(mism.status, 422);
  assert.equal(mism.body.error.details["bride.rasi"], "RASI_NAKSHATRA_MISMATCH");
  const under = await asha.post("/api/jathagam/matches", { tradition: "TAMIL", bride: person("Meena", "2012-01-01"), groom: person("Karthik", "1994-05-10") });
  assert.equal(under.body.error.details["bride.dateOfBirth"], "BELOW_LEGAL_AGE");
  const invalid = await db.one(`SELECT id FROM "HoroscopeAnalysis" WHERE status='INVALID_INPUT' LIMIT 1`);
  assert.equal((await asha.post("/api/checkout", { product: "MATCH_ANALYSIS", analysisId: invalid.id, idempotencyKey: "invalid12345" })).body.error.code, "INVALID_INPUT");
});
test("₹10 matching: failed payment does not unlock; retry succeeds; result + PDF available", async () => {
  const r = await asha.post("/api/jathagam/matches", { tradition: "KERALA", bride: person("Meena", "1998-01-15"), groom: person("Karthik", "1994-05-10", { name: "Kochi", latitude: 9.98, longitude: 76.28, timezone: "Asia/Kolkata" }) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  analysisId = r.body.id;
  assert.equal((await asha.get(`/api/jathagam/matches/${analysisId}`)).body.result, undefined, "result hidden before payment");
  const failed = await buy(asha, "MATCH_ANALYSIS", { analysisId }, { outcome: "fail" });
  const o = await asha.get(`/api/checkout/orders/${failed.co.body.orderId}`);
  assert.equal(o.body.status, "FAILED");
  assert.equal((await asha.get(`/api/jathagam/matches/${analysisId}`)).body.status, "AWAITING_PAYMENT");
  const ok = await buy(asha, "MATCH_ANALYSIS", { analysisId });
  assert.equal(ok.co.body.amountPaise, 1000);
  assert.equal(ok.verify!.body.order.status, "PAID");
  const a = await asha.get(`/api/jathagam/matches/${analysisId}`);
  assert.equal(a.body.status, "PAID");
  assert.equal(a.body.result.poruthams.length, 10);
  assert.ok(a.body.explanation.ta.length > 10);
  const pdf = await fetch(`${base}/api/jathagam/matches/${analysisId}/report?lang=ta&format=pdf`, { headers: { cookie: [...asha.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } });
  assert.equal(pdf.headers.get("content-type"), "application/pdf");
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString(), "%PDF");
  assert.equal((await asha.post("/api/checkout", { product: "MATCH_ANALYSIS", analysisId, idempotencyKey: "paidagain1234" })).status, 409, "cannot pay twice");
});
test("payments: idempotency key replay returns the same order; tampered signature rejected", async () => {
  const r = await asha.post("/api/jathagam/matches", { tradition: "TAMIL", bride: person("Priya", "1999-06-01"), groom: person("Arun", "1995-08-12") });
  const key = "same-key-" + randomBytes(4).toString("hex");
  const a = await asha.post("/api/checkout", { product: "MATCH_ANALYSIS", analysisId: r.body.id, idempotencyKey: key });
  const b = await asha.post("/api/checkout", { product: "MATCH_ANALYSIS", analysisId: r.body.id, idempotencyKey: key });
  const c = await asha.post("/api/checkout", { product: "MATCH_ANALYSIS", analysisId: r.body.id, idempotencyKey: key + "x" });
  assert.equal(a.body.orderId, b.body.orderId);
  assert.equal(a.body.orderId, c.body.orderId, "open order for the same analysis is reused");
  assert.equal(fake.orders.size >= 1, true);
  const paid = await fake.pay(a.body.gatewayOrderId, { webhook: false });
  const bad = await asha.post("/api/checkout/verify", { razorpay_order_id: paid.razorpay_order_id, razorpay_payment_id: paid.razorpay_payment_id, razorpay_signature: "f".repeat(64) });
  assert.equal(bad.body.error.code, "BAD_SIGNATURE");
  assert.equal((await asha.get(`/api/jathagam/matches/${r.body.id}`)).body.status, "AWAITING_PAYMENT", "no unlock from a forged callback");
});
test("webhooks: settles a payment when the browser never returns; duplicates and forgeries ignored", async () => {
  const r = await asha.post("/api/jathagam/matches", { tradition: "TAMIL", bride: person("Divya", "1999-06-01"), groom: person("Ravi", "1995-08-12") });
  const co = await asha.post("/api/checkout", { product: "MATCH_ANALYSIS", analysisId: r.body.id, idempotencyKey: "wh" + randomBytes(6).toString("hex") });
  await fake.pay(co.body.gatewayOrderId, { webhookTimes: 3 }); // browser closed; Razorpay retries the webhook
  assert.equal((await asha.get(`/api/jathagam/matches/${r.body.id}`)).body.status, "PAID");
  const rows = await db.query(`SELECT count(*)::int AS n FROM "PaymentWebhook" WHERE "eventType"='payment.captured'`);
  const inv = await db.one(`SELECT count(*)::int AS n FROM "Invoice" i JOIN "PaymentOrder" o ON o.id=i."orderId" WHERE o.id=$1`, [co.body.orderId]);
  assert.equal(inv.n, 1, "exactly one invoice despite 3 deliveries");
  assert.ok(rows[0].n >= 1);
  assert.equal(fake.deliveries.slice(-3).map((d) => d.status).join(","), "200,200,200");
  assert.equal(await fake.webhook("payment.captured", { payment: { entity: { id: "pay_forged", order_id: co.body.gatewayOrderId, amount: 1000, currency: "INR", status: "captured" } } }, { badSig: true }), 401);
});
test("payments: a second captured payment for an already-paid order is refunded automatically", async () => {
  const r = await asha.post("/api/jathagam/matches", { tradition: "TAMIL", bride: person("Kavya", "1999-06-01"), groom: person("Siva", "1995-08-12") });
  const { co } = await buy(asha, "MATCH_ANALYSIS", { analysisId: r.body.id });
  await fake.pay(co.body.gatewayOrderId); // customer pays again in another tab
  await new Promise((res) => setTimeout(res, 300));
  const refunds = await db.query(`SELECT r.status, r."amountPaise" FROM "Refund" r WHERE r."orderId"=$1`, [co.body.orderId]);
  assert.equal(refunds.length, 1);
  assert.equal(refunds[0].status, "PROCESSED");
  const o = await db.one(`SELECT status FROM "PaymentOrder" WHERE id=$1`, [co.body.orderId]);
  assert.equal(o.status, "PAID", "the original purchase stands");
  assert.equal((await asha.get(`/api/jathagam/matches/${r.body.id}`)).body.status, "PAID");
});
test("payments: amount mismatch from the gateway never unlocks", async () => {
  const r = await asha.post("/api/jathagam/matches", { tradition: "TAMIL", bride: person("Uma", "1999-06-01"), groom: person("Hari", "1995-08-12") });
  const co = await asha.post("/api/checkout", { product: "MATCH_ANALYSIS", analysisId: r.body.id, idempotencyKey: "amt" + randomBytes(6).toString("hex") });
  await fake.pay(co.body.gatewayOrderId, { amount: 100 });
  assert.equal((await asha.get(`/api/jathagam/matches/${r.body.id}`)).body.status, "AWAITING_PAYMENT");
});

// ─────────────── matrimony + subscriptions ───────────────
let bride: Client, groom: Client, adminC: Client, brideProfile: any, groomProfile: any;
const profile = (o: any) => ({ heightCm: 165, maritalStatus: "NEVER_MARRIED", motherTongue: "Tamil", country: "IN", state: "Tamil Nadu", district: "Chennai", currentCity: "Chennai", qualification: "B.E.", occupation: "Software Engineer", aboutMe: "x".repeat(90), profileVisibility: "EVERYONE_SIGNED_IN", photoVisibility: "SUBSCRIBERS", ...o });
test("matrimony: profiles need legal age, review and consent before going live", async () => {
  bride = await newUser("Lakshmi R", "9111111111"); groom = await newUser("Vignesh K", "9222222222");
  assert.equal((await bride.put("/api/matrimony/profile", profile({ displayName: "Lakshmi", gender: "FEMALE", dateOfBirth: "2010-01-01" }))).body.error.details.dateOfBirth, "BELOW_LEGAL_AGE");
  const b = await bride.put("/api/matrimony/profile", profile({ displayName: "Lakshmi", gender: "FEMALE", dateOfBirth: "1998-04-10", religion: "Hindu", preferences: { ageMin: 26, ageMax: 34, qualifications: ["B.E.", "M.E."], states: ["Tamil Nadu"], motherTongues: ["Tamil"] } }));
  assert.equal(b.status, 200, JSON.stringify(b.body));
  assert.equal(b.body.profile.status, "DRAFT");
  const g = await groom.put("/api/matrimony/profile", profile({ displayName: "Vignesh", gender: "MALE", dateOfBirth: "1994-09-02", heightCm: 175, preferences: { ageMin: 22, ageMax: 30, states: ["Tamil Nadu"] } }));
  assert.equal(g.status, 200);
  assert.equal((await bride.post("/api/matrimony/profile/submit", {})).body.error.code, "CONSENT_REQUIRED");
  assert.equal((await bride.post("/api/matrimony/profile/submit", { visibilityConsent: true })).body.status, "PENDING_REVIEW");
  assert.equal((await groom.post("/api/matrimony/profile/submit", { visibilityConsent: true })).body.status, "PENDING_REVIEW");
  brideProfile = b.body.profile; groomProfile = g.body.profile;
});
test("photo upload is re-encoded (EXIF stripped) and served only through signed links", async () => {
  const sharp = (await import("sharp")).default;
  const jpg = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#C9A55C" } }).jpeg().withMetadata({ exif: { IFD0: { Artist: "Secret GPS" } } }).toBuffer();
  const r = await bride.req("POST", "/api/matrimony/photos", undefined, { data: jpg, type: "image/jpeg" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const img = await fetch(base + r.body.url);
  assert.equal(img.status, 200);
  const meta = await sharp(Buffer.from(await img.arrayBuffer())).metadata();
  assert.equal(meta.exif, undefined, "EXIF removed");
  assert.equal((await fetch(base + r.body.url.replace(/sig=[^&]+/, "sig=bad"))).status, 403);
  assert.equal((await bride.req("POST", "/api/matrimony/photos", undefined, { data: Buffer.from("not an image"), type: "image/jpeg" })).body.error.code, "BAD_IMAGE");
});
test("admin: moderator approves profiles; non-admins are refused", async () => {
  assert.equal((await bride.get("/api/admin/stats")).status, 403);
  const { hashPassword } = await import("../apps/server/src/auth.ts");
  const u = await db.one(`INSERT INTO "User"("fullName",email,"passwordHash",status,"emailVerifiedAt") VALUES ('Admin','admin@example.com',$1,'ACTIVE',now()) RETURNING id`, [await hashPassword("adminpass123")]);
  await db.query(`INSERT INTO "UserRole"("userId",role) VALUES ($1,'ADMIN')`, [u.id]);
  adminC = new Client(); assert.equal((await adminC.post("/api/auth/login", { email: "admin@example.com", password: "adminpass123" })).status, 200);
  const q = await adminC.get("/api/admin/profiles?status=PENDING_REVIEW");
  assert.equal(q.body.length, 2);
  for (const p of q.body) assert.equal((await adminC.post(`/api/admin/profiles/${p.id}/moderate`, { action: "APPROVE" })).status, 200);
  assert.equal((await adminC.post(`/api/admin/profiles/${groomProfile.id}/moderate`, { action: "VERIFY" })).status, 200);
  const audit = await adminC.get("/api/admin/audit");
  assert.ok(audit.body.filter((a: any) => a.action.startsWith("PROFILE_")).length >= 3);
});
test("legacy search requires a plan; after ₹100 purchase search, view, shortlist work", async () => {
  assert.equal((await groom.get("/api/matrimony/search")).status, 402);
  const { co, verify } = await buy(groom, "LEGACY_SEARCH");
  assert.equal(co.body.amountPaise, 10000);
  assert.equal(verify!.body.order.status, "PAID");
  const s = await groom.get("/api/matrimony/search?ageMin=25&ageMax=30&state=Tamil%20Nadu");
  assert.equal(s.status, 200);
  assert.equal(s.body.total, 1);
  const card = s.body.results[0];
  assert.equal(card.displayName, "Lakshmi"); assert.equal(card.dateOfBirth, undefined); assert.equal(card.mobile, undefined);
  assert.ok(card.photo, "subscriber sees photo (visibility SUBSCRIBERS)");
  assert.equal((await groom.get("/api/matrimony/search?ageMin=30")).body.total, 0);
  const v = await groom.get(`/api/matrimony/profiles/${card.publicCode}`);
  assert.equal(v.status, 200); assert.equal(v.body.religion, undefined, "sensitive fields hidden unless enabled with consent");
  assert.equal((await groom.post("/api/matrimony/shortlist", { profileId: card.id, kind: "SHORTLIST" })).status, 200);
  assert.equal((await groom.get("/api/matrimony/shortlist")).body.length, 1);
  const subs = await groom.get("/api/billing/subscriptions");
  assert.equal(subs.body[0].status, "ACTIVE");
  assert.ok(new Date(subs.body[0].expiresAt).getTime() - Date.now() > 29 * 86400_000);
});
test("interests: send → accept → private messaging; contact details never exposed", async () => {
  const s = await groom.get("/api/matrimony/search");
  const r = await groom.post("/api/matrimony/interests", { profileId: s.body.results[0].id, message: "Namaste, our families may like to talk." });
  assert.equal(r.status, 200);
  assert.equal((await groom.post("/api/matrimony/interests", { profileId: s.body.results[0].id })).status, 409);
  const inbox = await bride.get("/api/matrimony/interests?box=received");
  assert.equal(inbox.body.length, 1);
  assert.ok((await bride.get("/api/notifications")).body.some((n: any) => n.type === "INTEREST_RECEIVED"));
  assert.equal((await bride.post(`/api/matrimony/interests/${inbox.body[0].interest.id}/respond`, { accept: true })).body.status, "ACCEPTED");
  assert.equal((await groom.post(`/api/matrimony/interests/${r.body.id}/messages`, { body: "Hello!" })).status, 200);
  const msgs = await bride.get(`/api/matrimony/interests/${r.body.id}/messages`);
  assert.equal(msgs.body.messages[0].body, "Hello!");
  assert.equal(JSON.stringify(msgs.body).includes("+91"), false);
});
test("AI plan: upgrade from Legacy gets pro-rated credit; recommendations explain why", async () => {
  assert.equal((await groom.get("/api/matrimony/ai/recommendations")).status, 402);
  const q = await groom.post("/api/billing/quote", { product: "AI_MATRIMONY" });
  assert.equal(q.body.listPricePaise, 30000);
  assert.ok(q.body.creditPaise > 9900 && q.body.creditPaise <= 10000, String(q.body.creditPaise));
  const { verify } = await buy(groom, "AI_MATRIMONY");
  assert.equal(verify!.body.order?.status, "PAID", JSON.stringify(verify!.body));
  const subs = (await groom.get("/api/billing/subscriptions")).body;
  assert.ok(subs.some((s: any) => s.planCode === "AI_MATRIMONY" && s.status === "ACTIVE"));
  assert.ok(subs.some((s: any) => s.planCode === "LEGACY_SEARCH" && s.status === "UPGRADED"));
  const recs = await groom.get("/api/matrimony/ai/recommendations");
  assert.equal(recs.status, 200, JSON.stringify(recs.body));
  assert.equal(recs.body[0].profile.displayName, "Lakshmi");
  assert.match(recs.body[0].explanation.en, /^Recommended because of /);
  assert.ok(!JSON.stringify(recs.body[0].factors).includes("religion"));
  const ins = await groom.get("/api/matrimony/ai/insights");
  assert.equal(ins.status, 200, JSON.stringify(ins.body)); assert.ok(ins.body.completeness.score > 0); assert.equal(ins.body.aiGenerated, false, "no AI key configured → template text");
  assert.equal((await groom.post("/api/checkout", { product: "LEGACY_SEARCH", idempotencyKey: "legacyagain1" })).body.error.code, "ALREADY_INCLUDED");
});
test("block hides both members from each other; report is recorded for moderators", async () => {
  const s = await groom.get("/api/matrimony/search");
  const lakshmiId = s.body.results[0].id;
  assert.equal((await groom.post("/api/matrimony/reports", { profileId: lakshmiId, reason: "OTHER", details: "test report" })).status, 200);
  assert.equal((await groom.post("/api/matrimony/blocks", { profileId: lakshmiId })).status, 200);
  assert.equal((await groom.get("/api/matrimony/search")).body.total, 0);
  assert.equal((await groom.get(`/api/matrimony/profiles/${s.body.results[0].publicCode}`)).status, 404);
  assert.equal((await adminC.get("/api/admin/reports")).body.length, 1);
  const bl = await groom.get("/api/matrimony/blocks");
  assert.equal((await groom.del(`/api/matrimony/blocks/${bl.body[0].userId}`)).status, 200);
});
test("subscription expiry job expires plans and notifies; renewal is manual by default", async () => {
  await db.query(`UPDATE "UserSubscription" SET "expiresAt"=now() + interval '2 days' WHERE "planCode"='AI_MATRIMONY' AND status='ACTIVE'`);
  let r = await jobs.hourly(); assert.equal(r.reminded, 1);
  await db.query(`UPDATE "UserSubscription" SET "startsAt"=now() - interval '30 days', "expiresAt"=now() - interval '1 minute' WHERE "planCode"='AI_MATRIMONY' AND status='ACTIVE'`);
  r = await jobs.hourly(); assert.equal(r.expired, 1);
  assert.equal((await groom.get("/api/matrimony/search")).status, 402);
  const n = (await groom.get("/api/notifications")).body.map((x: any) => x.type);
  assert.ok(n.includes("SUB_EXPIRING") && n.includes("SUB_EXPIRED"));
});
test("admin refund: full refund through the gateway revokes the purchase", async () => {
  const { co } = await buy(groom, "LEGACY_SEARCH");
  const pay = await adminC.get(`/api/admin/payments?q=${co.body.orderId}`);
  assert.equal(pay.body.length, 1);
  assert.equal((await adminC.post(`/api/admin/payments/${co.body.orderId}/refund`, { amountPaise: 20000, reason: "too much" })).body.error.code, "REFUND_AMOUNT");
  assert.equal((await adminC.post(`/api/admin/payments/${co.body.orderId}/refund`, { amountPaise: 10000, reason: "Customer request within 48h" })).status, 200);
  for (let i = 0; i < 30 && (await db.one(`SELECT status FROM "PaymentOrder" WHERE id=$1`, [co.body.orderId])).status !== "REFUNDED"; i++) await new Promise((res) => setTimeout(res, 100));
  const o = await db.one(`SELECT status FROM "PaymentOrder" WHERE id=$1`, [co.body.orderId]);
  assert.equal(o.status, "REFUNDED", JSON.stringify({ refunds: await db.query(`SELECT status, "gatewayRefundId", id FROM "Refund" WHERE "orderId"=$1`, [co.body.orderId]), hooks: await db.query(`SELECT "eventType", "processedAt", error, "signatureOk" FROM "PaymentWebhook" WHERE "eventType" LIKE 'refund%' ORDER BY "receivedAt" DESC LIMIT 3`) }));
  assert.equal((await groom.get("/api/matrimony/search")).status, 402, "access revoked");
  const csv = await adminC.get("/api/admin/payments.csv?status=REFUNDED");
  assert.match(csv.body, /REFUNDED/);
  const stats = await adminC.get("/api/admin/stats");
  assert.ok(stats.body.revenue.total > 0); assert.ok(stats.body.refunds.total >= 10000);
});
test("auto-renew: mandate subscription extends the plan on subscription.charged; cancel works", async () => {
  const { verify } = await buy(bride, "LEGACY_SEARCH");
  assert.equal(verify!.body.order.status, "PAID");
  const ar = await bride.post("/api/billing/autorenew", { plan: "LEGACY_SEARCH" });
  assert.equal(ar.status, 200);
  const sub = (await bride.get("/api/billing/subscriptions")).body[0];
  await fake.webhook("subscription.activated", { subscription: { entity: { id: ar.body.subscriptionId } } });
  await fake.webhook("subscription.charged", { subscription: { entity: { id: ar.body.subscriptionId } }, payment: { entity: { id: "pay_ar1", amount: 10000, method: "upi", order_id: null } } });
  await fake.webhook("subscription.charged", { subscription: { entity: { id: ar.body.subscriptionId } }, payment: { entity: { id: "pay_ar1", amount: 10000, method: "upi", order_id: null } } }, { eventId: "evt_replay_x" });
  const after = (await bride.get("/api/billing/subscriptions")).body[0];
  assert.equal(after.autoRenew, true);
  const days = (new Date(after.expiresAt).getTime() - new Date(sub.expiresAt).getTime()) / 86400_000;
  assert.ok(Math.abs(days - 30) < 0.01, `extended once by 30 days (got ${days})`);
  assert.equal((await bride.post(`/api/billing/subscriptions/${sub.id}/cancel-autorenew`)).status, 200);
  assert.equal([...fake.subs.values()].find((s: any) => s.id === ar.body.subscriptionId).status, "cancelled");
});
test("privacy: consent withdrawal hides profile; account deletion needs the password and signs out", async () => {
  assert.equal((await bride.put("/api/account/consents", { MATRIMONY_PROFILE_VISIBILITY: false })).status, 200);
  const p = await db.one(`SELECT "profileVisibility" FROM "MatrimonyProfile" WHERE "userId"=(SELECT id FROM "User" WHERE email='u9111111111@example.com')`);
  assert.equal(p.profileVisibility, "ONLY_ME");
  assert.equal((await bride.post("/api/account/delete", { password: "wrong1234" })).body.error.code, "BAD_PASSWORD");
  const del = await bride.post("/api/account/delete", { password: "secret123" });
  assert.equal(del.status, 200, JSON.stringify(del.body));
  assert.equal((await bride.get("/api/matrimony/profile")).status, 401);
  await db.query(`UPDATE "User" SET "deletionRequestedAt"=now() - interval '31 days' WHERE email='u9111111111@example.com'`);
  const r = await jobs.daily(); assert.equal(r.purged, 1);
  const u = await db.one(`SELECT status, "fullName", email FROM "User" WHERE "fullName"='Deleted user'`);
  assert.equal(u.status, "DELETED");
  assert.equal((await db.query(`SELECT 1 FROM "PaymentOrder" o JOIN "User" u ON u.id=o."userId" WHERE u.status='DELETED'`)).length > 0, true, "payment records retained");
});
test("contact form, support ticket and admin reply", async () => {
  const anon = new Client();
  assert.equal((await anon.post("/api/contact", { name: "Visitor", email: "v@example.com", subject: "Question", body: "How do I pay with PhonePe?" })).status, 200);
  const t = await asha.post("/api/support/tickets", { subject: "Report not loading", category: "JATHAGAM", body: "Please help me." });
  assert.equal(t.status, 200);
  assert.equal((await adminC.post(`/api/admin/tickets/${t.body.id}/reply`, { body: "Fixed, please retry." })).status, 200);
  assert.equal((await asha.get(`/api/support/tickets/${t.body.id}`)).body.messages.length, 2);
  assert.equal((await adminC.get("/api/admin/contact")).body.length, 1);
});


// ─────────────── free access, OTP delivery, compatibility, assistant (Nov 2026 changes) ───────────────
test("password-reset e-mail failure returns a clear error and does not block a retry", async () => {
  const { config } = await import("../apps/server/src/config.ts");
  const saved = { ...config.email };
  Object.assign(config.email, { provider: "resend", apiKey: "re_invalid", });
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (u: any, o: any) => String(u).startsWith("https://api.resend.com") ? new Response("{}", { status: 401 }) : realFetch(u, o)) as any;
  try {
    const c = new Client();
    const r1 = await c.post("/api/auth/password/forgot", { email: mail("9222222222") });
    assert.equal(r1.status, 502); assert.equal(r1.body.error.code, "EMAIL_SEND_FAILED");
  } finally { globalThis.fetch = realFetch; Object.assign(config.email, saved); }
  const r2 = await new Client().post("/api/auth/password/forgot", { email: mail("9222222222") });
  assert.equal(r2.status, 200, "no lock after a failed send"); assert.ok(r2.body.devLink);
});

let trialUser: Client;
test("first time free: first daily prediction and first matching cost nothing; the second is charged", async () => {
  await db.query(`UPDATE "AppSetting" SET value='1' WHERE key IN ('trial.DAILY_PREDICTION.freeUses','trial.MATCH_ANALYSIS.freeUses')`);
  await db.query(`UPDATE "AppSetting" SET value='7' WHERE key IN ('trial.LEGACY_SEARCH.days','trial.AI_MATRIMONY.days')`);
  trialUser = await newUser("Trial User", "9555555555");
  assert.equal((await trialUser.put("/api/jathagam/birth-details", birth)).status, 200);
  const d = await trialUser.get("/api/jathagam/daily");
  const q1 = await trialUser.post("/api/billing/quote", { product: "DAILY_PREDICTION", date: d.body.today });
  assert.equal(q1.body.amountPaise, 0); assert.equal(q1.body.freeReason, "TRIAL");
  const c1 = await trialUser.post("/api/checkout", { product: "DAILY_PREDICTION", date: d.body.today, idempotencyKey: "trialday1xx" });
  assert.equal(c1.body.free, true); assert.equal(c1.body.order.status, "PAID");
  assert.equal((await trialUser.get(`/api/jathagam/daily/${d.body.today}`)).status, 200);
  const q2 = await trialUser.post("/api/billing/quote", { product: "DAILY_PREDICTION", date: d.body.tomorrow });
  assert.equal(q2.body.amountPaise, 100, "second time is charged ₹1"); assert.equal(q2.body.freeReason, null);
  const m = await trialUser.post("/api/jathagam/matches", { tradition: "TAMIL", bride: person("Nila", "1998-01-15"), groom: person("Arjun", "1994-05-10") });
  const c2 = await trialUser.post("/api/checkout", { product: "MATCH_ANALYSIS", analysisId: m.body.id, idempotencyKey: "trialmatch1" });
  assert.equal(c2.body.free, true);
  assert.equal((await trialUser.get(`/api/jathagam/matches/${m.body.id}`)).body.status, "PAID");
  const m2 = await trialUser.post("/api/jathagam/matches", { tradition: "TAMIL", bride: person("Nila", "1998-01-15"), groom: person("Bala", "1993-02-11") });
  assert.equal((await trialUser.post("/api/billing/quote", { product: "MATCH_ANALYSIS", analysisId: m2.body.id })).body.amountPaise, 1000);
  const legacy = await trialUser.post("/api/checkout", { product: "LEGACY_SEARCH", idempotencyKey: "triallegacy" });
  assert.equal(legacy.body.free, true);
  const sub = (await trialUser.get("/api/billing/subscriptions")).body[0];
  assert.ok(Math.abs((new Date(sub.expiresAt).getTime() - new Date(sub.startsAt).getTime()) / 86400000 - 7) < 0.01, "7-day trial");
  const pays = (await trialUser.get("/api/billing/payments")).body;
  assert.ok(pays.every((o: any) => o.amountPaise === 0 && o.freeReason === "TRIAL" && !o.invoice), "free orders have no invoice");
  const free = (await trialUser.get("/api/billing/free")).body.free;
  assert.equal(free.DAILY_PREDICTION, null); assert.equal(free.LEGACY_SEARCH, null); assert.equal(free.AI_MATRIMONY.reason, "TRIAL");
});
test("admin uses everything free and has full matrimony access without a plan", async () => {
  assert.equal((await adminC.put("/api/jathagam/birth-details", { ...birth, gender: "MALE" })).status, 200);
  const d = await adminC.get("/api/jathagam/daily");
  const c = await adminC.post("/api/checkout", { product: "DAILY_PREDICTION", date: d.body.today, idempotencyKey: "admindaily1" });
  assert.equal(c.body.free, true); assert.equal(c.body.freeReason, "ADMIN");
  const c2 = await adminC.post("/api/checkout", { product: "DAILY_PREDICTION", date: d.body.tomorrow, idempotencyKey: "admindaily2" });
  assert.equal(c2.body.freeReason, "ADMIN", "free every time, not just once");
  const m = await adminC.post("/api/jathagam/matches", { tradition: "KERALA", bride: person("A", "1998-01-15"), groom: person("B", "1994-05-10") });
  assert.equal((await adminC.post("/api/checkout", { product: "MATCH_ANALYSIS", analysisId: m.body.id, idempotencyKey: "adminmatch1" })).body.freeReason, "ADMIN");
  assert.equal((await adminC.get("/api/matrimony/search")).status, 200, "search without a subscription");
  const me = await adminC.get("/api/auth/me");
  assert.equal(me.body.entitlements.aiMatrimony, true);
});
test("admin gives free access: 2 free matchings (used one by one) and 30 free days of AI", async () => {
  const u = await db.one(`SELECT id FROM "User" WHERE email='u9555555555@example.com'`);
  assert.equal((await bride.post(`/api/admin/users/${u.id}/grant`, { product: "MATCH_ANALYSIS", uses: 2, reason: "x" })).status, 401);
  assert.equal((await adminC.post(`/api/admin/users/${u.id}/grant`, { product: "MATCH_ANALYSIS", uses: 2, reason: "Loyal member" })).status, 200);
  for (let i = 0; i < 3; i++) {
    const m = await trialUser.post("/api/jathagam/matches", { tradition: "TAMIL", bride: person("Nila", "1998-01-15"), groom: person("G" + i, "1990-02-1" + i) });
    const q = await trialUser.post("/api/billing/quote", { product: "MATCH_ANALYSIS", analysisId: m.body.id });
    if (i < 2) { assert.equal(q.body.freeReason, "GRANT"); assert.equal((await trialUser.post("/api/checkout", { product: "MATCH_ANALYSIS", analysisId: m.body.id, idempotencyKey: "grantm" + i + "xxxx" })).body.free, true); }
    else assert.equal(q.body.amountPaise, 1000, "credits used up → charged again");
  }
  const g = await adminC.post(`/api/admin/users/${u.id}/grant`, { product: "AI_MATRIMONY", days: 30, reason: "One year anniversary" });
  assert.equal(g.status, 200);
  const subs = (await trialUser.get("/api/billing/subscriptions")).body;
  const ai = subs.find((s: any) => s.planCode === "AI_MATRIMONY" && s.status === "ACTIVE");
  assert.ok(ai && Math.abs((new Date(ai.expiresAt).getTime() - Date.now()) / 86400000 - 30) < 0.1);
  assert.ok((await trialUser.get("/api/notifications")).body.some((n: any) => n.title.en === "A gift from Saptara"));
  assert.ok((await adminC.get("/api/admin/audit")).body.some((a: any) => a.action === "FREE_PLAN_GRANTED"));
});
test("100% offer code makes a purchase free", async () => {
  assert.equal((await adminC.post("/api/admin/discounts", { code: "FREEMONTH", percentOff: 100, appliesTo: ["LEGACY_SEARCH"], validFrom: "2026-01-01", validUntil: "2030-01-01" })).status, 200);
  const u = await newUser("Coupon User", "9666666666");
  const tq = await u.post("/api/billing/quote", { product: "LEGACY_SEARCH", discountCode: "FREEMONTH" });
  assert.equal(tq.body.freeReason, "TRIAL", "an unused free trial is applied before a coupon (coupon is kept)");
  await db.query(`UPDATE "AppSetting" SET value='0' WHERE key='trial.LEGACY_SEARCH.days'`);
  const q = await u.post("/api/billing/quote", { product: "LEGACY_SEARCH", discountCode: "FREEMONTH" });
  assert.equal(q.body.amountPaise, 0); assert.equal(q.body.freeReason, "COUPON");
  const c = await u.post("/api/checkout", { product: "LEGACY_SEARCH", discountCode: "FREEMONTH", idempotencyKey: "coupon1xxxx" });
  assert.equal(c.body.free, true);
  assert.equal((await u.get("/api/matrimony/search")).status, 200);
});
test("profile page shows Jathagam compatibility with both charts and a traditional verdict", async () => {
  const g = await newUser("Karthik S", "9777777777"), b = await newUser("Meena R", "9888888888");
  const prof = (o: any) => ({ heightCm: 168, maritalStatus: "NEVER_MARRIED", motherTongue: "Tamil", country: "IN", state: "Tamil Nadu", district: "Madurai", currentCity: "Chennai", qualification: "B.E.", occupation: "Engineer", ...o });
  await g.put("/api/matrimony/profile", prof({ displayName: "Karthik", gender: "MALE", dateOfBirth: "1994-05-10" }));
  const bp = await b.put("/api/matrimony/profile", prof({ displayName: "Meena", gender: "FEMALE", dateOfBirth: "1998-01-15" }));
  for (const c of [g, b]) await c.post("/api/matrimony/profile/submit", { visibilityConsent: true });
  for (const p of (await adminC.get("/api/admin/profiles?status=PENDING_REVIEW")).body) await adminC.post(`/api/admin/profiles/${p.id}/moderate`, { action: "APPROVE" });
  assert.equal((await g.post("/api/checkout", { product: "AI_MATRIMONY", idempotencyKey: "gtrialai123" })).body.freeReason, "TRIAL");
  const code = bp.body.profile.publicCode;
  assert.equal((await g.get(`/api/matrimony/profiles/${code}`)).body.jathagam.reason, "NO_MY_BIRTH");
  await g.put("/api/jathagam/birth-details", { ...birth, gender: "MALE", dateOfBirth: "1994-05-10", birthTime: "07:30" });
  assert.equal((await g.get(`/api/matrimony/profiles/${code}`)).body.jathagam.reason, "NO_THEIR_BIRTH");
  await b.put("/api/jathagam/birth-details", { ...birth, dateOfBirth: "1998-01-15", birthTime: "07:30" });
  const v0 = (await g.get(`/api/matrimony/profiles/${code}`)).body.jathagam;
  assert.equal(v0.available, true); assert.equal(v0.locked, true, "10 poruthams are a ₹10 purchase");
  assert.equal(v0.result, undefined); assert.ok(v0.charts.mine.moon && v0.charts.theirs.moon, "rasi charts shown before paying");
  // ₹10 porutham check from the profile / shortlist
  await db.query(`UPDATE "AppSetting" SET value='0' WHERE key LIKE 'trial.%'`);
  const pc = await g.post(`/api/matrimony/profiles/${code}/porutham`, { tradition: "TAMIL" });
  assert.equal(pc.status, 200, JSON.stringify(pc.body)); assert.equal(pc.body.status, "AWAITING_PAYMENT");
  assert.equal((await g.post(`/api/matrimony/profiles/${code}/porutham`, { tradition: "TAMIL" })).body.analysisId, pc.body.analysisId, "same check is reused");
  assert.equal((await g.post("/api/billing/quote", { product: "MATCH_ANALYSIS", analysisId: pc.body.analysisId })).body.amountPaise, 1000);
  const { verify } = await buy(g, "MATCH_ANALYSIS", { analysisId: pc.body.analysisId });
  assert.equal(verify!.body.order.status, "PAID");
  const full = await g.get(`/api/jathagam/matches/${pc.body.analysisId}`);
  assert.equal(full.body.bride.name, "Meena"); assert.equal(full.body.bride.dateOfBirth, undefined, "partner's birth data is not exposed");
  const v = await g.get(`/api/matrimony/profiles/${code}`);
  const j = v.body.jathagam;
  assert.equal(j.available, true); assert.equal(j.locked, false); assert.equal(j.myRole, "groom"); assert.equal(j.analysisId, pc.body.analysisId);
  assert.equal(j.result.poruthams.length, 10);
  assert.ok(["GOOD", "ACCEPTABLE", "WEAK", "NOT_RECOMMENDED"].includes(j.verdict.level));
  assert.match(j.verdict.title.ta, /[஀-௿]/);
  assert.ok(j.charts.mine.moon && j.charts.theirs.lagna, "both rasi charts");
  assert.ok(j.result.bride.nakshatra >= 1 && j.result.groom.nakshatra >= 1);
  const kerala = (await g.get(`/api/matrimony/profiles/${code}?tradition=KERALA`)).body.jathagam;
  assert.equal(kerala.tradition, "KERALA"); assert.equal(kerala.locked, true, "each tradition is its own check");
  // opt-out hides it
  await b.put("/api/matrimony/profile", { lifestyle: { shareHoroscope: false } });
  assert.equal((await g.get(`/api/matrimony/profiles/${code}`)).body.jathagam.reason, "NOT_SHARED");
});
test("matching result includes both rasi charts and a verdict; history shows stars and verdict", async () => {
  const a = await asha.get(`/api/jathagam/matches/${analysisId}`);
  assert.ok(a.body.charts.bride.lagna && a.body.charts.groom.moon); assert.ok(a.body.verdict.level);
  const list = await asha.get("/api/jathagam/matches");
  const row = list.body.find((m: any) => m.id === analysisId);
  assert.ok(row.brideStar >= 1 && row.groomStar >= 1); assert.ok(row.verdict); assert.equal(row.result, undefined);
});
test("assistant: understands English, Tamil and Malayalam and returns the page to open", async () => {
  const anon = new Client();
  const hello = await anon.post("/api/assistant", { message: "", lang: "ta" });
  assert.match(hello.body.reply, /சப்தாரா/); assert.ok(hello.body.chips.length >= 5);
  const r1 = await anon.post("/api/assistant", { message: "take me to horoscope matching", lang: "en" });
  assert.equal(r1.body.path, "/login?next=%2Fapp%2Fmatching%2Fnew", "signed-out users are sent to log in first");
  const r2 = await asha.post("/api/assistant", { message: "இன்றைய ராசி பலன் வேண்டும்", lang: "ta" });
  assert.equal(r2.body.path, "/app/daily");
  const r3 = await asha.post("/api/assistant", { message: "വരനെ തിരയണം", lang: "ml" });
  assert.equal(r3.body.path, "/app/search");
  assert.equal((await asha.post("/api/assistant", { message: "open admin", lang: "en" })).body.path, undefined, "admin page hidden from members");
  assert.equal((await adminC.post("/api/assistant", { message: "open admin", lang: "en" })).body.path, "/admin");
  const r4 = await asha.post("/api/assistant", { message: "blah qwerty", lang: "en" });
  assert.equal(r4.body.path, undefined); assert.ok(r4.body.chips.length);
});

// ───────── Nov 2026: access levels, gift coupons, hour grants, ignore list, castes ─────────
test("access: admin switches a member to General (no matrimony) and back; admin toggle works", async () => {
  const u = await newUser("General Guy", "8100000001");
  const id = (await db.one(`SELECT id FROM "User" WHERE email=$1`, [mail("8100000001")])).id;
  assert.equal((await u.get("/api/auth/me")).body.matrimonyAccess, true, "default: General + Matrimony");
  assert.equal((await u.put(`/api/admin/users/${id}/access`, { matrimony: false })).status, 403, "members cannot change access");
  assert.equal((await adminC.put(`/api/admin/users/${id}/access`, { matrimony: false })).status, 200);
  assert.equal((await u.get("/api/auth/me")).body.matrimonyAccess, false);
  for (const path of ["/api/matrimony/profile", "/api/matrimony/search", "/api/matrimony/interests", "/api/matrimony/communities"]) assert.equal((await u.get(path)).body.error.code, "MATRIMONY_ACCESS", path);
  assert.equal((await u.post("/api/billing/quote", { product: "LEGACY_SEARCH" })).body.error.code, "MATRIMONY_ACCESS");
  assert.equal((await u.post("/api/billing/quote", { product: "MATCH_ANALYSIS", tradition: "TAMIL" })).body.error?.code === "MATRIMONY_ACCESS", false, "Jathagam still works");
  assert.equal((await u.get("/api/jathagam/daily")).status, 200);
  const a = await u.post("/api/assistant", { message: "search for a groom", lang: "en" });
  assert.equal(a.body.path, undefined); assert.match(a.body.reply, /isn.t enabled/);
  assert.equal((await adminC.put(`/api/admin/users/${id}/access`, { matrimony: true, admin: true })).status, 200);
  assert.deepEqual((await u.get("/api/auth/me")).body.roles, ["USER", "ADMIN"]);
  assert.equal((await u.get("/api/admin/stats")).status, 200);
  assert.equal((await adminC.put(`/api/admin/users/${id}/access`, { matrimony: true, admin: false })).status, 200);
  assert.equal((await u.get("/api/admin/stats")).status, 403);
  const me = (await db.one(`SELECT id FROM "User" WHERE email='admin@example.com'`)).id;
  assert.equal((await adminC.put(`/api/admin/users/${me}/access`, { matrimony: true, admin: false })).body.error.code, "SELF");
  const detail = (await adminC.get(`/api/admin/users/${id}`)).body;
  assert.equal(detail.user.matrimonyAccess, true);
  // setting: new accounts start as General
  assert.equal((await adminC.put("/api/admin/settings/access.matrimonyByDefault", { value: false })).status, 200);
  const g = await newUser("New General", "8100000002");
  assert.equal((await g.get("/api/auth/me")).body.matrimonyAccess, false);
  await adminC.put("/api/admin/settings/access.matrimonyByDefault", { value: true });
});
test("free access in hours: 6 free hours of Legacy; unlimited daily predictions for 2 days", async () => {
  const u = await newUser("Hours User", "8100000003");
  const id = (await db.one(`SELECT id FROM "User" WHERE email=$1`, [mail("8100000003")])).id;
  assert.equal((await adminC.post(`/api/admin/users/${id}/grant`, { product: "LEGACY_SEARCH", hours: 6, reason: "Trial call" })).status, 200);
  const s = (await u.get("/api/billing/subscriptions")).body.find((x: any) => x.planCode === "LEGACY_SEARCH" && x.status === "ACTIVE");
  const hrs = (new Date(s.expiresAt).getTime() - Date.now()) / 3600_000;
  assert.ok(hrs > 5.9 && hrs < 6.1, String(hrs));
  assert.equal((await adminC.post(`/api/admin/users/${id}/grant`, { product: "DAILY_PREDICTION", days: 2, reason: "Festival" })).status, 200);
  await u.put("/api/jathagam/birth-details", birth);
  const d = (await u.get("/api/jathagam/daily")).body;
  for (const date of [d.today, d.tomorrow]) {
    const q = await u.post("/api/billing/quote", { product: "DAILY_PREDICTION", date });
    if (q.body.freeReason === "TRIAL") { await u.post("/api/checkout", { product: "DAILY_PREDICTION", date, idempotencyKey: "hrs" + date.replace(/-/g, "") }); continue; }
    assert.equal(q.body.freeReason, "GRANT", JSON.stringify(q.body));
    assert.equal((await u.post("/api/checkout", { product: "DAILY_PREDICTION", date, idempotencyKey: "hrs" + date.replace(/-/g, "") })).body.free, true);
  }
  assert.equal((await adminC.post(`/api/admin/users/${id}/grant`, { product: "AI_MATRIMONY", reason: "nothing" })).body.error.code, "VALIDATION");
});
test("gift coupon: admin gives ₹20; applied automatically once; can be cancelled", async () => {
  const u = await newUser("Coupon Gift", "8100000004");
  const id = (await db.one(`SELECT id FROM "User" WHERE email=$1`, [mail("8100000004")])).id;
  await u.put("/api/jathagam/birth-details", birth);
  await db.query(`UPDATE "AppSetting" SET value='0' WHERE key LIKE 'trial.%'`);
  const g = await adminC.post(`/api/admin/users/${id}/coupon`, { amountRupees: 20, note: "Thank you" });
  assert.equal(g.status, 200, JSON.stringify(g.body)); assert.match(g.body.code, /^GIFT-[0-9A-F]{8}$/);
  assert.equal((await u.get("/api/billing/coupons")).body.length, 1);
  assert.ok((await u.get("/api/notifications")).body.some((n: any) => n.title.en === "A ₹20 gift from Saptara"));
  const q = await u.post("/api/billing/quote", { product: "LEGACY_SEARCH" });
  assert.equal(q.body.amountPaise, 8000); assert.equal(q.body.discountCode, g.body.code);
  assert.equal((await groom.post("/api/billing/quote", { product: "LEGACY_SEARCH", discountCode: g.body.code })).body.error.code, "INVALID_CODE", "someone else's gift cannot be used");
  const { verify } = await buy(u, "LEGACY_SEARCH");
  assert.equal(verify!.body.order.status, "PAID");
  assert.equal((await u.get("/api/billing/coupons")).body.length, 0, "single use");
  // ₹10 gift covers a ₹10 matching completely
  const g2 = await adminC.post(`/api/admin/users/${id}/coupon`, { amountRupees: 10, product: "MATCH_ANALYSIS" });
  const m = await u.post("/api/jathagam/matches", { tradition: "TAMIL", bride: person("A", "1998-01-15"), groom: person("B", "1994-05-10") });
  assert.equal((await u.post("/api/billing/quote", { product: "DAILY_PREDICTION", date: (await u.get("/api/jathagam/daily")).body.today })).body.amountPaise, 100, "product-specific gift not used elsewhere");
  const mq = await u.post("/api/billing/quote", { product: "MATCH_ANALYSIS", analysisId: m.body.id });
  assert.equal(mq.body.amountPaise, 0); assert.equal(mq.body.freeReason, "COUPON");
  const g3 = await adminC.post(`/api/admin/users/${id}/coupon`, { amountRupees: 50 });
  assert.equal((await adminC.del(`/api/admin/coupons/${g3.body.code}`)).status, 200);
  assert.equal((await u.get("/api/billing/coupons")).body.some((c: any) => c.code === g3.body.code), false);
  assert.ok((await adminC.get(`/api/admin/users/${id}`)).body.coupons.length >= 3);
  assert.ok(g2.body.code);
});
let arun: Client;
test("matrimony: mother tongue / religion / caste are chosen from lists; caste preference filters search", async () => {
  const meera = await newUser("Meera S", "8100000005"); arun = await newUser("Arun P", "8100000006");
  const lists = (await arun.get("/api/matrimony/communities")).body;
  assert.deepEqual(lists.motherTongues, ["Tamil", "Malayalam"]);
  assert.ok(lists.communities.Tamil.Hindu["Brahmin - Iyer"].includes("Vadama"));
  assert.ok(lists.communities.Malayalam.Hindu.Nair.includes("Menon"));
  assert.equal((await meera.put("/api/matrimony/profile", profile({ displayName: "Meera", gender: "FEMALE", dateOfBirth: "1997-06-01", motherTongue: "English" }))).body.error.details.motherTongue, "INVALID_OPTION");
  const mp = await meera.put("/api/matrimony/profile", profile({ displayName: "Meera", gender: "FEMALE", dateOfBirth: "1997-06-01", religion: "Hindu", community: "Brahmin - Iyer", subCaste: "Vadama" }));
  assert.equal(mp.status, 200); assert.equal(mp.body.profile.subCaste, "Vadama");
  await meera.post("/api/matrimony/profile/submit", { visibilityConsent: true });
  await adminC.post(`/api/admin/profiles/${mp.body.profile.id}/moderate`, { action: "APPROVE" });
  const ap = await arun.put("/api/matrimony/profile", profile({ displayName: "Arun", gender: "MALE", dateOfBirth: "1994-02-02", heightCm: 176, religion: "Hindu", community: "Nadar" }));
  assert.equal(ap.status, 200);
  const arunId = (await db.one(`SELECT id FROM "User" WHERE email=$1`, [mail("8100000006")])).id;
  await adminC.post(`/api/admin/users/${arunId}/grant`, { product: "LEGACY_SEARCH", days: 30, reason: "test" });
  assert.equal((await arun.put("/api/matrimony/preferences", { ageMin: 22, ageMax: 32, casteNoBar: false, communities: [] })).body.error.details.communities, "REQUIRED");
  assert.equal((await arun.put("/api/matrimony/preferences", { ageMin: 22, ageMax: 32, casteNoBar: false, communities: ["Nadar"] })).status, 200);
  assert.equal((await arun.get("/api/matrimony/search?matchMyPreferences=1")).body.results.some((x: any) => x.displayName === "Meera"), false, "caste filter excludes the Iyer bride");
  const p = await arun.put("/api/matrimony/preferences", { ageMin: 22, ageMax: 32, casteNoBar: false, communities: ["Nadar", "Brahmin - Iyer"] });
  assert.deepEqual(p.body.communities, ["Nadar", "Brahmin - Iyer"]);
  assert.equal((await arun.get("/api/matrimony/search?matchMyPreferences=1")).body.results.some((x: any) => x.displayName === "Meera"), true);
  const nb = await arun.put("/api/matrimony/preferences", { ageMin: 22, ageMax: 32, casteNoBar: true, communities: ["Nadar"] });
  assert.equal(nb.body.casteNoBar, true); assert.deepEqual(nb.body.communities, [], "caste no bar clears the list");
  assert.equal((await arun.get("/api/matrimony/search?community=Nadar")).body.total, 0, "refine filter by community");
  assert.equal((await arun.get("/api/matrimony/search?community=Brahmin%20-%20Iyer")).body.results[0].displayName, "Meera");
});
test("search buckets: ignore hides a profile from results; shortlist brings it back", async () => {
  const s = await arun.get("/api/matrimony/search");
  const card = s.body.results[0];
  assert.equal((await arun.post("/api/matrimony/ignored", { profileId: card.id })).status, 200);
  assert.equal((await arun.get("/api/matrimony/search")).body.results.some((x: any) => x.id === card.id), false);
  assert.equal((await arun.get("/api/matrimony/ignored")).body[0].id, card.id);
  assert.equal((await arun.get("/api/matrimony/shortlist")).body.some((x: any) => x.id === card.id), false, "ignoring removes it from the shortlist");
  assert.equal((await arun.post("/api/matrimony/shortlist", { profileId: card.id, kind: "SHORTLIST" })).status, 200);
  assert.equal((await arun.get("/api/matrimony/ignored")).body.length, 0);
  assert.equal((await arun.get("/api/matrimony/search")).body.results.some((x: any) => x.id === card.id), true);
  await arun.post("/api/matrimony/ignored", { profileId: card.id });
  assert.equal((await arun.del(`/api/matrimony/ignored/${card.id}`)).status, 200);
  assert.equal((await arun.get("/api/matrimony/search")).body.results.some((x: any) => x.id === card.id), true);
});

// ───────── Nov 14: day timings, staff roles, astrologers, reconciliation ─────────
test("daily prediction includes Nalla Neram, Rahu Kalam, Yamagandam, Kuligai, Gowri and Chandrashtamam", async () => {
  const d = (await asha.get("/api/jathagam/daily")).body;
  const date = d.purchased[0].date;
  const p = (await asha.get(`/api/jathagam/daily/${date}`)).body;
  const tm = p.timings;
  assert.ok(tm.sunrise < tm.sunset);
  for (const k of ["rahuKalam", "yamagandam", "kuligai"]) assert.ok(tm[k].start >= tm.sunrise && tm[k].end <= tm.sunset, k);
  assert.equal(tm.gowri.day.length, 8); assert.equal(tm.gowri.night.length, 8);
  assert.ok(tm.nallaNeram.length >= 2 && tm.nallaNeram.every((n: any) => ["AMIRDHA", "UTHI", "LAABAM", "DHANAM", "SUGAM"].includes(n.name)));
  for (const n of tm.nallaNeram) for (const k of ["rahuKalam", "yamagandam", "kuligai"]) assert.ok(n.end <= tm[k].start || n.start >= tm[k].end, "Nalla Neram never overlaps " + k);
  assert.equal(tm.chandrashtamam.rasi, ((p.rasi + 6) % 12) + 1);
  assert.equal(tm.placeName, "Madurai");
});
test("timings engine matches published Gowri Panchangam / Rahu Kalam (New Delhi, 2 Nov 2026)", async () => {
  const { dayTimings } = await import("../packages/astro-engine/src/timings.ts");
  const t = dayTimings({ date: "2026-11-02", latitude: 28.6139, longitude: 77.209, timeZone: "Asia/Kolkata" });
  const hm = (s: string) => new Date(s).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
  assert.ok(["06:33", "06:34"].includes(hm(t.sunrise)), hm(t.sunrise));
  assert.ok(["07:55", "07:56"].includes(hm(t.rahuKalam.start)) && ["09:18", "09:19"].includes(hm(t.rahuKalam.end)));
  assert.deepEqual(t.gowri.day.map((g: any) => g.name), ["AMIRDHA", "VISHAM", "ROGAM", "LAABAM", "DHANAM", "SUGAM", "SORAM", "UTHI"]);
  assert.deepEqual(t.gowri.night.slice(0, 4).map((g: any) => g.name), ["SUGAM", "SORAM", "UTHI", "AMIRDHA"]);
});

let supportC: Client, financeC: Client;
test("staff roles: Support handles member queries, Finance sees money only, Admin everything", async () => {
  supportC = await newUser("Sita Support", "8200000001"); financeC = await newUser("Faiz Finance", "8200000002");
  const sid = (await db.one(`SELECT id FROM "User" WHERE email=$1`, [mail("8200000001")])).id;
  const fid = (await db.one(`SELECT id FROM "User" WHERE email=$1`, [mail("8200000002")])).id;
  assert.deepEqual((await adminC.put(`/api/admin/users/${sid}/access`, { matrimony: true, roles: ["SUPPORT"] })).body.roles.sort(), ["SUPPORT", "USER"]);
  assert.deepEqual((await adminC.put(`/api/admin/users/${fid}/access`, { matrimony: true, roles: ["FINANCE"] })).body.roles.sort(), ["FINANCE", "USER"]);
  // Support
  for (const path of ["/api/admin/users", "/api/admin/tickets", "/api/admin/consultation-review"]) assert.equal((await supportC.get(path)).status, 200, path);
  for (const path of ["/api/admin/payments", "/api/admin/stats", "/api/admin/reconciliation", "/api/admin/settings", "/api/admin/astrologers"]) assert.equal((await supportC.get(path)).status, 403, path);
  // Finance
  for (const path of ["/api/admin/payments", "/api/admin/reconciliation", "/api/admin/astrologer-payouts", "/api/admin/stats", "/api/admin/subscriptions"]) assert.equal((await financeC.get(path)).status, 200, path);
  for (const path of ["/api/admin/users", "/api/admin/tickets", "/api/admin/consultation-review", "/api/admin/settings"]) assert.equal((await financeC.get(path)).status, 403, path);
  const pay = (await financeC.get("/api/admin/payments")).body.rows?.[0] ?? (await financeC.get("/api/admin/payments")).body[0];
  assert.equal((await financeC.post(`/api/admin/payments/${pay.id}/refund`, { amountPaise: 100, reason: "x" })).status, 403, "finance is view-only");
  // roles can be changed back; staff roles never include ASTROLOGER from here
  assert.equal((await adminC.put(`/api/admin/users/${fid}/access`, { matrimony: true, roles: ["ASTROLOGER"] })).status, 400);
});

let astroC: Client, astroId: string, consultId: string;
test("astrologers: apply → admin approves → ranked list with astrologer fee + ₹50", async () => {
  astroC = await newUser("Pandit Raman", "8300000001");
  const ap = await astroC.post("/api/astrologers/apply", { displayName: "Raman Iyer", bio: "Thirty years of Jathagam reading and marriage matching in Madurai.", languages: ["Tamil", "English"], specialties: ["Marriage", "Career"], experienceYears: 30, feeRupees: 250 });
  assert.equal(ap.status, 200, JSON.stringify(ap.body)); astroId = ap.body.id;
  assert.equal((await asha.get("/api/astrologers")).body.length, 0, "pending astrologers are not listed");
  assert.equal((await astroC.get("/api/astrologer/consultations")).status, 403);
  assert.equal((await supportC.post(`/api/admin/astrologers/${astroId}/review`, { action: "APPROVE" })).status, 403, "only admins approve");
  assert.equal((await adminC.post(`/api/admin/astrologers/${astroId}/review`, { action: "APPROVE" })).status, 200);
  assert.ok((await astroC.get("/api/auth/me")).body.roles.includes("ASTROLOGER"));
  const second = await newUser("Jyothi Nair", "8300000002");
  const a2 = await second.post("/api/astrologers/apply", { displayName: "Jyothi Nair", bio: "Kerala tradition astrologer, Thrissur. Matching and muhurtham.", languages: ["Malayalam"], specialties: ["Muhurtham"], experienceYears: 12, feeRupees: 150 });
  await adminC.post(`/api/admin/astrologers/${a2.body.id}/review`, { action: "APPROVE" });
  const list = (await asha.get("/api/astrologers")).body;
  assert.equal(list.length, 2);
  const raman = list.find((x: any) => x.id === astroId);
  assert.equal(raman.feePaise, 25000); assert.equal(raman.platformFeePaise, 5000); assert.equal(raman.totalPaise, 30000);
  assert.equal(raman.rating, null);
});
test("consultation: pay ₹250 + ₹50; astrologer sees an alias, never the name; every message is reviewed first", async () => {
  const cr = await asha.post("/api/consultations", { astrologerId: astroId, topic: "MARRIAGE", question: "When is a good time for my marriage? Is this year favourable?", shareBirth: true });
  assert.equal(cr.status, 200, JSON.stringify(cr.body)); consultId = cr.body.id;
  const q = await asha.post("/api/billing/quote", { product: "CONSULTATION", consultationId: consultId });
  assert.equal(q.body.amountPaise, 30000); assert.equal(q.body.freeReason, null, "no free trial for consultations");
  assert.equal((await astroC.get(`/api/astrologer/consultations/${consultId}`)).status, 404, "unpaid consultations are invisible to the astrologer");
  const { verify } = await buy(asha, "CONSULTATION", { consultationId: consultId });
  assert.equal(verify!.body.order.status, "PAID");
  assert.equal((await asha.get(`/api/consultations/${consultId}`)).body.consultation.status, "OPEN");
  // astrologer: question still waiting for review
  let view = (await astroC.get(`/api/astrologer/consultations/${consultId}`)).body;
  assert.match(view.consultation.memberAlias, /^Member [A-Z0-9]{4}$/);
  assert.equal(view.messages.length, 0);
  assert.equal(JSON.stringify(view).includes("Asha"), false, "member name never reaches the astrologer");
  assert.ok(view.birth.nakshatra >= 1 && view.birth.placeName === "Madurai", "birth details shared with consent");
  // review queue: support approves the question
  const queue = (await supportC.get("/api/admin/consultation-review")).body;
  const qm = queue.find((m: any) => m.consultationId === consultId);
  assert.equal(qm.memberName, "Asha Jayaraman", "reviewers see who is asking");
  assert.equal((await supportC.post(`/api/admin/consultation-messages/${qm.id}`, { action: "APPROVE" })).status, 200);
  view = (await astroC.get(`/api/astrologer/consultations/${consultId}`)).body;
  assert.equal(view.messages.length, 1);
  // astrologer replies in writing and by voice
  const reply = await astroC.post(`/api/astrologer/consultations/${consultId}/messages`, { body: "Your 7th house is strong this year. Between March and June is favourable." });
  assert.equal(reply.status, 200, JSON.stringify(reply.body)); assert.equal(reply.body.status, "PENDING");
  const voice = await astroC.req("POST", `/api/astrologer/consultations/${consultId}/messages?seconds=12`, undefined, { data: Buffer.from("OggS fake opus audio data"), type: "audio/ogg" });
  assert.equal(voice.status, 200, JSON.stringify(voice.body)); assert.ok(voice.body.audio);
  assert.equal((await asha.get(`/api/consultations/${consultId}`)).body.messages.filter((m: any) => m.sender === "ASTROLOGER").length, 0, "member sees replies only after review");
  // reviewer rejects one, approves the other
  const pend = (await adminC.get("/api/admin/consultation-review")).body.filter((m: any) => m.consultationId === consultId);
  assert.equal(pend.length, 2);
  const textMsg = pend.find((m: any) => m.body), voiceMsg = pend.find((m: any) => m.audio);
  assert.equal((await adminC.post(`/api/admin/consultation-messages/${voiceMsg.id}`, { action: "REJECT" })).body.error.details.reason, "REQUIRED");
  await adminC.post(`/api/admin/consultation-messages/${voiceMsg.id}`, { action: "REJECT", reason: "Audio is unclear, please record again." });
  await adminC.post(`/api/admin/consultation-messages/${textMsg.id}`, { action: "APPROVE" });
  const mine = (await asha.get(`/api/consultations/${consultId}`)).body;
  assert.equal(mine.consultation.status, "ANSWERED");
  assert.equal(mine.messages.filter((m: any) => m.sender === "ASTROLOGER").length, 1);
  const astroSide = (await astroC.get(`/api/astrologer/consultations/${consultId}`)).body.messages.find((m: any) => m.id === voiceMsg.id);
  assert.equal(astroSide.status, "REJECTED"); assert.equal(astroSide.rejectReason, "Audio is unclear, please record again.");
  // the voice file is served only through a signed link
  const audio = await fetch(base + new URL(voice.body.audio, base).pathname + new URL(voice.body.audio, base).search);
  assert.equal(audio.status, 200); assert.equal(audio.headers.get("content-type"), "audio/ogg");
  assert.equal((await fetch(base + new URL(voice.body.audio, base).pathname)).status, 403);
  // member's voice follow-up goes to review too
  const mv = await asha.req("POST", `/api/consultations/${consultId}/messages?seconds=8`, undefined, { data: Buffer.from("webm fake"), type: "audio/webm" });
  assert.equal(mv.body.status, "PENDING");
  assert.equal((await asha.req("POST", `/api/consultations/${consultId}/messages`, undefined, { data: Buffer.from("x"), type: "video/mp4" })).status, 400);
});
test("feedback ranks astrologers; Finance records the payout; reconciliation adds up", async () => {
  assert.equal((await asha.post(`/api/consultations/${consultId}/close`, { rating: 5, feedback: "Very clear answer." })).status, 200);
  assert.equal((await asha.post(`/api/consultations/${consultId}/close`, { rating: 1 })).body.error.code, "ALREADY_RATED");
  const list = (await asha.get("/api/astrologers")).body;
  assert.equal(list[0].id, astroId, "rated astrologer ranks first"); assert.equal(list[0].rating, 5); assert.equal(list[0].ratingCount, 1);
  const me = (await astroC.get("/api/astrologer/me")).body;
  assert.equal(me.earnings.duePaise, 25000, "astrologer earns their fee; Saptara keeps ₹50");
  const due = (await financeC.get("/api/admin/astrologer-payouts")).body.due.find((d: any) => d.id === astroId);
  assert.equal(due.duePaise, 25000);
  assert.equal((await financeC.post("/api/admin/astrologer-payouts", { astrologerId: astroId, reference: "NEFT UTR 1234567" })).status, 200);
  assert.equal((await financeC.post("/api/admin/astrologer-payouts", { astrologerId: astroId, reference: "again" })).body.error.code, "NOTHING_DUE");
  assert.equal((await astroC.get("/api/astrologer/me")).body.earnings.paidPaise, 25000);
  const rec = (await financeC.get("/api/admin/reconciliation")).body;
  const total = rec.reduce((s: number, r: any) => s + r.ordersPaise, 0), captured = rec.reduce((s: number, r: any) => s + r.capturedPaise, 0);
  assert.ok(total > 0); assert.ok(rec.some((r: any) => r.consultationPaise === 30000));
  assert.ok(captured >= total, "every paid order has captured money behind it");
  // suspension hides the astrologer and removes the role
  await adminC.post(`/api/admin/astrologers/${astroId}/review`, { action: "SUSPEND", note: "Holiday" });
  assert.equal((await asha.get("/api/astrologers")).body.some((x: any) => x.id === astroId), false);
  assert.equal((await astroC.get("/api/astrologer/consultations")).status, 403);
});

// ───────────────────────── Nov 17 round ─────────────────────────
test("rasi palan differs for every rasi; timings follow the member's current location", async () => {
  const d = (await asha.get("/api/jathagam/daily")).body; const date = d.purchased[0].date;
  const birthPlace = (await asha.get(`/api/jathagam/daily/${date}`)).body;
  assert.equal(birthPlace.timings.placeSource, "BIRTH");
  // in New Delhi now (birth place Madurai): sunrise/sunset and Rahu Kalam move with the place
  const here = (await asha.get(`/api/jathagam/daily/${date}?lat=28.614&lon=77.209&tz=Asia%2FKolkata`)).body;
  assert.equal(here.timings.placeSource, "CURRENT");
  assert.match(here.timings.placeName, /Delhi/);
  assert.notEqual(here.timings.sunrise, birthPlace.timings.sunrise);
  assert.notEqual(here.timings.rahuKalam.start, birthPlace.timings.rahuKalam.start);
  // nonsense input falls back safely
  assert.equal((await asha.get(`/api/jathagam/daily/${date}?lat=abc&lon=1&tz=Asia%2FKolkata`)).body.timings.placeSource, "BIRTH");
  assert.equal((await asha.get(`/api/jathagam/daily/${date}?lat=10&lon=78&tz=Not%2FA_Zone`)).body.timings.placeSource, "BIRTH");
  // the engine gives each rasi its own reading
  const { dailyPrediction } = await import("../packages/astro-engine/src/index.ts");
  const texts = new Set(Array.from({ length: 12 }, (_, i) => dailyPrediction({ rasi: i + 1, nakshatra: 2 * i + 1 }, date).text.ta.general));
  assert.equal(texts.size, 12);
});

test("cloud voice: off without a key; with a key Tamil/Malayalam text comes back as audio", async () => {
  const { config } = await import("../apps/server/src/config.ts");
  assert.deepEqual((await asha.get("/api/tts/config")).body, { cloud: false });
  assert.equal((await asha.post("/api/tts", { text: "வணக்கம்", lang: "ta" })).body.error.code, "TTS_NOT_CONFIGURED");
  const http = await import("node:http");
  const seen: any[] = [];
  const fakeTts = http.createServer(async (req, res) => {
    let raw = ""; for await (const ch of req) raw += ch;
    const ok = new URL(req.url!, "http://x").searchParams.get("key") === "tts-key";
    seen.push(JSON.parse(raw));
    res.writeHead(ok ? 200 : 403, { "content-type": "application/json" });
    res.end(JSON.stringify(ok ? { audioContent: Buffer.from("ID3-fake-mp3").toString("base64") } : { error: { message: "bad key" } }));
  });
  await new Promise<void>((r) => fakeTts.listen(0, r));
  Object.assign(config.tts, { key: "tts-key", apiBase: `http://localhost:${(fakeTts.address() as any).port}` });
  try {
    assert.deepEqual((await asha.get("/api/tts/config")).body, { cloud: true });
    const r = await asha.req("POST", "/api/tts", { text: "இன்று நல்ல நாள்.", lang: "ta" });
    assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "audio/mpeg");
    assert.equal(seen[0].voice.languageCode, "ta-IN");
    await asha.post("/api/tts", { text: "ഇന്ന് നല്ല ദിവസം.", lang: "ml" });
    assert.equal(seen[1].voice.languageCode, "ml-IN");
    assert.equal((await new Client().post("/api/tts", { text: "x", lang: "ta" })).status, 401, "signed-in members only");
  } finally { Object.assign(config.tts, { key: "" }); fakeTts.close(); }
});

test("account photo: optional, re-encoded square, only via signed link; can be removed", async () => {
  const sharp = (await import("sharp")).default;
  const jpg = await sharp({ create: { width: 900, height: 600, channels: 3, background: "#5A3E8C" } }).jpeg().withMetadata({ exif: { IFD0: { Artist: "GPS secret" } } }).toBuffer();
  const up = await asha.req("POST", "/api/me/photo", undefined, { data: jpg, type: "image/jpeg" });
  assert.equal(up.status, 200, JSON.stringify(up.body));
  const me = (await asha.get("/api/auth/me")).body;
  assert.equal(me.hasPhoto, true); assert.match(me.avatarUrl, /^\/api\/media\/avatars\//);
  const img = await fetch(base + me.avatarUrl); assert.equal(img.status, 200);
  const meta = await sharp(Buffer.from(await img.arrayBuffer())).metadata();
  assert.equal(meta.width, 480); assert.equal(meta.height, 480); assert.equal(meta.exif, undefined);
  assert.equal((await fetch(base + me.avatarUrl.replace(/sig=[^&]+/, "sig=bad"))).status, 403);
  assert.equal((await asha.req("POST", "/api/me/photo", undefined, { data: Buffer.from("nope"), type: "image/png" })).body.error.code, "BAD_IMAGE");
  assert.equal((await asha.req("DELETE", "/api/me/photo")).status, 200);
  assert.equal((await asha.get("/api/auth/me")).body.hasPhoto, false);
});

test("astrologer account: only the astrologer desk; admin sees 'Astrologer' as the access", async () => {
  const jo = await newUser("Jothidar Muthu", "8400000001");
  const ap = await jo.post("/api/astrologers/apply", { displayName: "Muthu Jothidar", bio: "Vakya panchangam, 20 years in Trichy; marriage and muhurtham.", languages: ["Tamil"], specialties: [], experienceYears: 20, feeRupees: 200 });
  // before approval it is an ordinary member
  assert.equal((await jo.get("/api/jathagam/daily")).status, 200);
  await adminC.post(`/api/admin/astrologers/${ap.body.id}/review`, { action: "APPROVE" });
  for (const p of ["/api/jathagam/daily", "/api/jathagam/matches", "/api/matrimony/search", "/api/matrimony/profile", "/api/consultations", "/api/billing/payments"]) {
    const r = await jo.get(p); assert.equal(r.status, 403, p); assert.equal(r.body.error.code, "ASTROLOGER_ACCOUNT", p);
  }
  for (const p of ["/api/astrologer/me", "/api/astrologer/consultations", "/api/notifications", "/api/auth/me", "/api/support/tickets"]) assert.equal((await jo.get(p)).status, 200, p);
  const uid = (await db.one(`SELECT id FROM "User" WHERE email=$1`, [mail("8400000001")])).id;
  const d = (await adminC.get(`/api/admin/users/${uid}`)).body;
  assert.ok(d.roles.includes("ASTROLOGER")); assert.equal(d.astrologer.status, "APPROVED");
  // suspending makes it a normal member account again
  await adminC.post(`/api/admin/astrologers/${ap.body.id}/review`, { action: "SUSPEND", note: "test" });
  assert.equal((await jo.get("/api/jathagam/daily")).status, 200);
});

test("first question to an astrologer can be a voice note (held until paid, then reviewed)", async () => {
  const list = (await asha.get("/api/astrologers")).body; const a = list[0];
  const c = await asha.post("/api/consultations", { astrologerId: a.id, topic: "CAREER", shareBirth: true });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  const v = await asha.req("POST", `/api/consultations/${c.body.id}/messages?seconds=12`, undefined, { data: Buffer.from("OggS fake voice"), type: "audio/ogg" });
  assert.equal(v.status, 200); assert.equal(v.body.status, "PENDING");
  assert.equal((await supportC.get("/api/admin/consultation-review")).body.some((m: any) => m.consultationId === c.body.id), false, "unpaid questions are not in the review queue");
  await buy(asha, "CONSULTATION", { consultationId: c.body.id });
  assert.equal((await supportC.get("/api/admin/consultation-review")).body.some((m: any) => m.consultationId === c.body.id && m.audio), true, "after payment the voice question is reviewed");
});

test("support mailbox: sync from IMAP, read, reply and reply-all via SMTP; threads; staff only", async () => {
  const { startFakeMail } = await import("./fake-mail.ts");
  const { config } = await import("../apps/server/src/config.ts");
  const fm = await startFakeMail({ user: "adminsaptara@gmail.com", password: "abcd efgh ijkl mnop" });
  const before = { ...config.mailbox };
  assert.equal((await supportC.get("/api/admin/mail/status")).body.configured, false);
  Object.assign(config.mailbox, { address: "adminsaptara@gmail.com", password: "abcd efgh ijkl mnop", imapHost: "127.0.0.1", imapPort: fm.imapPort, smtpHost: "127.0.0.1", smtpPort: fm.smtpPort, tls: false });
  try {
    fm.deliver([
      "From: =?UTF-8?B?4K6G4K6a4K6+?= <Asha@Example.com>", "To: Saptara <adminsaptara@gmail.com>", "Cc: brother@example.com, adminsaptara@gmail.com",
      "Subject: =?UTF-8?B?4K6q4K6j4K6u4K+NIOCumuCvhuCusuCvgeCupOCvjeCupOCuv+Cur+CvgeCuruCvjSDgrqrgrrLgrqngr40g4K614K6w4K614K6/4K6y4K+N4K6y4K+I?=", "Date: Tue, 17 Nov 2026 10:00:00 +0530", "Message-ID: <m1@example.com>",
      "MIME-Version: 1.0", 'Content-Type: multipart/mixed; boundary="XX"', "", "--XX", 'Content-Type: multipart/alternative; boundary="YY"', "", "--YY",
      "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: quoted-printable", "", "I paid =E2=82=B91 but the prediction is not showing.", "--YY",
      "Content-Type: text/html; charset=UTF-8", "", "<p>I paid ₹1 but the prediction is <b>not showing</b>.</p><script>alert(1)</script>", "--YY--",
      "--XX", 'Content-Type: application/pdf; name="receipt.pdf"', 'Content-Disposition: attachment; filename="receipt.pdf"', "Content-Transfer-Encoding: base64", "",
      Buffer.from("%PDF-1.4 fake receipt").toString("base64"), "--XX--", "",
    ].join("\n"));
    assert.equal((await financeC.get("/api/admin/mail/threads")).status, 403, "finance cannot read mail");
    assert.equal((await asha.get("/api/admin/mail/threads")).status, 403);
    const s = await supportC.post("/api/admin/mail/sync");
    assert.equal(s.status, 200, JSON.stringify(s.body)); assert.equal(s.body.fetched, 1);
    assert.equal((await supportC.post("/api/admin/mail/sync")).body.fetched, 0, "nothing fetched twice");
    const threads = (await supportC.get("/api/admin/mail/threads?status=OPEN")).body;
    assert.equal(threads.length, 1); assert.equal(threads[0].unread, 1);
    assert.equal(threads[0].subject, "பணம் செலுத்தியும் பலன் வரவில்லை");
    const t = (await supportC.get(`/api/admin/mail/threads/${threads[0].id}`)).body;
    const m = t.messages[0];
    assert.equal(m.from, "asha@example.com"); assert.equal(m.fromName, "ஆசா");
    assert.match(m.text, /I paid ₹1 but the prediction is not showing/);
    assert.equal(m.attachments[0].filename, "receipt.pdf");
    const att = await fetch(base + m.attachments[0].url);
    assert.equal(att.status, 200); assert.equal(att.headers.get("content-type"), "application/octet-stream"); assert.match(att.headers.get("content-disposition")!, /attachment/);
    assert.equal(await att.text(), "%PDF-1.4 fake receipt");
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(fm.inbox[0]!.flags.includes("\\Seen"), "opened mail is marked read in Gmail too");
    // reply-all: sender + brother; never ourselves
    const ra = await supportC.post(`/api/admin/mail/threads/${t.thread.id}/reply`, { mode: "replyAll", body: "Sorry! Your prediction is now unlocked.\n.\nRegards" });
    assert.equal(ra.status, 200, JSON.stringify(ra.body));
    const out = fm.sent[0]!;
    assert.equal(out.from, "adminsaptara@gmail.com");
    assert.deepEqual(out.to.sort(), ["asha@example.com", "brother@example.com"]);
    assert.match(out.data, /In-Reply-To: <m1@example.com>/); assert.match(out.data, /^Subject: =\?UTF-8\?B\?/m);
    assert.match(Buffer.from(out.data.split("\r\n\r\n")[1]!.replace(/\r\n/g, ""), "base64").toString(), /now unlocked\.\r?\n\.\r?\nRegards/);
    // plain reply goes only to the sender
    await adminC.post(`/api/admin/mail/threads/${t.thread.id}/reply`, { mode: "reply", body: "One more note." });
    assert.deepEqual(fm.sent[1]!.to, ["asha@example.com"]);
    // mark done; the member's answer (In-Reply-To our message) lands in the same thread and reopens it
    await supportC.patch(`/api/admin/mail/threads/${t.thread.id}`, { status: "DONE" });
    const ourId = /Message-ID: (<[^>]+>)/.exec(fm.sent[0]!.data)![1];
    fm.deliver(["From: asha@example.com", "To: adminsaptara@gmail.com", "Subject: Re: thanks", `In-Reply-To: ${ourId}`, `References: <m1@example.com> ${ourId}`, "Message-ID: <m2@example.com>", "", "Thank you, it works now."].join("\n"));
    await supportC.post("/api/admin/mail/sync");
    const t2 = (await supportC.get(`/api/admin/mail/threads/${t.thread.id}`)).body;
    assert.equal(t2.messages.length, 4); assert.equal(t2.thread.status, "OPEN");
    assert.equal(t2.messages.filter((x: any) => x.direction === "OUT").length, 2);
    // new e-mail; bad addresses refused
    assert.equal((await supportC.post("/api/admin/mail/send", { to: "not-an-email", subject: "x", body: "y" })).status, 400);
    assert.equal((await supportC.post("/api/admin/mail/send", { to: "someone@example.com", subject: "Welcome", body: "Hello" })).status, 200);
    // wrong password → clear error, recorded
    Object.assign(config.mailbox, { password: "wrong" });
    const bad = await supportC.post("/api/admin/mail/sync");
    assert.equal(bad.status, 502); assert.match(bad.body.error.message, /login failed/i); assert.doesNotMatch(bad.body.error.message, /wrong/);
    assert.match((await supportC.get("/api/admin/mail/status")).body.lastError, /login failed/i);
  } finally { Object.assign(config.mailbox, before); fm.close(); }
});

test("recently viewed: profiles a member opened are listed for 30 days", async () => {
  // (the admin has every plan free; the groom's test plan has expired by now)
  const live = await db.one(`SELECT "publicCode" FROM "MatrimonyProfile" WHERE status='APPROVED' AND "deletedAt" IS NULL LIMIT 1`);
  assert.ok(live, "an approved profile exists");
  assert.equal((await adminC.get(`/api/matrimony/profiles/${live.publicCode}`)).status, 200);
  const r = await adminC.get("/api/matrimony/recently-viewed");
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(r.body.some((p: any) => p.publicCode === live.publicCode));
});
