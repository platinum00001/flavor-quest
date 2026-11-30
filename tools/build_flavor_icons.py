#!/usr/bin/env python3
"""Build original Flavor Quest food-icon avatars (honey, lemon, pretzel, coffee, mushroom).

Icon language follows James's Flavor Combination Trading Cards catalog
(Honey / Lemon / Pretzel / Black Coffee / Mushroom) and the site's existing
taste emoji (🍯 🍋 🧂 ☕ 🍄). These SVGs are original drawings for this repo;
they are not copies of a third-party icon set.
"""
from pathlib import Path
import cairosvg
from PIL import Image, ImageDraw, ImageFont
from io import BytesIO

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "avatars"

# Site flavor colors (js/app.js FLAVORS)
COLORS = {
    "sweet":  "#b8506f",
    "sour":   "#d6a933",
    "salty":  "#3f7aa6",
    "bitter": "#4f7d4f",
    "umami":  "#9a5a3a",
}
FOOD = {
    "sweet":  "Honey",
    "sour":   "Lemon",
    "salty":  "Pretzel",
    "bitter": "Coffee",
    "umami":  "Mushroom",
}
TASTE = {
    "sweet": "Sweet", "sour": "Sour", "salty": "Salty",
    "bitter": "Bitter", "umami": "Umami",
}
ORDER = ["sweet", "sour", "salty", "bitter", "umami"]

# Ink colors for caption bars (match site ink)
BAR = {
    "sweet": "#8e3a54", "sour": "#9a7a18", "salty": "#2c5a7c",
    "bitter": "#385a38", "umami": "#734228",
}
INK = {
    "sweet": "#ffffff", "sour": "#141825", "salty": "#ffffff",
    "bitter": "#ffffff", "umami": "#ffffff",
}


def svg_wrap(inner, bg, size=512):
    return f'''<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="{size}" height="{size}" role="img">
  <circle cx="256" cy="256" r="256" fill="{bg}"/>
  {inner}
</svg>
'''


# ---- original icon drawings (coordinates in 512 viewBox, icon sits in ~140-372) ----

SWEET = '''
  <!-- honey jar -->
  <ellipse cx="256" cy="402" rx="78" ry="14" fill="#000" opacity=".12"/>
  <path d="M186 168 h140 a18 18 0 0 1 18 18 v150 c0 48-40 86-88 86 s-88-38-88-86 V186 a18 18 0 0 1 18-18 z" fill="#f4c14a"/>
  <path d="M186 168 h140 a18 18 0 0 1 18 18 v36 H168 v-36 a18 18 0 0 1 18-18 z" fill="#f7d36a"/>
  <path d="M200 250 h112 v70 c0 34-28 58-56 58 s-56-24-56-58 z" fill="#e09222"/>
  <path d="M214 262 h84 v50 c0 24-20 42-42 42 s-42-18-42-42 z" fill="#c97816" opacity=".55"/>
  <!-- highlight -->
  <path d="M214 200 c0 0 8-18 22-18 10 0 14 10 14 18 0 0-8 6-22 6 s-14-6-14-6 z" fill="#fff" opacity=".45"/>
  <!-- lid -->
  <rect x="176" y="132" width="160" height="42" rx="10" fill="#7a2f48"/>
  <rect x="186" y="140" width="140" height="10" rx="5" fill="#9a4660" opacity=".7"/>
  <rect x="210" y="118" width="92" height="22" rx="7" fill="#5e2438"/>
  <!-- drip -->
  <path d="M318 330 c6 4 16 22 10 42-6 18-22 20-26 6-3-12 6-28 16-48 z" fill="#e09222"/>
  <circle cx="316" cy="380" r="9" fill="#c97816"/>
'''

SOUR = '''
  <ellipse cx="256" cy="410" rx="90" ry="14" fill="#000" opacity=".12"/>
  <!-- lemon body -->
  <ellipse cx="256" cy="268" rx="128" ry="108" fill="#f5d031"/>
  <ellipse cx="256" cy="268" rx="112" ry="94" fill="#ffe56a"/>
  <!-- blossom end -->
  <ellipse cx="256" cy="162" rx="22" ry="12" fill="#e0c02a"/>
  <circle cx="256" cy="158" r="6" fill="#c9a51c"/>
  <!-- leaf -->
  <path d="M300 150 c40-54 96-58 118-28-28 40-86 50-118 28 z" fill="#5f8f3a"/>
  <path d="M300 150 c22-8 54-6 78 8" fill="none" stroke="#3f6a24" stroke-width="4" stroke-linecap="round"/>
  <path d="M292 148 c8-16 6-28-4-36 14 2 28 16 22 36 z" fill="#7a2f48" opacity=".0"/>
  <!-- stem -->
  <path d="M256 154 c-4-22 6-38 22-46" fill="none" stroke="#5e3a16" stroke-width="8" stroke-linecap="round"/>
  <!-- highlight -->
  <ellipse cx="208" cy="230" rx="36" ry="24" fill="#fff" opacity=".4"/>
  <!-- subtle segment suggestion -->
  <path d="M180 268 q76 70 152 0" fill="none" stroke="#e8c028" stroke-width="5" opacity=".55"/>
'''

