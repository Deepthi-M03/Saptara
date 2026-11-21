import { signedUrl, deleteFile } from "./storage.ts";
import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { config } from "./config.ts";
import type { Db } from "./db/pg.ts";
import { HttpError, Router, bad, sha256, rateLimit, type Ctx, type SessionUser } from "./http.ts";
import { V, EMAIL_RE, MOBILE_RE, normMobile } from "./v.ts";
import { sendEmail, emailConfigured, type Notifier } from "./notify.ts";
import { applyDefaultAccess } from "./access.ts";
import { googleConfigured, startGoogle, readState, finishGoogle, type GoogleProfile } from "./google.ts";

function redirect(c: Ctx, to: string) { c.res.statusCode = 302; c.res.setHeader("Location", to); c.res.setHeader("Cache-Control", "no-store"); c.res.end(); }

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, o: object) => Promise<Buffer>;
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const SESSION_DAYS = 30;

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const h = await scrypt(pw.normalize("NFKC"), salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64")}$${h.toString("base64")}`;
}
export async function verifyPassword(pw: string, stored: string | null): Promise<boolean> {
  if (!stored) { await scrypt("dummy", Buffer.alloc(16), 32, SCRYPT); return false; } // equalise timing
  const [, N, r, p, salt, hash] = stored.split("$");
  const h = await scrypt(pw.normalize("NFKC"), Buffer.from(salt!, "base64"), 32, { N: +N!, r: +r!, p: +p!, maxmem: 64 * 1024 * 1024 });
  return timingSafeEqual(h, Buffer.from(hash!, "base64"));
}
function checkPasswordStrength(pw: string) {
  if (pw.length < 8 || pw.length > 128) throw bad("WEAK_PASSWORD", "Password must be 8–128 characters.");
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw bad("WEAK_PASSWORD", "Use at least one letter and one number.");
}

const tokenHash = (token: string) => createHmac("sha256", config.tokenSecret).update(token).digest("hex");
type TokenPurpose = "RESET_PASSWORD" | "VERIFY_EMAIL";
const LINK_TTL: Record<TokenPurpose, string> = { RESET_PASSWORD: "1 hour", VERIFY_EMAIL: "3 days" };

const MAIL: Record<TokenPurpose, Record<"en" | "ta" | "ml", { subject: string; body: (link: string, name: string) => string }>> = {
  RESET_PASSWORD: {
    en: { subject: "Reset your Saptara password", body: (l, n) => `Hello ${n},\n\nWe received a request to reset your Saptara password. Open this link within 1 hour to choose a new one:\n\n${l}\n\nIf you did not ask for this, you can ignore this e-mail; your password will not change.\n\n— Team Saptara` },
    ta: { subject: "உங்கள் சப்தாரா கடவுச்சொல்லை மீட்டமைக்கவும்", body: (l, n) => `வணக்கம் ${n},\n\nகடவுச்சொல்லை மீட்டமைக்க 1 மணி நேரத்திற்குள் இந்த இணைப்பைத் திறக்கவும்:\n\n${l}\n\nநீங்கள் கேட்கவில்லை என்றால் இந்த மின்னஞ்சலைப் புறக்கணிக்கலாம்.\n\n— சப்தாரா` },
    ml: { subject: "നിങ്ങളുടെ സപ്താര പാസ്‌വേഡ് പുനഃസജ്ജമാക്കുക", body: (l, n) => `നമസ്കാരം ${n},\n\nപാസ്‌വേഡ് പുനഃസജ്ജമാക്കാൻ 1 മണിക്കൂറിനുള്ളിൽ ഈ ലിങ്ക് തുറക്കുക:\n\n${l}\n\nനിങ്ങൾ ആവശ്യപ്പെട്ടില്ലെങ്കിൽ ഈ ഇമെയിൽ അവഗണിക്കാം.\n\n— സപ്താര` },
  },
  VERIFY_EMAIL: {
    en: { subject: "Confirm your e-mail for Saptara", body: (l, n) => `Hello ${n},\n\nWelcome to Saptara! Please confirm your e-mail address so we can send you receipts and important updates:\n\n${l}\n\n— Team Saptara` },
    ta: { subject: "சப்தாரா மின்னஞ்சலை உறுதிப்படுத்தவும்", body: (l, n) => `வணக்கம் ${n},\n\nசப்தாராவுக்கு வரவேற்கிறோம்! உங்கள் மின்னஞ்சலை உறுதிப்படுத்த இந்த இணைப்பைத் திறக்கவும்:\n\n${l}\n\n— சப்தாரா` },
    ml: { subject: "സപ്താരയ്ക്കായി ഇമെയിൽ സ്ഥിരീകരിക്കുക", body: (l, n) => `നമസ്കാരം ${n},\n\nസപ്താരയിലേക്ക് സ്വാഗതം! നിങ്ങളുടെ ഇമെയിൽ സ്ഥിരീകരിക്കാൻ ഈ ലിങ്ക് തുറക്കുക:\n\n${l}\n\n— സപ്താര` },
  },
};

