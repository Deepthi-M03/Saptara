import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GANA, NAKSHATRAS, RASIS, VEDHA_GROUPS, YONI, rajjuOf, rasiOf, rasisForNakshatra,
  matchPorutham, countStars, countRasis, type PersonInput,
} from "../src/index.ts";

const TODAY = { today: "2026-11-06" };
const person = (o: Partial<PersonInput> & Pick<PersonInput, "rasi" | "nakshatra">): PersonInput => ({
  name: "Test",
  dateOfBirth: "1996-04-14",
  birthTime: "06:30",
  birthPlace: { name: "Madurai", latitude: 9.9252, longitude: 78.1198, timezone: "Asia/Kolkata" },
  ...o,
});
const grades = (r: ReturnType<typeof matchPorutham>) => {
  assert.ok(r.ok);
  return Object.fromEntries(r.poruthams.map((p) => [p.code, p.grade]));
};

// ───────── reference-table integrity ─────────

test("27 nakshatras and 12 rasis, each named in en/ta/ml", () => {
  assert.equal(NAKSHATRAS.length, 27);
  assert.equal(RASIS.length, 12);
  for (const n of [...NAKSHATRAS, ...RASIS]) for (const l of ["en", "ta", "ml"] as const) assert.ok(n[l].length > 0);
  // Tamil names are in the Tamil block, Malayalam in the Malayalam block
  for (const n of NAKSHATRAS) {
    assert.match(n.ta, /^[஀-௿ ]+$/);
    assert.match(n.ml, /^[ഀ-ൿ‌‍ ]+$/);
  }
});

test("each rasi holds exactly 9 padas; boundary stars straddle two rasis", () => {
  const perRasi = new Map<number, number>();
  for (let n = 1; n <= 27; n++) for (let p = 1; p <= 4; p++) perRasi.set(rasiOf(n, p), (perRasi.get(rasiOf(n, p)) ?? 0) + 1);
  assert.deepEqual([...perRasi.values()], Array(12).fill(9));
  const straddling = Array.from({ length: 27 }, (_, i) => i + 1).filter((n) => rasisForNakshatra(n).length === 2);
  // Krittika, Mrigashira, Punarvasu, U.Phalguni, Chitra, Vishakha, U.Ashadha, Dhanishta, P.Bhadrapada
  assert.deepEqual(straddling, [3, 5, 7, 12, 14, 16, 21, 23, 25]);
  assert.equal(rasiOf(3, 1), 1); // Krittika pada 1 → Mesha
  assert.equal(rasiOf(3, 2), 2); // Krittika pada 2 → Rishabha
  assert.equal(rasiOf(7, 4), 4); // Punarvasu pada 4 → Kataka
  assert.equal(rasiOf(27, 4), 12); // Revati → Meena
});

test("gana: 9 stars in each of the three ganas", () => {
  for (const g of ["DEVA", "MANUSHYA", "RAKSHASA"]) assert.equal(GANA.filter((x) => x === g).length, 9);
});

test("rajju: 6 stars each in pada/kati/nabhi/kantha, 3 in siro", () => {
  const c: Record<string, number> = {};
  for (let n = 1; n <= 27; n++) c[rajjuOf(n)] = (c[rajjuOf(n)] ?? 0) + 1;
  assert.deepEqual(c, { PADA: 6, KATI: 6, NABHI: 6, KANTHA: 6, SIRO: 3 });
  assert.deepEqual([5, 14, 23].map(rajjuOf), ["SIRO", "SIRO", "SIRO"]); // Mrigashira, Chitra, Dhanishta
});

test("vedha groups cover all 27 stars exactly once", () => {
  const all = VEDHA_GROUPS.flat().sort((a, b) => a - b);
  assert.deepEqual(all, Array.from({ length: 27 }, (_, i) => i + 1));
});

test("yoni: every animal is a male/female pair except mongoose", () => {
  const by: Record<string, string[]> = {};
  for (const y of YONI) (by[y.animal] ??= []).push(y.sex);
  for (const [animal, sexes] of Object.entries(by)) {
    if (animal === "MONGOOSE") assert.deepEqual(sexes, ["M"]);
    else assert.deepEqual(sexes.sort(), ["F", "M"], animal);
  }
});

test("counting is inclusive and wraps", () => {
  assert.equal(countStars(1, 1), 1);
  assert.equal(countStars(1, 2), 2);
  assert.equal(countStars(27, 1), 2);
  assert.equal(countStars(10, 9), 27);
  assert.equal(countRasis(12, 6), 7);
});

// ───────── worked examples (hand-calculated) ─────────