SALTY = """
  <ellipse cx="256" cy="424" rx="120" ry="14" fill="#000" opacity=".12"/>
  <!-- classic soft-pretzel: two loops on a bottom bow, drawn as thick strokes -->
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M118 250 C118 390 394 390 394 250" stroke="#c47a32" stroke-width="64"/>
    <circle cx="172" cy="196" r="86" stroke="#c47a32" stroke-width="64"/>
    <circle cx="340" cy="196" r="86" stroke="#c47a32" stroke-width="64"/>
    <path d="M200 268 C220 340 300 356 348 308" stroke="#c47a32" stroke-width="58"/>
    <path d="M312 268 C292 340 212 356 164 308" stroke="#c47a32" stroke-width="58"/>

    <path d="M118 250 C118 390 394 390 394 250" stroke="#e8a85a" stroke-width="44"/>
    <circle cx="172" cy="196" r="86" stroke="#e8a85a" stroke-width="44"/>
    <circle cx="340" cy="196" r="86" stroke="#e8a85a" stroke-width="44"/>
    <path d="M200 268 C220 340 300 356 348 308" stroke="#f0b56a" stroke-width="38"/>
    <path d="M312 268 C292 340 212 356 164 308" stroke="#d49248" stroke-width="38"/>
  </g>
  <g fill="#fff">
    <rect x="160" y="130" width="11" height="11" rx="2" transform="rotate(20 165 135)"/>
    <rect x="200" y="168" width="9" height="9" rx="2" transform="rotate(-16 204 172)"/>
    <rect x="330" y="128" width="11" height="11" rx="2" transform="rotate(-22 335 133)"/>
    <rect x="292" y="170" width="9" height="9" rx="2" transform="rotate(14 296 174)"/>
    <rect x="256" y="214" width="8" height="8" rx="2" transform="rotate(8 260 218)"/>
    <rect x="150" y="280" width="10" height="10" rx="2" transform="rotate(-12 155 285)"/>
    <rect x="352" y="276" width="10" height="10" rx="2" transform="rotate(18 357 281)"/>
    <rect x="216" y="348" width="9" height="9" rx="2" transform="rotate(-20 220 352)"/>
    <rect x="286" y="350" width="9" height="9" rx="2" transform="rotate(12 290 354)"/>
  </g>
"""

BITTER = """
  <ellipse cx="256" cy="430" rx="120" ry="14" fill="#000" opacity=".12"/>
  <ellipse cx="256" cy="400" rx="132" ry="26" fill="#d9cbb3"/>
  <ellipse cx="256" cy="394" rx="108" ry="16" fill="#efe6d6"/>
  <path d="M174 236 h164 l-14 140 c-6 28-40 46-82 46 s-76-18-82-46 z" fill="#f7f1e6"/>
  <path d="M186 250 h140 l-12 122 c-4 20-30 34-64 34 s-60-14-64-34 z" fill="#efe6d6"/>
  <path d="M338 260 c54 8 78 46 68 88-10 40-50 56-84 42" fill="none" stroke="#f7f1e6" stroke-width="26" stroke-linecap="round"/>
  <path d="M338 260 c54 8 78 46 68 88-10 40-50 56-84 42" fill="none" stroke="#d9cbb3" stroke-width="8" stroke-linecap="round"/>
  <ellipse cx="256" cy="236" rx="86" ry="28" fill="#f7f1e6"/>
  <ellipse cx="256" cy="240" rx="68" ry="20" fill="#3a2418"/>
  <ellipse cx="256" cy="236" rx="50" ry="10" fill="#5a3a22" opacity=".65"/>
  <path d="M216 200 c10-24-8-36 2-58" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".9"/>
  <path d="M256 190 c10-26-8-38 2-62" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".9"/>
  <path d="M296 200 c10-24-8-36 2-58" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".9"/>
"""

