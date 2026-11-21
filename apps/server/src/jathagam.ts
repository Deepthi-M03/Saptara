import { nearestPlace, validTimeZone } from "./places.ts";
import {
  matchPorutham, birthChart, dailyPrediction, dayTimings, NAKSHATRAS, RASIS, ENGINE_VERSION, DISCLAIMER, rasiOf, rasisForNakshatra, explainPorutham, NOTE_TEXT, verdict,
  type PersonInput, type MatchResult,
} from "../../../packages/astro-engine/src/index.ts";
import { istDate } from "../../../packages/payments/src/index.ts";
import type { Db } from "./db/pg.ts";
import { HttpError, Router, bad, notFound } from "./http.ts";
import { V } from "./v.ts";
import type { Billing } from "./billing.ts";
import type { Ai } from "./ai.ts";
import type { Notifier } from "./notify.ts";
import { searchPlaces } from "./places.ts";
import { esc, htmlToPdf, REPORT_CSS } from "./pdf.ts";
import { saveFile, readFile } from "./storage.ts";
import { createHash } from "node:crypto";

type L = "en" | "ta" | "ml";
const PORUTHAM_NAMES: Record<string, Record<L, string>> = {
  DINA: { en: "Dina", ta: "தினப் பொருத்தம்", ml: "ദിനപ്പൊരുത്തം" }, GANA: { en: "Gana", ta: "கணப் பொருத்தம்", ml: "ഗണപ്പൊരുത്തം" },
  MAHENDRA: { en: "Mahendra", ta: "மகேந்திரப் பொருத்தம்", ml: "മാഹേന്ദ്രപ്പൊരുത്തം" }, STHREE_DEERGHA: { en: "Sthree Deergha", ta: "ஸ்திரீ தீர்க்கம்", ml: "സ്ത്രീദീർഘം" },
  YONI: { en: "Yoni", ta: "யோனிப் பொருத்தம்", ml: "യോനിപ്പൊരുത്തം" }, RASI: { en: "Rasi", ta: "ராசிப் பொருத்தம்", ml: "രാശിപ്പൊരുത്തം" },
  RASI_ADHIPATHI: { en: "Rasi Adhipathi", ta: "ராசி அதிபதிப் பொருத்தம்", ml: "രാശ്യാധിപപ്പൊരുത്തം" }, VASYA: { en: "Vasya", ta: "வசியப் பொருத்தம்", ml: "വശ്യപ്പൊരുത്തം" },
  RAJJU: { en: "Rajju", ta: "ரஜ்ஜுப் பொருத்தம்", ml: "രജ്ജുപ്പൊരുത്തം" }, VEDHA: { en: "Vedha", ta: "வேதைப் பொருத்தம்", ml: "വേധപ്പൊരുത്തം" },
};
const GRADE_NAMES: Record<string, Record<L, string>> = {
  UTTAMAM: { en: "Excellent (Uttamam)", ta: "உத்தமம்", ml: "ഉത്തമം" }, MADHYAMAM: { en: "Acceptable (Madhyamam)", ta: "மத்திமம்", ml: "മധ്യമം" }, ADHAMAM: { en: "Not matching", ta: "பொருத்தம் இல்லை", ml: "പൊരുത്തമില്ല" },
};
const DISCLAIMER_L: Record<L, string> = {
  en: DISCLAIMER,
  ta: "ஜாதகப் பொருத்தம் ஒரு பாரம்பரிய நம்பிக்கை சார்ந்த நடைமுறை. இது அறிவியல் மதிப்பீடு அல்ல; திருமண இணக்கத்தையோ மகிழ்ச்சியையோ உறுதிப்படுத்தவோ கணிக்கவோ இயலாது.",
  ml: "ജാതകപ്പൊരുത്തം ഒരു പരമ്പരാഗത വിശ്വാസാധിഷ്ഠിത രീതിയാണ്. ഇത് ശാസ്ത്രീയ വിലയിരുത്തലല്ല; ദാമ്പത്യ പൊരുത്തമോ സന്തോഷമോ ഉറപ്പുനൽകുകയോ പ്രവചിക്കുകയോ ചെയ്യുന്നില്ല.",
};

