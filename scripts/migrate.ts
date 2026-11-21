// Applies prisma/migrations/*/migration.sql in order, each in its own transaction, recording
// what ran in "_saptara_migrations". Then (re)applies prisma/seed.sql (idempotent).
// Usage: DATABASE_URL=… node scripts/migrate.ts [--no-seed]
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import "../apps/server/src/config.ts"; // loads .env
import { createPool } from "../apps/server/src/db/pg.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export async function migrate(databaseUrl: string, { seed = true, log = console.log } = {}) {
  const db = createPool(databaseUrl, 1);
  try {
    await db.query(`CREATE TABLE IF NOT EXISTS "_saptara_migrations" (name text PRIMARY KEY, checksum text NOT NULL, "appliedAt" timestamptz NOT NULL DEFAULT now())`);
    const done = new Map((await db.query(`SELECT name, checksum FROM "_saptara_migrations"`)).map((r) => [r.name, r.checksum]));
    const dir = join(root, "prisma", "migrations");
    for (const name of readdirSync(dir).filter((d) => existsSync(join(dir, d, "migration.sql"))).sort()) {
      const sql = readFileSync(join(dir, name, "migration.sql"), "utf8");
      const sum = createHash("sha256").update(sql).digest("hex");
      if (done.has(name)) {
        if (done.get(name) !== sum) throw new Error(`migration ${name} was edited after being applied`);
        continue;
      }
      await db.tx(async (t) => {
        await simpleExec(t, sql);
        await t.query(`INSERT INTO "_saptara_migrations"(name, checksum) VALUES ($1,$2)`, [name, sum]);
      });
      log(`applied ${name}`);
    }
    if (seed) { await simpleExec(db, readFileSync(join(root, "prisma", "seed.sql"), "utf8")); log("seed applied"); }
  } finally { await db.end(); }
}

/** Extended protocol runs one statement at a time: split on ; outside quotes / $$ blocks. */
async function simpleExec(q: { query: (s: string) => Promise<unknown> }, sql: string) {
  for (const stmt of splitSql(sql)) await q.query(stmt);
}
export function splitSql(sql: string): string[] {
  const out: string[] = []; let cur = ""; let i = 0; let inS = false, inD = false, inDollar = false;
  while (i < sql.length) {
    const c = sql[i]!, n2 = sql.slice(i, i + 2);
    if (!inS && !inD && !inDollar && n2 === "--") { const e = sql.indexOf("\n", i); i = e < 0 ? sql.length : e; continue; }
    if (!inS && !inD && n2 === "$$") { inDollar = !inDollar; cur += n2; i += 2; continue; }
    if (!inDollar && !inD && c === "'") inS = !inS;
    else if (!inDollar && !inS && c === '"') inD = !inD;
    if (c === ";" && !inS && !inD && !inDollar) { if (cur.trim()) out.push(cur.trim()); cur = ""; i++; continue; }
    cur += c; i++;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const url = process.env.DATABASE_URL;
  if (!url) { console.error("DATABASE_URL is required"); process.exit(1); }
  migrate(url, { seed: !process.argv.includes("--no-seed") }).then(() => console.log("database up to date"), (e) => { console.error(e); process.exit(1); });
}
