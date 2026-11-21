// Rasi Palan texts. Each of the 12 rasis gets a different reading on the same day, because the
// transiting Moon (and Sun) fall in a different house counted from each Janma rasi.
// Classical basis (Phaladeepika / Muhurta texts, Chandra & Surya gochara):
//   Moon favourable from Janma rasi in 1, 3, 6, 7, 10, 11; unfavourable in 2, 4, 5, 8, 9, 12 (8 = Chandrashtamam).
//   Sun favourable in 3, 6, 10, 11.
// Written in our own words for Saptara (not copied from any published palan).
import type { Lang } from "./data.ts";

type L = Record<Lang, string>;
export interface HouseText { theme: L; general: L; career: L; finance: L; family: L; health: L }

export const MOON_HOUSE: Record<number, HouseText> = {
  1: {
    theme: { en: "Moon in your own rasi", ta: "ஜென்ம ராசியில் சந்திரன்", ml: "ജന്മരാശിയിൽ ചന്ദ്രൻ" },
    general: { en: "The Moon is in your own sign, so feelings run high and you are noticed. Good for personal matters, self-care and new clothes; keep reactions measured.", ta: "சந்திரன் உங்கள் ராசியிலேயே இருப்பதால் உணர்ச்சிகள் அதிகமாக இருக்கும்; மற்றவர்கள் உங்களைக் கவனிப்பார்கள். தனிப்பட்ட காரியங்கள், உடை, அலங்காரத்துக்கு நல்லது; உணர்ச்சிவசப்படாமல் இருங்கள்.", ml: "ചന്ദ്രൻ നിങ്ങളുടെ രാശിയിൽ തന്നെയായതിനാൽ വികാരങ്ങൾ ശക്തമായിരിക്കും; മറ്റുള്ളവർ നിങ്ങളെ ശ്രദ്ധിക്കും. സ്വന്തം കാര്യങ്ങൾക്കും പുതുവസ്ത്രങ്ങൾക്കും നല്ലത്; പ്രതികരണങ്ങൾ മിതമാക്കുക." },
    career: { en: "You can lead a discussion or present an idea well; avoid taking criticism personally.", ta: "ஒரு கலந்துரையாடலை நடத்தவோ யோசனையை முன்வைக்கவோ நல்ல நாள்; விமர்சனங்களைத் தனிப்பட்டதாக எடுக்காதீர்கள்.", ml: "ഒരു ചർച്ച നയിക്കാനോ ആശയം അവതരിപ്പിക്കാനോ നല്ല ദിവസം; വിമർശനം വ്യക്തിപരമായി എടുക്കരുത്." },
    finance: { en: "Spending on yourself is likely; keep it to what you planned.", ta: "உங்களுக்காகச் செலவு செய்ய வாய்ப்பு; திட்டமிட்ட அளவில் வைத்துக்கொள்ளுங்கள்.", ml: "സ്വന്തം ആവശ്യങ്ങൾക്കായി ചെലവുണ്ടാകാം; ആസൂത്രണം ചെയ്ത പരിധിയിൽ നിർത്തുക." },
    family: { en: "Family looks to you today; a kind word from you settles things.", ta: "குடும்பத்தினர் இன்று உங்களை நாடுவார்கள்; உங்கள் அன்பான வார்த்தை எல்லாவற்றையும் சரிசெய்யும்.", ml: "കുടുംബം ഇന്ന് നിങ്ങളെ ആശ്രയിക്കും; നിങ്ങളുടെ സ്നേഹമുള്ള വാക്ക് എല്ലാം ശാന്തമാക്കും." },
    health: { en: "Good appetite and sleep; avoid heavy or late meals.", ta: "நல்ல பசியும் உறக்கமும் இருக்கும்; கனமான, தாமதமான உணவைத் தவிர்க்கவும்.", ml: "നല്ല വിശപ്പും ഉറക്കവും; കനത്തതും വൈകിയതുമായ ഭക്ഷണം ഒഴിവാക്കുക." },
  },
  2: {
    theme: { en: "Moon in your 2nd house — money and speech", ta: "2-ம் இடத்தில் சந்திரன் — தனம், வாக்கு", ml: "2-ാം ഭാവത്തിൽ ചന്ദ്രൻ — ധനം, വാക്ക്" },
    general: { en: "Money and words need care today. Unplanned expenses can come up and a casual remark may be misread.", ta: "இன்று பணத்திலும் பேச்சிலும் கவனம் தேவை. எதிர்பாராத செலவுகள் வரலாம்; சாதாரணப் பேச்சும் தவறாகப் புரிந்துகொள்ளப்படலாம்.", ml: "ഇന്ന് പണത്തിലും വാക്കുകളിലും ശ്രദ്ധ വേണം. പ്രതീക്ഷിക്കാത്ത ചെലവുകൾ വരാം; ലളിതമായ ഒരു വാക്കും തെറ്റിദ്ധരിക്കപ്പെടാം." },
    career: { en: "Routine work goes on; delays in getting approvals are possible, so follow up politely.", ta: "வழக்கமான பணிகள் தொடரும்; ஒப்புதல்களில் தாமதம் இருக்கலாம், பணிவாக நினைவூட்டுங்கள்.", ml: "പതിവ് ജോലികൾ തുടരും; അനുമതികളിൽ താമസം വരാം, മാന്യമായി ഓർമ്മിപ്പിക്കുക." },
    finance: { en: "Avoid lending or committing to new payments; check bills twice.", ta: "கடன் கொடுப்பதையும் புதிய தவணைகளையும் தவிர்க்கவும்; பில்களை இருமுறை சரிபாருங்கள்.", ml: "കടം കൊടുക്കലും പുതിയ തവണകളും ഒഴിവാക്കുക; ബില്ലുകൾ രണ്ടുതവണ പരിശോധിക്കുക." },
    family: { en: "Family talk may turn to money; speak softly and listen fully.", ta: "குடும்பப் பேச்சு பணத்தைப் பற்றித் திரும்பலாம்; மென்மையாகப் பேசி முழுமையாகக் கேளுங்கள்.", ml: "കുടുംബ സംസാരം പണത്തിലേക്ക് തിരിയാം; മൃദുവായി സംസാരിച്ച് പൂർണ്ണമായി കേൾക്കുക." },
    health: { en: "Take care of teeth, throat and eyes; eat simple home food.", ta: "பல், தொண்டை, கண்களைக் கவனியுங்கள்; எளிய வீட்டு உணவு உண்ணுங்கள்.", ml: "പല്ല്, തൊണ്ട, കണ്ണ് എന്നിവ ശ്രദ്ധിക്കുക; ലളിതമായ വീട്ടുഭക്ഷണം കഴിക്കുക." },
  },
  3: {
    theme: { en: "Moon in your 3rd house — courage and success", ta: "3-ம் இடத்தில் சந்திரன் — தைரியம், வெற்றி", ml: "3-ാം ഭാവത്തിൽ ചന്ദ്രൻ — ധൈര്യം, വിജയം" },
    general: { en: "A day of courage and success. Efforts you make today bring results, and short trips or calls go well.", ta: "தைரியமும் வெற்றியும் தரும் நாள். இன்றைய முயற்சிகள் பலன் தரும்; குறுகிய பயணங்கள், அழைப்புகள் சாதகமாக அமையும்.", ml: "ധൈര്യവും വിജയവും നൽകുന്ന ദിവസം. ഇന്നത്തെ ശ്രമങ്ങൾ ഫലം തരും; ചെറുയാത്രകളും ഫോൺ വിളികളും നന്നായി നടക്കും." },
    career: { en: "Take the initiative — applications, sales calls and follow-ups succeed.", ta: "முன்முயற்சி எடுங்கள் — விண்ணப்பங்கள், விற்பனை அழைப்புகள், தொடர் நடவடிக்கைகள் வெற்றி பெறும்.", ml: "മുൻകൈ എടുക്കുക — അപേക്ഷകളും വിൽപ്പന വിളികളും തുടർനടപടികളും വിജയിക്കും." },
    finance: { en: "Small gains through your own effort; a good day to collect money due.", ta: "சொந்த முயற்சியால் சிறு லாபம்; வர வேண்டிய பணத்தை வசூலிக்க நல்ல நாள்.", ml: "സ്വന്തം പ്രയത്നത്തിലൂടെ ചെറിയ നേട്ടം; കിട്ടാനുള്ള പണം പിരിക്കാൻ നല്ല ദിവസം." },
    family: { en: "Brothers, sisters and neighbours are supportive; good news may arrive.", ta: "சகோதர சகோதரிகளும் அண்டை வீட்டாரும் ஆதரவாக இருப்பார்கள்; நல்ல செய்தி வரலாம்.", ml: "സഹോദരങ്ങളും അയൽക്കാരും പിന്തുണയ്ക്കും; നല്ല വാർത്ത വരാം." },
    health: { en: "Energy is high; a walk or exercise lifts your mood further.", ta: "உற்சாகம் அதிகம்; நடைப்பயிற்சி அல்லது உடற்பயிற்சி மனநிலையை மேலும் உயர்த்தும்.", ml: "ഊർജ്ജം കൂടുതലാണ്; നടത്തമോ വ്യായാമമോ മനസ്സ് കൂടുതൽ ഉന്മേഷമാക്കും." },
  },
  4: {
    theme: { en: "Moon in your 4th house — home and peace of mind", ta: "4-ம் இடத்தில் சந்திரன் — வீடு, மன அமைதி", ml: "4-ാം ഭാവത്തിൽ ചന്ദ്രൻ — വീട്, മനസ്സമാധാനം" },
    general: { en: "Peace of mind may be harder to find today. Home matters, mother's needs or vehicle repairs may take your time.", ta: "இன்று மன அமைதி குறையலாம். வீட்டு விஷயங்கள், தாயாரின் தேவைகள், வாகனப் பழுது ஆகியவை நேரம் எடுக்கலாம்.", ml: "ഇന്ന് മനസ്സമാധാനം കുറയാം. വീട്ടുകാര്യങ്ങൾ, അമ്മയുടെ ആവശ്യങ്ങൾ, വാഹന അറ്റകുറ്റപ്പണി എന്നിവ സമയമെടുക്കാം." },
    career: { en: "Work from a calm place; avoid arguments with seniors and don't sign in a hurry.", ta: "அமைதியாகப் பணியாற்றுங்கள்; மேலதிகாரிகளுடன் வாக்குவாதம் வேண்டாம்; அவசரமாகக் கையெழுத்திடாதீர்கள்.", ml: "ശാന്തമായി ജോലി ചെയ്യുക; മേലുദ്യോഗസ്ഥരുമായി തർക്കം വേണ്ട; തിടുക്കത്തിൽ ഒപ്പിടരുത്." },
    finance: { en: "Household and vehicle costs may rise; postpone property decisions.", ta: "வீட்டு, வாகனச் செலவுகள் கூடலாம்; சொத்து முடிவுகளைத் தள்ளிவையுங்கள்.", ml: "വീട്ടിലെയും വാഹനത്തിലെയും ചെലവ് കൂടാം; സ്വത്ത് തീരുമാനങ്ങൾ മാറ്റിവെക്കുക." },
    family: { en: "Spend time with your mother or elders; small worries ease when shared.", ta: "தாயார் அல்லது பெரியவர்களுடன் நேரம் செலவிடுங்கள்; பகிர்ந்தால் சிறு கவலைகள் குறையும்.", ml: "അമ്മയോടോ മുതിർന്നവരോടോ സമയം ചെലവഴിക്കുക; പങ്കുവെച്ചാൽ ചെറിയ ആശങ്കകൾ കുറയും." },
    health: { en: "Chest and mind need rest; drive carefully.", ta: "மார்பும் மனமும் ஓய்வு கேட்கும்; கவனமாக வாகனம் ஓட்டுங்கள்.", ml: "നെഞ്ചിനും മനസ്സിനും വിശ്രമം വേണം; ശ്രദ്ധയോടെ വാഹനം ഓടിക്കുക." },
  },
  5: {
    theme: { en: "Moon in your 5th house — plans and children", ta: "5-ம் இடத்தில் சந்திரன் — திட்டங்கள், குழந்தைகள்", ml: "5-ാം ഭാവത്തിൽ ചന്ദ്രൻ — പദ്ധതികൾ, മക്കൾ" },
    general: { en: "Plans may not move as fast as you hope, and thoughts about children or studies can make you anxious. Patience works better than pushing.", ta: "திட்டங்கள் நினைத்த வேகத்தில் நகராமல் போகலாம்; குழந்தைகள் அல்லது படிப்பு பற்றிய எண்ணங்கள் கவலை தரலாம். வற்புறுத்துவதை விடப் பொறுமையே பலன் தரும்.", ml: "പദ്ധതികൾ പ്രതീക്ഷിച്ച വേഗത്തിൽ നീങ്ങണമെന്നില്ല; മക്കളെക്കുറിച്ചോ പഠനത്തെക്കുറിച്ചോ ഉള്ള ചിന്തകൾ ആശങ്ക നൽകാം. നിർബന്ധത്തേക്കാൾ ക്ഷമയാണ് നല്ലത്." },
    career: { en: "Creative work is fine, but avoid big decisions and risky bets.", ta: "படைப்புப் பணிகள் நன்று; ஆனால் பெரிய முடிவுகளையும் ஆபத்தான முயற்சிகளையும் தவிர்க்கவும்.", ml: "സർഗ്ഗാത്മക ജോലികൾ കുഴപ്പമില്ല; വലിയ തീരുമാനങ്ങളും അപകടസാധ്യതയുള്ള ശ്രമങ്ങളും ഒഴിവാക്കുക." },
    finance: { en: "Stay away from shares, lotteries and speculation today.", ta: "இன்று பங்குச்சந்தை, லாட்டரி, ஊக முதலீடுகளிலிருந்து விலகி இருங்கள்.", ml: "ഇന്ന് ഓഹരി, ലോട്ടറി, ഊഹക്കച്ചവടം എന്നിവയിൽ നിന്ന് മാറിനിൽക്കുക." },
    family: { en: "Children need your attention and patience; avoid comparing them with others.", ta: "குழந்தைகளுக்கு உங்கள் கவனமும் பொறுமையும் தேவை; மற்றவர்களுடன் ஒப்பிடாதீர்கள்.", ml: "മക്കൾക്ക് നിങ്ങളുടെ ശ്രദ്ധയും ക്ഷമയും വേണം; മറ്റുള്ളവരുമായി താരതമ്യം ചെയ്യരുത്." },
    health: { en: "Digestion may be upset; eat light and on time.", ta: "செரிமானம் பாதிக்கப்படலாம்; நேரத்துக்கு லேசான உணவு உண்ணுங்கள்.", ml: "ദഹനം തകരാറിലാകാം; കൃത്യസമയത്ത് ലഘുഭക്ഷണം കഴിക്കുക." },
  },
  6: {
    theme: { en: "Moon in your 6th house — victory over obstacles", ta: "6-ம் இடத்தில் சந்திரன் — எதிர்ப்புகளை வெல்லும் நாள்", ml: "6-ാം ഭാവത്തിൽ ചന്ദ്രൻ — തടസ്സങ്ങളെ ജയിക്കുന്ന ദിവസം" },
    general: { en: "You overcome obstacles today. Pending problems, disputes and competition turn in your favour.", ta: "இன்று தடைகளை வெல்வீர்கள். நிலுவையிலுள்ள பிரச்சினைகள், வழக்குகள், போட்டிகள் உங்களுக்குச் சாதகமாகும்.", ml: "ഇന്ന് തടസ്സങ്ങൾ മറികടക്കും. തീരാത്ത പ്രശ്നങ്ങളും തർക്കങ്ങളും മത്സരങ്ങളും നിങ്ങൾക്ക് അനുകൂലമാകും." },
    career: { en: "Competitors fall behind; a good day for exams, interviews and clearing backlog.", ta: "போட்டியாளர்கள் பின்தங்குவார்கள்; தேர்வு, நேர்காணல், நிலுவைப் பணிகளை முடிக்க நல்ல நாள்.", ml: "എതിരാളികൾ പിന്നിലാകും; പരീക്ഷ, അഭിമുഖം, കെട്ടിക്കിടക്കുന്ന ജോലികൾ തീർക്കൽ എന്നിവയ്ക്ക് നല്ല ദിവസം." },
    finance: { en: "A good day to repay a loan or settle a dispute over money.", ta: "கடனைத் திருப்பிச் செலுத்தவோ பணத் தகராறைத் தீர்க்கவோ நல்ல நாள்.", ml: "കടം തിരിച്ചടയ്ക്കാനോ പണത്തർക്കം തീർക്കാനോ നല്ല ദിവസം." },
    family: { en: "Old misunderstandings clear; helpers and staff support you.", ta: "பழைய தவறான புரிதல்கள் நீங்கும்; உதவியாளர்கள் ஆதரவாக இருப்பார்கள்.", ml: "പഴയ തെറ്റിദ്ധാരണകൾ മാറും; സഹായികൾ പിന്തുണയ്ക്കും." },
    health: { en: "Health improves; a good day to start a treatment or a fitness routine.", ta: "உடல்நலம் மேம்படும்; சிகிச்சை அல்லது உடற்பயிற்சி தொடங்க நல்ல நாள்.", ml: "ആരോഗ്യം മെച്ചപ്പെടും; ചികിത്സയോ വ്യായാമ ശീലമോ തുടങ്ങാൻ നല്ല ദിവസം." },
  },
  7: {
    theme: { en: "Moon in your 7th house — partnership and company", ta: "7-ம் இடத்தில் சந்திரன் — வாழ்க்கைத்துணை, கூட்டு", ml: "7-ാം ഭാവത്തിൽ ചന്ദ്രൻ — പങ്കാളി, കൂട്ടുകെട്ട്" },
    general: { en: "A pleasant day with people. Meetings, partnerships and time with your spouse or a prospective alliance go well.", ta: "மனிதர்களுடன் இனிய நாள். சந்திப்புகள், கூட்டுத் தொழில், வாழ்க்கைத்துணை அல்லது வரன் பார்ப்பது சாதகமாக அமையும்.", ml: "ആളുകളോടൊപ്പം സന്തോഷകരമായ ദിവസം. യോഗങ്ങൾ, പങ്കാളിത്തം, ജീവിതപങ്കാളിയോടൊപ്പമുള്ള സമയം, വിവാഹാലോചന എന്നിവ നന്നായി നടക്കും." },
    career: { en: "Agreements and client meetings are favoured; travel for work is useful.", ta: "ஒப்பந்தங்களும் வாடிக்கையாளர் சந்திப்புகளும் சாதகம்; பணிப் பயணம் பயனளிக்கும்.", ml: "കരാറുകളും ഇടപാടുകാരുമായുള്ള കൂടിക്കാഴ്ചകളും അനുകൂലം; ജോലിയാത്ര പ്രയോജനപ്പെടും." },
    finance: { en: "Gains through partners or business deals; good food and small comforts.", ta: "கூட்டாளிகள், வியாபார ஒப்பந்தங்கள் மூலம் லாபம்; நல்ல உணவும் சிறு சுகங்களும் கிடைக்கும்.", ml: "പങ്കാളികളിലൂടെയും ബിസിനസ് ഇടപാടുകളിലൂടെയും നേട്ടം; നല്ല ഭക്ഷണവും ചെറിയ സുഖങ്ങളും." },
    family: { en: "Warmth with your spouse; a good day to talk about marriage proposals.", ta: "வாழ்க்கைத்துணையுடன் அன்பு கூடும்; திருமணப் பேச்சுக்கு நல்ல நாள்.", ml: "ജീവിതപങ്കാളിയുമായി സ്നേഹം; വിവാഹാലോചനകളെക്കുറിച്ച് സംസാരിക്കാൻ നല്ല ദിവസം." },
    health: { en: "You feel relaxed; don't overeat at gatherings.", ta: "நிம்மதியாக உணர்வீர்கள்; விருந்துகளில் அளவுக்கு மீறி உண்ணாதீர்கள்.", ml: "ആശ്വാസം തോന്നും; സൽക്കാരങ്ങളിൽ അമിതമായി കഴിക്കരുത്." },
  },
  8: {
    theme: { en: "Chandrashtamam — Moon in your 8th house", ta: "சந்திராஷ்டமம் — 8-ம் இடத்தில் சந்திரன்", ml: "ചന്ദ്രാഷ്ടമം — 8-ാം ഭാവത്തിൽ ചന്ദ്രൻ" },
    general: { en: "Chandrashtamam: the Moon is in your 8th house. Avoid new beginnings, long journeys and arguments; finish routine work quietly.", ta: "சந்திராஷ்டமம்: சந்திரன் உங்கள் 8-ம் இடத்தில். புதிய தொடக்கங்கள், நீண்ட பயணங்கள், வாக்குவாதங்களைத் தவிர்த்து வழக்கமான பணிகளை அமைதியாக முடியுங்கள்.", ml: "ചന്ദ്രാഷ്ടമം: ചന്ദ്രൻ നിങ്ങളുടെ 8-ാം ഭാവത്തിൽ. പുതിയ തുടക്കങ്ങളും ദീർഘയാത്രകളും തർക്കങ്ങളും ഒഴിവാക്കി പതിവ് ജോലികൾ ശാന്തമായി തീർക്കുക." },
    career: { en: "Unexpected hurdles are possible; double-check details and don't resign or switch jobs today.", ta: "எதிர்பாராத தடைகள் வரலாம்; விவரங்களை மீண்டும் சரிபாருங்கள்; இன்று வேலை மாற்றம் வேண்டாம்.", ml: "അപ്രതീക്ഷിത തടസ്സങ്ങൾ വരാം; വിവരങ്ങൾ വീണ്ടും പരിശോധിക്കുക; ഇന്ന് ജോലി മാറ്റം വേണ്ട." },
    finance: { en: "No lending, borrowing or signing guarantees today.", ta: "இன்று கடன் கொடுக்கவோ வாங்கவோ ஜாமீன் கையெழுத்திடவோ வேண்டாம்.", ml: "ഇന്ന് കടം കൊടുക്കലും വാങ്ങലും ജാമ്യം ഒപ്പിടലും വേണ്ട." },
    family: { en: "Keep calm at home; postpone sensitive conversations to another day.", ta: "வீட்டில் அமைதி காக்கவும்; முக்கியமான பேச்சுகளை வேறு நாளுக்குத் தள்ளிவையுங்கள்.", ml: "വീട്ടിൽ ശാന്തത പാലിക്കുക; സൂക്ഷ്മമായ സംഭാഷണങ്ങൾ മറ്റൊരു ദിവസത്തേക്ക് മാറ്റുക." },
    health: { en: "Rest well, avoid risky activities and take extra care on the road.", ta: "நன்கு ஓய்வெடுங்கள்; ஆபத்தான செயல்களைத் தவிர்த்து சாலையில் கூடுதல் கவனம் செலுத்துங்கள்.", ml: "നന്നായി വിശ്രമിക്കുക; അപകടകരമായ പ്രവൃത്തികൾ ഒഴിവാക്കി റോഡിൽ കൂടുതൽ ശ്രദ്ധിക്കുക." },
  },
  9: {
    theme: { en: "Moon in your 9th house — delays in luck", ta: "9-ம் இடத்தில் சந்திரன் — அதிர்ஷ்டத்தில் தாமதம்", ml: "9-ാം ഭാവത്തിൽ ചന്ദ്രൻ — ഭാഗ്യത്തിൽ താമസം" },
    general: { en: "Luck feels slow today and things may need a second attempt. Prayer, elders' advice and patience help.", ta: "இன்று அதிர்ஷ்டம் மெதுவாக இருக்கும்; காரியங்களுக்கு மறுமுயற்சி தேவைப்படலாம். பிரார்த்தனை, பெரியோர் ஆலோசனை, பொறுமை உதவும்.", ml: "ഇന്ന് ഭാഗ്യം പതുക്കെയാണ്; കാര്യങ്ങൾക്ക് രണ്ടാമതൊരു ശ്രമം വേണ്ടിവരാം. പ്രാർത്ഥനയും മുതിർന്നവരുടെ ഉപദേശവും ക്ഷമയും സഹായിക്കും." },
    career: { en: "Approvals and support from seniors may be late; keep records ready.", ta: "மேலதிகாரிகளின் ஒப்புதலும் ஆதரவும் தாமதமாகலாம்; ஆவணங்களைத் தயாராக வையுங்கள்.", ml: "മേലുദ്യോഗസ്ഥരുടെ അനുമതിയും പിന്തുണയും വൈകാം; രേഖകൾ തയ്യാറാക്കി വെക്കുക." },
    finance: { en: "Expected money may be delayed; avoid new investments today.", ta: "எதிர்பார்த்த பணம் தாமதமாகலாம்; இன்று புதிய முதலீடு வேண்டாம்.", ml: "പ്രതീക്ഷിച്ച പണം വൈകാം; ഇന്ന് പുതിയ നിക്ഷേപം വേണ്ട." },
    family: { en: "Your father or elders may need you; respect their views even if you differ.", ta: "தந்தை அல்லது பெரியவர்களுக்கு உங்கள் உதவி தேவைப்படலாம்; கருத்து வேறுபட்டாலும் மதித்து நடங்கள்.", ml: "അച്ഛനോ മുതിർന്നവർക്കോ നിങ്ങളുടെ സഹായം വേണ്ടിവരാം; അഭിപ്രായഭിന്നതയുണ്ടെങ്കിലും ബഹുമാനിക്കുക." },
    health: { en: "Some tiredness; keep long travel to a minimum.", ta: "சற்றுச் சோர்வு இருக்கும்; நீண்ட பயணங்களைக் குறைத்துக்கொள்ளுங்கள்.", ml: "അൽപ്പം ക്ഷീണം ഉണ്ടാകും; ദീർഘയാത്രകൾ കുറയ്ക്കുക." },
  },
  10: {
    theme: { en: "Moon in your 10th house — success at work", ta: "10-ம் இடத்தில் சந்திரன் — தொழிலில் வெற்றி", ml: "10-ാം ഭാവത്തിൽ ചന്ദ്രൻ — ജോലിയിൽ വിജയം" },
    general: { en: "Work goes well and your efforts are recognised. A good day to start something important.", ta: "பணிகள் சிறப்பாக நடக்கும்; உங்கள் முயற்சிகள் அங்கீகரிக்கப்படும். முக்கியமான ஒன்றைத் தொடங்க நல்ல நாள்.", ml: "ജോലി നന്നായി നടക്കും; നിങ്ങളുടെ ശ്രമങ്ങൾ അംഗീകരിക്കപ്പെടും. പ്രധാനപ്പെട്ട ഒന്ന് തുടങ്ങാൻ നല്ല ദിവസം." },
    career: { en: "Meetings with seniors, presentations and new assignments succeed.", ta: "மேலதிகாரிகளுடன் சந்திப்பு, விளக்கக்காட்சி, புதிய பொறுப்புகள் வெற்றி பெறும்.", ml: "മേലുദ്യോഗസ്ഥരുമായുള്ള കൂടിക്കാഴ്ച, അവതരണം, പുതിയ ചുമതലകൾ എന്നിവ വിജയിക്കും." },
    finance: { en: "Income from work is steady; business owners see good orders.", ta: "பணி மூலம் வருமானம் நிலையாக இருக்கும்; வியாபாரிகளுக்கு நல்ல ஆர்டர்கள் வரும்.", ml: "ജോലിയിൽ നിന്നുള്ള വരുമാനം സ്ഥിരം; ബിസിനസുകാർക്ക് നല്ല ഓർഡറുകൾ." },
    family: { en: "Family is proud of you; share your plans with them.", ta: "குடும்பத்தினர் உங்களைப் பெருமையாக நினைப்பார்கள்; உங்கள் திட்டங்களைப் பகிருங்கள்.", ml: "കുടുംബം നിങ്ങളിൽ അഭിമാനിക്കും; പദ്ധതികൾ അവരുമായി പങ്കുവെക്കുക." },
    health: { en: "Busy but healthy; don't skip meals because of work.", ta: "பணிச்சுமை இருந்தாலும் ஆரோக்கியம் நன்று; வேலைக்காக உணவைத் தவிர்க்காதீர்கள்.", ml: "തിരക്കുണ്ടെങ്കിലും ആരോഗ്യം നല്ലത്; ജോലിക്കായി ഭക്ഷണം ഒഴിവാക്കരുത്." },
  },
  11: {
    theme: { en: "Moon in your 11th house — gains and wishes fulfilled", ta: "11-ம் இடத்தில் சந்திரன் — லாபம், விருப்பம் நிறைவேறும்", ml: "11-ാം ഭാവത്തിൽ ചന്ദ്രൻ — നേട്ടം, ആഗ്രഹസാഫല്യം" },
    general: { en: "A day of gains. Wishes are fulfilled, friends help and good news can arrive.", ta: "லாபம் தரும் நாள். விருப்பங்கள் நிறைவேறும்; நண்பர்கள் உதவுவார்கள்; நல்ல செய்தி வரலாம்.", ml: "നേട്ടങ്ങളുടെ ദിവസം. ആഗ്രഹങ്ങൾ സഫലമാകും; സുഹൃത്തുക്കൾ സഹായിക്കും; നല്ല വാർത്ത വരാം." },
    career: { en: "Targets are met and your network brings opportunities.", ta: "இலக்குகள் எட்டப்படும்; தொடர்புகள் மூலம் வாய்ப்புகள் வரும்.", ml: "ലക്ഷ്യങ്ങൾ കൈവരിക്കും; ബന്ധങ്ങളിലൂടെ അവസരങ്ങൾ വരും." },
    finance: { en: "Money comes in — profits, dues or a pleasant surprise.", ta: "பண வரவு உண்டு — லாபம், வர வேண்டிய தொகை அல்லது இனிய ஆச்சரியம்.", ml: "പണം വരും — ലാഭമോ കിട്ടാനുള്ള തുകയോ ഒരു നല്ല അത്ഭുതമോ." },
    family: { en: "Guests or friends may visit; elder siblings are helpful.", ta: "விருந்தினர் அல்லது நண்பர்கள் வரலாம்; மூத்த சகோதரர்கள் உதவுவார்கள்.", ml: "അതിഥികളോ സുഹൃത്തുക്കളോ വരാം; മൂത്ത സഹോദരങ്ങൾ സഹായിക്കും." },
    health: { en: "You feel cheerful and well.", ta: "மகிழ்ச்சியாகவும் ஆரோக்கியமாகவும் இருப்பீர்கள்.", ml: "സന്തോഷവും ആരോഗ്യവും അനുഭവപ്പെടും." },
  },
  12: {
    theme: { en: "Moon in your 12th house — expenses and rest", ta: "12-ம் இடத்தில் சந்திரன் — விரயம், ஓய்வு", ml: "12-ാം ഭാവത്തിൽ ചന്ദ്രൻ — ചെലവ്, വിശ്രമം" },
    general: { en: "Expenses rise and energy dips. Spend on what matters, help others where you can and rest early.", ta: "செலவுகள் கூடும், உற்சாகம் குறையும். அவசியமானவற்றுக்கு மட்டும் செலவழியுங்கள்; முடிந்தவரை பிறருக்கு உதவுங்கள்; சீக்கிரம் ஓய்வெடுங்கள்.", ml: "ചെലവ് കൂടും, ഊർജ്ജം കുറയും. അത്യാവശ്യങ്ങൾക്ക് മാത്രം ചെലവാക്കുക; കഴിയുന്നിടത്ത് മറ്റുള്ളവരെ സഹായിക്കുക; നേരത്തെ വിശ്രമിക്കുക." },
    career: { en: "Work behind the scenes; avoid confrontations and keep your plans private.", ta: "பின்னணியில் இருந்து பணியாற்றுங்கள்; மோதல்களைத் தவிர்த்து திட்டங்களை ரகசியமாக வையுங்கள்.", ml: "പിന്നണിയിൽ നിന്ന് ജോലി ചെയ്യുക; ഏറ്റുമുട്ടലുകൾ ഒഴിവാക്കി പദ്ധതികൾ രഹസ്യമാക്കുക." },
    finance: { en: "Spending on travel, hospital or charity is likely; keep a buffer.", ta: "பயணம், மருத்துவம், தர்மம் ஆகியவற்றுக்குச் செலவு வரலாம்; கையிருப்பு வையுங்கள்.", ml: "യാത്ര, ആശുപത്രി, ദാനം എന്നിവയ്ക്ക് ചെലവ് വരാം; കരുതൽ സൂക്ഷിക്കുക." },
    family: { en: "Someone at home may need care; your support is remembered.", ta: "வீட்டில் ஒருவருக்கு உங்கள் கவனிப்பு தேவைப்படலாம்; உங்கள் உதவி நினைவில் கொள்ளப்படும்.", ml: "വീട്ടിൽ ഒരാൾക്ക് നിങ്ങളുടെ പരിചരണം വേണ്ടിവരാം; നിങ്ങളുടെ സഹായം ഓർമ്മിക്കപ്പെടും." },
    health: { en: "Sleep may be disturbed; avoid screens late at night.", ta: "உறக்கம் பாதிக்கப்படலாம்; இரவு நேரத்தில் கைபேசி, திரைகளைத் தவிர்க்கவும்.", ml: "ഉറക്കം തടസ്സപ്പെടാം; രാത്രി വൈകി സ്ക്രീനുകൾ ഒഴിവാക്കുക." },
  },
};

