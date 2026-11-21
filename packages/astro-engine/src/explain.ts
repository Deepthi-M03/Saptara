// Human-readable reason for each porutham result, in English, Tamil and Malayalam, built only from
// the structured facts the engine computed (used by the website and the PDF report).
import type { Lang } from "./data.ts";
import type { PoruthamResult } from "./porutham.ts";

const GANA: Record<string, Record<Lang, string>> = {
  DEVA: { en: "Deva", ta: "தேவ", ml: "ദേവ" }, MANUSHYA: { en: "Manushya", ta: "மனுஷ", ml: "മനുഷ്യ" }, RAKSHASA: { en: "Rakshasa", ta: "ராட்சச", ml: "രാക്ഷസ" },
};
const ANIMAL: Record<string, Record<Lang, string>> = {
  HORSE: { en: "horse", ta: "குதிரை", ml: "കുതിര" }, ELEPHANT: { en: "elephant", ta: "யானை", ml: "ആന" }, SHEEP: { en: "sheep", ta: "ஆடு", ml: "ആട്" },
  SERPENT: { en: "serpent", ta: "பாம்பு", ml: "പാമ്പ്" }, DOG: { en: "dog", ta: "நாய்", ml: "നായ" }, CAT: { en: "cat", ta: "பூனை", ml: "പൂച്ച" },
  RAT: { en: "rat", ta: "எலி", ml: "എലി" }, COW: { en: "cow", ta: "பசு", ml: "പശു" }, BUFFALO: { en: "buffalo", ta: "எருமை", ml: "പോത്ത്" },
  TIGER: { en: "tiger", ta: "புலி", ml: "പുലി" }, DEER: { en: "deer", ta: "மான்", ml: "മാൻ" }, MONKEY: { en: "monkey", ta: "குரங்கு", ml: "കുരങ്ങ്" },
  MONGOOSE: { en: "mongoose", ta: "கீரி", ml: "കീരി" }, LION: { en: "lion", ta: "சிங்கம்", ml: "സിംഹം" },
};
const RAJJU: Record<string, Record<Lang, string>> = {
  PADA: { en: "Pada (feet)", ta: "பாத", ml: "പാദ" }, KATI: { en: "Kati (waist)", ta: "கடி (இடுப்பு)", ml: "കടി (അര)" }, NABHI: { en: "Nabhi (navel)", ta: "நாபி (வயிறு)", ml: "നാഭി" },
  KANTHA: { en: "Kantha (neck)", ta: "கண்ட (கழுத்து)", ml: "കണ്ഠ" }, SIRO: { en: "Siro (head)", ta: "சிரசு (தலை)", ml: "ശിരസ്സ്" },
};
const PLANET: Record<string, Record<Lang, string>> = {
  SUN: { en: "Sun", ta: "சூரியன்", ml: "സൂര്യൻ" }, MOON: { en: "Moon", ta: "சந்திரன்", ml: "ചന്ദ്രൻ" }, MARS: { en: "Mars", ta: "செவ்வாய்", ml: "ചൊവ്വ" },
  MERCURY: { en: "Mercury", ta: "புதன்", ml: "ബുധൻ" }, JUPITER: { en: "Jupiter", ta: "குரு", ml: "വ്യാഴം" }, VENUS: { en: "Venus", ta: "சுக்கிரன்", ml: "ശുക്രൻ" }, SATURN: { en: "Saturn", ta: "சனி", ml: "ശനി" },
};
const REL: Record<string, Record<Lang, string>> = { FRIEND: { en: "friend", ta: "நட்பு", ml: "മിത്രം" }, NEUTRAL: { en: "neutral", ta: "சமம்", ml: "സമം" }, ENEMY: { en: "enemy", ta: "பகை", ml: "ശത്രു" } };