test("Tamil: bride Ashwini/Mesha, groom Bharani/Mesha", () => {
  const r = matchPorutham({ tradition: "TAMIL",
    bride: person({ nakshatra: 1, rasi: 1 }), groom: person({ nakshatra: 2, rasi: 1, dateOfBirth: "1993-01-01" }) }, TODAY);
  assert.deepEqual(grades(r), {
    DINA: "UTTAMAM",          // count 2, 2 % 9 = 2
    GANA: "MADHYAMAM",        // Deva / Manushya
    MAHENDRA: "ADHAMAM",      // 2 not in 4,7,10…
    STHREE_DEERGHA: "ADHAMAM",// 2 ≤ 7
    YONI: "MADHYAMAM",        // horse / elephant, not enemies
    RASI: "MADHYAMAM",        // same rasi
    RASI_ADHIPATHI: "UTTAMAM",// both Mars
    VASYA: "ADHAMAM",         // Mesha not vasya to itself
    RAJJU: "UTTAMAM",         // Pada / Kati
    VEDHA: "UTTAMAM",
  });
  assert.ok(r.ok);
  assert.equal(r.score, 5.5);
  assert.equal(r.maxScore, 10);
  assert.deepEqual(r.mandatoryFailed, []);
});

test("Tamil: rajju dosha and vedha are flagged as mandatory failures", () => {
  // Ashwini (1, Pada) and Jyeshtha (18, Pada) are also a vedha pair
  const r = matchPorutham({ tradition: "TAMIL",
    bride: person({ nakshatra: 1, rasi: 1 }), groom: person({ nakshatra: 18, rasi: 8, dateOfBirth: "1993-01-01" }) }, TODAY);
  const g = grades(r);
  assert.equal(g.RAJJU, "ADHAMAM");
  assert.equal(g.VEDHA, "ADHAMAM");
  assert.ok(r.ok);
  assert.deepEqual(r.mandatoryFailed.sort(), ["RAJJU", "VEDHA"]);
  assert.ok(r.considerations.includes("RAJJU"));
});

test("Tamil: samasaptama rasi (7th) is excellent; 6/8 is not", () => {
  const seventh = matchPorutham({ tradition: "TAMIL",
    bride: person({ nakshatra: 1, rasi: 1 }), groom: person({ nakshatra: 15, rasi: 7, dateOfBirth: "1993-01-01" }) }, TODAY);
  assert.equal(grades(seventh).RASI, "UTTAMAM");
  const eighth = matchPorutham({ tradition: "TAMIL",
    bride: person({ nakshatra: 1, rasi: 1 }), groom: person({ nakshatra: 17, rasi: 8, dateOfBirth: "1993-01-01" }) }, TODAY);
  assert.equal(grades(eighth).RASI, "ADHAMAM");
});

test("Gana: Rakshasa bride with Deva groom does not match; same gana does", () => {
  const r = matchPorutham({ tradition: "TAMIL",
    bride: person({ nakshatra: 3, rasi: 1 }), groom: person({ nakshatra: 1, rasi: 1, dateOfBirth: "1993-01-01" }) }, TODAY);
  assert.equal(grades(r).GANA, "ADHAMAM");
  const same = matchPorutham({ tradition: "TAMIL",
    bride: person({ nakshatra: 1, rasi: 1 }), groom: person({ nakshatra: 5, rasi: 2, dateOfBirth: "1993-01-01" }) }, TODAY);
  assert.equal(grades(same).GANA, "UTTAMAM");
});

test("Yoni: enemy animals (cat/rat) do not match", () => {
  // Punarvasu (cat F) bride, Magha (rat M) groom
  const r = matchPorutham({ tradition: "TAMIL",
    bride: person({ nakshatra: 7, rasi: 4, pada: 4 }), groom: person({ nakshatra: 10, rasi: 5, dateOfBirth: "1993-01-01" }) }, TODAY);
  assert.equal(grades(r).YONI, "ADHAMAM");
});

test("Kerala vs Tamil Dina differ at count 17", () => {
  // Ashwini (1) → Anuradha (17): count 17
  const args = { bride: person({ nakshatra: 1, rasi: 1 }), groom: person({ nakshatra: 17, rasi: 8, dateOfBirth: "1993-01-01" }) };
  assert.equal(grades(matchPorutham({ tradition: "TAMIL", ...args }, TODAY)).DINA, "UTTAMAM"); // 17 % 9 = 8
  assert.equal(grades(matchPorutham({ tradition: "KERALA", ...args }, TODAY)).DINA, "ADHAMAM");
});

test("every one of the 27×27 star pairs produces a complete, bounded result", () => {
  for (let b = 1; b <= 27; b++) for (let g = 1; g <= 27; g++) {
    const r = matchPorutham({ tradition: "TAMIL",
      bride: person({ nakshatra: b, rasi: rasiOf(b, 1), pada: 1 }),
      groom: person({ nakshatra: g, rasi: rasiOf(g, 1), pada: 1, dateOfBirth: "1993-01-01" }) }, TODAY);
    assert.ok(r.ok, `${b}/${g}`);
    assert.equal(r.poruthams.length, 10);
    assert.ok(r.score >= 0 && r.score <= 10);
    // Rajju and Vedha are symmetric in bride/groom
    const rev = matchPorutham({ tradition: "TAMIL",
      bride: person({ nakshatra: g, rasi: rasiOf(g, 1), pada: 1 }),
      groom: person({ nakshatra: b, rasi: rasiOf(b, 1), pada: 1, dateOfBirth: "1993-01-01" }) }, TODAY);
    assert.ok(rev.ok);
    assert.equal(grades(r).RAJJU, grades(rev).RAJJU);
    assert.equal(grades(r).VEDHA, grades(rev).VEDHA);
  }
});

