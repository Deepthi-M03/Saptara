// Notifications: in-app (DB), email, SMS and web push, honouring per-user preferences.
// Providers talk HTTP APIs directly (no SDKs). "console" providers log instead of sending (dev only).
import { config } from "./config.ts";
import type { Db } from "./db/pg.ts";
import { sendWebPush } from "./webpush.ts";

type L = "en" | "ta" | "ml";
type Msg = Record<L, string>;

export interface Outbox { sms: { to: string; text: string }[]; email: { to: string; subject: string; text: string }[] }
/** Messages sent through "console" providers; tests read OTPs from here. */
export const outbox: Outbox = { sms: [], email: [] };

/** True when a real SMS provider is configured with a key. */
export const smsConfigured = () => config.sms.provider !== "console" && !!config.sms.apiKey;
export const emailConfigured = () => config.email.provider !== "console" && !!config.email.apiKey;

export async function sendSms(to: string, text: string, opts: { otp?: string } = {}) {
  // Development safety net: a provider named without a key behaves like "console" instead of crashing.
  if (config.sms.provider === "console" || (!config.sms.apiKey && !config.isProd)) { outbox.sms.push({ to, text }); if (outbox.sms.length > 200) outbox.sms.shift(); console.log(`[sms → ${to}] ${text}`); return; }
  if (!config.sms.apiKey) throw new Error("SMS_API_KEY is not set");
  if (config.sms.provider === "msg91") {
    if (opts.otp) {
      // MSG91 OTP API: we generate the code; MSG91 delivers it with your DLT-approved OTP template.
      const u = new URL("https://control.msg91.com/api/v5/otp");
      u.searchParams.set("template_id", config.sms.templateOtp); u.searchParams.set("mobile", to.replace("+", "")); u.searchParams.set("otp", opts.otp);
      const res = await fetch(u, { method: "POST", headers: { authkey: config.sms.apiKey, "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(10_000) });
      const j: any = await res.json().catch(() => ({}));
      if (!res.ok || j.type === "error") throw new Error(`MSG91: ${j.message ?? res.status}`);
      return;
    }
    // Non-OTP notifications use a Flow template with a ##message## variable.
    const res = await fetch("https://control.msg91.com/api/v5/flow", {
      method: "POST", headers: { authkey: config.sms.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ template_id: config.sms.templateNotify || config.sms.templateOtp, short_url: "0", recipients: [{ mobiles: to.replace("+", ""), message: text.slice(0, 160) }] }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`MSG91 flow error ${res.status}`);
    return;
  }
  if (config.sms.provider === "2factor") {
    // 2Factor.in: OTP SMS with your approved template name (SMS_DLT_TEMPLATE_OTP). Indian numbers only.
    if (!opts.otp) return; // 2Factor OTP route only; other notifications go by email/push
    const phone = to.replace(/^\+91/, "");
    const res = await fetch(`https://2factor.in/API/V1/${encodeURIComponent(config.sms.apiKey)}/SMS/${phone}/${opts.otp}/${encodeURIComponent(config.sms.templateOtp || "OTP1")}`, { signal: AbortSignal.timeout(10_000) });
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok || j.Status !== "Success") throw new Error(`2Factor: ${j.Details ?? res.status}`);
    return;
  }
  throw new Error("Unknown SMS_PROVIDER " + config.sms.provider);
}

export async function sendEmail(to: string, subject: string, text: string, html?: string) {
  if (config.email.provider === "console" || (!config.email.apiKey && !config.isProd)) { outbox.email.push({ to, subject, text }); if (outbox.email.length > 200) outbox.email.shift(); console.log(`[email → ${to}] ${subject}: ${text}`); return; }
  if (config.email.provider === "resend") {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${config.email.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: config.email.from, to: [to], subject, text, html }), signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Resend error ${res.status}`);
    return;
  }
  throw new Error("Unknown EMAIL_PROVIDER " + config.email.provider);
}

// Notification types and which channels they use by default.
export const NOTIFICATION_TYPES = {
  REGISTRATION: ["IN_APP", "EMAIL"], PAYMENT_SUCCESS: ["IN_APP", "EMAIL", "SMS", "PUSH"], PAYMENT_FAILED: ["IN_APP", "EMAIL", "PUSH"],
  SUB_EXPIRING: ["IN_APP", "EMAIL", "SMS", "PUSH"], SUB_EXPIRED: ["IN_APP", "EMAIL"], SUB_RENEWED: ["IN_APP", "EMAIL"],
  INTEREST_RECEIVED: ["IN_APP", "PUSH", "EMAIL"], INTEREST_ACCEPTED: ["IN_APP", "PUSH", "EMAIL"], NEW_MESSAGE: ["IN_APP", "PUSH"],
  AI_RECOMMENDATION: ["IN_APP", "PUSH"], DAILY_AVAILABLE: ["IN_APP", "PUSH"], ANNOUNCEMENT: ["IN_APP", "PUSH"],
  PROFILE_STATUS: ["IN_APP", "EMAIL"], REFUND: ["IN_APP", "EMAIL"],
} as const;
export type NotificationType = keyof typeof NOTIFICATION_TYPES;

export function makeNotifier(db: Db, log: (o: object) => void) {
  async function notify(userId: string, type: NotificationType, title: Msg, body: Msg, data: Record<string, unknown> = {}) {
    const u = await db.one(`SELECT email, "emailVerifiedAt", mobile, "mobileVerifiedAt", "preferredLanguage" AS lang, status FROM "User" WHERE id=$1`, [userId]);
    if (!u || u.status === "DELETED") return;
    const prefs = new Map((await db.query(`SELECT channel, enabled FROM "NotificationPreference" WHERE "userId"=$1 AND type=$2`, [userId, type])).map((r) => [r.channel, r.enabled]));
    const on = (ch: string) => prefs.get(ch) ?? (NOTIFICATION_TYPES[type] as readonly string[]).includes(ch);
    const lang = (u.lang as L) ?? "en";
    // in-app always stored (it is the user's notification history)
    await db.query(`INSERT INTO "Notification"("userId",type,title,body,data) VALUES ($1,$2,$3,$4,$5)`, [userId, type, title, body, data]);
    const tasks: Promise<unknown>[] = [];
    if (on("EMAIL") && u.email && u.emailVerifiedAt) tasks.push(sendEmail(u.email, `Saptara: ${title[lang]}`, `${body[lang]}\n\n${config.appUrl}${(data.link as string) ?? "/app"}`));
    if (on("SMS") && u.mobile && u.mobileVerifiedAt) tasks.push(sendSms(u.mobile, `Saptara: ${body[lang]}`.slice(0, 300)));
    if (on("PUSH")) {
      for (const s of await db.query(`SELECT endpoint, p256dh, auth FROM "WebPushSubscription" WHERE "userId"=$1`, [userId])) {
        tasks.push(sendWebPush(s as any, JSON.stringify({ title: title[lang], body: body[lang], url: data.link ?? "/app" }))
          .then((st) => { if (st === 404 || st === 410) return db.query(`DELETE FROM "WebPushSubscription" WHERE endpoint=$1`, [s.endpoint]); }));
      }
    }
    for (const r of await Promise.allSettled(tasks)) if (r.status === "rejected") log({ level: "warn", msg: "notification channel failed", type, err: String(r.reason) });
  }
  return { notify };
}
export type Notifier = ReturnType<typeof makeNotifier>;
