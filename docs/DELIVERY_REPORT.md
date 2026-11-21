# Delivery report: Saptara platform (all phases)

## 1. How this was built

This workspace has **no package downloads**, so Next.js, NestJS, Prisma and Expo could not be installed or run. Rather than ship untested framework code (which the brief forbids), the platform was built and tested on what *was* installed: Node 22, PostgreSQL 16, React 19, esbuild, sharp and headless Chromium. Business logic lives in framework-free modules, so a later move to NestJS, Next.js or Prisma is a routing-layer change, not a rewrite.

## 2. What is built and working (tested)

| Area | Delivered |
|---|---|
| **Brand** | Saptara name; new crescent-and-Saptarishi logo, app icons, Android adaptive icons, Play Store feature graphic, palette, three-font type system (`brand/`, `docs/BRAND.md`) |
| **Website** | All public pages incl. account-deletion page, split-screen sign-in pages, redesigned home (animated hero, orbiting mark, marquee, feature cards, stats band, call to action), large readable type (18 px body), page transitions, scroll reveals; English / Tamil / Malayalam |
| **Auth** | Register with e-mail + password (active immediately, no OTP), **Continue with Google** (OAuth code flow + PKCE, ID-token signature/audience/nonce checks, links to an existing account with the same e-mail), password login, e-mail confirmation link, forgot/reset password by one-time e-mail link (signs out everywhere), Google users can set a password, logout everywhere, password-confirmed account deletion with a 30-day purge |
| **Jathagam** | Birth details with searchable birthplace (all 38 TN + 14 Kerala districts + Indian/diaspora cities, or manual coordinates). Calculated Moon nakshatra/pada/rasi, Sun and Lagna (Meeus algorithms, Lahiri). South-Indian rasi chart. Free public star calculator |
| **₹1 daily prediction** | Tarabala + Chandra gochara + Chandrashtamam; career, finance, family, health, lucky colour and number in 3 languages. One date per purchase, never auto-renews. History kept |
| **₹10 matching** | 10 poruthams, Tamil or Kerala rules, Rajju/Vedha flagged as essential, score, translated explanations, positives and considerations. PDF in en/ta/ml. Invalid input refused **before** any order exists; charged once |
| **Matrimony** | Bride/groom profiles (all brief fields), up to 8 photos (re-encoded, EXIF/GPS stripped, served only through expiring signed links), partner preferences, profile and photo visibility, sensitive fields only with explicit consent, moderation before going live, legal-age check |
| **Legacy Search ₹100** | Filters (age, height, location, education, occupation, marital status, mother tongue, with photo, "match my preferences"), profile view with daily view cap, shortlist and favourites, send/accept/decline/withdraw interests, private messaging after acceptance, block, report |
| **AI Matrimony ₹300** | Transparent scored recommendations with a written reason ("Recommended because of…"), per-profile compatibility breakdown, completeness score, improvement tips, preference analysis ("relaxing X would show N more"). Excludes religion, caste, income and appearance from scoring. Daily refresh and notification |
| **Payments** | Checkout sheet with order summary, credits/offers, GST note, method list, secure note, animated success/failure with the bank's reason and Try again. Razorpay Orders + Checkout (UPI, GPay, PhonePe, QR, cards, net banking). Exact-amount confirmation before paying, server-side signature + payment fetch, webhooks (verified, deduplicated, retry-safe), idempotency keys, one live order per purchase enforced by the database, automatic refund of duplicate payments, amount-mismatch rejection, GST invoices (HTML/PDF), offer codes, Legacy→AI upgrade with pro-rated credit, manual renewal by default, optional UPI AutoPay/card mandate via Razorpay Subscriptions with cancel |
| **Dashboard** | All 16 sections in the brief + chat and support threads |
| **Admin** | Overview (users, revenue today/month/total, service-wise, daily chart, refunds, failed), users (search, detail, suspend, roles), profile and photo moderation, reports, payments (filters, CSV export, details with webhook log, refunds through Razorpay), subscriptions, pricing, offer codes, Jathagam analyses and sales, content (FAQ, banners), announcements, AI settings and cost tracking, support tickets and contact messages, append-only audit log |
| **Notifications** | In-app, email (Resend), optional SMS, web push (RFC 8291/8292). Per-type, per-channel preferences |
| **AI** | Anthropic API behind one function: monthly budget cap, per-user daily cap, kill switch, usage/cost log, output validation (schema, script checks, banned certainty words) and template fallback. AI never computes astrology |
| **Security & privacy** | scrypt passwords, revocable server sessions (HttpOnly cookies), CSRF double-submit, rate limits, CSP and security headers, parameterised SQL everywhere, input validation, role-based access, audit log, anti-scraping caps, itemised DPDP consents with history, consent withdrawal, deletion and purge |
| **Mobile** | Android app for Google Play (`apps/android`, Trusted Web Activity, API 36, icons and splash, Digital Asset Links served from the site) + installable PWA for Android and iPhone. See `docs/PLAY_STORE.md` |
| **Docs** | Launch guide (hosting, Razorpay test → live, Google sign-in, e-mail), Play Store guide, architecture, astrology rules, API reference (124 endpoints, generated from code), deployment, brand |

