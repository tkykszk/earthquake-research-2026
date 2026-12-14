# -*- coding: utf-8 -*-
# 前半と後半の速さの頻度の一致の度合いを、同じ件数の完全ランダムの組と比べる（作業記録 §118）
# usage: python speed_halves.py <結果のフォルダ>
import glob, json, sys
import numpy as np
D = sys.argv[1]
obs, nul, nmain = None, [], None
for f in sorted(glob.glob(D + "/halves_*.json")):
    j = json.load(open(f)); obs = j["obs"]; nul += j["nul"]; nmain = j["n_main"]
B = len(nul)
def hist(vs, step):
    E = np.arange(150, 1001, step); v = np.array(vs, float)
    return np.concatenate([np.histogram(-v[v < 0], E)[0][::-1], np.histogram(v[v > 0], E)[0]])
rank = lambda a: np.argsort(np.argsort(a, kind="stable"), kind="stable")
def agree(h1, h2):
    r = np.corrcoef(h1, h2)[0, 1] if h1.std() > 0 and h2.std() > 0 else 0.0
    rs = np.corrcoef(rank(h1), rank(h2))[0, 1]
    top = len(set(np.argsort(-h1, kind="stable")[:10]) & set(np.argsort(-h2, kind="stable")[:10]))
    return r, rs, top
print(f"本震 前半 {nmain[0]} 件・後半 {nmain[1]} 件、ランダムの組 {B}")
res = {}
for kind, name in (("main", "主の条件の線だけ"), ("incl", "主の条件 + 包括の線（画面と同じ）")):
    for step in (10, 50):
        o = agree(hist(obs[kind][0], step), hist(obs[kind][1], step))
        nv = np.array([agree(hist(x[kind][0], step), hist(x[kind][1], step)) for x in nul])
        p = [round(float((1 + (nv[:, i] >= o[i] - 1e-12).sum()) / (1 + B)), 4) for i in range(3)]
        print(f"[{name}・{step} km/年ごと] 線 前半 {len(obs[kind][0])}・後半 {len(obs[kind][1])}（ランダムの平均 {np.mean([len(x[kind][0]) for x in nul]):.0f}・{np.mean([len(x[kind][1]) for x in nul]):.0f}）")
        print(f"   相関 r：実際 {o[0]:.3f}、ランダムの組 {nv[:,0].mean():.3f}（95% は {np.percentile(nv[:,0],95):.3f} まで）、p = {p[0]}")
        print(f"   順位相関：実際 {o[1]:.3f}、ランダム {nv[:,1].mean():.3f}、p = {p[1]}")
        print(f"   上位 10 区間の重なり：実際 {o[2]}、ランダム {nv[:,2].mean():.2f}、p = {p[2]}")
        res[f"{kind}_{step}"] = dict(r=o[0], r_null=float(nv[:, 0].mean()), p_r=p[0], rs=o[1], p_rs=p[1], top=o[2], top_null=float(nv[:, 2].mean()), p_top=p[2])
    h1, h2 = hist(obs[kind][0], 50), hist(obs[kind][1], 50)
    E = np.arange(150, 1001, 50); lab = [f"−{E[i+1]}〜−{E[i]}" for i in range(len(E)-1)][::-1] + [f"+{E[i]}〜+{E[i+1]}" for i in range(len(E)-1)]
    print("   50 km/年ごとの本数（前半／後半）：" + " ".join(f"{l}:{a}/{b}" for l, a, b in zip(lab, h1, h2)))
json.dump(res, open(D + "/speed_halves.json", "w"), ensure_ascii=False, indent=1)
