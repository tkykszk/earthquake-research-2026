// 前半と後半で線の速さの頻度を作り、同じ件数の完全ランダムの組と比べる（作業記録 §118）
// usage: node speed_halves.cjs <ring.json> --n 125 --seed0 1000 --dump out.json [--split 1950]
//   出力：obs = {main: [前半の V の列, 後半の V の列], incl: [...]}、nul = 同じ形の配列（1 組ずつ）
const fs = require("fs"), L = require("./lib/lab_core.js");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i >= 0 ? process.argv[i + 1] : d; };
const J = JSON.parse(fs.readFileSync(process.argv[2])), ring = J.events.filter(e => e.x != null);
const N = +arg("n", 10), SEED0 = +arg("seed0", 1000), SPLIT = +arg("split", 1950);
const base = { ...L.CHAIN_DEFAULTS, detector: "line", ringKm: J.ring_km ?? L.CHAIN_DEFAULTS.ringKm, extOn: 0, lineRupture: J.line_rupture ? 1 : 0, lineShowDeep: 0 };
const mg = e => e.mr ?? e.mag, isMain = e => e.cls === 1 && mg(e) >= base.lineMagMin;
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const halves = [ring.filter(e => e.t < SPLIT), ring.filter(e => e.t >= SPLIT)];
const speeds = (ev, incl) => { const r = L.runChains(L.chainInput(ev, null), { ...base, lineInclOn: incl ? 1 : 0 }, ev); return [...r.chains, ...(incl ? r.inclChains || [] : [])].map(c => Math.round(c.line.V)); };   // 包括の線は inclChains で返る
const both = ev => ({ main: speeds(ev, 0), incl: speeds(ev, 1) });
const PERM = process.argv.includes("--perm");   // --perm：位置と M はそのまま、各期間の中で本震の時刻だけを入れ替える（§118 の確かめ）
function randomize(ev, rnd) {
  if (PERM) { const idx = ev.map((e, i) => isMain(e) ? i : -1).filter(i => i >= 0), t = idx.map(i => ev[i].t);
    for (let i = t.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; }
    const out = ev.slice(); idx.forEach((i, k) => { out[i] = { ...ev[i], t: t[k] }; }); return out.sort((a, b) => a.t - b.t); }
  const m = ev.filter(isMain), t0 = Math.min(...m.map(e => e.t)), t1 = Math.max(...m.map(e => e.t));
  return ev.map(e => isMain(e) ? { ...e, t: t0 + rnd() * (t1 - t0), x: rnd() * base.ringKm } : e).sort((a, b) => a.t - b.t);
}
const pack = rs => ({ main: rs.map(r => r.main), incl: rs.map(r => r.incl) });
const out = { split: SPLIT, n_main: halves.map(h => h.filter(isMain).length), obs: pack(halves.map(both)), nul: [] };
for (let k = 1; k <= N; k++) { const rnd = mulberry32(SEED0 + k); out.nul.push(pack(halves.map(h => both(randomize(h, rnd))))); process.stderr.write("."); }
fs.writeFileSync(arg("dump", "speed_halves.json"), JSON.stringify(out));
console.error(`\n本震 前半 ${out.n_main[0]} 件・後半 ${out.n_main[1]} 件。線（主）前半 ${out.obs.main[0].length}・後半 ${out.obs.main[1].length}、（主 + 包括）前半 ${out.obs.incl[0].length}・後半 ${out.obs.incl[1].length}`);
