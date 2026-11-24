# Saptara — Jathagam & Matrimony

<p align="center">

**One Account. Two Services. One Connected Astrology & Matrimony Platform.**

[![Live Website](https://img.shields.io/badge/Website-Live-success?style=for-the-badge)](https://saptara-production-1cfebaa6.up.railway.app)
[![Hosted on Railway](https://img.shields.io/badge/Hosting-Railway-7B61FF?style=for-the-badge)](https://railway.com)
[![Platform](https://img.shields.io/badge/Platform-Web%20%7C%20PWA%20%7C%20Android-blue?style=for-the-badge)](https://saptara-production-1cfebaa6.up.railway.app)

**Live Website:** https://saptara-production-1cfebaa6.up.railway.app

</p>

---

## 1. Project Overview

**Saptara** is an integrated astrology and matrimonial platform designed to bring traditional Indian horoscope services and intelligent matrimonial matching together in one application.

The platform combines Jathagam generation, daily Rasi Palan, horoscope compatibility analysis, matrimonial discovery, and AI-powered profile evaluation.

Users maintain a single account and access both services through one connected account and payment system.

Saptara supports three languages:

- English
- Tamil
- Malayalam

The platform is designed for access through desktop browsers, mobile browsers, an installable Progressive Web App (PWA), and an Android application.

### Live Application

| Resource | Link |
|---|---|
| Production Website | https://saptara-production-1cfebaa6.up.railway.app |
| Hosting Platform | Railway |
| Android Application Source | `apps/android/` |
| Main Repository | This GitHub repository |

---

## 2. Core Services

### A. Jathagam — Astrology Services

Saptara provides horoscope-related services using birth information and astronomical calculations.

**Features**

- Birth chart generation.
- Tamil and Kerala horoscope formats.
- Daily Rasi Palan for all 12 Rasis.
- Ten Porutham compatibility analysis.
- Horoscope matching reports.
- Downloadable PDF reports.
- English, Tamil, and Malayalam content.

**Pricing**

| Service | Price |
|---|---:|
| Birth Chart | Free |
| Daily Rasi Palan | ₹1 |
| Ten Porutham Matching | ₹10 |

Each user receives their first daily prediction and first matching free, according to the configured introductory usage policy.

### B. Matrimony — Intelligent Matrimonial Services

Saptara Matrimony connects matrimonial discovery with horoscope compatibility.

**Features**

- Matrimonial profile creation.
- Bride and groom profiles.
- Profile discovery and search.
- Horoscope-based compatibility.
- Rasi chart comparison.
- Ten Porutham analysis.
- AI-powered matrimonial analysis.
- Compatibility verdict for profiles.
- Subscription-based access.

**Subscription Plans**

| Plan | Price | Access |
|---|---:|---|
| Legacy Search | ₹100/month | Matrimonial search |
| AI Matrimony | ₹300/month | AI-powered matrimonial analysis |

The subscription plans include a configurable seven-day introductory trial.

The matrimonial analysis is designed to combine profile information and Jathagam compatibility to provide additional context when evaluating potential matches.

---

## 3. Free Access, Trials and Offers

Saptara includes a configurable access and promotional system.

### First-use benefits

- First daily prediction: Free.
- First horoscope matching: Free.
- Seven-day introductory trial for eligible monthly plans.

### Administrator privileges

Administrators receive access to platform services without ordinary user charges.

The administrator can:

- Grant free access days to individual users.
- Grant additional free service uses.
- Create promotional offer codes.
- Create 100%-discount offer codes.
- Configure introductory free-use allowances.
- Adjust trial durations and promotional settings.

The purpose is to provide flexible control over pricing, customer acquisition, and promotional campaigns.

---

## 4. Authentication and User Accounts

Saptara uses a unified account system for both Jathagam and Matrimony.

### Supported sign-in methods

1. Email address and password.
2. Google Sign-In.

SMS verification and OTP services are not required for the intended sign-in workflow.

### Account capabilities

- Unified user account.
- Google account linking.
- User profile management.
- Language preferences.
- Session management.
- Role-based access control.
- Administrator privileges.

An existing account should be linked to its corresponding Google identity rather than unnecessarily creating duplicate accounts.

---

## 5. Administrator Dashboard

The Saptara Admin Dashboard provides centralized management of the platform.

### Administrative capabilities

- User management.
- Administrator and user role management.
- Astrologer management and approvals.
- Matrimonial profile management.
- Pricing and subscription configuration.
- Free-use and free-day grants.
- Promotional offer management.
- Access and entitlement management.
- Platform notifications.
- Administrative controls.

Administrator privileges are separate from ordinary user and astrologer permissions.

The administrator can access platform services without standard user charges.

---

## 6. Technology Stack and Architecture

Saptara follows a modular full-stack architecture.

| Component | Responsibility |
|---|---|
| `apps/server/` | Backend API, authentication, business logic and application server |
| `apps/web/` | React-based website, user dashboard, admin interface and PWA |
| `apps/android/` | Android application using Trusted Web Activity |
| `packages/astro-engine/` | Astronomy calculations, horoscope generation and compatibility |
| `packages/payments/` | Pricing, payment validation and subscription logic |
| `prisma/` | Database schema and SQL migrations |
| `tests/` | Unit, API and browser testing |
| `brand/` | Brand assets, logos, application icons and Play Store graphics |
| `docs/` | Technical documentation and deployment instructions |

### Main technologies

- Node.js
- TypeScript
- React
- PostgreSQL
- SQL migrations
- Google OAuth 2.0
- Razorpay payment integration
- Progressive Web App technology
- Android Trusted Web Activity
- Automated testing tools

---

## 7. Production Deployment

Saptara is deployed using **Railway**.

### Production website

https://saptara-production-1cfebaa6.up.railway.app

### Deployment architecture

The production deployment includes:

- Hosted application server.
- PostgreSQL database connection.
- Production environment variables.
- HTTPS-enabled website access.
- Persistent application storage where configured.
- Automated deployment from the connected GitHub repository.

### Deployment workflow

1. Maintain application source code in GitHub.
2. Push verified changes to the configured production branch.
3. Railway retrieves the latest repository revision.
4. Railway builds and deploys the application.
5. The production website serves the deployed application.

### Important production configuration

The following environment variables are used by the application, depending on enabled services:

| Variable | Purpose |
|---|---|
| `NODE_ENV` | Application environment |
| `PORT` | Server listening port |
| `APP_URL` | Canonical production website URL |
| `DATABASE_URL` | PostgreSQL connection |
| `SESSION_SECRET` | Session security |
| `GOOGLE_CLIENT_ID` | Google OAuth application identifier |
| `GOOGLE_CLIENT_SECRET` | Google OAuth application secret |
| `AI_PROVIDER` | AI service selection |
| `AI_API_KEY` | AI provider authentication |
| `RAZORPAY_KEY_ID` | Payment gateway public identifier |
| `RAZORPAY_KEY_SECRET` | Payment gateway secret |
| `RAZORPAY_WEBHOOK_SECRET` | Payment webhook verification |

Additional variables may be required for email, cloud voice, storage, notifications, and other optional integrations.

**Security:** Production credentials must be stored in Railway environment variables and must never be committed to GitHub.

---

## 8. Installation and Development Setup

### System requirements

- Node.js 22.18 or newer.
- PostgreSQL 16 or compatible supported PostgreSQL version.
- npm.
- Git.
- A code editor such as Visual Studio Code.

### Clone the repository

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
cd saptara
```

### Install dependencies

```bash
npm install
```

### Configure the application

```bash
npm run setup
```

The setup process creates the application environment configuration, prepares the database, applies the required schema and initializes pricing data.

The default setup assumes a PostgreSQL connection configured for the setup script.

For another PostgreSQL installation or hosted database, configure the appropriate `DATABASE_URL` before running setup.

### Create the initial administrator

```bash
npm run admin:create -- --name "Your Name" --email you@example.com --password 'A-Strong-Password'
```

Use a secure password and the intended administrator email address.

### Build the web application

```bash
npm run build:web
```

### Start the application

```bash
npm start
```

For an existing installation, database updates can be applied using:

```bash
npm run migrate
```

---

## 9. Google Sign-In Configuration

Google Sign-In uses Google's OAuth 2.0 authorization flow.

Required environment variables:

```env
GOOGLE_CLIENT_ID=your_google_oauth_client_id
GOOGLE_CLIENT_SECRET=your_google_oauth_client_secret
```

The production OAuth client must be configured in Google Cloud Console.

### Production redirect URI

```text
https://saptara-production-1cfebaa6.up.railway.app/api/auth/google/callback
```

The redirect URI must match the production application URL and Google Cloud OAuth configuration exactly.

Google OAuth credentials must be stored securely in Railway Variables.

---

## 10. Payments and Subscription Management

Saptara uses Razorpay integration for payment processing.

### Supported payment-related features

- Service purchases.
- Monthly subscriptions.
- Payment verification.
- Webhook verification.
- Subscription status management.
- Free trials.
- Promotional discounts.
- Administrative grants.

### Configuration

Add the appropriate Razorpay credentials to the production environment.

```env
RAZORPAY_KEY_ID=your_key_id
RAZORPAY_KEY_SECRET=your_key_secret
RAZORPAY_WEBHOOK_SECRET=your_webhook_secret
```

Test credentials should be used during development and payment testing.

Live payments must only be enabled after the appropriate Razorpay account, payment configuration, webhook configuration, and required business checks are completed.

**Saptara does not treat an unverified payment as successful.** When payment integration is unavailable, paid features should indicate that payments are not configured rather than pretending a transaction succeeded.

---

## 11. Android Application

Saptara includes an Android application under:

```text
apps/android/
```

The Android application uses Trusted Web Activity (TWA) technology to connect the Android experience with the production website.

### Android application details

| Property | Value |
|---|---|
| Application name | Saptara |
| Android package ID | `in.saptara.app` |
| Application type | Trusted Web Activity |
| Production website | https://saptara-production-1cfebaa6.up.railway.app |
| Distribution target | Google Play Store |
| Build format | Android App Bundle (`.aab`) |

### Android development and publishing

Refer to:

```text
docs/PLAY_STORE.md
```

This document contains the Android build and publishing instructions.

Publishing requires the appropriate Google Play Developer account, signing configuration, application verification, and store listing information.

---

## 12. Testing and Quality Assurance

Saptara includes automated tests for important application components.

### Unit tests

```bash
npm run test:unit
```

Tests core functionality such as:

- Astronomy calculations.
- Ten Porutham logic.
- Compatibility scoring.
- Pricing calculations.
- Payment decisions.

### API tests

```bash
npm run test:api
```

Tests backend API workflows, including authentication, application logic, database operations, and payment-related test scenarios.

### End-to-end browser tests

```bash
npm run test:e2e
```

Runs browser-based tests through the website using headless Chromium.

Screenshots generated during testing are stored under:

```text
tests/screenshots/
```

Google and Razorpay test doubles are used where appropriate to test integrations without requiring real production transactions.

---

## 13. Project Documentation

Additional technical documentation is maintained under `docs/`.

| Document | Description |
|---|---|
| `docs/LAUNCH.md` | Production deployment, hosting, payments, Google Sign-In and email setup |
| `docs/PLAY_STORE.md` | Android application build and Play Store publishing |
| Architecture documentation | Application architecture and component responsibilities |
| Astrology documentation | Astronomy and compatibility rules |
| API documentation | Backend API reference |

These documents should be consulted before changing production configuration or modifying major application workflows.

---

## 14. Security and Reliability

Saptara is designed with a security-conscious application architecture.

Important practices include:

- Server-side authentication.
- Role-based authorization.
- Secure session handling.
- Environment-based secrets management.
- Google OAuth verification.
- Payment signature verification.
- Database-backed account management.
- Administrative permission separation.
- Production configuration validation.

Sensitive credentials, signing keys, payment secrets, and database connection strings must never be exposed in source control or public documentation.

---

## 15. Future Development

Potential future improvements include:

- Expanded astrology reports.
- Enhanced AI matrimonial recommendations.
- Improved profile discovery.
- Additional language support.
- Advanced notification features.
- Improved application analytics.
- Android application enhancements.
- Performance and scalability improvements.

These are development opportunities and should not be interpreted as already completed features.

---

## 16. Important Links

| Resource | Address |
|---|---|
| **Saptara Production Website** | https://saptara-production-1cfebaa6.up.railway.app |
| Railway Hosting | https://railway.com |
| GitHub | https://github.com/Deepthi-M03/Saptara |
| Google Cloud Console | https://console.cloud.google.com |
| Razorpay Dashboard | https://dashboard.razorpay.com |
| Google Play Console | https://play.google.com/console |

---

## 17. Project Vision

Saptara aims to bring traditional Indian astrology and modern matrimonial discovery together through a unified digital experience.

By connecting horoscope generation, compatibility analysis, intelligent profile discovery, multilingual support, and a flexible access system, Saptara provides a single platform for two closely related services.

**Saptara — Connecting Tradition, Astrology and Relationships.**

<p align="center">

**One Account. Two Services. One Saptara.**

https://saptara-production-1cfebaa6.up.railway.app

</p>
