// Creates (or promotes) an administrator. The admin logs in with this e-mail + password
// (or with "Continue with Google" using the same Gmail address).
// Usage: npm run admin:create -- --name "Asha J" --email you@gmail.com --password 'a-long-password'
//        npm run admin:create -- --email you@gmail.com            (promote an existing account)
import "../apps/server/src/config.ts"; // loads .env
import { createPool } from "../apps/server/src/db/pg.ts";
import { hashPassword } from "../apps/server/src/auth.ts";

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const name = arg("name"), email = arg("email")?.trim().toLowerCase(), password = arg("password");
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { console.error("Required: --email you@example.com  [--name \"Your Name\" --password '12+ characters']"); process.exit(1); }
if (password && password.length < 12) { console.error("Admin passwords must be at least 12 characters."); process.exit(1); }

const db = createPool(process.env.DATABASE_URL!, 1);
const existing = await db.one(`SELECT id FROM "User" WHERE email=$1 AND status<>'DELETED'`, [email]);
if (!existing && (!name || !password)) { console.error("No account with that e-mail yet: also pass --name and --password to create one."); process.exit(1); }
const hash = password ? await hashPassword(password) : null;
const u = existing
  ? await db.one(`UPDATE "User" SET "passwordHash"=coalesce($2,"passwordHash"), status='ACTIVE', "emailVerifiedAt"=coalesce("emailVerifiedAt", now()) WHERE id=$1 RETURNING id`, [existing.id, hash])
  : await db.one(`INSERT INTO "User"("fullName",email,"passwordHash",status,"emailVerifiedAt") VALUES ($1,$2,$3,'ACTIVE',now()) RETURNING id`, [name, email, hash]);
await db.query(`INSERT INTO "UserRole"("userId",role) VALUES ($1,'ADMIN') ON CONFLICT DO NOTHING`, [u!.id]);
if (!existing) await db.query(`INSERT INTO "ConsentRecord"("userId",purpose,granted,"noticeVersion",language) VALUES ($1,'TERMS_AND_PRIVACY',true,'2026-11','en')`, [u!.id]);
console.log(`Admin ready: ${email} (${u!.id})`);
await db.end();
