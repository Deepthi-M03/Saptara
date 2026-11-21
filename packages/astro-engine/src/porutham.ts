import {
  GANA, NAKSHATRAS, PLANET_RELATIONS, RASIS, RASI_LORD, VASYA, VEDHA_GROUPS, YONI, YONI_ENEMIES,
  rajjuOf, type Planet,
} from "./data.ts";
import { GRADE_POINTS, RULES, type Grade, type Tradition } from "./rules.ts";
import { validatePerson, type PersonInput, type ValidationError, type ValidationOptions } from "./validate.ts";

export const ENGINE_VERSION = "1.0.0";

export type PoruthamCode =
  | "DINA" | "GANA" | "MAHENDRA" | "STHREE_DEERGHA" | "YONI"
  | "RASI" | "RASI_ADHIPATHI" | "VASYA" | "RAJJU" | "VEDHA";

export interface PoruthamResult {
  code: PoruthamCode;
  grade: Grade;
  points: number; // 1, 0.5 or 0
  mandatory: boolean;
  /** Structured facts the grade was derived from: used by the UI, PDF and AI explainer. */
  facts: Record<string, string | number | boolean>;
  /** Short English reason; the UI renders translated text from `code` + `facts`. */
  reason: string;
}

export interface MatchResult {
  ok: true;
  engineVersion: string;
  tradition: Tradition;
  bride: { nakshatra: number; rasi: number; nakshatraName: string; rasiName: string };
  groom: { nakshatra: number; rasi: number; nakshatraName: string; rasiName: string };
  poruthams: PoruthamResult[];
  score: number;
  maxScore: number;
  matchedCount: number; // UTTAMAM or MADHYAMAM
  mandatoryFailed: PoruthamCode[];
  positives: PoruthamCode[];
  considerations: PoruthamCode[];
  notes: string[];
  disclaimer: string;
}

export interface MatchFailure {
  ok: false;
  engineVersion: string;
  errors: ValidationError[];
}

export const DISCLAIMER =
  "Horoscope matching is a traditional, belief-based practice. It is not a scientific " +
  "assessment and does not guarantee or predict marital compatibility or happiness.";

/** Count from star a to star b, inclusive (a→a = 1, a→a+1 = 2 …, wraps at 27). */
export const countStars = (from: number, to: number) => ((to - from + 27) % 27) + 1;
export const countRasis = (from: number, to: number) => ((to - from + 12) % 12) + 1;

function relation(a: Planet, b: Planet): "FRIEND" | "NEUTRAL" | "ENEMY" {
  const r = PLANET_RELATIONS[a];
  return r.friends.includes(b) ? "FRIEND" : r.enemies.includes(b) ? "ENEMY" : "NEUTRAL";
}

function result(
  code: PoruthamCode, grade: Grade, mandatory: boolean,
  facts: PoruthamResult["facts"], reason: string,
): PoruthamResult {
  return { code, grade, points: GRADE_POINTS[grade], mandatory, facts, reason };
}

