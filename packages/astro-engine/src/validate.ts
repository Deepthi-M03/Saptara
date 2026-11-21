import { rasiOf, rasisForNakshatra } from "./data.ts";

export interface PersonInput {
  name: string;
  dateOfBirth: string; // YYYY-MM-DD
  birthTime: string; // HH:MM (24h, local time at birthplace)
  birthPlace: { name: string; latitude: number; longitude: number; timezone: string };
  rasi: number; // 1..12
  nakshatra: number; // 1..27
  pada?: number; // 1..4, optional but recommended
}

export interface ValidationError {
  field: string; // e.g. "bride.nakshatra"
  code: string; // machine-readable, translated in the UI
  message: string; // English fallback
}

export interface ValidationOptions {
  /** "today" in Asia/Kolkata, YYYY-MM-DD. Injected so tests are deterministic. */
  today: string;
  /** Legal minimum marriage ages in India (Prohibition of Child Marriage Act, 2006). */
  minAge?: { bride: number; groom: number };
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function parseDate(s: string): { y: number; m: number; d: number } | null {
  const m = DATE_RE.exec(s);
  if (!m) return null;
  const y = +m[1]!, mo = +m[2]!, d = +m[3]!;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { y, m: mo, d };
}

function ageOn(dob: { y: number; m: number; d: number }, on: { y: number; m: number; d: number }): number {
  let age = on.y - dob.y;
  if (on.m < dob.m || (on.m === dob.m && on.d < dob.d)) age--;
  return age;
}

function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function validatePerson(
  p: PersonInput,
  role: "bride" | "groom",
  opts: ValidationOptions,
): ValidationError[] {
  const e: ValidationError[] = [];
  const err = (field: string, code: string, message: string) => e.push({ field: `${role}.${field}`, code, message });

  const name = typeof p.name === "string" ? p.name.trim() : "";
  if (name.length < 1 || name.length > 80) err("name", "NAME_LENGTH", "Name must be 1–80 characters.");

  const dob = typeof p.dateOfBirth === "string" ? parseDate(p.dateOfBirth) : null;
  const today = parseDate(opts.today);
  if (!today) throw new Error("opts.today must be YYYY-MM-DD");
  if (!dob) err("dateOfBirth", "DATE_INVALID", "Date of birth must be a real date in YYYY-MM-DD format.");
  else if (dob.y < 1900) err("dateOfBirth", "DATE_TOO_OLD", "Date of birth is before 1900.");
  else {
    const age = ageOn(dob, today);
    if (age < 0 || (age === 0 && p.dateOfBirth > opts.today)) err("dateOfBirth", "DATE_IN_FUTURE", "Date of birth is in the future.");
    else {
      const min = (opts.minAge ?? { bride: 18, groom: 21 })[role];
      if (age < min) err("dateOfBirth", "BELOW_LEGAL_AGE", `${role === "bride" ? "Bride" : "Groom"} must be at least ${min} years old.`);
    }
  }

  if (typeof p.birthTime !== "string" || !TIME_RE.test(p.birthTime))
    err("birthTime", "TIME_INVALID", "Birth time must be HH:MM in 24-hour format.");

  const bp = p.birthPlace;
  if (!bp || typeof bp.name !== "string" || bp.name.trim().length === 0) err("birthPlace", "PLACE_REQUIRED", "Birthplace is required.");
  else {
    if (!(Number.isFinite(bp.latitude) && bp.latitude >= -90 && bp.latitude <= 90)) err("birthPlace.latitude", "LAT_INVALID", "Latitude out of range.");
    if (!(Number.isFinite(bp.longitude) && bp.longitude >= -180 && bp.longitude <= 180)) err("birthPlace.longitude", "LON_INVALID", "Longitude out of range.");
    if (typeof bp.timezone !== "string" || !isValidTimezone(bp.timezone)) err("birthPlace.timezone", "TZ_INVALID", "Unknown time zone.");
  }

  const nOk = Number.isInteger(p.nakshatra) && p.nakshatra >= 1 && p.nakshatra <= 27;
  const rOk = Number.isInteger(p.rasi) && p.rasi >= 1 && p.rasi <= 12;
  const padaGiven = p.pada !== undefined && p.pada !== null;
  const pOk = !padaGiven || (Number.isInteger(p.pada) && p.pada! >= 1 && p.pada! <= 4);
  if (!nOk) err("nakshatra", "NAKSHATRA_INVALID", "Nakshatra must be 1–27.");
  if (!rOk) err("rasi", "RASI_INVALID", "Rasi must be 1–12.");
  if (!pOk) err("pada", "PADA_INVALID", "Pada must be 1–4.");
  if (nOk && rOk && pOk) {
    if (padaGiven) {
      if (rasiOf(p.nakshatra, p.pada!) !== p.rasi)
        err("rasi", "RASI_NAKSHATRA_MISMATCH", "This nakshatra and pada do not fall in the selected rasi.");
    } else if (!rasisForNakshatra(p.nakshatra).includes(p.rasi)) {
      err("rasi", "RASI_NAKSHATRA_MISMATCH", "This nakshatra does not fall in the selected rasi.");
    }
  }
  return e;
}
