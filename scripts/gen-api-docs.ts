// Writes docs/API.md from the live route table (so the docs cannot drift from the code).
import { writeFileSync } from "node:fs";
process.env.SESSION_SECRET ??= "x".repeat(40);
const { buildApp } = await import("../apps/server/src/main.ts");
const { router } = buildApp({ query: async () => [], one: async () => null, tx: async () => null, end: async () => {} } as any, { log: () => {} });
const groups = new Map<string, string[]>();
for (const r of router.routes) {
  const g = r.path.split("/")[2] ?? "";
  const access = r.opts.roles ? r.opts.roles.join(", ") : r.opts.auth ? "signed in" : "public";
  const notes = [r.opts.raw ? "raw body" : "", r.opts.csrf === false ? "no CSRF (signature-verified)" : "", r.opts.rate ? `rate ${r.opts.rate[1]}/min` : ""].filter(Boolean).join("; ");
  (groups.get(g) ?? groups.set(g, []).get(g)!).push(`| \`${r.method}\` | \`${r.path}\` | ${access} | ${notes} |`);
}
let md = `# Saptara REST API\n\nGenerated from the server's route table by \`node scripts/gen-api-docs.ts\`. ${router.routes.length} endpoints.\n\n` +
  "All endpoints are under `/api`. Requests and responses are JSON (`application/json`) unless noted. Authentication uses an HttpOnly `sid` session cookie (SameSite=Lax). " +
  "Every state-changing request must send the `csrf` cookie value in an `x-csrf-token` header. Errors look like `{ \"error\": { \"code\": \"…\", \"message\": \"…\", \"details\": {…} } }`. " +
  "Money is always integer paise. Status codes: 400 validation, 401 not signed in, 402 purchase/plan required, 403 forbidden/CSRF, 404, 409 conflict/already paid, 422 invalid birth details (never charged), 429 rate limited, 503 payments not configured.\n";
for (const [g, rows] of groups) md += `\n## ${g}\n\n| Method | Path | Access | Notes |\n|---|---|---|---|\n${rows.join("\n")}\n`;
writeFileSync(new URL("../docs/API.md", import.meta.url), md);
console.log(`docs/API.md: ${router.routes.length} endpoints`);
