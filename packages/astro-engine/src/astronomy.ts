// Low-dependency positional astronomy for the Moon, Sun and Ascendant.
// Algorithms: Jean Meeus, "Astronomical Algorithms" (2nd ed.), ch. 7, 12, 22 (simplified), 25, 47.
// Accuracy (geocentric ecliptic longitude): Moon ≈ 10″, Sun ≈ 0.01°. That is far finer than a
// nakshatra pada (3°20′), but births within ~1′ of a boundary should still be checked against a full
// ephemeris. Other planets need Swiss Ephemeris or a hosted API (see docs/ARCHITECTURE.md §1).

const D2R = Math.PI / 180;
const norm = (x: number) => ((x % 360) + 360) % 360;
const sin = (d: number) => Math.sin(d * D2R);
const cos = (d: number) => Math.cos(d * D2R);

/** Julian Day (UT) from a JS Date. */
export function julianDay(date: Date): number {
  return date.getTime() / 86_400_000 + 2_440_587.5;
}

/** ΔT = TT − UT in seconds (Espenak & Meeus polynomial fits, 1900–2150). */
export function deltaT(year: number): number {
  const t = year - 2000;
  if (year < 1920) { const u = year - 1900; return -2.79 + 1.494119 * u - 0.0598939 * u ** 2 + 0.0061966 * u ** 3 - 0.000197 * u ** 4; }
  if (year < 1941) { const u = year - 1920; return 21.2 + 0.84493 * u - 0.0761 * u ** 2 + 0.0020936 * u ** 3; }
  if (year < 1961) { const u = year - 1950; return 29.07 + 0.407 * u - u ** 2 / 233 + u ** 3 / 2547; }
  if (year < 1986) { const u = year - 1975; return 45.45 + 1.067 * u - u ** 2 / 260 - u ** 3 / 718; }
  if (year < 2005) return 63.86 + 0.3345 * t - 0.060374 * t ** 2 + 0.0017275 * t ** 3 + 0.000651814 * t ** 4 + 0.00002373599 * t ** 5;
  if (year < 2050) return 62.92 + 0.32217 * t + 0.005589 * t ** 2;
  return -20 + 32 * ((year - 1820) / 100) ** 2 - 0.5628 * (2150 - year);
}

/** Julian centuries of Terrestrial Time since J2000 for a UT instant. */
export function centuriesTT(date: Date): number {
  const jdTT = julianDay(date) + deltaT(date.getUTCFullYear() + date.getUTCMonth() / 12) / 86_400;
  return (jdTT - 2_451_545.0) / 36_525;
}

// Meeus Table 47.A — periodic terms for the Moon's longitude: [D, M, M′, F, Σl (1e-6 °)]
const MOON_LON: readonly (readonly [number, number, number, number, number])[] = [
  [0, 0, 1, 0, 6288774], [2, 0, -1, 0, 1274027], [2, 0, 0, 0, 658314], [0, 0, 2, 0, 213618],
  [0, 1, 0, 0, -185116], [0, 0, 0, 2, -114332], [2, 0, -2, 0, 58793], [2, -1, -1, 0, 57066],
  [2, 0, 1, 0, 53322], [2, -1, 0, 0, 45758], [0, 1, -1, 0, -40923], [1, 0, 0, 0, -34720],
  [0, 1, 1, 0, -30383], [2, 0, 0, -2, 15327], [0, 0, 1, 2, -12528], [0, 0, 1, -2, 10980],
  [4, 0, -1, 0, 10675], [0, 0, 3, 0, 10034], [4, 0, -2, 0, 8548], [2, 1, -1, 0, -7888],
  [2, 1, 0, 0, -6766], [1, 0, -1, 0, -5163], [1, 1, 0, 0, 4987], [2, -1, 1, 0, 4036],
  [2, 0, 2, 0, 3994], [4, 0, 0, 0, 3861], [2, 0, -3, 0, 3665], [0, 1, -2, 0, -2689],
  [2, 0, -1, 2, -2602], [2, -1, -2, 0, 2390], [1, 0, 1, 0, -2348], [2, -2, 0, 0, 2236],
  [0, 1, 2, 0, -2120], [0, 2, 0, 0, -2069], [2, -2, -1, 0, 2048], [2, 0, 1, -2, -1773],
  [2, 0, 0, 2, -1595], [4, -1, -1, 0, 1215], [0, 0, 2, 2, -1110], [3, 0, -1, 0, -892],
  [2, 1, 1, 0, -810], [4, -1, -2, 0, 759], [0, 2, -1, 0, -713], [2, 2, -1, 0, -700],
  [2, 1, -2, 0, 691], [2, -1, 0, -2, 596], [4, 0, 1, 0, 549], [0, 0, 4, 0, 537],
  [4, -1, 0, 0, 520], [1, 0, -2, 0, -487], [2, 1, 0, -2, -399], [0, 0, 2, -2, -381],
  [1, 1, 1, 0, 351], [3, 0, -2, 0, -340], [4, 0, -3, 0, 330], [2, -1, 2, 0, 327],
  [0, 2, 1, 0, -323], [1, 1, -1, 0, 299], [2, 0, 3, 0, 294],
];

