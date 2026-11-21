import http from "node:http";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import { config } from "./config.ts";
import { PgError } from "./db/pg.ts";

export class HttpError extends Error {
  status: number; code: string; details?: unknown;
  constructor(status: number, code: string, message?: string, details?: unknown) {
    super(message ?? code); this.status = status; this.code = code; this.details = details;
  }
}
export const bad = (code: string, message?: string, details?: unknown) => new HttpError(400, code, message, details);
export const notFound = (what = "Not found") => new HttpError(404, "NOT_FOUND", what);
export const forbidden = (code = "FORBIDDEN", message = "Not allowed") => new HttpError(403, code, message);

const STAFF_ROLES: Role[] = ["ADMIN", "SUPPORT", "FINANCE", "MODERATOR"];
/** Astrologer (and not also staff): may use only these signed-in APIs. */
export const isAstrologerOnly = (roles: Role[]) => roles.includes("ASTROLOGER") && !roles.some((r) => STAFF_ROLES.includes(r));
const ASTROLOGER_ALLOWED = ["/api/auth/", "/api/account", "/api/astrologer/", "/api/astrologers/apply", "/api/notifications", "/api/push/", "/api/support/", "/api/media/", "/api/me/", "/api/tts"];
export type Role = "USER" | "SUPPORT" | "MODERATOR" | "FINANCE" | "ADMIN" | "ASTROLOGER";
export interface SessionUser { id: string; fullName: string; email: string | null; mobile: string | null; status: string; preferredLanguage: string; roles: Role[]; sessionId: string }

export interface Ctx {
  req: http.IncomingMessage; res: http.ServerResponse;
  method: string; path: string; params: Record<string, string>; query: URLSearchParams;
  ip: string; user: SessionUser | null; body: any; rawBody: Buffer | null;
  setCookie(name: string, value: string, opts?: { maxAge?: number; httpOnly?: boolean }): void;
  cookies: Record<string, string>;
}
type Handler = (c: Ctx) => Promise<unknown> | unknown;
interface RouteOpts { auth?: boolean; roles?: Role[]; raw?: boolean; maxBody?: number; csrf?: boolean; rate?: [bucket: string, perMinute: number] }
interface Route { method: string; path: string; re: RegExp; keys: string[]; handler: Handler; opts: RouteOpts }

export class Router {
  routes: Route[] = [];
  add(method: string, path: string, handler: Handler, opts: RouteOpts = {}) {
    const keys: string[] = [];
    const re = new RegExp("^" + path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return "([^/]+)"; }) + "/?$");
    this.routes.push({ method, path, re, keys, handler, opts });
  }
  get(p: string, h: Handler, o?: RouteOpts) { this.add("GET", p, h, o); }
  post(p: string, h: Handler, o?: RouteOpts) { this.add("POST", p, h, o); }
  put(p: string, h: Handler, o?: RouteOpts) { this.add("PUT", p, h, o); }
  patch(p: string, h: Handler, o?: RouteOpts) { this.add("PATCH", p, h, o); }
  del(p: string, h: Handler, o?: RouteOpts) { this.add("DELETE", p, h, o); }
}

// ───── rate limiting (in-memory token buckets; use Redis when running >1 instance) ─────
const buckets = new Map<string, { tokens: number; at: number }>();
export function rateLimit(key: string, perMinute: number) {
  const now = Date.now(); const b = buckets.get(key) ?? { tokens: perMinute, at: now };
  b.tokens = Math.min(perMinute, b.tokens + ((now - b.at) / 60_000) * perMinute); b.at = now;
  if (b.tokens < 1) { buckets.set(key, b); throw new HttpError(429, "RATE_LIMITED", "Too many requests. Please wait a moment."); }
  b.tokens -= 1; buckets.set(key, b);
}
setInterval(() => { const cut = Date.now() - 600_000; for (const [k, v] of buckets) if (v.at < cut) buckets.delete(k); }, 300_000).unref();

