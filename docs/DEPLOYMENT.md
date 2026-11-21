# Deployment and operations

## What you need

| Item | Why | Notes |
|---|---|---|
| Node.js 22.18+ | runs the server (TypeScript is executed directly) | no build step for the server |
| PostgreSQL 16 | all data | managed: Render, Railway, AWS RDS (ap-south-1), Supabase |
| Persistent disk (10 GB to start) | profile photos and PDF reports | set `STORAGE_DIR` |
| Chromium | Tamil and Malayalam PDF rendering | included in the Docker image; `npx playwright install chromium` otherwise |
| Razorpay account (KYC done) | payments | test keys first, then live keys |
| Google Cloud OAuth client | "Continue with Google" | see `docs/LAUNCH.md` step 4 |
| Email provider | password-reset links, receipts | Resend is wired |
| Domain + HTTPS | required in production | the server refuses to start if `APP_URL` is not https |

## First deployment (Render, using `render.yaml`)

1. Push the repository to GitHub. In Render, choose **New → Blueprint** and select the repo. This creates the database, the web service and the disk.
2. In the service's **Environment** tab, fill in the empty values from `.env.example`. Generate VAPID keys locally with `npm run vapid:keys`.
3. Deploy. The container runs `node scripts/migrate.ts` (migrations + seed, safe to re-run) and then starts the server.
4. Create the first administrator from the Render shell:
   `node scripts/create-admin.ts --name "Your Name" --email you@gmail.com --password '<12+ chars>'`
5. **Razorpay webhook:** Dashboard → Settings → Webhooks → Add. URL `https://<your-domain>/api/webhooks/razorpay`, secret = `RAZORPAY_WEBHOOK_SECRET`. Events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`, `subscription.activated`, `subscription.charged`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`.
6. **Custom domain:** add it in Render → Settings → Custom Domains, create the CNAME at your DNS provider, and Render issues the TLS certificate automatically. Then set `APP_URL=https://your-domain`.
7. Run the **payment test matrix in Razorpay test mode** on the live URL: UPI success (`success@razorpay`), UPI failure (`failure@razorpay`), test cards, net banking, a refund from Admin → Payments, and auto-renew if enabled. Then switch to live keys.

Any other host works the same way: run the `Dockerfile`, or on a plain VM run `node scripts/migrate.ts && node apps/server/src/main.ts` behind nginx or Caddy with TLS. Set `TRUST_PROXY=true` behind a proxy so rate limits see real client IPs.

## Local development

```bash
npm install
npm run setup           # .env with fresh secrets + database + migrations
npm run dev             # http://localhost:4000 (website, dashboard, admin, API)
```

In development, password-reset and e-mail confirmation links are printed in the terminal and shown on screen. Without Razorpay keys, the website says payments are not configured; it never pretends a payment succeeded.

## Tests

```bash
npm run test:unit      # 61 unit tests: astronomy, poruthams, payments, push, scoring, auth
npm run test:db        # schema constraints on a throwaway database
npm run test:api       # end-to-end API tests: real server + PostgreSQL + Razorpay and Google test doubles
npm run test:e2e       # headless Chromium through the real website (screenshots in tests/screenshots)
```

## Scheduled jobs

Jobs run inside the server process. If you run more than one instance, set `JOBS_ENABLED=false` on all but one.

| Job | When | What |
|---|---|---|
| hourly (every 15 min) | continuous | expire ended subscriptions, send 3-day expiry reminders, close abandoned orders |
| morning | 06:00 IST | "today's prediction is ready" for recent buyers |
| daily | 03:00 IST | refresh AI recommendations; purge accounts 30 days after deletion request |

## Backups and recovery

- Turn on the database provider's daily automated backups with point-in-time recovery (Render, RDS and Supabase all offer it). Keep at least 30 days.
- Every night, also export off-site: `pg_dump --format=custom "$DATABASE_URL" > saptara-$(date +%F).dump`, then upload it to a separate cloud account with encryption.
- Back up `STORAGE_DIR` (photos, reports) daily, e.g. `rclone sync /var/data/saptara remote:saptara-files`.
- **Restore drill (do this quarterly):** `createdb saptara_restore && pg_restore -d saptara_restore saptara-YYYY-MM-DD.dump`, point a staging server at it, and log in.

## Monitoring

The server writes one JSON log line per request (`path`, `status`, `ms`, `user`) and per error (with stack trace) to stdout. Ship those to your host's log viewer or to Better Stack / Datadog. Alert on:

- any `level:"error"`;
- webhook rows with `error` set (Admin → Payments → details shows them);
- `/api/health` failures.

## Security checklist before launch

- [ ] Live Razorpay keys only in the host's secret store; `.env` never committed.
- [ ] `NODE_ENV=production`; `DEV_ECHO_LINKS` unset (the server enforces this).
- [ ] Admin accounts use long unique passwords. TOTP 2FA for admins is planned (the column exists) but not yet enforced.
- [ ] Privacy policy, terms and refund policy reviewed by Indian counsel; grievance officer named in `GRIEVANCE_EMAIL`.
- [ ] Astrologer sign-off on `docs/ASTROLOGY_RULES.md`.
- [ ] Native-speaker review of Tamil and Malayalam text (`apps/web/src/i18n.ts`, `packages/astro-engine/src/daily.ts`, `explain.ts`).
- [ ] With more than one server instance, move rate limiting to Redis (in-memory today).
