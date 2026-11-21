import type { Db } from "./db/pg.ts";
import { Router, bad, notFound, type Ctx, type Role } from "./http.ts";
import { V } from "./v.ts";
import type { Billing } from "./billing.ts";
import type { Notifier } from "./notify.ts";
import { signedUrl } from "./storage.ts";

const ANY_STAFF: Role[] = ["ADMIN", "SUPPORT", "MODERATOR", "FINANCE"];
// Support: member queries (users, tickets, conversations). Finance: money only (payments, reconciliation, payouts; view only).
const SUPPORT_DESK: Role[] = ["ADMIN", "SUPPORT", "MODERATOR"];
const MONEY: Role[] = ["ADMIN", "FINANCE"];
const STAFF_ROLES = ["SUPPORT", "FINANCE", "ADMIN"] as const;
const csvCell = (v: unknown) => { const s = v instanceof Date ? v.toISOString() : String(v ?? ""); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s; };

export function makeAdmin(db: Db, billing: Billing, notifier: Notifier) {
  const audit = (c: Ctx, action: string, type: string, id: string, before: unknown, after: unknown) => billing.audit(db, c.user!.id, action, type, id, before, after, c.ip);

  function filters(c: Ctx) {
    const q = c.query; const where: string[] = ["1=1"]; const params: unknown[] = [];
    const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replaceAll("?", `$${params.length}`)); };
    if (q.get("status")) add(`o.status::text=?`, q.get("status"));
    if (q.get("product")) add(`o."productCode"::text=?`, q.get("product"));
    if (q.get("method")) add(`EXISTS (SELECT 1 FROM "PaymentTransaction" t WHERE t."orderId"=o.id AND t.method=?)`, q.get("method"));
    if (q.get("from")) add(`o."createdAt" >= (?::date - interval '5 hours 30 minutes')`, q.get("from"));
    if (q.get("to")) add(`o."createdAt" < (?::date + interval '1 day' - interval '5 hours 30 minutes')`, q.get("to"));
    if (q.get("q")) add(`(o.id::text=? OR o."gatewayOrderId"=? OR u.email ILIKE '%'||?||'%' OR u.mobile LIKE '%'||?||'%' OR EXISTS (SELECT 1 FROM "PaymentTransaction" t WHERE t."orderId"=o.id AND t."gatewayPaymentId"=?))`, q.get("q"));
    return { where: where.join(" AND "), params };
  }
  const PAY_SQL = (w: string, limit: string) => `SELECT o.id, o."productCode", o.status, o."amountPaise", o."createdAt", o."gatewayOrderId", o."freeReason", u."fullName", u.email, u.mobile,
      (SELECT t.method FROM "PaymentTransaction" t WHERE t."orderId"=o.id ORDER BY t."createdAt" DESC LIMIT 1) AS method,
      (SELECT t."gatewayPaymentId" FROM "PaymentTransaction" t WHERE t."orderId"=o.id AND t.status='CAPTURED' ORDER BY t."createdAt" LIMIT 1) AS "capturedPaymentId",
      (SELECT coalesce(sum(r."amountPaise"),0)::int FROM "Refund" r WHERE r."orderId"=o.id AND r.status<>'FAILED') AS "refundedPaise"
    FROM "PaymentOrder" o JOIN "User" u ON u.id=o."userId" WHERE ${w} ORDER BY o."createdAt" DESC ${limit}`;

  function routes(r: Router) {
    r.get("/api/admin/stats", async () => {
      const users = await db.one(`SELECT count(*)::int AS total, count(*) FILTER (WHERE status='ACTIVE')::int AS active, count(*) FILTER (WHERE status='SUSPENDED')::int AS suspended,
        count(*) FILTER (WHERE "createdAt" > now() - interval '7 days')::int AS "new7d", count(*) FILTER (WHERE "mobileVerifiedAt" IS NOT NULL OR "emailVerifiedAt" IS NOT NULL)::int AS verified,
        count(*) FILTER (WHERE "lastLoginAt" > now() - interval '30 days')::int AS "active30d" FROM "User" WHERE status<>'DELETED'`);
      const revenue = await db.one(`SELECT coalesce(sum("amountPaise") FILTER (WHERE status IN ('PAID','PARTIALLY_REFUNDED')),0)::bigint AS total,
        coalesce(sum("amountPaise") FILTER (WHERE status IN ('PAID','PARTIALLY_REFUNDED') AND ("fulfilledAt" + interval '5 hours 30 minutes')::date = (now() + interval '5 hours 30 minutes')::date),0)::bigint AS today,
        coalesce(sum("amountPaise") FILTER (WHERE status IN ('PAID','PARTIALLY_REFUNDED') AND date_trunc('month',"fulfilledAt" + interval '5 hours 30 minutes') = date_trunc('month', now() + interval '5 hours 30 minutes')),0)::bigint AS month,
        count(*) FILTER (WHERE status='FAILED')::int AS failed FROM "PaymentOrder"`);
      const refunds = await db.one(`SELECT coalesce(sum("amountPaise") FILTER (WHERE status='PROCESSED'),0)::bigint AS total, count(*) FILTER (WHERE status='PENDING')::int AS pending FROM "Refund"`);
      const byProduct = await db.query(`SELECT "productCode", count(*)::int AS orders, coalesce(sum("amountPaise"),0)::bigint AS paise FROM "PaymentOrder" WHERE status IN ('PAID','PARTIALLY_REFUNDED') GROUP BY 1 ORDER BY 1`);
      const daily = await db.query(`SELECT to_char(("fulfilledAt" + interval '5 hours 30 minutes')::date,'YYYY-MM-DD') AS day, sum("amountPaise")::bigint AS paise, count(*)::int AS orders FROM "PaymentOrder"
        WHERE status IN ('PAID','PARTIALLY_REFUNDED') AND "fulfilledAt" > now() - interval '30 days' GROUP BY 1 ORDER BY 1`);
      const monthly = await db.query(`SELECT to_char(date_trunc('month',"fulfilledAt" + interval '5 hours 30 minutes'),'YYYY-MM') AS month, sum("amountPaise")::bigint AS paise FROM "PaymentOrder" WHERE status IN ('PAID','PARTIALLY_REFUNDED') GROUP BY 1 ORDER BY 1 DESC LIMIT 12`);
      const subs = await db.one(`SELECT count(*) FILTER (WHERE status='ACTIVE' AND "expiresAt">now())::int AS active, count(*) FILTER (WHERE status='EXPIRED')::int AS expired,
        count(*) FILTER (WHERE status='CANCELLED')::int AS cancelled, count(*) FILTER (WHERE status='ACTIVE' AND "autoRenew"=false AND "expiresAt">now())::int AS "nonRenewing",
        count(*) FILTER (WHERE status='ACTIVE' AND "planCode"='LEGACY_SEARCH' AND "expiresAt">now())::int AS legacy, count(*) FILTER (WHERE status='ACTIVE' AND "planCode"='AI_MATRIMONY' AND "expiresAt">now())::int AS ai FROM "UserSubscription"`);
      const moderation = await db.one(`SELECT (SELECT count(*)::int FROM "MatrimonyProfile" WHERE status='PENDING_REVIEW' AND "deletedAt" IS NULL) AS "profilesPending",
        (SELECT count(*)::int FROM "ProfilePhoto" WHERE status='PENDING_REVIEW' AND "deletedAt" IS NULL) AS "photosPending", (SELECT count(*)::int FROM "UserReport" WHERE status IN ('OPEN','UNDER_REVIEW')) AS "reportsOpen",
        (SELECT count(*)::int FROM "SupportTicket" WHERE status IN ('OPEN')) AS "ticketsOpen", (SELECT count(*)::int FROM "ContactMessage" WHERE status='OPEN') AS "contactOpen"`);
      const jathagam = await db.one(`SELECT count(*) FILTER (WHERE status='PAID')::int AS "paidAnalyses", count(*) FILTER (WHERE status='INVALID_INPUT')::int AS "invalidAttempts", (SELECT count(*)::int FROM "HoroscopePrediction") AS predictions FROM "HoroscopeAnalysis"`);
      return { users, revenue, refunds, byProduct, daily, monthly, subs, moderation, jathagam };
    }, { roles: MONEY });

    // ── users
    r.get("/api/admin/users", async (c) => {
      const q = c.query.get("q") ?? ""; const status = c.query.get("status");
      const page = Math.max(1, Number(c.query.get("page")) || 1);
      return db.query(`SELECT u.id, u."fullName", u.email, u.mobile, u.status, u."createdAt", u."lastLoginAt", u."mobileVerifiedAt" IS NOT NULL AS "mobileVerified", u."emailVerifiedAt" IS NOT NULL AS "emailVerified",
          coalesce((SELECT array_agg(role::text) FROM "UserRole" WHERE "userId"=u.id),'{}') AS roles, u."matrimonyAccess", (SELECT "publicCode" FROM "MatrimonyProfile" WHERE "userId"=u.id) AS "profileCode", count(*) OVER() AS total
        FROM "User" u WHERE ($1='' OR lower(u."fullName") LIKE '%'||lower($1)||'%' OR u.email ILIKE '%'||$1||'%' OR u.mobile LIKE '%'||$1||'%') AND ($2::text IS NULL OR u.status::text=$2) AND u.status<>'DELETED'
        ORDER BY u."createdAt" DESC LIMIT 50 OFFSET ${(page - 1) * 50}`, [q, status]);
    }, { roles: SUPPORT_DESK });
    r.get("/api/admin/users/:id", async (c) => {
      const u = await db.one(`SELECT id,"fullName",email,mobile,status,"preferredLanguage","createdAt","lastLoginAt","mobileVerifiedAt","emailVerifiedAt","deletionRequestedAt","matrimonyAccess","photoKey" FROM "User" WHERE id=$1`, [c.params.id]);
      if (!u) throw notFound();
      const { photoKey, ...user } = u;
      return { user: { ...user, photoUrl: photoKey ? signedUrl("/api/media/avatars", u.id, 3600) : null },
        astrologer: await db.one(`SELECT id, status, "displayName", "feePaise", "ratingSum", "ratingCount" FROM "Astrologer" WHERE "userId"=$1`, [u.id]),
        roles: (await db.query(`SELECT role FROM "UserRole" WHERE "userId"=$1`, [u.id])).map((x) => x.role),
        subscriptions: await db.query(`SELECT "planCode", status, "startsAt", "expiresAt", "autoRenew" FROM "UserSubscription" WHERE "userId"=$1 ORDER BY "createdAt" DESC`, [u.id]),
        orders: await db.query(`SELECT id, "productCode", status, "amountPaise", "createdAt" FROM "PaymentOrder" WHERE "userId"=$1 ORDER BY "createdAt" DESC LIMIT 50`, [u.id]),
        sessions: await db.query(`SELECT "createdAt", ip, platform, "revokedAt", "expiresAt" FROM "UserSession" WHERE "userId"=$1 ORDER BY "createdAt" DESC LIMIT 20`, [u.id]),
        profile: await db.one(`SELECT id, "publicCode", status, "displayName" FROM "MatrimonyProfile" WHERE "userId"=$1`, [u.id]),
        credits: await db.query(`SELECT "productCode", remaining, "expiresAt", reason, "createdAt" FROM "FreeCredit" WHERE "userId"=$1 ORDER BY "createdAt" DESC`, [u.id]),
        coupons: await db.query(`SELECT code, "amountOffPaise", "percentOff", "appliesTo"::text[] AS "appliesTo", redeemed, "maxRedemptions", "validUntil", "isActive", note, "createdAt" FROM "DiscountCode" WHERE "userId"=$1 ORDER BY "createdAt" DESC`, [u.id]),
        reportsAgainst: await db.query(`SELECT r.reason, r.status, r."createdAt" FROM "UserReport" r JOIN "MatrimonyProfile" p ON p.id=r."profileId" WHERE p."userId"=$1`, [u.id]) };
    }, { roles: SUPPORT_DESK });
    r.patch("/api/admin/users/:id", async (c) => {
      const v = new V(c.body); const status = v.oneOf("status", ["ACTIVE", "SUSPENDED"] as const); const reason = v.str("reason", { min: 3, max: 300 }); v.done();
      if (c.params.id === c.user!.id) throw bad("SELF", "You cannot change your own status.");
      const before = await db.one(`SELECT status FROM "User" WHERE id=$1`, [c.params.id]); if (!before) throw notFound();
      await db.query(`UPDATE "User" SET status=$2 WHERE id=$1`, [c.params.id, status]);
      if (status === "SUSPENDED") { await db.query(`UPDATE "UserSession" SET "revokedAt"=now() WHERE "userId"=$1 AND "revokedAt" IS NULL`, [c.params.id]); }
      await audit(c, status === "SUSPENDED" ? "USER_SUSPENDED" : "USER_REACTIVATED", "User", c.params.id, before, { status, reason });
      return { ok: true };
    }, { roles: ["ADMIN", "MODERATOR"] });
    r.post("/api/admin/users/:id/grant", async (c) => {
      const v = new V(c.body); const product = v.oneOf("product", ["DAILY_PREDICTION", "MATCH_ANALYSIS", "LEGACY_SEARCH", "AI_MATRIMONY"] as const);
      const uses = v.int("uses", { optional: true, min: 1, max: 1000 }); const days = v.int("days", { optional: true, min: 1, max: 3650 }); const hours = v.int("hours", { optional: true, min: 1, max: 8760 });
      const reason = v.str("reason", { min: 3, max: 200 }); v.done();
      if (!(await db.one(`SELECT 1 FROM "User" WHERE id=$1 AND status='ACTIVE'`, [c.params.id]))) throw bad("USER_INACTIVE", "Free access can only be given to an active account.");
      return billing.grantFree(c.params.id, product, { uses, days, hours, reason }, c.user!.id, c.ip);
    }, { roles: ["ADMIN"] });

    // ── gift coupon worth a fixed ₹ amount, for one user only (single use, applied automatically at checkout)
    r.post("/api/admin/users/:id/coupon", async (c) => {
      const v = new V(c.body);
      const rupees = v.int("amountRupees", { min: 1, max: 5000 });
      const product = v.oneOf("product", ["ANY", "DAILY_PREDICTION", "MATCH_ANALYSIS", "LEGACY_SEARCH", "AI_MATRIMONY"] as const, { optional: true }) ?? "ANY";
      const validDays = v.int("validDays", { optional: true, min: 1, max: 3650 }) ?? 90;
      const note = v.str("note", { optional: true, max: 200 }); v.done();
      if (!(await db.one(`SELECT 1 FROM "User" WHERE id=$1 AND status='ACTIVE'`, [c.params.id]))) throw bad("USER_INACTIVE", "Coupons can only be given to an active account.");
      return billing.giftCoupon(c.params.id, { amountPaise: rupees * 100, product, validDays, note: note ?? null }, c.user!.id, c.ip);
    }, { roles: ["ADMIN"] });
    r.del("/api/admin/coupons/:code", async (c) => {
      const before = await db.one(`UPDATE "DiscountCode" SET "isActive"=false WHERE code=$1 RETURNING code, "userId"`, [c.params.code.toUpperCase()]);
      if (!before) throw notFound();
      await audit(c, "COUPON_CANCELLED", "DiscountCode", before.code, null, { userId: before.userId });
      return { ok: true };
    }, { roles: ["ADMIN"] });

    // ── access: General user (Jathagam only) or General + Matrimony; optional administrator
    r.put("/api/admin/users/:id/access", async (c) => {
      const v = new V(c.body); const matrimony = v.bool("matrimony"); const adminFlag = v.bool("admin", { optional: true });
      const staff = c.body?.roles !== undefined ? v.strArr("roles", { values: [...STAFF_ROLES] }) : undefined; v.done();
      const admin = staff ? staff.includes("ADMIN") : adminFlag;
      const u = await db.one(`SELECT id, "matrimonyAccess" FROM "User" WHERE id=$1 AND status<>'DELETED'`, [c.params.id]); if (!u) throw notFound();
      const wasAdmin = !!(await db.one(`SELECT 1 FROM "UserRole" WHERE "userId"=$1 AND role='ADMIN'::"Role"`, [u.id]));
      if (c.params.id === c.user!.id && admin === false) throw bad("SELF", "You cannot remove your own admin access.");
      await db.tx(async (t) => {
        await t.query(`UPDATE "User" SET "matrimonyAccess"=$2 WHERE id=$1`, [u.id, matrimony]);
        await t.query(`INSERT INTO "UserRole"("userId",role,"grantedBy") VALUES ($1,'USER'::"Role",$2) ON CONFLICT DO NOTHING`, [u.id, c.user!.id]);
        if (admin === true) await t.query(`INSERT INTO "UserRole"("userId",role,"grantedBy") VALUES ($1,'ADMIN'::"Role",$2) ON CONFLICT DO NOTHING`, [u.id, c.user!.id]);
        if (admin === false) await t.query(`DELETE FROM "UserRole" WHERE "userId"=$1 AND role='ADMIN'::"Role"`, [u.id]);
        if (staff) {
          await t.query(`DELETE FROM "UserRole" WHERE "userId"=$1 AND role IN ('SUPPORT','FINANCE','MODERATOR')`, [u.id]);
          for (const role of staff.filter((x) => x !== "ADMIN")) await t.query(`INSERT INTO "UserRole"("userId",role,"grantedBy") VALUES ($1,$2::"Role",$3) ON CONFLICT DO NOTHING`, [u.id, role, c.user!.id]);
        }
        // Moving to General hides their matrimony profile from others (kept, not deleted, so it comes back if access returns).
        if (!matrimony) await t.query(`UPDATE "MatrimonyProfile" SET "profileVisibility"='ONLY_ME' WHERE "userId"=$1 AND "deletedAt" IS NULL`, [u.id]);
      });
      const roles = (await db.query(`SELECT role::text FROM "UserRole" WHERE "userId"=$1`, [u.id])).map((x) => x.role);
      await audit(c, "ACCESS_CHANGED", "User", u.id, { matrimony: u.matrimonyAccess, admin: wasAdmin }, { matrimony, roles });
      return { matrimony, admin: roles.includes("ADMIN"), roles };
    }, { roles: ["ADMIN"] });
    r.put("/api/admin/users/:id/roles", async (c) => {
      const v = new V(c.body); const roles = v.strArr("roles", { values: ["SUPPORT", "MODERATOR", "FINANCE", "ADMIN"] }); v.done(); // kept for API compatibility; the panel uses /access
      if (c.params.id === c.user!.id && !roles.includes("ADMIN")) throw bad("SELF", "You cannot remove your own admin role.");
      const before = (await db.query(`SELECT role FROM "UserRole" WHERE "userId"=$1`, [c.params.id])).map((x) => x.role);
      await db.tx(async (t) => {
        await t.query(`DELETE FROM "UserRole" WHERE "userId"=$1 AND role<>'USER'::"Role"`, [c.params.id]);
        for (const role of roles) await t.query(`INSERT INTO "UserRole"("userId",role,"grantedBy") VALUES ($1,$2::"Role",$3) ON CONFLICT DO NOTHING`, [c.params.id, role, c.user!.id]);
      });
      await audit(c, "ROLES_CHANGED", "User", c.params.id, before, roles);
      return { roles };
    }, { roles: ["ADMIN"] });

    // ── matrimony moderation
    r.get("/api/admin/profiles", async (c) => {
      const status = c.query.get("status") ?? "PENDING_REVIEW";
      const rows = await db.query(`SELECT p.id, p."publicCode", p."displayName", p.gender, to_char(p."dateOfBirth",'YYYY-MM-DD') AS "dateOfBirth", p.status, p."verifiedAt", p.district, p.state, p.occupation, p.qualification, p."aboutMe", p."createdAt", p."updatedAt",
          u."fullName", u.mobile, u."mobileVerifiedAt" IS NOT NULL AS "mobileVerified", (SELECT count(*)::int FROM "UserReport" r WHERE r."profileId"=p.id AND r.status IN ('OPEN','UNDER_REVIEW')) AS "openReports",
          (SELECT json_agg(json_build_object('id',ph.id,'status',ph.status)) FROM "ProfilePhoto" ph WHERE ph."profileId"=p.id AND ph."deletedAt" IS NULL) AS photos
        FROM "MatrimonyProfile" p JOIN "User" u ON u.id=p."userId" WHERE p.status::text=$1 AND p."deletedAt" IS NULL ORDER BY p."updatedAt" LIMIT 100`, [status]);
      return rows.map((p) => ({ ...p, photos: (p.photos ?? []).map((ph: any) => ({ ...ph, url: signedUrl("/api/media/photos", ph.id) })) }));
    }, { roles: ["ADMIN", "MODERATOR"] });
    r.post("/api/admin/profiles/:id/moderate", async (c) => {
      const v = new V(c.body); const action = v.oneOf("action", ["APPROVE", "REJECT", "VERIFY", "SUSPEND", "REMOVE"] as const); const reason = v.str("reason", { optional: true, max: 400 }); v.done();
      if ((action === "REJECT" || action === "SUSPEND" || action === "REMOVE") && !reason) throw bad("VALIDATION", "A reason is required.", { reason: "REQUIRED" });
      const p = await db.one(`SELECT id, "userId", status FROM "MatrimonyProfile" WHERE id=$1`, [c.params.id]); if (!p) throw notFound();
      const sql = { APPROVE: `status='APPROVED', "rejectionReason"=NULL`, REJECT: `status='REJECTED', "rejectionReason"=$2`, VERIFY: `status='APPROVED', "verifiedAt"=now()`, SUSPEND: `status='SUSPENDED', "rejectionReason"=$2`, REMOVE: `status='SUSPENDED', "deletedAt"=now(), "rejectionReason"=$2` }[action];
      await db.query(`UPDATE "MatrimonyProfile" SET ${sql} WHERE id=$1`, sql.includes("$2") ? [p.id, reason] : [p.id]);
      if (action === "APPROVE" || action === "VERIFY") await db.query(`UPDATE "ProfilePhoto" SET status='APPROVED' WHERE "profileId"=$1 AND status='PENDING_REVIEW' AND "deletedAt" IS NULL`, [p.id]);
      if (action === "REMOVE") await db.query(`UPDATE "User" SET status='SUSPENDED' WHERE id=$1`, [p.userId]);
      await audit(c, `PROFILE_${action}`, "MatrimonyProfile", p.id, { status: p.status }, { action, reason });
      const msg = { APPROVE: ["Profile approved", "Your matrimony profile is now visible to members."], VERIFY: ["Profile verified", "Your profile now shows a verified badge."], REJECT: ["Profile needs changes", `Reason: ${reason}. Please update and resubmit.`], SUSPEND: ["Profile suspended", `Reason: ${reason}. Contact support if you think this is a mistake.`], REMOVE: ["Profile removed", `Reason: ${reason}.`] }[action];
      await notifier.notify(p.userId, "PROFILE_STATUS", { en: msg[0]!, ta: msg[0]!, ml: msg[0]! }, { en: msg[1]!, ta: msg[1]!, ml: msg[1]! }, { link: "/app/matrimony" });
      return { ok: true };
    }, { roles: ["ADMIN", "MODERATOR"] });
    r.post("/api/admin/photos/:id", async (c) => {
      const v = new V(c.body); const action = v.oneOf("action", ["APPROVE", "REJECT"] as const); v.done();
      const ph = await db.one(`UPDATE "ProfilePhoto" SET status=$2 ${action === "REJECT" ? `, "deletedAt"=now(), "isPrimary"=false` : ""} WHERE id=$1 RETURNING "profileId"`, [c.params.id, action === "APPROVE" ? "APPROVED" : "REJECTED"]);
      if (!ph) throw notFound();
      await audit(c, `PHOTO_${action}`, "ProfilePhoto", c.params.id, null, null);
      return { ok: true };
    }, { roles: ["ADMIN", "MODERATOR"] });
    r.get("/api/admin/reports", async (c) => db.query(`SELECT r.id, r.reason, r.details, r.status, r.resolution, r."createdAt", p.id AS "profileId", p."publicCode", p."displayName", p.status AS "profileStatus", u."fullName" AS "reporterName"
      FROM "UserReport" r JOIN "MatrimonyProfile" p ON p.id=r."profileId" JOIN "User" u ON u.id=r."reporterId" WHERE ($1::text IS NULL OR r.status::text=$1) ORDER BY r."createdAt" DESC LIMIT 200`, [c.query.get("status")]), { roles: ["ADMIN", "MODERATOR"] });
    r.post("/api/admin/reports/:id", async (c) => {
      const v = new V(c.body); const status = v.oneOf("status", ["UNDER_REVIEW", "ACTION_TAKEN", "DISMISSED"] as const); const resolution = v.str("resolution", { optional: true, max: 400 }); v.done();
      const rep = await db.one(`UPDATE "UserReport" SET status=$2, resolution=$3, "resolvedBy"=$4 WHERE id=$1 RETURNING id`, [c.params.id, status, resolution ?? null, c.user!.id]);
      if (!rep) throw notFound();
      await audit(c, "REPORT_" + status, "UserReport", c.params.id, null, { resolution });
      return { ok: true };
    }, { roles: ["ADMIN", "MODERATOR"] });

    // ── jathagam
    r.get("/api/admin/analyses", async (c) => db.query(`SELECT a.id, a.tradition, a.status, a.score, a."errorCode", a."createdAt", a."paidAt", u."fullName", a.bride->>'name' AS bride, a.groom->>'name' AS groom
      FROM "HoroscopeAnalysis" a JOIN "User" u ON u.id=a."userId" WHERE ($1::text IS NULL OR a.status::text=$1) ORDER BY a."createdAt" DESC LIMIT 200`, [c.query.get("status")]), { roles: SUPPORT_DESK });
    r.get("/api/admin/predictions", async () => db.query(`SELECT to_char("forDate",'YYYY-MM-DD') AS day, count(*)::int AS sold FROM "HoroscopePrediction" GROUP BY 1 ORDER BY 1 DESC LIMIT 60`), { roles: SUPPORT_DESK });

    // ── payments
    r.get("/api/admin/payments", async (c) => { const f = filters(c); return db.query(PAY_SQL(f.where, "LIMIT 300"), f.params); }, { roles: ["ADMIN", "FINANCE"] });
    r.get("/api/admin/payments.csv", async (c) => {
      const f = filters(c); const rows = await db.query(PAY_SQL(f.where, "LIMIT 100000"), f.params);
      const cols = ["id", "createdAt", "productCode", "status", "amountPaise", "refundedPaise", "method", "gatewayOrderId", "capturedPaymentId", "fullName", "email", "mobile"];
      c.res.setHeader("Content-Type", "text/csv; charset=utf-8"); c.res.setHeader("Content-Disposition", `attachment; filename="saptara-payments.csv"`);
      c.res.end("﻿" + [cols.join(","), ...rows.map((r) => cols.map((k) => csvCell(r[k])).join(","))].join("\n"));
    }, { roles: ["ADMIN", "FINANCE"] });
    r.get("/api/admin/payments/:id", async (c) => {
      const o = await db.one(`SELECT o.*, u."fullName", u.email, u.mobile FROM "PaymentOrder" o JOIN "User" u ON u.id=o."userId" WHERE o.id=$1`, [c.params.id]); if (!o) throw notFound();
      return { order: o, transactions: await db.query(`SELECT "gatewayPaymentId", status, method, "vpaMasked", "cardLast4", "cardNetwork", bank, "amountPaise", "errorCode", "errorDescription", "signatureVerified", "createdAt" FROM "PaymentTransaction" WHERE "orderId"=$1 ORDER BY "createdAt"`, [o.id]),
        refunds: await db.query(`SELECT * FROM "Refund" WHERE "orderId"=$1 ORDER BY "createdAt"`, [o.id]), invoice: await db.one(`SELECT id, number FROM "Invoice" WHERE "orderId"=$1`, [o.id]),
        webhooks: await db.query(`SELECT "eventId","eventType","signatureOk","processedAt",error,"receivedAt" FROM "PaymentWebhook" WHERE payload->'payload'->'payment'->'entity'->>'order_id'=$1 ORDER BY "receivedAt"`, [o.gatewayOrderId ?? ""]) };
    }, { roles: ["ADMIN", "FINANCE"] });
    r.post("/api/admin/payments/:id/refund", async (c) => {
      const v = new V(c.body); const amountPaise = v.int("amountPaise", { min: 100 }); const reason = v.str("reason", { min: 3, max: 200 }); v.done();
      const t = await db.one(`SELECT "gatewayPaymentId" FROM "PaymentTransaction" WHERE "orderId"=$1 AND status='CAPTURED' ORDER BY "createdAt" LIMIT 1`, [c.params.id]);
      if (!t) throw bad("NOT_REFUNDABLE", "No captured payment on this order.");
      return billing.refund(c.params.id, t.gatewayPaymentId, amountPaise, reason, c.user!.id, c.ip);
    }, { roles: ["ADMIN"], rate: ["refund", 20] }); // Finance views payments; only an administrator refunds
    r.get("/api/admin/invoices/:id", async (c) => { c.res.setHeader("Content-Type", "text/html; charset=utf-8"); c.res.end(await billing.invoiceHtml(c.params.id, null)); }, { roles: ["ADMIN", "FINANCE"] });

    // ── plans, offers
    r.get("/api/admin/plans", async () => db.query(`SELECT * FROM "SubscriptionPlan" ORDER BY tier, "pricePaise"`), { roles: ["ADMIN", "FINANCE"] });
    r.put("/api/admin/plans/:code", async (c) => {
      const v = new V(c.body); const pricePaise = v.int("pricePaise", { min: 100, max: 10_000_000 }); const isActive = v.bool("isActive", { optional: true }); v.done();
      const before = await db.one(`SELECT "pricePaise","isActive" FROM "SubscriptionPlan" WHERE code::text=$1`, [c.params.code]); if (!before) throw notFound();
      await db.query(`UPDATE "SubscriptionPlan" SET "pricePaise"=$2, "isActive"=coalesce($3,"isActive"), "updatedAt"=now() WHERE code::text=$1`, [c.params.code, pricePaise, isActive ?? null]);
      await audit(c, "PRICE_CHANGED", "SubscriptionPlan", c.params.code, before, { pricePaise, isActive });
      return { ok: true };
    }, { roles: ["ADMIN"] });
    r.get("/api/admin/discounts", async () => db.query(`SELECT code, "percentOff", "amountOffPaise", "appliesTo"::text[] AS "appliesTo", "maxRedemptions", redeemed, "validFrom", "validUntil", "isActive" FROM "DiscountCode" ORDER BY "createdAt" DESC`), { roles: ["ADMIN", "FINANCE"] });
    r.post("/api/admin/discounts", async (c) => {
      const v = new V(c.body); const code = v.str("code", { re: /^[A-Z0-9]{3,30}$/ }); const percentOff = v.int("percentOff", { optional: true, min: 1, max: 100 }); const amountOffPaise = v.int("amountOffPaise", { optional: true, min: 100 });
      const appliesTo = v.strArr("appliesTo", { values: ["DAILY_PREDICTION", "MATCH_ANALYSIS", "LEGACY_SEARCH", "AI_MATRIMONY"] }); const maxRedemptions = v.int("maxRedemptions", { optional: true, min: 1 });
      const validFrom = v.date("validFrom"); const validUntil = v.date("validUntil"); v.done();
      if (!percentOff === !amountOffPaise) throw bad("VALIDATION", "Set either a percentage or a fixed amount.");
      await db.query(`INSERT INTO "DiscountCode"(code,"percentOff","amountOffPaise","appliesTo","maxRedemptions","validFrom","validUntil") VALUES ($1,$2,$3,$4::"ProductCode"[],$5,$6,$7::date + interval '1 day')`, [code, percentOff ?? null, amountOffPaise ?? null, appliesTo, maxRedemptions ?? null, validFrom, validUntil]);
      await audit(c, "DISCOUNT_CREATED", "DiscountCode", code, null, c.body);
      return { ok: true };
    }, { roles: ["ADMIN"] });
    r.patch("/api/admin/discounts/:code", async (c) => {
      const v = new V(c.body); const isActive = v.bool("isActive"); v.done();
      await db.query(`UPDATE "DiscountCode" SET "isActive"=$2 WHERE code=$1`, [c.params.code, isActive]);
      await audit(c, "DISCOUNT_UPDATED", "DiscountCode", c.params.code, null, { isActive });
      return { ok: true };
    }, { roles: ["ADMIN"] });
    r.get("/api/admin/subscriptions", async (c) => db.query(`SELECT s.id, s."planCode", s.status, s."startsAt", s."expiresAt", s."autoRenew", s."cancelledAt", u."fullName", u.mobile, u.email FROM "UserSubscription" s JOIN "User" u ON u.id=s."userId"
      WHERE ($1::text IS NULL OR s.status::text=$1) ORDER BY s."createdAt" DESC LIMIT 300`, [c.query.get("status")]), { roles: ["ADMIN", "FINANCE"] });

    // ── content, announcements
    r.get("/api/admin/content", async () => db.query(`SELECT * FROM "ContentBlock" ORDER BY kind, "sortOrder", key`), { roles: ["ADMIN"] });
    r.put("/api/admin/content/:key", async (c) => {
      const v = new V(c.body); const kind = v.oneOf("kind", ["PAGE", "BANNER", "FAQ", "BLOG", "ANNOUNCEMENT"] as const); const published = v.bool("published"); const sortOrder = v.int("sortOrder", { optional: true, min: 0, max: 10000 }); v.done();
      const content = c.body.content;
      if (!content || typeof content !== "object" || !["en", "ta", "ml"].some((l) => content[l])) throw bad("VALIDATION", "Content needs at least one language.");
      if (!/^[a-z0-9._-]{2,80}$/.test(c.params.key)) throw bad("VALIDATION", "Key may contain a–z, 0–9, dot, dash, underscore.");
      await db.query(`INSERT INTO "ContentBlock"(key,kind,content,published,"sortOrder","updatedBy") VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (key) DO UPDATE SET kind=EXCLUDED.kind, content=EXCLUDED.content, published=EXCLUDED.published, "sortOrder"=EXCLUDED."sortOrder", "updatedBy"=EXCLUDED."updatedBy", "updatedAt"=now()`,
        [c.params.key, kind, content, published, sortOrder ?? 0, c.user!.id]);
      await audit(c, "CONTENT_SAVED", "ContentBlock", c.params.key, null, { kind, published });
      return { ok: true };
    }, { roles: ["ADMIN"] });
    r.del("/api/admin/content/:key", async (c) => { await db.query(`DELETE FROM "ContentBlock" WHERE key=$1`, [c.params.key]); await audit(c, "CONTENT_DELETED", "ContentBlock", c.params.key, null, null); return { ok: true }; }, { roles: ["ADMIN"] });
    r.post("/api/admin/announcements", async (c) => {
      const t = c.body?.title, b = c.body?.body;
      if (!t?.en || !b?.en || String(t.en).length > 120 || String(b.en).length > 500) throw bad("VALIDATION", "English title and body are required.");
      const users = await db.query(`SELECT id FROM "User" WHERE status='ACTIVE'`);
      for (const u of users) await notifier.notify(u.id, "ANNOUNCEMENT", { en: t.en, ta: t.ta || t.en, ml: t.ml || t.en }, { en: b.en, ta: b.ta || b.en, ml: b.ml || b.en }, { link: "/app/notifications" });
      await audit(c, "ANNOUNCEMENT_SENT", "Notification", "all", null, { title: t, recipients: users.length });
      return { sent: users.length };
    }, { roles: ["ADMIN"] });

    // ── AI settings & usage
    r.get("/api/admin/settings", async () => db.query(`SELECT key, value, "updatedAt" FROM "AppSetting" ORDER BY key`), { roles: ["ADMIN"] });
    r.put("/api/admin/settings/:key", async (c) => {
      const allowed = ["trial.DAILY_PREDICTION.freeUses", "trial.MATCH_ANALYSIS.freeUses", "trial.LEGACY_SEARCH.days", "trial.AI_MATRIMONY.days", "ai.enabled", "ai.monthlyBudgetUsd", "ai.perUserDailyCalls", "ai.usdPerMTokIn", "ai.usdPerMTokOut", "matrimony.dailyProfileViewCap", "matrimony.freeMembersCanRespond", "access.matrimonyByDefault"];
      if (!allowed.includes(c.params.key)) throw bad("VALIDATION", "Unknown setting.");
      const value = c.body?.value;
      if (typeof value !== "boolean" && !(typeof value === "number" && value >= 0 && value < 1e6)) throw bad("VALIDATION", "Value must be a number or true/false.");
      const before = await db.one(`SELECT value FROM "AppSetting" WHERE key=$1`, [c.params.key]);
      await db.query(`INSERT INTO "AppSetting"(key,value,"updatedBy") VALUES ($1,$2,$3) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, "updatedBy"=EXCLUDED."updatedBy", "updatedAt"=now()`, [c.params.key, JSON.stringify(value), c.user!.id]);
      await audit(c, "SETTING_CHANGED", "AppSetting", c.params.key, before, { value });
      return { ok: true };
    }, { roles: ["ADMIN"] });
    r.get("/api/admin/ai-usage", async () => ({
      month: await db.one(`SELECT count(*)::int AS calls, count(*) FILTER (WHERE NOT ok)::int AS failures, coalesce(sum("inputTokens"),0)::bigint AS "inputTokens", coalesce(sum("outputTokens"),0)::bigint AS "outputTokens", coalesce(sum("costMicroUsd"),0)::bigint AS "costMicroUsd" FROM "AiUsage" WHERE "createdAt" >= date_trunc('month', now())`),
      byFeature: await db.query(`SELECT feature, count(*)::int AS calls, coalesce(sum("costMicroUsd"),0)::bigint AS "costMicroUsd" FROM "AiUsage" WHERE "createdAt" >= date_trunc('month', now()) GROUP BY 1 ORDER BY 2 DESC`),
      invalidOutputs: await db.one(`SELECT count(*)::int AS n FROM "AiAnalysis" WHERE NOT valid AND "createdAt" >= date_trunc('month', now())`),
    }), { roles: ["ADMIN"] });

    // ── audit & support
    r.get("/api/admin/audit", async (c) => db.query(`SELECT a.*, u."fullName" AS actor FROM "AdminAuditLog" a JOIN "User" u ON u.id=a."actorId" WHERE ($1::text IS NULL OR a."targetType"=$1) ORDER BY a."createdAt" DESC LIMIT 300`, [c.query.get("type")]), { roles: ["ADMIN"] });
    r.get("/api/admin/tickets", async (c) => db.query(`SELECT t.*, u."fullName", u.email, u.mobile, (SELECT count(*)::int FROM "SupportMessage" m WHERE m."ticketId"=t.id) AS messages FROM "SupportTicket" t JOIN "User" u ON u.id=t."userId" WHERE ($1::text IS NULL OR t.status::text=$1) ORDER BY t."updatedAt" DESC LIMIT 200`, [c.query.get("status")]), { roles: SUPPORT_DESK });
    r.get("/api/admin/tickets/:id", async (c) => ({ ticket: await db.one(`SELECT t.*, u."fullName" FROM "SupportTicket" t JOIN "User" u ON u.id=t."userId" WHERE t.id=$1`, [c.params.id]), messages: await db.query(`SELECT m.*, u."fullName" FROM "SupportMessage" m JOIN "User" u ON u.id=m."authorId" WHERE "ticketId"=$1 ORDER BY m."createdAt"`, [c.params.id]) }), { roles: SUPPORT_DESK });
    r.post("/api/admin/tickets/:id/reply", async (c) => {
      const v = new V(c.body); const body = v.str("body", { min: 1, max: 4000 }); const status = v.oneOf("status", ["OPEN", "WAITING_ON_USER", "RESOLVED", "CLOSED"] as const, { optional: true }); v.done();
      const t = await db.one(`SELECT "userId" FROM "SupportTicket" WHERE id=$1`, [c.params.id]); if (!t) throw notFound();
      await db.query(`INSERT INTO "SupportMessage"("ticketId","authorId","isStaff",body) VALUES ($1,$2,true,$3)`, [c.params.id, c.user!.id, body]);
      await db.query(`UPDATE "SupportTicket" SET status=$2, "updatedAt"=now() WHERE id=$1`, [c.params.id, status ?? "WAITING_ON_USER"]);
      await notifier.notify(t.userId, "ANNOUNCEMENT", { en: "Support replied", ta: "உதவி மையம் பதிலளித்தது", ml: "സപ്പോർട്ട് മറുപടി നൽകി" }, { en: "There is a new reply on your support ticket.", ta: "உங்கள் உதவிக் கோரிக்கைக்குப் புதிய பதில் உள்ளது.", ml: "നിങ്ങളുടെ സപ്പോർട്ട് ടിക്കറ്റിൽ പുതിയ മറുപടിയുണ്ട്." }, { link: `/app/support/${c.params.id}` });
      return { ok: true };
    }, { roles: SUPPORT_DESK });
    r.get("/api/admin/contact", async () => db.query(`SELECT * FROM "ContactMessage" ORDER BY "createdAt" DESC LIMIT 200`), { roles: SUPPORT_DESK });
    r.post("/api/admin/contact/:id", async (c) => { await db.query(`UPDATE "ContactMessage" SET status=$2 WHERE id=$1`, [c.params.id, c.body?.status === "OPEN" ? "OPEN" : "RESOLVED"]); return { ok: true }; }, { roles: SUPPORT_DESK });
  }
  return { routes };
}
