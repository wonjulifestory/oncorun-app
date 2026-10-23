#!/usr/bin/env python3
"""Trace the official route lines (ref/course-*.jpg) into image-pixel polylines.

The user-provided official maps are the source of truth. For each course we list guide points along
the drawn line in the official direction (arrows on the image); between consecutive guide points the
path follows the route-coloured pixels (navy walk / red run) with a least-cost search, so the polyline
sits on the drawn line. Segments marked "S" (stadium area, where the line runs over the navy stadium
and the outbound/return lines are parallel) are straight.

  python3 tools/trace_official.py            -> tools/official_trace.json + /workspace/qa-oncorun/map/overlay-*.png
"""
import json, heapq, math, os, sys
import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
QA = "/workspace/qa-oncorun/map"
COLORS = {"walk": (9, 53, 118), "run": (232, 49, 39)}

# Stadium approach shared by both maps (same base map). Outbound = lower/right line from START,
# return = upper/left line ending at the FINISH arrow.
OUT = [(155, 1563), "S", (190, 1553), "S", (200, 1541), "S", (268, 1452), "S", (276, 1458), "S", (276, 1472), "S",
       (281, 1505), "S", (300, 1528), "S", (330, 1545), (545, 1545)]
RET = [(298, 1413), "S", (290, 1440), "S", (275, 1442), "S", (258, 1441), "S", (200, 1530), "S", (182, 1547), "S",
       (160, 1543), "S", (133, 1530)]
GUIDE = {
  "walk": OUT + [(545, 1370), (545, 1125), (570, 1112), ("경영대학", 577, 1052), (622, 940), (685, 1100), (695, 1160),
          (800, 1160), (815, 1175), (875, 1178), (878, 995), (740, 732), (675, 750), (645, 805),
          (590, 805), (512, 802), (512, 845), ("언더우드관", 505, 848), (478, 849), (474, 812), (466, 808), (463, 828),
          (450, 848), (390, 865), (340, 915), (250, 940), (250, 1065), (205, 1110), (205, 1195), (210, 1200), (330, 1200),
          (333, 1250), (320, 1285), (297, 1290), ("과학원", 297, 1345)] + RET,
  "run": OUT + [(545, 1125), (570, 1112), ("경영대학", 577, 1050), (615, 945), (637, 883),
          (675, 750), (625, 660), (605, 600), (600, 530), (620, 470), (595, 380), ("안산자락길", 590, 320), (595, 230), (550, 150),
          (562, 80), ("반환점", 562, 52), (562, 80), (550, 150), (595, 230), (590, 320), (595, 380), (620, 470), (600, 530),
          (550, 560), (515, 610), ("대우관 본관", 503, 650), (510, 740), (512, 850), (478, 850), (473, 812), (466, 810),
          (463, 850), ("언더우드관", 460, 903), (465, 960), (478, 970), (470, 990), (440, 1000), ("윤동주 기념관", 418, 1033), (380, 1100),
          (360, 1120), (335, 1210), (333, 1250), (325, 1280), (297, 1290), ("과학원", 297, 1345)] + RET,
}

def parse(seq):
    pts, straight, names = [], [], {}
    for g in seq:
        if g == "S": straight[-1] = True; continue
        if isinstance(g, tuple) and isinstance(g[0], str): names[len(pts)] = g[0]; g = g[1:]
        pts.append(g); straight.append(False)
    return pts, straight, names

def least_cost(mask, a, b, margin=28, off=25.0):
    x0, x1 = max(0, min(a[0], b[0]) - margin), min(mask.shape[1] - 1, max(a[0], b[0]) + margin)
    y0, y1 = max(0, min(a[1], b[1]) - margin), min(mask.shape[0] - 1, max(a[1], b[1]) + margin)
    sub = mask[y0:y1 + 1, x0:x1 + 1]; H, W = sub.shape
    cost = np.where(sub, 1.0, off)
    sa, sb = (a[1] - y0, a[0] - x0), (b[1] - y0, b[0] - x0)
    dist = np.full((H, W), np.inf); prev = {}
    dist[sa] = 0; pq = [(0.0, sa)]
    nb = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]
    while pq:
        d, (y, x) = heapq.heappop(pq)
        if (y, x) == sb: break
        if d > dist[y, x]: continue
        for dy, dx in nb:
            ny, nx = y + dy, x + dx
            if 0 <= ny < H and 0 <= nx < W:
                nd = d + cost[ny, nx] * (1.4142 if dy and dx else 1.0)
                if nd < dist[ny, nx]: dist[ny, nx] = nd; prev[(ny, nx)] = (y, x); heapq.heappush(pq, (nd, (ny, nx)))
    path, cur = [], sb
    while cur != sa: path.append((cur[1] + x0, cur[0] + y0)); cur = prev[cur]
    path.append((a[0], a[1])); return path[::-1]