function templateExplanation(r: MatchResult): Record<L, string> {
  const n = r.matchedCount, s = r.score;
  const man = r.mandatoryFailed.map((c) => PORUTHAM_NAMES[c]!);
  return {
    en: `${n} of 10 poruthams agree (score ${s} / 10). ` + (man.length ? `${man.map((m) => m.en).join(" and ")} — traditionally treated as essential — ${man.length > 1 ? "do" : "does"} not match, so families usually consult an astrologer before proceeding.` : "Both essential checks (Rajju and Vedha) are satisfied.") + " Look at the individual results below for details.",
    ta: `10 பொருத்தங்களில் ${n} பொருந்துகின்றன (மதிப்பெண் ${s} / 10). ` + (man.length ? `அவசியமாகக் கருதப்படும் ${man.map((m) => m.ta).join(", ")} பொருந்தவில்லை; தொடர்வதற்கு முன் ஜோதிடரை அணுகுவது வழக்கம்.` : "அவசியமான ரஜ்ஜு, வேதை ஆகிய இரண்டும் பொருந்துகின்றன.") + " விவரங்களுக்குக் கீழே உள்ள முடிவுகளைப் பாருங்கள்.",
    ml: `10 പൊരുത്തങ്ങളിൽ ${n} എണ്ണം യോജിക്കുന്നു (സ്കോർ ${s} / 10). ` + (man.length ? `അനിവാര്യമായി കണക്കാക്കുന്ന ${man.map((m) => m.ml).join(", ")} യോജിക്കുന്നില്ല; മുന്നോട്ടുപോകുംമുമ്പ് ജ്യോതിഷിയെ സമീപിക്കുന്നതാണ് പതിവ്.` : "അനിവാര്യമായ രജ്ജുവും വേധവും യോജിക്കുന്നു.") + " വിശദാംശങ്ങൾക്ക് താഴെയുള്ള ഫലങ്ങൾ കാണുക.",
  };
}

