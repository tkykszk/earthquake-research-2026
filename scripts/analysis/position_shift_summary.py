#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Position-shift Monte Carlo test of the estimated intervals: the real placement against shifted placements.

  python scripts/analysis/position_shift_summary.py <position_shift_trials.json> [--out summary.json]

Standard library only. Written in December 2026; the original aggregation script of abstract v0.5.0 was not kept.
The output was checked against the table recorded when the abstract was written (16 settings: ratio, trials, p).

Each trial moves every estimated interval by one random offset along the baseline (one offset per migration series, kept for
all its weeks), applies the same selection (minimum number of mainshocks, minimum observed/expected activity ratio) at the new
place, and counts the M6.9+ target earthquakes that fall inside. Trial 0 is the real placement.
For each setting "<minimum number of mainshocks>_<minimum activity ratio>" the file holds [targets inside, expected targets]
for the whole period ("all") and three sub-periods.

Statistic of the test: the ratio = targets inside / expected targets. The expected number is the long-term-average number of
targets in the places and weeks covered; shifted placements cover different amounts, so the ratio is compared, not the count.
p (ratio) = (1 + number of trials whose ratio is at least the real ratio) / (1 + number of trials), one-sided.
The comparison by count alone (trials with at least as many targets) is printed next to it; it is not the test of the abstract.

位置シフト・モンテカルロ検定のまとめ。試行 1 回ごとに、推定区間を、移動系列ごとに 1 つのランダムな量だけ基準線に沿ってずらし、
ずらした先で同じ条件（系列の本震の数、帯内地震活動比の下限）を当てはめ、中に入る対象の地震（M6.9 以上）を数える。試行 0 は実際の位置。
比べる量は倍率（中に入った数 ÷ 期待数）。ずらした先では覆う広さが変わるので、件数ではなく倍率で比べる。
件数だけの比べ（実際の件数以上の試行の数）も横に出すが、予稿の検定ではない。
"""
from __future__ import print_function

import io
import json
import sys


def main():
    d = json.load(io.open(sys.argv[1], encoding="utf-8"))
    out_path = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else None
    trials = d["trials"]
    real = trials["0"]
    others = [v for k, v in trials.items() if k != "0"]
    n = len(others)
    res = {"trials": n, "targets_total": d["total"][0], "expected_total": round(d["total"][1], 2), "settings": {}}
    print("trials %d; target earthquakes in the whole region %d" % (n, d["total"][0]))
    print("setting | inside / expected = ratio | share of expected | trial ratio mean, max | trials with ratio >= real, p | trials with count >= real, p")
    keys = sorted((k for k in real if k.endswith("_all")), key=lambda k: (int(k.split("_")[0]), float(k.split("_")[1])))
    for k in keys:
        name = k[:-4]
        o, e = real[k]
        ratio = o / e
        tr = [t[k][0] / t[k][1] if t[k][1] > 0 else 0.0 for t in others]
        ge_ratio = sum(1 for r in tr if r >= ratio)
        ge_count = sum(1 for t in others if t[k][0] >= o)
        p_ratio, p_count = (1.0 + ge_ratio) / (1.0 + n), (1.0 + ge_count) / (1.0 + n)
        res["settings"][name] = {"inside": o, "expected": round(e, 4), "ratio": round(ratio, 3), "share_of_expected": round(e / d["total"][1], 5),
                                 "interval_weeks": real.get(name + "_bandweeks"),
                                 "trial_ratio_mean": round(sum(tr) / n, 3), "trial_ratio_max": round(max(tr), 3),
                                 "trials_with_ratio_at_least": ge_ratio, "p_ratio": round(p_ratio, 5),
                                 "trials_with_count_at_least": ge_count, "p_count": round(p_count, 5)}
        print("%-6s | %3d / %6.2f = %5.2f | %5.2f%% | %.2f, %5.2f | %5d, %.4f | %5d, %.4f" % (
            name, o, e, ratio, 100.0 * e / d["total"][1], sum(tr) / n, max(tr), ge_ratio, p_ratio, ge_count, p_count))
    if out_path:
        with io.open(out_path, "w", encoding="utf-8") as f:
            f.write(json.dumps(res, ensure_ascii=False, indent=1) + u"\n")


if __name__ == "__main__":
    main()
