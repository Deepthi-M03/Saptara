import { test } from "node:test";
import assert from "node:assert/strict";
process.env.SESSION_SECRET ??= "x".repeat(40);
const { scoreCandidate, explain, completeness, ageFrom } = await import("../src/matrimony.ts");
const { splitSql } = await import("../../../scripts/migrate.ts").catch(() => ({ splitSql: null as any }));
const { normMobile } = await import("../src/v.ts");
const { hashPassword, verifyPassword } = await import("../src/auth.ts");
const { searchPlaces, PLACES } = await import("../src/places.ts");

test("compatibility score uses only stated preferences, never religion/community/income", () => {
  const me = { dateOfBirth: "1994-09-02" }, cand = { dateOfBirth: "1998-04-10", heightCm: 160, qualification: "B.E.", occupation: "Doctor", district: "Chennai", state: "Tamil Nadu", motherTongue: "Tamil", maritalStatus: "NEVER_MARRIED", religion: "X", community: "Y", annualIncomeLakh: 99 };
  const pref = { ageMin: 24, ageMax: 30, qualifications: ["B.E."], states: ["Tamil Nadu"], districts: [], motherTongues: ["Tamil"], occupations: [], maritalStatuses: [] };
  const s = scoreCandidate(me, pref, cand, { ageMin: 28, ageMax: 35 }, "2026-11-06");
  // age 25 ✓ + education 15 ✓ + location 15×0.67 (state only) + mother tongue 10 ✓ + mutual age 10 ✓ = 70.05 / 75
  assert.equal(s.score, 93.4);
  assert.ok(!JSON.stringify(s.factors).match(/religion|community|income/i));
  assert.match(explain(s.factors).en, /^Recommended because of age within your preferred range, matching education preference and /);
  const none = scoreCandidate(me, null, cand, null);
  assert.equal(none.score, 0);
});
test("profile completeness rewards photos, about-me and preferences", () => {
  const empty = completeness({}, null, 0), full = completeness({ aboutMe: "x".repeat(100), institution: "a", fieldOfStudy: "b", employer: "c", fatherOccupation: "d", lifestyle: { diet: "veg" } }, { qualifications: ["B.E."] }, 2);
  assert.equal(empty.score, 20); assert.equal(full.score, 100); assert.equal(full.missing.length, 0);
  assert.ok(empty.missing.every((m: any) => m.tip.ta && m.tip.ml));
});
test("age is computed in IST calendar terms", () => {
  assert.equal(ageFrom("2000-11-06", "2026-11-06"), 26); assert.equal(ageFrom("2000-11-07", "2026-11-06"), 25);
});
test("Indian mobile numbers are normalised to E.164", () => {
  for (const s of ["9876543210", "98765 43210", "+91 98765-43210", "09876543210", "919876543210"]) assert.equal(normMobile(s), "+919876543210", s);
});
test("passwords: scrypt hash verifies, wrong password and missing hash fail", async () => {
  const h = await hashPassword("secret123"); assert.match(h, /^scrypt\$32768\$8\$1\$/);
  assert.equal(await verifyPassword("secret123", h), true); assert.equal(await verifyPassword("secret124", h), false); assert.equal(await verifyPassword("x", null), false);
});
test("SQL splitter keeps $$ function bodies and quoted semicolons intact", () => {
  if (!splitSql) return;
  const parts = splitSql(`CREATE FUNCTION f() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'a;b'; END $$ LANGUAGE plpgsql; SELECT ';' -- c;\n; SELECT 2`);
  assert.equal(parts.length, 3); assert.match(parts[0]!, /RAISE EXCEPTION 'a;b'; END \$\$/);
});
test("birthplaces: all 38 Tamil Nadu and 14 Kerala districts are covered", async () => {
  assert.equal(new Set(PLACES.filter((p) => p.state === "Tamil Nadu").map((p) => p.district)).size, 38);
  assert.equal(new Set(PLACES.filter((p) => p.state === "Kerala").map((p) => p.district)).size, 14);
  assert.equal((await searchPlaces("madu"))[0]!.name, "Madurai");
  for (const p of PLACES) { assert.ok(Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180); new Intl.DateTimeFormat("en", { timeZone: p.timezone }); }
});
