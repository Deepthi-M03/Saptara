"""Generates the Saptara logo set (SVG + PNG + Android launcher icons).

The mark: a crescent moon cradling the Saptarishi, the seven stars of the Great Bear
(sapta = seven, tara = star), with tiny Arundhati beside Vasishtha. At South Indian weddings the
couple is shown Arundhati and Vasishtha as the example of a lasting marriage, so the mark joins
both halves of Saptara: the stars (Jathagam) and the wedding (Matrimony).

Wordmark glyphs are converted to outlines from Lora and Poppins (SIL Open Font License) so the
SVGs render identically everywhere.  Usage: python3 scripts/build_brand.py brand"""
import math, subprocess, sys, pathlib
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "brand")
NIGHT, NIGHT_2, PLUM, IVORY, GOLD, GOLD_LIGHT, ROSE = "#0E1126", "#1C2048", "#5B2C83", "#FBF8F2", "#C8A15A", "#F1DDA6", "#A63D62"
FONTS = "/usr/share/fonts/truetype/google-fonts"

# ---------- symbol ----------
def sparkle(cx, cy, r, fill, k=0.22):
    q = r * k
    return (f'<path d="M{cx:.1f},{cy-r:.1f} Q{cx+q:.1f},{cy-q:.1f} {cx+r:.1f},{cy:.1f} Q{cx+q:.1f},{cy+q:.1f} {cx:.1f},{cy+r:.1f} '
            f'Q{cx-q:.1f},{cy+q:.1f} {cx-r:.1f},{cy:.1f} Q{cx-q:.1f},{cy-q:.1f} {cx:.1f},{cy-r:.1f} Z" fill="{fill}"/>')

def crescent(c1, r1, c2, r2):
    """Outer disc c1/r1 minus disc c2/r2, as one path."""
    (x1, y1), (x2, y2) = c1, c2
    d = math.hypot(x2 - x1, y2 - y1)
    a = (r1 * r1 - r2 * r2 + d * d) / (2 * d); h = math.sqrt(r1 * r1 - a * a)
    xm, ym = x1 + a * (x2 - x1) / d, y1 + a * (y2 - y1) / d
    p1 = (xm + h * (y2 - y1) / d, ym - h * (x2 - x1) / d); p2 = (xm - h * (y2 - y1) / d, ym + h * (x2 - x1) / d)
    return f'M{p1[0]:.1f},{p1[1]:.1f} A{r1},{r1} 0 1 0 {p2[0]:.1f},{p2[1]:.1f} A{r2},{r2} 0 1 1 {p1[0]:.1f},{p1[1]:.1f} Z'

# Saptarishi in unit coordinates: Kratu, Pulaha, Pulastya, Atri (bowl), Angiras, Vasishtha, Marichi (handle)
DIPPER = [(0, 0), (0.06, 0.5), (0.66, 0.62), (0.74, 0.2), (1.18, 0.08), (1.56, -0.06), (1.98, 0.12)]

def symbol(ring=GOLD, moon=GOLD, star=GOLD, line=GOLD, ring_on=True, lines=True, moon_fill=None):
    out = []
    if ring_on:
        out.append(f'<circle cx="256" cy="256" r="236" fill="none" stroke="{ring}" stroke-width="7"/>')
        out.append(f'<circle cx="256" cy="256" r="218" fill="none" stroke="{ring}" stroke-width="2" stroke-dasharray="2 10" stroke-linecap="round" opacity=".7"/>')
    out.append(f'<path d="{crescent((236, 292), 174, (310, 240), 160)}" fill="{moon_fill or moon}"/>')
    ox, oy, s = 176, 214, 112
    pts = [(ox + x * s, oy + y * s) for x, y in DIPPER]
    if lines:
        d = "M" + " L".join(f"{x:.1f},{y:.1f}" for x, y in pts[:4]) + f" Z M{pts[3][0]:.1f},{pts[3][1]:.1f} " + " ".join(f"L{x:.1f},{y:.1f}" for x, y in pts[4:])
        out.append(f'<path d="{d}" fill="none" stroke="{line}" stroke-width="2.6" stroke-linejoin="round" opacity=".55"/>')
    for (x, y), r in zip(pts, [17, 14, 14, 12, 16, 19, 15]):
        out.append(sparkle(x, y, r, star))
    mx, my = pts[5]
    out.append(f'<circle cx="{mx + 13:.1f}" cy="{my - 18:.1f}" r="4.8" fill="{star}"/>')  # Arundhati
    return "\n  ".join(out)