/** Geometric (mean-equinox-of-date) ecliptic longitude of the Moon, degrees, for T in TT centuries. */
export function moonLongitudeT(T: number): number {
  const Lp = norm(218.3164477 + 481267.88123421 * T - 0.0015786 * T ** 2 + T ** 3 / 538841 - T ** 4 / 65194000);
  const D = norm(297.8501921 + 445267.1114034 * T - 0.0018819 * T ** 2 + T ** 3 / 545868 - T ** 4 / 113065000);
  const M = norm(357.5291092 + 35999.0502909 * T - 0.0001536 * T ** 2 + T ** 3 / 24490000);
  const Mp = norm(134.9633964 + 477198.8675055 * T + 0.0087414 * T ** 2 + T ** 3 / 69699 - T ** 4 / 14712000);
  const F = norm(93.272095 + 483202.0175233 * T - 0.0036539 * T ** 2 - T ** 3 / 3526000 + T ** 4 / 863310000);
  const A1 = norm(119.75 + 131.849 * T), A2 = norm(53.09 + 479264.29 * T);
  const E = 1 - 0.002516 * T - 0.0000074 * T ** 2;
  let sl = 0;
  for (const [d, m, mp, f, c] of MOON_LON) {
    const e = Math.abs(m) === 1 ? E : Math.abs(m) === 2 ? E * E : 1;
    sl += c * e * sin(d * D + m * M + mp * Mp + f * F);
  }
  sl += 3958 * sin(A1) + 1962 * sin(Lp - F) + 318 * sin(A2);
  return norm(Lp + sl / 1e6);
}

/** Sun's true geometric longitude (Meeus ch. 25, low precision), degrees. */
export function sunLongitudeT(T: number): number {
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T ** 2;
  const M = 357.52911 + 35999.05029 * T - 0.0001537 * T ** 2;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T ** 2) * sin(M) + (0.019993 - 0.000101 * T) * sin(2 * M) + 0.000289 * sin(3 * M);
  return norm(L0 + C);
}

/**
 * Lahiri (Chitrapaksha) ayanamsa, degrees. Linear-plus-quadratic fit anchored at
 * 23°51′11″ on J2000.0 with general precession 50.2878″/yr; within ~0.005° over 1900–2100.
 */
export function lahiriAyanamsa(T: number): number {
  return 23.85306 + (5028.796195 * T + 1.1054348 * T ** 2) / 3600;
}

/** Mean obliquity of the ecliptic (Meeus 22.2), degrees. */
export function obliquity(T: number): number {
  return 23.4392911 - (46.815 * T + 0.00059 * T ** 2 - 0.001813 * T ** 3) / 3600;
}

/** Greenwich mean sidereal time, degrees (Meeus 12.4), from UT. */
export function gmst(date: Date): number {
  const jd = julianDay(date);
  const T = (jd - 2_451_545.0) / 36_525;
  return norm(280.46061837 + 360.98564736629 * (jd - 2_451_545.0) + 0.000387933 * T ** 2 - T ** 3 / 38_710_000);
}

/** Tropical ecliptic longitude of the Ascendant, degrees. lat/lon in degrees (east positive). */
export function ascendant(date: Date, latitude: number, longitude: number): number {
  const T = centuriesTT(date);
  const ramc = norm(gmst(date) + longitude);
  const eps = obliquity(T);
  const y = cos(ramc);
  const x = -(sin(ramc) * cos(eps) + Math.tan(latitude * D2R) * sin(eps));
  return norm(Math.atan2(y, x) / D2R);
}

export interface SiderealPositions {
  moon: number; sun: number; ascendant: number | null; ayanamsa: number;
}

export function siderealPositions(date: Date, place?: { latitude: number; longitude: number }): SiderealPositions {
  const T = centuriesTT(date);
  const ay = lahiriAyanamsa(T);
  return {
    moon: norm(moonLongitudeT(T) - ay),
    sun: norm(sunLongitudeT(T) - ay),
    ascendant: place ? norm(ascendant(date, place.latitude, place.longitude) - ay) : null,
    ayanamsa: ay,
  };
}

export const NAKSHATRA_SPAN = 360 / 27;

export function lunarMansion(siderealMoon: number): { rasi: number; nakshatra: number; pada: number; degreeInNakshatra: number } {
  const lon = norm(siderealMoon);
  const n = Math.floor(lon / NAKSHATRA_SPAN);
  const within = lon - n * NAKSHATRA_SPAN;
  return {
    rasi: Math.floor(lon / 30) + 1,
    nakshatra: n + 1,
    pada: Math.floor(within / (NAKSHATRA_SPAN / 4)) + 1,
    degreeInNakshatra: within,
  };
}

/**
 * Convert a wall-clock time at an IANA time zone to a UTC Date.
 * Two passes handle DST transitions (irrelevant for India, needed for diaspora births).
 */
export function zonedTimeToUtc(date: string, time: string, timeZone: string): Date {
  const [y, mo, d] = date.split("-").map(Number) as [number, number, number];
  const [h, mi] = time.split(":").map(Number) as [number, number];
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  const offsetAt = (ms: number) => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date(ms));
    const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
    return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - ms;
  };
  let guess = wall - offsetAt(wall);
  guess = wall - offsetAt(guess);
  return new Date(guess);
}
