> **Note (Nov 2026):** this was the original plan. What is actually built is described in `README.md` and `docs/DELIVERY_REPORT.md`. Notably: sign-in is e-mail + password or Google (no SMS/OTP), the server is plain Node + PostgreSQL (no Redis), and the Android app is a Trusted Web Activity (`apps/android`).

# Saptara: architecture

> **As built (November 2026):** the build environment could not download packages, so the platform was implemented on what was installed and fully tested: Node 22 (plain `http` server, no framework), PostgreSQL 16 through a small built-in driver, React 19 bundled with esbuild, and Chromium for PDFs. All business logic sits in framework-free modules (`apps/server/src/*.ts`, `packages/*`), so moving to NestJS, Next.js or Prisma later means rewriting the thin route layer, not the logic. The table below is the original target stack.

## 1. Technology decisions

| Layer | Choice | Why |
|-------|--------|-----|
| Monorepo | npm workspaces + Turborepo | Web, API and mobile share types, validation and business logic from `packages/*`, so the website and app cannot drift apart |
| Web | Next.js 15 (App Router), TypeScript, Tailwind, Framer Motion, `next-intl` | SSR for the public/SEO pages; the dashboards are client components calling the API |
| API | **NestJS** (not plain Express) | Modules, DI, guards and interceptors give clean RBAC, validation pipes and testability for a system this size |
| Mobile | Expo (React Native), TypeScript, Expo Router, `expo-notifications`, `expo-secure-store` | One codebase for Android and iOS; same API |
| DB | PostgreSQL 16 + Prisma | Relational integrity for payments; partial unique indexes enforce "charge once" in the database itself |
| Queue / cache | Redis + BullMQ | OTP rate limits, webhook processing, PDF generation, expiry reminders, daily horoscope pre-generation |
| Storage | S3-compatible (AWS S3 `ap-south-1` or Cloudflare R2), private buckets, signed URLs | Photos and PDF reports are never public objects |
| PDF | Server-side HTML → PDF with Playwright (Chromium) | Proper Tamil and Malayalam text shaping. Simple PDF libraries break Indic conjuncts |
| Astrology math | `packages/astro-engine` (pure, deterministic, tested) + Swiss Ephemeris for planetary positions | The LLM never computes positions or poruthams |
| AI | Anthropic or OpenAI API behind an `AiProvider` interface | Interpretation text only, from structured inputs; output validated with a schema before saving |
| Payments | Razorpay (Orders, Checkout, Webhooks, Subscriptions); Cashfree adapter later behind the same interface | Mature UPI / UPI AutoPay / cards / net banking support |

### One suggested change to the brief

Planetary positions (needed for birth charts, daily predictions, and for deriving Rasi/Nakshatra from birth time) need a **validated ephemeris**. There are two real options, and you need to choose one:

| Option | Cost | Note |
|--------|------|------|
| Swiss Ephemeris (`swisseph` / `pyswisseph`) self-hosted | Free under **AGPL**, or a paid commercial licence from Astrodienst | AGPL would require publishing your server source code. For a closed commercial product, buy the professional licence |
| Hosted astrology API (e.g. Prokerala, AstrologyAPI) | Per-call or monthly fee | Fastest to ship; the vendor's calculation is the source of truth; costs rise with usage |

