// One-time local setup: writes a development .env with fresh random secrets (if none exists),
// creates the database if it is missing, then runs migrations + seed data.
// Usage: npm run setup            (uses postgresql://postgres:postgres@localhost:5432/saptara)
//        DATABASE_URL=postgresql://user:pass@host:5432/dbname npm run setup
import { existsSync, writeFileSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";

const rnd = () => randomBytes(36).toString("base64url");
if (!existsSync(".env")) {
  const url = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/saptara";
  const tpl = readFileSync(".env.example", "utf8")
    .replace(/^NODE_ENV=.*$/m, "NODE_ENV=development")
    .replace(/^APP_URL=.*$/m, "APP_URL=http://localhost:4000")
    .replace(/^TRUST_PROXY=.*$/m, "TRUST_PROXY=false")
    .replace(/^DATABASE_URL=.*$/m, `DATABASE_URL=${url}`)
    .replace(/^SESSION_SECRET=.*$/m, `SESSION_SECRET=${rnd()}`)
    .replace(/^TOKEN_HMAC_SECRET=.*$/m, `TOKEN_HMAC_SECRET=${rnd()}`)
    .replace(/^EMAIL_PROVIDER=.*$/m, "EMAIL_PROVIDER=console          # e-mails are printed in this terminal")
    .replace(/^STORAGE_DIR=.*$/m, "STORAGE_DIR=./storage");
  writeFileSync(".env", tpl);
  console.log("✓ wrote .env for local development (edit it to add Razorpay test keys and Google sign-in)");
} else console.log("• .env already exists, keeping it");

// Create the database if it does not exist yet.
const env = Object.fromEntries(readFileSync(".env", "utf8").split("\n").map((l) => /^([A-Z0-9_]+)=(.*?)\s*(#.*)?$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2].replace(/^"(.*)"$/, "$1")]));
const dbUrl = new URL(process.env.DATABASE_URL ?? env.DATABASE_URL);
const dbName = dbUrl.pathname.slice(1);
const adminUrl = new URL(dbUrl); adminUrl.pathname = "/postgres";
const { createPool } = await import("../apps/server/src/db/pg.ts");
try {
  const admin = createPool(adminUrl.toString(), 1);
  const exists = await admin.one(`SELECT 1 AS ok FROM pg_database WHERE datname=$1`, [dbName]);
  if (!exists) { await admin.query(`CREATE DATABASE "${dbName.replace(/"/g, "")}"`); console.log(`✓ created database ${dbName}`); }
  await admin.end();
} catch (e) {
  console.error(`✗ Could not reach PostgreSQL at ${dbUrl.host}: ${e.message}\n  Install PostgreSQL 16 (or use a free cloud database) and put its address in DATABASE_URL in .env.`);
  process.exit(1);
}
execFileSync(process.execPath, ["scripts/migrate.ts"], { stdio: "inherit" });
console.log("\n✓ Ready. Next:\n  npm run admin:create -- --name \"Your Name\" --email you@example.com --password 'a-long-password'\n  npm run build:web && npm start     → http://localhost:4000");
