#!/usr/bin/env python
"""作業記録 section 41: inside the extension bands, the probability of an M6.9+ earthquake in the next week.

  python scripts/analysis/prob_week.py <f37_a5_w_ctl_input.npz> <f37_a5_nser.npy> <out folder>
"""
import json, math, os, sys
import numpy as np

SRC, NSER, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
TGT = sys.argv[4] if len(sys.argv) > 4 else "m69"   # m69 (section 41) or m60 (section 41.1)
os.makedirs(OUT, exist_ok=True)
Z = np.load(SRC)
y, mu0, t0, sub_c, RK, B = Z["y" if TGT == "m69" else "y60"], Z["mu0" if TGT == "m69" else "m60"], Z["t0"], Z["sub_c"], float(Z["ring_km"]), Z["bands"]
nser = np.load(NSER).astype(int)
T, NS = y.shape
circ = lambda d: (d + RK / 2) % RK - RK / 2
yr = np.floor(t0 + 1e-6).astype(int)
ti_all = B[:, 0].astype(int); R = np.exp(B[:, 9])
inb_all = np.abs(circ(sub_c[None, :] - ((B[:, 6] + B[:, 7]) / 2)[:, None])) <= ((B[:, 7] - B[:, 6]) / 2)[:, None]   # bands x cells
nb = (inb_all * y[ti_all]).sum(axis=1); eb = (inb_all * mu0[ti_all]).sum(axis=1)
out = dict(weeks=T, targets=int(y.sum()), baseline_total=round(float(mu0.sum()), 2), cond=[])
for n in (5, 6, 7, 8):
    for r in (1.5, 2.0, 2.5, 3.0):
        sel = (nser >= n) & (R >= r)
        cov = np.zeros((T, NS), dtype=bool)
        np.logical_or.at(cov, ti_all[sel], inb_all[sel])
        has = cov.any(axis=1)
        nw = (cov * y).sum(axis=1); ew = (cov * mu0).sum(axis=1)
        # walk forward: probability of the week from the gain observed before
        ph = np.zeros(T); o = e = 0.0
        for ti in range(T):
            ph[ti] = 1 - math.exp(-ew[ti] * (o + 2) / (e + 2))
            o += nw[ti]; e += ew[ti]
        late = has & (yr >= 2010)
        d = dict(nmin=n, rmin=r, band_weeks=int(sel.sum()), band_weeks_with_event=int((nb[sel] > 0).sum()),
                 p_band_week=round(float((nb[sel] > 0).mean()), 5) if sel.any() else None, p0_band_week=round(float((1 - np.exp(-eb[sel])).mean()), 5) if sel.any() else None,
                 weeks_with_band=int(has.sum()), weeks_with_event=int((nw[has] > 0).sum()), events=int(nw.sum()), expected=round(float(ew.sum()), 2),
                 p_week=round(float((nw[has] > 0).mean()), 5), p0_week=round(float((1 - np.exp(-ew[has])).mean()), 5),
                 tau=round(float(ew.sum() / mu0.sum()), 5), caught=round(float(nw.sum() / y.sum()), 5),
                 wf_predicted_weeks=round(float(ph[has].sum()), 2), wf_p_mean=round(float(ph[has].mean()), 5),
                 wf_from2010=dict(weeks=int(late.sum()), predicted=round(float(ph[late].sum()), 2), observed=int((nw[late] > 0).sum()), p0=round(float((1 - np.exp(-ew[late])).sum()), 2)),
                 first_last_year=[int(yr[has].min()), int(yr[has].max())] if has.any() else None,
                 mean_bands_per_week=round(float(sel.sum() / max(1, has.sum())), 2))
        out["cond"].append(d)
        print(n, r, "| 帯・週", d["band_weeks"], "起きた", d["band_weeks_with_event"], "P", d["p_band_week"], "平常", d["p0_band_week"],
              "| 週", d["weeks_with_band"], "起きた週", d["weeks_with_event"], "件", d["events"], "/", d["expected"], "P", d["p_week"], "平常", d["p0_week"],
              "| tau", d["tau"], "捕", d["caught"], "| 前だけ 推定", d["wf_predicted_weeks"], "| 2010-", d["wf_from2010"], d["first_last_year"], d["mean_bands_per_week"])
json.dump(out, open(os.path.join(OUT, "summary%s.json" % ("" if TGT == "m69" else "_" + TGT)), "w"), ensure_ascii=False, indent=1)
