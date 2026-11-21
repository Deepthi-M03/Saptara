# Brand identity

## Name candidates

| # | Name | Meaning / rationale | Concern |
|---|------|--------------------|---------|
| 1 | **Saptara** | *Sapta* (seven) + *tara* (star). Seven stars of the Saptarishi and the seven steps (saptapadi) of a Hindu wedding. Short, three syllables, reads the same in English, Tamil (சப்தாரா) and Malayalam (സപ്താര). | Needs a trademark search |
| 2 | Vinmeen | Tamil for "star". Warm and local. | Hard to carry outside Tamil Nadu |
| 3 | Tarabandh | "Bond of stars". | Hindi-leaning, less natural in Kerala |
| 4 | AstraVow | Star + vow. Easy internationally. | Feels Western; loses cultural weight |
| 5 | Nakshatra Setu | "Bridge of stars". | Long; hard as an app icon label |
| 6 | Porutham Plus | Says exactly what it does. | Generic, weak as a brand, Tamil-only |
| 7 | Jodi Jyoti | "Couple's light". | Sounds playful rather than premium |
| 8 | Mangalyaa | From *mangalyam*. | Crowded name space in matrimony |
| 9 | Swayara | From *swayamvara*. | Invented; meaning not obvious |
| 10 | Kalyana Tara | "Wedding star". | Long; "Kalyana" is widely used |
| 11 | Orbita Vivah | Orbit + marriage. | Mixed-language name, awkward |

**Chosen: Saptara.** It covers both services in one word: *tara* stands for the stars (Jathagam) and *sapta* for the seven wedding steps (Matrimony). It is easy to say in every target language and abroad, and works as a domain and app name.

> **Before you commit:** a web search turned up no obvious matrimony or astrology brand called Saptara, but that is **not** a trademark clearance. Search the IP India trademark register (classes 45 and 9/42), check domain availability (saptara.in / .com / .app) and check the Play Store and App Store before printing anything.

## Logo

**The mark (Nov 2026):** a gold crescent moon cradling the **Saptarishi**, the seven stars of the Great Bear (*sapta* = seven, *tara* = star). Tiny **Arundhati** sits beside Vasishtha. At Tamil and Kerala weddings the couple is shown Arundhati and Vasishtha as the example of a lasting marriage, so the one mark carries both halves of Saptara: the stars (Jathagam) and the wedding (Matrimony). A fine double ring frames it.

| File | Use |
|------|-----|
| `brand/saptara-logo-light.svg/.png` | Primary lockup on light backgrounds |
| `brand/saptara-logo-dark.svg/.png` | Lockup on midnight / dark backgrounds (transparent) |
| `brand/saptara-symbol.svg` | Gold mark alone (hero, splash, loading screen) |
| `brand/saptara-symbol-navy.svg` | Plum and midnight mark for light backgrounds and print |
| `brand/app-icon.svg`, `app-icon-1024/512/192.png`, `maskable-512.png` | App icons (Play Store, PWA) |
| `brand/play-feature-graphic.png` | Play Store feature graphic, 1024×500 |
| `brand/favicon.svg`, `favicon.ico`, `favicon-16/32.png`, `apple-touch-icon-180.png` | Website |
| `apps/android/app/src/main/res/mipmap-*` | Android launcher and adaptive icons |

All text in the SVGs is converted to outlines (Lora and Poppins), so the logo looks identical without fonts installed. Regenerate everything with `npm run brand` (needs `fonttools` and `rsvg-convert`). Below 24 px use `favicon.svg`, which drops the ring and the constellation lines.

## Colour palette

| Token | Hex | Role |
|-------|-----|------|
| Midnight | `#0E1126` | Dark backgrounds, app icon, footer, text on light |
| Night | `#1C2048` | Gradients on dark sections |
| Royal plum | `#5B2C83` | Primary buttons, links, focus |
| Temple gold | `#C8A15A` (light `#E8CF95`) | Brand accents, highlights, gold buttons. Not for body text on ivory |
| Kumkum rose | `#A63D62` | Small accents, section labels |
| Ivory | `#FBF8F2` | Page background |
| Success / Warning / Error | `#2F7D62` / `#A86500` / `#B3261E` | Status |

## Typography

| Use | Latin | Tamil | Malayalam |
|-----|-------|-------|-----------|
| Display / headings / wordmark, italic gold accents | Lora 500–600 (+ italic) | Noto Serif Tamil | Noto Serif Malayalam |
| Interface: navigation, buttons, labels, badges | Poppins 400/600 | Noto Sans Tamil | Noto Sans Malayalam |
| Reading text | Inter 400/500 at 18 px | Noto Sans Tamil | Noto Sans Malayalam |
| Numbers in invoices / tables | Inter, tabular figures (`font-feature-settings: "tnum"`) | same | same |

All of these use the SIL Open Font License and are free for commercial use. Tamil and Malayalam text runs about 15–20% wider than English, so buttons and cards must not use fixed widths.

## Motion

Page changes use the View Transitions API (fade, lift and blur) with a gold progress bar. Hero headings rise word by word; cards and sections reveal as you scroll; the hero mark floats inside slowly turning orbits; the sign-in screen has a twinkling sky with a shooting star; payments end with an animated tick or a gentle shake. Everything switches off when the device asks for reduced motion.