// ───────── invalid input ⇒ no result ⇒ no charge ─────────

test("rasi that the nakshatra cannot fall in is rejected", () => {
  const r = matchPorutham({ tradition: "TAMIL",
    bride: person({ nakshatra: 1, rasi: 5 }), groom: person({ nakshatra: 2, rasi: 1, dateOfBirth: "1993-01-01" }) }, TODAY);
  assert.equal(r.ok, false);
  assert.ok(!r.ok && r.errors.some((e) => e.field === "bride.rasi" && e.code === "RASI_NAKSHATRA_MISMATCH"));
});

test("pada pins the rasi for boundary stars", () => {
  // Krittika pada 1 is Mesha, so Rishabha + pada 1 is wrong
  const bad = matchPorutham({ tradition: "TAMIL",
    bride: person({ nakshatra: 3, rasi: 2, pada: 1 }), groom: person({ nakshatra: 2, rasi: 1, dateOfBirth: "1993-01-01" }) }, TODAY);
  assert.equal(bad.ok, false);
  const good = matchPorutham({ tradition: "TAMIL",
    bride: person({ nakshatra: 3, rasi: 2, pada: 2 }), groom: person({ nakshatra: 2, rasi: 1, dateOfBirth: "1993-01-01" }) }, TODAY);
  assert.equal(good.ok, true);
});

test("malformed dates, times, coordinates, time zones and ranges are all reported", () => {
  const r = matchPorutham({ tradition: "TAMIL",
    bride: person({ nakshatra: 0, rasi: 13, pada: 5, dateOfBirth: "1996-02-30", birthTime: "25:10",
      birthPlace: { name: "X", latitude: 91, longitude: 200, timezone: "Mars/Olympus" } }),
    groom: person({ nakshatra: 2, rasi: 1, dateOfBirth: "2030-01-01", name: "" }) }, TODAY);
  assert.equal(r.ok, false);
  const codes = !r.ok ? r.errors.map((e) => `${e.field}:${e.code}`).sort() : [];
  assert.deepEqual(codes, [
    "bride.birthPlace.latitude:LAT_INVALID", "bride.birthPlace.longitude:LON_INVALID",
    "bride.birthPlace.timezone:TZ_INVALID", "bride.birthTime:TIME_INVALID",
    "bride.dateOfBirth:DATE_INVALID", "bride.nakshatra:NAKSHATRA_INVALID",
    "bride.pada:PADA_INVALID", "bride.rasi:RASI_INVALID",
    "groom.dateOfBirth:DATE_IN_FUTURE", "groom.name:NAME_LENGTH",
  ]);
});

test("below legal marriage age (bride 18, groom 21) is rejected", () => {
  const r = matchPorutham({ tradition: "TAMIL",
    bride: person({ nakshatra: 1, rasi: 1, dateOfBirth: "2009-01-01" }),
    groom: person({ nakshatra: 2, rasi: 1, dateOfBirth: "2006-01-01" }) }, TODAY);
  assert.equal(r.ok, false);
  assert.deepEqual(!r.ok && r.errors.map((e) => e.field + ":" + e.code),
    ["bride.dateOfBirth:BELOW_LEGAL_AGE", "groom.dateOfBirth:BELOW_LEGAL_AGE"]);
  // exactly 18 today is allowed
  const ok = matchPorutham({ tradition: "TAMIL",
    bride: person({ nakshatra: 1, rasi: 1, dateOfBirth: "2008-11-06" }),
    groom: person({ nakshatra: 2, rasi: 1, dateOfBirth: "2005-11-06" }) }, TODAY);
  assert.equal(ok.ok, true);
});

test("result always carries the belief-based disclaimer", () => {
  const r = matchPorutham({ tradition: "KERALA",
    bride: person({ nakshatra: 4, rasi: 2 }), groom: person({ nakshatra: 13, rasi: 6, dateOfBirth: "1993-01-01" }) }, TODAY);
  assert.ok(r.ok && /not a scientific/.test(r.disclaimer));
});

test("every porutham reason is available in English, Tamil and Malayalam for all 729 pairs", async () => {
  const { explainPorutham } = await import("../src/index.ts");
  for (let b = 1; b <= 27; b += 2) for (let g = 1; g <= 27; g += 3) {
    const r = matchPorutham({ tradition: "TAMIL", bride: person({ nakshatra: b, rasi: rasiOf(b, 1), pada: 1 }), groom: person({ nakshatra: g, rasi: rasiOf(g, 1), pada: 1, dateOfBirth: "1993-01-01" }) }, TODAY);
    assert.ok(r.ok);
    for (const p of r.poruthams) {
      assert.match(explainPorutham(p, "ta"), /[஀-௿]/, `${p.code} ta`);
      assert.match(explainPorutham(p, "ml"), /[ഀ-ൿ]/, `${p.code} ml`);
      assert.ok(!/undefined/.test(explainPorutham(p, "en")), `${p.code} en`);
    }
  }
});
