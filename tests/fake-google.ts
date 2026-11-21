// A stand-in for Google's OAuth endpoints so "Sign in with Google" can be tested end to end:
// it checks client id/secret, redirect URI and PKCE exactly like Google, and signs ID tokens
// with its own RSA key published at /certs (JWKS).
import http from "node:http";
import { createHash, createSign, generateKeyPairSync, randomBytes } from "node:crypto";

export async function startFakeGoogle(opts: { clientId: string; clientSecret: string }) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = "test-key-1";
  const jwk = { ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" };
  const codes = new Map<string, { profile: any; nonce: string; challenge: string; redirectUri: string }>();
  let url = "";
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const idToken = (claims: object, overrides: object = {}) => {
    const h = b64({ alg: "RS256", kid, typ: "JWT" }), p = b64({ ...claims, ...overrides });
    const s = createSign("RSA-SHA256").update(`${h}.${p}`).sign(privateKey).toString("base64url");
    return `${h}.${p}.${s}`;
  };

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url!, url);
    const send = (status: number, body: object) => { res.writeHead(status, { "content-type": "application/json", "cache-control": "public, max-age=600" }); res.end(JSON.stringify(body)); };
    if (u.pathname === "/certs") return send(200, { keys: [jwk] });
    // Browser tests: the "account chooser" picks the default test account and redirects straight back.
    if (u.pathname === "/auth") { res.writeHead(302, { location: api.authorize(u.toString(), api.browserProfile) }); return res.end(); }
    if (u.pathname === "/token" && req.method === "POST") {
      let raw = ""; for await (const c of req) raw += c;
      const f = new URLSearchParams(raw);
      if (f.get("client_id") !== opts.clientId || f.get("client_secret") !== opts.clientSecret) return send(401, { error: "invalid_client" });
      const entry = codes.get(f.get("code") ?? "");
      if (!entry) return send(400, { error: "invalid_grant" });
      codes.delete(f.get("code")!);
      if (f.get("redirect_uri") !== entry.redirectUri) return send(400, { error: "redirect_uri_mismatch" });
      if (createHash("sha256").update(f.get("code_verifier") ?? "").digest("base64url") !== entry.challenge) return send(400, { error: "invalid_grant", error_description: "PKCE" });
      const now = Math.floor(Date.now() / 1000);
      return send(200, { access_token: "ya29.fake", token_type: "Bearer", expires_in: 3599, id_token: idToken({ iss: "https://accounts.google.com", aud: opts.clientId, iat: now, exp: now + 3600, nonce: entry.nonce, ...entry.profile }) });
    }
    send(404, { error: "not_found" });
  });
  await new Promise<void>((r) => server.listen(0, r));
  url = `http://localhost:${(server.address() as any).port}`;

  const api = {
    url, idToken,
    browserProfile: { sub: "g-browser-1", email: "priya.nair@gmail.com", name: "Priya Nair" } as { sub: string; email: string; name: string; email_verified?: boolean },
    /** Plays the user choosing a Google account on the consent screen; returns the callback URL Google would redirect to. */
    authorize(authUrl: string, profile: { sub: string; email: string; email_verified?: boolean; name: string }) {
      const a = new URL(authUrl);
      if (a.searchParams.get("client_id") !== opts.clientId) throw new Error("wrong client_id");
      const code = randomBytes(12).toString("hex");
      codes.set(code, { profile: { email_verified: true, ...profile }, nonce: a.searchParams.get("nonce")!, challenge: a.searchParams.get("code_challenge")!, redirectUri: a.searchParams.get("redirect_uri")! });
      return `${a.searchParams.get("redirect_uri")}?code=${code}&state=${a.searchParams.get("state")}`;
    },
    close: () => server.close(),
  };
  return api;
}