def rdp(pts, eps):
    if len(pts) < 3: return pts
    (ax, ay), (bx, by) = pts[0], pts[-1]; L = math.hypot(bx - ax, by - ay) or 1e-9
    dm, im = 0, 0
    for i in range(1, len(pts) - 1):
        px, py = pts[i]; d = abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / L
        if d > dm: dm, im = d, i
    return [pts[0], pts[-1]] if dm <= eps else rdp(pts[:im + 1], eps)[:-1] + rdp(pts[im:], eps)

def smooth(pts, w=2):
    out = []
    for i in range(len(pts)):
        lo, hi = max(0, i - w), min(len(pts), i + w + 1)
        out.append((sum(p[0] for p in pts[lo:hi]) / (hi - lo), sum(p[1] for p in pts[lo:hi]) / (hi - lo)))
    return out

def trace(key):
    im = Image.open(os.path.join(ROOT, f"ref/course-{key}.jpg")).convert("RGB"); a = np.asarray(im).astype(int)
    mask = np.sqrt(((a - np.array(COLORS[key])) ** 2).sum(2)) < 80
    pts, straight, names = parse(GUIDE[key])
    full, keys = [], {}
    for i in range(len(pts) - 1):
        seg = [pts[i], pts[i + 1]] if straight[i] else least_cost(mask, pts[i], pts[i + 1])
        seg = smooth(seg, 2) if len(seg) > 6 else seg
        seg = [pts[i]] + seg[1:-1] + [pts[i + 1]]
        if i in names: keys[len(full)] = names[i]
        full += seg if not full else seg[1:]
    if len(pts) - 1 in names: keys[len(full) - 1] = names[len(pts) - 1]
    # simplify but keep named points
    idxs = sorted(set([0, len(full) - 1] + list(keys)))
    out, okeys = [], []
    for s, e in zip(idxs, idxs[1:]):
        part = rdp(full[s:e + 1], 0.8)
        if s in keys: okeys.append((max(0, len(out) - 1) if out else 0, keys[s]))
        out += part if not out else part[1:]
    if len(full) - 1 in keys: okeys.append((len(out) - 1, keys[len(full) - 1]))
    out = [(round(x, 1), round(y, 1)) for x, y in out]
    L = sum(math.hypot(q[0] - p[0], q[1] - p[1]) for p, q in zip(out, out[1:]))
    return im, out, okeys, L

def overlay(key, im, pts, okeys):
    o = im.copy(); d = ImageDraw.Draw(o)
    n = len(pts)
    for i in range(n - 1):
        t = i / (n - 1); c = (int(255 * t), int(220 * (1 - t)), 255 - int(200 * t))
        d.line([pts[i], pts[i + 1]], fill=c, width=3)
    for i, nm in okeys: x, y = pts[i]; d.ellipse([x - 6, y - 6, x + 6, y + 6], outline=(255, 0, 255), width=3)
    d.ellipse([pts[0][0] - 8, pts[0][1] - 8, pts[0][0] + 8, pts[0][1] + 8], outline=(0, 200, 0), width=4)
    d.ellipse([pts[-1][0] - 8, pts[-1][1] - 8, pts[-1][0] + 8, pts[-1][1] + 8], outline=(255, 0, 0), width=4)
    os.makedirs(QA, exist_ok=True); o.save(f"{QA}/overlay-{key}.png")

if __name__ == "__main__":
    res = {}
    for key in ("walk", "run"):
        im, pts, okeys, L = trace(key); overlay(key, im, pts, okeys)
        res[key] = {"size": list(im.size), "px": pts, "lenPx": round(L, 1), "keys": [[i, nm] for i, nm in okeys]}
        print(key, len(pts), "pts", round(L), "px", okeys)
    json.dump(res, open(os.path.join(HERE, "official_trace.json"), "w"), ensure_ascii=False)
