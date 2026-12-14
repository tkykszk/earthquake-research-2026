#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Speed bands of long migration series: number of series and number of bundles, against the surrogates.

  python scripts/analysis/speed_band_bundles.py <folder with line_null_each_*.json> <ring_rawd json> [--out result.json]

Standard library only. This script was written in December 2026 from the code used for abstract v0.5.0
(the number "54 bundles against a surrogate mean of 35.7"). The mainshocks used by the series are counted by list_series.cjs.

長い移動系列（本震 5 件以上）を速さの 9 区間に分け、区間ごとに次を数える。
  系列の数    ：実際と、発生時刻を入れ替えた代替データ
  束の数      ：重なった系列を 1 つの束にまとめた後の数。束ね方：速さの向きが同じで速さの比が 1.15 以内、
                期間の重なりが短い方の期間の半分以上、重なっている期間の両端で位置の差が 500 km 以内。
                本震の数が多い順（同じなら線の確率が小さい順）に見て、すでにある束の代表と重なれば、その束に入れる
近似：系列は「最初の本震の位置と時刻を通り、速さ V の直線」として扱う。実際のデータと代替データに、同じ近似を使う。
p は片側。束の大域 p は、9 区間のうち最小の p を、代替データの 1 通りごとの最小の p と比べる（最小 p 値の方法）。
系列の数の大域 p は long_line_angle.py が出す（このスクリプトは出さない）。
"""
from __future__ import print_function

import bisect
import glob
import io
import json
import os
import sys

EDGES = [150, 200, 270, 330, 400, 500, 600, 700, 850, 1000]
MIN_MAINSHOCKS = 5


def main():
    folder, ring_path = sys.argv[1], sys.argv[2]
    out_path = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else None
    ring = json.load(io.open(ring_path, encoding="utf-8"))
    rk = ring["ring_km"]
    mains = [e for e in ring["events"] if e["mag"] >= 7.5 and e["cls"] == 1]

    def circ(d):
        return (d + rk / 2.0) % rk - rk / 2.0

    def bundles(S):
        reps = []
        for r in sorted(S, key=lambda r: (-r[2], -r[1])):
            V, _, n, W, xs, xe, ts, te = r[:8]
            hit = False
            for q in reps:
                Vq, xq, tq, teq = q[0], q[4], q[6], q[7]
                if V * Vq <= 0 or max(abs(V / Vq), abs(Vq / V)) > 1.15:
                    continue
                lo, hi = max(ts, tq), min(te, teq)
                if hi - lo < 0.5 * min(te - ts, teq - tq):
                    continue
                if (abs(circ((xs + V * (lo - ts)) - (xq + Vq * (lo - tq)))) <= 500 and
                        abs(circ((xs + V * (hi - ts)) - (xq + Vq * (hi - tq)))) <= 500):
                    hit = True
                    break
            if not hit:
                reps.append(r)
        return len(reps)

    def stat(L):
        out = []
        for a, b in zip(EDGES[:-1], EDGES[1:]):
            S = [r for r in L if a <= abs(r[0]) < b and r[2] >= MIN_MAINSHOCKS]
            out.append((len(S), bundles(S)))
        return out

    obs_L, obs, nul = None, None, []
    for f in sorted(glob.glob(os.path.join(folder, "line_null_each_*.json"))):
        j = json.load(io.open(f, encoding="utf-8"))
        obs_L = j["obs"]["L"]
        obs = stat(obs_L)
        nul.extend(stat(x["L"]) for x in j["nul"])
    N = len(nul)
    res = {"surrogates": N, "mainshocks_M75": len(mains), "bands": []}
    pmin_obs = {0: 1.0, 1: 1.0}
    ranks = {}
    for k, (a, b) in enumerate(zip(EDGES[:-1], EDGES[1:])):
        row = {"speed_km_per_year": [a, b]}
        for w, name in ((0, "series"), (1, "bundles")):
            c = sorted(x[k][w] for x in nul)
            o = obs[k][w]
            mean = sum(c) / float(N)
            sd = (sum((v - mean) ** 2 for v in c) / float(N)) ** 0.5
            p = (1 + N - bisect.bisect_left(c, o)) / (N + 1.0)
            row[name] = {"observed": o, "surrogate_mean": round(mean, 2), "z": round((o - mean) / sd, 2) if sd > 0 else None,
                         "p_local": round(p, 4), "surrogate_max": c[-1]}
            pmin_obs[w] = min(pmin_obs[w], p)
            ranks[(k, w)] = c
        res["bands"].append(row)
    for w, name in ((1, "bundles"),):
        worse = 0
        for x in nul:
            pm = min((1 + N - bisect.bisect_left(ranks[(k, w)], x[k][w])) / (N + 1.0) for k in range(len(EDGES) - 1))
            worse += pm <= pmin_obs[w] + 1e-12
        res["p_global_" + name] = round((1 + worse) / (N + 1.0), 4)
        tot_o = sum(o[w] for o in obs)
        tot = [sum(b[w] for b in x) for x in nul]
        res["total_" + name] = {"observed": tot_o, "surrogate_mean": round(sum(tot) / float(N), 1),
                                "p": round((1 + sum(1 for v in tot if v >= tot_o)) / (N + 1.0), 4)}
    print("surrogates %d, M7.5+ mainshocks %d" % (N, len(mains)))
    print("speed km/yr | series obs/mean (z, p) | bundles obs/mean (z, p)")
    for row in res["bands"]:
        s, b = row["series"], row["bundles"]
        print("%4d-%-4d | %3d/%5.1f (%+.1f, %.4f) | %3d/%5.1f (%+.1f, %.4f)" % (
            row["speed_km_per_year"][0], row["speed_km_per_year"][1], s["observed"], s["surrogate_mean"], s["z"], s["p_local"],
            b["observed"], b["surrogate_mean"], b["z"], b["p_local"]))
    print("bundles: global p %.4f; total %d / %.1f (p %.4f)" % (
        res["p_global_bundles"], res["total_bundles"]["observed"], res["total_bundles"]["surrogate_mean"], res["total_bundles"]["p"]))
    if out_path:
        with io.open(out_path, "w", encoding="utf-8") as f:
            f.write(json.dumps(res, ensure_ascii=False, indent=1) + u"\n")


if __name__ == "__main__":
    main()
