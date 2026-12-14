# -*- coding: utf-8 -*-
# 長い線の角度（速さ）の分布を、発生時刻を全部の期間で入れ替えたデータと比べる（作業記録 §103）
#   L の 1 行：[V, −log10 p, 地震の数, …]
# usage: python long_line_angle.py <結果のフォルダ> [--nmin 5] [--fold 0]
import glob, json, sys
import numpy as np

D = sys.argv[1]
arg = lambda k, d: sys.argv[sys.argv.index("--" + k) + 1] if "--" + k in sys.argv else d
NMIN, FOLD = int(arg("nmin", 5)), int(arg("fold", 0))
VE = np.array([float(v) for v in arg("bins", "100,150,200,270,400,500,700,1000,1500,2000,3000").split(",")]); NV = len(VE) - 1
obs, nul = None, []
for f in sorted(glob.glob(D + "/line_null_each_*.json")):
    j = json.load(open(f)); obs = j["obs"]["L"]; nul += [x["L"] for x in j["nul"]]
B = len(nul)


def hist(L):
    v = np.array([r[0] for r in L if r[2] >= NMIN], float)
    a = np.abs(v); ok = (a >= VE[0]) & (a < VE[-1])
    k = np.clip(np.searchsorted(VE, a[ok], side="right") - 1, 0, NV - 1)
    h = np.zeros(NV if FOLD else 2 * NV)
    np.add.at(h, k if FOLD else np.where(v[ok] < 0, NV - 1 - k, NV + k), 1)
    return h


H = np.array([hist(obs)] + [hist(L) for L in nul])
mu, sd = H[1:].mean(axis=0), H[1:].std(axis=0); sd = np.where(sd > 0, sd, 1.0)
Z = (H - mu) / sd; chi = (Z ** 2).sum(axis=1)
p = lambda v: round((1 + int((v[1:] >= v[0] - 1e-12).sum())) / (1 + B), 4)
PL, PU = np.empty_like(H), np.empty_like(H)
for i in range(H.shape[1]):
    s = np.sort(H[:, i]); PL[:, i] = np.searchsorted(s, H[:, i] + 1e-9, side="right") / (1 + B); PU[:, i] = (len(s) - np.searchsorted(s, H[:, i] - 1e-9, side="left")) / (1 + B)
mlo, mup = PL.min(axis=1), PU.min(axis=1)
pc = lambda v: round(float((v <= v[0] + 1e-12).sum() / (1 + B)), 4)
lab = (lambda b: "%d〜%d" % (VE[b], VE[b + 1])) if FOLD else (lambda b: ("−%d〜−%d" % (VE[NV - b], VE[NV - 1 - b])) if b < NV else ("+%d〜+%d" % (VE[b - NV], VE[b - NV + 1])))
tot = H.sum(axis=1)
# 形だけの検定（§104 の確かめ）：区間ごとの割合で Σz² を計算する（本数の多さを除く）
F = H / np.maximum(tot[:, None], 1)
fm, fs = F[1:].mean(axis=0), F[1:].std(axis=0); fs = np.where(fs > 0, fs, 1.0)
chiF = (((F - fm) / fs) ** 2).sum(axis=1)
out = dict(nmin=NMIN, fold=FOLD, B=B, n=int(tot[0]), n_null=round(float(tot[1:].mean()), 1), p_n=p(tot), chi2=round(float(chi[0]), 1), chi2_null=round(float(chi[1:].mean()), 1), p_chi2=p(chi), chi2_shape=round(float(chiF[0]), 1), p_shape=p(chiF),
           p_low_corrected=pc(mlo), p_high_corrected=pc(mup),
           bins=[dict(v=lab(b), obs=int(H[0, b]), mean=round(float(mu[b]), 1), z=round(float(Z[0, b]), 2), p_low=round(float(PL[0, b]), 4), p_high=round(float(PU[0, b]), 4)) for b in range(H.shape[1])])
print(f"[地震 {NMIN} 件以上の線{'・向きを合わせる' if FOLD else ''}] 実際 {out['n']} 本、入れ替えの平均 {out['n_null']} 本（本数の p = {out['p_n']}）")
print(f"  角度の分布のずれ Σz² = {out['chi2']}（入れ替えの平均 {out['chi2_null']}）、p = {out['p_chi2']}")
print(f"  形だけ（区間ごとの割合）のずれ Σz² = {chiF[0]:.1f}（入れ替えの平均 {chiF[1:].mean():.1f}）、p = {p(chiF)}")
print(f"  いちばん多い側の補正後 p = {out['p_high_corrected']}、いちばん少ない側の補正後 p = {out['p_low_corrected']}")
print("  多い角度（その区間だけの p ≤ 0.05）：" + ("、".join(f"{b['v']}（{b['obs']} 対 {b['mean']}、p {b['p_high']}）" for b in out["bins"] if b["p_high"] <= 0.05) or "なし"))
print("  少ない角度（その区間だけの p ≤ 0.05）：" + ("、".join(f"{b['v']}（{b['obs']} 対 {b['mean']}、p {b['p_low']}）" for b in out["bins"] if b["p_low"] <= 0.05) or "なし"))
print("  全部の区間（実際/入れ替えの平均）：" + " ".join(f"{b['v']}:{b['obs']}/{b['mean']}" for b in out["bins"]))
json.dump(out, open(arg("out", D + f"/long_angle_n{NMIN}{'_fold' if FOLD else ''}.json"), "w"), ensure_ascii=False, indent=1)