export function explainPorutham(p: PoruthamResult, lang: Lang): string {
  const f = p.facts as Record<string, any>;
  const c = f.count;
  switch (p.code) {
    case "DINA": return { en: `Groom's star is ${c} from the bride's star.`, ta: `மணமகளின் நட்சத்திரத்திலிருந்து மணமகனின் நட்சத்திரம் ${c}-ஆவது.`, ml: `വധുവിന്റെ നക്ഷത്രത്തിൽ നിന്ന് വരന്റെ നക്ഷത്രം ${c}-ാമത്.` }[lang];
    case "MAHENDRA": return { en: `Count ${c} ${p.grade === "ADHAMAM" ? "is not" : "is"} a Mahendra position (4, 7, 10 …).`, ta: `எண்ணிக்கை ${c} — மகேந்திர நிலை${p.grade === "ADHAMAM" ? " அல்ல" : ""} (4, 7, 10 …).`, ml: `എണ്ണം ${c} — മാഹേന്ദ്ര സ്ഥാനം${p.grade === "ADHAMAM" ? " അല്ല" : ""} (4, 7, 10 …).` }[lang];
    case "STHREE_DEERGHA": return { en: `Groom's star is ${c} stars from the bride's.`, ta: `மணமகனின் நட்சத்திரம் மணமகளிடமிருந்து ${c} நட்சத்திரங்கள் தொலைவு.`, ml: `വരന്റെ നക്ഷത്രം വധുവിൽ നിന്ന് ${c} നക്ഷത്രം അകലെ.` }[lang];
    case "RASI": return { en: `Groom's rasi is ${c} from the bride's rasi.`, ta: `மணமகளின் ராசியிலிருந்து மணமகனின் ராசி ${c}-ஆவது.`, ml: `വധുവിന്റെ രാശിയിൽ നിന്ന് വരന്റെ രാശി ${c}-ാമത്.` }[lang];
    case "GANA": { const b = GANA[f.brideGana]![lang], g = GANA[f.groomGana]![lang];
      return { en: `Bride ${b} gana, groom ${g} gana.`, ta: `மணமகள் ${b} கணம், மணமகன் ${g} கணம்.`, ml: `വധു ${b} ഗണം, വരൻ ${g} ഗണം.` }[lang]; }
    case "YONI": { const b = ANIMAL[f.brideAnimal]![lang], g = ANIMAL[f.groomAnimal]![lang];
      return f.enemies ? { en: `${b} and ${g} are traditionally hostile yonis.`, ta: `${b} – ${g}: பகை யோனிகள்.`, ml: `${b} – ${g}: ശത്രു യോനികൾ.` }[lang]
        : { en: `${b} and ${g} are not hostile yonis.`, ta: `${b} – ${g}: பகை இல்லை.`, ml: `${b} – ${g}: ശത്രുതയില്ല.` }[lang]; }
    case "RASI_ADHIPATHI": { const b = PLANET[f.brideLord]![lang], g = PLANET[f.groomLord]![lang];
      if (f.brideLord === f.groomLord) return { en: `Both rasis are ruled by ${b}.`, ta: `இரு ராசிகளுக்கும் அதிபதி ${b}.`, ml: `രണ്ട് രാശികളുടെയും അധിപൻ ${b}.` }[lang];
      return { en: `${b} → ${g}: ${REL[f.brideToGroom]!.en}; ${g} → ${b}: ${REL[f.groomToBride]!.en}.`, ta: `${b} → ${g}: ${REL[f.brideToGroom]!.ta}; ${g} → ${b}: ${REL[f.groomToBride]!.ta}.`, ml: `${b} → ${g}: ${REL[f.brideToGroom]!.ml}; ${g} → ${b}: ${REL[f.groomToBride]!.ml}.` }[lang]; }
    case "VASYA": return f.vasya ? { en: "The rasis are vasya (mutually attracting).", ta: "ராசிகள் வசியமானவை.", ml: "രാശികൾ വശ്യമാണ്." }[lang] : { en: "The rasis are not in a vasya relationship.", ta: "ராசிகள் வசியமில்லை.", ml: "രാശികൾ വശ്യമല്ല." }[lang];
    case "RAJJU": { const b = RAJJU[f.brideRajju]![lang], g = RAJJU[f.groomRajju]![lang];
      return f.brideRajju !== f.groomRajju ? { en: `Different rajju (${b} / ${g}).`, ta: `வெவ்வேறு ரஜ்ஜு (${b} / ${g}).`, ml: `വ്യത്യസ്ത രജ്ജു (${b} / ${g}).` }[lang]
        : { en: `Both stars are in ${b} rajju (rajju dosha).`, ta: `இரு நட்சத்திரங்களும் ${b} ரஜ்ஜு (ரஜ்ஜு தோஷம்).`, ml: `രണ്ട് നക്ഷത്രങ്ങളും ${b} രജ്ജു (രജ്ജു ദോഷം).` }[lang]; }
    case "VEDHA": return f.vedha ? { en: "The two stars are a vedha (obstructing) pair.", ta: "இரு நட்சத்திரங்களும் வேதை ஜோடி.", ml: "രണ്ട് നക്ഷത്രങ്ങളും വേധ ജോഡി." }[lang] : { en: "The stars are not a vedha pair.", ta: "வேதை இல்லை.", ml: "വേധമില്ല." }[lang];
  }
  return p.reason;
}

