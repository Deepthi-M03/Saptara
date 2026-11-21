// Saptara assistant: answers "how do I…" questions and takes the user to the right page.
// Works without any AI key (keyword intents in English, Tamil and Malayalam); if an AI key is set,
// the model may pick the page and write the reply, but it can only choose from the whitelist below.
import { hasMatrimonyAccess } from "./access.ts";
import type { Db } from "./db/pg.ts";
import { Router } from "./http.ts";
import { V } from "./v.ts";
import type { Ai } from "./ai.ts";

type L = "en" | "ta" | "ml";
interface Intent { path: string; auth?: boolean; admin?: boolean; words: string[]; label: Record<L, string>; reply: Record<L, string> }
const I = (path: string, words: string, label: [string, string, string], reply: [string, string, string], o: Partial<Intent> = {}): Intent =>
  ({ path, words: words.split("|").map((w) => w.trim().toLowerCase()).filter(Boolean), label: { en: label[0], ta: label[1], ml: label[2] }, reply: { en: reply[0], ta: reply[1], ml: reply[2] }, ...o });

export const INTENTS: Intent[] = [
  I("/app/matching/new", "match|matching|porutham|poruttham|compatib|kundli|jathagam match|jathakam match|marriage match|பொருத்தம்|ஜாதகப் பொருத்தம்|പൊരുത്തം|ജാതകപ്പൊരുത്തം",
    ["Horoscope matching", "ஜாதகப் பொருத்தம்", "ജാതകപ്പൊരുത്തം"], ["Opening horoscope matching. Enter both birth details; your first matching is free.", "ஜாதகப் பொருத்தம் திறக்கிறது. இருவரின் பிறப்பு விவரங்களையும் உள்ளிடுங்கள்; முதல் பொருத்தம் இலவசம்.", "ജാതകപ്പൊരുത്തം തുറക്കുന്നു. രണ്ടുപേരുടെയും ജനന വിവരങ്ങൾ നൽകുക; ആദ്യ പൊരുത്തം സൗജന്യം."], { auth: true }),
  I("/app/daily", "daily|today|prediction|rasi palan|raasi palan|horoscope today|palan|ராசி பலன்|இன்று|தினசரி|ദിവസഫലം|ഇന്ന്|രാശിഫലം|nalla neram|good time|rahu|raghu|yamagandam|emagandam|kuligai|gowri|chandrashtamam|சந்திராஷ்டமம்|நல்ல நேரம்|ராகு|எமகண்டம்|குளிகை|கௌரி|നല്ല സമയം|രാഹു|യമഗണ്ഡം|ഗൗരി|ചന്ദ്രാഷ്ടമം",
    ["Daily prediction", "தினசரி பலன்", "ദിവസഫലം"], ["Here are your daily predictions.", "உங்கள் தினசரி பலன்கள் இதோ.", "നിങ്ങളുടെ ദിവസഫലങ്ങൾ ഇതാ."], { auth: true }),
  I("/app/jathagam", "birth chart|my chart|my star|nakshatra|natchathiram|rasi chart|lagna|jathagam|jathakam|horoscope|birth details|ஜாதகம்|நட்சத்திரம்|லக்னம்|ജാതകം|നക്ഷത്രം|ലഗ്നം",
    ["My Jathagam", "என் ஜாதகம்", "എന്റെ ജാതകം"], ["Opening your Jathagam. Add your birth date, time and place to see your rasi chart.", "உங்கள் ஜாதகம் திறக்கிறது. ராசிக் கட்டத்தைப் பார்க்க பிறந்த தேதி, நேரம், இடத்தைச் சேர்க்கவும்.", "നിങ്ങളുടെ ജാതകം തുറക്കുന്നു. രാശിചക്രം കാണാൻ ജനനത്തീയതി, സമയം, സ്ഥലം ചേർക്കുക."], { auth: true }),
  I("/app/astrologers", "astrologer|astrologers|jothidar|josiyar|jyothishi|talk to astrologer|ask astrologer|consult|consultation|ஜோதிடர்|ஜோசியர்|ஆலோசனை|ജ്യോതിഷി|ജ്യോത്സ്യൻ|കൺസൾട്ട",
    ["Talk to an astrologer", "ஜோதிடரிடம் பேசுங்கள்", "ജ്യോതിഷിയോട് സംസാരിക്കുക"], ["Opening our verified astrologers. Ask in writing or by voice; your name is never shown to them.", "சரிபார்க்கப்பட்ட ஜோதிடர்கள் திறக்கின்றனர். எழுத்திலோ குரலிலோ கேளுங்கள்; உங்கள் பெயர் அவர்களுக்குக் காட்டப்படாது.", "പരിശോധിച്ച ജ്യോതിഷികളെ തുറക്കുന്നു. എഴുതിയോ ശബ്ദത്തിലോ ചോദിക്കാം; നിങ്ങളുടെ പേര് അവരെ കാണിക്കില്ല."], { auth: true }),
  I("/app/consultations", "my consultation|my question|astrologer reply|astrologer answer|என் ஆலோசனை|ജ്യോതിഷി മറുപടി|എന്റെ കൺസൾട്ടേഷൻ",
    ["My consultations", "என் ஆலோசனைகள்", "എന്റെ കൺസൾട്ടേഷനുകൾ"], ["Here are your consultations and replies.", "உங்கள் ஆலோசனைகளும் பதில்களும் இதோ.", "നിങ്ങളുടെ കൺസൾട്ടേഷനുകളും മറുപടികളും ഇതാ."], { auth: true }),
  I("/app/search", "search|find|bride|groom|alliance|profiles|varan|ponnu|maapillai|வரன்|மணமகள்|மணமகன்|தேடு|വധു|വരൻ|തിരയ",
    ["Search matches", "வரன் தேடல்", "പൊരുത്തം തിരയുക"], ["Opening matrimony search.", "திருமணத் தேடல் திறக்கிறது.", "വിവാഹ തിരയൽ തുറക്കുന്നു."], { auth: true }),
  I("/app/matrimony", "my matrimony|matrimony profile|create profile|edit profile|upload photo|photo|partner preference|திருமண சுயவிவரம்|புகைப்படம்|വിവാഹ പ്രൊഫൈൽ|ഫോട്ടോ",
    ["Matrimony profile", "திருமண சுயவிவரம்", "വിവാഹ പ്രൊഫൈൽ"], ["Opening your matrimony profile.", "உங்கள் திருமண சுயவிவரம் திறக்கிறது.", "നിങ്ങളുടെ വിവാഹ പ്രൊഫൈൽ തുറക്കുന്നു."], { auth: true }),
  I("/app/interests", "interest|message|chat|accepted|request|விருப்பம்|செய்தி|താൽപ്പര്യം|സന്ദേശ",
    ["Interests & messages", "விருப்பங்கள் & செய்திகள்", "താൽപ്പര്യങ്ങൾ & സന്ദേശങ്ങൾ"], ["Here are your interests and messages.", "உங்கள் விருப்பங்களும் செய்திகளும் இதோ.", "നിങ്ങളുടെ താൽപ്പര്യങ്ങളും സന്ദേശങ്ങളും ഇതാ."], { auth: true }),
  I("/app/recommendations", "recommend|suggest|ai match|best match|insight|பரிந்துரை|ശുപാർശ",
    ["AI recommendations", "AI பரிந்துரைகள்", "AI ശുപാർശകൾ"], ["Opening your AI recommendations.", "AI பரிந்துரைகள் திறக்கிறது.", "AI ശുപാർശകൾ തുറക്കുന്നു."], { auth: true }),
  I("/app/shortlist", "shortlist|favourite|favorite|saved profile|தேர்வுப் பட்டியல்|பிடித்த|ഷോർട്ട്‌ലിസ്റ്റ്|പ്രിയപ്പെട്ട",
    ["Shortlisted", "தேர்வுப் பட்டியல்", "ഷോർട്ട്‌ലിസ്റ്റ്"], ["Here are your shortlisted profiles.", "தேர்வுப் பட்டியல் இதோ.", "ഷോർട്ട്‌ലിസ്റ്റ് ഇതാ."], { auth: true }),
  I("/app/subscription", "subscription|plan|renew|upgrade|legacy|premium|membership|coupon|free credit|சந்தா|திட்டம்|புதுப்பி|സബ്സ്ക്രിപ്ഷൻ|പ്ലാൻ|പുതുക്ക",
    ["My subscription", "என் சந்தா", "എന്റെ സബ്സ്ക്രിപ്ഷൻ"], ["Opening your plans and free credits.", "உங்கள் திட்டங்களும் இலவச வரவுகளும் திறக்கின்றன.", "നിങ്ങളുടെ പ്ലാനുകളും സൗജന്യ ക്രെഡിറ്റുകളും തുറക്കുന്നു."], { auth: true }),
  I("/app/payments", "payment|paid|invoice|receipt|refund|bill|transaction|upi|gpay|phonepe|பணம்|கட்டண வரலாறு|ரசீது|പേയ്‌മെന്റ്|റീഫണ്ട്|രസീത്",
    ["Payment history", "பணப் பரிவர்த்தனைகள்", "പേയ്‌മെന്റ് ചരിത്രം"], ["Here is your payment history with invoices.", "விலைப்பட்டியல்களுடன் பணப் பரிவர்த்தனைகள் இதோ.", "ഇൻവോയ്സുകളോടെ പേയ്‌മെന്റ് ചരിത്രം ഇതാ."], { auth: true }),
  I("/app/reports", "report pdf|download|pdf|அறிக்கை|பதிவிறக்கு|റിപ്പോർട്ട്|ഡൗൺലോഡ്",
    ["Downloaded reports", "அறிக்கைகள்", "റിപ്പോർട്ടുകൾ"], ["Opening your PDF reports.", "PDF அறிக்கைகள் திறக்கின்றன.", "PDF റിപ്പോർട്ടുകൾ തുറക്കുന്നു."], { auth: true }),
  I("/app/notifications", "notification|alert|அறிவிப்பு|അറിയിപ്പ്", ["Notifications", "அறிவிப்புகள்", "അറിയിപ്പുകൾ"], ["Here are your notifications.", "உங்கள் அறிவிப்புகள் இதோ.", "നിങ്ങളുടെ അറിയിപ്പുകൾ ഇതാ."], { auth: true }),
  I("/app/privacy", "privacy|delete account|remove account|block|consent|hide profile|தனியுரிமை|கணக்கை நீக்கு|സ്വകാര്യത|അക്കൗണ്ട് ഇല്ലാതാക്ക",
    ["Privacy settings", "தனியுரிமை அமைப்புகள்", "സ്വകാര്യതാ ക്രമീകരണങ്ങൾ"], ["Opening privacy settings.", "தனியுரிமை அமைப்புகள் திறக்கின்றன.", "സ്വകാര്യതാ ക്രമീകരണങ്ങൾ തുറക്കുന്നു."], { auth: true }),
  I("/app/settings", "password|change password|setting|language|மொழி|கடவுச்சொல்|அமைப்பு|ഭാഷ|പാസ്‌വേഡ്|ക്രമീകരണ",
    ["Account settings", "கணக்கு அமைப்புகள்", "അക്കൗണ്ട് ക്രമീകരണങ്ങൾ"], ["Opening account settings.", "கணக்கு அமைப்புகள் திறக்கின்றன.", "അക്കൗണ്ട് ക്രമീകരണങ്ങൾ തുറക്കുന്നു."], { auth: true }),
  I("/app/support", "help|support|complaint|problem|issue|ticket|உதவி|புகார்|പ്രശ്നം|സഹായ|പരാതി",
    ["Help & support", "உதவி", "സഹായം"], ["Opening help and support. You can raise a request there.", "உதவி மையம் திறக்கிறது. அங்கே கோரிக்கை அனுப்பலாம்.", "സഹായം തുറക്കുന്നു. അവിടെ അഭ്യർത്ഥന നൽകാം."], { auth: true }),
  I("/pricing", "price|pricing|cost|how much|fee|charges|rate|விலை|கட்டணங்கள்|எவ்வளவு|വില|നിരക്ക്|എത്ര",
    ["Pricing", "கட்டணங்கள்", "നിരക്കുകൾ"], ["Daily prediction ₹1, matching ₹10, Legacy Search ₹100/month, AI Matrimony ₹300/month. Your first use is free. Astrologer consultations: the astrologer's fee + ₹50 web fee.", "தினசரி பலன் ₹1, பொருத்தம் ₹10, பாரம்பரியத் தேடல் ₹100/மாதம், AI திருமணம் ₹300/மாதம். முதல் பயன்பாடு இலவசம். ஜோதிடர் ஆலோசனை: ஜோதிடர் கட்டணம் + ₹50 இணையக் கட்டணம்.", "ദിവസഫലം ₹1, പൊരുത്തം ₹10, പരമ്പരാഗത തിരയൽ ₹100/മാസം, AI വിവാഹം ₹300/മാസം. ആദ്യ ഉപയോഗം സൗജന്യം. ജ്യോതിഷി കൺസൾട്ടേഷൻ: ജ്യോതിഷിയുടെ ഫീസ് + ₹50 വെബ് ഫീസ്."]),
  I("/faq", "faq|question|doubt|கேள்வி|സംശയ|ചോദ്യ", ["FAQ", "கேள்விகள்", "ചോദ്യങ്ങൾ"], ["Here are the frequently asked questions.", "அடிக்கடி கேட்கப்படும் கேள்விகள் இதோ.", "പതിവ് ചോദ്യങ്ങൾ ഇതാ."]),
  I("/contact", "contact|call|phone number|email you|reach|தொடர்பு|ബന്ധപ്പെട", ["Contact us", "தொடர்பு", "ബന്ധപ്പെടുക"], ["Opening the contact page.", "தொடர்புப் பக்கம் திறக்கிறது.", "ബന്ധപ്പെടാനുള്ള പേജ് തുറക്കുന്നു."]),
  I("/register", "register|sign up|signup|create account|join|பதிவு|രജിസ്റ്റർ", ["Register free", "இலவசப் பதிவு", "സൗജന്യ രജിസ്ട്രേഷൻ"], ["Let's create your free account.", "உங்கள் இலவசக் கணக்கை உருவாக்குவோம்.", "നിങ്ങളുടെ സൗജന്യ അക്കൗണ്ട് സൃഷ്ടിക്കാം."]),
  I("/login", "login|log in|sign in|otp|உள்நுழை|ലോഗിൻ", ["Log in", "உள்நுழை", "ലോഗിൻ"], ["Opening the login page. You can log in with your password or an OTP.", "உள்நுழைவுப் பக்கம். கடவுச்சொல் அல்லது OTP மூலம் உள்நுழையலாம்.", "ലോഗിൻ പേജ്. പാസ്‌വേഡ് അല്ലെങ്കിൽ OTP ഉപയോഗിക്കാം."]),
  I("/admin", "admin|dashboard admin|revenue|moderation|நிர்வாகம்|അഡ്മിൻ", ["Admin panel", "நிர்வாகம்", "അഡ്മിൻ"], ["Opening the admin panel.", "நிர்வாகப் பலகை திறக்கிறது.", "അഡ്മിൻ പാനൽ തുറക്കുന്നു."], { auth: true, admin: true }),
  I("/app", "dashboard|home|overview|முகப்பு|பலகை|ഹോം|ഡാഷ്ബോർഡ്", ["My dashboard", "என் பலகை", "എന്റെ ഡാഷ്ബോർഡ്"], ["Taking you to your dashboard.", "உங்கள் பலகைக்குச் செல்கிறோம்.", "നിങ്ങളുടെ ഡാഷ്ബോർഡിലേക്ക്."], { auth: true }),
];

