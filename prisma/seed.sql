-- Reference data. Safe to re-run (upserts).
INSERT INTO "SubscriptionPlan" ("code","billingType","pricePaise","periodDays","tier","names","features","updatedAt") VALUES
('DAILY_PREDICTION','ONE_TIME',100,NULL,0,
 '{"en":"Daily horoscope","ta":"தினசரி ராசி பலன்","ml":"ദിവസഫലം"}',
 '{"en":["Rasi Palan for one day","Nakshatra-based prediction","Career, finance, family, health","Lucky colour and number"]}', now()),
('MATCH_ANALYSIS','ONE_TIME',1000,NULL,0,
 '{"en":"Jathagam matching","ta":"ஜாதகப் பொருத்தம்","ml":"ജാതകപ്പൊരുത്തം"}',
 '{"en":["10 poruthams (Tamil or Kerala)","Score and explanation","Downloadable PDF report"]}', now()),
('LEGACY_SEARCH','MONTHLY',10000,30,1,
 '{"en":"Legacy Search","ta":"பாரம்பரியத் தேடல்","ml":"പരമ്പരാഗത തിരയൽ"}',
 '{"en":["Search brides and grooms","Filters: age, location, education, occupation, height, marital status","Shortlist and favourites","Send and accept interests"]}', now()),
('AI_MATRIMONY','MONTHLY',30000,30,2,
 '{"en":"AI Matrimony Analysis","ta":"AI திருமணப் பகுப்பாய்வு","ml":"AI വിവാഹ വിശകലനം"}',
 '{"en":["Everything in Legacy Search","AI recommendations with reasons","Profile completeness score","Profile improvement suggestions"]}', now())
ON CONFLICT ("code") DO UPDATE SET "pricePaise"=EXCLUDED."pricePaise","names"=EXCLUDED."names","features"=EXCLUDED."features","updatedAt"=now();

INSERT INTO "AppSetting" ("key","value","updatedAt") VALUES
('ai.enabled','true',now()),
('ai.monthlyBudgetUsd','50',now()),
('ai.perUserDailyCalls','30',now()),
('matrimony.dailyProfileViewCap','150',now())
ON CONFLICT ("key") DO NOTHING;

-- The first admin is NOT seeded with a password. Run `npm run admin:create -- --mobile +91…`
-- (Phase 3) which sends an OTP and forces TOTP enrolment on first login.