UMAMI = '''
  <ellipse cx="256" cy="416" rx="90" ry="14" fill="#000" opacity=".12"/>
  <!-- stem -->
  <path d="M226 300 c0 20-6 70 4 96 6 16 24 24 40 18 18-6 28-22 30-40 4-28-8-70-8-90 z" fill="#f0d9b0"/>
  <path d="M248 320 c2 30 0 60 6 80" fill="none" stroke="#e0c090" stroke-width="8" stroke-linecap="round" opacity=".7"/>
  <!-- cap -->
  <path d="M128 300 c8-110 70-170 128-170 62 0 124 62 132 170-20 16-70 28-132 28 s-110-12-128-28 z" fill="#7a3d22"/>
  <path d="M150 292 c12-90 60-140 106-140 50 0 100 52 110 140-16 8-56 18-108 18 s-90-10-108-18 z" fill="#8f4c2c"/>
  <!-- cap highlight -->
  <ellipse cx="210" cy="200" rx="36" ry="18" fill="#c17a4a" opacity=".55"/>
  <!-- gill hint under cap -->
  <path d="M140 300 c30 10 80 18 116 18 s88-8 116-18" fill="none" stroke="#5c2c18" stroke-width="6" opacity=".5"/>
  <!-- small companion mushroom -->
  <path d="M150 350 c0 10-2 28 2 38 2 6 10 10 16 8 8-2 12-10 12-18 0-12-4-28-4-36 z" fill="#f0d9b0"/>
  <path d="M118 348 c4-44 28-66 50-66 24 0 48 24 52 66-8 8-28 12-52 12 s-42-4-50-12 z" fill="#9a5a3a"/>
'''

ICONS = {
    "sweet": SWEET,
    "sour": SOUR,
    "salty": SALTY,
    "bitter": BITTER,
    "umami": UMAMI,
}

FONT = "/usr/share/fonts/truetype/sand-box/google/Playfair Display/PlayfairDisplay-VariableFont_wght.ttf"
FONT_UI = "/usr/share/fonts/truetype/sand-box/google/Barlow Condensed/BarlowCondensed-Bold.ttf"


def raster_svg(svg, size):
    png = cairosvg.svg2png(bytestring=svg.encode("utf-8"), output_width=size, output_height=size)
    return Image.open(BytesIO(png)).convert("RGBA")


def to_rgb(im, bg="#ffffff"):
    canvas = Image.new("RGB", im.size, bg)
    canvas.paste(im, mask=im.split()[-1])
    return canvas


def save_set(flavor, svg):
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{flavor}.svg").write_text(svg)
    for size in (256, 512):
        im = raster_svg(svg, size)
        rgb = to_rgb(im, COLORS[flavor])  # no halo at edges
        rgb.save(OUT / f"{flavor}-{size}.jpg", "JPEG", quality=90, optimize=True, progressive=True)
        rgb.save(OUT / f"{flavor}-{size}.webp", "WEBP", quality=88, method=6)


def build_lineup():
    W, H = 1200, 273
    panel_w = W // 5
    icon_size = 168
    bar_h = 42
    img = Image.new("RGB", (W, H), "#f4efe6")
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype(FONT, 20)
    except Exception:
        font = ImageFont.truetype(FONT_UI, 20)

    for i, flavor in enumerate(ORDER):
        x0 = i * panel_w
        # panel background (slightly lighter than flavor color)
        draw.rectangle([x0, 0, x0 + panel_w, H], fill=COLORS[flavor])
        icon = raster_svg(svg_wrap(ICONS[flavor], COLORS[flavor]), icon_size)
        ix = x0 + (panel_w - icon_size) // 2
        iy = 10
        img.paste(icon, (ix, iy), icon)
        # caption bar
        draw.rectangle([x0, H - bar_h, x0 + panel_w, H], fill=BAR[flavor])
        # darker strip edge
        draw.line([x0, H - bar_h, x0 + panel_w, H - bar_h], fill="#141825", width=2)
        if i:
            draw.line([x0, 0, x0, H], fill="#141825", width=2)
        label = f"{FOOD[flavor]}  ·  {TASTE[flavor]}"
        bbox = draw.textbbox((0, 0), label, font=font)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        tx = x0 + (panel_w - tw) // 2 - bbox[0]
        ty = H - bar_h + (bar_h - th) // 2 - bbox[1] - 1
        draw.text((tx, ty), label, font=font, fill=INK[flavor])

    # outer border
    draw.rectangle([0, 0, W - 1, H - 1], outline="#141825", width=2)
    rgb = img.convert("RGB")
    rgb.save(OUT / "lineup-1200.jpg", "JPEG", quality=92, optimize=True, progressive=True)
    rgb.save(OUT / "lineup-1200.webp", "WEBP", quality=90, method=6)



def main():
    for flavor in ORDER:
        save_set(flavor, svg_wrap(ICONS[flavor], COLORS[flavor]))
        print("wrote", flavor)
    build_lineup()
    print("wrote lineup")


if __name__ == "__main__":
    main()
