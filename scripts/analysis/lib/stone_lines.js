// 飛び石の並び：人が線に見る並びを、そのままの決まりで探す（作業記録 §98、2026-11-18）。画面と Node.js の両方で使う。
// ユーザーが目で選んだ 11 グループ（inclusive-group.md）に共通していた特徴を、そのまま条件にした：
//   (1) 地震が、線の向きに沿って順に進む（位置の順が入れ替わらない）。隣どうしの速さの比は RATIO 以内
//   (2) 全体の速さ |V| が vMin〜vMax、隣どうしの間隔が MIN_GAP_YR〜gapYr 年、歩幅が STEP_MIN_KM 以上
//   (3) まっすぐ：直線（最小二乗）からのずれが、歩幅の平均の relPct % 以内（かつ RES_MAX_KM 以内）
//   (4) 割り込みがない：最初と最後の地震の間の時期に、直線から clearKm 以内に、ほかの本震がない（並びの地震が、その帯の中で「次の地震」になっている）
// 返すのは、条件を満たす並びのうち、ほかの並びの一部になっていないもの（地震の id の配列の配列）
(function (root) {
"use strict";
const STONE_DEFAULTS = { vMin: 200, vMax: 540, gapYr: 10, relPct: 21, clearKm: 500 };
const RATIO = 1.85, MIN_GAP_YR = 1.5, STEP_MIN_KM = 480, RES_MAX_KM = 480, MAX_LEN = 8;
function findStones(mains, ringKm, opt = {}) {
  const A = { ...STONE_DEFAULTS, ...opt }, L = ringKm, circ = d => ((d + L / 2) % L + L) % L - L / 2;
  const M = mains.filter(e => e.x != null).slice().sort((a, b) => a.t - b.t), out = [];
  const ok = idx => {
    const ev = idx.map(i => M[i]), n = ev.length, t = ev.map(e => e.t - ev[0].t), x = [0];
    for (let i = 1; i < n; i++) x.push(x[i - 1] + circ(ev[i].x - ev[i - 1].x));
    const mt = t.reduce((a, b) => a + b, 0) / n, mx = x.reduce((a, b) => a + b, 0) / n;
    let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (t[i] - mt) * (x[i] - mx); sxx += (t[i] - mt) ** 2; }
    const V = sxy / sxx, res = Math.max(...t.map((v, i) => Math.abs(x[i] - (mx + V * (v - mt))))), step = Math.abs(x[n - 1]) / (n - 1);
    if (Math.abs(V) < A.vMin || Math.abs(V) > A.vMax || res > RES_MAX_KM || res > step * A.relPct / 100) return false;
    for (let k = idx[0] + 1; k < idx[n - 1]; k++) {   // 割り込み
      if (idx.includes(k)) continue;
      const e = M[k];
      if (e.t > ev[0].t && e.t < ev[n - 1].t && Math.abs(circ(e.x - (ev[0].x + mx + V * (e.t - ev[0].t - mt)))) <= A.clearKm) return false;
    }
    return true;
  };
  const grow = (idx, v) => {
    if (idx.length >= 3 && ok(idx)) out.push(idx.slice());
    if (idx.length === MAX_LEN) return;
    const a = idx[idx.length - 1];
    for (let b = a + 1; b < M.length && M[b].t - M[a].t <= A.gapYr; b++) {
      const dt = M[b].t - M[a].t, d = circ(M[b].x - M[a].x);
      if (dt < MIN_GAP_YR || Math.abs(d) < STEP_MIN_KM) continue;
      const vb = d / dt;
      if (Math.abs(vb) < A.vMin / RATIO || Math.abs(vb) > A.vMax * RATIO) continue;
      if (v != null && (v * vb <= 0 || Math.max(Math.abs(v / vb), Math.abs(vb / v)) > RATIO)) continue;
      grow([...idx, b], vb);
    }
  };
  for (let i = 0; i < M.length; i++) grow([i], null);
  const sets = out.map(s => new Set(s));
  return out.filter((s, k) => !out.some((q, j) => j !== k && q.length > s.length && s.every(i => sets[j].has(i)))).map(s => s.map(i => M[i].id));
}
const api = { STONE_DEFAULTS, findStones };
if (typeof module !== "undefined" && module.exports) module.exports = api;
else root.StoneLines = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