def svg(w, h, body, defs=""):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">\n  {defs}{body}\n</svg>\n'

GOLD_GRAD = (f'<defs><linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F3DFA8"/>'
             f'<stop offset=".55" stop-color="{GOLD}"/><stop offset="1" stop-color="#9C7A35"/></linearGradient>'
             f'<radialGradient id="sky" cx=".35" cy=".25" r="1"><stop offset="0" stop-color="#2A2F66"/><stop offset=".6" stop-color="{NIGHT_2}"/><stop offset="1" stop-color="{NIGHT}"/></radialGradient></defs>')

# ---------- wordmark outlines ----------
def load(path, wght=None):
    f = TTFont(path)
    if "fvar" in f and wght: f = instancer.instantiateVariableFont(f, {"wght": wght})
    return f.getGlyphSet(), f.getBestCmap(), f["hmtx"], f["head"].unitsPerEm

LORA = load(f"{FONTS}/Lora-Variable.ttf", 600)
POPPINS = load(f"{FONTS}/Poppins-Regular.ttf")

def word_path(text, size, x0, baseline, f, tracking=0.0):
    gs, cmap, hmtx, upm = f
    scale = size / upm; pen = SVGPathPen(gs); x = 0
    for ch in text:
        g = cmap[ord(ch)]
        gs[g].draw(TransformPen(pen, (scale, 0, 0, -scale, x0 + x * scale, baseline)))
        x += hmtx[g][0] + tracking * upm
    return pen.getCommands(), (x - tracking * upm) * scale

def lockup(ring, moon, star, word_fill, tag_fill, bg=None):
    body = []
    if bg: body.append(f'<rect width="760" height="220" fill="{bg}"/>')
    body.append(f'<g transform="translate(14,14) scale(0.375)">{symbol(ring, moon, star, star)}</g>')
    d, _ = word_path("Saptara", 104, 236, 134, LORA, tracking=0.01)
    body.append(f'<path d="{d}" fill="{word_fill}"/>')
    t, _ = word_path("JATHAGAM  ·  MATRIMONY", 19.5, 241, 178, POPPINS, tracking=0.26)
    body.append(f'<path d="{t}" fill="{tag_fill}"/>')
    return svg(760, 220, "\n  ".join(body), GOLD_GRAD)

def app_icon(size=1024, rounded=True, pad=1.0):
    k = size / 512 * 0.86 * pad
    off = (size - 512 * k) / 2
    bg = f'<rect width="{size}" height="{size}" rx="{size * 0.22 if rounded else 0}" fill="url(#sky)"/>'
    return svg(size, size, bg + f'<g transform="translate({off:.1f},{off:.1f}) scale({k:.4f})">{symbol("url(#gold)", "url(#gold)", "#F6E6B8", "#F6E6B8")}</g>', GOLD_GRAD)

