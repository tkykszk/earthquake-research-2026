// 線の束：ほぼ同じ場所を、ほぼ同じ速さで通る線をまとめて、1 本の「太い線」にする。画面と Node.js の両方で使う。
// きっかけ（ユーザーの観察、2026-11-18）：包括の線を全部描くと、重なった線が太い線として見える。
//
// まとめ方：線を「地震の数が多い順（同じなら線の確率が小さい順）」に見ていき、すでにある束の代表の線と重なれば、その束に入れる。
//   どの束とも重ならなければ、新しい束の代表にする（束どうしを次々につなげないので、束が際限なく広がらない）。
// 重なる：(1) 速さの向きが同じで、速さの比が vRatio 以内、(2) 2 本の期間が重なっていて、重なりが短い方の期間の minOverlap 以上、
//   (3) 重なっている期間の両端で、2 本の位置の差が dxKm 以内。
(function (root) {
"use strict";
const BUNDLE_DEFAULTS = { vRatio: 1.15, minOverlap: 0.5, dxKm: 300 };
function bundleLines(chains, ringKm, opt = {}) {
  const B = { ...BUNDLE_DEFAULTS, ...opt }, L = ringKm, circ = d => ((d + L / 2) % L + L) % L - L / 2;
  const at = (c, t) => c.line.x0 + c.line.V * (t - c.line.tA);
  const overlap = (a, b) => {
    const va = a.line.V, vb = b.line.V;
    if (va * vb <= 0 || Math.max(Math.abs(va / vb), Math.abs(vb / va)) > B.vRatio) return false;
    const lo = Math.max(a.line.t1, b.line.t1), hi = Math.min(a.line.t2, b.line.t2);
    if (hi - lo < B.minOverlap * Math.min(a.line.t2 - a.line.t1, b.line.t2 - b.line.t1)) return false;
    return Math.abs(circ(at(a, lo) - at(b, lo))) <= B.dxKm && Math.abs(circ(at(a, hi) - at(b, hi))) <= B.dxKm;
  };
  const order = chains.map((c, i) => i).filter(i => chains[i].line).sort((i, j) => chains[j].length - chains[i].length || chains[i].p - chains[j].p);
  const bundles = [];
  for (const i of order) {
    const c = chains[i];
    const b = bundles.find(b => overlap(b.rep, c));
    if (b) b.members.push(i); else bundles.push({ rep: c, members: [i] });
  }
  for (const b of bundles) {
    const ev = new Map();
    for (const i of b.members) for (const e of chains[i].events) ev.set(e.id, e);
    b.events = [...ev.values()].sort((x, y) => x.t - y.t);
    b.n = b.members.length;
  }
  return bundles.sort((a, b) => b.n - a.n);
}
// ---- 位置の入れ替わり（ユーザーの指定、2026-11-18：線の上で、地震の位置の順が入れ替わるのは少ないほうがよい）----
// 入れ替わり：時刻の順に並べた隣どうしの 2 件で、後の地震が、線の進む向き（dir = 速さの符号）と逆の側にある。
//   ただし、2 件の震源域が重なるほど近いとき（位置の差が、断層長の半分の和より小さい）は、同じ場所として、入れ替わりに数えない。
//   断層長 L(M) = 10^(−2.44 + 0.59 M) km（Wells & Coppersmith 1994。線の探し方の区間と同じ式）
const halfLen = m => 0.5 * 10 ** (-2.44 + 0.59 * m);
function forwardStep(a, b, dir, ringKm) {   // a の次に b が来てよいか（a.t ≤ b.t）
  const L = ringKm, d = ((b.x - a.x + L / 2) % L + L) % L - L / 2;
  return dir * d >= -(halfLen(a.mr ?? a.mag) + halfLen(b.mr ?? b.mag));
}
// 隣どうしの入れ替わりの数
function countReversals(events, dir, ringKm) {
  const e = events.slice().sort((a, b) => a.t - b.t);
  let n = 0; for (let i = 1; i < e.length; i++) if (!forwardStep(e[i - 1], e[i], dir, ringKm)) n++;
  return n;
}
// 入れ替わりのない並びのうち、いちばん長いものを返す（events の一部。時刻の順）。同じ長さなら、線からのずれ（resid(e) の絶対値）の合計が小さいほう
function monotoneSubseq(events, dir, ringKm, resid = () => 0) {
  const e = events.slice().sort((a, b) => a.t - b.t), n = e.length;
  const len = new Array(n).fill(1), cost = e.map(v => Math.abs(resid(v))), prev = new Array(n).fill(-1);
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
    if (!forwardStep(e[j], e[i], dir, ringKm)) continue;
    const c = cost[j] + Math.abs(resid(e[i]));
    if (len[j] + 1 > len[i] || (len[j] + 1 === len[i] && c < cost[i])) { len[i] = len[j] + 1; cost[i] = c; prev[i] = j; }
  }
  let k = 0; for (let i = 1; i < n; i++) if (len[i] > len[k] || (len[i] === len[k] && cost[i] < cost[k])) k = i;
  const out = []; for (; k >= 0; k = prev[k]) out.unshift(e[k]);
  return out;
}
const api = { BUNDLE_DEFAULTS, bundleLines, forwardStep, countReversals, monotoneSubseq };
if (typeof module !== "undefined" && module.exports) module.exports = api;
else root.LineBundle = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