/** Tarabala: one line for the day's star counted from your birth star. */
export const TARA_LINE: Record<string, L> = {
  JANMA: { en: "Today's star is your Janma tara — keep the day simple and avoid starting major work.", ta: "இன்றைய நட்சத்திரம் உங்கள் ஜென்ம தாரை — நாளை எளிமையாக வைத்து பெரிய காரியங்களைத் தொடங்காதீர்கள்.", ml: "ഇന്നത്തെ നക്ഷത്രം നിങ്ങളുടെ ജന്മതാര — ദിവസം ലളിതമാക്കി വലിയ കാര്യങ്ങൾ തുടങ്ങാതിരിക്കുക." },
  SAMPAT: { en: "Sampat tara supports money matters and purchases.", ta: "சம்பத் தாரை — பண விஷயங்களுக்கும் வாங்குதல்களுக்கும் துணை நிற்கும்.", ml: "സമ്പത് താര — പണകാര്യങ്ങൾക്കും വാങ്ങലുകൾക്കും തുണയാകും." },
  VIPAT: { en: "Vipat tara warns of small setbacks — move step by step.", ta: "விபத் தாரை — சிறு தடைகள் வரலாம்; படிப்படியாகச் செயல்படுங்கள்.", ml: "വിപത് താര — ചെറിയ തടസ്സങ്ങൾ വരാം; പടിപടിയായി മുന്നോട്ടുപോകുക." },
  KSHEMA: { en: "Kshema tara brings well-being and safe progress.", ta: "க்ஷேம தாரை — நலமும் பாதுகாப்பான முன்னேற்றமும் தரும்.", ml: "ക്ഷേമ താര — ക്ഷേമവും സുരക്ഷിതമായ പുരോഗതിയും നൽകും." },
  PRATYAK: { en: "Pratyak tara can bring opposition — avoid arguments and keep agreements in writing.", ta: "பிரத்யக் தாரை — எதிர்ப்புகள் வரலாம்; வாக்குவாதம் தவிர்த்து ஒப்பந்தங்களை எழுத்தில் வையுங்கள்.", ml: "പ്രത്യക് താര — എതിർപ്പുകൾ വരാം; തർക്കം ഒഴിവാക്കി കരാറുകൾ എഴുതി സൂക്ഷിക്കുക." },
  SADHANA: { en: "Sadhana tara helps you achieve what you set out to do.", ta: "சாதக தாரை — நினைத்ததைச் சாதிக்க உதவும்.", ml: "സാധക താര — ഉദ്ദേശിച്ചത് നേടാൻ സഹായിക്കും." },
  NAIDHANA: { en: "Naidhana tara is weak — postpone important starts and be careful while travelling.", ta: "நைதன தாரை பலவீனம் — முக்கியத் தொடக்கங்களைத் தள்ளிவைத்து பயணத்தில் கவனமாக இருங்கள்.", ml: "നൈധന താര ദുർബലം — പ്രധാന തുടക്കങ്ങൾ മാറ്റിവെച്ച് യാത്രയിൽ ശ്രദ്ധിക്കുക." },
  MITRA: { en: "Mitra tara brings help from friends and well-wishers.", ta: "மித்ர தாரை — நண்பர்கள், நலம் விரும்பிகளின் உதவி கிடைக்கும்.", ml: "മിത്ര താര — സുഹൃത്തുക്കളുടെയും അഭ്യുദയകാംക്ഷികളുടെയും സഹായം ലഭിക്കും." },
  PARAMA_MITRA: { en: "Parama Mitra tara is very favourable — a good day for important requests.", ta: "பரம மித்ர தாரை மிகச் சாதகம் — முக்கியக் கோரிக்கைகளுக்கு நல்ல நாள்.", ml: "പരമ മിത്ര താര വളരെ അനുകൂലം — പ്രധാന അഭ്യർത്ഥനകൾക്ക് നല്ല ദിവസം." },
};