export const NOTE_TEXT: Record<Lang, { sameStar: string; fullChart: string }> = {
  en: { sameStar: "Bride and groom share the same nakshatra. Several traditions accept this for specific stars only; confirm with an astrologer.", fullChart: "Papasamyam (dosha balance), Chevvai/Kuja dosha and dasa sandhi need full birth charts and are part of the detailed report once the ephemeris is connected." },
  ta: { sameStar: "மணமக்கள் இருவருக்கும் ஒரே நட்சத்திரம். சில மரபுகளில் குறிப்பிட்ட நட்சத்திரங்களுக்கு மட்டுமே ஏற்கப்படும்; ஜோதிடரிடம் உறுதி செய்யவும்.", fullChart: "பாப சாம்யம், செவ்வாய் தோஷம், தசா சந்தி ஆகியவற்றுக்கு முழு ஜாதகம் தேவை; விரிவான அறிக்கையில் சேர்க்கப்படும்." },
  ml: { sameStar: "വധൂവരന്മാർക്ക് ഒരേ നക്ഷത്രം. ചില സമ്പ്രദായങ്ങളിൽ പ്രത്യേക നക്ഷത്രങ്ങൾക്ക് മാത്രം സ്വീകാര്യം; ജ്യോതിഷിയുമായി ഉറപ്പാക്കുക.", fullChart: "പാപസാമ്യം, ചൊവ്വാദോഷം, ദശാസന്ധി എന്നിവയ്ക്ക് പൂർണ്ണ ജാതകം ആവശ്യമാണ്; വിശദമായ റിപ്പോർട്ടിൽ ഉൾപ്പെടുത്തും." },
};

import type { MatchResult } from "./porutham.ts";
const PNAME: Record<string, Record<Lang, string>> = {
  RAJJU: { en: "Rajju", ta: "ரஜ்ஜு", ml: "രജ്ജു" }, VEDHA: { en: "Vedha", ta: "வேதை", ml: "വേധം" },
};
export type VerdictLevel = "GOOD" | "ACCEPTABLE" | "WEAK" | "NOT_RECOMMENDED";
/**
 * Plain-language summary of a porutham result in the traditional sense. It describes what the rules
 * say; it is not, and never claims to be, a prediction about the marriage.
 */