OUT.mkdir(parents=True, exist_ok=True)
files = {
    "saptara-symbol.svg": svg(512, 512, symbol("url(#gold)", "url(#gold)", "#E9CF8E", "#E9CF8E"), GOLD_GRAD),
    "saptara-symbol-navy.svg": svg(512, 512, symbol(PLUM, NIGHT, GOLD, PLUM)),
    "saptara-logo-light.svg": lockup(GOLD, "url(#gold)", PLUM, NIGHT, ROSE),
    "saptara-logo-dark.svg": lockup(GOLD, "url(#gold)", GOLD_LIGHT, IVORY, GOLD, bg=None),
    "app-icon.svg": app_icon(1024),
    # Android adaptive icon foreground: content inside the 66% safe zone, transparent background
    "android-foreground.svg": svg(1024, 1024, f'<g transform="translate(232,232) scale(1.09375)">{symbol("url(#gold)", "url(#gold)", "#F6E6B8", "#F6E6B8", ring_on=False)}</g>', GOLD_GRAD),
    "maskable.svg": app_icon(1024, rounded=False, pad=0.72),
    # favicon: no ring or lines so it survives 16 px
    "favicon.svg": svg(64, 64, f'<rect width="64" height="64" rx="14" fill="url(#sky)"/><g transform="translate(1,0) scale(0.122)">{symbol(GOLD, "url(#gold)", "#F6E6B8", GOLD, ring_on=False, lines=False)}</g>', GOLD_GRAD),
}
for name, content in files.items():
    (OUT / name).write_text(content)

def png(src, dst, w):
    square = "logo" not in src
    subprocess.run(["rsvg-convert", "-w", str(w)] + (["-h", str(w)] if square else []) + ["-o", str(OUT / dst), str(OUT / src)], check=True)

png("app-icon.svg", "app-icon-1024.png", 1024)
png("app-icon.svg", "app-icon-512.png", 512)
png("app-icon.svg", "app-icon-192.png", 192)
png("maskable.svg", "maskable-512.png", 512)
png("favicon.svg", "favicon-32.png", 32)
png("favicon.svg", "favicon-16.png", 16)
png("app-icon.svg", "apple-touch-icon-180.png", 180)
png("saptara-logo-light.svg", "saptara-logo-light.png", 1520)
png("saptara-logo-dark.svg", "saptara-logo-dark.png", 1520)
subprocess.run(["convert", str(OUT / "favicon-16.png"), str(OUT / "favicon-32.png"), str(OUT / "favicon.ico")], check=True)

# Play Store feature graphic (1024 x 500)
fg = svg(1024, 500, f'<rect width="1024" height="500" fill="url(#sky)"/>'
         f'<g transform="translate(70,60) scale(0.74)">{symbol("url(#gold)", "url(#gold)", "#F6E6B8", "#F6E6B8")}</g>'
         f'<path d="{word_path("Saptara", 110, 480, 250, LORA)[0]}" fill="{IVORY}"/>'
         f'<path d="{word_path("JATHAGAM  ·  MATRIMONY", 22, 486, 300, POPPINS, tracking=0.26)[0]}" fill="{GOLD}"/>', GOLD_GRAD)
(OUT / "play-feature-graphic.svg").write_text(fg)
subprocess.run(["rsvg-convert", "-w", "1024", "-o", str(OUT / "play-feature-graphic.png"), str(OUT / "play-feature-graphic.svg")], check=True)

# Android launcher icons (legacy square + round + adaptive foreground) for the Play Store app
ANDROID = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else None
if ANDROID:
    for dpi, px in {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}.items():
        d = ANDROID / f"mipmap-{dpi}"; d.mkdir(parents=True, exist_ok=True)
        subprocess.run(["rsvg-convert", "-w", str(px), "-h", str(px), "-o", str(d / "ic_launcher.png"), str(OUT / "app-icon.svg")], check=True)
        subprocess.run(["rsvg-convert", "-w", str(px), "-h", str(px), "-o", str(d / "ic_launcher_round.png"), str(OUT / "app-icon.svg")], check=True)
        fpx = int(px * 2.25)
        subprocess.run(["rsvg-convert", "-w", str(fpx), "-h", str(fpx), "-o", str(d / "ic_launcher_foreground.png"), str(OUT / "android-foreground.svg")], check=True)
print("ok", sorted(p.name for p in OUT.iterdir()))
