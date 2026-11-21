// Day timings for a place and date ("Nalla Neram" panel):
//   • Sunrise / sunset: NOAA solar algorithm (upper limb, standard refraction, about 1 minute accuracy).
//   • Rahu Kalam, Yamagandam, Kuligai: the daytime (sunrise→sunset) is cut into 8 equal parts; each falls in
//     a fixed part for each weekday (classical table below).
//   • Gowri Panchangam: day and night are each cut into 8 parts named Amirdha, Uthi, Laabam, Dhanam, Sugam
//     (good) and Rogam, Soram, Visham (avoid), in a fixed order per weekday (Pambu Panchangam table, checked
//     against published daily tables for every weekday).
//   • Nalla Neram: the good Gowri parts that do not overlap Rahu Kalam, Yamagandam or Kuligai
//     (daytime and evening up to 10 pm).
//   • Chandrashtamam: the Moon passing through the 8th rasi from the person's birth (Janma) rasi;
//     its exact start and end are found by bisection on the Moon's sidereal longitude.
// See docs/ASTROLOGY_RULES.md: an astrologer should confirm these tables before launch.

import { siderealPositions, zonedTimeToUtc } from "./astronomy.ts";

const RAD = Math.PI / 180;

/** Sunrise and sunset (UTC instants) for a civil date at a place. */
export function sunTimes(date: string, latitude: number, longitude: number): { sunrise: Date; sunset: Date } {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const jd0 = Date.UTC(y, m - 1, d) / 86400000 + 2440587.5; // 00:00 UTC
  const calc = (jd: number) => {
    const T = (jd - 2451545) / 36525;
    const L0 = (280.46646 + T * (36000.76983 + 0.0003032 * T)) % 360;
    const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    const C = Math.sin(M * RAD) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M * RAD) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * RAD) * 0.000289;
    const trueLong = L0 + C;
    const omega = 125.04 - 1934.136 * T;
    const lambda = trueLong - 0.00569 - 0.00478 * Math.sin(omega * RAD);
    const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
    const eps = eps0 + 0.00256 * Math.cos(omega * RAD);
    const decl = Math.asin(Math.sin(eps * RAD) * Math.sin(lambda * RAD)) / RAD;
    const yv = Math.tan((eps / 2) * RAD) ** 2;
    const eqTime = 4 / RAD * (yv * Math.sin(2 * L0 * RAD) - 2 * e * Math.sin(M * RAD) + 4 * e * yv * Math.sin(M * RAD) * Math.cos(2 * L0 * RAD) - 0.5 * yv * yv * Math.sin(4 * L0 * RAD) - 1.25 * e * e * Math.sin(2 * M * RAD));
    return { decl, eqTime };
  };
  const event = (rising: boolean) => {
    let minutes = 720 - 4 * longitude; // first guess: solar noon
    for (let i = 0; i < 3; i++) {
      const { decl, eqTime } = calc(jd0 + minutes / 1440);
      const cosH = (Math.cos(90.833 * RAD) - Math.sin(latitude * RAD) * Math.sin(decl * RAD)) / (Math.cos(latitude * RAD) * Math.cos(decl * RAD));
      const H = Math.acos(Math.max(-1, Math.min(1, cosH))) / RAD;
      minutes = 720 - 4 * (longitude + (rising ? H : -H)) - eqTime;
    }
    return new Date(Date.UTC(y, m - 1, d) + minutes * 60000);
  };
  return { sunrise: event(true), sunset: event(false) };
}

export type Gowri = "AMIRDHA" | "UTHI" | "LAABAM" | "DHANAM" | "SUGAM" | "ROGAM" | "SORAM" | "VISHAM";
export const GOWRI_GOOD: ReadonlySet<Gowri> = new Set(["AMIRDHA", "UTHI", "LAABAM", "DHANAM", "SUGAM"]);

// Day order, Sunday = 0 (Pambu Panchangam).
export const GOWRI_DAY: readonly Gowri[][] = [
  ["UTHI", "AMIRDHA", "ROGAM", "LAABAM", "DHANAM", "SUGAM", "SORAM", "VISHAM"],
  ["AMIRDHA", "VISHAM", "ROGAM", "LAABAM", "DHANAM", "SUGAM", "SORAM", "UTHI"],
  ["ROGAM", "LAABAM", "DHANAM", "SUGAM", "SORAM", "UTHI", "VISHAM", "AMIRDHA"],
  ["LAABAM", "DHANAM", "SUGAM", "SORAM", "VISHAM", "UTHI", "AMIRDHA", "ROGAM"],
  ["DHANAM", "SUGAM", "SORAM", "UTHI", "AMIRDHA", "VISHAM", "ROGAM", "LAABAM"],
  ["SUGAM", "SORAM", "UTHI", "VISHAM", "AMIRDHA", "ROGAM", "LAABAM", "DHANAM"],
  ["SORAM", "UTHI", "VISHAM", "AMIRDHA", "ROGAM", "LAABAM", "DHANAM", "SUGAM"],
];
// 1-based eighth of the daytime, Sunday = 0
// Night order (sunset → next sunrise), Sunday = 0. Saturday night follows the published Pambu table,
// which repeats Soram in the last part.
export const GOWRI_NIGHT: readonly Gowri[][] = [
  ["DHANAM", "SUGAM", "SORAM", "VISHAM", "UTHI", "AMIRDHA", "ROGAM", "LAABAM"],
  ["SUGAM", "SORAM", "UTHI", "AMIRDHA", "VISHAM", "ROGAM", "LAABAM", "DHANAM"],
  ["SORAM", "UTHI", "VISHAM", "AMIRDHA", "ROGAM", "LAABAM", "DHANAM", "SUGAM"],
  ["UTHI", "AMIRDHA", "ROGAM", "LAABAM", "DHANAM", "SUGAM", "SORAM", "VISHAM"],
  ["AMIRDHA", "VISHAM", "ROGAM", "LAABAM", "DHANAM", "SUGAM", "SORAM", "UTHI"],
  ["ROGAM", "LAABAM", "DHANAM", "SUGAM", "SORAM", "UTHI", "VISHAM", "AMIRDHA"],
  ["LAABAM", "DHANAM", "SUGAM", "SORAM", "UTHI", "VISHAM", "AMIRDHA", "SORAM"],
];
export const RAHU_PART = [8, 2, 7, 5, 6, 4, 3];
export const YAMAGANDAM_PART = [5, 4, 3, 2, 1, 7, 6];
export const KULIGAI_PART = [7, 6, 5, 4, 3, 2, 1];

