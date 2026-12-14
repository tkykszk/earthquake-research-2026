// 「小さい側の長いチェーンの上に、大きい側の本震が乗る」の地図（作業記録 §105 の続き 5）
// usage: node tail_on_chain_map.cjs <ring.json> [--b 2000] [--out out.json]
const fs = require("fs"), L = require("./lib/lab_core.js");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i >= 0 ? process.argv[i + 1] : d; };
const J = JSON.parse(fs.readFileSync(process.argv[2])), B = +arg("b", 2000);
const mg = e => e.mr ?? e.mag, half = m => 0.5 * 10 ** (-2.44 + 0.59 * m), all = J.events.filter(e => e.x != null);
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function run(thr, W, sets) {
  const P = { ...L.CHAIN_DEFAULTS, detector: "line", ringKm: J.ring_km ?? L.CHAIN_DEFAULTS.ringKm, extOn: 0, lineRupture: J.line_rupture ? 1 : 0, lineInclOn: 0, lineShowDeep: 0, lineW: W };
  const RK = P.ringKm, circ = d => ((d + RK / 2) % RK + RK) % RK - RK / 2;
  const big = all.filter(e => e.cls === 1 && mg(e) >= thr), small = all.filter(e => !(e.cls === 1 && mg(e) >= thr));
  const chains = L.runChains(L.chainInput(small, null), P, small).chains;
  const inBand = (e, c, t) => { const d = circ(e.x - (c.line.x0 + c.line.V * (t - c.line.tA))), lo = e.rlo ?? half(e.mag), hi = e.rhi ?? half(e.mag); return (d >= 0 ? d - lo : -d - hi) <= W; };
  const cs = sets.map(([, f]) => chains.filter(f));
  const count = ts => cs.map(c => big.reduce((n, e, i) => n + (c.some(x => ts[i] > x.year_start && ts[i] < x.year_end && inBand(e, x, ts[i])) ? 1 : 0), 0));
  const t0 = big.map(e => e.t), obs = count(t0), nul = [];
  for (let k = 1; k <= B; k++) { const rnd = mulberry32(1000 + k), t = t0.slice(); for (let i = t.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; } nul.push(count(t)); }
  return sets.map(([name], q) => { const v = nul.map(n => n[q]), m = v.reduce((a, b) => a + b, 0) / B, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / B);
    return { thr, W, name, n_big: big.length, n_chains: cs[q].length, obs: obs[q], mean: +m.toFixed(1), z: sd ? +((obs[q] - m) / sd).toFixed(1) : 0, p: +((1 + v.filter(x => x >= obs[q]).length) / (1 + B)).toFixed(4) }; });
}
const LEN = [3, 4, 5, 6, 7].map(n => [`${n} 件以上`, c => c.length >= n]);
const out = [];
for (const W of [150, 270, 400]) { console.log(`\n帯 ±${W} km：乗る数／置換の平均（p）。チェーンの長さごと`);
  for (const thr of [7.7, 7.8, 7.9, 8.0, 8.1]) { const r = run(thr, W, LEN); out.push(...r);
    console.log(`  境目 M${thr}（大きい側 ${r[0].n_big} 件）：` + r.map(x => `${x.name} ${x.obs}/${x.mean}(${x.p.toFixed(3)})[${x.n_chains}本]`).join("  ")); } }
const V = (lo, hi) => c => Math.abs(c.line.V) >= lo && Math.abs(c.line.V) < hi;
const EXTRA = [["5 件以上・150〜400 km/年", c => c.length >= 5 && V(150, 400)(c)], ["5 件以上・400〜700 km/年", c => c.length >= 5 && V(400, 700)(c)], ["5 件以上・700〜1,000 km/年", c => c.length >= 5 && V(700, 1001)(c)],
  ["5 件以上・＋の向き", c => c.length >= 5 && c.line.V > 0], ["5 件以上・−の向き", c => c.length >= 5 && c.line.V < 0],
  ["5 件以上・1964 年より前に始まる", c => c.length >= 5 && c.year_start < 1964], ["5 件以上・1964 年以降に始まる", c => c.length >= 5 && c.year_start >= 1964],
  ["5 件以上・線の確率 0.001 以下", c => c.length >= 5 && c.p <= 1e-3], ["5 件以上・線の確率 0.001 より大きい", c => c.length >= 5 && c.p > 1e-3]];
console.log("\n境目 M8.0・帯 ±270 km：");
for (const x of run(8.0, 270, EXTRA)) { out.push(x); console.log(`  ${x.name}（${x.n_chains} 本）：${x.obs} 件／置換 ${x.mean}（${x.z >= 0 ? "+" : ""}${x.z}σ、p ${x.p}）`); }
console.log("境目 M7.8・帯 ±270 km：");
for (const x of run(7.8, 270, EXTRA)) { out.push(x); console.log(`  ${x.name}（${x.n_chains} 本）：${x.obs} 件／置換 ${x.mean}（${x.z >= 0 ? "+" : ""}${x.z}σ、p ${x.p}）`); }
if (arg("out", null)) fs.writeFileSync(arg("out"), JSON.stringify(out, null, 1));
