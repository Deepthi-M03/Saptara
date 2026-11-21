# Publishing the Android app on Google Play

The Android app is a **Trusted Web Activity (TWA)**: a small, real Play Store app that opens your live website full-screen, with your icon and splash screen and no browser bar. Every change you deploy to the website appears in the app at once, with no new app release needed.

## Payments in the Android app: read this first

Google Play's **Payments policy** says that apps sold through Play which sell *digital* goods or services (horoscope reports, daily predictions and matrimony subscriptions all count) must use **Google Play Billing**. For users in India, Google also lets you offer your own billing (for example Razorpay) **alongside** Play Billing, but only if you enrol in its India alternative-billing programme, report every transaction to Google and pay a service fee. Razorpay **on its own** inside the Play app would break the policy and could get the app removed.

The app is therefore set up the safe way. When it opens (launch URL `/app?source=twa`), the website knows it is running inside the Play app and **does not offer paid purchases there**. Everything else works normally: sign-in, Jathagam, matrimony, messages, free first uses, the admin's free grants and 100% offer codes, and anything the person has already bought on the website. The app does not tell users to pay on the website, because the policy forbids that too. The website itself keeps full Razorpay payments.

If you later want people to pay inside the app, there are two compliant routes: add Google Play Billing through the Digital Goods API (supported by Trusted Web Activities), or enrol in the India alternative-billing programme and also offer Play Billing. Both need a Play Console merchant account and extra development. Google changes these rules from time to time, so check the current Payments policy before you publish.

**Astrologer consultations** are paid services too, so inside the Play app the "Ask & pay" button shows the same "purchases aren't available in the app" note. Members can still read and listen to consultations they started on the website, reply, record voice notes and rate; astrologers can use their whole desk in the app.

**Before you start:** the website must be live on your https domain (`docs/LAUNCH.md` steps 1–2).

## 1. Google Play developer account **(you)**

play.google.com/console → sign up (one-time US$25). Complete identity verification. New **personal** accounts must run a **closed test with at least 12 testers for 14 days** before they can publish to everyone; organisation accounts (with a D-U-N-S number) skip this.

## 2. Build the app bundle (.aab)

Choose **one** of these.

### Option A: PWABuilder (no Android tools needed)
1. Open pwabuilder.com, enter `https://YOUR-DOMAIN`, then choose **Package for stores → Android → Generate**.
2. Package ID `in.saptara.app`, app name Saptara, launch URL `/app?source=twa`, theme and background colour `#0E1126`. Choose **"Create new" signing key** and **keep the downloaded key file and passwords safe forever**.
3. You get a `.aab` to upload and an `assetlinks.json`. You only need the SHA-256 fingerprint inside that file (step 3).

### Option B: Android Studio, using the project in `apps/android`
1. Install Android Studio. **File → Open** → choose the `apps/android` folder and let it sync. It downloads Gradle and the libraries; this takes a few minutes the first time.
2. In `apps/android/app/build.gradle`, set `hostName` to your domain (for example `saptara.in`). Nothing else needs to change.
3. **Build → Generate Signed App Bundle → Android App Bundle → Create new key store.** Save the `.jks` file and passwords somewhere safe; you need them for every update.
4. The bundle is written to `apps/android/app/release/app-release.aab`.

The project targets **Android 16 (API 36)**, which Google Play requires for new apps from 31 August 2026. Icons, the adaptive icon and the splash screen already use the Saptara logo.

## 3. Link the app to your website (removes the browser bar)

1. Upload the `.aab` once (step 4). Then go to Play Console → your app → **Test and release → App integrity → App signing** and copy **"App signing key certificate" → SHA-256**.
2. In Render → Environment set:
   ```
   ANDROID_PACKAGE_NAME=in.saptara.app
   ANDROID_SHA256_CERT_FINGERPRINTS=AB:CD:…            # paste; add your upload key too, separated by a comma
   ```
3. Redeploy and open `https://YOUR-DOMAIN/.well-known/assetlinks.json`. It must show your package name and fingerprint.

If the app shows a thin address bar at the top, this file is wrong or missing.

## 4. Store listing **(you)**

| Field | What to use |
|---|---|
| App name | Saptara: Jathagam & Matrimony |
| Short description (80) | Tamil & Kerala horoscope matching, daily Rasi Palan and private matrimony. |
| Icon 512×512 | `brand/app-icon-512.png` |
| Feature graphic 1024×500 | `brand/play-feature-graphic.png` |
| Phone screenshots (2–8) | take them on your phone from the live app, or use the ones in `tests/screenshots/` (`11-mobile-home.png`, `12-mobile-dashboard.png`, `22-mobile-login.png`) |
| Category | Lifestyle |
| Privacy policy URL | `https://YOUR-DOMAIN/privacy` |
| Account deletion URL | `https://YOUR-DOMAIN/delete-account` |

**App content** forms in the Play Console:
- **Data safety:** collected: name, e-mail, (optional) phone, date/time/place of birth, photos, messages in the app, **audio (voice notes sent to/from astrologers, only when the user taps record)**, purchase history. Purpose: app functionality and account management. Encrypted in transit: yes. Users can request deletion: yes. Payment card data is handled by Razorpay, not by the app.
- **Content rating:** complete the questionnaire. Matrimony apps have users interacting with each other, so answer "yes" to user interaction.
- **Target audience:** 18+ only (matrimony).
- **Financial features:** none (you are not a lender or bank).
- **Ads:** no.

## 5. Release

1. **Testing → Closed testing** → create a track, upload the `.aab`, add your testers' Gmail addresses, then roll out. Ask the 12 testers to install and keep the app for 14 days (personal accounts only).
2. **Production → Create new release** → upload the same or newer `.aab` → **Send for review**. Reviews usually take from a few hours to a few days.
3. For every update, raise `versionCode` in `apps/android/app/build.gradle` by 1. Website-only changes don't need an app update.