// ───── security headers ─────
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://checkout.razorpay.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.razorpay.com",
  "font-src 'self' data:",
  "connect-src 'self' https://*.razorpay.com https://lumberjack.razorpay.com",
  "frame-src https://api.razorpay.com https://checkout.razorpay.com",
  "media-src 'self' blob:",
  "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
].join("; ");
function securityHeaders(res: http.ServerResponse) {
  res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(self), geolocation=(self), payment=(self)"); // microphone: voice notes and voice commands
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  if (config.isProd) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
}

function parseCookies(h: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (h ?? "").split(";")) { const i = part.indexOf("="); if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); }
  return out;
}

async function readBody(req: http.IncomingMessage, max: number): Promise<Buffer> {
  const chunks: Buffer[] = []; let size = 0;
  for await (const c of req) { size += (c as Buffer).length; if (size > max) throw new HttpError(413, "TOO_LARGE", "Request body too large"); chunks.push(c as Buffer); }
  return Buffer.concat(chunks);
}

export const sha256 = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
export const safeEq = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".woff": "font/woff", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml" };

export function createServer(router: Router, deps: { loadSession: (token: string) => Promise<SessionUser | null>; webRoot: string; log: (o: object) => void }) {
  const webRoot = resolve(deps.webRoot);
  return http.createServer(async (req, res) => {
    const started = Date.now();
    securityHeaders(res);
    const url = new URL(req.url ?? "/", "http://x");
    const method = req.method ?? "GET";
    const ip = (config.trustProxy ? String(req.headers["x-forwarded-for"] ?? "").split(",")[0]!.trim() : "") || req.socket.remoteAddress || "unknown";
    const cookies = parseCookies(req.headers.cookie);
    const setCookies: string[] = [];
    const ctx: Ctx = {
      req, res, method, path: url.pathname, params: {}, query: url.searchParams, ip, user: null, body: {}, rawBody: null, cookies,
      setCookie(name, value, o = {}) {
        setCookies.push(`${name}=${encodeURIComponent(value)}; Path=/; SameSite=Lax${o.httpOnly === false ? "" : "; HttpOnly"}${config.isProd ? "; Secure" : ""}${o.maxAge !== undefined ? `; Max-Age=${o.maxAge}` : ""}`);
        res.setHeader("Set-Cookie", setCookies);
      },
    };
    try {
      // CSRF token cookie (double-submit) for every visitor
      if (!cookies.csrf) { const t = randomBytes(24).toString("base64url"); cookies.csrf = t; ctx.setCookie("csrf", t, { httpOnly: false, maxAge: 60 * 60 * 24 * 30 }); }
      if (url.pathname === "/.well-known/assetlinks.json") return assetLinks(res);
      if (!url.pathname.startsWith("/api/")) return serveStatic(ctx, webRoot);

      const route = router.routes.find((r) => r.method === method && r.re.test(url.pathname));
      if (!route) {
        const any = router.routes.some((r) => r.re.test(url.pathname));
        throw new HttpError(any ? 405 : 404, any ? "METHOD_NOT_ALLOWED" : "NOT_FOUND");
      }
      const m = route.re.exec(url.pathname)!;
      route.keys.forEach((k, i) => (ctx.params[k] = decodeURIComponent(m[i + 1]!)));
      rateLimit(`ip:${ip}`, 300);
      if (route.opts.rate) rateLimit(`${route.opts.rate[0]}:${ip}`, route.opts.rate[1]);

      if (cookies.sid) ctx.user = await deps.loadSession(cookies.sid);
      if ((route.opts.auth || route.opts.roles) && !ctx.user) throw new HttpError(401, "UNAUTHENTICATED", "Please log in.");
      if (ctx.user && ctx.user.status === "SUSPENDED" && !url.pathname.startsWith("/api/auth/")) throw forbidden("ACCOUNT_SUSPENDED", "Your account is suspended. Contact support.");
      if (route.opts.roles && !route.opts.roles.some((r) => ctx.user!.roles.includes(r))) throw forbidden();
      // An approved astrologer account is limited to the astrologer desk (no member features, no search).
      if (ctx.user && (route.opts.auth || route.opts.roles) && isAstrologerOnly(ctx.user.roles) && !ASTROLOGER_ALLOWED.some((p) => url.pathname.startsWith(p)))
        throw forbidden("ASTROLOGER_ACCOUNT", "Astrologer accounts can only use the astrologer desk.");

      // CSRF: state-changing requests must echo the csrf cookie in a header (webhooks excluded)
      if (method !== "GET" && route.opts.csrf !== false) {
        const h = String(req.headers["x-csrf-token"] ?? "");
        if (!h || !safeEq(h, cookies.csrf)) throw forbidden("CSRF", "Security check failed. Refresh the page and try again.");
      }
      if (method !== "GET" && method !== "DELETE") {
        const raw = await readBody(req, route.opts.maxBody ?? 1_000_000);
        if (route.opts.raw) ctx.rawBody = raw;
        else if (raw.length) {
          if (!String(req.headers["content-type"] ?? "").includes("application/json")) throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
          try { ctx.body = JSON.parse(raw.toString("utf8")); } catch { throw bad("INVALID_JSON"); }
        }
      }
      const out = await route.handler(ctx);
      if (!res.headersSent && !res.writableEnded) {
        if (out === undefined) { res.statusCode = res.statusCode === 200 ? 204 : res.statusCode; res.end(); }
        else { res.setHeader("Content-Type", "application/json; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify(out)); }
      }
    } catch (e: any) {
      let err = e instanceof HttpError ? e : null;
      if (!err && e instanceof PgError) {
        if (e.code === "23505") err = new HttpError(409, "CONFLICT", "This already exists.", { constraint: e.constraint });
        else if (e.code === "23514" || e.code === "22P02" || e.code === "22007" || e.code === "22008") err = bad("INVALID_VALUE", "Some values are invalid.", config.isProd ? { constraint: e.constraint } : { constraint: e.constraint, debug: e.message });
      }
      if (!err) { deps.log({ level: "error", msg: e?.message, stack: e?.stack, path: url.pathname }); err = new HttpError(500, "INTERNAL", "Something went wrong. Please try again."); }
      if (!res.headersSent) {
        res.statusCode = err.status;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify({ error: { code: err.code, message: err.message, details: err.details } }));
      } else res.end();
    } finally {
      if (url.pathname.startsWith("/api/")) deps.log({ level: "info", method, path: url.pathname, status: res.statusCode, ms: Date.now() - started, user: ctx.user?.id });
    }
  });
}

/** Digital Asset Links: proves to Android that the Play Store app (Trusted Web Activity) and this site belong together. */
function assetLinks(res: http.ServerResponse) {
  const fps = config.android.sha256.split(",").map((s) => s.trim()).filter(Boolean);
  res.setHeader("Content-Type", "application/json"); res.setHeader("Cache-Control", "public, max-age=3600");
  res.end(JSON.stringify(config.android.packageName && fps.length ? [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: config.android.packageName, sha256_cert_fingerprints: fps } }] : []));
}

function serveStatic(ctx: Ctx, root: string) {
  const { res } = ctx;
  let p = normalize(decodeURIComponent(ctx.path)).replace(/^(\.\.[/\\])+/, "");
  let file = join(root, p);
  if (!file.startsWith(root)) throw notFound();
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(root, "index.html"); // SPA fallback
  if (!existsSync(file)) { res.statusCode = 404; res.end("Web app not built. Run: npm run build:web"); return; }
  const ext = extname(file);
  res.setHeader("Content-Type", MIME[ext] ?? "application/octet-stream");
  res.setHeader("Cache-Control", /\/assets\//.test(file) ? "public, max-age=31536000, immutable" : ext === ".html" || file.endsWith("sw.js") ? "no-cache" : "public, max-age=3600");
  createReadStream(file).pipe(res);
}