const HELLO: Record<L, string> = {
  en: "Hello! I'm the Saptara assistant. Tell me what you want to do, for example \"match horoscopes\", \"today's prediction\" or \"search grooms\", and I'll take you there.",
  ta: "வணக்கம்! நான் சப்தாரா உதவியாளர். \"ஜாதகப் பொருத்தம்\", \"இன்றைய பலன்\", \"வரன் தேடல்\" போன்று என்ன செய்ய வேண்டும் என்று சொல்லுங்கள்; அங்கே அழைத்துச் செல்கிறேன்.",
  ml: "നമസ്കാരം! ഞാൻ സപ്താര സഹായി. \"ജാതകപ്പൊരുത്തം\", \"ഇന്നത്തെ ഫലം\", \"വരനെ തിരയുക\" എന്നിങ്ങനെ എന്തുചെയ്യണമെന്ന് പറയൂ; അവിടേക്ക് കൊണ്ടുപോകാം.",
};
const UNSURE: Record<L, string> = {
  en: "I'm not sure which page you need. Here are the most common ones:",
  ta: "எந்தப் பக்கம் தேவை என்று புரியவில்லை. பொதுவான பக்கங்கள் இதோ:",
  ml: "ഏത് പേജാണ് വേണ്ടതെന്ന് മനസ്സിലായില്ല. സാധാരണ പേജുകൾ ഇതാ:",
};
const LOGIN_FIRST: Record<L, string> = { en: "Please log in first; I'll bring you back to it.", ta: "முதலில் உள்நுழையுங்கள்; பின்னர் அங்கே அழைத்துச் செல்வேன்.", ml: "ആദ്യം ലോഗിൻ ചെയ്യുക; പിന്നെ അവിടേക്ക് കൊണ്ടുപോകാം." };
const QUICK = ["/app/matching/new", "/app/daily", "/app/jathagam", "/app/astrologers", "/app/search", "/pricing", "/app/support"];