export interface Span { start: string; end: string }
export interface DayTimings {
  date: string; timeZone: string; place: { latitude: number; longitude: number };
  sunrise: string; sunset: string;
  rahuKalam: Span; yamagandam: Span; kuligai: Span;
  gowri: { day: (Span & { name: Gowri; good: boolean })[]; night: (Span & { name: Gowri; good: boolean })[] };
  nallaNeram: (Span & { name: Gowri })[];
  chandrashtamam?: { active: boolean; rasi: number; start: string; end: string } | null;
}

const iso = (d: Date) => d.toISOString();
const span = (a: Date, b: Date): Span => ({ start: iso(a), end: iso(b) });

/** Moon's sidereal rasi (1–12) at an instant. */
const moonRasi = (t: Date) => Math.floor(siderealPositions(t).moon / 30) + 1;

/** The first period when the Moon is in `rasi` that has not ended by `near` (searches from 3 days before to 29 days after). */
function moonInRasi(rasi: number, near: Date): { start: Date; end: Date } | null {
  const step = 3 * 3600000;
  let t = new Date(near.getTime() - 3 * 86400000);
  const until = near.getTime() + 29 * 86400000;
  let prevIn = moonRasi(t) === rasi;
  let start: Date | null = prevIn ? t : null;
  for (t = new Date(t.getTime() + step); t.getTime() <= until; t = new Date(t.getTime() + step)) {
    const inIt = moonRasi(t) === rasi;
    if (inIt !== prevIn) {
      let a = t.getTime() - step, b = t.getTime(); // refine the boundary to the minute
      while (b - a > 60000) { const mid = (a + b) / 2; if ((moonRasi(new Date(mid)) === rasi) === prevIn) a = mid; else b = mid; }
      if (inIt) start = new Date(b);
      else if (start && b > near.getTime()) return { start, end: new Date(b) };
      else start = null;
    }
    prevIn = inIt;
  }
  return null;
}

export function dayTimings(p: { date: string; latitude: number; longitude: number; timeZone: string; janmaRasi?: number }): DayTimings {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date)) throw new Error("date must be YYYY-MM-DD");
  const { sunrise, sunset } = sunTimes(p.date, p.latitude, p.longitude);
  const next = new Date(Date.UTC(+p.date.slice(0, 4), +p.date.slice(5, 7) - 1, +p.date.slice(8, 10) + 1)).toISOString().slice(0, 10);
  const nextSunrise = sunTimes(next, p.latitude, p.longitude).sunrise;
  const weekday = new Date(`${p.date}T12:00:00Z`).getUTCDay();
  const dayPart = (sunset.getTime() - sunrise.getTime()) / 8, nightPart = (nextSunrise.getTime() - sunset.getTime()) / 8;
  const part = (n: number) => span(new Date(sunrise.getTime() + (n - 1) * dayPart), new Date(sunrise.getTime() + n * dayPart));
  const day = GOWRI_DAY[weekday]!.map((name, i) => ({ name, good: GOWRI_GOOD.has(name), ...part(i + 1) }));
  const night = GOWRI_NIGHT[weekday]!.map((name, i) => ({ name, good: GOWRI_GOOD.has(name), ...span(new Date(sunset.getTime() + i * nightPart), new Date(sunset.getTime() + (i + 1) * nightPart)) }));
  const rahuKalam = part(RAHU_PART[weekday]!), yamagandam = part(YAMAGANDAM_PART[weekday]!), kuligai = part(KULIGAI_PART[weekday]!);
  const bad = [rahuKalam, yamagandam, kuligai];
  const overlaps = (s: Span) => bad.some((b) => s.start < b.end && b.start < s.end);
  const tenPm = zonedTimeToUtc(p.date, "22:00", p.timeZone).toISOString();
  const nallaNeram = [...day, ...night.filter((s) => s.start < tenPm)].filter((s) => s.good && !overlaps(s)).map(({ name, start, end }) => ({ name, start, end }));

  let chandrashtamam: DayTimings["chandrashtamam"] = null;
  if (p.janmaRasi && p.janmaRasi >= 1 && p.janmaRasi <= 12) {
    const r8 = ((p.janmaRasi + 6) % 12) + 1; // 8th rasi counting the Janma rasi as 1st
    const iv = moonInRasi(r8, sunrise);
    if (iv) chandrashtamam = { active: iv.start < nextSunrise && sunrise < iv.end, rasi: r8, start: iso(iv.start), end: iso(iv.end) };
  }
  return {
    date: p.date, timeZone: p.timeZone, place: { latitude: p.latitude, longitude: p.longitude },
    sunrise: iso(sunrise), sunset: iso(sunset), rahuKalam, yamagandam, kuligai, gowri: { day, night }, nallaNeram, chandrashtamam,
  };
}
