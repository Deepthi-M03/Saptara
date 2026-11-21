// Private file storage. Default: a local directory (use a persistent disk/volume in production).
// Keys are never served directly; access goes through authenticated routes or short-lived signed URLs.
import { mkdir, readFile as rf, writeFile, unlink } from "node:fs/promises";
import { createHmac } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { config } from "./config.ts";
import { safeEq } from "./http.ts";

const root = () => resolve(config.storageDir);
function path(key: string) {
  if (!/^[a-zA-Z0-9/_.-]+$/.test(key) || key.includes("..")) throw new Error("bad storage key");
  return join(root(), key);
}
export async function saveFile(key: string, data: Buffer) { const p = path(key); await mkdir(dirname(p), { recursive: true }); await writeFile(p, data, { mode: 0o600 }); }
export async function readFile(key: string): Promise<Buffer | null> { try { return await rf(path(key)); } catch { return null; } }
export async function deleteFile(key: string) { await unlink(path(key)).catch(() => {}); }

/** Signed, expiring URL for a stored file (e.g. a profile photo the viewer is allowed to see). */
export function signedUrl(route: string, id: string, ttlSec = 600): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const sig = createHmac("sha256", config.sessionSecret).update(`${route}|${id}|${exp}`).digest("base64url");
  return `${route}/${id}?exp=${exp}&sig=${sig}`;
}
export function checkSigned(route: string, id: string, exp: string | null, sig: string | null): boolean {
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  return safeEq(createHmac("sha256", config.sessionSecret).update(`${route}|${id}|${exp}`).digest("base64url"), sig);
}