export function matchIntent(text: string): Intent | null {
  const q = " " + text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(/\s+/g, " ") + " ";
  let best: Intent | null = null, bestScore = 0;
  for (const it of INTENTS) {
    let score = 0;
    for (const w of it.words) if (q.includes(w)) score += w.length; // longer, more specific phrases win
    if (score > bestScore) { best = it; bestScore = score; }
  }
  return best;
}

const MATRIMONY_PATHS = new Set(["/app/matrimony", "/app/search", "/app/interests", "/app/recommendations", "/app/shortlist"]);
const NO_MATRIMONY: Record<L, string> = {
  en: "Matrimony isn't enabled for your account yet. Please contact Saptara support to have it switched on.",
  ta: "உங்கள் கணக்கில் திருமணச் சேவை இன்னும் இயக்கப்படவில்லை. இயக்க சப்தாரா ஆதரவைத் தொடர்பு கொள்ளவும்.",
  ml: "നിങ്ങളുടെ അക്കൗണ്ടിൽ വിവാഹ സേവനം ഇതുവരെ ഓണാക്കിയിട്ടില്ല. ഓണാക്കാൻ സപ്താര സപ്പോർട്ടുമായി ബന്ധപ്പെടുക.",
};

export function makeAssistant(db: Db, ai: Ai) {
  const chips = (lang: L, isAdmin: boolean) => QUICK.map((p) => INTENTS.find((i) => i.path === p)!).concat(isAdmin ? [INTENTS.find((i) => i.path === "/admin")!] : []).map((i) => ({ label: i.label[lang], path: i.path }));
  function routes(r: Router) {
    r.post("/api/assistant", async (c) => {
      const v = new V(c.body); const message = v.str("message", { optional: true, max: 500 }) ?? ""; const lang = (v.oneOf("lang", ["en", "ta", "ml"] as const, { optional: true }) ?? "en") as L; v.done();
      const isAdmin = !!c.user?.roles.includes("ADMIN");
      if (!message) return { reply: HELLO[lang], chips: chips(lang, isAdmin) };
      let intent = matchIntent(message);
      let reply: string | null = null;
      // Optional AI: choose a page from the whitelist and write a short reply in the user's language.
      if (await ai.available(c.user?.id ?? null)) {
        const list = INTENTS.filter((i) => !i.admin || isAdmin).map((i) => `${i.path} = ${i.label.en}`).join("\n");
        const raw = await ai.call({ feature: "ASSISTANT", userId: c.user?.id ?? null, maxTokens: 300,
          system: `You are the Saptara website assistant (horoscope matching and matrimony, India). Help users find the right page. Pages:\n${list}\nReply ONLY with JSON {"path": one of the paths above or null, "reply": short helpful answer in ${lang === "ta" ? "Tamil" : lang === "ml" ? "Malayalam" : "English"} (max 2 sentences)}. Never give astrological predictions, medical, legal or financial advice. Never invent prices; prices are ₹1 daily, ₹10 matching, ₹100 and ₹300 monthly, first use free.`,
          prompt: message });
        try {
          const j = JSON.parse((raw ?? "").replace(/^```(json)?|```$/g, "").trim());
          const chosen = INTENTS.find((i) => i.path === j.path && (!i.admin || isAdmin));
          if (typeof j.reply === "string" && j.reply.length < 600) { reply = j.reply; intent = chosen ?? (j.path === null ? null : intent); }
        } catch { /* fall back to rules */ }
      }
      if (!intent) return { reply: reply ?? UNSURE[lang], chips: chips(lang, isAdmin) };
      if (intent.admin && !isAdmin) return { reply: UNSURE[lang], chips: chips(lang, false) };
      if (c.user && MATRIMONY_PATHS.has(intent.path) && !(await hasMatrimonyAccess(db, c.user.id)))
        return { reply: NO_MATRIMONY[lang], chips: chips(lang, isAdmin).filter((x) => !MATRIMONY_PATHS.has(x.path)) };
      const needsLogin = intent.auth && !c.user;
      return { reply: needsLogin ? `${reply ?? intent.reply[lang]} ${LOGIN_FIRST[lang]}` : reply ?? intent.reply[lang], path: needsLogin ? `/login?next=${encodeURIComponent(intent.path)}` : intent.path, label: intent.label[lang] };
    }, { rate: ["assistant", 30] });
  }
  return { routes };
}