## 3. Tests performed (all passing on the final code)

| Suite | Result | What it proves |
|---|---|---|
| Unit (`npm run test:unit`) | **61 / 61** | Moon matches Meeus 47.a to 10⁻⁶°; Sun and sidereal time match Meeus 25.a and 12.b; nakshatra change times match a published panchang within a minute (3 transitions, Nov 2026); porutham table integrity and all 729 star pairs; translations for every result; Razorpay signatures against openssl vectors; every payment decision; web-push encryption decrypts; VAPID signature verifies |
| Database (`npm run test:db`) | **28 / 28** | Each charge-once and safety constraint rejects bad data for the right reason |
| API end-to-end (`npm run test:api`) | **37 / 37** | Real server + real PostgreSQL + Razorpay and Google test doubles: e-mail registration, e-mail confirmation, duplicates/weak passwords, login, reset links (one-time, expiry, no account probing), Google sign-in (new user, returning user, account linking, unverified e-mail, forged state, cancelled), ID-token checks (bad signature, audience, nonce, issuer, expiry); CSRF; ₹1 and ₹10 purchases; failed→retry; forged signatures; webhook-only settlement; duplicate payment auto-refund; amount mismatch; photos; moderation; plan gating; interests; upgrade credit; AI; block/report; expiry; admin refund; auto-renew; consent and deletion; first-use free; admin free access and grants; 100% codes; profile compatibility; assistant |
| Browser (`npm run test:e2e`) | **15 / 15 steps, zero JS errors** | Headless Chromium through the built website: languages, star calculator, e-mail registration, birth details, paying ₹1 and ₹10 (failed attempt with reason, Try again, success), Tamil result, PDF, payment history, matrimony profile with photo, plan purchase, assistant, matching history and charts, mobile layout, Android-app mode (no paid purchases), assetlinks.json, admin moderation/refund/grant, Continue with Google, forgot-password link end to end |

Real bugs these tests caught and that are now fixed: a re-purchase after a lapsed plan was refused as "already paid"; a refund webhook arriving before the API stored the refund id was lost; JSON arrays were sent to PostgreSQL in array format; an OTP resend throttle blocked password reset right after registration.

## 4. What you must configure or decide (not verifiable here)

1. **Razorpay account, KYC, keys and webhook** (`docs/LAUNCH.md` step 3). The code has only run against a test double that follows Razorpay's documented formats; make one test-mode and one live payment yourself before launch.
2. **Google OAuth client** (`docs/LAUNCH.md` step 4). Tested end to end against a Google stand-in that checks client secret, redirect URI and PKCE like Google does; confirm once with your real client ID.
3. **E-mail provider (Resend)** for password-reset links in production. The adapter is written but untested against the real service.
4. **Hosting and domain.** `render.yaml` and the `Dockerfile` are provided but not built here (no Docker available).
5. **Android app.** The project in `apps/android` was written here but **not compiled** (no Android SDK in this workspace). Build it in Android Studio or use PWABuilder (`docs/PLAY_STORE.md`). Read the payments section there: paid purchases are switched off inside the Play app to follow Google Play's billing policy.
6. **Astrologer sign-off** on `docs/ASTROLOGY_RULES.md`; **native-speaker review** of Tamil and Malayalam; **legal review** of Terms, Privacy and Refunds.
7. **Not yet done:** admin TOTP 2FA, S3 storage (local disk today), Redis rate limits for several servers, Google Play Billing inside the Android app.
