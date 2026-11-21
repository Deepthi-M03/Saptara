-- "Talk to an astrologer": the price row holds the Saptara platform fee (₹50); the astrologer's own fee is added per consultation.
INSERT INTO "SubscriptionPlan" ("code","billingType","pricePaise","periodDays","tier","names","features","isActive","updatedAt") VALUES
('CONSULTATION','ONE_TIME',5000,NULL,0,
 '{"en":"Talk to an astrologer","ta":"ஜோதிடருடன் பேசுங்கள்","ml":"ജ്യോതിഷിയോട് സംസാരിക്കൂ"}',
 '{"en":["Ask a verified astrologer in writing or by voice","Your name is never shown to the astrologer","Every message checked by Saptara before delivery","Astrologer fee + ₹50 Saptara fee"]}', true, now())
ON CONFLICT ("code") DO NOTHING;