-- FAQ (editable in Admin → Content)
INSERT INTO "ContentBlock"(key,kind,content,published,"sortOrder","updatedAt") VALUES
('faq.payments.1','FAQ','{"en":{"q":"Which payment methods can I use?","a":"Google Pay, PhonePe and any UPI app, UPI ID or QR code, debit and credit cards, and net banking, all through Razorpay. Saptara never sees your card number or UPI PIN."},"ta":{"q":"எந்த முறைகளில் பணம் செலுத்தலாம்?","a":"Google Pay, PhonePe, எந்த UPI செயலி, UPI ID அல்லது QR, டெபிட்/கிரெடிட் கார்டு, நெட் பேங்கிங் — அனைத்தும் Razorpay மூலம். உங்கள் கார்டு எண் அல்லது UPI PIN சப்தாராவுக்குத் தெரியாது."},"ml":{"q":"ഏതൊക്കെ രീതിയിൽ പണമടയ്ക്കാം?","a":"Google Pay, PhonePe, ഏത് UPI ആപ്പും, UPI ID അല്ലെങ്കിൽ QR, ഡെബിറ്റ്/ക്രെഡിറ്റ് കാർഡ്, നെറ്റ് ബാങ്കിംഗ് — എല്ലാം Razorpay വഴി. നിങ്ങളുടെ കാർഡ് നമ്പറോ UPI PIN-ഓ സപ്താര കാണുന്നില്ല."}}',true,1,now()),
('faq.payments.2','FAQ','{"en":{"q":"Will I be charged automatically every day or month?","a":"No. The ₹1 daily prediction is a one-time purchase for one day. Monthly plans renew only if you switch on automatic renewal and approve a mandate in your UPI app or bank; you can cancel it at any time."},"ta":{"q":"தினமும் அல்லது மாதந்தோறும் தானாகப் பணம் எடுக்கப்படுமா?","a":"இல்லை. ₹1 தினசரி பலன் ஒரு நாளுக்கான ஒருமுறைக் கட்டணம். நீங்கள் தானியங்கிப் புதுப்பிப்பை இயக்கி அனுமதி அளித்தால் மட்டுமே மாதத் திட்டம் புதுப்பிக்கப்படும்; எப்போது வேண்டுமானாலும் ரத்து செய்யலாம்."},"ml":{"q":"ദിവസവും മാസവും സ്വയം പണം ഈടാക്കുമോ?","a":"ഇല്ല. ₹1 ദിവസഫലം ഒരു ദിവസത്തേക്കുള്ള ഒറ്റത്തവണ വാങ്ങലാണ്. നിങ്ങൾ സ്വയം പുതുക്കൽ ഓണാക്കി അനുമതി നൽകിയാൽ മാത്രമേ മാസ പ്ലാൻ പുതുക്കൂ; എപ്പോൾ വേണമെങ്കിലും റദ്ദാക്കാം."}}',true,2,now()),
('faq.matching.1','FAQ','{"en":{"q":"What if my birth details are wrong or incomplete?","a":"We check the details before you pay. If a match cannot be calculated, you are not charged. If you know your Rasi and Nakshatra from a family horoscope you can enter them directly."},"ta":{"q":"பிறப்பு விவரங்கள் தவறாக இருந்தால்?","a":"செலுத்தும் முன் விவரங்களைச் சரிபார்க்கிறோம். பொருத்தம் கணக்கிட இயலாவிட்டால் கட்டணம் இல்லை. குடும்ப ஜாதகத்திலிருந்து ராசி, நட்சத்திரம் தெரிந்தால் நேரடியாக உள்ளிடலாம்."},"ml":{"q":"ജനന വിവരങ്ങൾ തെറ്റാണെങ്കിൽ?","a":"പണമടയ്ക്കുംമുമ്പ് വിവരങ്ങൾ പരിശോധിക്കും. പൊരുത്തം കണക്കാക്കാനായില്ലെങ്കിൽ പണം ഈടാക്കില്ല. കുടുംബ ജാതകത്തിൽ നിന്ന് രാശിയും നക്ഷത്രവും അറിയാമെങ്കിൽ നേരിട്ട് നൽകാം."}}',true,3,now()),
('faq.matching.2','FAQ','{"en":{"q":"Is horoscope matching scientific?","a":"No. Porutham matching is a traditional, belief-based practice. Our calculations are exact, but a score cannot predict or guarantee a happy marriage."},"ta":{"q":"ஜாதகப் பொருத்தம் அறிவியல் சார்ந்ததா?","a":"இல்லை. பொருத்தம் பார்ப்பது ஒரு பாரம்பரிய நம்பிக்கை. எங்கள் கணக்கீடுகள் துல்லியமானவை; ஆனால் மதிப்பெண் மகிழ்ச்சியான திருமணத்தைக் கணிக்கவோ உறுதிசெய்யவோ இயலாது."},"ml":{"q":"ജാതകപ്പൊരുത്തം ശാസ്ത്രീയമാണോ?","a":"അല്ല. പൊരുത്തം നോക്കൽ ഒരു പരമ്പരാഗത വിശ്വാസമാണ്. ഞങ്ങളുടെ കണക്കുകൾ കൃത്യമാണ്, പക്ഷേ സ്കോർ സന്തുഷ്ട ദാമ്പത്യം പ്രവചിക്കുകയോ ഉറപ്പുനൽകുകയോ ചെയ്യില്ല."}}',true,4,now()),
('faq.matrimony.1','FAQ','{"en":{"q":"Who can see my phone number?","a":"Nobody. Phone numbers and emails are never shown on profiles. When someone accepts your interest you can message each other on Saptara, and share contact details only if you choose to."},"ta":{"q":"என் கைபேசி எண்ணை யார் பார்க்கலாம்?","a":"யாரும் இல்லை. சுயவிவரங்களில் கைபேசி, மின்னஞ்சல் காட்டப்படாது. விருப்பம் ஏற்கப்பட்டதும் சப்தாராவில் செய்தி அனுப்பலாம்; நீங்கள் விரும்பினால் மட்டும் தொடர்பு விவரங்களைப் பகிரலாம்."},"ml":{"q":"എന്റെ ഫോൺ നമ്പർ ആർക്ക് കാണാം?","a":"ആർക്കുമില്ല. പ്രൊഫൈലുകളിൽ ഫോണും ഇമെയിലും കാണിക്കില്ല. താൽപ്പര്യം സ്വീകരിച്ചാൽ സപ്താരയിൽ സന്ദേശം അയയ്ക്കാം; നിങ്ങൾ ആഗ്രഹിച്ചാൽ മാത്രം ബന്ധപ്പെടാനുള്ള വിവരങ്ങൾ പങ്കിടാം."}}',true,5,now())
ON CONFLICT (key) DO NOTHING;
INSERT INTO "AppSetting" ("key","value","updatedAt") VALUES ('matrimony.freeMembersCanRespond','true',now()),('ai.usdPerMTokIn','1',now()),('ai.usdPerMTokOut','5',now()) ON CONFLICT ("key") DO NOTHING;
