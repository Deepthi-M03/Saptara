import { randomBytes } from "node:crypto";
import type { Db } from "./db/pg.ts";
import { HttpError, Router, bad, forbidden, notFound, type Ctx } from "./http.ts";
import { V } from "./v.ts";
import type { Notifier } from "./notify.ts";
import type { Ai } from "./ai.ts";
import { hasMatrimonyAccess } from "./access.ts";
import { COMMUNITIES, MOTHER_TONGUES, RELIGIONS } from "./communities.ts";
import { saveFile, readFile, deleteFile, signedUrl, checkSigned } from "./storage.ts";
import { istDate } from "../../../packages/payments/src/index.ts";
import { NAKSHATRAS, RASIS, matchPorutham, explainPorutham, verdict, NOTE_TEXT, ENGINE_VERSION, type PersonInput } from "../../../packages/astro-engine/src/index.ts";

const MARITAL = ["NEVER_MARRIED", "DIVORCED", "WIDOWED", "AWAITING_DIVORCE", "ANNULLED"] as const;
const VIS = ["EVERYONE_SIGNED_IN", "SUBSCRIBERS", "ACCEPTED_INTERESTS", "ONLY_ME"] as const;
const MIN_AGE = { FEMALE: 18, MALE: 21, OTHER: 21 } as const; // Prohibition of Child Marriage Act, 2006