The porutham engine already built in this phase works from Rasi + Nakshatra (+ pada). Those come either from the user (the brief's matching form collects them) or from the ephemeris once it is connected.

## 2. Repository structure

```
saptara/
├── apps/
│   ├── web/                 ✅ React website + user dashboard + admin panel + PWA (installable on Android/iOS)
│   ├── server/              ✅ REST API (121 endpoints), webhooks, scheduled jobs; also serves the website
│   └── mobile/              ⏳ native Expo app: see docs/MOBILE.md
├── packages/
│   ├── astro-engine/        ✅ built: porutham matching, nakshatra/rasi data, validation
│   ├── payments/            ✅ built: Razorpay signatures, payment state machine, pricing, proration
│   ├── shared/              zod schemas + DTO types used by web, mobile and API
│   ├── i18n/                en / ta / ml message catalogues (UI, emails, SMS, PDF)
│   └── ui/                  shared design tokens (colours, type scale) for web + mobile
├── prisma/
│   ├── schema.prisma        ✅ full data model
│   ├── migrations/0001_init ✅ SQL migration, tested on PostgreSQL 16
│   └── seed.sql             ✅ roles, plans, prices, admin bootstrap
├── brand/                   ✅ logo set
├── docs/                    ✅ brand, architecture, astrology rules, phase reports
└── scripts/
```

## 3. Sitemap

**Public:** `/` · `/about` · `/jathagam` · `/jathagam/daily` · `/jathagam/matching` · `/jathagam/birth-chart` · `/matrimony` · `/matrimony/search` · `/matrimony/ai` · `/pricing` · `/how-it-works` · `/contact` · `/faq` · `/privacy` · `/terms` · `/refunds`
All pages are available under `/{en|ta|ml}/…`.

**Auth:** `/register` · `/login` · `/verify/mobile` · `/verify/email` · `/forgot-password` · `/reset-password` · `/account/delete`

**User dashboard** (`/app/…`): profile · jathagam · predictions · matching-history · matrimony-profile · search · recommendations · shortlist · interests · subscription · payments · reports · notifications · privacy · settings · support

**Admin** (`/admin/…`): overview · users · matrimony-profiles · moderation (reports, photos) · jathagam (analyses, content, templates) · plans-pricing · offers · payments · refunds · revenue · content (home, banners, FAQ, blog, announcements) · ai-settings · audit-log

## 4. Roles and permissions

| Role | Can do |
|------|--------|
| `USER` | Everything on their own account; paid features only with an active entitlement |
| `SUPPORT` | Read users and tickets, reply to tickets. **No** payment or refund actions, no photos marked private |
| `MODERATOR` | Approve, reject or verify matrimony profiles and photos; handle reports; suspend profiles |
| `FINANCE` | View transactions and revenue, export reports, issue refunds (each one audit-logged) |
| `ADMIN` | Everything above + plans/pricing, content, AI settings, role assignment |

Every admin action writes an `AdminAuditLog` row (actor, action, target, before/after JSON, IP). Admin accounts require TOTP 2FA.

## 5. Entitlements (what unlocks what)

| Product | Price | Grants |
|---------|-------|--------|
| Free enrollment | ₹0 | Account, birth details, free Rasi/Nakshatra display, matrimony profile creation (others can find you; you need a plan to search) |
| Daily prediction | ₹1 | One `HoroscopePrediction` for **one calendar date (IST)**. Not recurring |
| Matching analysis | ₹10 | One `HoroscopeAnalysis` result + its PDF, kept forever |
| Legacy Search | ₹100 / 30 days | Search, view, shortlist, favourites, send and accept interests |
| AI Matrimony | ₹300 / 30 days | Everything in Legacy + AI recommendations, explanations, profile score, improvement tips |

**Upgrade Legacy → AI** charges ₹300 minus the unused Legacy value (pro-rated by the day, floored to the paisa). The new 30-day period starts immediately. This is implemented and tested in `packages/payments/src/pricing.ts`.

## 6. Payment flow (Razorpay)

```
Client                       API                                  Razorpay
  │ POST /v1/checkout         │                                       │
  │ {product, refId,          │ 1. validate entitlement target        │
  │  idempotencyKey} ───────► │    (₹10 match: analysis must be       │
  │                           │     COMPUTED → never charge on bad    │
  │                           │     input)                            │
  │                           │ 2. reuse open order for same          │
  │                           │    (user, product, refId) or create   │
  │                           │    PaymentOrder ───── POST /v1/orders ─►│
  │ ◄── {orderId, keyId, amount}                                      │
  │ Razorpay Checkout (UPI / GPay / PhonePe / card / netbanking) ────►│
  │ ◄── handler(payment_id, order_id, signature)                      │
  │ POST /v1/checkout/verify ►│ 3. HMAC(order_id|payment_id) check    │
  │                           │ 4. GET /payments/:id → status=captured,│
  │                           │    amount & order match               │
  │                           │ 5. fulfil() in ONE DB transaction,    │
  │                           │    guarded: UPDATE … WHERE status≠PAID│
  │                           │ ◄──── webhook payment.captured ────────│
  │                           │ 6. verify X-Razorpay-Signature over   │
  │                           │    raw body; dedupe on event id;      │
  │                           │    fulfil() again (no-op if done)     │
```

* The frontend success callback alone **never** unlocks anything. Step 4 or step 6 must confirm it on the server.
* Whichever of steps 5 and 6 arrives first fulfils the purchase. The other one is a no-op.
* If a second payment is captured for an order that is already paid, it is refunded automatically, with an audit log entry.
* `PaymentWebhook.eventId` is UNIQUE, so a replayed webhook does nothing.
* Amounts are stored as integer **paise**. Prices are read from `SubscriptionPlan` on the server. The client never sends an amount.

### Renewals

* **Default: manual renewal.** Seven days and one day before expiry the user gets a reminder with a "Renew" button; renewing creates a normal one-time order.
* **Optional auto-renew:** Razorpay Subscriptions with UPI AutoPay or a card e-mandate. The user authorises the mandate in their UPI app or bank; Razorpay sends the RBI-required 24-hour pre-debit notification. "Cancel auto-renew" in the dashboard calls the Razorpay cancel API. The current paid period stays active until its expiry.
* ₹1 daily predictions are **never** auto-renewed.

## 7. Mobile app billing (decision needed from you)

The horoscope reports and matrimony subscriptions are digital goods used inside the app. Apple's App Store rules generally require in-app purchase for these. Google Play generally requires Play Billing, with an alternative "user choice billing" programme available in India. Both take a commission. The usual options are:

1. **Store billing in the apps** (StoreKit / Play Billing via RevenueCat), with prices set to absorb the commission, and Razorpay on the website.
2. **Website-only purchasing**, where the app shows what you already own. This is subject to each store's rules about mentioning outside purchases, which change often.

Check the current Apple App Review Guidelines (section 3.1) and Google Play Payments policy, or ask counsel, before submission. The API is built so that both paths grant the same `UserSubscription` / purchase records.

## 8. Privacy (DPDP Act 2023 + DPDP Rules 2025)

The DPDP Rules were notified on 13 November 2025, with phased commencement; the substantive obligations apply from about May 2027. Saptara builds to them from day one:

* Itemised consent notice at registration, in the user's chosen language. Each purpose (matrimony visibility, astrology processing, marketing, AI analysis) is consented to separately and stored in `ConsentRecord` with version and timestamp. Withdrawing consent is as easy as giving it.
* Defaults are private: phone and email are hidden. Matrimony profiles show age, not date of birth. Photos are visible to "members with an active plan" or "only people I accept". Religion, community and income are optional, never used for AI ranking, and shown only if the user turns them on.
* Account deletion: soft-delete straight away (profile hidden), then hard-purge personal data after 30 days. Payment and invoice records are kept as long as tax law requires, linked to a pseudonymised user.
* A grievance officer contact is published, and ticket SLAs are tracked.
* Anti-scraping: per-user daily profile-view caps, rate limits, no sequential IDs (UUIDs), and watermarked photos served through short-lived signed URLs.
* Breach-response runbook (72-hour reporting to the Board).

Have Indian counsel review the privacy policy, terms and refund policy before launch.

## 9. AI boundaries

* **Astrology:** the engine computes the facts (poruthams, nakshatra, transits). The LLM receives only those facts as JSON and writes an explanation in the chosen language. The output is checked against a schema (it must mention only the computed porutham results and must not contradict them); if the check fails, a template explanation is used instead.
* **Matrimony recommendations:** a deterministic score built from stated preferences (age, height, education, occupation, location, language, lifestyle fields the user chose to share), with each factor recorded. The LLM only turns the recorded factors into a sentence ("Recommended because…"). Religion, caste/community, skin colour, income and disability are **excluded** from scoring, unless a user sets a preference on one for themselves, in which case it is applied only as a filter they chose.
* Per-user and global rate limits, token and cost tracking in `AiUsage`, a monthly spend cap set by an admin, and a kill-switch.

## 10. Third-party services you will need

| Service | Purpose | Cost model |
|---------|---------|-----------|
| Razorpay | Payments | Per-transaction fee (check your Razorpay pricing). On a ₹1 payment the fee is a few paise |
| SMS OTP (MSG91 / Twilio Verify / 2Factor) | OTP | Per SMS. **DLT registration with Indian telecom operators is mandatory for SMS in India** |
| Email (AWS SES / Resend / Postmark) | Verification, invoices | Low per-email cost |
| AI API | Interpretation, recommendations | Per token; capped by admin |
| Ephemeris | See §1 | Licence fee or per call |
| Geocoding (Google Places, or a self-hosted GeoNames list for India) | Birthplace → lat/long/timezone | Google has per-request fees; GeoNames is free (CC-BY) |
| Hosting | Vercel (web), Render/Railway/AWS Mumbai (API), managed Postgres, Redis, S3/R2 | Monthly |
| Apple Developer / Google Play | App publishing | $99/yr / $25 once |

## 11. Environments

`development` (local Docker Postgres + Redis, Razorpay **test** keys), `staging` (test keys, real SMS to whitelisted numbers), `production` (live keys only after the payment test matrix in the brief passes on staging). All secrets come from environment variables, as listed in `.env.example`.