/** Surya gochara: the month's background (Sun moves one rasi a month). */
export const SUN_LINE: Record<number, L> = {
  1: { en: "This month the Sun is in your rasi: confidence is high but tempers too — watch health and ego clashes.", ta: "இந்த மாதம் சூரியன் உங்கள் ராசியில்: தன்னம்பிக்கை கூடும், கோபமும் கூடும் — உடல்நலம், அகங்கார மோதல்களில் கவனம்.", ml: "ഈ മാസം സൂര്യൻ നിങ്ങളുടെ രാശിയിൽ: ആത്മവിശ്വാസം കൂടും, ദേഷ്യവും — ആരോഗ്യവും അഹംഭാവ സംഘർഷങ്ങളും ശ്രദ്ധിക്കുക." },
  2: { en: "This month the Sun in your 2nd house asks for care with money and words in the family.", ta: "இந்த மாதம் 2-ம் இடச் சூரியன் — குடும்பத்தில் பணம், பேச்சில் கவனம் தேவை.", ml: "ഈ മാസം 2-ാം ഭാവത്തിലെ സൂര്യൻ — കുടുംബത്തിൽ പണത്തിലും വാക്കിലും ശ്രദ്ധ വേണം." },
  3: { en: "This month the Sun in your 3rd house brings courage, success and support from siblings.", ta: "இந்த மாதம் 3-ம் இடச் சூரியன் — தைரியம், வெற்றி, சகோதர ஆதரவு தரும்.", ml: "ഈ മാസം 3-ാം ഭാവത്തിലെ സൂര്യൻ — ധൈര്യവും വിജയവും സഹോദര പിന്തുണയും നൽകും." },
  4: { en: "This month the Sun in your 4th house may unsettle home and comforts — keep peace at home.", ta: "இந்த மாதம் 4-ம் இடச் சூரியன் — வீட்டு நிம்மதி குறையலாம்; வீட்டில் அமைதி காக்கவும்.", ml: "ഈ മാസം 4-ാം ഭാവത്തിലെ സൂര്യൻ — വീട്ടിലെ സമാധാനം കുറയാം; ശാന്തത പാലിക്കുക." },
  5: { en: "This month the Sun in your 5th house calls for patience with children and plans.", ta: "இந்த மாதம் 5-ம் இடச் சூரியன் — குழந்தைகள், திட்டங்களில் பொறுமை தேவை.", ml: "ഈ മാസം 5-ാം ഭാവത്തിലെ സൂര്യൻ — മക്കളിലും പദ്ധതികളിലും ക്ഷമ വേണം." },
  6: { en: "This month the Sun in your 6th house helps you beat competition and recover health.", ta: "இந்த மாதம் 6-ம் இடச் சூரியன் — போட்டிகளில் வெற்றியும் உடல்நல மேம்பாடும் தரும்.", ml: "ഈ മാസം 6-ാം ഭാവത്തിലെ സൂര്യൻ — മത്സരങ്ങളിൽ വിജയവും ആരോഗ്യ പുരോഗതിയും നൽകും." },
  7: { en: "This month the Sun in your 7th house can strain partnerships — compromise helps.", ta: "இந்த மாதம் 7-ம் இடச் சூரியன் — கூட்டுறவுகளில் அழுத்தம்; விட்டுக்கொடுத்தல் உதவும்.", ml: "ഈ മാസം 7-ാം ഭാവത്തിലെ സൂര്യൻ — പങ്കാളിത്തത്തിൽ സമ്മർദ്ദം; വിട്ടുവീഴ്ച സഹായിക്കും." },
  8: { en: "This month the Sun in your 8th house asks for caution with health and travel.", ta: "இந்த மாதம் 8-ம் இடச் சூரியன் — உடல்நலம், பயணத்தில் எச்சரிக்கை தேவை.", ml: "ഈ മാസം 8-ാം ഭാവത്തിലെ സൂര്യൻ — ആരോഗ്യത്തിലും യാത്രയിലും ജാഗ്രത വേണം." },
  9: { en: "This month the Sun in your 9th house may bring differences with elders — stay respectful.", ta: "இந்த மாதம் 9-ம் இடச் சூரியன் — பெரியவர்களுடன் கருத்து வேறுபாடு வரலாம்; மரியாதையுடன் இருங்கள்.", ml: "ഈ മാസം 9-ാം ഭാവത്തിലെ സൂര്യൻ — മുതിർന്നവരുമായി അഭിപ്രായഭിന്നത വരാം; ബഹുമാനം പാലിക്കുക." },
  10: { en: "This month the Sun in your 10th house favours career, status and recognition.", ta: "இந்த மாதம் 10-ம் இடச் சூரியன் — தொழில், அந்தஸ்து, அங்கீகாரத்துக்குச் சாதகம்.", ml: "ഈ മാസം 10-ാം ഭാവത്തിലെ സൂര്യൻ — ജോലി, പദവി, അംഗീകാരം എന്നിവയ്ക്ക് അനുകൂലം." },
  11: { en: "This month the Sun in your 11th house brings gains and help from influential people.", ta: "இந்த மாதம் 11-ம் இடச் சூரியன் — லாபமும் செல்வாக்குள்ளவர்களின் உதவியும் தரும்.", ml: "ഈ മാസം 11-ാം ഭാവത്തിലെ സൂര്യൻ — നേട്ടവും സ്വാധീനമുള്ളവരുടെ സഹായവും നൽകും." },
  12: { en: "This month the Sun in your 12th house raises expenses — plan travel and spending.", ta: "இந்த மாதம் 12-ம் இடச் சூரியன் — செலவுகள் கூடும்; பயணத்தையும் செலவையும் திட்டமிடுங்கள்.", ml: "ഈ മാസം 12-ാം ഭാവത്തിലെ സൂര്യൻ — ചെലവ് കൂടും; യാത്രയും ചെലവും ആസൂത്രണം ചെയ്യുക." },
};