export function makeAuth(db: Db, notifier: Notifier) {
  /** Create a one-time link and e-mail it. In development (no e-mail provider) the link is also returned so it can be opened directly. */
  async function sendLink(u: { id: string; email: string; fullName: string; preferredLanguage: string }, purpose: TokenPurpose, ip: string) {
    const recent = await db.one(`SELECT count(*)::int AS n, max("createdAt") AS last FROM "AuthToken" WHERE "userId"=$1 AND purpose=$2 AND "createdAt" > now() - interval '1 hour'`, [u.id, purpose]);
    if (recent!.n >= 5) throw new HttpError(429, "LINK_LIMIT", "Too many e-mails requested. Please try again in an hour.");
    if (recent!.last && Date.now() - recent!.last.getTime() < 20_000) throw new HttpError(429, "LINK_WAIT", "We just sent you an e-mail. Please wait a few seconds before asking again.");
    const token = randomBytes(32).toString("base64url");
    await db.query(`UPDATE "AuthToken" SET "usedAt"=now() WHERE "userId"=$1 AND purpose=$2 AND "usedAt" IS NULL`, [u.id, purpose]);
    await db.query(`INSERT INTO "AuthToken"("userId",purpose,"tokenHash","expiresAt",ip) VALUES ($1,$2,$3, now() + interval '${LINK_TTL[purpose]}', $4)`, [u.id, purpose, tokenHash(token), ip]);
    const link = `${config.appUrl.replace(/\/$/, "")}/${purpose === "RESET_PASSWORD" ? "reset-password" : "verify-email"}?token=${token}`;
    const m = MAIL[purpose][(u.preferredLanguage as "en") in MAIL[purpose] ? (u.preferredLanguage as "en") : "en"];
    try { await sendEmail(u.email, m.subject, m.body(link, u.fullName)); }
    catch (e) {
      await db.query(`DELETE FROM "AuthToken" WHERE "tokenHash"=$1`, [tokenHash(token)]); // so the user can retry at once
      console.error(JSON.stringify({ level: "error", msg: "e-mail delivery failed", purpose, err: String(e) }));
      throw new HttpError(502, "EMAIL_SEND_FAILED", "We could not send the e-mail right now. Please try again in a minute.");
    }
    const echo = config.devEcho || (!config.isProd && !emailConfigured());
    return echo ? { sent: true, devLink: link } : { sent: true };
  }

  async function useToken(token: string, purpose: TokenPurpose) {
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) throw bad("LINK_INVALID", "This link is not valid. Please request a new one.");
    const row = await db.one(`UPDATE "AuthToken" SET "usedAt"=now() WHERE "tokenHash"=$1 AND purpose=$2 AND "usedAt" IS NULL AND "expiresAt" > now() RETURNING "userId"`, [tokenHash(token), purpose]);
    if (!row) throw bad("LINK_EXPIRED", "This link has expired or was already used. Please request a new one.");
    return row.userId as string;
  }

  async function createSession(c: Ctx, userId: string) {
    const token = randomBytes(32).toString("base64url");
    await db.query(`INSERT INTO "UserSession"("userId","refreshTokenHash","userAgent",ip,platform,"expiresAt") VALUES ($1,$2,$3,$4,$5, now() + interval '${SESSION_DAYS} days')`,
      [userId, sha256(token + config.sessionSecret), String(c.req.headers["user-agent"] ?? "").slice(0, 400), c.ip, /Android|iPhone|iPad/.test(String(c.req.headers["user-agent"])) ? "mobile" : "web"]);
    await db.query(`UPDATE "User" SET "lastLoginAt"=now() WHERE id=$1`, [userId]);
    c.setCookie("sid", token, { maxAge: SESSION_DAYS * 86400 });
  }

  async function loadSession(token: string): Promise<SessionUser | null> {
    const r = await db.one(`SELECT s.id AS sid, u.id, u."fullName", u.email, u.mobile, u.status, u."preferredLanguage",
        coalesce((SELECT array_agg(role::text) FROM "UserRole" WHERE "userId"=u.id), '{}') AS roles
      FROM "UserSession" s JOIN "User" u ON u.id=s."userId"
      WHERE s."refreshTokenHash"=$1 AND s."revokedAt" IS NULL AND s."expiresAt" > now() AND u.status = 'ACTIVE'`, [sha256(token + config.sessionSecret)]);
    if (!r) return null;
    return { id: r.id, fullName: r.fullName, email: r.email, mobile: r.mobile, status: r.status, preferredLanguage: r.preferredLanguage, roles: ["USER", ...r.roles.filter((x: string) => x !== "USER")], sessionId: r.sid };
  }

  async function findByEmail(email: string) {
    return db.one(`SELECT * FROM "User" WHERE email=$1 AND status <> 'DELETED'`, [email.trim().toLowerCase()]);
  }

  const WELCOME = {
    title: { en: "Welcome to Saptara", ta: "சப்தாராவுக்கு வரவேற்கிறோம்", ml: "സപ്താരയിലേക്ക് സ്വാഗതം" },
    body: { en: "Your account is ready. Add your birth details to see your Jathagam.", ta: "உங்கள் கணக்கு தயார். உங்கள் ஜாதகத்தைப் பார்க்க பிறப்பு விவரங்களைச் சேர்க்கவும்.", ml: "നിങ്ങളുടെ അക്കൗണ്ട് തയ്യാറാണ്. ജാതകം കാണാൻ ജനന വിവരങ്ങൾ ചേർക്കുക." },
  };
  async function recordConsents(userId: string, consent: { astrology?: boolean; marketing?: boolean }, language: string, ip: string, via: string) {
    const rows: [string, boolean][] = [["TERMS_AND_PRIVACY", true], ["ASTROLOGY_PROCESSING", consent.astrology !== false], ["MARKETING", consent.marketing === true]];
    for (const [purpose, granted] of rows)
      await db.query(`INSERT INTO "ConsentRecord"("userId",purpose,granted,"noticeVersion",language,ip) VALUES ($1,$2,$3,$4,$5,$6)`, [userId, purpose, granted, `2026-11${via}`, language, ip]);
  }

  /** Sign-in or sign-up with a verified Google identity. Links to an existing account with the same verified e-mail. */
  async function googleUser(g: GoogleProfile, ip: string, lang: string) {
    if (!g.emailVerified) throw new HttpError(403, "GOOGLE_EMAIL_UNVERIFIED", "Your Google e-mail address is not verified.");
    let u = await db.one(`SELECT * FROM "User" WHERE "googleSub"=$1 AND status<>'DELETED'`, [g.sub]);
    if (!u) {
      u = await findByEmail(g.email);
      if (u) await db.query(`UPDATE "User" SET "googleSub"=$2, "emailVerifiedAt"=coalesce("emailVerifiedAt", now()), status=CASE WHEN status='PENDING_VERIFICATION' THEN 'ACTIVE'::"AccountStatus" ELSE status END, "avatarUrl"=coalesce("avatarUrl",$3) WHERE id=$1`, [u.id, g.sub, g.picture ?? null]);
    }
    let created = false;
    if (!u) {
      u = await db.one(`INSERT INTO "User"("fullName",email,"emailVerifiedAt","googleSub","avatarUrl",status,"preferredLanguage") VALUES ($1,$2,now(),$3,$4,'ACTIVE',$5) RETURNING *`, [g.name, g.email, g.sub, g.picture ?? null, lang]);
      await recordConsents(u!.id, {}, lang, ip, "-google");
      await applyDefaultAccess(db, u!.id);
      created = true;
    }
    if (u!.status === "SUSPENDED") throw new HttpError(403, "ACCOUNT_SUSPENDED", "Your account is suspended. Contact support.");
    if (created) await notifier.notify(u!.id, "REGISTRATION", WELCOME.title, WELCOME.body, { link: "/app/jathagam" });
    return u!;
  }

  async function me(userId: string) {
    const u = await db.one(`SELECT id,"fullName",email,"emailVerifiedAt",mobile,"mobileVerifiedAt",status,"preferredLanguage","createdAt","avatarUrl","photoKey",
        ("passwordHash" IS NOT NULL) AS "hasPassword", ("googleSub" IS NOT NULL) AS "googleLinked", "matrimonyAccess",
        coalesce((SELECT array_agg(role::text) FROM "UserRole" WHERE "userId"=$1), '{}') AS roles FROM "User" WHERE id=$1`, [userId]);
    const subs = await db.query(`SELECT id,"planCode","startsAt","expiresAt","autoRenew",status FROM "UserSubscription" WHERE "userId"=$1 AND status='ACTIVE' AND "expiresAt">now()`, [userId]);
    const hasBirth = !!(await db.one(`SELECT 1 FROM "UserBirthDetails" WHERE "userId"=$1`, [userId]));
    const mp = await db.one(`SELECT id, status, "publicCode" FROM "MatrimonyProfile" WHERE "userId"=$1 AND "deletedAt" IS NULL`, [userId]);
    const unread = await db.one(`SELECT count(*)::int AS n FROM "Notification" WHERE "userId"=$1 AND "readAt" IS NULL`, [userId]);
    const isAdmin = u!.roles.includes("ADMIN");
    const { photoKey, ...rest } = u!;
    const avatarUrl = photoKey ? signedUrl("/api/media/avatars", userId, 86_400) : u!.avatarUrl;
    return { ...rest, avatarUrl, hasPhoto: !!photoKey, matrimonyAccess: u!.matrimonyAccess || isAdmin, roles: ["USER", ...u!.roles.filter((r: string) => r !== "USER")], subscriptions: subs, hasBirthDetails: hasBirth, matrimonyProfile: mp, unreadNotifications: unread!.n,
      entitlements: { legacySearch: isAdmin || subs.some((s) => s.planCode === "LEGACY_SEARCH" || s.planCode === "AI_MATRIMONY"), aiMatrimony: isAdmin || subs.some((s) => s.planCode === "AI_MATRIMONY"), admin: isAdmin } };
  }

  function routes(r: Router) {
    r.get("/api/auth/providers", () => ({ password: true, google: googleConfigured() }));

    r.post("/api/auth/register", async (c) => {
      const v = new V(c.body);
      const fullName = v.str("fullName", { min: 2, max: 120 });
      const email = v.str("email", { re: EMAIL_RE, max: 254 })?.toLowerCase();
      const password = v.str("password", { trim: false, max: 128 });
      const language = v.oneOf("language", ["en", "ta", "ml"] as const, { optional: true }) ?? "en";
      const consent = c.body?.consents ?? {};
      v.done();
      if (consent.terms !== true) throw bad("VALIDATION", "Please accept the Terms and Privacy Policy.", { terms: "REQUIRED" });
      checkPasswordStrength(password);
      const existing = await findByEmail(email);
      if (existing && existing.status !== "PENDING_VERIFICATION") throw new HttpError(409, "ACCOUNT_EXISTS", existing.googleSub && !existing.passwordHash ? "This e-mail is already registered with Google. Use “Continue with Google”." : "An account with this e-mail already exists. Please log in.");
      const hash = await hashPassword(password);
      const user = existing
        ? await db.one(`UPDATE "User" SET "fullName"=$2, "passwordHash"=$3, "preferredLanguage"=$4, status='ACTIVE' WHERE id=$1 RETURNING *`, [existing.id, fullName, hash, language])
        : await db.one(`INSERT INTO "User"("fullName",email,"passwordHash","preferredLanguage",status) VALUES ($1,$2,$3,$4,'ACTIVE') RETURNING *`, [fullName, email, hash, language]);
      await recordConsents(user!.id, consent, language, c.ip, "");
      if (!existing) await applyDefaultAccess(db, user!.id);
      await createSession(c, user!.id);
      await notifier.notify(user!.id, "REGISTRATION", WELCOME.title, WELCOME.body, { link: "/app/jathagam" });
      // Confirmation e-mail is best-effort: the account works straight away.
      let verify: any = null;
      try { verify = await sendLink(user as any, "VERIFY_EMAIL", c.ip); } catch { /* user can resend from Settings */ }
      return { ...(await me(user!.id)), ...(verify?.devLink ? { devVerifyLink: verify.devLink } : {}) };
    }, { rate: ["register", 10] });

    r.post("/api/auth/login", async (c) => {
      const v = new V(c.body);
      const email = v.str("email", { max: 254 });
      const password = v.str("password", { trim: false, max: 128 });
      v.done();
      rateLimit(`login:${email.toLowerCase()}`, 8);
      const u = await findByEmail(email);
      const ok = await verifyPassword(password, u?.passwordHash ?? null);
      if (u && !u.passwordHash && u.googleSub) throw new HttpError(401, "USE_GOOGLE", "This account uses Google sign-in. Click “Continue with Google”.");
      if (!u || !ok) throw new HttpError(401, "BAD_CREDENTIALS", "Incorrect e-mail or password.");
      if (u.status === "SUSPENDED") throw new HttpError(403, "ACCOUNT_SUSPENDED", "Your account is suspended. Contact support.");
      if (u.status === "PENDING_VERIFICATION") await db.query(`UPDATE "User" SET status='ACTIVE' WHERE id=$1`, [u.id]);
      await createSession(c, u.id);
      return me(u.id);
    }, { rate: ["login", 20] });

    // ── Google: redirect out, come back with a code
    r.get("/api/auth/google/start", async (c) => {
      const next = String(c.query.get("next") ?? "");
      const safeNext = next.startsWith("/") && !next.startsWith("//") ? next.slice(0, 200) : "";
      if (!googleConfigured()) return redirect(c, "/login?error=GOOGLE_NOT_CONFIGURED");
      const { url, cookie } = startGoogle(safeNext);
      c.setCookie("g_oauth", cookie, { maxAge: 600 });
      return redirect(c, url);
    }, { rate: ["google", 20] });

    r.get("/api/auth/google/callback", async (c) => {
      const fail = (code: string) => { c.setCookie("g_oauth", "", { maxAge: 0 }); return redirect(c, `/login?error=${code}`); };
      if (c.query.get("error")) return fail("GOOGLE_CANCELLED");
      let st;
      try { st = readState(c.cookies.g_oauth, c.query.get("state")); } catch { return fail("GOOGLE_STATE"); }
      try {
        const profile = await finishGoogle(String(c.query.get("code") ?? ""), st);
        const lang = String(c.cookies.lang ?? "en");
        const u = await googleUser(profile, c.ip, ["en", "ta", "ml"].includes(lang) ? lang : "en");
        await createSession(c, u.id);
        c.setCookie("g_oauth", "", { maxAge: 0 });
        const roles = (await db.query(`SELECT role::text FROM "UserRole" WHERE "userId"=$1`, [u.id])).map((x) => x.role);
        return redirect(c, st.next || (roles.some((x: string) => x !== "USER") ? "/admin" : "/app"));
      } catch (e: any) {
        if (e instanceof HttpError) return fail(e.code);
        console.error(JSON.stringify({ level: "error", msg: "google sign-in failed", err: String(e?.message ?? e) }));
        return fail("GOOGLE_FAILED");
      }
    }, { rate: ["google", 20] });

    r.post("/api/auth/logout", async (c) => {
      if (c.user) await db.query(`UPDATE "UserSession" SET "revokedAt"=now() WHERE id=$1`, [c.user.sessionId]);
      c.setCookie("sid", "", { maxAge: 0 });
      return { ok: true };
    });
    r.post("/api/auth/logout-all", async (c) => {
      await db.query(`UPDATE "UserSession" SET "revokedAt"=now() WHERE "userId"=$1 AND "revokedAt" IS NULL`, [c.user!.id]);
      c.setCookie("sid", "", { maxAge: 0 });
      return { ok: true };
    }, { auth: true });

    r.get("/api/auth/me", async (c) => (c.user ? me(c.user.id) : { anonymous: true }));

    r.post("/api/auth/password/forgot", async (c) => {
      const v = new V(c.body); const email = v.str("email", { max: 254 }); v.done();
      const u = await findByEmail(email);
      // Same answer whether or not the account exists, so e-mail addresses cannot be probed.
      if (u && u.email && u.status !== "SUSPENDED") return sendLink(u as any, "RESET_PASSWORD", c.ip);
      return { sent: true };
    }, { rate: ["forgot", 5] });

    r.post("/api/auth/password/reset", async (c) => {
      const v = new V(c.body);
      const token = v.str("token", { max: 200 });
      const password = v.str("password", { trim: false, max: 128 });
      v.done();
      checkPasswordStrength(password);
      const userId = await useToken(token, "RESET_PASSWORD");
      await db.query(`UPDATE "User" SET "passwordHash"=$2, "emailVerifiedAt"=coalesce("emailVerifiedAt", now()) WHERE id=$1`, [userId, await hashPassword(password)]);
      await db.query(`UPDATE "UserSession" SET "revokedAt"=now() WHERE "userId"=$1 AND "revokedAt" IS NULL`, [userId]); // sign out everywhere
      return { ok: true };
    }, { rate: ["reset", 10] });

    r.post("/api/auth/email/verify", async (c) => {
      const v = new V(c.body); const token = v.str("token", { max: 200 }); v.done();
      const userId = await useToken(token, "VERIFY_EMAIL");
      await db.query(`UPDATE "User" SET "emailVerifiedAt"=coalesce("emailVerifiedAt", now()) WHERE id=$1`, [userId]);
      return { ok: true };
    }, { rate: ["verifyemail", 20] });

    r.post("/api/account/verify-email/send", async (c) => {
      const u = await db.one(`SELECT id, email, "fullName", "preferredLanguage", "emailVerifiedAt" FROM "User" WHERE id=$1`, [c.user!.id]);
      if (!u!.email) throw bad("NO_EMAIL", "Add your e-mail first.");
      if (u!.emailVerifiedAt) return { sent: false, alreadyVerified: true };
      return sendLink(u as any, "VERIFY_EMAIL", c.ip);
    }, { auth: true, rate: ["verify", 5] });

    r.patch("/api/account", async (c) => {
      const v = new V(c.body);
      const fullName = v.str("fullName", { min: 2, max: 120, optional: true });
      const lang = v.oneOf("preferredLanguage", ["en", "ta", "ml"] as const, { optional: true });
      const email = v.str("email", { optional: true, re: EMAIL_RE })?.toLowerCase();
      const mobile = normMobile(v.str("mobile", { optional: true, max: 20 }));
      v.done();
      if (mobile && !MOBILE_RE.test(mobile)) throw bad("VALIDATION", "Invalid mobile.", { mobile: "INVALID_FORMAT" });
      const cur = await db.one(`SELECT email, mobile FROM "User" WHERE id=$1`, [c.user!.id]);
      await db.query(`UPDATE "User" SET "fullName"=coalesce($2,"fullName"), "preferredLanguage"=coalesce($3::"Language","preferredLanguage"),
          email=coalesce($4,email), "emailVerifiedAt"=CASE WHEN $4::text IS NOT NULL AND $4::text IS DISTINCT FROM email THEN NULL ELSE "emailVerifiedAt" END,
          mobile=coalesce($5,mobile), "mobileVerifiedAt"=CASE WHEN $5::text IS NOT NULL AND $5::text IS DISTINCT FROM mobile THEN NULL ELSE "mobileVerifiedAt" END
        WHERE id=$1`, [c.user!.id, fullName ?? null, lang ?? null, email && email !== cur!.email ? email : null, mobile && mobile !== cur!.mobile ? mobile : null]);
      return me(c.user!.id);
    }, { auth: true });

    r.post("/api/account/password", async (c) => {
      const v = new V(c.body); const current = v.str("current", { trim: false, optional: true }) ?? ""; const password = v.str("password", { trim: false, max: 128 }); v.done();
      const u = await db.one(`SELECT "passwordHash" FROM "User" WHERE id=$1`, [c.user!.id]);
      // Accounts created with Google have no password yet; they may set one without "current".
      if (u!.passwordHash && !(await verifyPassword(current, u!.passwordHash))) throw bad("BAD_PASSWORD", "Current password is incorrect.");
      checkPasswordStrength(password);
      await db.query(`UPDATE "User" SET "passwordHash"=$2 WHERE id=$1`, [c.user!.id, await hashPassword(password)]);
      await db.query(`UPDATE "UserSession" SET "revokedAt"=now() WHERE "userId"=$1 AND id<>$2 AND "revokedAt" IS NULL`, [c.user!.id, c.user!.sessionId]);
      return { ok: true };
    }, { auth: true, rate: ["pwchange", 5] });

    // ── consents (DPDP): latest record per purpose wins; history is kept
    r.get("/api/account/consents", async (c) => db.query(`SELECT DISTINCT ON (purpose) purpose, granted, "createdAt" FROM "ConsentRecord" WHERE "userId"=$1 ORDER BY purpose, "createdAt" DESC`, [c.user!.id]), { auth: true });
    r.put("/api/account/consents", async (c) => {
      const allowed = ["ASTROLOGY_PROCESSING", "MATRIMONY_PROFILE_VISIBILITY", "SENSITIVE_FIELDS_DISPLAY", "AI_ANALYSIS", "MARKETING"];
      for (const [purpose, granted] of Object.entries(c.body ?? {})) {
        if (!allowed.includes(purpose) || typeof granted !== "boolean") throw bad("VALIDATION", "Invalid consent.");
        await db.query(`INSERT INTO "ConsentRecord"("userId",purpose,granted,"noticeVersion",language,ip) VALUES ($1,$2,$3,'2026-11',$4,$5)`, [c.user!.id, purpose, granted, c.user!.preferredLanguage, c.ip]);
        if (purpose === "MATRIMONY_PROFILE_VISIBILITY" && !granted) await db.query(`UPDATE "MatrimonyProfile" SET "profileVisibility"='ONLY_ME' WHERE "userId"=$1`, [c.user!.id]);
        if (purpose === "SENSITIVE_FIELDS_DISPLAY" && !granted) await db.query(`UPDATE "MatrimonyProfile" SET "showSensitive"=false WHERE "userId"=$1`, [c.user!.id]);
      }
      return db.query(`SELECT DISTINCT ON (purpose) purpose, granted, "createdAt" FROM "ConsentRecord" WHERE "userId"=$1 ORDER BY purpose, "createdAt" DESC`, [c.user!.id]);
    }, { auth: true });

    // ── account deletion: confirmed with the password (or the word DELETE for Google-only accounts);
    //    profile hidden now, personal data purged after 30 days
    r.post("/api/account/delete", async (c) => {
      const v = new V(c.body); const password = v.str("password", { trim: false, optional: true, max: 128 }); const confirm = v.str("confirm", { optional: true, max: 20 }); v.done();
      const u = await db.one(`SELECT "passwordHash" FROM "User" WHERE id=$1`, [c.user!.id]);
      if (u!.passwordHash) { if (!password || !(await verifyPassword(password, u!.passwordHash))) throw bad("BAD_PASSWORD", "Password is incorrect."); }
      else if (confirm !== "DELETE") throw bad("CONFIRM_REQUIRED", "Type DELETE to confirm.");
      await db.tx(async (t) => {
        await t.query(`UPDATE "User" SET status='DELETION_REQUESTED', "deletionRequestedAt"=now() WHERE id=$1`, [c.user!.id]);
        await t.query(`UPDATE "MatrimonyProfile" SET "deletedAt"=now(), "profileVisibility"='ONLY_ME' WHERE "userId"=$1`, [c.user!.id]);
        await t.query(`UPDATE "UserSubscription" SET "autoRenew"=false WHERE "userId"=$1`, [c.user!.id]);
        await t.query(`UPDATE "UserSession" SET "revokedAt"=now() WHERE "userId"=$1`, [c.user!.id]);
      });
      c.setCookie("sid", "", { maxAge: 0 });
      return { ok: true, purgeAfterDays: 30 };
    }, { auth: true, rate: ["delete", 5] });
  }

  /** Daily job: remove personal data 30 days after an account deletion request. Financial and append-only audit records are retained. */
  async function purgeDeleted() {
    const rows = await db.query(`SELECT id, email, mobile FROM "User" WHERE status='DELETION_REQUESTED' AND "deletionRequestedAt" < now() - interval '30 days'`);

    for (const { id, email, mobile } of rows) {
      // Collect private files before database rows are removed.
      const files = await db.query(
        `SELECT ph."storageKey"
           FROM "ProfilePhoto" ph
           JOIN "MatrimonyProfile" p ON p.id=ph."profileId"
          WHERE p."userId"=$1
         UNION ALL
         SELECT "storageKey" FROM "HoroscopeReport" WHERE "userId"=$1`,
        [id]
      );

      const targets = [email, mobile].filter((x): x is string => !!x);

      await db.tx(async (t) => {
        // Remove messages and activity linked to the Matrimony profile.
        await t.query(
          `DELETE FROM "MemberMessage"
            WHERE "senderProfileId" IN (SELECT id FROM "MatrimonyProfile" WHERE "userId"=$1)
               OR "interestId" IN (
                    SELECT i.id FROM "ProfileInterest" i
                    JOIN "MatrimonyProfile" p ON p.id=i."senderId" OR p.id=i."receiverId"
                    WHERE p."userId"=$1
               )`,
          [id]
        );
        await t.query(
          `DELETE FROM "ProfileView"
            WHERE "viewerId"=$1
               OR "profileId" IN (SELECT id FROM "MatrimonyProfile" WHERE "userId"=$1)`,
          [id]
        );
        await t.query(`DELETE FROM "UserReport" WHERE "reporterId"=$1`, [id]);

        // Profile deletion cascades its database relationships and photos.
        await t.query(`DELETE FROM "MatrimonyProfile" WHERE "userId"=$1`, [id]);

        // Remove reports and other account-linked personal data.
        await t.query(`DELETE FROM "HoroscopeReport" WHERE "userId"=$1`, [id]);
        await t.query(`DELETE FROM "HoroscopePrediction" WHERE "userId"=$1`, [id]);
        await t.query(`DELETE FROM "AiAnalysis" WHERE "userId"=$1`, [id]);

        for (const tbl of [
          "AuthToken",
          "UserBirthDetails",
          "HoroscopeProfile",
          "Notification",
          "NotificationPreference",
          "PushToken",
          "WebPushSubscription",
          "UserSession",
          "ShortlistedProfile"
        ]) {
          await t.query(`DELETE FROM "${tbl}" WHERE "userId"=$1`, [id]);
        }

        await t.query(
          `DELETE FROM "UserBlock" WHERE "blockerId"=$1 OR "blockedId"=$1`,
          [id]
        );
        await t.query(`DELETE FROM "UserRole" WHERE "userId"=$1`, [id]);

        // OTP records are keyed by email/mobile rather than user ID.
        if (targets.length) {
          await t.query(
            `DELETE FROM "OtpVerification" WHERE target = ANY($1::text[])`,
            [targets]
          );
        }

        // Retain analysis rows referenced by payment records, but clear their personal content.
        await t.query(
          `UPDATE "HoroscopeAnalysis"
              SET bride='{}'::jsonb,
                  groom='{}'::jsonb,
                  result=NULL,
                  explanation=NULL,
                  errorCode=NULL
            WHERE "userId"=$1`,
          [id]
        );

        // Keep aggregate usage records without retaining the account link.
        await t.query(`UPDATE "AiUsage" SET "userId"=NULL WHERE "userId"=$1`, [id]);

        // Retain financial records; ensure renewal remains disabled.
        await t.query(
          `UPDATE "UserSubscription" SET "autoRenew"=false WHERE "userId"=$1`,
          [id]
        );

        // Keep the User row so financial and append-only audit references remain valid.
        await t.query(
          `UPDATE "User"
              SET status='DELETED',
                  "deletedAt"=now(),
                  "fullName"='Deleted user',
                  email=NULL,
                  mobile='+0' || substr(md5(id::text),1,12),
                  "googleSub"=NULL,
                  "avatarUrl"=NULL,
                  "passwordHash"=NULL,
                  "totpSecretEnc"=NULL
            WHERE id=$1`,
          [id]
        );
      });

      // Remove physical files after the database transaction succeeds.
      for (const file of files) {
        await deleteFile(file.storageKey);
      }
    }

    return rows.length;
  }

  return { routes, loadSession, me, purgeDeleted };
}
