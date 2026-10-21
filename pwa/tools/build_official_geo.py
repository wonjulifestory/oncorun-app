#!/usr/bin/env python3
"""Build the GPS course (courses.js) from the OFFICIAL traced route (tools/official_trace.json).

1. Pixel trace -> lat/lon with the affine georeference (tools/georef.py).
2. Map-match onto real walkable OSM ways (ref/osm.json): sample every ~SAMPLE m, snap to the nearest
   OSM node, shortest path between samples (so the GPS course is on real paths, in the official order).
3. Store per course: path (lat/lon), image trace (px) and anchors [geo metres, px along] at the named
   landmarks so the avatar lands on the right spot of the official image.
   python3 tools/build_official_geo.py [--dry]
"""
import json, math, heapq, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import georef
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
SAMPLE = 35.0
d = json.load(open("ref/osm.json"))
nodes = {e["id"]: (e["lat"], e["lon"]) for e in d["elements"] if e["type"] == "node" and "lat" in e}
OK = {"footway", "pedestrian", "path", "service", "residential", "living_street", "tertiary", "track", "unclassified", "steps", "cycleway", "secondary"}
def hav(a, b):
    r = math.pi / 180; h = math.sin((b[0]-a[0])*r/2)**2 + math.cos(a[0]*r)*math.cos(b[0]*r)*math.sin((b[1]-a[1])*r/2)**2
    return 2 * 6371000 * math.asin(math.sqrt(h))
G = {}
for e in d["elements"]:
    if e["type"] != "way": continue
    t = e.get("tags", {})
    if t.get("highway") not in OK or t.get("indoor") == "yes" or t.get("level", "0").startswith("-") or t.get("tunnel") == "yes" or t.get("layer", "0").startswith("-"): continue
    pen = 2.0 if t["highway"] == "steps" else 1.0
    ns = e.get("nodes", [])
    for a, b in zip(ns, ns[1:]):
        if a in nodes and b in nodes:
            w = hav(nodes[a], nodes[b]); G.setdefault(a, []).append((b, w * pen)); G.setdefault(b, []).append((a, w * pen))
def _largest():
    seen, best = set(), []
    for s0 in G:
        if s0 in seen: continue
        comp, st = [], [s0]; seen.add(s0)
        while st:
            u = st.pop(); comp.append(u)
            for v, _ in G[u]:
                if v not in seen: seen.add(v); st.append(v)
        if len(comp) > len(best): best = comp
    return best
GN = _largest()
def nearest(p): return min(GN, key=lambda n: hav(nodes[n], p))
def sp(a, b, ref_pts):
    # shortest path, penalising nodes far from the official line (keeps the match on the drawn route)
    def pen(n):
        q = nodes[n]; dmin = min(hav(q, r) for r in ref_pts); return 1.0 + max(0.0, dmin - 25) / 15
    dist = {a: 0}; prev = {}; pq = [(0, a)]; cache = {}
    while pq:
        dd, u = heapq.heappop(pq)
        if u == b: break
        if dd > dist[u]: continue
        for v, w in G[u]:
            if v not in cache: cache[v] = pen(v)
            nd = dd + w * cache[v]
            if nd < dist.get(v, 1e18): dist[v] = nd; prev[v] = u; heapq.heappush(pq, (nd, v))
    path = [b]
    while path[-1] != a: path.append(prev[path[-1]])
    return path[::-1]
def length(p): return sum(hav(a, b) for a, b in zip(p, p[1:]))
def resample(lls, step):
    out = [lls[0]]; acc = 0
    for a, b in zip(lls, lls[1:]):
        acc += hav(a, b)
        if acc >= step: out.append(b); acc = 0
    if out[-1] != lls[-1]: out.append(lls[-1])
    return out
def simplify(pts, tol=1.5):
    if len(pts) < 3: return pts
    a, b = pts[0], pts[-1]; k = math.cos(a[0] * math.pi / 180)
    xy = lambda p: ((p[1]-a[1])*111320*k, (p[0]-a[0])*110540); bx, by = xy(b); L = math.hypot(bx, by) or 1e-9
    best, idx = 0, 0
    for i, p in enumerate(pts[1:-1], 1):
        px, py = xy(p); dd = abs(bx*py - by*px) / L
        if dd > best: best, idx = dd, i
    return [a, b] if best <= tol else simplify(pts[:idx+1], tol)[:-1] + simplify(pts[idx:], tol)
def along_px(px, i): return sum(math.hypot(px[j+1][0]-px[j][0], px[j+1][1]-px[j][1]) for j in range(i))

def despur(ids, anchors, max_loop=150.0):
    # drop short closed detours (node revisited within max_loop metres) caused by snapping to side paths
    out, amap, pos = [], {}, {}
    inv = {}
    for k, v in anchors.items(): inv.setdefault(v, []).append(k)
    for j, n in enumerate(ids):
        if n in pos:
            s0 = pos[n]; loop = sum(hav(nodes[out[t]], nodes[out[t + 1]]) for t in range(s0, len(out) - 1)) + hav(nodes[out[-1]], nodes[n])
            if loop < max_loop:
                for t in out[s0 + 1:]: pos.pop(t, None)
                del out[s0 + 1:]
                for k in list(amap):
                    if amap[k] > s0: amap[k] = s0
                for k in inv.get(j, []): amap[k] = s0
                continue
        pos[n] = len(out); out.append(n)
        for k in inv.get(j, []): amap[k] = len(out) - 1
    return out, amap
