#!/usr/bin/env python
"""作業記録 50 節：推定区間（k 0）と帯座標増減反転区間（k 1）の対象地震を、
最新の系列本震に対して余震にならなかった理由で分け、重ねずに数え、2 つの区間が離れた後だけで比べる。

  python rev_reason.py <ring_rawd.json> <dump_n8_r2.0.json> [...]

入力の dump は backtest_band3.cjs --control 1 --ctldump で書いたもの。
距離 d は、震央どうしの大円距離から、最新の系列本震の破壊域の長さの半分を引いた値（0 未満は 0）。形からの距離の近似。
"""
import json
import math
import random
import sys

A, AL, D0, BE, Q, P = 661.5, 0.21, 37.3, 0.35, 3.30, 1.11
W = 400.0


def after_days(d, m, scale=1.0, cap=730.0):
    v = (A * 10 ** (AL * (m - 7)) * (1 + d / (D0 * 10 ** (BE * (m - 7)))) ** (-Q)) ** (1 / P) * scale
    return v if cap is None else min(cap, v)


def gc_km(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a["lat"], a["lon"], b["lat"], b["lon"]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371.0 * math.asin(min(1.0, math.sqrt(h)))


def reason(e, f, scale=1.0, cap=730.0, dmax=500.0, zmax=70.0):
    """対象地震 e が、最新の系列本震 f の余震にならない理由。None は、この条件なら余震になる"""
    if e["mag"] >= f["mag"]:
        return "M"
    if zmax is not None and e.get("dep") is not None and f.get("dep") is not None and abs(e["dep"] - f["dep"]) > zmax:
        return "depth"
    d = max(0.0, gc_km(e, f) - (f.get("rlo", 0) + f.get("rhi", 0)) / 2)
    if dmax is not None and d > dmax:
        return "dist"
    days = (e["t"] - f["t"]) * 365.25
    if days > after_days(d, f["mag"], scale, cap):
        return "time"
    return None


def main():
    ring = json.load(open(sys.argv[1]))
    by = {e["id"]: e for e in ring["events"]}
    for path in sys.argv[2:]:
        D = json.load(open(path))
        rows = D["rows"]
        print(f"\n===== {path}  系列 {D['nmin']} 件以上・観測期待比 {D['rhi']} 以上  週の記録 {len(rows)}")
        names = ["推定区間", "帯座標増減反転区間"]

        def tot(sel, drop=lambda e, f: False):
            o = [0, 0]; x = [0.0, 0.0]; n = [0, 0]; uniq = [set(), set()]; pair = [set(), set()]
            for r in rows:
                k, t0, fid, V, step, lo, hi, ex, hit = r[:9]
                f = by[fid]
                if not sel(r, f):
                    continue
                n[k] += 1; x[k] += ex
                for i in hit:
                    if drop(by[i], f):
                        continue
                    o[k] += 1; uniq[k].add(i); pair[k].add((fid, i))
            return o, x, n, uniq, pair

        def show(label, sel, drop=lambda e, f: False):
            o, x, n, uniq, pair = tot(sel, drop)
            s = "  ".join(f"{names[k]} {o[k]}/{x[k]:.2f} ({o[k] / x[k] if x[k] else float('nan'):.2f}倍, 週 {n[k]}, 重ねず {len(uniq[k])} 件, 本震ごと {len(pair[k])})" for k in (0, 1))
            rr = (o[0] / x[0]) / (o[1] / x[1]) if x[0] and x[1] and o[1] else float("nan")
            print(f"{label:<34} {s}  比 {rr:.2f}")

        allsel = lambda r, f: True
        show("全部（49 節と同じはず）", allsel)
        fronts = sorted({r[2] for r in rows})
        print("最新の系列本震の数", len(fronts))

        # 1. 理由の数え分け（最新の系列本震と対象地震の組ごとに 1 回）
        for k in (0, 1):
            cnt = {}; seen = set(); det = []
            for r in rows:
                if r[0] != k:
                    continue
                f = by[r[2]]
                for i in r[8]:
                    if (r[2], i) in seen:
                        continue
                    seen.add((r[2], i)); e = by[i]
                    why = reason(e, f) or "余震になるはず"
                    cnt[why] = cnt.get(why, 0) + 1
                    d = max(0.0, gc_km(e, f) - (f.get("rlo", 0) + f.get("rhi", 0)) / 2)
                    det.append((why, round((e["t"] - f["t"]) * 365.25), round(d), e["mag"], f["mag"], e.get("dep"), f.get("dep"), e["date"], f["date"]))
            print(f"理由 {names[k]}: {cnt}  組 {len(seen)}")
            if D["nmin"] == 8:
                for x in sorted(det, key=lambda v: v[1]):
                    print("    ", x)

        # 3. 2 つの区間が離れた後、経過年数の層
        def sep(r, f):
            el = r[1] - f["t"]
            return abs(r[3]) * el >= W * max(1.0, el / r[4])
        show("離れた後だけ", sep)
        show("重なっている間だけ", lambda r, f: not sep(r, f))
        for a, b in ((0, 2), (2, 5), (5, 12.01)):
            show(f"経過 {a}〜{b:.0f} 年", lambda r, f, a=a, b=b: a <= r[1] - f["t"] < b)

        # 4. 最新の系列本震を単位にしたブートストラップ
        def boot(sel, B=2000, seed=1):
            per = {}
            for r in rows:
                f = by[r[2]]
                if not sel(r, f):
                    continue
                q = per.setdefault(r[2], [0, 0.0, 0, 0.0])
                q[2 * r[0]] += len(r[8]); q[2 * r[0] + 1] += r[7]
            ids = list(per); rnd = random.Random(seed); out = []
            for _ in range(B):
                s = [0, 0.0, 0, 0.0]
                for _ in ids:
                    q = per[rnd.choice(ids)]
                    for j in range(4):
                        s[j] += q[j]
                if s[1] > 0 and s[3] > 0 and s[2] > 0:
                    out.append((s[0] / s[1]) / (s[2] / s[3]))
            out.sort()
            return len(ids), out[int(0.025 * len(out))], out[len(out) // 2], out[int(0.975 * len(out)) - 1], len(out)
        for lab, sel in (("全部", allsel), ("離れた後だけ", sep)):
            n, lo, md, hi, m = boot(sel)
            print(f"ブートストラップ {lab}: 本震 {n} 件、倍率の比の 95% 区間 {lo:.2f}〜{hi:.2f}（中央 {md:.2f}、有効 {m} 回）")

        # 5. 余震とする範囲を変える（期待数は変えない）
        for lab, kw in (("今の条件", {}), ("日数 2 倍", dict(scale=2)), ("日数 5 倍", dict(scale=5)), ("日数 5 倍・上限なし", dict(scale=5, cap=None)),
                        ("日数の上限なし", dict(cap=None)), ("距離 1,000 km", dict(dmax=1000)), ("距離の上限なし", dict(dmax=None)),
                        ("深さ 150 km", dict(zmax=150)), ("深さの制限なし", dict(zmax=None)),
                        ("日数 5 倍・上限なし・距離なし・深さなし", dict(scale=5, cap=None, dmax=None, zmax=None))):
            show("外す：" + lab, allsel, lambda e, f, kw=kw: reason(e, f, **kw) is None)

        # 5b. 窓外近傍地震の候補：最新の系列本震から一定の距離・一定の年数以内の対象地震を外す（式を使わない固定の窓）
        def near(e, f, km, yr):
            d = max(0.0, gc_km(e, f) - (f.get("rlo", 0) + f.get("rhi", 0)) / 2)
            return d <= km and (e["t"] - f["t"]) <= yr
        for km in (300, 500, 1000):
            for yr in (2, 5, 12):
                show(f"外す：{km} km 以内・{yr} 年以内", allsel, lambda e, f, km=km, yr=yr: near(e, f, km, yr))


if __name__ == "__main__":
    main()
