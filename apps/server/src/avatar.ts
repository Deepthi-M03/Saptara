// Optional account photo ("My profile"): visible to the member and to staff only (not part of the
// matrimony profile, whose photos are moderated separately). Re-encoded to strip EXIF/GPS.
import type { Db } from "./db/pg.ts";
import { Router, HttpError, bad, forbidden, notFound } from "./http.ts";
import { saveFile, readFile, deleteFile, signedUrl, checkSigned } from "./storage.ts";

export function isImage(buf: Buffer) {
  const magic = buf.subarray(0, 12).toString("hex");
  return magic.startsWith("ffd8ff") || magic.startsWith("89504e47") || (magic.startsWith("52494646") && buf.subarray(8, 12).toString() === "WEBP");
}
export async function squareJpeg(buf: Buffer, size: number): Promise<Buffer> {
  let sharp: any;
  try { sharp = (await import("sharp")).default; } catch { throw new HttpError(503, "IMAGE_PROCESSING_UNAVAILABLE", "Photo uploads are temporarily unavailable."); }
  try { return await sharp(buf, { limitInputPixels: 40_000_000 }).rotate().resize(size, size, { fit: "cover", position: "attention" }).jpeg({ quality: 82, mozjpeg: true }).toBuffer(); }
  catch { throw bad("BAD_IMAGE", "This image could not be read."); }
}

export function makeAvatar(db: Db) {
  function routes(r: Router) {
    r.post("/api/me/photo", async (c) => {
      const buf = c.rawBody!;
      if (!isImage(buf)) throw bad("BAD_IMAGE", "Upload a JPEG, PNG or WebP image.");
      const out = await squareJpeg(buf, 480);
      const old = await db.one(`SELECT "photoKey" FROM "User" WHERE id=$1`, [c.user!.id]);
      const key = `avatars/${c.user!.id}-${Date.now()}.jpg`;
      await saveFile(key, out);
      await db.query(`UPDATE "User" SET "photoKey"=$2 WHERE id=$1`, [c.user!.id, key]);
      if (old?.photoKey) await deleteFile(old.photoKey);
      return { url: signedUrl("/api/media/avatars", c.user!.id, 86_400) };
    }, { auth: true, raw: true, maxBody: 8_000_000, rate: ["photo", 10] });
    r.del("/api/me/photo", async (c) => {
      const old = await db.one(`SELECT "photoKey" FROM "User" WHERE id=$1`, [c.user!.id]);
      await db.query(`UPDATE "User" SET "photoKey"=NULL WHERE id=$1`, [c.user!.id]);
      if (old?.photoKey) await deleteFile(old.photoKey);
      return { ok: true };
    }, { auth: true });
    r.get("/api/media/avatars/:id", async (c) => {
      if (!checkSigned("/api/media/avatars", c.params.id, c.query.get("exp"), c.query.get("sig"))) throw forbidden("LINK_EXPIRED", "This image link has expired.");
      const u = await db.one(`SELECT "photoKey" FROM "User" WHERE id=$1 AND "deletedAt" IS NULL`, [c.params.id]);
      const data = u?.photoKey ? await readFile(u.photoKey) : null;
      if (!data) throw notFound();
      c.res.setHeader("Content-Type", "image/jpeg"); c.res.setHeader("Cache-Control", "private, max-age=3600"); c.res.end(data);
    });
  }
  return { routes };
}
