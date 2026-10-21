"""Generate Capacitor asset sources (icon + splash) and the Play hi-res icon — text-only OncoRun icon.
Same art as /workspace/oncorun-pace-pwa/tools/make_icons.py. Then: npx capacitor-assets generate --android"""
# ---- OncoRun icon art (text-only): white '온코런' (Gothic A1 Black) centered on Yonsei Blue #00215D ----
# Approved design: /workspace/qa-oncorun/icon/text.py. Font: Gothic A1 (SIL OFL 1.1), copy in tools/fonts/.
from PIL import Image, ImageDraw, ImageFont
import math, pathlib
_HERE = pathlib.Path(__file__).resolve().parent
FONT = str(_HERE / "fonts" / "GothicA1-Black.ttf")
BG = (0, 33, 93, 255)  # Yonsei Blue #00215D (PANTONE 281C)
TEAL = BG  # kept name: icon background
WHITE = (255, 255, 255, 255); TEXT = "온코런"

def make(size, mask=False, sc=1.0, bg=TEAL, rounded=None):
    """mask=False → rounded-square blue tile (radius 22%); mask=True → full-bleed square.
    bg=None → transparent background (adaptive-icon foreground). sc scales the text (1.0 = approved size)."""
    S = size * 4; im = Image.new("RGBA", (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    if bg is not None:
        if mask: d.rectangle([0, 0, S, S], fill=bg)
        else: d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=bg)
    f = ImageFont.truetype(FONT, max(1, int(S * 0.26 * sc)))
    bb = d.textbbox((0, 0), TEXT, font=f); w = bb[2] - bb[0]; h = bb[3] - bb[1]
    d.text((S / 2 - w / 2 - bb[0], S / 2 - h / 2 - bb[1]), TEXT, font=f, fill=WHITE)
    return im.resize((size, size), Image.LANCZOS)

def text_radius(sc, size=512):
    """Max distance (fraction of icon width) of any text pixel from the centre — for safe-zone checks."""
    im = make(size, True, sc, bg=None); a = im.getchannel("A"); px = a.load(); c = (size - 1) / 2; r = 0
    for y in range(size):
        for x in range(size):
            if px[x, y] > 24: r = max(r, math.hypot(x - c, y - c))
    return r / size

def fit_sc(radius):
    """Largest text scale whose pixels stay within `radius` (fraction of width) of the centre."""
    lo, hi = 0.2, 1.5
    for _ in range(14):
        mid = (lo + hi) / 2
        if text_radius(mid, 256) <= radius: lo = mid
        else: hi = mid
    return lo
# ---- end icon art ----

if __name__ == "__main__":
    ROOT = _HERE.parent; OUT = ROOT / "assets"; OUT.mkdir(exist_ok=True); DIST = ROOT / "dist"; DIST.mkdir(exist_ok=True)
    # legacy launcher icon (pre-Android 8 + ic_launcher_round): full-bleed blue, text inside the 80% circle
    make(1024, True, 0.8).save(OUT / "icon-only.png")
    # adaptive icon: transparent foreground, text kept inside the 66% safe circle (radius ≤ 0.33 of the layer,
    # we use 0.30 for margin) so circle/squircle masks never clip it; solid #00215D background layer
    fg_sc = fit_sc(0.30); make(1024, True, fg_sc, bg=None).save(OUT / "icon-foreground.png")
    Image.new("RGBA", (1024, 1024), TEAL).save(OUT / "icon-background.png")
    # splash 2732x2732: #00215D with the wordmark centred (≈700 px wide, survives portrait/landscape crops)
    word = make(900, True, 1.0, bg=None)
    for name in ("splash.png", "splash-dark.png"):
        im = Image.new("RGBA", (2732, 2732), TEAL); im.alpha_composite(word, ((2732 - 900) // 2, (2732 - 900) // 2)); im.convert("RGB").save(OUT / name)
    # Google Play hi-res icon: 512x512, 32-bit PNG without transparency (Play applies its own corner mask)
    make(512, True, 1.0).convert("RGB").convert("RGBA").save(DIST / "play-icon-512.png")
    print("foreground sc %.3f radius %.3f; legacy radius %.3f" % (fg_sc, text_radius(fg_sc), text_radius(0.8)))
