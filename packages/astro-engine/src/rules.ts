// Tradition-specific thresholds. These are the defaults the engine ships with; they reflect
// one common reading of each rule. Families and astrologers differ, so these MUST be
// reviewed and signed off by a practising astrologer before launch (docs/ASTROLOGY_RULES.md).

export type Tradition = "TAMIL" | "KERALA";
export type Grade = "UTTAMAM" | "MADHYAMAM" | "ADHAMAM"; // excellent / acceptable / not matching

export interface TraditionRules {
  /** Dina: given the count from bride's star to groom's star (1..27), is it good? */
  dinaGood: (count: number) => boolean;
  /** Sthree Deergha: count > uttamamAbove ⇒ UTTAMAM; count > madhyamamAbove ⇒ MADHYAMAM. */
  sthreeDeergha: { uttamamAbove: number; madhyamamAbove: number };
  /** Mahendra: good counts from bride's star to groom's star. */
  mahendraCounts: readonly number[];
  /** Rasi: grade by count from bride's rasi to groom's rasi (index 1..12). */
  rasiByCount: Readonly<Record<number, Grade>>;
  /** Poruthams that, if not matched, are flagged as major concerns regardless of score. */
  mandatory: readonly string[];
}

const RASI_BY_COUNT: Record<number, Grade> = {
  1: "MADHYAMAM", // same rasi: accepted when the stars differ
  2: "ADHAMAM", 3: "ADHAMAM", 4: "ADHAMAM", 5: "ADHAMAM",
  6: "ADHAMAM", // shashtashtaka (6/8)
  7: "UTTAMAM", // samasaptama, best
  8: "ADHAMAM", // shashtashtaka
  9: "UTTAMAM", 10: "UTTAMAM", 11: "UTTAMAM",
  12: "ADHAMAM", // dwirdwadasa (2/12)
};

export const RULES: Record<Tradition, TraditionRules> = {
  TAMIL: {
    // count ÷ 9 leaves remainder 2, 4, 6, 8 or 0
    dinaGood: (c) => [0, 2, 4, 6, 8].includes(c % 9),
    sthreeDeergha: { uttamamAbove: 13, madhyamamAbove: 7 },
    mahendraCounts: [4, 7, 10, 13, 16, 19, 22, 25],
    rasiByCount: RASI_BY_COUNT,
    mandatory: ["RAJJU", "VEDHA"],
  },
  KERALA: {
    dinaGood: (c) => [2, 4, 6, 8, 9, 11, 13, 15, 18, 20, 24, 26].includes(c),
    sthreeDeergha: { uttamamAbove: 13, madhyamamAbove: 7 },
    mahendraCounts: [4, 7, 10, 13, 16, 19, 22, 25],
    rasiByCount: RASI_BY_COUNT,
    mandatory: ["RAJJU", "VEDHA"],
  },
};

export const GRADE_POINTS: Record<Grade, number> = { UTTAMAM: 1, MADHYAMAM: 0.5, ADHAMAM: 0 };
