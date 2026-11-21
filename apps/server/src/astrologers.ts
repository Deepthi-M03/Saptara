// "Talk to an astrologer": verified astrologers answer members' questions in writing or by voice.
//  • Astrologers apply from their own account; an admin approves them (they then get the ASTROLOGER role).
//  • A member picks an astrologer, writes (or records) the question and pays the astrologer's fee + the Saptara fee.
//  • The astrologer sees only an alias ("Member 7K3Q"), never the member's name, e-mail or phone.
//  • Every message, both ways, waits in a review queue; Support / Admin approve it before the other side sees it.
//  • Members rate the answer (1–5); astrologers are ranked by their ratings.
//  • Finance pays astrologers outside the site and records each payout here.
import { randomBytes } from "node:crypto";
import type { Db } from "./db/pg.ts";
import { HttpError, Router, bad, notFound, forbidden, type Ctx, type Role } from "./http.ts";
import { V } from "./v.ts";
import type { Billing } from "./billing.ts";
import type { Notifier } from "./notify.ts";
import { saveFile, readFile, signedUrl, checkSigned } from "./storage.ts";

const REVIEWERS: Role[] = ["ADMIN", "SUPPORT"];
const TOPICS = ["MARRIAGE", "MATCHING", "CAREER", "FINANCE", "HEALTH", "EDUCATION", "FAMILY", "MUHURTHAM", "OTHER"] as const;
const AUDIO_TYPES: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/aac": "aac", "audio/x-m4a": "m4a", "audio/wav": "wav" };
const MAX_AUDIO = 4_000_000; // about 3 minutes of compressed speech
const alias = () => "Member " + randomBytes(3).toString("base64url").toUpperCase().replace(/[^A-Z0-9]/g, "X").slice(0, 4);

/** Bayesian ranking: a few 5-star ratings don't beat a long record of 4.7s. Prior: 4.0 from 5 ratings. */
export const rankScore = (sum: number, count: number) => (sum + 4 * 5) / (count + 5);

