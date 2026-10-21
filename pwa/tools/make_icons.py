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

if __name__ == "__main__":  # run from the PWA root: python3 tools/make_icons.py
    out = pathlib.Path("icons")
    make(192).save(out / "icon-192.png")                       # any-purpose: rounded teal tile (favicon, header logo, manifest)
    make(512).save(out / "icon-512.png")
    make(512, True, 0.8).save(out / "icon-maskable-512.png")   # full-bleed; text inside the 80% safe circle
    make(180, True).convert("RGB").save(out / "apple-touch-icon.png")  # full-bleed square; iOS rounds the corners
    print("maskable text radius %.3f (must be ≤ 0.40)" % text_radius(0.8))
