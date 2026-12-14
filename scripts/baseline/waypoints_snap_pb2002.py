#!/usr/bin/env python
"""基準線（プレート境界基準線）の 93 点を、PB2002（Bird 2003）のプレート境界の上に移す

移し方：
  1. 沈み込み帯（PB2002 の STEPCLASS = SUB）の上で一番近い点が --max-km 以内なら、そこへ移す
  2. なければ、どの種類でも一番近い境界の点が --max-km 以内なら、そこへ移す（トランスフォーム断層など）
  3. どちらもなければ動かさない（つなぎの点）
  --fix で、点ごとに使う境界（PLATEBOUND）を名前で決められる（吸い寄せられ方がおかしい点を直すため）
  ADD の点を足す（相模トラフは房総半島の南を回るので、相模と房総の間に 1 点。ユーザーの指摘、2026-10-26）
点の名前・順番・プレートの組は変えない（足した点を除く）。
2026-10-26 の v3：--max-km 260 --fix Taiwan=ON-PS Sagami=OK-PS Yakutat=NA-PA BC=NA-PA（§42 に理由）

usage: python -I scripts/waypoints_snap_pb2002.py data/reference/PB2002_steps.json \
         --out data/baseline/ring_of_fire_waypoints_v3.json [--max-km 300] [--fix NAME=BOUND ...] [--keep NAME ...]
"""
import argparse
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
V2 = ROOT / "data" / "baseline" / "ring_of_fire_waypoints_v2.json"


def waypoints_v2():
    """旧版 v2 の点（name, lat, lon, 沈み込む側, 上側）"""
    return [(w["name"], w["lat"], w["lon"], w["p_under"], w["p_over"]) for w in json.loads(V2.read_text())]


# 足す点：(名前, この点の後ろに入れる, 近くの目安の緯度, 経度, 使う境界, 沈み込む側, 上側)
ADD = [("Sagami-E", "Sagami", 34.5, 140.9, "OK-PS", "PH", "ON")]


def hv(a, b, c, d):
    r = math.pi / 180
    x = math.sin((c - a) * r / 2) ** 2 + math.cos(a * r) * math.cos(c * r) * math.sin((d - b) * r / 2) ** 2
    return 12742 * math.asin(math.sqrt(min(1.0, x)))


def foot(la, lo, la1, lo1, la2, lo2):
    """(la, lo) から線分に下ろした点（その場所の平面で）と距離"""
    k = math.cos(math.radians(la))
    f = lambda x: ((x - lo + 540) % 360) - 180
    if abs(f(lo1)) > 60 or abs(f(lo2)) > 60:   # 経度が 60° 以上離れた線分は遠い（地球の反対側を近くと取り違えないため）
        return float("inf"), la1, lo1
    ax, ay, bx, by = f(lo1) * k, la1 - la, f(lo2) * k, la2 - la
    dx, dy = bx - ax, by - ay
    l2 = dx * dx + dy * dy
    u = 0.0 if l2 == 0 else max(0.0, min(1.0, -(ax * dx + ay * dy) / l2))
    pla, plo = la + ay + u * dy, lo + (ax + u * dx) / k
    plo = ((plo + 180) % 360) - 180
    return hv(la, lo, pla, plo), pla, plo


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("steps", type=Path)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--max-km", type=float, default=300.0)
    ap.add_argument("--fix", nargs="*", default=[], help="NAME=PLATEBOUND（その境界の上で一番近い点へ移す）")
    ap.add_argument("--keep", nargs="*", default=[], help="動かさない点の名前")
    a = ap.parse_args()
    fix = dict(x.split("=", 1) for x in a.fix)
    steps = []
    for f in json.loads(a.steps.read_text())["features"]:
        p, cs = f["properties"], f["geometry"]["coordinates"]
        steps.append((p["STEPCLASS"], p["PLATEBOUND"], cs[0][1], cs[0][0], cs[-1][1], cs[-1][0]))
    wps = []
    for w in waypoints_v2():
        wps.append(w)
        for nm, after, la0, lo0, bound, pu, po in ADD:
            if w[0] == after:
                wps.append((nm, la0, lo0, pu, po))
                fix.setdefault(nm, bound)
    added = {x[0] for x in ADD}
    out = []
    for name, la, lo, pu, po in wps:
        rec = {"name": name, "lat": la, "lon": lo, "p_under": pu, "p_over": po, "v2_lat": la, "v2_lon": lo,
               "rule": "keep", "added": name in added, "stepclass": None, "boundary": None, "move_km": 0.0}
        if name not in a.keep:
            near = [s for s in steps if abs(s[2] - la) < 6 and abs(((s[3] - lo + 540) % 360) - 180) < 12 / max(0.2, math.cos(math.radians(la)))]
            def best(cands):
                r = [(foot(la, lo, s[2], s[3], s[4], s[5]), s) for s in cands]
                return min(r, key=lambda z: z[0][0]) if r else None
            if name in fix:
                b, rule = best([s for s in steps if s[1] == fix[name]]), "fix"
            else:
                b, rule = best([s for s in near if s[0] == "SUB"]), "sub"
                if not b or b[0][0] > a.max_km:
                    b, rule = best(near), "any"
            if b and (rule == "fix" or b[0][0] <= a.max_km):
                (d, pla, plo), s = b
                rec.update(lat=round(pla, 3), lon=round(plo, 3), rule=rule, stepclass=s[0], boundary=s[1], move_km=round(d, 1))
        out.append(rec)
    # 累積の長さ（隣どうしの大圏距離の和。rebuild_ring_of_fire_parquet_v2.build_waypoints と同じ）
    cum = 0.0
    for i, r in enumerate(out):
        if i:
            cum += hv(out[i - 1]["lat"], out[i - 1]["lon"], r["lat"], r["lon"])
        r["km"] = round(cum, 1)
    a.out.write_text(json.dumps(out, ensure_ascii=False, indent=1))
    for r in out:
        print(f'{r["name"]:<14} {r["v2_lat"]:>7.2f} {r["v2_lon"]:>8.2f} → {r["lat"]:>7.2f} {r["lon"]:>8.2f}  '
              f'{r["move_km"]:>6.1f} km  {r["rule"]:<4} {r["stepclass"] or "":<4} {r["boundary"] or ""}')
    print(f"1 周 {out[-1]['km']:.1f} km（v2 は 45,487.6 km）", file=sys.stderr)


if __name__ == "__main__":
    main()