export function makeAstrologers(db: Db, billing: Billing, notifier: Notifier) {
  const audit = (c: Ctx, action: string, type: string, id: string, before: unknown, after: unknown) => billing.audit(db, c.user!.id, action, type, id, before, after, c.ip);
  const platformFee = async () => (await db.one(`SELECT "pricePaise" FROM "SubscriptionPlan" WHERE code='CONSULTATION'`))?.pricePaise ?? 5000;
  const publicAstro = (a: any, fee: number) => ({
    id: a.id, displayName: a.displayName, bio: a.bio, languages: a.languages, specialties: a.specialties, experienceYears: a.experienceYears,
    feePaise: a.feePaise, platformFeePaise: fee, totalPaise: a.feePaise + fee,
    rating: a.ratingCount ? Math.round((a.ratingSum / a.ratingCount) * 10) / 10 : null, ratingCount: a.ratingCount,
    rankScore: Math.round(rankScore(a.ratingSum, a.ratingCount) * 1000) / 1000, answered: a.answered ?? 0,
  });
  const myAstro = (userId: string) => db.one(`SELECT * FROM "Astrologer" WHERE "userId"=$1`, [userId]);
  const audioUrl = (m: any) => m.audioKey ? signedUrl("/api/media/consult-audio", m.id, 3600) : null;
  const msgOut = (m: any) => ({ id: m.id, sender: m.sender, body: m.body, audio: audioUrl(m), audioSeconds: m.audioSeconds, status: m.status, rejectReason: m.rejectReason, createdAt: m.createdAt });

  // ── product: consultation = astrologer fee + Saptara fee (from the CONSULTATION plan row)
  billing.handlers.set("CONSULTATION", {
    async prepare(t, userId, body) {
      const id = String(body?.consultationId ?? "");
      const cn = (await t.query(`SELECT c.*, a.status AS "astroStatus", a."displayName" FROM "Consultation" c JOIN "Astrologer" a ON a.id=c."astrologerId" WHERE c.id=$1 AND c."userId"=$2`, [id, userId]))[0];
      if (!cn) throw notFound();
      if (cn.status !== "AWAITING_PAYMENT") throw bad("ALREADY_PAID", "This consultation is already paid.");
      if (cn.astroStatus !== "APPROVED") throw bad("ASTROLOGER_UNAVAILABLE", "This astrologer is not available right now.");
      return { targetRef: `consult:${cn.id}`, description: `Consultation with ${cn.displayName}`, listPricePaise: cn.astrologerFeePaise + cn.platformFeePaise };
    },
    async grant(t, order) {
      const id = order.targetRef.slice(8);
      const cn = (await t.query(`UPDATE "Consultation" SET status='OPEN', "orderId"=$2, "paidAt"=now() WHERE id=$1 AND status='AWAITING_PAYMENT' RETURNING *`, [id, order.id]))[0];
      if (cn) await t.query(`UPDATE "ConsultationMessage" SET "createdAt"=now() WHERE "consultationId"=$1 AND status='PENDING'`, [id]); // queue order = paid time
    },
    async revoke(t, order) {
      await t.query(`UPDATE "Consultation" SET status='REFUNDED', "closedAt"=now() WHERE id=$1`, [order.targetRef.slice(8)]);
    },
  });

  async function addMessage(c: Ctx, cn: any, sender: "MEMBER" | "ASTROLOGER") {
    const ct = String(c.req.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase();
    if (AUDIO_TYPES[ct]) {
      const buf = c.rawBody!;
      if (!buf?.length) throw bad("EMPTY_AUDIO", "The recording is empty.");
      if (buf.length > MAX_AUDIO) throw bad("AUDIO_TOO_LONG", "Voice notes can be up to about 3 minutes.");
      const secs = Math.max(1, Math.min(600, Number(c.query.get("seconds") ?? 0) || 0));
      const m = await db.one(`INSERT INTO "ConsultationMessage"("consultationId",sender,"audioKey","audioMime","audioSeconds") VALUES ($1,$2,'pending',$3,$4) RETURNING *`, [cn.id, sender, ct, secs]);
      const key = `consult/${cn.id}/${m!.id}.${AUDIO_TYPES[ct]}`;
      await saveFile(key, buf);
      await db.query(`UPDATE "ConsultationMessage" SET "audioKey"=$2 WHERE id=$1`, [m!.id, key]);
      return msgOut({ ...m, audioKey: key });
    }
    let body: any = {};
    try { body = JSON.parse(c.rawBody?.toString("utf8") || "{}"); } catch { throw bad("INVALID_JSON"); }
    const v = new V(body); const text = v.str("body", { min: 2, max: 4000 }); v.done();
    const m = await db.one(`INSERT INTO "ConsultationMessage"("consultationId",sender,body) VALUES ($1,$2,$3) RETURNING *`, [cn.id, sender, text]);
    return msgOut(m);
  }

  async function memberConsultation(c: Ctx) {
    const cn = await db.one(`SELECT * FROM "Consultation" WHERE id=$1 AND "userId"=$2`, [c.params.id, c.user!.id]);
    if (!cn) throw notFound();
    return cn;
  }
  async function astrologerConsultation(c: Ctx) {
    const a = await myAstro(c.user!.id);
    if (!a || a.status !== "APPROVED") throw forbidden("NOT_ASTROLOGER", "Your astrologer account is not active.");
    const cn = await db.one(`SELECT * FROM "Consultation" WHERE id=$1 AND "astrologerId"=$2 AND status NOT IN ('AWAITING_PAYMENT','CANCELLED')`, [c.params.id, a.id]);
    if (!cn) throw notFound();
    return { a, cn };
  }

  function routes(r: Router) {
    // ───────── members
    r.get("/api/astrologers", async () => {
      const fee = await platformFee();
      const rows = await db.query(`SELECT a.*, (SELECT count(*)::int FROM "Consultation" c WHERE c."astrologerId"=a.id AND c.status IN ('ANSWERED','CLOSED')) AS answered FROM "Astrologer" a WHERE a.status='APPROVED'`);
      return rows.map((a) => publicAstro(a, fee)).sort((x, y) => y.rankScore - x.rankScore || y.ratingCount - x.ratingCount);
    });
    r.get("/api/astrologers/:id", async (c) => {
      const a = await db.one(`SELECT a.*, (SELECT count(*)::int FROM "Consultation" c WHERE c."astrologerId"=a.id AND c.status IN ('ANSWERED','CLOSED')) AS answered FROM "Astrologer" a WHERE a.id=$1 AND a.status='APPROVED'`, [c.params.id]);
      if (!a) throw notFound();
      const hist = await db.query(`SELECT rating, count(*)::int AS n FROM "Consultation" WHERE "astrologerId"=$1 AND rating IS NOT NULL GROUP BY rating`, [a.id]);
      return { ...publicAstro(a, await platformFee()), ratings: Object.fromEntries([1, 2, 3, 4, 5].map((s) => [s, hist.find((h) => h.rating === s)?.n ?? 0])) };
    });

    r.post("/api/consultations", async (c) => {
      const v = new V(c.body);
      const astrologerId = v.str("astrologerId", { re: /^[0-9a-f-]{36}$/ });
      const topic = v.oneOf("topic", TOPICS);
      const question = v.str("question", { min: 10, max: 4000, optional: true });
      const shareBirth = v.bool("shareBirth", { optional: true }) ?? true; v.done();
      const a = await db.one(`SELECT * FROM "Astrologer" WHERE id=$1 AND status='APPROVED'`, [astrologerId]);
      if (!a) throw bad("ASTROLOGER_UNAVAILABLE", "This astrologer is not available right now.");
      if (a.userId === c.user!.id) throw bad("SELF", "You cannot consult yourself.");
      const cn = await db.one(`INSERT INTO "Consultation"("userId","astrologerId","memberAlias",topic,"shareBirth","astrologerFeePaise","platformFeePaise") VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [c.user!.id, a.id, alias(), topic, shareBirth, a.feePaise, await platformFee()]);
      if (question) await db.query(`INSERT INTO "ConsultationMessage"("consultationId",sender,body) VALUES ($1,'MEMBER',$2)`, [cn!.id, question]);
      return cn;
    }, { auth: true, rate: ["consult", 10] });

    r.get("/api/consultations", async (c) => db.query(`SELECT c.id, c.topic, c.status, c."createdAt", c."paidAt", c.rating, c."astrologerFeePaise" + c."platformFeePaise" AS "amountPaise", a."displayName" AS astrologer,
        (SELECT count(*)::int FROM "ConsultationMessage" m WHERE m."consultationId"=c.id AND m.sender='ASTROLOGER' AND m.status='APPROVED') AS replies
      FROM "Consultation" c JOIN "Astrologer" a ON a.id=c."astrologerId" WHERE c."userId"=$1 AND c.status<>'CANCELLED' ORDER BY c."createdAt" DESC`, [c.user!.id]), { auth: true });

    r.get("/api/consultations/:id", async (c) => {
      const cn = await memberConsultation(c);
      const a = await db.one(`SELECT * FROM "Astrologer" WHERE id=$1`, [cn.astrologerId]);
      // the member sees all of their own messages (with review status) and only approved replies
      const msgs = await db.query(`SELECT * FROM "ConsultationMessage" WHERE "consultationId"=$1 AND (sender='MEMBER' OR status='APPROVED') ORDER BY "createdAt", id`, [cn.id]);
      return { consultation: { id: cn.id, topic: cn.topic, status: cn.status, shareBirth: cn.shareBirth, memberAlias: cn.memberAlias, astrologerFeePaise: cn.astrologerFeePaise, platformFeePaise: cn.platformFeePaise, rating: cn.rating, feedback: cn.feedback, createdAt: cn.createdAt },
        astrologer: publicAstro(a, cn.platformFeePaise), messages: msgs.map(msgOut) };
    }, { auth: true });

    r.post("/api/consultations/:id/messages", async (c) => {
      const cn = await memberConsultation(c);
      if (!["AWAITING_PAYMENT", "OPEN", "ANSWERED"].includes(cn.status)) throw bad("CLOSED", "This consultation is closed.");
      const pending = await db.one(`SELECT count(*)::int AS n FROM "ConsultationMessage" WHERE "consultationId"=$1 AND sender='MEMBER' AND status='PENDING'`, [cn.id]);
      if (pending!.n >= 5) throw bad("TOO_MANY_PENDING", "Please wait until your earlier messages have been checked.");
      return addMessage(c, cn, "MEMBER");
    }, { auth: true, raw: true, maxBody: MAX_AUDIO + 1000, rate: ["consultmsg", 20] });

    r.post("/api/consultations/:id/close", async (c) => {
      const cn = await memberConsultation(c);
      const v = new V(c.body); const rating = v.int("rating", { min: 1, max: 5 }); const feedback = v.str("feedback", { optional: true, max: 1000 }); v.done();
      if (cn.rating) throw bad("ALREADY_RATED", "You have already rated this consultation.");
      if (!["OPEN", "ANSWERED"].includes(cn.status)) throw bad("CLOSED", "This consultation cannot be rated.");
      const answered = await db.one(`SELECT 1 FROM "ConsultationMessage" WHERE "consultationId"=$1 AND sender='ASTROLOGER' AND status='APPROVED'`, [cn.id]);
      if (!answered) throw bad("NOT_ANSWERED", "You can rate once the astrologer has answered.");
      await db.tx(async (t) => {
        await t.query(`UPDATE "Consultation" SET status='CLOSED', rating=$2, feedback=$3, "feedbackAt"=now(), "closedAt"=now() WHERE id=$1`, [cn.id, rating, feedback ?? null]);
        await t.query(`UPDATE "Astrologer" SET "ratingSum"="ratingSum"+$2, "ratingCount"="ratingCount"+1, "updatedAt"=now() WHERE id=$1`, [cn.astrologerId, rating]);
      });
      return { ok: true };
    }, { auth: true });

    r.post("/api/consultations/:id/cancel", async (c) => {
      const cn = await memberConsultation(c);
      if (cn.status !== "AWAITING_PAYMENT") throw bad("PAID", "Paid consultations can't be cancelled here. Please contact support.");
      await db.query(`UPDATE "Consultation" SET status='CANCELLED' WHERE id=$1`, [cn.id]);
      return { ok: true };
    }, { auth: true });

    r.get("/api/media/consult-audio/:id", async (c) => {
      if (!checkSigned("/api/media/consult-audio", c.params.id, c.query.get("exp"), c.query.get("sig"))) throw forbidden("LINK_EXPIRED", "This link has expired.");
      const m = await db.one(`SELECT "audioKey", "audioMime" FROM "ConsultationMessage" WHERE id=$1`, [c.params.id]);
      const data = m?.audioKey ? await readFile(m.audioKey) : null;
      if (!data) throw notFound();
      c.res.setHeader("Content-Type", m!.audioMime); c.res.setHeader("Cache-Control", "private, max-age=3600"); c.res.setHeader("Content-Disposition", "inline");
      c.res.end(data);
    });

    // ───────── astrologers
    r.post("/api/astrologers/apply", async (c) => {
      const v = new V(c.body);
      const p = {
        displayName: v.str("displayName", { min: 2, max: 80 }), bio: v.str("bio", { min: 30, max: 1500 }),
        languages: v.strArr("languages", { values: ["Tamil", "Malayalam", "English", "Telugu", "Kannada", "Hindi"] }), specialties: v.strArr("specialties", { max: 10 }),
        experienceYears: v.int("experienceYears", { min: 0, max: 80 }), feeRupees: v.int("feeRupees", { min: 50, max: 10000 }),
      };
      v.done();
      if (!p.languages.length) throw bad("VALIDATION", "Choose at least one language.", { languages: "REQUIRED" });
      const existing = await myAstro(c.user!.id);
      if (existing && existing.status !== "REJECTED") throw bad("ALREADY_APPLIED", existing.status === "PENDING" ? "Your application is being reviewed." : "You are already registered as an astrologer.");
      const row = existing
        ? await db.one(`UPDATE "Astrologer" SET "displayName"=$2,bio=$3,languages=$4,specialties=$5,"experienceYears"=$6,"feePaise"=$7,status='PENDING',"reviewNote"=NULL,"updatedAt"=now() WHERE id=$1 RETURNING *`, [existing.id, p.displayName, p.bio, p.languages, p.specialties, p.experienceYears, p.feeRupees * 100])
        : await db.one(`INSERT INTO "Astrologer"("userId","displayName",bio,languages,specialties,"experienceYears","feePaise") VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [c.user!.id, p.displayName, p.bio, p.languages, p.specialties, p.experienceYears, p.feeRupees * 100]);
      return row;
    }, { auth: true, rate: ["astroapply", 5] });

    r.get("/api/astrologer/me", async (c) => {
      const a = await myAstro(c.user!.id);
      if (!a) return { astrologer: null };
      const due = await db.one(`SELECT coalesce(sum("astrologerFeePaise"),0)::int AS paise, count(*)::int AS n FROM "Consultation" WHERE "astrologerId"=$1 AND status IN ('ANSWERED','CLOSED') AND "payoutId" IS NULL`, [a.id]);
      const paid = await db.one(`SELECT coalesce(sum("amountPaise"),0)::int AS paise FROM "AstrologerPayout" WHERE "astrologerId"=$1`, [a.id]);
      return { astrologer: { ...a, rating: a.ratingCount ? Math.round((a.ratingSum / a.ratingCount) * 10) / 10 : null }, earnings: { duePaise: due!.paise, dueConsultations: due!.n, paidPaise: paid!.paise } };
    }, { auth: true });

    r.patch("/api/astrologer/me", async (c) => {
      const a = await myAstro(c.user!.id); if (!a || a.status !== "APPROVED") throw forbidden("NOT_ASTROLOGER", "Your astrologer account is not active.");
      const v = new V(c.body);
      const bio = v.str("bio", { min: 30, max: 1500, optional: true }); const feeRupees = v.int("feeRupees", { min: 50, max: 10000, optional: true });
      const languages = c.body?.languages ? v.strArr("languages", { values: ["Tamil", "Malayalam", "English", "Telugu", "Kannada", "Hindi"] }) : undefined; v.done();
      return db.one(`UPDATE "Astrologer" SET bio=coalesce($2,bio), "feePaise"=coalesce($3,"feePaise"), languages=coalesce($4,languages), "updatedAt"=now() WHERE id=$1 RETURNING *`, [a.id, bio ?? null, feeRupees ? feeRupees * 100 : null, languages ?? null]);
    }, { auth: true });

    r.get("/api/astrologer/consultations", async (c) => {
      const a = await myAstro(c.user!.id); if (!a || a.status !== "APPROVED") throw forbidden("NOT_ASTROLOGER", "Your astrologer account is not active.");
      return db.query(`SELECT c.id, c."memberAlias", c.topic, c.status, c."paidAt", c.rating, c."astrologerFeePaise",
          (SELECT count(*)::int FROM "ConsultationMessage" m WHERE m."consultationId"=c.id AND m.sender='MEMBER' AND m.status='APPROVED') AS questions,
          (SELECT max(m."createdAt") FROM "ConsultationMessage" m WHERE m."consultationId"=c.id AND (m.sender='ASTROLOGER' OR m.status='APPROVED')) AS "lastActivity"
        FROM "Consultation" c WHERE c."astrologerId"=$1 AND c.status NOT IN ('AWAITING_PAYMENT','CANCELLED') ORDER BY c."paidAt" DESC`, [a.id]);
    }, { auth: true, roles: ["ASTROLOGER"] });

    r.get("/api/astrologer/consultations/:id", async (c) => {
      const { cn } = await astrologerConsultation(c);
      // birth data only if the member agreed; never the name, e-mail or phone
      let birth: any = null;
      if (cn.shareBirth) {
        const b = await db.one(`SELECT to_char(b."dateOfBirth",'YYYY-MM-DD') AS "dateOfBirth", to_char(b."birthTime",'HH24:MI') AS "birthTime", b."placeName", b.gender, h.rasi, h.nakshatra, h.lagna
          FROM "UserBirthDetails" b LEFT JOIN "HoroscopeProfile" h ON h."userId"=b."userId" WHERE b."userId"=$1`, [cn.userId]).catch(() => null);
        birth = b ?? null;
      }
      const msgs = await db.query(`SELECT * FROM "ConsultationMessage" WHERE "consultationId"=$1 AND (sender='ASTROLOGER' OR status='APPROVED') ORDER BY "createdAt", id`, [cn.id]);
      return { consultation: { id: cn.id, memberAlias: cn.memberAlias, topic: cn.topic, status: cn.status, rating: cn.rating, paidAt: cn.paidAt, astrologerFeePaise: cn.astrologerFeePaise }, birth, messages: msgs.map(msgOut) };
    }, { auth: true, roles: ["ASTROLOGER"] });

    r.post("/api/astrologer/consultations/:id/messages", async (c) => {
      const { cn } = await astrologerConsultation(c);
      if (!["OPEN", "ANSWERED"].includes(cn.status)) throw bad("CLOSED", "This consultation is closed.");
      return addMessage(c, cn, "ASTROLOGER");
    }, { auth: true, roles: ["ASTROLOGER"], raw: true, maxBody: MAX_AUDIO + 1000, rate: ["astromsg", 30] });

    // ───────── review queue (Support / Admin): every message, both ways
    r.get("/api/admin/consultation-review", async (c) => {
      const status = ["PENDING", "APPROVED", "REJECTED"].includes(String(c.query.get("status"))) ? c.query.get("status") : "PENDING";
      const rows = await db.query(`SELECT m.*, c."memberAlias", c.topic, c.status AS "consultationStatus", u."fullName" AS "memberName", a."displayName" AS astrologer
        FROM "ConsultationMessage" m JOIN "Consultation" c ON c.id=m."consultationId" JOIN "User" u ON u.id=c."userId" JOIN "Astrologer" a ON a.id=c."astrologerId"
        WHERE m.status=$1 AND c.status NOT IN ('AWAITING_PAYMENT','CANCELLED') ORDER BY m."createdAt" ${status === "PENDING" ? "ASC" : "DESC"} LIMIT 200`, [status]);
      return rows.map((m) => ({ ...msgOut(m), consultationId: m.consultationId, memberAlias: m.memberAlias, memberName: m.memberName, astrologer: m.astrologer, topic: m.topic, consultationStatus: m.consultationStatus, reviewedAt: m.reviewedAt }));
    }, { roles: REVIEWERS });

    r.post("/api/admin/consultation-messages/:id", async (c) => {
      const v = new V(c.body); const action = v.oneOf("action", ["APPROVE", "REJECT"] as const); const reason = v.str("reason", { optional: true, max: 300 }); v.done();
      if (action === "REJECT" && !reason) throw bad("VALIDATION", "Give a reason so the sender knows what to change.", { reason: "REQUIRED" });
      const m = await db.one(`UPDATE "ConsultationMessage" SET status=$2, "rejectReason"=$3, "reviewedBy"=$4, "reviewedAt"=now() WHERE id=$1 AND status='PENDING' RETURNING *`,
        [c.params.id, action === "APPROVE" ? "APPROVED" : "REJECTED", action === "REJECT" ? reason : null, c.user!.id]);
      if (!m) throw bad("ALREADY_REVIEWED", "This message has already been reviewed.");
      const cn = await db.one(`SELECT c.*, a."userId" AS "astroUserId" FROM "Consultation" c JOIN "Astrologer" a ON a.id=c."astrologerId" WHERE c.id=$1`, [m.consultationId]);
      await audit(c, action === "APPROVE" ? "CONSULT_MSG_APPROVED" : "CONSULT_MSG_REJECTED", "ConsultationMessage", m.id, null, { consultationId: cn!.id, reason: reason ?? null });
      const toMember = m.sender === "ASTROLOGER";
      if (action === "APPROVE") {
        if (toMember && cn!.status === "OPEN") await db.query(`UPDATE "Consultation" SET status='ANSWERED' WHERE id=$1`, [cn!.id]);
        await notifier.notify(toMember ? cn!.userId : cn!.astroUserId, "NEW_MESSAGE",
          toMember ? { en: "Your astrologer has replied", ta: "உங்கள் ஜோதிடர் பதிலளித்துள்ளார்", ml: "നിങ്ങളുടെ ജ്യോതിഷി മറുപടി നൽകി" } : { en: `New question from ${cn!.memberAlias}`, ta: `${cn!.memberAlias} இடமிருந்து புதிய கேள்வி`, ml: `${cn!.memberAlias} ൽ നിന്ന് പുതിയ ചോദ്യം` },
          { en: "Open the consultation to read or listen.", ta: "படிக்க அல்லது கேட்க ஆலோசனையைத் திறக்கவும்.", ml: "വായിക്കാനോ കേൾക്കാനോ കൺസൾട്ടേഷൻ തുറക്കുക." },
          { link: toMember ? `/app/consultations/${cn!.id}` : `/app/astrologer/consultations/${cn!.id}` });
      } else {
        await notifier.notify(toMember ? cn!.astroUserId : cn!.userId, "NEW_MESSAGE", { en: "A message was not delivered", ta: "ஒரு செய்தி அனுப்பப்படவில்லை", ml: "ഒരു സന്ദേശം കൈമാറിയില്ല" },
          { en: `Reason: ${reason}`, ta: `காரணம்: ${reason}`, ml: `കാരണം: ${reason}` }, { link: toMember ? `/app/astrologer/consultations/${cn!.id}` : `/app/consultations/${cn!.id}` });
      }
      return msgOut(m);
    }, { roles: REVIEWERS });

    r.get("/api/admin/consultations", async () => db.query(`SELECT c.id, c."memberAlias", c.topic, c.status, c."createdAt", c."paidAt", c.rating, c.feedback, c."astrologerFeePaise", c."platformFeePaise", u."fullName" AS "memberName", a."displayName" AS astrologer,
        (SELECT count(*)::int FROM "ConsultationMessage" m WHERE m."consultationId"=c.id AND m.status='PENDING') AS pending
      FROM "Consultation" c JOIN "User" u ON u.id=c."userId" JOIN "Astrologer" a ON a.id=c."astrologerId" WHERE c.status<>'AWAITING_PAYMENT' AND c.status<>'CANCELLED' ORDER BY c."createdAt" DESC LIMIT 300`), { roles: ["ADMIN", "SUPPORT", "FINANCE"] });
    r.get("/api/admin/consultations/:id", async (c) => {
      const cn = await db.one(`SELECT c.*, u."fullName" AS "memberName", u.email AS "memberEmail", a."displayName" AS astrologer FROM "Consultation" c JOIN "User" u ON u.id=c."userId" JOIN "Astrologer" a ON a.id=c."astrologerId" WHERE c.id=$1`, [c.params.id]);
      if (!cn) throw notFound();
      return { consultation: cn, messages: (await db.query(`SELECT * FROM "ConsultationMessage" WHERE "consultationId"=$1 ORDER BY "createdAt", id`, [cn.id])).map(msgOut) };
    }, { roles: REVIEWERS });

    // ───────── astrologer approval (Admin)
    r.get("/api/admin/astrologers", async (c) => db.query(`SELECT a.*, u."fullName", u.email,
        (SELECT count(*)::int FROM "Consultation" c WHERE c."astrologerId"=a.id AND c.status NOT IN ('AWAITING_PAYMENT','CANCELLED')) AS consultations
      FROM "Astrologer" a JOIN "User" u ON u.id=a."userId" WHERE ($1::text IS NULL OR a.status=$1) ORDER BY (a.status='PENDING') DESC, a."createdAt" DESC`, [c.query.get("status") || null]), { roles: ["ADMIN"] });
    r.post("/api/admin/astrologers/:id/review", async (c) => {
      const v = new V(c.body); const action = v.oneOf("action", ["APPROVE", "REJECT", "SUSPEND", "REINSTATE"] as const); const note = v.str("note", { optional: true, max: 300 }); v.done();
      const a = await db.one(`SELECT * FROM "Astrologer" WHERE id=$1`, [c.params.id]); if (!a) throw notFound();
      const next = { APPROVE: "APPROVED", REINSTATE: "APPROVED", REJECT: "REJECTED", SUSPEND: "SUSPENDED" }[action];
      await db.tx(async (t) => {
        await t.query(`UPDATE "Astrologer" SET status=$2, "reviewNote"=$3, "reviewedBy"=$4, "reviewedAt"=now(), "updatedAt"=now() WHERE id=$1`, [a.id, next, note ?? null, c.user!.id]);
        if (next === "APPROVED") await t.query(`INSERT INTO "UserRole"("userId",role,"grantedBy") VALUES ($1,'ASTROLOGER'::"Role",$2) ON CONFLICT DO NOTHING`, [a.userId, c.user!.id]);
        else await t.query(`DELETE FROM "UserRole" WHERE "userId"=$1 AND role='ASTROLOGER'::"Role"`, [a.userId]);
      });
      await audit(c, `ASTROLOGER_${action}`, "Astrologer", a.id, { status: a.status }, { status: next, note: note ?? null });
      const msg = { APPROVED: { en: "You're approved as a Saptara astrologer", ta: "நீங்கள் சப்தாரா ஜோதிடராக அங்கீகரிக்கப்பட்டீர்கள்", ml: "നിങ്ങളെ സപ്താര ജ്യോതിഷിയായി അംഗീകരിച്ചു" }, REJECTED: { en: "Your astrologer application was not approved", ta: "உங்கள் ஜோதிடர் விண்ணப்பம் ஏற்கப்படவில்லை", ml: "നിങ്ങളുടെ ജ്യോതിഷി അപേക്ഷ അംഗീകരിച്ചില്ല" }, SUSPENDED: { en: "Your astrologer account is paused", ta: "உங்கள் ஜோதிடர் கணக்கு இடைநிறுத்தப்பட்டது", ml: "നിങ്ങളുടെ ജ്യോതിഷി അക്കൗണ്ട് താൽക്കാലികമായി നിർത്തി" } }[next]!;
      await notifier.notify(a.userId, "ANNOUNCEMENT", msg, { en: note ?? "Open your astrologer page for details.", ta: note ?? "விவரங்களுக்கு உங்கள் ஜோதிடர் பக்கத்தைத் திறக்கவும்.", ml: note ?? "വിശദാംശങ്ങൾക്ക് നിങ്ങളുടെ ജ്യോതിഷി പേജ് തുറക്കുക." }, { link: "/app/astrologer" });
      return { status: next };
    }, { roles: ["ADMIN"] });

    // ───────── payouts to astrologers (Finance / Admin)
    r.get("/api/admin/astrologer-payouts", async () => ({
      due: await db.query(`SELECT a.id, a."displayName", u.email, count(c.id)::int AS consultations, coalesce(sum(c."astrologerFeePaise"),0)::int AS "duePaise"
        FROM "Astrologer" a JOIN "User" u ON u.id=a."userId" JOIN "Consultation" c ON c."astrologerId"=a.id AND c.status IN ('ANSWERED','CLOSED') AND c."payoutId" IS NULL
        GROUP BY a.id, a."displayName", u.email ORDER BY 5 DESC`),
      history: await db.query(`SELECT p.*, a."displayName" FROM "AstrologerPayout" p JOIN "Astrologer" a ON a.id=p."astrologerId" ORDER BY p."createdAt" DESC LIMIT 200`),
    }), { roles: ["ADMIN", "FINANCE"] });
    r.post("/api/admin/astrologer-payouts", async (c) => {
      const v = new V(c.body); const astrologerId = v.str("astrologerId", { re: /^[0-9a-f-]{36}$/ }); const reference = v.str("reference", { min: 3, max: 120 }); v.done();
      const p = await db.tx(async (t) => {
        const due = (await t.query(`SELECT id, "astrologerFeePaise" FROM "Consultation" WHERE "astrologerId"=$1 AND status IN ('ANSWERED','CLOSED') AND "payoutId" IS NULL FOR UPDATE`, [astrologerId]));
        if (!due.length) throw bad("NOTHING_DUE", "Nothing is due to this astrologer.");
        const total = due.reduce((s, x) => s + x.astrologerFeePaise, 0);
        const p = (await t.query(`INSERT INTO "AstrologerPayout"("astrologerId","amountPaise",consultations,reference,"createdBy") VALUES ($1,$2,$3,$4,$5) RETURNING *`, [astrologerId, total, due.length, reference, c.user!.id]))[0];
        await t.query(`UPDATE "Consultation" SET "payoutId"=$2 WHERE id = ANY($1::uuid[])`, [due.map((d) => d.id), p.id]);
        return p;
      });
      await audit(c, "ASTROLOGER_PAYOUT", "AstrologerPayout", p.id, null, { astrologerId, amountPaise: p.amountPaise, reference });
      return p;
    }, { roles: ["ADMIN", "FINANCE"] });

    // ───────── cash reconciliation (Finance / Admin): orders marked paid vs money captured vs refunds, per day (IST)
    r.get("/api/admin/reconciliation", async (c) => {
      const from = /^\d{4}-\d{2}-\d{2}$/.test(String(c.query.get("from"))) ? c.query.get("from") : null;
      const to = /^\d{4}-\d{2}-\d{2}$/.test(String(c.query.get("to"))) ? c.query.get("to") : null;
      const rows = await db.query(`WITH d AS (
          SELECT ((o."fulfilledAt" + interval '5 hours 30 minutes')::date) AS day, o.* FROM "PaymentOrder" o WHERE o.status IN ('PAID','REFUNDED','PARTIALLY_REFUNDED') AND o."fulfilledAt" IS NOT NULL
        )
        SELECT to_char(day,'YYYY-MM-DD') AS day,
          count(*) FILTER (WHERE gateway<>'free')::int AS "paidOrders", coalesce(sum("amountPaise") FILTER (WHERE gateway<>'free'),0)::bigint AS "ordersPaise",
          count(*) FILTER (WHERE gateway='free')::int AS "freeOrders",
          (SELECT coalesce(sum(t."amountPaise"),0)::bigint FROM "PaymentTransaction" t JOIN "PaymentOrder" o2 ON o2.id=t."orderId" WHERE t.status IN ('CAPTURED','REFUNDED') AND ((o2."fulfilledAt" + interval '5 hours 30 minutes')::date)=d.day) AS "capturedPaise",
          (SELECT coalesce(sum(r."amountPaise"),0)::bigint FROM "Refund" r WHERE r.status='PROCESSED' AND ((r."createdAt" + interval '5 hours 30 minutes')::date)=d.day) AS "refundedPaise",
          coalesce(sum("amountPaise") FILTER (WHERE "productCode"='CONSULTATION'),0)::bigint AS "consultationPaise"
        FROM d WHERE ($1::date IS NULL OR day >= $1::date) AND ($2::date IS NULL OR day <= $2::date) GROUP BY day ORDER BY day DESC LIMIT 120`, [from, to]);
      return rows.map((r) => ({ ...r, ordersPaise: Number(r.ordersPaise), capturedPaise: Number(r.capturedPaise), refundedPaise: Number(r.refundedPaise), consultationPaise: Number(r.consultationPaise),
        mismatchPaise: Number(r.capturedPaise) - Number(r.ordersPaise) }));
    }, { roles: ["ADMIN", "FINANCE"] });
  }
  return { routes };
}