export function ageFrom(dob: string, today = istDate(new Date())): number {
  const [y, m, d] = dob.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = today.split("-").map(Number) as [number, number, number];
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

const WEIGHTS = { age: 25, mutualAge: 10, height: 10, education: 15, occupation: 10, location: 15, motherTongue: 10, maritalStatus: 5 } as const;
type Factor = { factor: keyof typeof WEIGHTS; weight: number; matched: number; detail: string };

/** Transparent, deterministic compatibility score from stated preferences only. Excludes religion, caste/community, income and appearance. */
export function scoreCandidate(me: any, myPref: any, cand: any, candPref: any, today = istDate(new Date())): { score: number; factors: Factor[] } {
  const f: Factor[] = [];
  const candAge = ageFrom(cand.dateOfBirth, today), myAge = ageFrom(me.dateOfBirth, today);
  if (myPref) {
    const inRange = candAge >= myPref.ageMin && candAge <= myPref.ageMax;
    const near = candAge >= myPref.ageMin - 2 && candAge <= myPref.ageMax + 2;
    f.push({ factor: "age", weight: WEIGHTS.age, matched: inRange ? 1 : near ? 0.5 : 0, detail: `${candAge} yrs; you prefer ${myPref.ageMin}Ã¢â‚¬â€œ${myPref.ageMax}` });
    if (myPref.heightMinCm || myPref.heightMaxCm) {
      const ok = (!myPref.heightMinCm || cand.heightCm >= myPref.heightMinCm) && (!myPref.heightMaxCm || cand.heightCm <= myPref.heightMaxCm);
      f.push({ factor: "height", weight: WEIGHTS.height, matched: ok ? 1 : 0, detail: `${cand.heightCm} cm` });
    }
    if (myPref.qualifications?.length) f.push({ factor: "education", weight: WEIGHTS.education, matched: myPref.qualifications.includes(cand.qualification) ? 1 : 0, detail: cand.qualification });
    if (myPref.occupations?.length) f.push({ factor: "occupation", weight: WEIGHTS.occupation, matched: myPref.occupations.includes(cand.occupation) ? 1 : 0, detail: cand.occupation });
    if (myPref.districts?.length || myPref.states?.length) {
      const m = myPref.districts?.includes(cand.district) ? 1 : myPref.states?.includes(cand.state) ? 0.67 : 0;
      f.push({ factor: "location", weight: WEIGHTS.location, matched: m, detail: `${cand.district}, ${cand.state}` });
    }
    if (myPref.motherTongues?.length) f.push({ factor: "motherTongue", weight: WEIGHTS.motherTongue, matched: myPref.motherTongues.includes(cand.motherTongue) ? 1 : 0, detail: cand.motherTongue });
    if (myPref.maritalStatuses?.length) f.push({ factor: "maritalStatus", weight: WEIGHTS.maritalStatus, matched: myPref.maritalStatuses.includes(cand.maritalStatus) ? 1 : 0, detail: cand.maritalStatus });
  }
  if (candPref) f.push({ factor: "mutualAge", weight: WEIGHTS.mutualAge, matched: myAge >= candPref.ageMin && myAge <= candPref.ageMax ? 1 : 0, detail: `you are ${myAge}; they prefer ${candPref.ageMin}Ã¢â‚¬â€œ${candPref.ageMax}` });
  const total = f.reduce((s, x) => s + x.weight, 0);
  const got = f.reduce((s, x) => s + x.weight * x.matched, 0);
  return { score: total ? Math.round((got / total) * 10000) / 100 : 0, factors: f };
}

const FACTOR_TEXT: Record<string, { en: string; ta: string; ml: string }> = {
  age: { en: "age within your preferred range", ta: "Ã Â®Â¨Ã Â¯â‚¬Ã Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯Â Ã Â®ÂµÃ Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®Â®Ã Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®Â®Ã Â¯Â Ã Â®ÂµÃ Â®Â¯Ã Â®Â¤Ã Â¯Â Ã Â®ÂµÃ Â®Â°Ã Â®Â®Ã Â¯ÂÃ Â®ÂªÃ Â¯Â", ml: "Ã Â´Â¨Ã Â´Â¿Ã Â´â„¢Ã ÂµÂÃ Â´â„¢Ã ÂµÂ¾ Ã Â´â€ Ã Â´â€”Ã ÂµÂÃ Â´Â°Ã Â´Â¹Ã Â´Â¿Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´Â¨Ã ÂµÂÃ Â´Â¨ Ã Â´ÂªÃ ÂµÂÃ Â´Â°Ã Â´Â¾Ã Â´Â¯Ã Â´ÂªÃ Â´Â°Ã Â´Â¿Ã Â´Â§Ã Â´Â¿" },
  mutualAge: { en: "you fit their preferred age range", ta: "Ã Â®â€¦Ã Â®ÂµÃ Â®Â°Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯Â Ã Â®ÂµÃ Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®Â®Ã Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®Â®Ã Â¯Â Ã Â®ÂµÃ Â®Â¯Ã Â®Â¤Ã Â¯Â Ã Â®ÂµÃ Â®Â°Ã Â®Â®Ã Â¯ÂÃ Â®ÂªÃ Â®Â¿Ã Â®Â²Ã Â¯Â Ã Â®Â¨Ã Â¯â‚¬Ã Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯Â", ml: "Ã Â´â€¦Ã Â´ÂµÃ ÂµÂ¼ Ã Â´â€ Ã Â´â€”Ã ÂµÂÃ Â´Â°Ã Â´Â¹Ã Â´Â¿Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´Â¨Ã ÂµÂÃ Â´Â¨ Ã Â´ÂªÃ ÂµÂÃ Â´Â°Ã Â´Â¾Ã Â´Â¯Ã Â´ÂªÃ Â´Â°Ã Â´Â¿Ã Â´Â§Ã Â´Â¿Ã Â´Â¯Ã Â´Â¿Ã ÂµÂ½ Ã Â´Â¨Ã Â´Â¿Ã Â´â„¢Ã ÂµÂÃ Â´â„¢Ã ÂµÂ¾" },
  height: { en: "preferred height", ta: "Ã Â®ÂµÃ Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®Â®Ã Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®Â®Ã Â¯Â Ã Â®â€°Ã Â®Â¯Ã Â®Â°Ã Â®Â®Ã Â¯Â", ml: "Ã Â´â€ Ã Â´â€”Ã ÂµÂÃ Â´Â°Ã Â´Â¹Ã Â´Â¿Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´Â¨Ã ÂµÂÃ Â´Â¨ Ã Â´â€°Ã Â´Â¯Ã Â´Â°Ã Â´â€š" },
  education: { en: "matching education preference", ta: "Ã Â®ÂªÃ Â¯Å Ã Â®Â°Ã Â¯ÂÃ Â®Â¨Ã Â¯ÂÃ Â®Â¤Ã Â¯ÂÃ Â®Â®Ã Â¯Â Ã Â®â€¢Ã Â®Â²Ã Â¯ÂÃ Â®ÂµÃ Â®Â¿ Ã Â®ÂµÃ Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®ÂªÃ Â®Â®Ã Â¯Â", ml: "Ã Â´Â¯Ã Âµâ€¹Ã Â´Å“Ã Â´Â¿Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´Â¨Ã ÂµÂÃ Â´Â¨ Ã Â´ÂµÃ Â´Â¿Ã Â´Â¦Ã ÂµÂÃ Â´Â¯Ã Â´Â¾Ã Â´Â­Ã ÂµÂÃ Â´Â¯Ã Â´Â¾Ã Â´Â¸ Ã Â´Â¤Ã Â´Â¾Ã ÂµÂ½Ã Â´ÂªÃ ÂµÂÃ Â´ÂªÃ Â´Â°Ã ÂµÂÃ Â´Â¯Ã Â´â€š" },
  occupation: { en: "matching occupation preference", ta: "Ã Â®ÂªÃ Â¯Å Ã Â®Â°Ã Â¯ÂÃ Â®Â¨Ã Â¯ÂÃ Â®Â¤Ã Â¯ÂÃ Â®Â®Ã Â¯Â Ã Â®Â¤Ã Â¯Å Ã Â®Â´Ã Â®Â¿Ã Â®Â²Ã Â¯Â Ã Â®ÂµÃ Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®ÂªÃ Â®Â®Ã Â¯Â", ml: "Ã Â´Â¯Ã Âµâ€¹Ã Â´Å“Ã Â´Â¿Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´Â¨Ã ÂµÂÃ Â´Â¨ Ã Â´Â¤Ã ÂµÅ Ã Â´Â´Ã Â´Â¿Ã ÂµÂ½ Ã Â´Â¤Ã Â´Â¾Ã ÂµÂ½Ã Â´ÂªÃ ÂµÂÃ Â´ÂªÃ Â´Â°Ã ÂµÂÃ Â´Â¯Ã Â´â€š" },
  location: { en: "preferred location", ta: "Ã Â®ÂµÃ Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®Â®Ã Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®Â®Ã Â¯Â Ã Â®â€¡Ã Â®Å¸Ã Â®Â®Ã Â¯Â", ml: "Ã Â´â€ Ã Â´â€”Ã ÂµÂÃ Â´Â°Ã Â´Â¹Ã Â´Â¿Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´Â¨Ã ÂµÂÃ Â´Â¨ Ã Â´Â¸Ã ÂµÂÃ Â´Â¥Ã Â´Â²Ã Â´â€š" },
  motherTongue: { en: "same preferred mother tongue", ta: "Ã Â®ÂµÃ Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®Â®Ã Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®Â®Ã Â¯Â Ã Â®Â¤Ã Â®Â¾Ã Â®Â¯Ã Â¯ÂÃ Â®Â®Ã Â¯Å Ã Â®Â´Ã Â®Â¿", ml: "Ã Â´â€ Ã Â´â€”Ã ÂµÂÃ Â´Â°Ã Â´Â¹Ã Â´Â¿Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´Â¨Ã ÂµÂÃ Â´Â¨ Ã Â´Â®Ã Â´Â¾Ã Â´Â¤Ã ÂµÆ’Ã Â´Â­Ã Â´Â¾Ã Â´Â·" },
  maritalStatus: { en: "preferred marital status", ta: "Ã Â®ÂµÃ Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®Â®Ã Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®Â®Ã Â¯Â Ã Â®Â¤Ã Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®Â®Ã Â®Â£ Ã Â®Â¨Ã Â®Â¿Ã Â®Â²Ã Â¯Ë†", ml: "Ã Â´â€ Ã Â´â€”Ã ÂµÂÃ Â´Â°Ã Â´Â¹Ã Â´Â¿Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´Â¨Ã ÂµÂÃ Â´Â¨ Ã Â´ÂµÃ ÂµË†Ã Â´ÂµÃ Â´Â¾Ã Â´Â¹Ã Â´Â¿Ã Â´â€¢ Ã Â´Â¨Ã Â´Â¿Ã Â´Â²" },
};
export function explain(factors: Factor[]) {
  const top = factors.filter((f) => f.matched >= 0.67).sort((a, b) => b.weight - a.weight).slice(0, 3);
  if (!top.length) return { en: "Shown to widen your search; few of your stated preferences match.", ta: "Ã Â®â€°Ã Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯Â Ã Â®Â¤Ã Â¯â€¡Ã Â®Å¸Ã Â®Â²Ã Â¯Ë† Ã Â®ÂµÃ Â®Â¿Ã Â®Â°Ã Â®Â¿Ã Â®ÂµÃ Â®Â¾Ã Â®â€¢Ã Â¯ÂÃ Â®â€¢Ã Â®â€¢Ã Â¯Â Ã Â®â€¢Ã Â®Â¾Ã Â®Å¸Ã Â¯ÂÃ Â®Å¸Ã Â®ÂªÃ Â¯ÂÃ Â®ÂªÃ Â®Å¸Ã Â¯ÂÃ Â®â€¢Ã Â®Â¿Ã Â®Â±Ã Â®Â¤Ã Â¯Â; Ã Â®Å¡Ã Â®Â¿Ã Â®Â² Ã Â®ÂµÃ Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®ÂªÃ Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯Â Ã Â®Â®Ã Â®Å¸Ã Â¯ÂÃ Â®Å¸Ã Â¯ÂÃ Â®Â®Ã Â¯â€¡ Ã Â®ÂªÃ Â¯Å Ã Â®Â°Ã Â¯ÂÃ Â®Â¨Ã Â¯ÂÃ Â®Â¤Ã Â¯ÂÃ Â®â€¢Ã Â®Â¿Ã Â®Â©Ã Â¯ÂÃ Â®Â±Ã Â®Â©.", ml: "Ã Â´Â¤Ã Â´Â¿Ã Â´Â°Ã Â´Â¯Ã ÂµÂ½ Ã Â´ÂµÃ Â´Â¿Ã Â´ÂªÃ ÂµÂÃ Â´Â²Ã Â´Â®Ã Â´Â¾Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã Â´Â¾Ã ÂµÂ» Ã Â´â€¢Ã Â´Â¾Ã Â´Â£Ã Â´Â¿Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´Â¨Ã ÂµÂÃ Â´Â¨Ã ÂµÂ; Ã Â´â€¢Ã ÂµÂÃ Â´Â±Ã Â´Å¡Ã ÂµÂÃ Â´Å¡Ã ÂµÂ Ã Â´Â¤Ã Â´Â¾Ã ÂµÂ½Ã Â´ÂªÃ ÂµÂÃ Â´ÂªÃ Â´Â°Ã ÂµÂÃ Â´Â¯Ã Â´â„¢Ã ÂµÂÃ Â´â„¢Ã ÂµÂ¾ Ã Â´Â®Ã Â´Â¾Ã Â´Â¤Ã ÂµÂÃ Â´Â°Ã Â´â€š Ã Â´Â¯Ã Âµâ€¹Ã Â´Å“Ã Â´Â¿Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´Â¨Ã ÂµÂÃ Â´Â¨Ã ÂµÂ." };
  const j = (l: "en" | "ta" | "ml", sep: string, and: string) => { const a = top.map((t) => FACTOR_TEXT[t.factor]![l]); return a.length > 1 ? a.slice(0, -1).join(sep) + and + a.at(-1) : a[0]; };
  return { en: `Recommended because of ${j("en", ", ", " and ")}.`, ta: `Ã Â®ÂªÃ Â®Â°Ã Â®Â¿Ã Â®Â¨Ã Â¯ÂÃ Â®Â¤Ã Â¯ÂÃ Â®Â°Ã Â¯Ë†Ã Â®â€¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â¾Ã Â®Â© Ã Â®â€¢Ã Â®Â¾Ã Â®Â°Ã Â®Â£Ã Â®Â®Ã Â¯Â: ${j("ta", ", ", " Ã Â®Â®Ã Â®Â±Ã Â¯ÂÃ Â®Â±Ã Â¯ÂÃ Â®Â®Ã Â¯Â ")}.`, ml: `Ã Â´Â¶Ã ÂµÂÃ Â´ÂªÃ Â´Â¾Ã ÂµÂ¼Ã Â´Â¶Ã Â´Â¯Ã ÂµÂÃ Â´Å¸Ã Âµâ€  Ã Â´â€¢Ã Â´Â¾Ã Â´Â°Ã Â´Â£Ã Â´â€š: ${j("ml", ", ", ", ")}.` };
}

export function completeness(p: any, pref: any, photoCount: number) {
  const checks: [string, boolean, { en: string; ta: string; ml: string }][] = [
    ["photo", photoCount > 0, { en: "Add at least one clear photo", ta: "Ã Â®â€¢Ã Â¯ÂÃ Â®Â±Ã Â¯Ë†Ã Â®Â¨Ã Â¯ÂÃ Â®Â¤Ã Â®Â¤Ã Â¯Â Ã Â®â€™Ã Â®Â°Ã Â¯Â Ã Â®Â¤Ã Â¯â€ Ã Â®Â³Ã Â®Â¿Ã Â®ÂµÃ Â®Â¾Ã Â®Â© Ã Â®ÂªÃ Â¯ÂÃ Â®â€¢Ã Â¯Ë†Ã Â®ÂªÃ Â¯ÂÃ Â®ÂªÃ Â®Å¸Ã Â®Â®Ã Â¯Â Ã Â®Å¡Ã Â¯â€¡Ã Â®Â°Ã Â¯ÂÃ Â®â€¢Ã Â¯ÂÃ Â®â€¢Ã Â®ÂµÃ Â¯ÂÃ Â®Â®Ã Â¯Â", ml: "Ã Â´â€¢Ã ÂµÂÃ Â´Â±Ã Â´Å¾Ã ÂµÂÃ Â´Å¾Ã Â´Â¤Ã ÂµÂ Ã Â´â€™Ã Â´Â°Ã ÂµÂ Ã Â´ÂµÃ ÂµÂÃ Â´Â¯Ã Â´â€¢Ã ÂµÂÃ Â´Â¤Ã Â´Â®Ã Â´Â¾Ã Â´Â¯ Ã Â´Â«Ã Âµâ€¹Ã Â´Å¸Ã ÂµÂÃ Â´Å¸Ã Âµâ€¹ Ã Â´Å¡Ã Âµâ€¡Ã ÂµÂ¼Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´â€¢" }],
    ["about", (p.aboutMe ?? "").length >= 80, { en: "Write a few lines about yourself (80+ characters)", ta: "Ã Â®â€°Ã Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯Ë†Ã Â®ÂªÃ Â¯Â Ã Â®ÂªÃ Â®Â±Ã Â¯ÂÃ Â®Â±Ã Â®Â¿ Ã Â®Å¡Ã Â®Â¿Ã Â®Â² Ã Â®ÂµÃ Â®Â°Ã Â®Â¿Ã Â®â€¢Ã Â®Â³Ã Â¯Â Ã Â®Å½Ã Â®Â´Ã Â¯ÂÃ Â®Â¤Ã Â¯ÂÃ Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯Â", ml: "Ã Â´Â¨Ã Â´Â¿Ã Â´â„¢Ã ÂµÂÃ Â´â„¢Ã Â´Â³Ã Âµâ€ Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´Â±Ã Â´Â¿Ã Â´Å¡Ã ÂµÂÃ Â´Å¡Ã ÂµÂ Ã Â´â€¢Ã ÂµÂÃ Â´Â±Ã Â´Å¡Ã ÂµÂÃ Â´Å¡Ã ÂµÂ Ã Â´ÂµÃ Â´Â°Ã Â´Â¿Ã Â´â€¢Ã ÂµÂ¾ Ã Â´Å½Ã Â´Â´Ã ÂµÂÃ Â´Â¤Ã ÂµÂÃ Â´â€¢" }],
    ["education", !!(p.institution && p.fieldOfStudy), { en: "Add your college and field of study", ta: "Ã Â®â€¢Ã Â®Â²Ã Â¯ÂÃ Â®Â²Ã Â¯â€šÃ Â®Â°Ã Â®Â¿ Ã Â®Â®Ã Â®Â±Ã Â¯ÂÃ Â®Â±Ã Â¯ÂÃ Â®Â®Ã Â¯Â Ã Â®ÂªÃ Â®Å¸Ã Â®Â¿Ã Â®ÂªÃ Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®Â¤Ã Â¯Â Ã Â®Â¤Ã Â¯ÂÃ Â®Â±Ã Â¯Ë†Ã Â®Â¯Ã Â¯Ë†Ã Â®Å¡Ã Â¯Â Ã Â®Å¡Ã Â¯â€¡Ã Â®Â°Ã Â¯ÂÃ Â®â€¢Ã Â¯ÂÃ Â®â€¢Ã Â®ÂµÃ Â¯ÂÃ Â®Â®Ã Â¯Â", ml: "Ã Â´â€¢Ã Âµâ€¹Ã Â´Â³Ã Âµâ€¡Ã Â´Å“Ã ÂµÂÃ Â´â€š Ã Â´ÂªÃ Â´Â Ã Â´Â¨Ã Â´Â®Ã Âµâ€¡Ã Â´â€“Ã Â´Â²Ã Â´Â¯Ã ÂµÂÃ Â´â€š Ã Â´Å¡Ã Âµâ€¡Ã ÂµÂ¼Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´â€¢" }],
    ["work", !!p.employer, { en: "Add your employer", ta: "Ã Â®ÂªÃ Â®Â£Ã Â®Â¿Ã Â®Â¯Ã Â®Â¿Ã Â®Å¸Ã Â®Â¤Ã Â¯ÂÃ Â®Â¤Ã Â¯Ë†Ã Â®Å¡Ã Â¯Â Ã Â®Å¡Ã Â¯â€¡Ã Â®Â°Ã Â¯ÂÃ Â®â€¢Ã Â¯ÂÃ Â®â€¢Ã Â®ÂµÃ Â¯ÂÃ Â®Â®Ã Â¯Â", ml: "Ã Â´Å“Ã Âµâ€¹Ã Â´Â²Ã Â´Â¿Ã Â´Â¸Ã ÂµÂÃ Â´Â¥Ã Â´Â²Ã Â´â€š Ã Â´Å¡Ã Âµâ€¡Ã ÂµÂ¼Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´â€¢" }],
    ["family", !!(p.fatherOccupation || p.motherOccupation || p.familyBackground), { en: "Share some family details", ta: "Ã Â®â€¢Ã Â¯ÂÃ Â®Å¸Ã Â¯ÂÃ Â®Â®Ã Â¯ÂÃ Â®Âª Ã Â®ÂµÃ Â®Â¿Ã Â®ÂµÃ Â®Â°Ã Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯Ë†Ã Â®ÂªÃ Â¯Â Ã Â®ÂªÃ Â®â€¢Ã Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯Â", ml: "Ã Â´â€¢Ã ÂµÂÃ Â´Å¸Ã ÂµÂÃ Â´â€šÃ Â´Â¬ Ã Â´ÂµÃ Â´Â¿Ã Â´ÂµÃ Â´Â°Ã Â´â„¢Ã ÂµÂÃ Â´â„¢Ã ÂµÂ¾ Ã Â´ÂªÃ Â´â„¢Ã ÂµÂÃ Â´â€¢Ã Â´Â¿Ã Â´Å¸Ã ÂµÂÃ Â´â€¢" }],
    ["preferences", !!pref, { en: "Set your partner preferences", ta: "Ã Â®ÂµÃ Â®Â¾Ã Â®Â´Ã Â¯ÂÃ Â®â€¢Ã Â¯ÂÃ Â®â€¢Ã Â¯Ë†Ã Â®Â¤Ã Â¯Â Ã Â®Â¤Ã Â¯ÂÃ Â®Â£Ã Â¯Ë† Ã Â®ÂµÃ Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®ÂªÃ Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯Ë† Ã Â®â€¦Ã Â®Â®Ã Â¯Ë†Ã Â®â€¢Ã Â¯ÂÃ Â®â€¢Ã Â®ÂµÃ Â¯ÂÃ Â®Â®Ã Â¯Â", ml: "Ã Â´ÂªÃ Â´â„¢Ã ÂµÂÃ Â´â€¢Ã Â´Â¾Ã Â´Â³Ã Â´Â¿ Ã Â´Â¤Ã Â´Â¾Ã ÂµÂ½Ã Â´ÂªÃ ÂµÂÃ Â´ÂªÃ Â´Â°Ã ÂµÂÃ Â´Â¯Ã Â´â„¢Ã ÂµÂÃ Â´â„¢Ã ÂµÂ¾ Ã Â´Â¸Ã Â´Å“Ã ÂµÂÃ Â´Å“Ã Â´Â®Ã Â´Â¾Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´â€¢" }],
    ["prefDetail", !!(pref && (pref.qualifications?.length || pref.states?.length || pref.motherTongues?.length)), { en: "Add education, location or language preferences", ta: "Ã Â®â€¢Ã Â®Â²Ã Â¯ÂÃ Â®ÂµÃ Â®Â¿, Ã Â®â€¡Ã Â®Å¸Ã Â®Â®Ã Â¯Â Ã Â®â€¦Ã Â®Â²Ã Â¯ÂÃ Â®Â²Ã Â®Â¤Ã Â¯Â Ã Â®Â®Ã Â¯Å Ã Â®Â´Ã Â®Â¿ Ã Â®ÂµÃ Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®ÂªÃ Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯Ë†Ã Â®Å¡Ã Â¯Â Ã Â®Å¡Ã Â¯â€¡Ã Â®Â°Ã Â¯ÂÃ Â®â€¢Ã Â¯ÂÃ Â®â€¢Ã Â®ÂµÃ Â¯ÂÃ Â®Â®Ã Â¯Â", ml: "Ã Â´ÂµÃ Â´Â¿Ã Â´Â¦Ã ÂµÂÃ Â´Â¯Ã Â´Â¾Ã Â´Â­Ã ÂµÂÃ Â´Â¯Ã Â´Â¾Ã Â´Â¸Ã Â´â€š, Ã Â´Â¸Ã ÂµÂÃ Â´Â¥Ã Â´Â²Ã Â´â€š Ã Â´â€¦Ã Â´Â²Ã ÂµÂÃ Â´Â²Ã Âµâ€ Ã Â´â„¢Ã ÂµÂÃ Â´â€¢Ã Â´Â¿Ã ÂµÂ½ Ã Â´Â­Ã Â´Â¾Ã Â´Â·Ã Â´Â¾ Ã Â´Â¤Ã Â´Â¾Ã ÂµÂ½Ã Â´ÂªÃ ÂµÂÃ Â´ÂªÃ Â´Â°Ã ÂµÂÃ Â´Â¯Ã Â´â„¢Ã ÂµÂÃ Â´â„¢Ã ÂµÂ¾ Ã Â´Å¡Ã Âµâ€¡Ã ÂµÂ¼Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´â€¢" }],
    ["lifestyle", !!(p.lifestyle && Object.keys(p.lifestyle).filter((k) => k !== "shareHoroscope").length), { en: "Add lifestyle details (optional)", ta: "Ã Â®ÂµÃ Â®Â¾Ã Â®Â´Ã Â¯ÂÃ Â®â€¢Ã Â¯ÂÃ Â®â€¢Ã Â¯Ë† Ã Â®Â®Ã Â¯ÂÃ Â®Â±Ã Â¯Ë† Ã Â®ÂµÃ Â®Â¿Ã Â®ÂµÃ Â®Â°Ã Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯Â (Ã Â®ÂµÃ Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®ÂªÃ Â®Â®Ã Â¯Â)", ml: "Ã Â´Å“Ã Âµâ‚¬Ã Â´ÂµÃ Â´Â¿Ã Â´Â¤Ã Â´Â¶Ã ÂµË†Ã Â´Â²Ã Â´Â¿ Ã Â´ÂµÃ Â´Â¿Ã Â´ÂµÃ Â´Â°Ã Â´â„¢Ã ÂµÂÃ Â´â„¢Ã ÂµÂ¾ (Ã Â´ÂÃ Â´Å¡Ã ÂµÂÃ Â´â€ºÃ Â´Â¿Ã Â´â€¢Ã Â´â€š)" }],
  ];
  const base = 20; // required fields are always present
  const score = Math.round(base + (80 * checks.filter((c) => c[1]).length) / checks.length);
  return { score, missing: checks.filter((c) => !c[1]).map((c) => ({ key: c[0], tip: c[2] })) };
}

export function makeMatrimony(db: Db, notifier: Notifier, ai: Ai) {
  async function ent(userId: string) {
    // Administrators have full access to every matrimony feature without a plan.
    if ((await db.query(`SELECT 1 FROM "UserRole" WHERE "userId"=$1 AND role='ADMIN'`, [userId])).length) return { legacy: true, ai: true, admin: true };
    const subs = await db.query(`SELECT "planCode" FROM "UserSubscription" WHERE "userId"=$1 AND status='ACTIVE' AND "expiresAt">now()`, [userId]);
    return { legacy: subs.length > 0, ai: subs.some((s) => s.planCode === "AI_MATRIMONY") };
  }
  async function requirePlan(c: Ctx, level: "legacy" | "ai") {
    const e = await ent(c.user!.id);
    if (!(level === "ai" ? e.ai : e.legacy)) throw new HttpError(402, level === "ai" ? "AI_PLAN_REQUIRED" : "PLAN_REQUIRED", level === "ai" ? "This feature needs the AI Matrimony plan (Ã¢â€šÂ¹300/month)." : "Searching and viewing profiles needs a Legacy Search (Ã¢â€šÂ¹100/month) or AI Matrimony plan.");
    return e;
  }
  async function myProfile(userId: string) { return db.one(`SELECT *, to_char("dateOfBirth",'YYYY-MM-DD') AS dob FROM "MatrimonyProfile" WHERE "userId"=$1 AND "deletedAt" IS NULL`, [userId]); }
  async function requireOwnApproved(userId: string) {
    const p = await myProfile(userId);
    if (!p) throw bad("NO_PROFILE", "Create your matrimony profile first.");
    if (p.status !== "APPROVED") throw forbidden("PROFILE_NOT_APPROVED", "Your profile must be approved before you can send interests.");
    return p;
  }
  async function blockedBetween(a: string, b: string) {
    return !!(await db.one(`SELECT 1 FROM "UserBlock" WHERE ("blockerId"=$1 AND "blockedId"=$2) OR ("blockerId"=$2 AND "blockedId"=$1)`, [a, b]));
  }
  async function accepted(profileA: string, profileB: string) {
    return !!(await db.one(`SELECT 1 FROM "ProfileInterest" WHERE status='ACCEPTED' AND (("senderId"=$1 AND "receiverId"=$2) OR ("senderId"=$2 AND "receiverId"=$1))`, [profileA, profileB]));
  }
  async function consent(userId: string, purpose: string) {
    const r = await db.one(`SELECT granted FROM "ConsentRecord" WHERE "userId"=$1 AND purpose=$2 ORDER BY "createdAt" DESC LIMIT 1`, [userId, purpose]);
    return r?.granted === true;
  }

  /** What a given viewer may see of a profile. Never: DOB, phone, email, exact address. */
  async function present(p: any, viewer: { userId: string; profileId: string | null; subscribed: boolean }, full: boolean) {
    const own = p.userId === viewer.userId;
    const isAccepted = !own && viewer.profileId ? await accepted(viewer.profileId, p.id) : false;
    const canSee = (vis: string) => own || (vis === "EVERYONE_SIGNED_IN") || (vis === "SUBSCRIBERS" && viewer.subscribed) || (vis === "ACCEPTED_INTERESTS" && isAccepted);
    const photos = canSee(p.photoVisibility)
      ? await db.query(`SELECT id, "isPrimary" FROM "ProfilePhoto" WHERE "profileId"=$1 AND "deletedAt" IS NULL AND (status='APPROVED' OR $2) ORDER BY "isPrimary" DESC, "sortOrder"`, [p.id, own])
      : [];
    const showSensitive = own || (p.showSensitive && (await consent(p.userId, "SENSITIVE_FIELDS_DISPLAY")));
    const card: any = {
      id: p.id, publicCode: p.publicCode, displayName: p.displayName, gender: p.gender, age: ageFrom(p.dob), heightCm: p.heightCm, maritalStatus: p.maritalStatus,
      motherTongue: p.motherTongue, district: p.district, state: p.state, currentCity: p.currentCity, country: p.country,
      qualification: p.qualification, occupation: p.occupation, verified: !!p.verifiedAt,
      photo: photos[0] ? signedUrl("/api/media/photos", photos[0].id) : null, photosHidden: !canSee(p.photoVisibility) && p.photoVisibility !== "ONLY_ME",
    };
    if (!full) return card;
    const h = p.lifestyle?.shareHoroscope !== false ? await db.one(`SELECT rasi, nakshatra FROM "HoroscopeProfile" WHERE "userId"=$1`, [p.userId]) : null;
    return {
      ...card,
      photos: photos.map((x) => signedUrl("/api/media/photos", x.id)),
      createdBy: p.createdBy,
      institution: p.institution, fieldOfStudy: p.fieldOfStudy, employer: p.employer, aboutMe: p.aboutMe,
      fatherOccupation: p.fatherOccupation, motherOccupation: p.motherOccupation, siblings: p.siblings, familyBackground: p.familyBackground,
      lifestyle: p.lifestyle ? Object.fromEntries(Object.entries(p.lifestyle).filter(([k]) => k !== "shareHoroscope")) : null,
      religion: showSensitive ? p.religion : undefined, community: showSensitive ? p.community : undefined, subCaste: showSensitive ? p.subCaste : undefined, annualIncomeLakh: showSensitive ? p.annualIncomeLakh : undefined,
      horoscope: h ? { rasi: h.rasi, nakshatra: h.nakshatra, rasiName: RASIS[h.rasi - 1], nakshatraName: NAKSHATRAS[h.nakshatra - 1] } : null,
      interestAccepted: isAccepted,
    };
  }

  function readProfile(body: any, partial: boolean) {
    const v = new V(body); const o = { optional: partial };
    const out = {
      displayName: v.str("displayName", { ...o, min: 2, max: 80 }),
      createdBy: v.oneOf("createdBy", ["SELF", "FATHER", "MOTHER", "BROTHER", "SISTER", "UNCLE", "AUNT", "GUARDIAN", "OTHER_RELATIVE", "FRIEND"] as const, o),
      gender: v.oneOf("gender", ["FEMALE", "MALE", "OTHER"] as const, o),
      dateOfBirth: v.date("dateOfBirth", o), heightCm: v.int("heightCm", { ...o, min: 120, max: 230 }), maritalStatus: v.oneOf("maritalStatus", MARITAL, o),
      religion: v.oneOf("religion", RELIGIONS, { optional: true }), community: v.str("community", { optional: true, max: 80 }), subCaste: v.str("subCaste", { optional: true, max: 80 }),
      motherTongue: v.oneOf("motherTongue", MOTHER_TONGUES, o), country: v.str("country", { ...o, re: /^[A-Z]{2}$/ }), state: v.str("state", { ...o, max: 80 }),
      district: v.str("district", { ...o, max: 80 }), currentCity: v.str("currentCity", { ...o, max: 80 }), qualification: v.str("qualification", { ...o, max: 80 }),
      institution: v.str("institution", { optional: true, max: 160 }), fieldOfStudy: v.str("fieldOfStudy", { optional: true, max: 80 }),
      occupation: v.str("occupation", { ...o, max: 80 }), employer: v.str("employer", { optional: true, max: 120 }), annualIncomeLakh: v.int("annualIncomeLakh", { optional: true, min: 0, max: 10000 }),
      fatherOccupation: v.str("fatherOccupation", { optional: true, max: 80 }), motherOccupation: v.str("motherOccupation", { optional: true, max: 80 }),
      siblings: v.str("siblings", { optional: true, max: 200 }), familyBackground: v.str("familyBackground", { optional: true, max: 1000 }), aboutMe: v.str("aboutMe", { optional: true, max: 2000 }),
      profileVisibility: v.oneOf("profileVisibility", VIS, { optional: true }), photoVisibility: v.oneOf("photoVisibility", VIS, { optional: true }), showSensitive: v.bool("showSensitive", { optional: true }),
    };
    const ls = body?.lifestyle;
    const lifestyle = ls && typeof ls === "object" ? Object.fromEntries(Object.entries(ls).filter(([k, val]) => ["diet", "smoking", "drinking", "hobbies", "shareHoroscope"].includes(k) && (typeof val === "string" ? val.length <= 200 : typeof val === "boolean"))) : undefined;
    v.done();
    if (out.dateOfBirth && out.gender && ageFrom(out.dateOfBirth) < MIN_AGE[out.gender]) throw bad("VALIDATION", `Minimum age is ${MIN_AGE[out.gender]} for this profile.`, { dateOfBirth: "BELOW_LEGAL_AGE" });
    return { ...out, lifestyle };
  }

  async function upsertPrefs(profileId: string, body: any) {
    const v = new V(body);
    const p = {
      ageMin: v.int("ageMin", { min: 18, max: 99 }), ageMax: v.int("ageMax", { min: 18, max: 99 }), heightMinCm: v.int("heightMinCm", { optional: true, min: 120, max: 230 }), heightMaxCm: v.int("heightMaxCm", { optional: true, min: 120, max: 230 }),
      maritalStatuses: v.strArr("maritalStatuses", { values: MARITAL }), qualifications: v.strArr("qualifications"), occupations: v.strArr("occupations"),
      states: v.strArr("states"), districts: v.strArr("districts"), motherTongues: v.strArr("motherTongues"), religions: v.strArr("religions"), notes: v.str("notes", { optional: true, max: 1000 }),
      casteNoBar: v.bool("casteNoBar", { optional: true }) ?? true, communities: v.strArr("communities", { max: 100 }),
    };
    if (!p.casteNoBar && !p.communities.length) throw bad("VALIDATION", "Choose at least one community, or select Ã¢â‚¬Å“Caste no barÃ¢â‚¬Â.", { communities: "REQUIRED" });
    v.done();
    if (p.ageMax < p.ageMin) throw bad("VALIDATION", "Maximum age must be at least the minimum age.", { ageMax: "INVALID" });
    await db.query(`INSERT INTO "MatrimonyPreference"("profileId","ageMin","ageMax","heightMinCm","heightMaxCm","maritalStatuses",qualifications,occupations,states,districts,"motherTongues",religions,notes,"casteNoBar",communities)
      VALUES ($1,$2,$3,$4,$5,$6::"MaritalStatus"[],$7,$8,$9,$10,$11,$12,$13,$14,$15) ON CONFLICT ("profileId") DO UPDATE SET "ageMin"=EXCLUDED."ageMin","ageMax"=EXCLUDED."ageMax","heightMinCm"=EXCLUDED."heightMinCm","heightMaxCm"=EXCLUDED."heightMaxCm",
      "maritalStatuses"=EXCLUDED."maritalStatuses",qualifications=EXCLUDED.qualifications,occupations=EXCLUDED.occupations,states=EXCLUDED.states,districts=EXCLUDED.districts,"motherTongues"=EXCLUDED."motherTongues",religions=EXCLUDED.religions,notes=EXCLUDED.notes,"casteNoBar"=EXCLUDED."casteNoBar",communities=EXCLUDED.communities,"updatedAt"=now()`,
      [profileId, p.ageMin, p.ageMax, p.heightMinCm ?? null, p.heightMaxCm ?? null, p.maritalStatuses, p.qualifications, p.occupations, p.states, p.districts, p.motherTongues, p.religions, p.notes ?? null, p.casteNoBar, p.casteNoBar ? [] : p.communities]);
  }
  const PREF_SQL = `SELECT "ageMin","ageMax","heightMinCm","heightMaxCm","maritalStatuses"::text[] AS "maritalStatuses",qualifications,occupations,states,districts,"motherTongues",religions,notes,"casteNoBar",communities FROM "MatrimonyPreference" WHERE "profileId"=$1`;

  async function refreshCompleteness(profileId: string) {
    const p = await db.one(`SELECT * FROM "MatrimonyProfile" WHERE id=$1`, [profileId]);
    const pref = await db.one(PREF_SQL, [profileId]);
    const n = await db.one(`SELECT count(*)::int AS n FROM "ProfilePhoto" WHERE "profileId"=$1 AND "deletedAt" IS NULL`, [profileId]);
    const c = completeness(p, pref, n!.n);
    await db.query(`UPDATE "MatrimonyProfile" SET completeness=$2 WHERE id=$1`, [profileId, c.score]);
    return c;
  }

  /** Porutham between the viewer and a profile, from both members' saved birth details. */
  async function jathagamCompatibility(viewerId: string, me: any, p: any, tradition: "TAMIL" | "KERALA") {
    if (p.lifestyle?.shareHoroscope === false) return { available: false, reason: "NOT_SHARED" };
    const load = (uid: string) => db.one(`SELECT b.gender, to_char(b."dateOfBirth",'YYYY-MM-DD') AS dob, to_char(b."birthTime",'HH24:MI') AS time, b."birthTimeKnown", b."placeName", b.latitude, b.longitude, b.timezone,
        h.rasi, h.nakshatra, h.pada, h.chart FROM "UserBirthDetails" b JOIN "HoroscopeProfile" h ON h."userId"=b."userId" WHERE b."userId"=$1`, [uid]);
    const mine = await load(viewerId), theirs = await load(p.userId);
    if (!mine) return { available: false, reason: "NO_MY_BIRTH" };
    if (!theirs) return { available: false, reason: "NO_THEIR_BIRTH" };
    const myGender = me?.gender ?? mine.gender;
    if (myGender === p.gender) return { available: false, reason: "SAME_GENDER" };
    const person = (x: any, name: string): PersonInput => ({ name, dateOfBirth: x.dob, birthTime: x.time, birthPlace: { name: x.placeName, latitude: Number(x.latitude), longitude: Number(x.longitude), timezone: x.timezone }, rasi: x.rasi, nakshatra: x.nakshatra, pada: x.pada });
    const iAmBride = myGender === "FEMALE";
    const myName = me?.displayName ?? "You";
    const bride = iAmBride ? person(mine, myName) : person(theirs, p.displayName), groom = iAmBride ? person(theirs, p.displayName) : person(mine, myName);
    const r = matchPorutham({ tradition, bride, groom }, { today: istDate(new Date()) });
    if (!r.ok) return { available: false, reason: "INVALID", errors: r.errors.map((e) => e.code) };
    const chart = (x: any) => ({ ...x.chart, lagna: x.birthTimeKnown ? x.chart.lagna : null });
    // The full 10-porutham check is a Ã¢â€šÂ¹10 purchase (free first time / for admins); the two rasi charts are always shown.
    const paid = await db.one(`SELECT id FROM "HoroscopeAnalysis" WHERE "userId"=$1 AND "profileId"=$2 AND tradition=$3 AND status='PAID' ORDER BY "paidAt" DESC LIMIT 1`, [viewerId, p.id, tradition]);
    if (!paid) return { available: true, locked: true, tradition, myRole: iAmBride ? "bride" : "groom", charts: { mine: chart(mine), theirs: chart(theirs) },
      stars: { bride: r.bride, groom: r.groom } };
    return {
      available: true, locked: false, analysisId: paid.id, tradition, myRole: iAmBride ? "bride" : "groom", result: r, verdict: verdict(r),
      reasons: Object.fromEntries((["en", "ta", "ml"] as const).map((l) => [l, Object.fromEntries(r.poruthams.map((x) => [x.code, explainPorutham(x, l)]))])),
      notes: Object.fromEntries((["en", "ta", "ml"] as const).map((l) => [l, [...(r.bride.nakshatra === r.groom.nakshatra ? [NOTE_TEXT[l].sameStar] : []), NOTE_TEXT[l].fullChart]])),
      charts: { mine: chart(mine), theirs: chart(theirs) },
    };
  }

  // Candidate pool visible in search for a viewer
  const VISIBLE = `p.status='APPROVED' AND p."deletedAt" IS NULL AND p."pausedAt" IS NULL AND p."profileVisibility" IN ('EVERYONE_SIGNED_IN','SUBSCRIBERS')
    AND p."userId"<>$1 AND NOT EXISTS (SELECT 1 FROM "IgnoredProfile" i WHERE i."userId"=$1 AND i."profileId"=p.id) AND NOT EXISTS (SELECT 1 FROM "UserBlock" b WHERE (b."blockerId"=$1 AND b."blockedId"=p."userId") OR (b."blockerId"=p."userId" AND b."blockedId"=$1))
    AND EXISTS (SELECT 1 FROM "User" u WHERE u.id=p."userId" AND u.status='ACTIVE')`;

  async function recommendations(userId: string) {
    const me = await myProfile(userId);
    if (!me) throw bad("NO_PROFILE", "Create your matrimony profile first.");
    const myPref = await db.one(PREF_SQL, [me.id]);
    const wantGender = me.gender === "FEMALE" ? "MALE" : me.gender === "MALE" ? "FEMALE" : null;
    const cands = await db.query(`SELECT p.*, to_char(p."dateOfBirth",'YYYY-MM-DD') AS "dateOfBirth", to_char(p."dateOfBirth",'YYYY-MM-DD') AS dob FROM "MatrimonyProfile" p WHERE ${VISIBLE} ${wantGender ? `AND p.gender=$2` : ""}
      ${myPref?.religions?.length ? `AND p.religion = ANY($${wantGender ? 3 : 2}::text[])` : ""}
      ${myPref && myPref.casteNoBar === false && myPref.communities?.length ? `AND p.community = ANY($${(wantGender ? 3 : 2) + (myPref?.religions?.length ? 1 : 0)}::text[])` : ""} ORDER BY p."updatedAt" DESC LIMIT 1000`,
      [userId, ...(wantGender ? [wantGender] : []), ...(myPref?.religions?.length ? [myPref.religions] : []), ...(myPref && myPref.casteNoBar === false && myPref.communities?.length ? [myPref.communities] : [])]);
    const scored = [];
    for (const cnd of cands) {
      const cp = await db.one(PREF_SQL, [cnd.id]);
      const s = scoreCandidate({ ...me, dateOfBirth: me.dob }, myPref, cnd, cp);
      scored.push({ cnd, ...s });
    }
    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, 20);
    const model = "rules-v1";
    for (const t of top)
      await db.query(`INSERT INTO "MatchRecommendation"("forProfileId","candidateId",score,factors,explanation,"modelVersion") VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT ("forProfileId","candidateId","modelVersion") DO UPDATE SET score=EXCLUDED.score, factors=EXCLUDED.factors, explanation=EXCLUDED.explanation, "createdAt"=CASE WHEN "MatchRecommendation".score<>EXCLUDED.score THEN now() ELSE "MatchRecommendation"."createdAt" END`,
        [me.id, t.cnd.id, t.score, JSON.stringify(t.factors), explain(t.factors), model]);
    return { me, count: top.length };
  }

  function routes(router: Router) {
    // Every signed-in matrimony route needs "General + Matrimony" access (admins always have it).
    const guard = (h: (c: Ctx) => unknown) => async (c: Ctx) => {
      if (c.user && !(await hasMatrimonyAccess(db, c.user.id))) throw new HttpError(403, "MATRIMONY_ACCESS", "Matrimony is not enabled for your account. Please contact Saptara support.");
      return h(c);
    };
    const r = new Proxy(router, { get(t, k) {
      const v = (t as any)[k];
      if (typeof k === "string" && ["get", "post", "put", "patch", "del"].includes(k)) return (p: string, h: any, o?: any) => v.call(t, p, o?.auth ? guard(h) : h, o);
      return typeof v === "function" ? v.bind(t) : v;
    } }) as Router;

    r.get("/api/matrimony/communities", async () => ({ motherTongues: MOTHER_TONGUES, religions: RELIGIONS, communities: COMMUNITIES }), { auth: true });

    // Ã¢â€â‚¬Ã¢â€â‚¬ ignored profiles: hidden from this member's search and recommendations (can be undone)
    r.get("/api/matrimony/ignored", async (c) => {
      const e = await ent(c.user!.id); const me = await myProfile(c.user!.id);
      const rows = await db.query(`SELECT p.*, to_char(p."dateOfBirth",'YYYY-MM-DD') AS dob, i."createdAt" AS "ignoredAt" FROM "IgnoredProfile" i JOIN "MatrimonyProfile" p ON p.id=i."profileId" WHERE i."userId"=$1 AND p."deletedAt" IS NULL AND p."pausedAt" IS NULL ORDER BY i."createdAt" DESC`, [c.user!.id]);
      return Promise.all(rows.map(async (p) => ({ ...(await present(p, { userId: c.user!.id, profileId: me?.id ?? null, subscribed: e.legacy }, false)), ignoredAt: p.ignoredAt })));
    }, { auth: true });
    r.post("/api/matrimony/ignored", async (c) => {
      const v = new V(c.body); const profileId = v.str("profileId", { re: /^[0-9a-f-]{36}$/ }); v.done();
      const p = await db.one(`SELECT "userId" FROM "MatrimonyProfile" WHERE id=$1`, [profileId]);
      if (!p || p.userId === c.user!.id) throw notFound();
      await db.query(`INSERT INTO "IgnoredProfile"("userId","profileId") VALUES ($1,$2) ON CONFLICT DO NOTHING`, [c.user!.id, profileId]);
      await db.query(`DELETE FROM "ShortlistedProfile" WHERE "userId"=$1 AND "profileId"=$2`, [c.user!.id, profileId]);
      return { ok: true };
    }, { auth: true });
    
    r.del("/api/matrimony/ignored/:profileId", async (c) => {
      await db.query(
        `DELETE FROM "IgnoredProfile"
         WHERE "userId"=$1 AND "profileId"=$2`,
        [c.user!.id, c.params.profileId]
      );
      return { ok: true };
    }, { auth: true });


    // Delete only the Matrimony profile; preserve the Saptara account and astrology data.
    r.del("/api/matrimony/profile", async (c) => {
      const userId = c.user!.id;
      const p = await myProfile(userId);

      if (!p) return { ok: true };

      const photos = await db.query(
        `SELECT "storageKey" FROM "ProfilePhoto" WHERE "profileId"=$1`,
        [p.id]
      );

      await db.tx(async (t) => {
        await t.query(
          `DELETE FROM "MemberMessage"
           WHERE "senderProfileId"=$1
           OR "interestId" IN (
             SELECT id FROM "ProfileInterest"
             WHERE "senderId"=$1 OR "receiverId"=$1
           )`,
          [p.id]
        );

                          await t.query(
            `DELETE FROM "ProfileView"
           WHERE "profileId"=$1 OR "viewerId"=$1`,
          [p.id]
        );

        await t.query(
          `DELETE FROM "IgnoredProfile"
           WHERE "profileId"=$1`,
          [p.id]
        );

        await t.query(
          `DELETE FROM "AiAnalysis"
           WHERE "userId"=$1 AND "subjectId"=$2`,
          [userId, p.id]
        );

        await t.query(
          `DELETE FROM "MatrimonyProfile"
           WHERE id=$1 AND "userId"=$2`,
          [p.id, userId]
        );
      });

      for (const photo of photos) {
        await deleteFile(photo.storageKey);
      }

      return { ok: true };
    }, { auth: true });
    r.post("/api/matrimony/profile/pause", async (c) => {
      const p = await myProfile(c.user!.id);
      if (!p || p.status !== "APPROVED") throw bad("PROFILE_NOT_APPROVED", "Only an approved profile can be paused.");
      await db.query(`UPDATE "MatrimonyProfile" SET "pausedAt"=now(), "updatedAt"=now() WHERE id=$1 AND "userId"=$2 AND "deletedAt" IS NULL`, [p.id, c.user!.id]);
      return { ok: true, paused: true };
    }, { auth: true });

    r.post("/api/matrimony/profile/reactivate", async (c) => {
      const p = await myProfile(c.user!.id);
      if (!p || p.status !== "APPROVED") throw bad("PROFILE_NOT_APPROVED", "Only an approved profile can be reactivated.");
      await db.query(`UPDATE "MatrimonyProfile" SET "pausedAt"=NULL, "updatedAt"=now() WHERE id=$1 AND "userId"=$2 AND "deletedAt" IS NULL`, [p.id, c.user!.id]);
      return { ok: true, paused: false };
    }, { auth: true });

    r.get("/api/matrimony/profile", async (c) => {
      const p = await myProfile(c.user!.id);
      if (!p) return { profile: null, entitlements: await ent(c.user!.id) };
      const pref = await db.one(PREF_SQL, [p.id]);
      const photos = await db.query(`SELECT id, "isPrimary", status, "sortOrder" FROM "ProfilePhoto" WHERE "profileId"=$1 AND "deletedAt" IS NULL ORDER BY "isPrimary" DESC, "sortOrder"`, [p.id]);
      const { dob, ...rest } = p;
      return { profile: { ...rest, dateOfBirth: dob, age: ageFrom(dob) }, preferences: pref, photos: photos.map((x) => ({ ...x, url: signedUrl("/api/media/photos", x.id) })),
        completeness: completeness(p, pref, photos.length), entitlements: await ent(c.user!.id) };
    }, { auth: true });

    r.put("/api/matrimony/profile", async (c) => {
      const existing = await myProfile(c.user!.id);
      const d = readProfile(c.body, !!existing);
      if (d.showSensitive && !(await consent(c.user!.id, "SENSITIVE_FIELDS_DISPLAY"))) {
        if (c.body.sensitiveConsent !== true) throw bad("CONSENT_REQUIRED", "Please confirm you agree to show religion, community and income to members.");
        await db.query(`INSERT INTO "ConsentRecord"("userId",purpose,granted,"noticeVersion",language,ip) VALUES ($1,'SENSITIVE_FIELDS_DISPLAY',true,'2026-11',$2,$3)`, [c.user!.id, c.user!.preferredLanguage, c.ip]);
      }
      const cols = Object.entries(d).filter(([, v]) => v !== undefined);
      let id: string;
      if (!existing) {
        const code = "SPT" + randomBytes(4).toString("hex").toUpperCase().slice(0, 6);
        const names = cols.map(([k]) => `"${k}"`).join(","), ph = cols.map((_, i) => `$${i + 3}`).join(",");
        const row = await db.one(`INSERT INTO "MatrimonyProfile"("userId","publicCode",${names}) VALUES ($1,$2,${ph}) RETURNING id`, [c.user!.id, code, ...cols.map(([, v]) => v)]);
        id = row!.id;
      } else {
        id = existing.id;
        const identityChanged = (d.displayName && d.displayName !== existing.displayName) || (d.dateOfBirth && d.dateOfBirth !== existing.dob) || (d.gender && d.gender !== existing.gender);
        const sets = cols.map(([k], i) => `"${k}"=$${i + 2}`).join(",");
        if (sets) await db.query(`UPDATE "MatrimonyProfile" SET ${sets}${identityChanged && existing.status === "APPROVED" ? `, status='PENDING_REVIEW', "verifiedAt"=NULL` : ""}, "updatedAt"=now() WHERE id=$1`, [id, ...cols.map(([, v]) => v)]);
      }
      if (c.body.preferences) await upsertPrefs(id, c.body.preferences);
      await refreshCompleteness(id);
      return (await (r.routes.find((x) => x.method === "GET" && x.re.test("/api/matrimony/profile"))!.handler(c)));
    }, { auth: true });

    r.put("/api/matrimony/preferences", async (c) => {
      const p = await myProfile(c.user!.id); if (!p) throw bad("NO_PROFILE", "Create your profile first.");
      await upsertPrefs(p.id, c.body); await refreshCompleteness(p.id);
      return db.one(PREF_SQL, [p.id]);
    }, { auth: true });

    r.post("/api/matrimony/profile/submit", async (c) => {
      const p = await myProfile(c.user!.id); if (!p) throw bad("NO_PROFILE", "Create your profile first.");
      if (c.body?.visibilityConsent !== true) throw bad("CONSENT_REQUIRED", "Please agree to show your profile to other members.");
      await db.query(`INSERT INTO "ConsentRecord"("userId",purpose,granted,"noticeVersion",language,ip) VALUES ($1,'MATRIMONY_PROFILE_VISIBILITY',true,'2026-11',$2,$3)`, [c.user!.id, c.user!.preferredLanguage, c.ip]);
      if (!["DRAFT", "REJECTED"].includes(p.status)) return { status: p.status };
      await db.query(`UPDATE "MatrimonyProfile" SET status='PENDING_REVIEW', "rejectionReason"=NULL WHERE id=$1`, [p.id]);
      return { status: "PENDING_REVIEW" };
    }, { auth: true });

    // Ã¢â€â‚¬Ã¢â€â‚¬ photos (re-encoded: strips EXIF/GPS, max 1200px)
    r.post("/api/matrimony/photos", async (c) => {
      const p = await myProfile(c.user!.id); if (!p) throw bad("NO_PROFILE", "Create your profile first.");
      const n = await db.one(`SELECT count(*)::int AS n FROM "ProfilePhoto" WHERE "profileId"=$1 AND "deletedAt" IS NULL`, [p.id]);
      if (n!.n >= 8) throw bad("PHOTO_LIMIT", "You can upload up to 8 photos.");
      const buf = c.rawBody!;
      const magic = buf.subarray(0, 12).toString("hex");
      if (!(magic.startsWith("ffd8ff") || magic.startsWith("89504e47") || (magic.startsWith("52494646") && buf.subarray(8, 12).toString() === "WEBP"))) throw bad("BAD_IMAGE", "Upload a JPEG, PNG or WebP image.");
      let sharp: any;
      try { sharp = (await import("sharp")).default; } catch { throw new HttpError(503, "IMAGE_PROCESSING_UNAVAILABLE", "Photo uploads are temporarily unavailable."); }
      let out: Buffer, meta: any;
      try {
        const img = sharp(buf, { limitInputPixels: 40_000_000 }).rotate().resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true });
        out = await img.toBuffer(); meta = await sharp(out).metadata();
      } catch { throw bad("BAD_IMAGE", "This image could not be read."); }
      const row = await db.one(`INSERT INTO "ProfilePhoto"("profileId","storageKey","isPrimary","sortOrder",width,height) VALUES ($1,'pending',$2,$3,$4,$5) RETURNING id`, [p.id, n!.n === 0, n!.n, meta.width, meta.height]);
      const key = `photos/${p.id}/${row!.id}.jpg`;
      await saveFile(key, out);
      await db.query(`UPDATE "ProfilePhoto" SET "storageKey"=$2 WHERE id=$1`, [row!.id, key]);
      await refreshCompleteness(p.id);
      return { id: row!.id, url: signedUrl("/api/media/photos", row!.id), status: "PENDING_REVIEW" };
    }, { auth: true, raw: true, maxBody: 6_000_000, rate: ["photo", 10] });

    r.del("/api/matrimony/photos/:id", async (c) => {
      const ph = await db.one(`SELECT ph.* FROM "ProfilePhoto" ph JOIN "MatrimonyProfile" p ON p.id=ph."profileId" WHERE ph.id=$1 AND p."userId"=$2`, [c.params.id, c.user!.id]);
      if (!ph) throw notFound();
      await db.query(`UPDATE "ProfilePhoto" SET "deletedAt"=now(), "isPrimary"=false WHERE id=$1`, [ph.id]);
      await deleteFile(ph.storageKey);
      if (ph.isPrimary) await db.query(`UPDATE "ProfilePhoto" SET "isPrimary"=true WHERE id=(SELECT id FROM "ProfilePhoto" WHERE "profileId"=$1 AND "deletedAt" IS NULL ORDER BY "sortOrder" LIMIT 1)`, [ph.profileId]);
      await refreshCompleteness(ph.profileId);
      return { ok: true };
    }, { auth: true });
    r.post("/api/matrimony/photos/:id/primary", async (c) => {
      const ph = await db.one(`SELECT ph."profileId" FROM "ProfilePhoto" ph JOIN "MatrimonyProfile" p ON p.id=ph."profileId" WHERE ph.id=$1 AND p."userId"=$2 AND ph."deletedAt" IS NULL`, [c.params.id, c.user!.id]);
      if (!ph) throw notFound();
      await db.tx(async (t) => { await t.query(`UPDATE "ProfilePhoto" SET "isPrimary"=false WHERE "profileId"=$1`, [ph.profileId]); await t.query(`UPDATE "ProfilePhoto" SET "isPrimary"=true WHERE id=$1`, [c.params.id]); });
      return { ok: true };
    }, { auth: true });
    r.get("/api/media/photos/:id", async (c) => {
      if (!checkSigned("/api/media/photos", c.params.id, c.query.get("exp"), c.query.get("sig"))) throw forbidden("LINK_EXPIRED", "This image link has expired.");

      const ph = await db.one(`SELECT ph."storageKey", ph.status AS "photoStatus",
          p.id AS "profileId", p."userId", p.status AS "profileStatus",
          p."profileVisibility", p."photoVisibility", p."pausedAt", u.status AS "userStatus"
        FROM "ProfilePhoto" ph
        JOIN "MatrimonyProfile" p ON p.id=ph."profileId"
        JOIN "User" u ON u.id=p."userId"
        WHERE ph.id=$1 AND ph."deletedAt" IS NULL AND p."deletedAt" IS NULL`, [c.params.id]);

      if (!ph) throw notFound();

      const own = ph.userId === c.user!.id;
      const staff = (await db.query(
        `SELECT 1 FROM "UserRole" WHERE "userId"=$1 AND role IN ('ADMIN','MODERATOR')`,
        [c.user!.id]
      )).length > 0;

      if (!own && !staff) {
        if (ph.userStatus !== "ACTIVE" || ph.profileStatus !== "APPROVED" || ph.photoStatus !== "APPROVED" || ph.pausedAt) {
          throw notFound();
        }

        if (await blockedBetween(c.user!.id, ph.userId)) throw notFound();

        const me = await myProfile(c.user!.id);
        const isAccepted = !!(me && await accepted(me.id, ph.profileId));
        const access = await ent(c.user!.id);

        const canSeeProfile =
          ph.profileVisibility === "EVERYONE_SIGNED_IN" ||
          (ph.profileVisibility === "SUBSCRIBERS" && access.legacy) ||
          (ph.profileVisibility === "ACCEPTED_INTERESTS" && isAccepted);

        const canSeePhoto =
          ph.photoVisibility === "EVERYONE_SIGNED_IN" ||
          (ph.photoVisibility === "SUBSCRIBERS" && access.legacy) ||
          (ph.photoVisibility === "ACCEPTED_INTERESTS" && isAccepted);

        if (!canSeeProfile || !canSeePhoto) throw notFound();
      }

      const data = await readFile(ph.storageKey);
      if (!data) throw notFound();

      c.res.setHeader("Content-Type", "image/jpeg");
      c.res.setHeader("Cache-Control", "private, no-store");
      c.res.setHeader("Content-Disposition", "inline");
      c.res.end(data);
    }, { auth: true });

    // Ã¢â€â‚¬Ã¢â€â‚¬ search (Legacy plan or AI plan)
    r.get("/api/matrimony/search", async (c) => {
      const e = await requirePlan(c, "legacy");
      const q = c.query; const me = await myProfile(c.user!.id);
      const where: string[] = [VISIBLE]; const params: unknown[] = [c.user!.id];
      const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replace("?", `$${params.length}`)); };
      const gender = q.get("gender") ?? (me?.gender === "FEMALE" ? "MALE" : me?.gender === "MALE" ? "FEMALE" : null);
      if (gender && ["FEMALE", "MALE", "OTHER"].includes(gender)) add(`p.gender=?`, gender);
      const today = istDate(new Date());
      const num = (k: string, lo: number, hi: number) => { const n = Number(q.get(k)); return Number.isInteger(n) && n >= lo && n <= hi ? n : null; };
      const ageMin = num("ageMin", 18, 99), ageMax = num("ageMax", 18, 99);
      if (ageMin) add(`p."dateOfBirth" <= (?::date - make_interval(years => ${ageMin}))`, today);
      if (ageMax) add(`p."dateOfBirth" > (?::date - make_interval(years => ${ageMax + 1}))`, today);
      const hMin = num("heightMin", 120, 230), hMax = num("heightMax", 120, 230);
      if (hMin) add(`p."heightCm" >= ?`, hMin); if (hMax) add(`p."heightCm" <= ?`, hMax);
      for (const [k, col] of [["state", "state"], ["district", "district"], ["qualification", "qualification"], ["occupation", "occupation"], ["motherTongue", "motherTongue"], ["community", "community"]] as const) {
        const val = q.get(k); if (val && val.length <= 80) add(`lower(p."${col}") = lower(?)`, val);
      }
      const ms = q.get("maritalStatus"); if (ms && (MARITAL as readonly string[]).includes(ms)) add(`p."maritalStatus"=?::"MaritalStatus"`, ms);
      if (q.get("withPhoto") === "1") where.push(`EXISTS (SELECT 1 FROM "ProfilePhoto" x WHERE x."profileId"=p.id AND x.status='APPROVED' AND x."deletedAt" IS NULL)`);
      if (q.get("matchMyPreferences") === "1" && me) {
        const pref = await db.one(PREF_SQL, [me.id]);
        if (pref) {
          add(`p."dateOfBirth" <= (?::date - make_interval(years => ${pref.ageMin}))`, today);
          add(`p."dateOfBirth" > (?::date - make_interval(years => ${pref.ageMax + 1}))`, today);
          if (pref.heightMinCm) add(`p."heightCm" >= ?`, pref.heightMinCm);
          if (pref.heightMaxCm) add(`p."heightCm" <= ?`, pref.heightMaxCm);
          if (pref.states?.length) add(`p.state = ANY(?::text[])`, pref.states);
          if (pref.qualifications?.length) add(`p.qualification = ANY(?::text[])`, pref.qualifications);
          if (pref.motherTongues?.length) add(`p."motherTongue" = ANY(?::text[])`, pref.motherTongues);
          if (pref.maritalStatuses?.length) add(`p."maritalStatus"::text = ANY(?::text[])`, pref.maritalStatuses);
          if (pref.religions?.length) add(`p.religion = ANY(?::text[])`, pref.religions);
          if (pref.casteNoBar === false && pref.communities?.length) add(`p.community = ANY(?::text[])`, pref.communities);
        }
      }
      const page = Math.max(1, Math.min(50, Number(q.get("page")) || 1));
      const sort = q.get("sort") === "active" ? `u."lastLoginAt" DESC NULLS LAST` : `p."createdAt" DESC`;
      const rows = await db.query(`SELECT p.*, to_char(p."dateOfBirth",'YYYY-MM-DD') AS dob, count(*) OVER() AS total FROM "MatrimonyProfile" p JOIN "User" u ON u.id=p."userId" WHERE ${where.join(" AND ")} ORDER BY ${sort} LIMIT 20 OFFSET ${(page - 1) * 20}`, params);
      const lists = me ? new Map((await db.query(`SELECT "profileId", array_agg(kind::text) AS kinds FROM "ShortlistedProfile" WHERE "userId"=$1 GROUP BY "profileId"`, [c.user!.id])).map((x) => [x.profileId, x.kinds])) : new Map();
      const viewer = { userId: c.user!.id, profileId: me?.id ?? null, subscribed: e.legacy };
      return { page, total: Number(rows[0]?.total ?? 0), results: await Promise.all(rows.map(async (p) => ({ ...(await present(p, viewer, false)), lists: lists.get(p.id) ?? [] }))) };
    }, { auth: true, rate: ["search", 60] });

    // Ã¢â€šÂ¹10: full 10-porutham check with a shortlisted (or any visible) profile. Creates the analysis to pay for;
    // the partner's birth date, time and place are used for the calculation but never shown to the buyer.
    r.post("/api/matrimony/profiles/:code/porutham", async (c) => {
      const v = new V(c.body); const tradition = v.oneOf("tradition", ["TAMIL", "KERALA"] as const, { optional: true }) ?? "TAMIL"; v.done();
      const p = await db.one(`SELECT p.*, to_char(p."dateOfBirth",'YYYY-MM-DD') AS dob FROM "MatrimonyProfile" p WHERE p."publicCode"=$1 AND p.status='APPROVED' AND p."deletedAt" IS NULL AND p."pausedAt" IS NULL`, [c.params.code.toUpperCase()]);
      if (!p || p.userId === c.user!.id || (await blockedBetween(c.user!.id, p.userId))) throw notFound("Profile not found");
      const me = await myProfile(c.user!.id);
      const prior = await db.one(`SELECT id, status FROM "HoroscopeAnalysis" WHERE "userId"=$1 AND "profileId"=$2 AND tradition=$3 AND status IN ('PAID','AWAITING_PAYMENT') ORDER BY (status='PAID') DESC, "createdAt" DESC LIMIT 1`, [c.user!.id, p.id, tradition]);
      if (prior) return { analysisId: prior.id, status: prior.status };
      const load = (uid: string) => db.one(`SELECT b.gender, to_char(b."dateOfBirth",'YYYY-MM-DD') AS dob, to_char(b."birthTime",'HH24:MI') AS time, b."placeName", b.latitude, b.longitude, b.timezone, h.rasi, h.nakshatra, h.pada
        FROM "UserBirthDetails" b JOIN "HoroscopeProfile" h ON h."userId"=b."userId" WHERE b."userId"=$1`, [uid]);
      if (p.lifestyle?.shareHoroscope === false) throw bad("NOT_SHARED", "This member has not shared their horoscope.");
      const mine = await load(c.user!.id), theirs = await load(p.userId);
      if (!mine) throw bad("NO_MY_BIRTH", "Add your birth details in My Jathagam first.");
      if (!theirs) throw bad("NO_THEIR_BIRTH", "This member has not added birth details yet.");
      const myGender = me?.gender ?? mine.gender;
      if (myGender === p.gender) throw bad("SAME_GENDER", "Porutham is checked between a bride and a groom.");
      const person = (x: any, name: string): PersonInput => ({ name, dateOfBirth: x.dob, birthTime: x.time, birthPlace: { name: x.placeName, latitude: Number(x.latitude), longitude: Number(x.longitude), timezone: x.timezone }, rasi: x.rasi, nakshatra: x.nakshatra, pada: x.pada });
      const iAmBride = myGender === "FEMALE";
      const myName = me?.displayName ?? (await db.one(`SELECT "fullName" FROM "User" WHERE id=$1`, [c.user!.id]))!.fullName;
      const bride = iAmBride ? person(mine, myName) : person(theirs, p.displayName), groom = iAmBride ? person(theirs, p.displayName) : person(mine, myName);
      const res = matchPorutham({ tradition, bride, groom }, { today: istDate(new Date()) });
      if (!res.ok) throw bad("INVALID", "We could not calculate the match from these birth details.");
      const a = await db.one(`INSERT INTO "HoroscopeAnalysis"("userId",tradition,bride,groom,status,result,score,"maxScore","engineVersion","profileId","partnerRole") VALUES ($1,$2,$3,$4,'AWAITING_PAYMENT',$5,$6,$7,$8,$9,$10) RETURNING id`,
        [c.user!.id, tradition, bride, groom, res, res.score, res.maxScore, ENGINE_VERSION, p.id, iAmBride ? "groom" : "bride"]);
      return { analysisId: a!.id, status: "AWAITING_PAYMENT" };
    }, { auth: true, rate: ["porutham", 30] });

    r.get("/api/matrimony/profiles/:code", async (c) => {
      const p = await db.one(`SELECT *, to_char("dateOfBirth",'YYYY-MM-DD') AS dob FROM "MatrimonyProfile" WHERE "publicCode"=$1 AND "deletedAt" IS NULL`, [c.params.code.toUpperCase()]);
      if (!p) throw notFound("Profile not found");
      const own = p.userId === c.user!.id;
      const me = await myProfile(c.user!.id);
      if (!own) {
        // members who sent/received an interest can view each other without a plan
        const related = me && (await db.one(`SELECT 1 FROM "ProfileInterest" WHERE status='ACCEPTED' AND (("senderId"=$1 AND "receiverId"=$2) OR ("senderId"=$2 AND "receiverId"=$1))`, [me.id, p.id]));
        if (!related) await requirePlan(c, "legacy");
        if (p.status !== "APPROVED" || p.pausedAt || (await blockedBetween(c.user!.id, p.userId))) throw notFound("Profile not found");
        if (p.profileVisibility === "ONLY_ME" || (p.profileVisibility === "ACCEPTED_INTERESTS" && !(me && (await accepted(me.id, p.id))) && !related)) throw notFound("Profile not found");
        const cap = Number((await db.one(`SELECT value FROM "AppSetting" WHERE key='matrimony.dailyProfileViewCap'`))?.value ?? 150);
        const today = istDate(new Date());
        const seen = await db.one(`SELECT count(*)::int AS n FROM "ProfileView" WHERE "viewerId"=$1 AND day=$2`, [c.user!.id, today]);
        const already = await db.one(`SELECT 1 FROM "ProfileView" WHERE "viewerId"=$1 AND "profileId"=$2 AND day=$3`, [c.user!.id, p.id, today]);
        if (!already && seen!.n >= cap) throw new HttpError(429, "VIEW_LIMIT", "You have reached today's profile view limit.");
        await db.query(`INSERT INTO "ProfileView"("viewerId","profileId",day) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [c.user!.id, p.id, today]);
      }
      const e = await ent(c.user!.id);
      const view: any = await present(p, { userId: c.user!.id, profileId: me?.id ?? null, subscribed: e.legacy }, true);
      if (!own) view.jathagam = await jathagamCompatibility(c.user!.id, me, p, c.query.get("tradition") === "KERALA" ? "KERALA" : "TAMIL");
      if (me && !own) {
        view.myInterest = await db.one(`SELECT id, status, "senderId"=$1 AS "sentByMe" FROM "ProfileInterest" WHERE ("senderId"=$1 AND "receiverId"=$2) OR ("senderId"=$2 AND "receiverId"=$1) ORDER BY "createdAt" DESC LIMIT 1`, [me.id, p.id]);
        view.lists = (await db.query(`SELECT kind FROM "ShortlistedProfile" WHERE "userId"=$1 AND "profileId"=$2`, [c.user!.id, p.id])).map((x) => x.kind);
        if (e.ai) {
          const pref = await db.one(PREF_SQL, [me.id]), cp = await db.one(PREF_SQL, [p.id]);
          const s = scoreCandidate({ ...me, dateOfBirth: me.dob }, pref, { ...p, dateOfBirth: p.dob }, cp);
          view.compatibility = { score: s.score, factors: s.factors, explanation: explain(s.factors) };
        }
      }
      return view;
    }, { auth: true, rate: ["profileview", 120] });

    // Ã¢â€â‚¬Ã¢â€â‚¬ shortlist / favourites
    r.get("/api/matrimony/shortlist", async (c) => {
      const e = await requirePlan(c, "legacy"); const me = await myProfile(c.user!.id);
      const rows = await db.query(`SELECT p.*, to_char(p."dateOfBirth",'YYYY-MM-DD') AS dob, s.kind, s."createdAt" AS "listedAt" FROM "ShortlistedProfile" s JOIN "MatrimonyProfile" p ON p.id=s."profileId" WHERE s."userId"=$1 AND p.status='APPROVED' AND p."deletedAt" IS NULL AND p."pausedAt" IS NULL ORDER BY s."createdAt" DESC`, [c.user!.id]);
      return Promise.all(rows.map(async (p) => ({ ...(await present(p, { userId: c.user!.id, profileId: me?.id ?? null, subscribed: e.legacy }, false)), kind: p.kind, listedAt: p.listedAt })));
    }, { auth: true });
    /** Profiles I opened recently (last 30 days, newest first), so members can find them again. */
    r.get("/api/matrimony/recently-viewed", async (c) => {
      const e = await requirePlan(c, "legacy"); const me = await myProfile(c.user!.id);
      const rows = await db.query(`SELECT p.*, to_char(p."dateOfBirth",'YYYY-MM-DD') AS dob, v."viewedOn" FROM
          (SELECT "profileId", max(day) AS "viewedOn" FROM "ProfileView" WHERE "viewerId"=$1 AND day >= (now() - interval '30 days')::date GROUP BY "profileId") v
        JOIN "MatrimonyProfile" p ON p.id=v."profileId"
        WHERE p.status='APPROVED' AND p."deletedAt" IS NULL AND p."userId"<>$1
          AND NOT EXISTS (SELECT 1 FROM "UserBlock" b WHERE (b."blockerId"=$1 AND b."blockedId"=p."userId") OR (b."blockerId"=p."userId" AND b."blockedId"=$1))
        ORDER BY v."viewedOn" DESC, p."updatedAt" DESC LIMIT 30`, [c.user!.id]);
      return Promise.all(rows.map(async (p) => ({ ...(await present(p, { userId: c.user!.id, profileId: me?.id ?? null, subscribed: e.legacy }, false)), viewedOn: p.viewedOn })));
    }, { auth: true });
    r.post("/api/matrimony/shortlist", async (c) => {
      await requirePlan(c, "legacy");
      const v = new V(c.body); const profileId = v.str("profileId", { re: /^[0-9a-f-]{36}$/ }); const kind = v.oneOf("kind", ["SHORTLIST", "FAVOURITE"] as const); v.done();
      const p = await db.one(`SELECT "userId" FROM "MatrimonyProfile" WHERE id=$1 AND status='APPROVED'`, [profileId]);
      if (!p || p.userId === c.user!.id) throw notFound();
      await db.query(`INSERT INTO "ShortlistedProfile"("userId","profileId",kind) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [c.user!.id, profileId, kind]);
      await db.query(`DELETE FROM "IgnoredProfile" WHERE "userId"=$1 AND "profileId"=$2`, [c.user!.id, profileId]);
      return { ok: true };
    }, { auth: true });
    r.del("/api/matrimony/shortlist/:profileId/:kind", async (c) => {
      await db.query(`DELETE FROM "ShortlistedProfile" WHERE "userId"=$1 AND "profileId"=$2 AND kind::text=$3`, [c.user!.id, c.params.profileId, c.params.kind]);
      return { ok: true };
    }, { auth: true });

    // Ã¢â€â‚¬Ã¢â€â‚¬ interests
    r.post("/api/matrimony/interests", async (c) => {
      await requirePlan(c, "legacy");
      const me = await requireOwnApproved(c.user!.id);
      const v = new V(c.body); const toProfileId = v.str("profileId", { re: /^[0-9a-f-]{36}$/ }); const message = v.str("message", { optional: true, max: 500 }); v.done();
      const to = await db.one(`SELECT * FROM "MatrimonyProfile" WHERE id=$1 AND status='APPROVED' AND "deletedAt" IS NULL`, [toProfileId]);
      if (!to || to.id === me.id || (await blockedBetween(c.user!.id, to.userId))) throw notFound("Profile not found");
      const today = await db.one(`SELECT count(*)::int AS n FROM "ProfileInterest" WHERE "senderId"=$1 AND "createdAt" > now() - interval '1 day'`, [me.id]);
      if (today!.n >= 25) throw new HttpError(429, "INTEREST_LIMIT", "You can send up to 25 interests per day.");
      const reverse = await db.one(`SELECT id, status FROM "ProfileInterest" WHERE "senderId"=$1 AND "receiverId"=$2`, [to.id, me.id]);
      if (reverse && reverse.status === "PENDING") throw new HttpError(409, "INTEREST_RECEIVED", "This member has already sent you an interest. Accept it from your inbox.");
      const row = await db.one(`INSERT INTO "ProfileInterest"("senderId","receiverId",message) VALUES ($1,$2,$3)
        ON CONFLICT ("senderId","receiverId") DO UPDATE SET status='PENDING', message=EXCLUDED.message, "createdAt"=now(), "respondedAt"=NULL WHERE "ProfileInterest".status='WITHDRAWN' RETURNING id`, [me.id, to.id, message ?? null]);
      if (!row) throw new HttpError(409, "ALREADY_SENT", "You have already sent an interest to this member.");
      await notifier.notify(to.userId, "INTEREST_RECEIVED", { en: "New interest received", ta: "Ã Â®ÂªÃ Â¯ÂÃ Â®Â¤Ã Â®Â¿Ã Â®Â¯ Ã Â®ÂµÃ Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®ÂªÃ Â®Â®Ã Â¯Â Ã Â®ÂµÃ Â®Â¨Ã Â¯ÂÃ Â®Â¤Ã Â¯ÂÃ Â®Â³Ã Â¯ÂÃ Â®Â³Ã Â®Â¤Ã Â¯Â", ml: "Ã Â´ÂªÃ ÂµÂÃ Â´Â¤Ã Â´Â¿Ã Â´Â¯ Ã Â´Â¤Ã Â´Â¾Ã ÂµÂ½Ã Â´ÂªÃ ÂµÂÃ Â´ÂªÃ Â´Â°Ã ÂµÂÃ Â´Â¯Ã Â´â€š Ã Â´Â²Ã Â´Â­Ã Â´Â¿Ã Â´Å¡Ã ÂµÂÃ Â´Å¡Ã ÂµÂ" },
        { en: `${me.displayName} (${me.publicCode}) is interested in your profile.`, ta: `${me.displayName} (${me.publicCode}) Ã Â®â€°Ã Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯Â Ã Â®Å¡Ã Â¯ÂÃ Â®Â¯Ã Â®ÂµÃ Â®Â¿Ã Â®ÂµÃ Â®Â°Ã Â®Â¤Ã Â¯ÂÃ Â®Â¤Ã Â®Â¿Ã Â®Â²Ã Â¯Â Ã Â®â€ Ã Â®Â°Ã Â¯ÂÃ Â®ÂµÃ Â®Â®Ã Â¯Â Ã Â®â€¢Ã Â®Â¾Ã Â®Å¸Ã Â¯ÂÃ Â®Å¸Ã Â®Â¿Ã Â®Â¯Ã Â¯ÂÃ Â®Â³Ã Â¯ÂÃ Â®Â³Ã Â®Â¾Ã Â®Â°Ã Â¯Â.`, ml: `${me.displayName} (${me.publicCode}) Ã Â´Â¨Ã Â´Â¿Ã Â´â„¢Ã ÂµÂÃ Â´â„¢Ã Â´Â³Ã ÂµÂÃ Â´Å¸Ã Âµâ€  Ã Â´ÂªÃ ÂµÂÃ Â´Â°Ã ÂµÅ Ã Â´Â«Ã ÂµË†Ã Â´Â²Ã Â´Â¿Ã ÂµÂ½ Ã Â´Â¤Ã Â´Â¾Ã ÂµÂ½Ã Â´ÂªÃ ÂµÂÃ Â´ÂªÃ Â´Â°Ã ÂµÂÃ Â´Â¯Ã Â´â€š Ã Â´ÂªÃ ÂµÂÃ Â´Â°Ã Â´â€¢Ã Â´Å¸Ã Â´Â¿Ã Â´ÂªÃ ÂµÂÃ Â´ÂªÃ Â´Â¿Ã Â´Å¡Ã ÂµÂÃ Â´Å¡Ã ÂµÂ.` }, { link: "/app/interests" });
      return { id: row.id, status: "PENDING" };
    }, { auth: true, rate: ["interest", 30] });

    r.get("/api/matrimony/interests", async (c) => {
      const me = await myProfile(c.user!.id); if (!me) return [];
      const box = c.query.get("box") === "sent" ? "sent" : "received";
      const e = await ent(c.user!.id);
      const rows = await db.query(`SELECT i.id, i.status, i.message, i."createdAt", i."respondedAt", p.*, to_char(p."dateOfBirth",'YYYY-MM-DD') AS dob, i.id AS "interestId",
          (SELECT count(*)::int FROM "MemberMessage" m WHERE m."interestId"=i.id AND m."senderProfileId"<>$1 AND m."readAt" IS NULL) AS unread
        FROM "ProfileInterest" i JOIN "MatrimonyProfile" p ON p.id = ${box === "sent" ? `i."receiverId"` : `i."senderId"`}
        WHERE ${box === "sent" ? `i."senderId"` : `i."receiverId"`}=$1 AND p."deletedAt" IS NULL
          AND NOT EXISTS (SELECT 1 FROM "UserBlock" b WHERE (b."blockerId"=$2 AND b."blockedId"=p."userId") OR (b."blockerId"=p."userId" AND b."blockedId"=$2))
        ORDER BY i."createdAt" DESC`, [me.id, c.user!.id]);
      return Promise.all(rows.map(async (x) => ({ interest: { id: x.interestId, status: x.status, message: x.message, createdAt: x.createdAt, respondedAt: x.respondedAt, unread: x.unread },
        profile: await present(x, { userId: c.user!.id, profileId: me.id, subscribed: e.legacy }, false) })));
    }, { auth: true });

    r.post("/api/matrimony/interests/:id/respond", async (c) => {
      const me = await myProfile(c.user!.id); if (!me) throw notFound();
      const freeRespond = (await db.one(`SELECT value FROM "AppSetting" WHERE key='matrimony.freeMembersCanRespond'`))?.value ?? true;
      if (!freeRespond) await requirePlan(c, "legacy");
      const v = new V(c.body); const accept = v.bool("accept"); v.done();
      const i = await db.one(`UPDATE "ProfileInterest" SET status=$3, "respondedAt"=now() WHERE id=$1 AND "receiverId"=$2 AND status='PENDING' RETURNING "senderId"`, [c.params.id, me.id, accept ? "ACCEPTED" : "DECLINED"]);
      if (!i) throw notFound("Interest not found or already answered");
      if (accept) {
        const s = await db.one(`SELECT "userId" FROM "MatrimonyProfile" WHERE id=$1`, [i.senderId]);
        await notifier.notify(s!.userId, "INTEREST_ACCEPTED", { en: "Interest accepted", ta: "Ã Â®ÂµÃ Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®ÂªÃ Â®Â®Ã Â¯Â Ã Â®ÂÃ Â®Â±Ã Â¯ÂÃ Â®â€¢Ã Â®ÂªÃ Â¯ÂÃ Â®ÂªÃ Â®Å¸Ã Â¯ÂÃ Â®Å¸Ã Â®Â¤Ã Â¯Â", ml: "Ã Â´Â¤Ã Â´Â¾Ã ÂµÂ½Ã Â´ÂªÃ ÂµÂÃ Â´ÂªÃ Â´Â°Ã ÂµÂÃ Â´Â¯Ã Â´â€š Ã Â´Â¸Ã ÂµÂÃ Â´ÂµÃ Âµâ‚¬Ã Â´â€¢Ã Â´Â°Ã Â´Â¿Ã Â´Å¡Ã ÂµÂÃ Â´Å¡Ã ÂµÂ" },
          { en: `${me.displayName} (${me.publicCode}) accepted your interest. You can now message each other on Saptara.`, ta: `${me.displayName} (${me.publicCode}) Ã Â®â€°Ã Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯Â Ã Â®ÂµÃ Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®ÂªÃ Â®Â¤Ã Â¯ÂÃ Â®Â¤Ã Â¯Ë† Ã Â®ÂÃ Â®Â±Ã Â¯ÂÃ Â®Â±Ã Â¯ÂÃ Â®â€¢Ã Â¯ÂÃ Â®â€¢Ã Â¯Å Ã Â®Â£Ã Â¯ÂÃ Â®Å¸Ã Â®Â¾Ã Â®Â°Ã Â¯Â. Ã Â®â€¡Ã Â®ÂªÃ Â¯ÂÃ Â®ÂªÃ Â¯â€¹Ã Â®Â¤Ã Â¯Â Ã Â®Å¡Ã Â¯â€ Ã Â®Â¯Ã Â¯ÂÃ Â®Â¤Ã Â®Â¿ Ã Â®â€¦Ã Â®Â©Ã Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®ÂªÃ Â®Â²Ã Â®Â¾Ã Â®Â®Ã Â¯Â.`, ml: `${me.displayName} (${me.publicCode}) Ã Â´Â¨Ã Â´Â¿Ã Â´â„¢Ã ÂµÂÃ Â´â„¢Ã Â´Â³Ã ÂµÂÃ Â´Å¸Ã Âµâ€  Ã Â´Â¤Ã Â´Â¾Ã ÂµÂ½Ã Â´ÂªÃ ÂµÂÃ Â´ÂªÃ Â´Â°Ã ÂµÂÃ Â´Â¯Ã Â´â€š Ã Â´Â¸Ã ÂµÂÃ Â´ÂµÃ Âµâ‚¬Ã Â´â€¢Ã Â´Â°Ã Â´Â¿Ã Â´Å¡Ã ÂµÂÃ Â´Å¡Ã ÂµÂ. Ã Â´â€¡Ã Â´Â¨Ã Â´Â¿ Ã Â´Â¸Ã Â´Â¨Ã ÂµÂÃ Â´Â¦Ã Âµâ€¡Ã Â´Â¶Ã Â´â€š Ã Â´â€¦Ã Â´Â¯Ã Â´Â¯Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´â€¢Ã Â´Â¾Ã Â´â€š.` }, { link: "/app/interests" });
      }
      return { status: accept ? "ACCEPTED" : "DECLINED" };
    }, { auth: true });
    r.post("/api/matrimony/interests/:id/withdraw", async (c) => {
      const me = await myProfile(c.user!.id); if (!me) throw notFound();
      const i = await db.one(`UPDATE "ProfileInterest" SET status='WITHDRAWN' WHERE id=$1 AND "senderId"=$2 AND status IN ('PENDING','ACCEPTED') RETURNING id`, [c.params.id, me.id]);
      if (!i) throw notFound();
      return { status: "WITHDRAWN" };
    }, { auth: true });

    // Ã¢â€â‚¬Ã¢â€â‚¬ messages between accepted members (contact details are never shared automatically)
    async function conversation(c: Ctx) {
      const me = await myProfile(c.user!.id); if (!me) throw notFound();
      const i = await db.one(`SELECT * FROM "ProfileInterest" WHERE id=$1 AND status='ACCEPTED' AND ($2 IN ("senderId","receiverId"))`, [c.params.id, me.id]);
      if (!i) throw notFound("Conversation not available");
      const otherId = i.senderId === me.id ? i.receiverId : i.senderId;
      const other = await db.one(`SELECT "userId","displayName","publicCode" FROM "MatrimonyProfile" WHERE id=$1`, [otherId]);
      if (await blockedBetween(c.user!.id, other!.userId)) throw notFound("Conversation not available");
      return { me, i, other: { ...(other as any), profileId: otherId } as any };
    }
    r.get("/api/matrimony/interests/:id/messages", async (c) => {
      const { me, other } = await conversation(c);
      await db.query(`UPDATE "MemberMessage" SET "readAt"=now() WHERE "interestId"=$1 AND "senderProfileId"<>$2 AND "readAt" IS NULL`, [c.params.id, me.id]);
      const msgs = await db.query(`SELECT id, body, "createdAt", "senderProfileId"=$2 AS mine FROM "MemberMessage" WHERE "interestId"=$1 ORDER BY "createdAt" LIMIT 500`, [c.params.id, me.id]);
      return { with: { displayName: other.displayName, publicCode: other.publicCode }, messages: msgs };
    }, { auth: true });
    r.post("/api/matrimony/interests/:id/messages", async (c) => {
      const { me, other } = await conversation(c);
      const v = new V(c.body); const body = v.str("body", { min: 1, max: 2000 }); v.done();
      const m = await db.one(`INSERT INTO "MemberMessage"("interestId","senderProfileId",body) VALUES ($1,$2,$3) RETURNING id, body, "createdAt"`, [c.params.id, me.id, body]);
      await notifier.notify(other.userId, "NEW_MESSAGE", { en: "New message", ta: "Ã Â®ÂªÃ Â¯ÂÃ Â®Â¤Ã Â®Â¿Ã Â®Â¯ Ã Â®Å¡Ã Â¯â€ Ã Â®Â¯Ã Â¯ÂÃ Â®Â¤Ã Â®Â¿", ml: "Ã Â´ÂªÃ ÂµÂÃ Â´Â¤Ã Â´Â¿Ã Â´Â¯ Ã Â´Â¸Ã Â´Â¨Ã ÂµÂÃ Â´Â¦Ã Âµâ€¡Ã Â´Â¶Ã Â´â€š" },
        { en: `New message from ${me.displayName}.`, ta: `${me.displayName} Ã Â®â€¦Ã Â®ÂµÃ Â®Â°Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â®Â¿Ã Â®Å¸Ã Â®Â®Ã Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®Â¨Ã Â¯ÂÃ Â®Â¤Ã Â¯Â Ã Â®ÂªÃ Â¯ÂÃ Â®Â¤Ã Â®Â¿Ã Â®Â¯ Ã Â®Å¡Ã Â¯â€ Ã Â®Â¯Ã Â¯ÂÃ Â®Â¤Ã Â®Â¿.`, ml: `${me.displayName}Ã Â´Â¯Ã Â´Â¿Ã ÂµÂ½ Ã Â´Â¨Ã Â´Â¿Ã Â´Â¨Ã ÂµÂÃ Â´Â¨Ã ÂµÂ Ã Â´ÂªÃ ÂµÂÃ Â´Â¤Ã Â´Â¿Ã Â´Â¯ Ã Â´Â¸Ã Â´Â¨Ã ÂµÂÃ Â´Â¦Ã Âµâ€¡Ã Â´Â¶Ã Â´â€š.` }, { link: `/app/interests/${c.params.id}` });
      return { ...m, mine: true };
    }, { auth: true, rate: ["msg", 30] });

    // Ã¢â€â‚¬Ã¢â€â‚¬ block / report
    r.get("/api/matrimony/blocks", async (c) => db.query(`SELECT b."blockedId" AS "userId", p."displayName", p."publicCode", p.id AS "profileId", b."createdAt" FROM "UserBlock" b LEFT JOIN "MatrimonyProfile" p ON p."userId"=b."blockedId" WHERE b."blockerId"=$1 ORDER BY b."createdAt" DESC`, [c.user!.id]), { auth: true });
    r.post("/api/matrimony/blocks", async (c) => {
      const v = new V(c.body); const profileId = v.str("profileId", { re: /^[0-9a-f-]{36}$/ }); v.done();
      const p = await db.one(`SELECT "userId" FROM "MatrimonyProfile" WHERE id=$1`, [profileId]);
      if (!p || p.userId === c.user!.id) throw notFound();
      await db.query(`INSERT INTO "UserBlock"("blockerId","blockedId") VALUES ($1,$2) ON CONFLICT DO NOTHING`, [c.user!.id, p.userId]);
      const me = await myProfile(c.user!.id);
      if (me) await db.query(`UPDATE "ProfileInterest" SET status='WITHDRAWN' WHERE status IN ('PENDING','ACCEPTED') AND (("senderId"=$1 AND "receiverId"=$2) OR ("senderId"=$2 AND "receiverId"=$1))`, [me.id, profileId]);
      await db.query(`DELETE FROM "ShortlistedProfile" WHERE "userId"=$1 AND "profileId"=$2`, [c.user!.id, profileId]);
      return { ok: true };
    }, { auth: true });
    r.del("/api/matrimony/blocks/:userId", async (c) => { await db.query(`DELETE FROM "UserBlock" WHERE "blockerId"=$1 AND "blockedId"=$2`, [c.user!.id, c.params.userId]); return { ok: true }; }, { auth: true });
    r.post("/api/matrimony/reports", async (c) => {
      const v = new V(c.body); const profileId = v.str("profileId", { re: /^[0-9a-f-]{36}$/ });
      const reason = v.oneOf("reason", ["FAKE", "HARASSMENT", "MARRIED", "SCAM", "INAPPROPRIATE_PHOTO", "UNDERAGE", "OTHER"] as const); const details = v.str("details", { optional: true, max: 1000 }); v.done();
      const p = await db.one(`SELECT id, "userId" FROM "MatrimonyProfile" WHERE id=$1`, [profileId]);
      if (!p || p.userId === c.user!.id) throw notFound();
      const dup = await db.one(`SELECT 1 FROM "UserReport" WHERE "reporterId"=$1 AND "profileId"=$2 AND status IN ('OPEN','UNDER_REVIEW')`, [c.user!.id, profileId]);
      if (dup) throw new HttpError(409, "ALREADY_REPORTED", "You have already reported this profile. Our team is reviewing it.");
      await db.query(`INSERT INTO "UserReport"("reporterId","profileId",reason,details) VALUES ($1,$2,$3,$4)`, [c.user!.id, profileId, reason, details ?? null]);
      // Safety valve: suspend pending review after 5 distinct open reports, or any UNDERAGE report.
      const n = await db.one(`SELECT count(DISTINCT "reporterId")::int AS n FROM "UserReport" WHERE "profileId"=$1 AND status IN ('OPEN','UNDER_REVIEW')`, [profileId]);
      if (n!.n >= 5 || reason === "UNDERAGE") await db.query(`UPDATE "MatrimonyProfile" SET status='SUSPENDED' WHERE id=$1 AND status='APPROVED'`, [profileId]);
      return { ok: true };
    }, { auth: true, rate: ["report", 10] });

    // Ã¢â€â‚¬Ã¢â€â‚¬ AI plan
    r.get("/api/matrimony/ai/recommendations", async (c) => {
      const e = await requirePlan(c, "ai");
      const { me } = await recommendations(c.user!.id);
      const rows = await db.query(`SELECT r.id AS "recId", r.score, r.factors, r.explanation, r."createdAt" AS "recommendedAt", p.*, to_char(p."dateOfBirth",'YYYY-MM-DD') AS dob
        FROM "MatchRecommendation" r JOIN "MatrimonyProfile" p ON p.id=r."candidateId"
        WHERE r."forProfileId"=$1 AND r."dismissedAt" IS NULL AND p.status='APPROVED' AND p."deletedAt" IS NULL AND p."pausedAt" IS NULL ORDER BY r.score DESC LIMIT 20`, [me.id]);
      return Promise.all(rows.map(async (x) => ({ id: x.recId, score: Number(x.score), factors: x.factors, explanation: x.explanation, recommendedAt: x.recommendedAt,
        profile: await present(x, { userId: c.user!.id, profileId: me.id, subscribed: e.legacy }, false) })));
    }, { auth: true, rate: ["recs", 20] });
    r.post("/api/matrimony/ai/recommendations/:id/dismiss", async (c) => {
      const me = await myProfile(c.user!.id); if (!me) throw notFound();
      await db.query(`UPDATE "MatchRecommendation" SET "dismissedAt"=now() WHERE id=$1 AND "forProfileId"=$2`, [c.params.id, me.id]);
      return { ok: true };
    }, { auth: true });

    r.get("/api/matrimony/ai/insights", async (c) => {
      await requirePlan(c, "ai");
      const me = await myProfile(c.user!.id); if (!me) throw bad("NO_PROFILE", "Create your matrimony profile first.");
      const pref = await db.one(PREF_SQL, [me.id]);
      const photoCount = (await db.one(`SELECT count(*)::int AS n FROM "ProfilePhoto" WHERE "profileId"=$1 AND "deletedAt" IS NULL`, [me.id]))!.n;
      const comp = completeness(me, pref, photoCount);
      // Preference analysis: how many visible profiles fit, and which preference narrows it most.
      const wantGender = me.gender === "FEMALE" ? "MALE" : me.gender === "MALE" ? "FEMALE" : null;
      const pool = await db.query(`SELECT p.*, to_char(p."dateOfBirth",'YYYY-MM-DD') AS "dateOfBirth" FROM "MatrimonyProfile" p WHERE ${VISIBLE} ${wantGender ? "AND p.gender=$2" : ""}`, wantGender ? [c.user!.id, wantGender] : [c.user!.id]);
      const fits = (cand: any, skip?: string) => !pref || ((skip === "age" || (ageFrom(cand.dateOfBirth) >= pref.ageMin && ageFrom(cand.dateOfBirth) <= pref.ageMax))
        && (skip === "height" || ((!pref.heightMinCm || cand.heightCm >= pref.heightMinCm) && (!pref.heightMaxCm || cand.heightCm <= pref.heightMaxCm)))
        && (skip === "education" || !pref.qualifications?.length || pref.qualifications.includes(cand.qualification))
        && (skip === "location" || !pref.states?.length || pref.states.includes(cand.state))
        && (skip === "motherTongue" || !pref.motherTongues?.length || pref.motherTongues.includes(cand.motherTongue)));
      const matching = pool.filter((p) => fits(p)).length;
      const relax = ["age", "height", "education", "location", "motherTongue"].map((k) => ({ preference: k, wouldMatch: pool.filter((p) => fits(p, k)).length })).filter((x) => x.wouldMatch > matching).sort((a, b) => b.wouldMatch - a.wouldMatch);
      const fallback = {
        en: `Your profile is ${comp.score}% complete. ${matching} of ${pool.length} active profiles fit all your preferences.${relax[0] ? ` Relaxing your ${relax[0].preference} preference would show ${relax[0].wouldMatch}.` : ""}`,
        ta: `Ã Â®â€°Ã Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯Â Ã Â®Å¡Ã Â¯ÂÃ Â®Â¯Ã Â®ÂµÃ Â®Â¿Ã Â®ÂµÃ Â®Â°Ã Â®Â®Ã Â¯Â ${comp.score}% Ã Â®Â¨Ã Â®Â¿Ã Â®Â±Ã Â¯Ë†Ã Â®ÂµÃ Â®Å¸Ã Â¯Ë†Ã Â®Â¨Ã Â¯ÂÃ Â®Â¤Ã Â¯ÂÃ Â®Â³Ã Â¯ÂÃ Â®Â³Ã Â®Â¤Ã Â¯Â. ${pool.length} Ã Â®Å¡Ã Â¯ÂÃ Â®Â¯Ã Â®ÂµÃ Â®Â¿Ã Â®ÂµÃ Â®Â°Ã Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â®Â¿Ã Â®Â²Ã Â¯Â ${matching} Ã Â®â€°Ã Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯Â Ã Â®â€¦Ã Â®Â©Ã Â¯Ë†Ã Â®Â¤Ã Â¯ÂÃ Â®Â¤Ã Â¯Â Ã Â®ÂµÃ Â®Â¿Ã Â®Â°Ã Â¯ÂÃ Â®ÂªÃ Â¯ÂÃ Â®ÂªÃ Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯ÂÃ Â®â€¢Ã Â¯ÂÃ Â®â€¢Ã Â¯ÂÃ Â®Â®Ã Â¯Â Ã Â®ÂªÃ Â¯Å Ã Â®Â°Ã Â¯ÂÃ Â®Â¨Ã Â¯ÂÃ Â®Â¤Ã Â¯ÂÃ Â®â€¢Ã Â®Â¿Ã Â®Â©Ã Â¯ÂÃ Â®Â±Ã Â®Â©.`,
        ml: `Ã Â´Â¨Ã Â´Â¿Ã Â´â„¢Ã ÂµÂÃ Â´â„¢Ã Â´Â³Ã ÂµÂÃ Â´Å¸Ã Âµâ€  Ã Â´ÂªÃ ÂµÂÃ Â´Â°Ã ÂµÅ Ã Â´Â«Ã ÂµË†Ã ÂµÂ½ ${comp.score}% Ã Â´ÂªÃ Âµâ€šÃ ÂµÂ¼Ã Â´Â¤Ã ÂµÂÃ Â´Â¤Ã Â´Â¿Ã Â´Â¯Ã Â´Â¾Ã Â´Â¯Ã Â´Â¿. ${pool.length} Ã Â´ÂªÃ ÂµÂÃ Â´Â°Ã ÂµÅ Ã Â´Â«Ã ÂµË†Ã Â´Â²Ã ÂµÂÃ Â´â€¢Ã Â´Â³Ã Â´Â¿Ã ÂµÂ½ ${matching} Ã Â´Å½Ã Â´Â£Ã ÂµÂÃ Â´Â£Ã Â´â€š Ã Â´Â¨Ã Â´Â¿Ã Â´â„¢Ã ÂµÂÃ Â´â„¢Ã Â´Â³Ã ÂµÂÃ Â´Å¸Ã Âµâ€  Ã Â´Å½Ã Â´Â²Ã ÂµÂÃ Â´Â²Ã Â´Â¾ Ã Â´Â¤Ã Â´Â¾Ã ÂµÂ½Ã Â´ÂªÃ ÂµÂÃ Â´ÂªÃ Â´Â°Ã ÂµÂÃ Â´Â¯Ã Â´â„¢Ã ÂµÂÃ Â´â„¢Ã ÂµÂ¾Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´â€š Ã Â´Â¯Ã Âµâ€¹Ã Â´Å“Ã Â´Â¿Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂÃ Â´Â¨Ã ÂµÂÃ Â´Â¨Ã ÂµÂ.`,
      };
      const summary = await ai.multilingual({
        feature: "PROFILE_INSIGHTS", userId: c.user!.id,
        system: "You are a respectful matrimony profile coach. Use only the facts given. Never comment on appearance, religion, caste, skin colour, income or disability. Never invent profile details. Give practical, kind suggestions.",
        prompt: `Profile completeness ${comp.score}%. Missing: ${comp.missing.map((m) => m.tip.en).join("; ") || "nothing"}. ${matching} of ${pool.length} profiles fit all preferences. Most restrictive preference: ${relax[0]?.preference ?? "none"} (relaxing it shows ${relax[0]?.wouldMatch ?? matching}). About-me length: ${(me.aboutMe ?? "").length} characters. Write 2Ã¢â‚¬â€œ3 sentences of advice.`,
      }, fallback);
      return { completeness: comp, preferenceAnalysis: { poolSize: pool.length, matchingAll: matching, relaxSuggestions: relax.slice(0, 3) }, summary: summary.text, aiGenerated: summary.ai };
    }, { auth: true, rate: ["insights", 10] });
  }

  /** Daily job: refresh recommendations for AI subscribers and notify when new ones appear. */
  async function dailyRecommendations() {
    const users = await db.query(`SELECT DISTINCT s."userId" FROM "UserSubscription" s JOIN "MatrimonyProfile" p ON p."userId"=s."userId" AND p.status='APPROVED' WHERE s."planCode"='AI_MATRIMONY' AND s.status='ACTIVE' AND s."expiresAt">now()`);
    for (const u of users) {
      const before = await db.one(`SELECT count(*)::int AS n FROM "MatchRecommendation" r JOIN "MatrimonyProfile" p ON p.id=r."forProfileId" WHERE p."userId"=$1`, [u.userId]);
      await recommendations(u.userId);
      const after = await db.one(`SELECT count(*)::int AS n FROM "MatchRecommendation" r JOIN "MatrimonyProfile" p ON p.id=r."forProfileId" WHERE p."userId"=$1`, [u.userId]);
      const added = after!.n - before!.n;
      if (added > 0) await notifier.notify(u.userId, "AI_RECOMMENDATION", { en: "New recommendations", ta: "Ã Â®ÂªÃ Â¯ÂÃ Â®Â¤Ã Â®Â¿Ã Â®Â¯ Ã Â®ÂªÃ Â®Â°Ã Â®Â¿Ã Â®Â¨Ã Â¯ÂÃ Â®Â¤Ã Â¯ÂÃ Â®Â°Ã Â¯Ë†Ã Â®â€¢Ã Â®Â³Ã Â¯Â", ml: "Ã Â´ÂªÃ ÂµÂÃ Â´Â¤Ã Â´Â¿Ã Â´Â¯ Ã Â´Â¶Ã ÂµÂÃ Â´ÂªÃ Â´Â¾Ã ÂµÂ¼Ã Â´Â¶Ã Â´â€¢Ã ÂµÂ¾" },
        { en: `${added} new profile${added > 1 ? "s" : ""} recommended for you.`, ta: `Ã Â®â€°Ã Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯ÂÃ Â®â€¢Ã Â¯ÂÃ Â®â€¢Ã Â¯Â ${added} Ã Â®ÂªÃ Â¯ÂÃ Â®Â¤Ã Â®Â¿Ã Â®Â¯ Ã Â®Å¡Ã Â¯ÂÃ Â®Â¯Ã Â®ÂµÃ Â®Â¿Ã Â®ÂµÃ Â®Â°Ã Â®â„¢Ã Â¯ÂÃ Â®â€¢Ã Â®Â³Ã Â¯Â Ã Â®ÂªÃ Â®Â°Ã Â®Â¿Ã Â®Â¨Ã Â¯ÂÃ Â®Â¤Ã Â¯ÂÃ Â®Â°Ã Â¯Ë†Ã Â®â€¢Ã Â¯ÂÃ Â®â€¢Ã Â®ÂªÃ Â¯ÂÃ Â®ÂªÃ Â®Å¸Ã Â¯ÂÃ Â®Å¸Ã Â¯ÂÃ Â®Â³Ã Â¯ÂÃ Â®Â³Ã Â®Â©.`, ml: `Ã Â´Â¨Ã Â´Â¿Ã Â´â„¢Ã ÂµÂÃ Â´â„¢Ã ÂµÂ¾Ã Â´â€¢Ã ÂµÂÃ Â´â€¢Ã ÂµÂ ${added} Ã Â´ÂªÃ ÂµÂÃ Â´Â¤Ã Â´Â¿Ã Â´Â¯ Ã Â´ÂªÃ ÂµÂÃ Â´Â°Ã ÂµÅ Ã Â´Â«Ã ÂµË†Ã Â´Â²Ã ÂµÂÃ Â´â€¢Ã ÂµÂ¾ Ã Â´Â¶Ã ÂµÂÃ Â´ÂªÃ Â´Â¾Ã ÂµÂ¼Ã Â´Â¶ Ã Â´Å¡Ã Âµâ€ Ã Â´Â¯Ã ÂµÂÃ Â´Â¤Ã ÂµÂ.` }, { link: "/app/recommendations" });
    }
    return users.length;
  }

  return { routes, dailyRecommendations, ent };
}

