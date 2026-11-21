// Web Push for the installable PWA: payload encryption (RFC 8291, aes128gcm) and VAPID (RFC 8292),
// implemented with node:crypto. Generate keys once with: node apps/server/src/webpush.ts --keys
import { createCipheriv, createECDH, createPrivateKey, createSign, generateKeyPairSync, hkdfSync, randomBytes } from "node:crypto";
import { config } from "./config.ts";

const b64u = (b: Buffer) => b.toString("base64url");
const fromB64u = (s: string) => Buffer.from(s, "base64url");
const hkdf = (salt: Buffer, ikm: Buffer, info: Buffer, len: number) => Buffer.from(hkdfSync("sha256", ikm, salt, info, len));

export function encryptPayload(sub: { p256dh: string; auth: string }, plaintext: Buffer, asKeys?: { priv: Buffer; salt: Buffer }) {
  const uaPublic = fromB64u(sub.p256dh), authSecret = fromB64u(sub.auth);
  const ecdh = createECDH("prime256v1");
  if (asKeys) ecdh.setPrivateKey(asKeys.priv); else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const secret = ecdh.computeSecret(uaPublic);
  const ikm = hkdf(authSecret, secret, Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]), 32);
  const salt = asKeys?.salt ?? randomBytes(16);
  const cek = hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);
  const c = createCipheriv("aes-128-gcm", cek, nonce);
  const body = Buffer.concat([c.update(Buffer.concat([plaintext, Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, body]);
}

export function vapidAuthHeader(endpoint: string, now = Date.now()): string {
  const { publicKey, privateKey, subject } = config.vapid;
  const pub = fromB64u(publicKey);
  const key = createPrivateKey({ key: { kty: "EC", crv: "P-256", d: privateKey, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) }, format: "jwk" });
  const header = b64u(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u(Buffer.from(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const sig = createSign("SHA256").update(`${header}.${claims}`).sign({ key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${header}.${claims}.${b64u(sig)}, k=${publicKey}`;
}

/** Returns the push service HTTP status (201 = queued; 404/410 = subscription gone). */
export async function sendWebPush(sub: { endpoint: string; p256dh: string; auth: string }, payload: string): Promise<number> {
  if (!config.vapid.publicKey || !config.vapid.privateKey) return 0; // push not configured
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: { "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "normal", Authorization: vapidAuthHeader(sub.endpoint) },
    body: encryptPayload(sub, Buffer.from(payload)),
    signal: AbortSignal.timeout(10_000),
  });
  return res.status;
}

export function generateVapidKeys() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = privateKey.export({ format: "jwk" }) as { d: string };
  const pj = publicKey.export({ format: "jwk" }) as { x: string; y: string };
  return { publicKey: b64u(Buffer.concat([Buffer.from([4]), fromB64u(pj.x), fromB64u(pj.y)])), privateKey: jwk.d };
}

if (process.argv.includes("--keys")) {
  const k = generateVapidKeys();
  console.log(`VAPID_PUBLIC_KEY=${k.publicKey}\nVAPID_PRIVATE_KEY=${k.privateKey}`);
}
