#!/usr/bin/env python3
"""Affine georeference of the official course images (same base map for walk/run).
Control points: building/label positions on the image (px) <-> OSM coordinates (ref/osm.json names).
The map is a stylised illustration (~0.9 m/px, rotated ~12°, RMS residual ~20 m on campus; the 안산 trail
is drawn shorter than reality), so it is used only for QA overlays and anchor checks, not for distance."""
import math, numpy as np
CP = [("정문", (541, 1640), (37.560452, 126.936806)), ("경영관", (625, 1052), (37.5651, 126.939303)),
      ("언더우드관", (550, 887), (37.566371, 126.93898)), ("대우관", (550, 645), (37.568345, 126.939712)),
      ("윤동주기념관", (440, 1038), (37.565362, 126.937228)), ("연희관", (550, 770), (37.56754, 126.938766)),
      ("전파천문대", (800, 990), (37.565196, 126.941017)), ("스포츠과학관", (365, 1385), (37.56283, 126.935767)),
      ("도서관", (450, 1235), (37.563693, 126.937142)), ("공학원", (415, 1595), (37.560763, 126.936069))]
LAT0, LON0 = 37.5645, 126.9375; K = math.cos(math.radians(LAT0))
def to_m(ll): return ((ll[1] - LON0) * 111320 * K, (ll[0] - LAT0) * 110540)
def to_ll(m): return (LAT0 + m[1] / 110540, LON0 + m[0] / (111320 * K))
P = np.array([[p[0], p[1], 1.0] for _, p, _ in CP]); M = np.array([to_m(g) for *_, g in CP])
A = np.linalg.lstsq(P, M, rcond=None)[0]               # px -> metres
Ainv = np.linalg.inv(np.vstack([A.T, [0, 0, 1]]))       # metres -> px (3x3)
def px_to_ll(p): return to_ll(np.array([p[0], p[1], 1.0]) @ A)
def ll_to_px(ll): m = to_m(ll); v = Ainv @ np.array([m[0], m[1], 1.0]); return (v[0], v[1])
def rms(): return math.sqrt(np.mean(np.sum((P @ A - M) ** 2, 1)))
