// Browser end-to-end test: real server + real PostgreSQL + built website in headless Chromium.
// Razorpay's checkout.js is replaced by a stub that "pays" through the Razorpay test double, so the
// production verify/webhook code runs unchanged. Screenshots go to tests/screenshots/.
// Run: npm run build:web && DATABASE_ADMIN_URL=… node tests/browser.e2e.ts
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { startFakeRazorpay } from "./fake-razorpay.ts";
import { startFakeGoogle } from "./fake-google.ts";

const ADMIN_URL = process.env.DATABASE_ADMIN_URL ?? "postgresql://postgres:localtest@localhost:5432/postgres";
const DB = `saptara_e2e_${randomBytes(4).toString("hex")}`, DB_URL = ADMIN_URL.replace(/\/[^/]*$/, `/${DB}`);
Object.assign(process.env, { NODE_ENV: "test", DATABASE_URL: DB_URL, SESSION_SECRET: "s".repeat(40), TOKEN_HMAC_SECRET: "o".repeat(40), DEV_ECHO_LINKS: "true", GOOGLE_CLIENT_ID: "e2e-client", GOOGLE_CLIENT_SECRET: "e2e-secret",
  RAZORPAY_KEY_ID: "rzp_test_key", RAZORPAY_KEY_SECRET: "rzp_secret_e2e", RAZORPAY_WEBHOOK_SECRET: "whsec_e2e", STORAGE_DIR: `/tmp/${DB}`, WEB_DIST: "../web/dist" });
const SHOTS = new URL("./screenshots/", import.meta.url).pathname; mkdirSync(SHOTS, { recursive: true });

const { createPool } = await import("../apps/server/src/db/pg.ts");
const adm = createPool(ADMIN_URL, 1); await adm.query(`CREATE DATABASE ${DB}`); await adm.end();
const { migrate } = await import("../scripts/migrate.ts"); await migrate(DB_URL, { log: () => {} });
{ const d0 = createPool(DB_URL, 1); await d0.query(`UPDATE "AppSetting" SET value='0' WHERE key LIKE 'trial.%'`); await d0.end(); } // payment steps below test paid flows
const fakeOpts = { keySecret: "rzp_secret_e2e", webhookSecret: "whsec_e2e", webhookUrl: "" };
const fake = await startFakeRazorpay(fakeOpts);
const google = await startFakeGoogle({ clientId: "e2e-client", clientSecret: "e2e-secret" });
const { config } = await import("../apps/server/src/config.ts"); config.razorpay.apiBase = fake.url;
Object.assign(config.google, { authUrl: google.url + "/auth", tokenUrl: google.url + "/token", jwksUrl: google.url + "/certs" });
const { buildApp } = await import("../apps/server/src/main.ts");
const db = createPool(DB_URL, 5);
const { server } = buildApp(db, { log: () => {} });
await new Promise<void>((r) => server.listen(0, r));
const BASE = `http://localhost:${(server.address() as any).port}`;
fakeOpts.webhookUrl = BASE + "/api/webhooks/razorpay";
config.appUrl = BASE; // Google redirects back here

const { chromium } = await import("playwright");
const browser = await chromium.launch();
const STUB = `window.Razorpay=function(o){this.o=o;this.h={}};Razorpay.prototype.on=function(e,f){this.h[e]=f};
Razorpay.prototype.open=async function(){var o=this.o;var outcome=window.__rzpOutcome||"success";
 var r=await fetch("https://api.razorpay.com/__test/pay",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({order_id:o.order_id,outcome:outcome})}).then(function(x){return x.json()});
 if(outcome==="success"){o.handler({razorpay_order_id:r.razorpay_order_id,razorpay_payment_id:r.razorpay_payment_id,razorpay_signature:r.razorpay_signature})}
 else{this.h["payment.failed"]&&this.h["payment.failed"]({error:{description:"declined"}});o.modal&&o.modal.ondismiss&&o.modal.ondismiss()}};`;