/** Planet colours/numbers (traditional) used for the lucky colour/number. */
export const PLANET_LUCK: Record<string, { colour: L; number: number }> = {
  SUN: { colour: { en: "Orange", ta: "ஆரஞ்சு", ml: "ഓറഞ്ച്" }, number: 1 },
  MOON: { colour: { en: "White", ta: "வெள்ளை", ml: "വെള്ള" }, number: 2 },
  MARS: { colour: { en: "Red", ta: "சிவப்பு", ml: "ചുവപ്പ്" }, number: 9 },
  MERCURY: { colour: { en: "Green", ta: "பச்சை", ml: "പച്ച" }, number: 5 },
  JUPITER: { colour: { en: "Yellow", ta: "மஞ்சள்", ml: "മഞ്ഞ" }, number: 3 },
  VENUS: { colour: { en: "Light blue", ta: "வெளிர் நீலம்", ml: "ഇളം നീല" }, number: 6 },
  SATURN: { colour: { en: "Dark blue", ta: "கருநீலம்", ml: "കടും നീല" }, number: 8 },
};
/** Lords of the 12 rasis (Mesha … Meena). */
export const RASI_LORD = ["MARS", "VENUS", "MERCURY", "MOON", "SUN", "MERCURY", "VENUS", "MARS", "JUPITER", "SATURN", "SATURN", "JUPITER"] as const;

export const ORDINAL: Record<Lang, (n: number) => string> = {
  en: (n) => n + (n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"),
  ta: (n) => `${n}-ம்`,
  ml: (n) => `${n}-ാം`,
};