export function matchPorutham(
  input: { tradition: Tradition; bride: PersonInput; groom: PersonInput },
  opts: ValidationOptions,
): MatchResult | MatchFailure {
  const errors: ValidationError[] = [];
  if (input.tradition !== "TAMIL" && input.tradition !== "KERALA")
    errors.push({ field: "tradition", code: "TRADITION_INVALID", message: "Tradition must be TAMIL or KERALA." });
  errors.push(...validatePerson(input.bride, "bride", opts), ...validatePerson(input.groom, "groom", opts));
  // No result ⇒ the caller must NOT create a payment order (brief: never charge for invalid input).
  if (errors.length) return { ok: false, engineVersion: ENGINE_VERSION, errors };

  const rules = RULES[input.tradition];
  const bN = input.bride.nakshatra, gN = input.groom.nakshatra;
  const bR = input.bride.rasi, gR = input.groom.rasi;
  const starCount = countStars(bN, gN);
  const rasiCount = countRasis(bR, gR);
  const sameStar = bN === gN;
  const mand = (c: PoruthamCode) => rules.mandatory.includes(c);
  const notes: string[] = [];
  const out: PoruthamResult[] = [];

  // 1. Dina
  out.push(result("DINA", rules.dinaGood(starCount) ? "UTTAMAM" : "ADHAMAM", mand("DINA"),
    { count: starCount, sameStar },
    `Groom's star is ${starCount} from the bride's star.`));
  if (sameStar) notes.push("Bride and groom share the same nakshatra. Several traditions accept this for specific stars only; confirm with an astrologer.");

  // 2. Gana
  const bG = GANA[bN - 1]!, gG = GANA[gN - 1]!;
  let gana: Grade;
  if (bG === gG) gana = "UTTAMAM";
  else if ((bG === "DEVA" && gG === "MANUSHYA") || (bG === "MANUSHYA" && gG === "DEVA")) gana = "MADHYAMAM";
  else if (gG === "RAKSHASA" && bG === "MANUSHYA") gana = "MADHYAMAM";
  else gana = "ADHAMAM"; // bride Rakshasa with non-Rakshasa groom, or Rakshasa groom with Deva bride
  out.push(result("GANA", gana, mand("GANA"), { brideGana: bG, groomGana: gG },
    `Bride is ${bG} gana, groom is ${gG} gana.`));

  // 3. Mahendra
  out.push(result("MAHENDRA", rules.mahendraCounts.includes(starCount) ? "UTTAMAM" : "ADHAMAM", mand("MAHENDRA"),
    { count: starCount }, `Count ${starCount} ${rules.mahendraCounts.includes(starCount) ? "is" : "is not"} a Mahendra position.`));

  // 4. Sthree Deergha
  const sd = rules.sthreeDeergha;
  out.push(result("STHREE_DEERGHA",
    starCount > sd.uttamamAbove ? "UTTAMAM" : starCount > sd.madhyamamAbove ? "MADHYAMAM" : "ADHAMAM",
    mand("STHREE_DEERGHA"), { count: starCount },
    `Groom's star is ${starCount} stars away from the bride's.`));

  // 5. Yoni
  const bY = YONI[bN - 1]!, gY = YONI[gN - 1]!;
  const enemy = YONI_ENEMIES.some(([x, y]) => (x === bY.animal && y === gY.animal) || (y === bY.animal && x === gY.animal));
  const yoni: Grade = enemy ? "ADHAMAM" : bY.animal === gY.animal ? "UTTAMAM" : "MADHYAMAM";
  out.push(result("YONI", yoni, mand("YONI"),
    { brideAnimal: bY.animal, groomAnimal: gY.animal, enemies: enemy },
    enemy ? `${bY.animal} and ${gY.animal} are traditionally hostile yonis.` : `${bY.animal} and ${gY.animal} are not hostile yonis.`));

  // 6. Rasi
  out.push(result("RASI", rules.rasiByCount[rasiCount]!, mand("RASI"), { count: rasiCount },
    `Groom's rasi is ${rasiCount} from the bride's rasi.`));

  // 7. Rasi Adhipathi
  const bL = RASI_LORD[bR - 1]!, gL = RASI_LORD[gR - 1]!;
  const r1 = relation(bL, gL), r2 = relation(gL, bL);
  let adhi: Grade;
  if (bL === gL || (r1 === "FRIEND" && r2 === "FRIEND")) adhi = "UTTAMAM";
  else if (r1 === "ENEMY" || r2 === "ENEMY") adhi = "ADHAMAM";
  else adhi = "MADHYAMAM";
  out.push(result("RASI_ADHIPATHI", adhi, mand("RASI_ADHIPATHI"),
    { brideLord: bL, groomLord: gL, brideToGroom: r1, groomToBride: r2 },
    bL === gL ? `Both rasis are ruled by ${bL}.` : `${bL} sees ${gL} as ${r1.toLowerCase()}; ${gL} sees ${bL} as ${r2.toLowerCase()}.`));

  // 8. Vasya
  const vasya = (VASYA[bR] ?? []).includes(gR) || (VASYA[gR] ?? []).includes(bR);
  out.push(result("VASYA", vasya ? "UTTAMAM" : "ADHAMAM", mand("VASYA"), { vasya },
    vasya ? "The rasis are vasya (mutually attracting)." : "The rasis are not in a vasya relationship."));

  // 9. Rajju
  const bRj = rajjuOf(bN), gRj = rajjuOf(gN);
  out.push(result("RAJJU", bRj !== gRj ? "UTTAMAM" : "ADHAMAM", mand("RAJJU"),
    { brideRajju: bRj, groomRajju: gRj },
    bRj !== gRj ? `Different rajju (${bRj} / ${gRj}).` : `Both stars are in ${bRj} rajju (rajju dosha).`));

  // 10. Vedha
  const vedha = !sameStar && VEDHA_GROUPS.some((g) => g.includes(bN) && g.includes(gN));
  out.push(result("VEDHA", vedha ? "ADHAMAM" : "UTTAMAM", mand("VEDHA"), { vedha },
    vedha ? "The two stars are a vedha (mutually obstructing) pair." : "The stars are not a vedha pair."));

  const score = out.reduce((s, p) => s + p.points, 0);
  return {
    ok: true,
    engineVersion: ENGINE_VERSION,
    tradition: input.tradition,
    bride: { nakshatra: bN, rasi: bR, nakshatraName: NAKSHATRAS[bN - 1]!.en, rasiName: RASIS[bR - 1]!.en },
    groom: { nakshatra: gN, rasi: gR, nakshatraName: NAKSHATRAS[gN - 1]!.en, rasiName: RASIS[gR - 1]!.en },
    poruthams: out,
    score,
    maxScore: out.length,
    matchedCount: out.filter((p) => p.grade !== "ADHAMAM").length,
    mandatoryFailed: out.filter((p) => p.mandatory && p.grade === "ADHAMAM").map((p) => p.code),
    positives: out.filter((p) => p.grade === "UTTAMAM").map((p) => p.code),
    considerations: out.filter((p) => p.grade === "ADHAMAM").map((p) => p.code),
    notes: [
      ...notes,
      "Papasamyam (dosha balance), Chevvai/Kuja dosha and dasa sandhi need full birth charts and are part of the detailed report once the ephemeris is connected.",
    ],
    disclaimer: DISCLAIMER,
  };
}
