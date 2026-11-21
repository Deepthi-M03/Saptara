# Mobile apps

- **Android (Google Play):** `apps/android` is a Trusted Web Activity that opens the live site full-screen. Build, link and publish it with **`docs/PLAY_STORE.md`**. Read its "Payments in the Android app" section first.
- **Install from the browser (Android and iPhone):** the website is a Progressive Web App. In Chrome choose "Install app"; on iPhone Safari choose Share → "Add to Home Screen". It works without any store.
- **iPhone App Store:** not included. Apple requires more than a wrapped website (guideline 4.2), so an iOS app would need native screens. The installable web app covers iPhone users meanwhile.


## App-icon shortcuts (Nov 2026)
Long-press the Saptara icon for four shortcuts: **Today's times** (Nalla Neram & Rahu Kalam), **Talk to an astrologer**, **Check 10 porutham** and **Shortlist** — labels in English, Tamil or Malayalam following the phone's language. They are defined in `apps/android/app/src/main/res/xml/shortcuts.xml`; the URLs are built from `site.hostName` in `app/build.gradle`, so you still change your domain in one place only. The installed web app (PWA) gets the same "Talk to an astrologer" shortcut from `manifest.webmanifest`.

## Voice
- **Listen** buttons read predictions, day timings and astrologer replies aloud with the phone's own text-to-speech voices (Android ships Tamil and Malayalam voices; if a voice is missing the phone asks to download it once from Settings → Text-to-speech).
- The assistant's 🎙 button lets people ask by voice (Chrome's speech recognition; needs the internet) and its 🔈 toggle reads replies aloud.
- Voice notes to and from astrologers use the microphone; Chrome inside the app asks for microphone permission the first time. On the rare phones that fall back to the WebView, voice notes are hidden and people type instead.