export function verdict(r: MatchResult): { level: VerdictLevel; title: Record<Lang, string>; text: Record<Lang, string> } {
  const failed = r.mandatoryFailed.map((c) => PNAME[c] ?? { en: c, ta: c, ml: c });
  const list = (l: Lang) => failed.map((f) => f[l]).join(l === "en" ? " and " : ", ");
  if (failed.length) return { level: "NOT_RECOMMENDED",
    title: { en: "Not recommended by tradition", ta: "மரபுப்படி பரிந்துரைக்கப்படவில்லை", ml: "പരമ്പരാഗതമായി ശുപാർശ ചെയ്യുന്നില്ല" },
    text: { en: `${list("en")}, which tradition treats as essential, ${failed.length > 1 ? "do" : "does"} not match. Families usually do not proceed without consulting an astrologer.`,
      ta: `அவசியமாகக் கருதப்படும் ${list("ta")} பொருந்தவில்லை. ஜோதிடரை அணுகாமல் பொதுவாகத் தொடர்வதில்லை.`,
      ml: `അനിവാര്യമായി കണക്കാക്കുന്ന ${list("ml")} യോജിക്കുന്നില്ല. ജ്യോതിഷിയെ കാണാതെ സാധാരണ മുന്നോട്ടുപോകാറില്ല.` } };
  if (r.score >= 6) return { level: "GOOD",
    title: { en: "Good match by tradition", ta: "மரபுப்படி நல்ல பொருத்தம்", ml: "പരമ്പരാഗതമായി നല്ല പൊരുത്തം" },
    text: { en: `${r.matchedCount} of 10 poruthams agree and both essential checks (Rajju, Vedha) are satisfied. By traditional rules this alliance can be considered.`,
      ta: `10 பொருத்தங்களில் ${r.matchedCount} பொருந்துகின்றன; அவசியமான ரஜ்ஜு, வேதை இரண்டும் சரி. மரபுப்படி இந்த வரனைப் பரிசீலிக்கலாம்.`,
      ml: `10 പൊരുത്തങ്ങളിൽ ${r.matchedCount} യോജിക്കുന്നു; അനിവാര്യമായ രജ്ജുവും വേധവും ശരി. പരമ്പരാഗതമായി ഈ ആലോചന പരിഗണിക്കാം.` } };
  if (r.score >= 4.5) return { level: "ACCEPTABLE",
    title: { en: "Acceptable match", ta: "ஏற்கத்தக்க பொருத்தம்", ml: "സ്വീകാര്യമായ പൊരുത്തം" },
    text: { en: `Essential checks are satisfied and ${r.matchedCount} of 10 poruthams agree. Some poruthams need consideration; many families proceed after an astrologer's advice.`,
      ta: `அவசியமானவை சரி; 10-ல் ${r.matchedCount} பொருந்துகின்றன. சில பொருத்தங்களைக் கவனிக்க வேண்டும்; ஜோதிடர் ஆலோசனையுடன் தொடரலாம்.`,
      ml: `അനിവാര്യമായവ ശരി; 10-ൽ ${r.matchedCount} യോജിക്കുന്നു. ചില പൊരുത്തങ്ങൾ ശ്രദ്ധിക്കണം; ജ്യോതിഷിയുടെ ഉപദേശത്തോടെ മുന്നോട്ടുപോകാം.` } };
  return { level: "WEAK",
    title: { en: "Weak match by tradition", ta: "மரபுப்படி குறைந்த பொருத்தம்", ml: "പരമ്പരാഗതമായി കുറഞ്ഞ പൊരുത്തം" },
    text: { en: `Only ${r.matchedCount} of 10 poruthams agree. Traditionally this is considered a weak match; consult an astrologer before deciding.`,
      ta: `10-ல் ${r.matchedCount} மட்டுமே பொருந்துகின்றன. மரபுப்படி குறைந்த பொருத்தம்; முடிவெடுக்கும் முன் ஜோதிடரை அணுகவும்.`,
      ml: `10-ൽ ${r.matchedCount} മാത്രം യോജിക്കുന്നു. പരമ്പരാഗതമായി കുറഞ്ഞ പൊരുത്തം; തീരുമാനിക്കുംമുമ്പ് ജ്യോതിഷിയെ കാണുക.` } };
}
