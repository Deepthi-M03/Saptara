# Launch guide: from this folder to a live website taking payments

Work through the steps in order. Steps marked **(you)** need your own accounts or documents; nobody can do them for you.

## 1. Hosting and database

The easiest route is **Render** with the included `render.yaml` (Singapore region, closest to India):

1. Push this folder to a **private** GitHub repository. `.env` is ignored by git; keep it that way.
2. Render → **New → Blueprint** → choose the repository. It creates the PostgreSQL database, the web service and a 10 GB disk for photos and PDFs.
3. Deploy. Every deploy runs the database migrations automatically, then starts the server.
4. Create your admin account from Render → your service → **Shell**:
   `node scripts/create-admin.ts --name "Your Name" --email you@gmail.com --password 'a-long-password'`
   You can also sign in with Google using that same Gmail address; it links to the admin account.

Any host that runs Docker works the same way (Railway, AWS, DigitalOcean). Set `TRUST_PROXY=true` behind a load balancer.

## 2. Domain and HTTPS **(you)**

Buy the domain (e.g. `saptara.in`). In Render → Settings → **Custom Domains**, add it and create the DNS record Render shows you. HTTPS is issued automatically. Then set `APP_URL=https://saptara.in` in Render → Environment. The server refuses to start in production without `https://`.

## 3. Razorpay payments

The payment code is complete: server-created orders, Razorpay Checkout (UPI, cards, net banking, wallets), signature verification on the server, webhooks as a safety net, automatic refund of double payments, idempotency, invoices and admin refunds. The automated tests run every one of these paths against a Razorpay stand-in. **Before you announce the site, make one real test payment and one real live payment yourself** (step 3e): only that proves your own account and keys are set up correctly.

a. **(you)** Sign up at razorpay.com and finish **KYC** (PAN, bank account, business details, website with Terms, Privacy, Refund and Contact pages; all four already exist on the site). Live mode unlocks after approval, usually in 2–5 working days.

b. **Test mode first.** Dashboard → switch to **Test Mode** → Account & Settings → **API Keys** → Generate. Put them in Render → Environment:
   ```
   RAZORPAY_KEY_ID=rzp_test_…
   RAZORPAY_KEY_SECRET=…
   RAZORPAY_WEBHOOK_SECRET=<any long random text you choose>
   ```

c. **Webhook.** Dashboard → Account & Settings → **Webhooks → Add new webhook**
   - URL: `https://YOUR-DOMAIN/api/webhooks/razorpay`
   - Secret: the same `RAZORPAY_WEBHOOK_SECRET`
   - Events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`, `subscription.activated`, `subscription.charged`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`

d. **Test checklist (test mode, on the live URL):**
   - [ ] ₹1 daily prediction with UPI `success@razorpay`: the prediction opens and a receipt appears in Payment history.
   - [ ] ₹10 matching with UPI `failure@razorpay`: "Payment didn't go through", nothing unlocks; **Try again** with success works.
   - [ ] A test card (Razorpay docs → Test card details) and test net banking.
   - [ ] ₹100 plan, then upgrade to ₹300: the credit is shown and the price is correct.
   - [ ] Admin → Payments → refund one payment: the status becomes Refunded and access is removed.
   - [ ] Close the browser right after paying: within a minute the webhook still unlocks the purchase.

e. **Go live.** Switch the dashboard to **Live Mode**, generate live keys, create the same webhook again in live mode (live and test webhooks are separate), replace the three values in Render and redeploy. Make one real ₹1 payment, then refund it from Admin → Payments.

Optional UPI AutoPay renewals: create two Plans in Razorpay (₹100 and ₹300 monthly) and put their ids in `RAZORPAY_PLAN_LEGACY` / `RAZORPAY_PLAN_AI`. Without them, plans simply don't renew; users renew by paying again.

## 4. "Continue with Google"

1. **(you)** console.cloud.google.com → create a project "Saptara".
2. **APIs & Services → OAuth consent screen**: External; app name Saptara; support e-mail; logo; your domain; links to `https://YOUR-DOMAIN/privacy` and `/terms`. Scopes: `openid`, `email`, `profile` only (no Google review is needed for these). Click **Publish app**.
3. **Credentials → Create credentials → OAuth client ID → Web application**
   - Authorised JavaScript origin: `https://YOUR-DOMAIN`
   - Authorised redirect URI: `https://YOUR-DOMAIN/api/auth/google/callback`
   - For testing on your computer, also add `http://localhost:4000/api/auth/google/callback`.
4. Put the values in Render → Environment: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. Redeploy.

How it works: the button sends people to Google, Google sends them back with a code, and the server checks Google's signed ID token (signature, audience, expiry and a one-time nonce, with PKCE). A Google user whose Gmail matches an existing account is linked to that account, not given a second one. Google-only users can add a password later in Account settings.

## 5. E-mail (password reset, receipts) **(you)**

1. resend.com → sign up → **Domains → Add** your domain → add the DNS records it shows (SPF/DKIM) → wait for "Verified".
2. **API Keys → Create**. Set `EMAIL_PROVIDER=resend`, `EMAIL_API_KEY=re_…`, `EMAIL_FROM="Saptara <no-reply@YOUR-DOMAIN>"`.

Without this, "Forgot password" cannot send e-mails in production. Google sign-in and normal login still work.

## 6. Final checks

- [ ] `NODE_ENV=production`; `DEV_ECHO_LINKS` not set (the server refuses to start if it is).
- [ ] Company name, GSTIN, address and grievance e-mail set (`COMPANY_*`, `GRIEVANCE_EMAIL`); they appear on invoices and the Contact page.
- [ ] Terms, Privacy and Refund pages reviewed by a lawyer; astrologer sign-off on `docs/ASTROLOGY_RULES.md`; a native speaker has read the Tamil and Malayalam text.
- [ ] Daily database backups switched on at the host (see `docs/DEPLOYMENT.md`).
- [ ] Admin → AI & platform settings: confirm the free-trial numbers (`trial.*`).
