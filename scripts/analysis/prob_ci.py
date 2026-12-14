#!/usr/bin/env python
"""作業記録 section 46: 95% intervals of the next-week probability inside the estimation intervals (cluster bootstrap).

  python scripts/analysis/prob_ci.py <f37_a5_w_ctl_input.npz> <f37_a5_nser.npy> <out folder>
"""
import json, math, os, sys
import numpy as np

SRC, NSER, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(OUT, exist_ok=True)
Z = np.load(SRC)
y, mu0, t0, sub_c, RK, B = Z["y"], Z["mu0"], Z["t0"], Z["sub_c"], float(Z["ring_km"]), Z["bands"]
nser = np.load(NSER).astype(int)
circ = lambda d: (d + RK / 2) % RK - RK / 2
ti = B[:, 0].astype(int); R = np.exp(B[:, 9]); front = B[:, 8].astype(int); yr = np.floor(t0[ti] + 1e-6).astype(int)
inb = np.abs(circ(sub_c[None, :] - ((B[:, 6] + B[:, 7]) / 2)[:, None])) <= ((B[:, 7] - B[:, 6]) / 2)[:, None]
hit = ((inb * y[ti]).sum(axis=1) > 0).astype(float); p0 = 1 - np.exp(-(inb * mu0[ti]).sum(axis=1))
rng = np.random.default_rng(46)
NB = 10000


def beta_q(q, a, b):     # quantile of Beta(a, b) by bisection on the regularised incomplete beta (numerical integration)
    xs = np.linspace(0, 1, 200001)[1:-1]; pdf = np.exp((a - 1) * np.log(xs) + (b - 1) * np.log1p(-xs)); cdf = np.cumsum(pdf); cdf /= cdf[-1]
    return float(xs[np.searchsorted(cdf, q)])


def boot(lab, h, b0):
    ids, inv = np.unique(lab, return_inverse=True); K = len(ids)
    H = np.bincount(inv, weights=h, minlength=K); N = np.bincount(inv, minlength=K).astype(float); P = np.bincount(inv, weights=b0, minlength=K)
    pick = rng.integers(0, K, size=(NB, K))
    ph = H[pick].sum(axis=1) / N[pick].sum(axis=1); pb = P[pick].sum(axis=1) / N[pick].sum(axis=1)
    q = lambda v: [round(float(x), 5) for x in np.percentile(v, [2.5, 97.5])]
    return dict(clusters=int(K), p=q(ph), p0=q(pb), ratio=[round(float(x), 2) for x in np.percentile(ph / pb, [2.5, 97.5])], share_zero=round(float((ph == 0).mean()), 4))


out = []
for n in (5, 6, 7, 8):
    for r in (1.5, 2.0, 2.5, 3.0):
        s = (nser >= n) & (R >= r); N = int(s.sum()); k = int(hit[s].sum())
        cp = [round(beta_q(0.025, k, N - k + 1), 5) if k > 0 else 0.0, round(beta_q(0.975, k + 1, N - k), 5)]
        d = dict(nmin=n, rmin=r, interval_weeks=N, with_event=k, p=round(k / N, 5), p0=round(float(p0[s].mean()), 5), ratio=round(k / N / float(p0[s].mean()), 2),
                 binom=cp, by_mainshock=boot(front[s], hit[s], p0[s]), by_year=boot(yr[s], hit[s], p0[s]))
        out.append(d)
        print(n, r, "| N", N, "k", k, "p", d["p"], "p0", d["p0"], "比", d["ratio"], "| 二項", cp, "| 本震", d["by_mainshock"], "| 年", d["by_year"])
json.dump(out, open(os.path.join(OUT, "summary.json"), "w"), ensure_ascii=False, indent=1)
