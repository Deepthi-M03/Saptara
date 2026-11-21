// "Sign in with Google" using the standard OAuth 2.0 authorization-code flow with PKCE.
// No Google script runs in the page: the browser is redirected to Google, Google redirects back
// to /api/auth/google/callback, and the server exchanges the code and verifies the ID token
// (RS256 signature against Google's published keys, issuer, audience, expiry and nonce).
import { createHash, createHmac, createPublicKey, createVerify, randomBytes, timingSafeEqual, type KeyObject } from "node:crypto";
import { config } from "./config.ts";

export const googleConfigured = () => !!(config.google.clientId && config.google.clientSecret);
export const googleRedirectUri = () => `${config.appUrl.replace(/\/$/, "")}/api/auth/google/callback`;

const b64u = (b: Buffer) => b.toString("base64url");
const sign = (s: string) => createHmac("sha256", config.sessionSecret).update("google-oauth|" + s).digest("base64url");

export interface OAuthState { state: string; nonce: string; verifier: string; next: string; at: number }

/** Build the Google consent URL and the signed, short-lived state cookie value. */
export function startGoogle(next: string): { url: string; cookie: string } {
  const st: OAuthState = { state: b64u(randomBytes(18)), nonce: b64u(randomBytes(18)), verifier: b64u(randomBytes(48)), next, at: Date.now() };
  const challenge = b64u(createHash("sha256").update(st.verifier).digest());
  const p = new URLSearchParams({
    client_id: config.google.clientId, redirect_uri: googleRedirectUri(), response_type: "code", scope: "openid email profile",
    state: st.state, nonce: st.nonce, code_challenge: challenge, code_challenge_method: "S256", prompt: "select_account",
  });
  const payload = b64u(Buffer.from(JSON.stringify(st)));
  return { url: `${config.google.authUrl}?${p}`, cookie: `${payload}.${sign(payload)}` };
}

export function readState(cookie: string | undefined, state: string | null): OAuthState {
  if (!cookie || !state) throw new Error("STATE_MISSING");
  const [payload, mac] = cookie.split(".");
  const want = sign(payload ?? "");
  if (!payload || !mac || mac.length !== want.length || !timingSafeEqual(Buffer.from(mac), Buffer.from(want))) throw new Error("STATE_INVALID");
  const st = JSON.parse(Buffer.from(payload, "base64url").toString()) as OAuthState;
  if (st.state !== state) throw new Error("STATE_MISMATCH");
  if (Date.now() - st.at > 10 * 60_000) throw new Error("STATE_EXPIRED");
  return st;
}

// ── Google's signing keys, cached according to Cache-Control
let jwks: { keys: Map<string, KeyObject>; until: number } | null = null;
async function key(kid: string): Promise<KeyObject> {
  if (!jwks || jwks.until < Date.now() || !jwks.keys.has(kid)) {
    const r = await fetch(config.google.jwksUrl);
    if (!r.ok) throw new Error("JWKS_FETCH_FAILED");
    const body = await r.json() as { keys: any[] };
    const maxAge = Number(/max-age=(\d+)/.exec(r.headers.get("cache-control") ?? "")?.[1] ?? 3600);
    jwks = { keys: new Map(body.keys.map((k) => [k.kid, createPublicKey({ key: k, format: "jwk" })])), until: Date.now() + maxAge * 1000 };
  }
  const k = jwks.keys.get(kid);
  if (!k) throw new Error("UNKNOWN_KEY");
  return k;
}
export const _resetJwksCache = () => { jwks = null; };

export interface GoogleProfile { sub: string; email: string; emailVerified: boolean; name: string; picture?: string }

export async function verifyIdToken(idToken: string, nonce: string): Promise<GoogleProfile> {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("TOKEN_MALFORMED");
  const [h, p, s] = parts as [string, string, string];
  const header = JSON.parse(Buffer.from(h, "base64url").toString());
  if (header.alg !== "RS256") throw new Error("TOKEN_ALG");
  const ok = createVerify("RSA-SHA256").update(`${h}.${p}`).verify(await key(header.kid), Buffer.from(s, "base64url"));
  if (!ok) throw new Error("TOKEN_SIGNATURE");
  const c = JSON.parse(Buffer.from(p, "base64url").toString());
  if (!config.google.issuers.includes(c.iss)) throw new Error("TOKEN_ISSUER");
  if (c.aud !== config.google.clientId) throw new Error("TOKEN_AUDIENCE");
  if (typeof c.exp !== "number" || c.exp * 1000 < Date.now() - 60_000) throw new Error("TOKEN_EXPIRED");
  if (c.nonce !== nonce) throw new Error("TOKEN_NONCE");
  if (!c.sub || !c.email) throw new Error("TOKEN_CLAIMS");
  return { sub: String(c.sub), email: String(c.email).toLowerCase(), emailVerified: c.email_verified === true || c.email_verified === "true", name: String(c.name ?? c.given_name ?? c.email.split("@")[0]).slice(0, 120), picture: c.picture };
}

/** Exchange the authorization code at Google's token endpoint and verify the returned ID token. */
export async function finishGoogle(code: string, st: OAuthState): Promise<GoogleProfile> {
  const r = await fetch(config.google.tokenUrl, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: config.google.clientId, client_secret: config.google.clientSecret, redirect_uri: googleRedirectUri(), grant_type: "authorization_code", code_verifier: st.verifier }),
  });
  const body = await r.json().catch(() => ({})) as any;
  if (!r.ok || !body.id_token) throw new Error("TOKEN_EXCHANGE_FAILED:" + (body.error ?? r.status));
  return verifyIdToken(body.id_token, st.nonce);
}