export function makeJathagam(db: Db, billing: Billing, ai: Ai, notifier: Notifier) {
  async function hasConsent(userId: string) {
    const r = await db.one(`SELECT granted FROM "ConsentRecord" WHERE "userId"=$1 AND purpose='ASTROLOGY_PROCESSING' ORDER BY "createdAt" DESC LIMIT 1`, [userId]);
    return r?.granted === true;
  }

  // ── product: ₹1 daily prediction for one IST date
  billing.handlers.set("DAILY_PREDICTION", {
    async prepare(t, userId, body) {
      const date = String(body?.date ?? "");
      const today = istDate(new Date()), tomorrow = istDate(new Date(Date.now() + 86_400_000));
      if (date !== today && date !== tomorrow) throw bad("DATE_NOT_ALLOWED", "Predictions can be bought for today or tomorrow.");
      if (!(await t.one(`SELECT 1 FROM "HoroscopeProfile" WHERE "userId"=$1`, [userId]))) throw bad("NO_BIRTH_DETAILS", "Add your birth details first.");
      if (await t.one(`SELECT 1 FROM "HoroscopePrediction" WHERE "userId"=$1 AND "forDate"=$2`, [userId, date])) throw new HttpError(409, "ALREADY_PAID", "You already have this day's prediction.");
      return { targetRef: date, description: `Daily prediction for ${date}` };
    },
    async grant(t, o) {
      const hp = await t.one(`SELECT rasi, nakshatra FROM "HoroscopeProfile" WHERE "userId"=$1`, [o.userId]);
      const p = dailyPrediction({ rasi: hp!.rasi, nakshatra: hp!.nakshatra }, o.targetRef);
      await t.query(`INSERT INTO "HoroscopePrediction"("userId","forDate",rasi,nakshatra,content,inputs,"orderId") VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT ("userId","forDate") DO NOTHING`,
        [o.userId, o.targetRef, hp!.rasi, hp!.nakshatra, p.text, p.facts, o.id]);
    },
    async revoke(t, o) { await t.query(`DELETE FROM "HoroscopePrediction" WHERE "orderId"=$1`, [o.id]); },
  });

  // ── product: ₹10 matching analysis
  billing.handlers.set("MATCH_ANALYSIS", {
    async prepare(t, userId, body) {
      const id = String(body?.analysisId ?? "");
      if (!/^[0-9a-f-]{36}$/.test(id)) throw bad("VALIDATION", "analysisId required");
      const a = await t.one(`SELECT status FROM "HoroscopeAnalysis" WHERE id=$1 AND "userId"=$2`, [id, userId]);
      if (!a) throw notFound("Analysis not found");
      if (a.status === "INVALID_INPUT") throw bad("INVALID_INPUT", "This analysis has invalid birth details and cannot be purchased.");
      if (a.status === "PAID") throw new HttpError(409, "ALREADY_PAID", "You have already paid for this analysis.");
      return { targetRef: id, analysisId: id, description: "Jathagam matching analysis" };
    },
    async grant(t, o) { await t.query(`UPDATE "HoroscopeAnalysis" SET status='PAID', "paidAt"=now() WHERE id=$1 AND status='AWAITING_PAYMENT'`, [o.analysisId]); },
    async revoke(t, o) { await t.query(`UPDATE "HoroscopeAnalysis" SET status='AWAITING_PAYMENT', "paidAt"=NULL WHERE id=$1`, [o.analysisId]); },
  });

  function readPerson(src: any, role: "bride" | "groom"): { input: PersonInput; computed: ReturnType<typeof birthChart> | null; errors: Record<string, string> } {
    const v = new V(src);
    const name = v.str("name", { max: 80 });
    const dateOfBirth = v.date("dateOfBirth");
    const birthTime = v.str("birthTime", { re: /^([01]\d|2[0-3]):[0-5]\d$/ });
    const place = src?.birthPlace ?? {};
    const rasi = v.int("rasi", { optional: true, min: 1, max: 12 });
    const nakshatra = v.int("nakshatra", { optional: true, min: 1, max: 27 });
    const pada = v.int("pada", { optional: true, min: 1, max: 4 });
    const errors: Record<string, string> = Object.fromEntries(Object.entries(v.errors).map(([k, e]) => [`${role}.${k}`, e]));
    let computed: ReturnType<typeof birthChart> | null = null;
    const pv = new V(place); const lat = pv.num("latitude", { min: -90, max: 90 }), lon = pv.num("longitude", { min: -180, max: 180 }); const tz = pv.str("timezone", { max: 40 }); const pname = pv.str("name", { max: 160 });
    for (const [k, e] of Object.entries(pv.errors)) errors[`${role}.birthPlace.${k}`] = e;
    if (!Object.keys(errors).length) {
      try { computed = birthChart({ date: dateOfBirth, time: birthTime, timeZone: tz, latitude: lat, longitude: lon }); }
      catch { errors[`${role}.birthPlace.timezone`] = "INVALID"; }
    }
    // Use the star the family supplied; otherwise use the computed Moon position.
    const padaFinal = pada ?? (!nakshatra ? computed?.moon.pada : undefined);
    const input: PersonInput = {
      name, dateOfBirth, birthTime, birthPlace: { name: pname, latitude: lat, longitude: lon, timezone: tz },
      nakshatra: nakshatra ?? computed?.moon.nakshatra ?? 0,
      rasi: rasi ?? (nakshatra && pada ? rasiOf(nakshatra, pada) : nakshatra ? (rasisForNakshatra(nakshatra).length === 1 ? rasisForNakshatra(nakshatra)[0]! : 0) : computed?.moon.rasi ?? 0),
      ...(padaFinal ? { pada: padaFinal } : {}),
    };
    return { input, computed, errors };
  }

  async function explanation(a: any): Promise<Record<L, string>> {
    if (a.explanation) return a.explanation;
    const r = a.result as MatchResult;
    const fallback = templateExplanation(r);
    const facts = r.poruthams.map((p) => `${p.code}: ${p.grade} (${p.reason})`).join("\n");
    const { text } = await ai.multilingual({
      feature: "MATCH_EXPLANATION", userId: a.userId,
      system: "You explain South Indian horoscope matching (porutham) results to families in plain, warm, neutral language. Use ONLY the facts given. Never change a grade, never add poruthams, never predict marital success or failure, never claim certainty. Mention that matching is a traditional belief.",
      prompt: `Tradition: ${r.tradition}. Score ${r.score}/10, ${r.matchedCount} of 10 agree. Essential checks failed: ${r.mandatoryFailed.join(", ") || "none"}.\nResults:\n${facts}\nWrite a 3–4 sentence summary.`,
    }, fallback);
    await db.query(`UPDATE "HoroscopeAnalysis" SET explanation=$2 WHERE id=$1`, [a.id, text]);
    return text;
  }

  function reportHtml(a: any, lang: L, expl: Record<L, string>): string {
    const r = a.result as MatchResult;
    const cls = (g: string) => (g === "UTTAMAM" ? "ok" : g === "MADHYAMAM" ? "mid" : "no");
    const nk = (n: number) => NAKSHATRAS[n - 1]![lang], rs = (n: number) => RASIS[n - 1]![lang];
    const L = { en: { title: "Jathagam Matching Report", bride: "Bride", groom: "Groom", star: "Nakshatra", rasi: "Rasi", born: "Born", score: "Score", porutham: "Porutham", result: "Result", detail: "Detail", summary: "Summary", essential: "Essential", notes: "Notes", trad: "Tradition" },
      ta: { title: "ஜாதகப் பொருத்த அறிக்கை", bride: "மணமகள்", groom: "மணமகன்", star: "நட்சத்திரம்", rasi: "ராசி", born: "பிறப்பு", score: "மதிப்பெண்", porutham: "பொருத்தம்", result: "முடிவு", detail: "விவரம்", summary: "சுருக்கம்", essential: "அவசியம்", notes: "குறிப்புகள்", trad: "மரபு" },
      ml: { title: "ജാതകപ്പൊരുത്ത റിപ്പോർട്ട്", bride: "വധു", groom: "വരൻ", star: "നക്ഷത്രം", rasi: "രാശി", born: "ജനനം", score: "സ്കോർ", porutham: "പൊരുത്തം", result: "ഫലം", detail: "വിശദാംശം", summary: "സംഗ്രഹം", essential: "അനിവാര്യം", notes: "കുറിപ്പുകൾ", trad: "സമ്പ്രദായം" } }[lang];
    // A matrimony member's birth date, time and place are never printed for the person who bought the check.
    const person = (p: any, x: any, role: string) => `<td><b>${esc(p.name)}</b><br>${a.partnerRole === role ? "" : `${L.born}: ${esc(p.dateOfBirth)} ${esc(p.birthTime)}, ${esc(p.birthPlace?.name)}<br>`}${L.star}: ${esc(nk(x.nakshatra))} · ${L.rasi}: ${esc(rs(x.rasi))}</td>`;
    return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${L.title}</title><style>${REPORT_CSS}</style></head><body>
      <div class="brand"><div><h1>Saptara</h1><div class="muted">${L.title}</div></div><div class="muted" style="text-align:right">#${esc(a.id.slice(0, 8))}<br>${istDate(a.paidAt ?? a.createdAt)}<br>${L.trad}: ${r.tradition === "TAMIL" ? "Tamil" : "Kerala"}</div></div>
      <table><tr><th>${L.bride}</th><th>${L.groom}</th></tr><tr>${person(a.bride, r.bride, "bride")}${person(a.groom, r.groom, "groom")}</tr></table>
      <div class="box"><span class="score">${r.score} / ${r.maxScore}</span> &nbsp; <span class="muted">${r.matchedCount}/10</span>
      ${r.mandatoryFailed.length ? `<div class="no">${L.essential}: ${r.mandatoryFailed.map((c) => esc(PORUTHAM_NAMES[c]![lang])).join(", ")} ✗</div>` : ""}</div>
      <h2>${L.summary}</h2><p>${esc(expl[lang])}</p>
      <table><tr><th>${L.porutham}</th><th>${L.result}</th><th>${L.detail}</th></tr>
      ${r.poruthams.map((p) => `<tr><td>${esc(PORUTHAM_NAMES[p.code]![lang])}${p.mandatory ? " *" : ""}</td><td class="${cls(p.grade)}">${esc(GRADE_NAMES[p.grade]![lang])}</td><td>${esc(explainPorutham(p, lang))}</td></tr>`).join("")}</table>
      <p class="muted">* ${L.essential}</p>
      <h2>${L.notes}</h2><ul>${[...(r.bride.nakshatra === r.groom.nakshatra ? [NOTE_TEXT[lang].sameStar] : []), NOTE_TEXT[lang].fullChart].map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
      <p class="disclaimer">${esc(DISCLAIMER_L[lang])}<br>Engine ${esc(a.engineVersion)} · Lahiri ayanamsa · Generated by Saptara.</p></body></html>`;
  }

  function routes(r: Router) {
    r.get("/api/places", async (c) => searchPlaces(String(c.query.get("q") ?? "").slice(0, 80)), { rate: ["places", 60] });
    r.get("/api/jathagam/reference", async () => ({ nakshatras: NAKSHATRAS, rasis: RASIS, poruthams: PORUTHAM_NAMES, grades: GRADE_NAMES, disclaimer: DISCLAIMER_L }));

    // Free: compute star/rasi from birth details (used to pre-fill forms)
    r.post("/api/jathagam/compute", async (c) => {
      const { computed, errors } = readPerson({ ...c.body, name: "x" }, "bride");
      if (!computed) throw bad("VALIDATION", "Please check the birth details.", errors);
      return computed;
    }, { rate: ["compute", 30] });

    r.get("/api/jathagam/birth-details", async (c) => {
      const b = await db.one(`SELECT gender, to_char("dateOfBirth",'YYYY-MM-DD') AS "dateOfBirth", to_char("birthTime",'HH24:MI') AS "birthTime", "birthTimeKnown", "placeName", country, state, district, latitude, longitude, timezone FROM "UserBirthDetails" WHERE "userId"=$1`, [c.user!.id]);
      const h = await db.one(`SELECT rasi, nakshatra, pada, lagna, chart, "computedAt" FROM "HoroscopeProfile" WHERE "userId"=$1`, [c.user!.id]);
      return { birthDetails: b, horoscope: h, consent: await hasConsent(c.user!.id) };
    }, { auth: true });

    r.put("/api/jathagam/birth-details", async (c) => {
      const v = new V(c.body);
      const gender = v.oneOf("gender", ["FEMALE", "MALE", "OTHER"] as const);
      const dateOfBirth = v.date("dateOfBirth");
      const birthTime = v.str("birthTime", { re: /^([01]\d|2[0-3]):[0-5]\d$/ });
      const placeName = v.str("placeName", { max: 160 }); const country = v.str("country", { re: /^[A-Z]{2}$/ });
      const state = v.str("state", { max: 80 }); const district = v.str("district", { max: 80 });
      const latitude = v.num("latitude", { min: -90, max: 90 }); const longitude = v.num("longitude", { min: -180, max: 180 });
      const timezone = v.str("timezone", { max: 40 });
      const birthTimeKnown = v.bool("birthTimeKnown", { optional: true }) ?? true;
      v.done();
      if (dateOfBirth > istDate(new Date()) || dateOfBirth < "1900-01-01") throw bad("VALIDATION", "Date of birth is out of range.", { dateOfBirth: "INVALID_DATE" });
      if (!(await hasConsent(c.user!.id))) {
        if (c.body.consent !== true) throw bad("CONSENT_REQUIRED", "Please agree to processing your birth details for astrology.");
        await db.query(`INSERT INTO "ConsentRecord"("userId",purpose,granted,"noticeVersion",language,ip) VALUES ($1,'ASTROLOGY_PROCESSING',true,'2026-11',$2,$3)`, [c.user!.id, c.user!.preferredLanguage, c.ip]);
      }
      let chart;
      try { chart = birthChart({ date: dateOfBirth, time: birthTime, timeZone: timezone, latitude, longitude }); }
      catch { throw bad("VALIDATION", "Unknown time zone.", { timezone: "INVALID" }); }
      await db.tx(async (t) => {
        await t.query(`INSERT INTO "UserBirthDetails"("userId",gender,"dateOfBirth","birthTime","birthTimeKnown","placeName",country,state,district,latitude,longitude,timezone,"geocodeSource")
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'saptara') ON CONFLICT ("userId") DO UPDATE SET gender=EXCLUDED.gender,"dateOfBirth"=EXCLUDED."dateOfBirth","birthTime"=EXCLUDED."birthTime",
          "birthTimeKnown"=EXCLUDED."birthTimeKnown","placeName"=EXCLUDED."placeName",country=EXCLUDED.country,state=EXCLUDED.state,district=EXCLUDED.district,latitude=EXCLUDED.latitude,longitude=EXCLUDED.longitude,timezone=EXCLUDED.timezone,"updatedAt"=now()`,
          [c.user!.id, gender, dateOfBirth, birthTime, birthTimeKnown, placeName, country, state, district, latitude, longitude, timezone]);
        await t.query(`INSERT INTO "HoroscopeProfile"("userId",rasi,nakshatra,pada,lagna,chart,"engineVersion") VALUES ($1,$2,$3,$4,$5,$6,$7)
          ON CONFLICT ("userId") DO UPDATE SET rasi=EXCLUDED.rasi,nakshatra=EXCLUDED.nakshatra,pada=EXCLUDED.pada,lagna=EXCLUDED.lagna,chart=EXCLUDED.chart,"engineVersion"=EXCLUDED."engineVersion","computedAt"=now()`,
          [c.user!.id, chart.moon.rasi, chart.moon.nakshatra, chart.moon.pada, birthTimeKnown ? chart.lagna.rasi : null, chart, ENGINE_VERSION]);
      });
      return { horoscope: { rasi: chart.moon.rasi, nakshatra: chart.moon.nakshatra, pada: chart.moon.pada, lagna: birthTimeKnown ? chart.lagna.rasi : null, chart } };
    }, { auth: true });

    // ── daily predictions
    r.get("/api/jathagam/daily", async (c) => {
      const list = await db.query(`SELECT id, to_char("forDate",'YYYY-MM-DD') AS date, content->'en'->>'headline' AS headline, "createdAt",
          (SELECT status FROM "PaymentOrder" o WHERE o.id=p."orderId") AS "paymentStatus" FROM "HoroscopePrediction" p WHERE "userId"=$1 ORDER BY "forDate" DESC LIMIT 120`, [c.user!.id]);
      const plan = await db.one(`SELECT "pricePaise" FROM "SubscriptionPlan" WHERE code='DAILY_PREDICTION'`);
      return { today: istDate(new Date()), tomorrow: istDate(new Date(Date.now() + 86_400_000)), pricePaise: plan?.pricePaise, purchased: list };
    }, { auth: true });
    r.get("/api/jathagam/daily/:date", async (c) => {
      const p = await db.one(`SELECT to_char("forDate",'YYYY-MM-DD') AS date, rasi, nakshatra, content, inputs, "createdAt", "orderId" FROM "HoroscopePrediction" WHERE "userId"=$1 AND "forDate"=$2`, [c.user!.id, c.params.date]);
      if (!p) throw new HttpError(402, "NOT_PURCHASED", "Buy this day's prediction to view it.");
      // Nalla Neram, Rahu Kalam, Yamagandam, Kuligai, Gowri Panchangam and Chandrashtamam for where the member is now
      // (the browser's location, sent as ?lat=&lon=&tz=); otherwise their birth place, otherwise Chennai.
      const lat = Number(c.query.get("lat")), lon = Number(c.query.get("lon")), tz = String(c.query.get("tz") ?? "");
      let place: { latitude: number; longitude: number; timeZone: string; name: string; source: "CURRENT" | "BIRTH" | "DEFAULT" };
      if (c.query.has("lat") && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 66 && Math.abs(lon) <= 180 && validTimeZone(tz)) {
        const near = nearestPlace(lat, lon);
        place = { latitude: Math.round(lat * 100) / 100, longitude: Math.round(lon * 100) / 100, timeZone: tz, name: near ? near.name : "", source: "CURRENT" };
      } else {
        const bd = await db.one(`SELECT latitude, longitude, timezone, "placeName" FROM "UserBirthDetails" WHERE "userId"=$1`, [c.user!.id]);
        place = bd ? { latitude: Number(bd.latitude), longitude: Number(bd.longitude), timeZone: bd.timezone, name: bd.placeName, source: "BIRTH" } : { latitude: 13.0827, longitude: 80.2707, timeZone: "Asia/Kolkata", name: "Chennai", source: "DEFAULT" };
      }
      const timings = { ...dayTimings({ date: p.date, latitude: place.latitude, longitude: place.longitude, timeZone: place.timeZone, janmaRasi: p.rasi }), placeName: place.name, placeSource: place.source };
      return { ...p, timings };
    }, { auth: true });

    // ── matching
    r.post("/api/jathagam/matches", async (c) => {
      const v = new V(c.body); const tradition = v.oneOf("tradition", ["TAMIL", "KERALA"] as const); v.done();
      const b = readPerson(c.body.bride, "bride"), g = readPerson(c.body.groom, "groom");
      const pre = { ...b.errors, ...g.errors };
      const res = Object.keys(pre).length ? null : matchPorutham({ tradition, bride: b.input, groom: g.input }, { today: istDate(new Date()) });
      if (!res || !res.ok) {
        const errors = res && !res.ok ? Object.fromEntries(res.errors.map((e) => [e.field, e.code])) : pre;
        // Stored for audit; INVALID_INPUT can never be purchased → the user is never charged.
        await db.query(`INSERT INTO "HoroscopeAnalysis"("userId",tradition,bride,groom,status,"engineVersion","errorCode") VALUES ($1,$2,$3,$4,'INVALID_INPUT',$5,$6)`,
          [c.user!.id, tradition, c.body.bride ?? {}, c.body.groom ?? {}, ENGINE_VERSION, Object.values(errors)[0] ?? "INVALID"]);
        throw new HttpError(422, "INVALID_BIRTH_DETAILS", "We could not calculate the match from these details. You have not been charged.", errors);
      }
      const warnings: string[] = [];
      for (const [role, p] of [["bride", b], ["groom", g]] as const) {
        if (p.computed && c.body[role]?.nakshatra && p.computed.moon.nakshatra !== p.input.nakshatra) warnings.push(`${role}: the nakshatra you entered (${NAKSHATRAS[p.input.nakshatra - 1]!.en}) differs from the one calculated from the birth time (${NAKSHATRAS[p.computed.moon.nakshatra - 1]!.en}). Your entered star is used.`);
        if (p.computed?.nearBoundary) warnings.push(`${role}: the Moon was within minutes of a nakshatra boundary at birth; please confirm the exact birth time.`);
      }
      const a = await db.one(`INSERT INTO "HoroscopeAnalysis"("userId",tradition,bride,groom,status,result,score,"maxScore","engineVersion") VALUES ($1,$2,$3,$4,'AWAITING_PAYMENT',$5,$6,$7,$8) RETURNING id`,
        [c.user!.id, tradition, { ...b.input, computed: b.computed?.moon ?? null }, { ...g.input, computed: g.computed?.moon ?? null }, res, res.score, res.maxScore, ENGINE_VERSION]);
      const plan = await db.one(`SELECT "pricePaise" FROM "SubscriptionPlan" WHERE code='MATCH_ANALYSIS'`);
      return { id: a!.id, status: "AWAITING_PAYMENT", pricePaise: plan!.pricePaise, warnings,
        preview: { bride: { name: b.input.name, nakshatra: b.input.nakshatra, rasi: b.input.rasi }, groom: { name: g.input.name, nakshatra: g.input.nakshatra, rasi: g.input.rasi } } };
    }, { auth: true, rate: ["match", 20] });

    r.get("/api/jathagam/matches", async (c) => (await db.query(`SELECT id, tradition, status, score, "maxScore", bride->>'name' AS "brideName", groom->>'name' AS "groomName",
        (bride->>'nakshatra')::int AS "brideStar", (groom->>'nakshatra')::int AS "groomStar", "createdAt", "paidAt", "errorCode", result
      FROM "HoroscopeAnalysis" WHERE "userId"=$1 AND status<>'INVALID_INPUT' ORDER BY "createdAt" DESC LIMIT 100`, [c.user!.id]))
      .map(({ result, ...m }) => ({ ...m, verdict: m.status === "PAID" && result ? verdict(result).level : null, mandatoryFailed: m.status === "PAID" ? result?.mandatoryFailed ?? [] : null })), { auth: true });

    r.get("/api/jathagam/matches/:id", async (c) => {
      const a = await db.one(`SELECT * FROM "HoroscopeAnalysis" WHERE id=$1 AND "userId"=$2`, [c.params.id, c.user!.id]);
      if (!a) throw notFound();
      const base = { id: a.id, tradition: a.tradition, status: a.status, createdAt: a.createdAt, paidAt: a.paidAt,
        bride: { name: a.bride.name, nakshatra: a.bride.nakshatra, rasi: a.bride.rasi }, groom: { name: a.groom.name, nakshatra: a.groom.nakshatra, rasi: a.groom.rasi } };
      if (a.status !== "PAID") return { ...base, pricePaise: (await db.one(`SELECT "pricePaise" FROM "SubscriptionPlan" WHERE code='MATCH_ANALYSIS'`))!.pricePaise };
      const r = a.result as MatchResult;
      const reasons = Object.fromEntries((["en", "ta", "ml"] as const).map((l) => [l, Object.fromEntries(r.poruthams.map((p) => [p.code, explainPorutham(p, l)]))]));
      const notes = Object.fromEntries((["en", "ta", "ml"] as const).map((l) => [l, [...(r.bride.nakshatra === r.groom.nakshatra ? [NOTE_TEXT[l].sameStar] : []), NOTE_TEXT[l].fullChart]]));
      const chartOf = (x: any) => { try { return birthChart({ date: x.dateOfBirth, time: x.birthTime, timeZone: x.birthPlace.timezone, latitude: x.birthPlace.latitude, longitude: x.birthPlace.longitude }); } catch { return null; } };
      return { ...base, result: r, reasons, notes, verdict: verdict(r), charts: { bride: chartOf(a.bride), groom: chartOf(a.groom) }, explanation: await explanation(a), disclaimer: DISCLAIMER_L };
    }, { auth: true });

    r.get("/api/jathagam/matches/:id/report", async (c) => {
      const a = await db.one(`SELECT * FROM "HoroscopeAnalysis" WHERE id=$1 AND "userId"=$2`, [c.params.id, c.user!.id]);
      if (!a) throw notFound();
      if (a.status !== "PAID") throw new HttpError(402, "NOT_PURCHASED", "Complete payment to download the report.");
      const lang = (["en", "ta", "ml"].includes(String(c.query.get("lang"))) ? c.query.get("lang") : "en") as L;
      const html = reportHtml(a, lang, await explanation(a));
      if (c.query.get("format") === "pdf") {
        const existing = await db.one(`SELECT "storageKey" FROM "HoroscopeReport" WHERE "analysisId"=$1 AND language=$2 AND kind='MATCHING'`, [a.id, lang]);
        let pdf = existing ? await readFile(existing.storageKey) : null;
        if (!pdf) {
          pdf = await htmlToPdf(html);
          if (pdf) {
            const key = `reports/${c.user!.id}/${a.id}-${lang}.pdf`;
            await saveFile(key, pdf);
            await db.query(`INSERT INTO "HoroscopeReport"("analysisId","userId",kind,language,"storageKey",sha256) VALUES ($1,$2,'MATCHING',$3,$4,$5)`, [a.id, c.user!.id, lang, key, createHash("sha256").update(pdf).digest("hex")]);
          }
        }
        if (pdf) {
          c.res.setHeader("Content-Type", "application/pdf");
          c.res.setHeader("Content-Disposition", `attachment; filename="saptara-porutham-${a.id.slice(0, 8)}-${lang}.pdf"`);
          return void c.res.end(pdf);
        }
      }
      c.res.setHeader("Content-Type", "text/html; charset=utf-8");
      c.res.end(html);
    }, { auth: true });

    r.get("/api/jathagam/reports", async (c) => db.query(`SELECT r.id, r."analysisId", r.kind, r.language, r."createdAt", a.bride->>'name' AS "brideName", a.groom->>'name' AS "groomName"
      FROM "HoroscopeReport" r LEFT JOIN "HoroscopeAnalysis" a ON a.id=r."analysisId" WHERE r."userId"=$1 ORDER BY r."createdAt" DESC`, [c.user!.id]), { auth: true });
  }

  /** 06:00 IST job: tell recent daily-prediction buyers that a new day is available. */
  async function announceDaily() {
    const users = await db.query(`SELECT DISTINCT "userId" FROM "HoroscopePrediction" WHERE "createdAt" > now() - interval '30 days'`);
    for (const u of users) await notifier.notify(u.userId, "DAILY_AVAILABLE", { en: "Today's prediction is ready", ta: "இன்றைய ராசி பலன் தயார்", ml: "ഇന്നത്തെ ദിവസഫലം തയ്യാർ" },
      { en: "Your daily horoscope for today can be viewed for ₹1.", ta: "இன்றைய ராசி பலனை ₹1க்குப் பார்க்கலாம்.", ml: "ഇന്നത്തെ ദിവസഫലം ₹1ന് കാണാം." }, { link: "/app/daily" });
    return users.length;
  }

  return { routes, announceDaily };
}
