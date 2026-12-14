#!/usr/bin/env python
"""基準線（プレート境界基準線）の 93 点と、PB2002（Bird 2003）のプレート境界との距離を測る

同じプレートの組の境界までの距離と、どの境界でも一番近いものまでの距離を出す。
usage: python -I scripts/waypoint_pb2002_check.py data/reference/PB2002_boundaries.json out.json
"""
import json, math, re, sys
V2 = __import__("pathlib").Path(__file__).resolve().parents[1] / "data" / "baseline" / "ring_of_fire_waypoints_v2.json"
WP = [(w["name"], w["lat"], w["lon"], w["p_under"], w["p_over"]) for w in json.load(open(V2))]
pb = json.load(open(sys.argv[1]))
def hv(a, b, c, d):
    r = math.pi / 180; x = math.sin((c - a) * r / 2) ** 2 + math.cos(a * r) * math.cos(c * r) * math.sin((d - b) * r / 2) ** 2
    return 12742 * math.asin(math.sqrt(min(1, x)))
segs = []
for f in pb["features"]:
    nm = f["properties"]["Name"]; pair = set(re.split(r"[\\/-]", nm))
    cs = f["geometry"]["coordinates"]
    for (lo1, la1), (lo2, la2) in zip(cs, cs[1:]):
        segs.append((pair, nm, la1, lo1, la2, lo2))
def dist_seg(la, lo, s):
    _, _, la1, lo1, la2, lo2 = s
    # 局所の平面で線分に下ろす
    k = math.cos(math.radians(la)); f = lambda x: ((x - lo + 540) % 360) - 180
    if abs(f(lo1)) > 60 or abs(f(lo2)) > 60:   # 経度が 60° 以上離れた線分は遠い（地球の反対側を近くと取り違えないため）
        return float("inf"), (la1, lo1)
    ax, ay, bx, by = f(lo1) * k, la1 - la, f(lo2) * k, la2 - la
    dx, dy = bx - ax, by - ay; l2 = dx * dx + dy * dy
    u = 0 if l2 == 0 else max(0, min(1, -(ax * dx + ay * dy) / l2))
    px, py = ax + u * dx, ay + u * dy
    return hv(la, lo, la + py, lo + px / k if k else lo), (la + py, ((lo + px / k + 180) % 360) - 180)
out = []
for name, la, lo, pu, po in WP:
    best = min(((dist_seg(la, lo, s), s) for s in segs if abs(s[2] - la) < 20), key=lambda z: z[0][0])
    pm = [(dist_seg(la, lo, s), s) for s in segs if {pu, po} <= s[0] and abs(s[2] - la) < 25]
    bp = min(pm, key=lambda z: z[0][0]) if pm else None
    out.append(dict(name=name, lat=la, lon=lo, pair=f"{pu}-{po}", any_km=round(best[0][0]), any_name=best[1][1],
                    pair_km=round(bp[0][0]) if bp else None, pair_pt=[round(bp[0][1][0], 2), round(bp[0][1][1], 2)] if bp else None))
json.dump(out, open(sys.argv[2], "w"), ensure_ascii=False, indent=0)
for o in out: print(f'{o["name"]:<14}{o["lat"]:>7}{o["lon"]:>8}  {o["pair"]:<6} 同じ組 {o["pair_km"]!s:>5} km  一番近い境界 {o["any_km"]:>5} km ({o["any_name"]})')
