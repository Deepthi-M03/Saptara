import type { Db } from "./db/pg.ts";
import { Router, bad, notFound } from "./http.ts";
import { V, EMAIL_RE, MOBILE_RE, normMobile } from "./v.ts";
import { NOTIFICATION_TYPES } from "./notify.ts";
import { config } from "./config.ts";

export function makeMisc(db: Db) {
  function routes(r: Router) {
    r.get("/api/health", async () => { await db.query("SELECT 1"); return { ok: true, time: new Date().toISOString() }; });

    // ── notifications
    r.get("/api/notifications", async (c) => db.query(`SELECT id, type, title, body, data, "readAt", "createdAt" FROM "Notification" WHERE "userId"=$1 ORDER BY "createdAt" DESC LIMIT 100`, [c.user!.id]), { auth: true });
    r.post("/api/notifications/:id/read", async (c) => { await db.query(`UPDATE "Notification" SET "readAt"=now() WHERE id=$1 AND "userId"=$2 AND "readAt" IS NULL`, [c.params.id, c.user!.id]); return { ok: true }; }, { auth: true });
    r.post("/api/notifications/read-all", async (c) => { await db.query(`UPDATE "Notification" SET "readAt"=now() WHERE "userId"=$1 AND "readAt" IS NULL`, [c.user!.id]); return { ok: true }; }, { auth: true });
    r.get("/api/notifications/preferences", async (c) => {
      const saved = await db.query(`SELECT type, channel, enabled FROM "NotificationPreference" WHERE "userId"=$1`, [c.user!.id]);
      const m = new Map(saved.map((s) => [`${s.type}|${s.channel}`, s.enabled]));
      return Object.entries(NOTIFICATION_TYPES).map(([type, defaults]) => ({ type, channels: Object.fromEntries(["IN_APP", "EMAIL", "SMS", "PUSH"].map((ch) => [ch, m.get(`${type}|${ch}`) ?? (defaults as readonly string[]).includes(ch)])) }));
    }, { auth: true });
    r.put("/api/notifications/preferences", async (c) => {
      const items = Array.isArray(c.body) ? c.body : [];
      for (const it of items) {
        if (!(it.type in NOTIFICATION_TYPES) || !["EMAIL", "SMS", "PUSH"].includes(it.channel) || typeof it.enabled !== "boolean") throw bad("VALIDATION", "Invalid preference.");
        await db.query(`INSERT INTO "NotificationPreference"("userId",type,channel,enabled) VALUES ($1,$2,$3,$4) ON CONFLICT ("userId",type,channel) DO UPDATE SET enabled=EXCLUDED.enabled`, [c.user!.id, it.type, it.channel, it.enabled]);
      }
      return { ok: true };
    }, { auth: true });
    r.get("/api/push/public-key", async () => ({ publicKey: config.vapid.publicKey || null }));
    r.post("/api/push/subscribe", async (c) => {
      const s = c.body; const ok = typeof s?.endpoint === "string" && /^https:\/\//.test(s.endpoint) && s.endpoint.length < 600 && typeof s?.keys?.p256dh === "string" && typeof s?.keys?.auth === "string";
      if (!ok) throw bad("VALIDATION", "Invalid push subscription.");
      await db.query(`INSERT INTO "WebPushSubscription"(endpoint,"userId",p256dh,auth) VALUES ($1,$2,$3,$4) ON CONFLICT (endpoint) DO UPDATE SET "userId"=EXCLUDED."userId", p256dh=EXCLUDED.p256dh, auth=EXCLUDED.auth`, [s.endpoint, c.user!.id, s.keys.p256dh, s.keys.auth]);
      return { ok: true };
    }, { auth: true });
    r.post("/api/push/unsubscribe", async (c) => { await db.query(`DELETE FROM "WebPushSubscription" WHERE endpoint=$1 AND "userId"=$2`, [String(c.body?.endpoint ?? ""), c.user!.id]); return { ok: true }; }, { auth: true });

    // ── support tickets (signed-in users) and contact form (anyone)
    r.get("/api/support/tickets", async (c) => db.query(`SELECT id, subject, category, status, "createdAt", "updatedAt" FROM "SupportTicket" WHERE "userId"=$1 ORDER BY "updatedAt" DESC`, [c.user!.id]), { auth: true });
    r.post("/api/support/tickets", async (c) => {
      const v = new V(c.body); const subject = v.str("subject", { min: 3, max: 160 }); const category = v.oneOf("category", ["PAYMENT", "ACCOUNT", "MATRIMONY", "JATHAGAM", "GRIEVANCE", "OTHER"] as const); const body = v.str("body", { min: 5, max: 4000 }); v.done();
      const t = await db.one(`INSERT INTO "SupportTicket"("userId",subject,category) VALUES ($1,$2,$3) RETURNING id`, [c.user!.id, subject, category]);
      await db.query(`INSERT INTO "SupportMessage"("ticketId","authorId","isStaff",body) VALUES ($1,$2,false,$3)`, [t!.id, c.user!.id, body]);
      return { id: t!.id };
    }, { auth: true, rate: ["ticket", 5] });
    r.get("/api/support/tickets/:id", async (c) => {
      const t = await db.one(`SELECT id, subject, category, status, "createdAt" FROM "SupportTicket" WHERE id=$1 AND "userId"=$2`, [c.params.id, c.user!.id]); if (!t) throw notFound();
      return { ticket: t, messages: await db.query(`SELECT id, body, "isStaff", "createdAt" FROM "SupportMessage" WHERE "ticketId"=$1 ORDER BY "createdAt"`, [t.id]) };
    }, { auth: true });
    r.post("/api/support/tickets/:id/messages", async (c) => {
      const v = new V(c.body); const body = v.str("body", { min: 1, max: 4000 }); v.done();
      const t = await db.one(`SELECT id FROM "SupportTicket" WHERE id=$1 AND "userId"=$2 AND status<>'CLOSED'`, [c.params.id, c.user!.id]); if (!t) throw notFound();
      await db.query(`INSERT INTO "SupportMessage"("ticketId","authorId","isStaff",body) VALUES ($1,$2,false,$3)`, [t.id, c.user!.id, body]);
      await db.query(`UPDATE "SupportTicket" SET status='OPEN', "updatedAt"=now() WHERE id=$1`, [t.id]);
      return { ok: true };
    }, { auth: true, rate: ["ticketmsg", 20] });
    r.post("/api/contact", async (c) => {
      const v = new V(c.body); const name = v.str("name", { min: 2, max: 120 }); const email = v.str("email", { optional: true, re: EMAIL_RE }); const mobile = normMobile(v.str("mobile", { optional: true, max: 20 }));
      const subject = v.str("subject", { min: 3, max: 160 }); const body = v.str("body", { min: 10, max: 4000 }); v.done();
      if (!email && !mobile) throw bad("VALIDATION", "Give an email or mobile number so we can reply.", { email: "REQUIRED" });
      if (mobile && !MOBILE_RE.test(mobile)) throw bad("VALIDATION", "Invalid mobile.", { mobile: "INVALID_FORMAT" });
      if (c.body.website) return { ok: true }; // honeypot
      await db.query(`INSERT INTO "ContactMessage"(name,email,mobile,subject,body,ip) VALUES ($1,$2,$3,$4,$5,$6)`, [name, email ?? null, mobile ?? null, subject, body, c.ip]);
      return { ok: true };
    }, { rate: ["contact", 3] });

    // ── public content (FAQ, banners, announcements, blog)
    r.get("/api/content", async (c) => db.query(`SELECT key, kind, content, "sortOrder", "updatedAt" FROM "ContentBlock" WHERE published AND ($1::text IS NULL OR kind=$1) ORDER BY "sortOrder", key`, [c.query.get("kind")]));
    r.get("/api/legal", async () => ({ company: config.company.name, grievanceEmail: config.company.grievanceEmail, address: config.company.address, supportEmail: config.mailbox.address }));
  }
  return { routes };
}
