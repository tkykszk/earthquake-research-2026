// 接続漏れの点検：人が線に見る並び（M ≥ lineMagMin の本震 3 件・4 件）を、線の探し方とは別のやり方で全部作り、
// どれか 1 本の線（主の条件の線・包括の線）に全部が含まれているかを調べる。画面と Node.js の両方で使う。
//
// 並びの基準（AUDIT_DEFAULTS）は、ユーザーが目で選んだ 11 グループ（inclusive-group.md、2026-11-18）の範囲から決めた：
//   速さ 208〜535 km/年、隣どうしの間隔 最大 9.9 年、歩幅 最大 5,708 km、隣どうしの速さの比 最大 1.84、直線からのずれ 最大 477 km。
// 基準を満たす並びが線に含まれていなければ、「人には線に見えるのに、画面では線になっていない」ことになる（接続漏れ）。
(function (root) {
"use strict";
const AUDIT_DEFAULTS = {
  vMin: 150, vMax: 700,   // 並び全体の速さ |V|（km/年）。11 グループの範囲（208〜535）に、両側の余裕を足した
  gapYr: 10.5,            // 隣どうしの間隔の上限（年）
  minGapYr: 0.5,          // 隣どうしの間隔の下限（年。ほぼ同時の地震の組は、速さが決まらないので並びにしない）
  stepKm: 6000,           // 隣どうしの歩幅の上限（km）
  ratio: 1.85,            // 隣どうしの速さの比の上限（大きい方 ÷ 小さい方）
  resKm: 500,             // 3 件に引いた直線（最小二乗）からのずれの上限（km）
};
// mains：線の探し方に入れた本震（時刻 t 年・位置 x km・id）。chains：線の配列（events に地震）。ringKm：1 周。len：並びの地震の数（3 か 4）
// 返り値：{ n: 基準を満たす並びの数, missed: [{ events, V, res }]（1 本の線に全部は含まれていない並び）, params }
function auditSeqs(mains, chains, ringKm, opt = {}, len = 3) {
  const A = { ...AUDIT_DEFAULTS, ...opt }, L = ringKm, circ = d => ((d + L / 2) % L + L) % L - L / 2;
  const M = mains.filter(e => e.x != null).slice().sort((a, b) => a.t - b.t);
  const sets = chains.map(c => new Set(c.events.map(e => e.id))), byEv = new Map();
  chains.forEach((c, k) => c.events.forEach(e => { if (!byEv.has(e.id)) byEv.set(e.id, []); byEv.get(e.id).push(k); }));
  const missed = []; let n = 0;
  // 並びを 1 件ずつ延ばす。idx：地震の番号、ts・xs：1 件目からの時間と、つなげた位置、v：直前の区間の速さ
  const grow = (idx, ts, xs, v) => {
    if (idx.length === len) {
      const m = len, mt = ts.reduce((a, b) => a + b, 0) / m, mx = xs.reduce((a, b) => a + b, 0) / m;
      let sxy = 0, sxx = 0; for (let q = 0; q < m; q++) { sxy += (ts[q] - mt) * (xs[q] - mx); sxx += (ts[q] - mt) ** 2; }
      const V = sxy / sxx, res = Math.max(...ts.map((t, q) => Math.abs(xs[q] - (mx + V * (t - mt)))));
      if (Math.abs(V) < A.vMin || Math.abs(V) > A.vMax || res > A.resKm) return;
      n++;
      const ids = idx.map(i => M[i].id);
      if (!(byEv.get(ids[0]) || []).some(q => ids.every(id => sets[q].has(id)))) missed.push({ events: idx.map(i => M[i]), V, res });
      return;
    }
    const a = idx.at(-1);
    for (let b = a + 1; b < M.length && M[b].t - M[a].t <= A.gapYr; b++) {
      const dt = M[b].t - M[a].t, d = circ(M[b].x - M[a].x);
      if (dt < A.minGapYr || Math.abs(d) > A.stepKm) continue;
      const vb = d / dt;
      if (Math.abs(vb) < A.vMin / A.ratio || Math.abs(vb) > A.vMax * A.ratio) continue;
      if (v != null && (v * vb <= 0 || Math.max(Math.abs(v / vb), Math.abs(vb / v)) > A.ratio)) continue;
      grow([...idx, b], [...ts, ts.at(-1) + dt], [...xs, xs.at(-1) + d], vb);
    }
  };
  for (let i = 0; i < M.length; i++) grow([i], [0], [0], null);
  return { n, missed, params: A };
}
const auditTriples = (mains, chains, ringKm, opt = {}) => auditSeqs(mains, chains, ringKm, opt, 3);
const api = { AUDIT_DEFAULTS, auditTriples, auditSeqs };
if (typeof module !== "undefined" && module.exports) module.exports = api;
else root.ChainAudit = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