T = json.load(open("tools/official_trace.json"))
src = open("courses.js", encoding="utf-8").read(); OLD = json.loads(src[src.index("{"):src.rindex("}") + 1])
NAMES = {"walk": "걷기 3.2km 교내 순환", "run": "뛰기 5km 안산자락길 반환"}
STEPS = {"walk": ["START(대운동장)", "분수대", "경영대학", "언더우드관", "윤동주 기념관", "과학원", "FINISH(대운동장)"],
         "run": ["START(대운동장)", "분수대", "경영대학", "안산자락길", "반환점", "대우관 본관", "언더우드관", "윤동주 기념관", "과학원", "FINISH(대운동장)"]}
out = {}
for key in ("walk", "run"):
    px = [tuple(p) for p in T[key]["px"]]; keys = dict((i, n) for i, n in T[key]["keys"])
    lls = [georef.px_to_ll(p) for p in px]
    # landmark indices on the georef line, mapped later to geo along
    samp_idx = [0]; acc = 0
    for i in range(1, len(lls)):
        acc += hav(lls[i-1], lls[i])
        if acc >= SAMPLE or i in keys or i == len(lls) - 1: samp_idx.append(i); acc = 0
    ids = [nearest(lls[i]) for i in samp_idx]
    path_ids = [ids[0]]; anchor_geo = {}
    for j in range(len(ids) - 1):
        a, b = ids[j], ids[j + 1]
        ref = [lls[i] for i in range(samp_idx[j], samp_idx[j + 1] + 1)]
        seg = sp(a, b, ref) if a != b else [a]
        path_ids += seg[1:]
        if samp_idx[j + 1] in keys: anchor_geo[samp_idx[j + 1]] = len(path_ids) - 1
    # remove immediate back-and-forth spurs (A,B,A) except at the turnaround
    tk = next((i for i, n in keys.items() if n == "반환점"), None)
    if tk is None: path_ids, anchor_geo = despur(path_ids, anchor_geo)
    else:  # out-and-back: clean each leg separately so the shared trail is kept twice
        cut = anchor_geo[tk]
        a1, m1 = despur(path_ids[:cut + 1], {k: v for k, v in anchor_geo.items() if v <= cut})
        a2, m2 = despur(path_ids[cut:], {k: v - cut for k, v in anchor_geo.items() if v >= cut})
        path_ids = a1 + a2[1:]; anchor_geo = {**m1, **{k: v + len(a1) - 1 for k, v in m2.items()}}
    pts = [nodes[i] for i in path_ids]
    cum = [0.0]
    for a, b in zip(pts, pts[1:]): cum.append(cum[-1] + hav(a, b))
    Lg = cum[-1]; Lp = along_px(px, len(px) - 1)
    anchors = [[0.0, 0.0]] + [[round(cum[anchor_geo[i]], 1), round(along_px(px, i), 1)] for i in sorted(anchor_geo)] + [[round(Lg, 1), round(Lp, 1)]]
    # simplify for size, keep anchor positions by re-snapping geo metres later (simplification shortens a bit)
    simp = simplify(pts)
    Ls = length(simp); scale = Ls / Lg
    anchors = [[round(g * scale, 1), p] for g, p in anchors]
    gl = lambda nm: next((round(along_px(px, i) / Lp, 4) for i, n in keys.items() if n == nm), None)
    c = {"name": NAMES[key], "km": OLD[key]["km"], "steps": STEPS[key], "measuredKm": round(Ls / 1000, 3),
         "source": f"공식 코스 지도(ref/course-{key}.jpg) 선을 따라 그린 뒤 OSM 보행로에 맞춤",
         "img": {"src": f"img/course-{key}.jpg", "w": T[key]["size"][0], "h": T[key]["size"][1], "px": [[round(x), round(y)] for x, y in px]},
         "anchors": anchors, "turn": None, "path": [[round(p[0], 6), round(p[1], 6)] for p in simp]}
    if key == "run":
        ti = next(i for i, n in keys.items() if n == "반환점"); c["img"]["turnPx"] = [round(px[ti][0]), round(px[ti][1])]; c["turn"] = [round(v, 6) for v in nodes[path_ids[anchor_geo[ti]]]]
    out[key] = c
    print(f"{key}: OSM-matched {Ls/1000:.3f} km (official {c['km']} km, {100*(Ls/1000/c['km']-1):+.1f}%), georef line {length(lls)/1000:.3f} km, "
          f"{len(simp)} pts; anchors {[(keys.get(i), a) for i, a in zip([0] + sorted(anchor_geo) + [None], anchors)]}", file=sys.stderr)
if "--dry" not in sys.argv:
    js = "// AUTO-GENERATED by tools/build_official_geo.py from the OFFICIAL course maps (ref/course-*.jpg).\n"
    js += "// img.px = route traced on the official image (pixels); path = same route matched to OSM walkways for GPS (© OpenStreetMap contributors, ODbL).\n"
    js += "window.ONCORUN_COURSES = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n"
    open("courses.js", "w", encoding="utf-8").write(js)
json.dump({k: v["path"] for k, v in out.items()}, open("/workspace/qa-oncorun/map/geo-paths.json", "w"))
