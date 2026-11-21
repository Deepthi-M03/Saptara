import { test } from "node:test";
import assert from "node:assert/strict";
import { createECDH, createDecipheriv, hkdfSync, randomBytes, createPublicKey, createVerify } from "node:crypto";

process.env.VAPID_SUBJECT = "mailto:test@example.com";
const { encryptPayload, generateVapidKeys, vapidAuthHeader } = await import("../src/webpush.ts");
const { config } = await import("../src/config.ts");

test("web push payload (RFC 8291 aes128gcm) decrypts with the subscriber's keys", () => {
  const ua = createECDH("prime256v1"); ua.generateKeys(); const auth = randomBytes(16);
  const sub = { p256dh: ua.getPublicKey().toString("base64url"), auth: auth.toString("base64url") };
  const msg = JSON.stringify({ title: "புதிய விருப்பம்", body: "Saptara" });
  const body = encryptPayload(sub, Buffer.from(msg));
  // receiver side (what the browser does)
  const salt = body.subarray(0, 16), idlen = body[20]!, asPublic = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  assert.equal(body.readUInt32BE(16), 4096);
  const secret = ua.computeSecret(asPublic);
  const ikm = Buffer.from(hkdfSync("sha256", secret, auth, Buffer.concat([Buffer.from("WebPush: info\0"), ua.getPublicKey(), asPublic]), 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const d = createDecipheriv("aes-128-gcm", cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  assert.equal(plain[plain.length - 1], 2, "last-record padding delimiter");
  assert.equal(plain.subarray(0, -1).toString(), msg);
});

test("VAPID JWT is ES256-signed for the push service origin", () => {
  const k = generateVapidKeys(); config.vapid.publicKey = k.publicKey; config.vapid.privateKey = k.privateKey;
  const h = vapidAuthHeader("https://fcm.googleapis.com/fcm/send/abc", 1_800_000_000_000);
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h)!;
  const claims = JSON.parse(Buffer.from(m[2]!, "base64url").toString());
  assert.equal(claims.aud, "https://fcm.googleapis.com"); assert.equal(claims.sub, "mailto:test@example.com");
  const pub = Buffer.from(m[4]!, "base64url");
  const key = createPublicKey({ key: { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") }, format: "jwk" });
  assert.ok(createVerify("SHA256").update(`${m[1]}.${m[2]}`).verify({ key, dsaEncoding: "ieee-p1363" }, Buffer.from(m[3]!, "base64url")));
});
