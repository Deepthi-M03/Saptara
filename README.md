# Saptara: Jathagam & Matrimony

One account, one payment system, two services:

- **Jathagam:** free birth chart, ₹1 daily Rasi Palan, ₹10 ten-porutham matching (Tamil and Kerala) with PDF reports.
- **Matrimony:** ₹100/month Legacy Search and ₹300/month AI Matrimony Analysis, with Jathagam compatibility, both rasi charts and a verdict on every profile.
- **First use free:** each person's first daily prediction and first matching are free, and the monthly plans include a 7-day trial. The admin can change these numbers.
- **Admin:** uses everything free and can give anyone free days or free uses, or create 100%-off offer codes.
- **Sign-in:** e-mail + password, or **Continue with Google**. No SMS/OTP is needed.
- English, Tamil and Malayalam; website, installable web app and **Android app for the Play Store** (`apps/android`).

## Run it on your computer (about 5 minutes)

You need **Node.js 22.18 or newer** and **PostgreSQL 16** (installed locally, or a free cloud database such as Neon or Supabase).

```bash
npm install
npm run setup               # writes .env with fresh secrets, creates the database, adds tables + prices
npm run admin:create -- --name "Your Name" --email you@gmail.com --password 'a-long-password'
npm run build:web
npm start                   # open http://localhost:4000
```

- `npm run setup` assumes PostgreSQL at `postgres:postgres@localhost:5432`. For any other database run `DATABASE_URL=postgresql://user:pass@host:5432/saptara npm run setup`.
- In development, e-mails such as password-reset links are printed in the terminal, and the page also shows the link.
- Payments: put your **Razorpay test keys** in `.env` (see `docs/LAUNCH.md` step 3) and restart. Without keys, the site says payments are not set up. It never fakes a payment.
- Google sign-in: add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (see `docs/LAUNCH.md` step 4). Without them the button explains that it isn't switched on yet.

## Put it online and in the Play Store

1. **`docs/LAUNCH.md`**: hosting, domain, Razorpay live payments, Google sign-in and e-mail, step by step, with a test checklist.
2. **`docs/PLAY_STORE.md`**: build the Android app (`.aab`), connect it to your site and publish it on Google Play.

## Where things are

| Path | What |
|---|---|
| `apps/server/` | API + web server: e-mail and Google sign-in, Jathagam, Matrimony, Razorpay payments and webhooks, free trials and grants, admin, notifications, AI assistant |
| `apps/web/` | React website, user dashboard, admin panel, PWA (manifest + service worker). Design: `src/theme.css` |
| `apps/android/` | Android app (Trusted Web Activity) for the Play Store |
| `packages/astro-engine/` | Moon/Sun/Lagna astronomy, 10 poruthams, verdicts, daily predictions |
| `packages/payments/` | Razorpay signatures, payment decisions, pricing and proration |
| `prisma/` | data model, SQL migrations (`npm run migrate` applies new ones), seed data |
| `tests/` | API and browser tests with Razorpay and Google test doubles |
| `brand/` | logo set, app icons, Play Store feature graphic (`npm run brand` regenerates them) |
| `docs/` | launch, Play Store, architecture, astrology rules, API reference, brand |

## Tests

```bash
npm run test:unit      # astronomy, poruthams, payments, scoring
npm run test:api       # end-to-end API tests: real server + PostgreSQL + Razorpay and Google test doubles
npm run test:e2e       # headless Chromium through the real website (screenshots in tests/screenshots)
```
