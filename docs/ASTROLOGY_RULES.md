# Porutham rules used by `@saptara/astro-engine` v1.0.0

**This needs sign-off from a practising astrologer before launch.** Matching rules differ between families, regions and texts. The engine encodes one common reading of each rule. Every threshold lives in `packages/astro-engine/src/data.ts` and `src/rules.ts`, so it can be changed without touching the logic. Each saved analysis records `engineVersion`, so old reports stay reproducible after a rule change.

"Count" means counting from the **bride's** star (or rasi) to the **groom's**, inclusive: same star = 1, the next star = 2, wrapping after 27 (or 12).

Grades: **Uttamam** = 1 point, **Madhyamam** = 0.5 point, **Adhamam** (not matching) = 0. The total is out of 10. **Rajju** and **Vedha** are *mandatory*: if either fails, the report says so prominently, whatever the score.

| Porutham | Rule (Tamil default) | Kerala difference |
|---|---|---|
| Dina | count ÷ 9 leaves 2, 4, 6, 8 or 0 → Uttamam, otherwise Adhamam | good only for counts 2, 4, 6, 8, 9, 11, 13, 15, 18, 20, 24, 26 |
| Gana | same gana → Uttamam; Deva–Manushya → Madhyamam; Rakshasa groom + Manushya bride → Madhyamam; Rakshasa bride with non-Rakshasa groom, or Rakshasa groom with Deva bride → Adhamam | same |
| Mahendra | count ∈ {4, 7, 10, 13, 16, 19, 22, 25} → Uttamam | same |
| Sthree Deergha | count > 13 → Uttamam; 8–13 → Madhyamam; ≤ 7 → Adhamam | same (review) |
| Yoni | enemy animals (horse–buffalo, elephant–lion, sheep–monkey, serpent–mongoose, dog–deer, cat–rat, cow–tiger) → Adhamam; same animal → Uttamam; otherwise Madhyamam | same |
| Rasi | rasi count 7 → Uttamam; 9, 10, 11 → Uttamam; 1 (same rasi) → Madhyamam; 2–6, 8, 12 → Adhamam | same (review) |
| Rasi Adhipathi | same lord, or lords mutual friends → Uttamam; either lord treats the other as an enemy → Adhamam; otherwise Madhyamam | same |
| Vasya | groom's rasi is in the bride's rasi's vasya list, or the other way round → Uttamam | same |
| Rajju | stars in different rajju → Uttamam; same rajju → Adhamam (rajju dosha) | same |
| Vedha | stars form a vedha pair → Adhamam | same |

Not yet included, because they need full planetary positions from the ephemeris: **Papasamyam** (important in Kerala matching), **Chevvai / Kuja dosha**, and **dasa sandhi**. The result says this in its `notes`.

Specific points for the astrologer to confirm:

1. Same-nakshatra couples: some traditions accept certain stars (e.g. Rohini, Thiruvathirai, Magam). The engine currently grades Dina by the plain rule and adds a note.
2. Rasi counts 3, 4, 5: graded Adhamam ("groom's rasi must be beyond the 6th from the bride's"). Some astrologers accept 3/11 and 4/10.
3. Vasya for Simha (Tula only, or Tula and Makara?) and for Tula and Vrischika (whether to include Kanni).
4. Gana exceptions (e.g. cancellation when the star count is above 14).
5. Kerala Sthree Deergha threshold.

Input checks that block the analysis, so the user is **never charged**: invalid dates or times, birthplace coordinates or time zone, nakshatra outside 1–27, rasi outside 1–12, pada outside 1–4, a rasi the nakshatra cannot fall in (pada-exact when a pada is given), a future date of birth, and a bride under 18 or groom under 21 (the legal marriage ages in India).


## Day timings shown with each daily prediction (Nov 2026)
Calculated for the member's birth place (Chennai if none), from that day's sunrise and sunset (NOAA solar formulas). Code: `packages/astro-engine/src/timings.ts`. Please have an astrologer cross-check a few days against your preferred panchangam before launch.

**Rahu Kalam, Yamagandam, Kuligai** — daytime (sunrise→sunset) is split into 8 equal parts; the part number by weekday is:

| | Sun | Mon | Tue | Wed | Thu | Fri | Sat |
|---|---|---|---|---|---|---|---|
| Rahu Kalam | 8 | 2 | 7 | 5 | 6 | 4 | 3 |
| Yamagandam | 5 | 4 | 3 | 2 | 1 | 7 | 6 |
| Kuligai | 7 | 6 | 5 | 4 | 3 | 2 | 1 |

**Gowri Panchangam** — day and night are each split into 8 parts named Uthi, Amirdha, Rogam, Laabam, Dhanam, Sugam, Soram, Visham in the weekday's fixed order (tables `GOWRI_DAY` / `GOWRI_NIGHT`, taken from published Tamil panchangams). Good: Amirdha, Uthi, Laabam, Dhanam, Sugam. Bad: Rogam, Soram, Visham. Note: printed sources differ on the last night part of Saturday; we follow Drik Panchang (Soram).

**Nalla Neram** — good Gowri slots that do not overlap Rahu Kalam, Yamagandam or Kuligai, from sunrise until 10 pm.

**Chandrashtamam** — when the transiting Moon is in the 8th rasi from the member's janma rasi (about 2¼ days a month). Start and end are found by searching the Moon's sidereal longitude (Lahiri) and refining to the minute. Shown as "today" when active, otherwise the next one.