async function newPage(viewport = { width: 1280, height: 860 }) {
  const ctx = await browser.newContext({ viewport, locale: "en-IN", timezoneId: "Asia/Kolkata" });
  await ctx.route("https://checkout.razorpay.com/v1/checkout.js", (r) => r.fulfill({ contentType: "text/javascript", body: STUB }));
  await ctx.route("https://api.razorpay.com/__test/pay", async (r) => {
    const res = await fetch(`http://localhost:${fake.port}/test/pay`, { method: "POST", headers: { "content-type": "application/json" }, body: r.request().postData()! });
    r.fulfill({ status: res.status, contentType: "application/json", body: await res.text(), headers: { "access-control-allow-origin": "*" } });
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/402|401|404|Failed to load resource/.test(m.text())) errors.push("console: " + m.text()); });
  return { page, ctx, errors };
}
const step = async (name: string, fn: () => Promise<void>) => { const t = Date.now(); try { await fn(); console.log(`ok   ${name} (${Date.now() - t}ms)`); } catch (e) { console.log(`FAIL ${name}`); throw e; } };

let failed = false;
try {
  const { page, errors } = await newPage();
  await step("home page renders with prices from the database", async () => {
    await page.goto(BASE + "/");
    await page.getByRole("heading", { level: 1 }).waitFor();
    for (const p of ["₹1", "₹10", "₹100", "₹300"]) await page.locator(".price .amount", { hasText: new RegExp(`^${p}$`) }).first().waitFor({ timeout: 5000 });
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 300) { scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 60)); } scrollTo({ top: 0, behavior: "instant" }); });
    await page.waitForTimeout(1800);
    await page.screenshot({ path: SHOTS + "01-home-en.png", fullPage: true });
    assert.equal(await page.locator(".hero-art .glass").count(), 3, "three badges around the logo");
    await page.locator(".hero-art .glass", { hasText: "Daily Rasi Palan" }).waitFor({ state: "attached" });
    assert.equal(await page.locator(".hero-art", { hasText: "Mesha" }).count(), 0);
  });
  await step("language switch: Tamil and Malayalam render across the page", async () => {
    await page.getByLabel("Language").first().selectOption("ta");
    await page.getByText("நட்சத்திரங்கள் இணையும் இடத்தில்", { exact: false }).waitFor();
    assert.ok(await page.getByRole("link", { name: "கட்டணங்கள்" }).first().isVisible());
    await page.screenshot({ path: SHOTS + "02-home-ta.png" });
    await page.getByLabel("மொழி").first().selectOption("ml");
    await page.getByText("നക്ഷത്രങ്ങൾ ചേരുന്നിടത്ത്", { exact: false }).waitFor();
    await page.getByLabel("ഭാഷ").first().selectOption("en");
  });
  await step("free birth-star calculator", async () => {
    await page.goto(BASE + "/jathagam/birth-chart");
    await page.getByLabel("Date of birth").fill("1997-03-21"); await page.getByLabel("Exact birth time").fill("06:45");
    await page.getByLabel("Birthplace").fill("Madu"); await page.getByRole("option", { name: /Madurai/ }).click();
    await page.getByRole("button", { name: "Calculate my chart" }).click();
    await page.getByTestId("chart-nakshatra").waitFor();
    await page.screenshot({ path: SHOTS + "03-birth-chart.png", fullPage: true });
  });
  await step("register with e-mail + password (no OTP) → straight into the app", async () => {
    await page.goto(BASE + "/register");
    await page.getByTestId("google-signin").waitFor();
    await page.waitForTimeout(900); await page.screenshot({ path: SHOTS + "19-register.png" });
    await page.getByLabel("Full name").fill("Asha Jayaraman"); await page.getByLabel("Email", { exact: true }).fill("asha@example.com");
    await page.getByTestId("reg-password").fill("secret123"); await page.getByLabel(/I agree to the Terms/).check();
    await page.getByTestId("reg-submit").click();
    await page.waitForURL(/\/app\/jathagam/);
  });
  await step("My Jathagam: save birth details → chart", async () => {
    await page.goto(BASE + "/app/jathagam");
    await page.getByLabel("Gender").selectOption("FEMALE"); await page.getByLabel("Date of birth").fill("1997-03-21"); await page.getByLabel("Exact birth time").fill("06:45");
    await page.getByLabel("Birthplace").fill("Madu"); await page.getByRole("option", { name: /Madurai/ }).click();
    await page.getByRole("button", { name: "Calculate my chart" }).click();
    await page.getByTestId("chart-nakshatra").waitFor();
    await page.screenshot({ path: SHOTS + "04-my-jathagam.png", fullPage: true });
  });
  await step("₹1 daily prediction: exact amount shown → Razorpay → prediction", async () => {
    // the member is in New Delhi today (born in Madurai): times must follow where they are
    await page.context().grantPermissions(["geolocation"], { origin: BASE }); await page.context().setGeolocation({ latitude: 28.614, longitude: 77.209 });
    await page.goto(BASE + "/app/daily");
    await page.getByRole("button", { name: /View for ₹1/ }).first().click();
    await page.getByTestId("quote-amount").waitFor(); assert.equal(await page.getByTestId("quote-amount").textContent(), "₹1");
    await page.screenshot({ path: SHOTS + "05-pay-confirm.png" });
    await page.getByTestId("pay-continue").click();
    await page.waitForURL(/\/app\/daily\/\d{4}-\d{2}-\d{2}$/); await page.getByText("Lucky colour").waitFor();
    await page.getByTestId("nalla-neram").waitFor(); await page.getByText("Rahu Kalam").first().waitFor(); await page.getByTestId("chandrashtamam").waitFor();
    await page.getByTestId("timings-place").filter({ hasText: /current location.*Delhi/ }).waitFor();
    await page.getByTestId("day-level").waitFor(); await page.locator(".tara-line").waitFor(); await page.locator(".month-line").waitFor();
    await new Promise((r) => setTimeout(r, 1200)); await page.screenshot({ path: SHOTS + "06-daily-prediction.png", fullPage: true });
  });
  await step("₹10 matching: failed payment keeps it locked; retry unlocks; PDF downloads", async () => {
    await page.goto(BASE + "/app/matching/new");
    const fillPerson = async (card: string, name: string, dob: string, place: string, pick: RegExp) => {
      const c = page.locator(".card", { has: page.getByRole("heading", { name: card, exact: true }) });
      await c.getByLabel("Name").fill(name); await c.getByLabel("Date of birth").fill(dob); await c.getByLabel("Exact birth time").fill("07:30");
      await c.getByLabel("Birthplace").fill(place); await c.getByRole("option", { name: pick }).first().click();
    };
    await fillPerson("Bride", "Meena", "1998-01-15", "Chen", /Chennai/); await fillPerson("Groom", "Karthik", "1994-05-10", "Coim", /Coimbatore/);
    await page.getByRole("button", { name: "Check compatibility" }).click();
    await page.getByText("Calculation ready").waitFor();
    await page.evaluate(() => ((window as any).__rzpOutcome = "fail"));
    await page.getByRole("button", { name: /Continue to payment · ₹10/ }).click(); await page.getByTestId("pay-continue").click();
    await page.getByTestId("pay-failed").waitFor(); await page.getByText("declined").waitFor();
    await page.waitForTimeout(700); await page.screenshot({ path: SHOTS + "20-payment-failed.png" });
    await page.evaluate(() => ((window as any).__rzpOutcome = "success"));
    await page.getByRole("button", { name: "Try again" }).click(); await page.getByTestId("pay-continue").click();
    await page.getByTestId("pay-success").waitFor(); await page.waitForTimeout(500); await page.screenshot({ path: SHOTS + "21-payment-success.png" });
    await page.getByTestId("match-score").waitFor();
    await page.screenshot({ path: SHOTS + "07-matching-result.png", fullPage: true });
    await page.getByLabel("Language").first().selectOption("ta");
    await page.getByText("தினப் பொருத்தம்").first().waitFor(); await page.getByText(/மணமகள் .* கணம்/).first().waitFor();
    await page.screenshot({ path: SHOTS + "07b-matching-result-ta.png", fullPage: true });
    await page.getByLabel("மொழி").first().selectOption("en");
    const href = await page.getByTestId("pdf-link").getAttribute("href");
    const res = await page.request.get(BASE + href!); assert.equal(res.headers()["content-type"], "application/pdf");
    const { writeFileSync } = await import("node:fs");
    writeFileSync(SHOTS + "report-ta.pdf", await (await page.request.get(BASE + href!.replace("lang=en", "lang=ta"))).body());
    const html = await page.request.get(BASE + href!.replace("&format=pdf", "").replace("lang=en", "lang=ta"));
    assert.match(await html.text(), /ஜாதகப் பொருத்த அறிக்கை/);
  });
  await step("payment history shows success, failure and invoice", async () => {
    await page.goto(BASE + "/app/payments"); await page.getByText(/SPT\/\d{4}-\d{2}\/\d{6}/).first().waitFor();
    assert.ok(await page.getByText("FAILED").first().isVisible());
    await page.screenshot({ path: SHOTS + "08-payments.png", fullPage: true });
  });
  await step("matrimony profile: create, upload photo, submit for review", async () => {
    await page.goto(BASE + "/app/matrimony");
    await page.getByLabel("Name shown to members").fill("Asha"); await page.getByLabel("Gender").selectOption("FEMALE");
    await page.getByLabel("Date of birth").fill("1997-03-21"); await page.getByLabel("Height (cm)").fill("162");
    await page.getByLabel("District").first().fill("Madurai"); await page.getByLabel("Current location").fill("Chennai");
    await page.getByLabel("Highest qualification").first().fill("M.Sc."); await page.getByLabel("Occupation").first().fill("Data Analyst");
    // mother tongue → religion → community → sub-caste are lists that depend on each other
    await page.getByTestId("mother-tongue").selectOption("Tamil"); await page.getByTestId("religion").selectOption("Hindu");
    await page.getByTestId("community").selectOption("Brahmin - Iyer"); await page.getByTestId("sub-caste").selectOption("Vadama");
    await page.getByTestId("caste-select").check();
    await page.getByTestId("caste-chips").getByRole("button", { name: "Brahmin - Iyer" }).click(); await page.getByTestId("caste-chips").getByRole("button", { name: "Pillai" }).click();
    await page.locator(".caste-pref").scrollIntoViewIfNeeded(); await page.waitForTimeout(500);
    await page.screenshot({ path: SHOTS + "26-caste-preferences.png" });
    await page.getByRole("button", { name: "Save", exact: true }).click(); await page.getByText("Saved").waitFor();
    const sharp = (await import("sharp")).default;
    const jpg = await sharp({ create: { width: 600, height: 800, channels: 3, background: "#4B2A7B" } }).jpeg().toBuffer();
    await page.getByTestId("photo-input").setInputFiles({ name: "me.jpg", mimeType: "image/jpeg", buffer: jpg });
    await page.locator(".photo-grid img").first().waitFor();
    await page.getByLabel(/I agree to show my profile/).check(); await page.getByTestId("submit-review").click();
    await page.getByText("Under review").first().waitFor();
    await page.screenshot({ path: SHOTS + "09-matrimony-profile.png", fullPage: true });
  });
  await step("My profile: optional account photo; Contact page shows the support e-mail", async () => {
    await page.goto(BASE + "/app/profile");
    const sharp = (await import("sharp")).default;
    const jpg = await sharp({ create: { width: 700, height: 500, channels: 3, background: "#C9A55C" } }).jpeg().toBuffer();
    await page.getByTestId("account-photo-input").setInputFiles({ name: "me.jpg", mimeType: "image/jpeg", buffer: jpg });
    await page.locator("img.avatar-lg").waitFor(); await page.locator(".dash-top img.avatar-sm").waitFor();
    await page.screenshot({ path: SHOTS + "36-account-photo.png" });
    await page.goto(BASE + "/contact"); assert.equal((await page.getByTestId("support-email").textContent())?.trim(), "✉ adminsaptara@gmail.com");
  });
  await step("search is gated until a plan is bought; ₹100 Legacy unlocks it", async () => {
    await page.goto(BASE + "/app/search"); await page.getByText(/needs Legacy Search/).waitFor();
    await page.goto(BASE + "/app/subscription");
    await page.locator(".card", { has: page.getByRole("heading", { name: "Legacy Search", exact: true }) }).getByRole("button", { name: "Choose plan" }).click();
    assert.equal(await page.getByTestId("quote-amount").textContent(), "₹100");
    await page.getByTestId("pay-continue").click(); await page.getByTestId("expiry-LEGACY_SEARCH").waitFor();
    await page.screenshot({ path: SHOTS + "10-subscription.png", fullPage: true });
    await page.goto(BASE + "/app/search"); await page.getByTestId("result-count").waitFor();
    // members to search for
    for (const [name, comm, code] of [["Karthik", "Brahmin - Iyer", "SPTE2E01"], ["Arun", "Pillai", "SPTE2E02"], ["Vivek", "Nadar", "SPTE2E03"]]) {
      const u = await db.one(`INSERT INTO "User"("fullName",email,status) VALUES ($1,$2,'ACTIVE') RETURNING id`, [name, name.toLowerCase() + "@example.com"]);
      await db.query(`INSERT INTO "MatrimonyProfile"(id,"userId","publicCode","displayName",gender,"dateOfBirth","heightCm","maritalStatus","motherTongue",country,state,district,"currentCity",qualification,occupation,religion,community,status,"profileVisibility","updatedAt")
        VALUES (gen_random_uuid(),$1,$2,$3,'MALE','1993-05-05',176,'NEVER_MARRIED','Tamil','IN','Tamil Nadu','Chennai','Chennai','B.E.','Engineer','Hindu',$4,'APPROVED','EVERYONE_SIGNED_IN',now())`, [u!.id, code, name, comm]);
    }
  });
  await step("search: five main filters, refine panel, shortlist and ignore buckets", async () => {
    await page.goto(BASE + "/app/search"); await page.getByTestId("result-count").waitFor();
    assert.match((await page.getByTestId("result-count").textContent())!, /^3 /);
    assert.equal(await page.getByLabel("District").count(), 0, "district only appears in the refine panel");
    await page.getByTestId("refine-toggle").click(); await page.getByTestId("refine-tongue").waitFor();
    await page.locator(".bucket").first().waitFor(); await page.waitForTimeout(600);
    await page.screenshot({ path: SHOTS + "27-search-refine.png", fullPage: true });
    await page.getByTestId("bucket-shortlist").first().click(); await page.getByText("★ Shortlisted").first().waitFor();
    await page.getByTestId("bucket-ignore").nth(1).click();
    await page.waitForFunction(() => document.querySelector("[data-testid=result-count]")?.textContent?.startsWith("2 "));
    await page.getByRole("tab", { name: "Ignored" }).click(); await page.getByTestId("bucket-restore").click();
    await page.getByRole("tab", { name: /Results/ }).click(); await page.waitForTimeout(400);
    await page.getByRole("tab", { name: "Shortlisted" }).click(); await page.locator(".profile-card").first().waitFor();
    // matching my partner preferences (Iyer or Pillai only) leaves out the Nadar profile
    await page.getByRole("tab", { name: /Results/ }).click();
    await page.getByLabel(/Match my partner preferences/).check(); await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("[data-testid=result-count]")?.textContent?.startsWith("2 "));
  });
  await step("assistant bubble understands a request and opens the page", async () => {
    await page.goto(BASE + "/app"); await page.getByTestId("assistant-fab").click();
    await page.getByText(/I'm the Saptara assistant/).waitFor();
    await page.screenshot({ path: SHOTS + "15-assistant.png" });
    await page.getByLabel(/Ask me or say where to go/).fill("take me to horoscope matching"); await page.keyboard.press("Enter");
    await page.waitForURL(BASE + "/app/matching/new"); await page.getByRole("heading", { name: "New matching" }).waitFor();
    await page.getByTestId("assistant-fab").click();
  });
  await step("matching history shows stars and verdict; result shows both rasi charts", async () => {
    await page.goto(BASE + "/app/matching"); await page.locator(".match-card").first().waitFor();
    await page.screenshot({ path: SHOTS + "16-matching-history.png", fullPage: true });
    await page.locator(".match-card").first().click(); await page.locator(".chart-pair .rasi-chart").nth(1).waitFor();
    await page.waitForTimeout(1200); await page.screenshot({ path: SHOTS + "17-matching-charts.png", fullPage: true });
  });
  assert.deepEqual(errors, [], "no JavaScript errors on the desktop flow");

  const m = await newPage({ width: 390, height: 844 });
  await step("mobile (390×844): home, menu, login, dashboard", async () => {
    await m.page.goto(BASE + "/"); await m.page.waitForTimeout(1500); await m.page.screenshot({ path: SHOTS + "11-mobile-home.png" });
    await m.page.getByRole("button", { name: "Menu" }).click(); await m.page.getByRole("link", { name: "Pricing" }).first().waitFor();
    await m.page.goto(BASE + "/login"); await m.page.getByTestId("login-email").fill("asha@example.com"); await m.page.getByTestId("login-password").fill("secret123");
    await m.page.waitForTimeout(600); await m.page.screenshot({ path: SHOTS + "22-mobile-login.png" });
    await m.page.getByTestId("login-submit").click(); await m.page.waitForURL(BASE + "/app");
    await m.page.waitForTimeout(1200); await m.page.screenshot({ path: SHOTS + "12-mobile-dashboard.png" });
    const overflow = await m.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `no horizontal scroll on mobile (overflow ${overflow}px)`);
    // Inside the Play Store app (TWA) paid purchases are not offered (Google Play payments policy)
    await m.page.goto(BASE + "/app/daily?source=twa"); await m.page.getByRole("button", { name: /View for ₹1/ }).first().click();
    await m.page.getByText(/Purchases aren't available in the Android app/).waitFor();
    assert.equal(await m.page.getByTestId("pay-continue").count(), 0);
    await m.page.screenshot({ path: SHOTS + "25-android-app-no-purchase.png" });
    const al = await m.page.request.get(BASE + "/.well-known/assetlinks.json"); assert.equal(al.status(), 200);
    const manifest = await m.page.request.get(BASE + "/manifest.webmanifest"); assert.equal((await manifest.json()).display, "standalone");
  });
  assert.deepEqual(m.errors, [], "no JavaScript errors on mobile");

  const { hashPassword } = await import("../apps/server/src/auth.ts");
  const u = await db.one(`INSERT INTO "User"("fullName",email,"passwordHash",status,"emailVerifiedAt") VALUES ('Site Admin','admin@example.com',$1,'ACTIVE',now()) RETURNING id`, [await hashPassword("adminpass123")]);
  await db.query(`INSERT INTO "UserRole"("userId",role) VALUES ($1,'ADMIN')`, [u!.id]);
  const a = await newPage();
  await step("admin: login → overview → approve profile → payments → refund", async () => {
    await a.page.goto(BASE + "/login"); await a.page.getByTestId("login-email").fill("admin@example.com"); await a.page.getByTestId("login-password").fill("adminpass123");
    await a.page.getByTestId("login-submit").click(); await a.page.waitForURL(BASE + "/admin");
    await a.page.getByText("Revenue this month").waitFor(); await a.page.screenshot({ path: SHOTS + "13-admin-overview.png", fullPage: true });
    await a.page.goto(BASE + "/admin/profiles"); await a.page.locator("[data-testid^=approve-]").first().click(); await a.page.getByText("Queue is empty").waitFor();
    await a.page.goto(BASE + "/admin/payments"); await a.page.getByTestId("payment-details").first().waitFor();
    await a.page.screenshot({ path: SHOTS + "14-admin-payments.png", fullPage: true });
    await a.page.getByTestId("payment-details").first().click(); // newest = Legacy ₹100
    await a.page.getByLabel("Refund amount").fill("100"); await a.page.getByLabel("Refund reason").fill("E2E refund test");
    await a.page.getByTestId("issue-refund").click(); await a.page.getByText("Refund requested").waitFor();
    await a.page.getByRole("button", { name: "Close" }).click();
    await a.page.goto(BASE + "/admin/users"); await a.page.getByRole("link", { name: "Asha Jayaraman" }).click();
    // free access in hours
    await a.page.locator(".grant-card").first().getByLabel("Service").selectOption("AI_MATRIMONY");
    await a.page.getByTestId("grant-days").fill("0"); await a.page.getByTestId("grant-hours").fill("12");
    await a.page.locator(".grant-card").first().getByLabel(/Reason/).fill("Festival offer"); await a.page.getByTestId("grant-free").click();
    await a.page.getByText("Free access given").waitFor();
    // ₹20 gift coupon
    await a.page.getByRole("button", { name: "₹20", exact: true }).click(); await a.page.getByTestId("give-coupon").click();
    await a.page.getByText(/Coupon GIFT-.* worth ₹20 given/).waitFor();
    // access: General only → matrimony pages disappear for the member
    await a.page.getByTestId("access-general").check(); await a.page.getByTestId("access-save").click(); await a.page.getByText("Access updated.").waitFor();
    await a.page.waitForTimeout(500); await a.page.screenshot({ path: SHOTS + "18-admin-grant.png", fullPage: true });
    await page.goto(BASE + "/app/search"); await page.getByText("Matrimony isn't enabled for your account").waitFor();
    assert.equal(await page.locator(".dash-nav").getByRole("link", { name: "Search matches" }).count(), 0);
    await page.screenshot({ path: SHOTS + "28-general-user.png" });
    await page.goto(BASE + "/app/subscription"); await page.getByText("My coupons").waitFor();
    await a.page.getByTestId("access-matrimony").check(); await a.page.getByTestId("access-save").click(); await a.page.getByText("Access updated.").waitFor();
    await page.goto(BASE + "/app/search"); await page.getByTestId("result-count").waitFor();
    // admin moves between the panel and the member dashboard
    await a.page.getByTestId("to-user-dashboard").click(); await a.page.waitForURL(BASE + "/app"); await a.page.getByTestId("to-admin").click(); await a.page.waitForURL(BASE + "/admin");
  });
  assert.deepEqual(a.errors, [], "no JavaScript errors in admin");

  const x = await newPage();
  await step("astrologer: apply → admin approves → member asks & pays ₹250+₹50 → each message reviewed both ways → rating", async () => {
    await x.page.goto(BASE + "/register"); await x.page.getByLabel("Full name").fill("Ramanathan Iyer"); await x.page.getByLabel("Email", { exact: true }).fill("astro@example.com");
    await x.page.getByTestId("reg-password").fill("astro12345"); await x.page.getByLabel(/I agree to the Terms/).check(); await x.page.getByTestId("reg-submit").click(); await x.page.waitForURL(/\/app/);
    await x.page.goto(BASE + "/app/astrologer"); await x.page.getByLabel("Name shown to members").fill("Jothidar Ramanathan");
    await x.page.getByLabel("About you").fill("Thirty years of Tamil jathagam practice, trained in Vakya and Thirukanitha panchangam methods.");
    await x.page.getByLabel("Your fee (₹)").fill("250"); await x.page.getByRole("button", { name: "Submit application" }).click();
    await x.page.getByText(/application is being reviewed/).waitFor();
    await a.page.goto(BASE + "/admin/astrologers"); await a.page.getByTestId("astro-approve").click(); await a.page.locator(".badge", { hasText: "APPROVED" }).first().waitFor();
    await a.page.screenshot({ path: SHOTS + "30-admin-astrologers.png", fullPage: true });
    // once approved, the account works only from the astrologer desk
    await x.page.goto(BASE + "/app/jathagam"); await x.page.waitForURL(/\/app\/astrologer$/);
    assert.equal(await x.page.locator(".dash-nav").getByText("My Jathagam").count(), 0); assert.equal(await x.page.locator(".dash-nav").getByText("Search matches").count(), 0);
    await x.page.locator(".dash-nav").getByText("Astrologer desk").first().waitFor();
    // member asks
    await page.goto(BASE + "/app/astrologers"); await page.getByTestId("astro-card").first().waitFor(); await new Promise((r) => setTimeout(r, 1200)); await page.screenshot({ path: SHOTS + "31-astrologers.png", fullPage: true });
    await page.getByTestId("astro-card").first().click(); await page.getByTestId("consult-question").fill("When is a good time for my marriage in the next two years?");
    await page.getByTestId("consult-pay").click(); await page.getByTestId("quote-amount").waitFor(); assert.equal(await page.getByTestId("quote-amount").textContent(), "₹300");
    await page.getByTestId("pay-continue").click(); await page.waitForURL(/\/app\/consultations\/[0-9a-f-]+$/); await page.getByText("Being checked").waitFor();
    await new Promise((r) => setTimeout(r, 1200)); await page.screenshot({ path: SHOTS + "32-consultation-member.png", fullPage: true });
    // support reviews the question → astrologer sees alias, not the name
    await a.page.goto(BASE + "/admin/review"); await a.page.getByTestId("review-approve").first().click(); await a.page.getByText("Nothing waiting").waitFor();
    await x.page.goto(BASE + "/app/astrologer"); await x.page.getByTestId("desk-item").first().click(); await x.page.getByText(/good time for my marriage/).waitFor();
    assert.equal(await x.page.getByText("Asha").count(), 0, "astrologer must not see the member's name");
    await x.page.getByTestId("consult-reply").fill("Your Guru transit favours marriage from mid-2027; Thai and Vaikasi months look best."); await x.page.getByRole("button", { name: "Send" }).click();
    await x.page.getByText("Being checked").waitFor(); await new Promise((r) => setTimeout(r, 1200)); await x.page.screenshot({ path: SHOTS + "33-astrologer-desk.png", fullPage: true });
    await page.reload(); assert.equal(await page.getByText(/Guru transit/).count(), 0, "reply hidden until reviewed");
    await a.page.goto(BASE + "/admin/review"); await a.page.getByText(/Guru transit/).waitFor(); await a.page.screenshot({ path: SHOTS + "34-admin-review.png", fullPage: true });
    await a.page.getByTestId("review-approve").first().click(); await a.page.getByText("Nothing waiting").waitFor();
    await page.reload(); await page.getByText(/Guru transit/).waitFor(); await page.getByTestId("rate-5").click(); await page.getByTestId("rate-submit").click(); await page.getByText("Thank you for your rating.").waitFor();
    await page.goto(BASE + "/app/astrologers"); await page.getByText("5.0").first().waitFor();
    await a.page.goto(BASE + "/admin/finance"); await a.page.getByText("Jothidar Ramanathan").first().waitFor(); await a.page.screenshot({ path: SHOTS + "35-admin-finance.png", fullPage: true });
  });
  assert.deepEqual(x.errors, [], "no JavaScript errors for astrologer");
  await step("admin mailbox page explains how to connect adminsaptara@gmail.com", async () => {
    await a.page.goto(BASE + "/admin/mail"); await a.page.getByText(/not connected yet/).waitFor();
    await a.page.screenshot({ path: SHOTS + "37-admin-mailbox.png" });
  });

  const g = await newPage();
  await step("Continue with Google: one click → account created → dashboard; forgot-password link works", async () => {
    await g.page.goto(BASE + "/login"); await g.page.waitForTimeout(900);
    await g.page.screenshot({ path: SHOTS + "23-login.png" });
    await g.page.getByTestId("google-signin").click();
    await g.page.waitForURL(BASE + "/app"); await g.page.getByText(/Priya/).first().waitFor(); await g.page.screenshot({ path: SHOTS + "24-google-dashboard.png" });
    await g.page.goto(BASE + "/app/settings"); await g.page.getByRole("heading", { name: "Set a password" }).waitFor();
    await g.page.getByTestId("new-password").fill("googlepass123"); await g.page.getByTestId("confirm-password").fill("googlepass12");
    await g.page.getByText("The two passwords don't match.").waitFor();
    assert.equal(await g.page.getByRole("button", { name: "Save", exact: true }).isDisabled(), true);
    await g.page.getByTestId("confirm-password").fill("googlepass123"); await g.page.getByRole("button", { name: "Save", exact: true }).click();
    await g.page.getByText("Your password has been changed.").waitFor();
    // e-mail reset link (development mode shows the link on screen)
    const r = await newPage();
    await r.page.goto(BASE + "/forgot-password"); await r.page.getByTestId("forgot-email").fill("asha@example.com");
    await r.page.getByRole("button", { name: "Send reset link" }).click(); await r.page.getByTestId("dev-reset-link").click();
    await r.page.waitForURL(/\/reset-password\?token=/); await r.page.getByTestId("reset-password").fill("newsecret123"); await r.page.getByTestId("reset-confirm").fill("newsecret123"); await r.page.getByTestId("reset-submit").click();
    await r.page.waitForURL(/\/login\?reset=1/); await r.page.getByTestId("login-email").fill("asha@example.com"); await r.page.getByTestId("login-password").fill("newsecret123");
    await r.page.getByTestId("login-submit").click(); await r.page.waitForURL(BASE + "/app");
    assert.deepEqual([...g.errors, ...r.errors], [], "no JavaScript errors in Google / reset flows");
  });
  console.log("browser e2e: all steps passed");
} catch (e) {
  failed = true; console.error(e);
} finally {
  await browser.close(); server.close(); fake.close(); google.close(); await db.end();
  const { closePdf } = await import("../apps/server/src/pdf.ts"); await closePdf();
  const adm2 = createPool(ADMIN_URL, 1); await adm2.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`); await adm2.end();
  process.exit(failed ? 1 : 0);
}
