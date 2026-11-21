import { test } from "node:test";
import assert from "node:assert/strict";
import {
  moonLongitudeT, sunLongitudeT, gmst, siderealPositions, lunarMansion, zonedTimeToUtc, lahiriAyanamsa,
  dailyFacts, dailyPrediction, birthChart, ascendant,
} from "../src/index.ts";

const close = (a: number, b: number, tol: number, msg?: string) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} ${a} vs ${b} (±${tol})`);

test("Moon longitude matches Meeus example 47.a (1992-04-12 0h TD → 133.162655°)", () => {
  close(moonLongitudeT(-0.077221081451), 133.162655, 1e-6);
});

test("Sun longitude matches Meeus example 25.a (1992-10-13 0h TD → 199.90988°)", () => {
  close(sunLongitudeT(-0.072183436), 199.90988, 2e-5);
});

test("Sidereal time matches Meeus example 12.b (1987-04-10 19:21 UT → 128.737873°)", () => {
  close(gmst(new Date("1987-04-10T19:21:00Z")), 128.737873, 1e-5);
});

test("Lahiri ayanamsa ≈ 23°51′ at J2000 and ≈ 24°13′ in 2026", () => {
  close(lahiriAyanamsa(0), 23.853, 0.01);
  close(lahiriAyanamsa(26.85 / 100), 24.228, 0.01);
});

/** Moon crosses a sidereal longitude between lo and hi (bisection), returned as a Date. */
function crossing(deg: number, lo: string, hi: string): Date {
  let a = +new Date(lo), b = +new Date(hi);
  for (let i = 0; i < 60; i++) {
    const m = (a + b) / 2;
    const d = ((siderealPositions(new Date(m)).moon - deg + 540) % 360) - 180;
    if (d < 0) a = m; else b = m;
  }
  return new Date(a);
}
const istHHMM = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });

test("nakshatra change times agree with a published panchang to ±3 min (Nov 2026)", () => {
  // shubhpanchang.com: Hasta begins 03:55 on 6 Nov; Pushya→Ashlesha 04:30 on 2 Nov
  const hasta = crossing(160, "2026-11-05T12:00Z", "2026-11-06T06:00Z");
  close(hasta.getTime(), +new Date("2026-11-05T22:25:00Z"), 3 * 60_000, "Hasta start " + istHHMM(hasta));
  const ashlesha = crossing(360 / 27 * 8, "2026-11-01T06:00Z", "2026-11-02T18:00Z");
  close(ashlesha.getTime(), +new Date("2026-11-01T23:00:00Z"), 3 * 60_000, "Ashlesha start " + istHHMM(ashlesha));
  // hindu-blog.com: Hasta ends ≈ 04:43 on 7 Nov
  const hastaEnd = crossing(360 / 27 * 13, "2026-11-06T12:00Z", "2026-11-07T06:00Z");
  close(hastaEnd.getTime(), +new Date("2026-11-06T23:13:00Z"), 3 * 60_000, "Hasta end " + istHHMM(hastaEnd));
});

test("lunar mansion boundaries", () => {
  assert.deepEqual(lunarMansion(0), { rasi: 1, nakshatra: 1, pada: 1, degreeInNakshatra: 0 });
  assert.equal(lunarMansion(359.99).nakshatra, 27);
  assert.equal(lunarMansion(359.99).pada, 4);
  assert.equal(lunarMansion(30.01).rasi, 2);
  assert.equal(lunarMansion(26.7).nakshatra, 3); // Krittika pada 1 in Mesha
  assert.equal(lunarMansion(26.7).rasi, 1);
});

test("time-zone conversion: IST fixed offset and US daylight saving", () => {
  assert.equal(zonedTimeToUtc("2026-11-06", "05:30", "Asia/Kolkata").toISOString(), "2026-11-06T00:00:00.000Z");
  assert.equal(zonedTimeToUtc("2026-07-01", "12:00", "America/New_York").toISOString(), "2026-07-01T16:00:00.000Z");
  assert.equal(zonedTimeToUtc("2026-01-01", "12:00", "America/New_York").toISOString(), "2026-01-01T17:00:00.000Z");
});

test("ascendant: rises in the east, roughly one sign every two hours", () => {
  // at the same place, 2 hours apart, the lagna advances by ~20–40°
  const a1 = ascendant(new Date("2026-11-06T00:30:00Z"), 13.08, 80.27);
  const a2 = ascendant(new Date("2026-11-06T02:30:00Z"), 13.08, 80.27);
  const diff = (a2 - a1 + 360) % 360;
  assert.ok(diff > 20 && diff < 45, String(diff));
  // near sunrise the (tropical) ascendant is close to the Sun's longitude
  const T = (Date.parse("2026-11-06T00:45:00Z") / 864e5 + 2440587.5 - 2451545) / 36525;
  const sun = sunLongitudeT(T);
  const asc = ascendant(new Date("2026-11-06T00:45:00Z"), 13.08, 80.27); // Chennai sunrise ≈ 06:10 IST
  assert.ok(Math.abs(((asc - sun + 540) % 360) - 180) < 15, `${asc} vs sun ${sun}`);
});

test("daily facts for 6 Nov 2026: Moon in Hasta, Kanya at 06:00 IST", () => {
  const f = dailyFacts({ rasi: 1, nakshatra: 1 }, "2026-11-06");
  assert.equal(f.moon.nakshatra, 13);
  assert.equal(f.moon.rasi, 6);
  assert.equal(f.weekday, 5); // Friday
  assert.equal(f.lucky.number, 8); // favourable day → lord of 11th from Mesha (Kumbha) = Saturn → 8
  // birth Ashwini → Hasta: count 13 → tara (13-1)%9+1 = 4 Kshema; house Mesha→Kanya = 6
  assert.equal(f.tara.key, "KSHEMA");
  assert.equal(f.gochara.house, 6);
  assert.equal(f.level, "FAVOURABLE");
});

test("Chandrashtamam (Moon in 8th from birth rasi) always gives a caution day", () => {
  // Moon in Kanya (6) on 6 Nov 2026 → 8th from Kumbha (11)
  const p = dailyPrediction({ rasi: 11, nakshatra: 24 }, "2026-11-06");
  assert.equal(p.facts.gochara.chandrashtamam, true);
  assert.equal(p.facts.level, "CAUTION");
  assert.match(p.text.ta.headline, /சந்திராஷ்டமம்/);
  assert.match(p.text.ml.headline, /ചന്ദ്രാഷ്ടമം/);
});

test("predictions are deterministic and complete in all three languages", () => {
  const a = dailyPrediction({ rasi: 5, nakshatra: 10 }, "2026-11-06");
  const b = dailyPrediction({ rasi: 5, nakshatra: 10 }, "2026-11-06");
  assert.deepEqual(a, b);
  for (const l of ["en", "ta", "ml"] as const)
    for (const k of ["headline", "theme", "general", "tara", "month", "career", "finance", "family", "health", "luckyColour", "disclosure"] as const)
      assert.ok(String(a.text[l][k]).length > 3, `${l}.${k}`);
  assert.throws(() => dailyFacts({ rasi: 0, nakshatra: 1 }, "2026-11-06"));
  assert.throws(() => dailyFacts({ rasi: 1, nakshatra: 1 }, "06-11-2026"));
});

test("each of the 12 rasis gets its own rasi palan on the same day (no shared text)", () => {
  // Thulam/Visakam vs other rasis — the complaint was identical predictions for different people.
  for (const date of ["2026-11-17", "2026-11-18"]) {
    const all = Array.from({ length: 12 }, (_, i) => dailyPrediction({ rasi: i + 1, nakshatra: Math.min(27, i * 2 + 2) }, date));
    for (const l of ["en", "ta", "ml"] as const) {
      for (const k of ["headline", "general", "career", "finance", "family", "health"] as const)
        assert.equal(new Set(all.map((p) => p.text[l][k])).size, 12, `${date} ${l}.${k} must differ for every rasi`);
      assert.equal(new Set(all.map((p) => p.text[l].month)).size, 12, `${l}.month differs by rasi`);
    }
    // the Moon's house runs 1..12 across the 12 rasis
    assert.deepEqual(all.map((p) => p.facts.gochara.house).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  }
  // two people with the same rasi but different stars differ in the tarabala line
  const v = dailyPrediction({ rasi: 7, nakshatra: 16 }, "2026-11-17"), s = dailyPrediction({ rasi: 7, nakshatra: 15 }, "2026-11-17");
  assert.notEqual(v.text.en.tara, s.text.en.tara);
});

test("birth chart computes moon star/pada and lagna; flags births near a boundary", () => {
  const c = birthChart({ date: "1996-04-14", time: "06:30", timeZone: "Asia/Kolkata", latitude: 9.9252, longitude: 78.1198 });
  assert.equal(c.utc, "1996-04-14T01:00:00.000Z");
  assert.ok(c.moon.nakshatra >= 1 && c.moon.nakshatra <= 27);
  assert.equal(c.moon.rasi, Math.floor(c.moon.longitude / 30) + 1);
  // mid-April sunrise: Sun has just entered sidereal Mesha (Tamil New Year ≈ 14 April) and lagna ≈ Sun
  assert.equal(c.sun.rasi, 1);
  assert.equal(c.lagna.rasi, 1);
  // a birth exactly at the Hasta boundary instant is flagged
  const atBoundary = birthChart({ date: "2026-11-06", time: "03:55", timeZone: "Asia/Kolkata", latitude: 13.08, longitude: 80.27 });
  assert.equal(atBoundary.nearBoundary, true);
});
