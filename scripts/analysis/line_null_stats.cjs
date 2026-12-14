// 主グループ(>M7.5) が、時刻を入れ替えたデータより多く・長く・まれに出るかを、いくつかの数え方で調べる。（作業記録 §42・§59）
// 時刻を入れ替えたデータ：M7.5 以上の本震の発生時刻を、本震間でランダムに並べ替えて割り当て直す（位置と M は変えない）。
// 数えるもの：主グループの本数、地震が 4・5・6 個以上の本数、p ≤ 1e-3・1e-4 の本数、主グループに入った地震の数（重なりなし）、
//   線ごとの −log10 p の合計
// usage: node scripts/analysis/line_null_stats.cjs ring.json [--n 40] [--seed0 0] [--dump out.json] [--open] [--tmin 1950] [--magmin 7.6] [--etas-scale 2] [--mr]
//   --open：チリとニュージーランドのつなぎ目で切り、位置を開いた線として扱う（作業記録 §63）
//   --tmin：この年より前の地震を除く。--magmin：主グループの最小 M を変える。--etas-scale：余震を除く窓をこの倍率にして分類し直す（§64）
//   --mr：mag を丸める前の M（mr）に置き換える。mag を小数第 1 位に丸めた古い ring.json（run_*_261026 まで）で、丸めない計算をするため（§65）
//   --bath-dm：余震・前震の親に要る M の差（既定 0.5）を変えて、M ≥ lineMagMin を分け直す。--merge-days・--merge-km：近い地震を 1 件にまとめる範囲（既定 7 日・100 km）（§69）
//   --premerge-days・--premerge-km：入れ替える前に、M ≥ lineMagMin の本震の近い組を 1 件にまとめる（§70）
//   --main-ids：M ≥ lineMagMin の本震の集合を、mainshock_reference.py select の出力で与える（§75）
//   --line-w：線の帯の幅（±km、既定 270）を変える（§76）
//   --no-rupture：データのファイルが区間での判定を既定にしていても（line_rupture: 1）、震央の 1 点で判定する
//   --rupture：本震を断層の広がりの区間として判定する（§77）。--rupture-file：本震ごとの区間・位置を JSON {id: {x, rlo, rhi}} で与える
//   --gap-km：遅い線ほど長い間隔を許す距離（lineGapKm、既定 0 = 使わない）。--w-list：帯の幅の候補（lineWList、例 270,400,700）。
//   --slow-v：遅い線とする速さの上限（km/年、既定 750）。数えるもの slow_*（遅い線だけ）・len7・len8（§78）
//   --dump-vrange lo,hi：L に残す線を、速さ（絶対値）がこの範囲のものだけにする
//   --depth-file depth.json --max-depth 300：深さがこれを超える地震をデータから除く（§87）
//   --ext [--ext-no-conn]：拡張グループも探し、伝播連鎖のうち拡張できた線の割合などを数える（x3_*・x4_*、§89）
//   --max-p：残す線の確率の上限（lineMaxP、既定 0.01）
//   --dump-lines：線ごとの [速さ V（km/年、符号つき）, −log10 p, 地震の数, 帯の幅, 最初・最後の位置, 最初・最後の時刻, M8.0 以上の数] を、実際と入れ替えの 1 回ごとに L として残す。
//     速さの帯と p の基準を後から変えて数え直すため（line_null_map.cjs、§79）
//   --magmax：この M 以上の地震をデータから除く（M7.0〜7.49 で再現を見るため、§71）。数えるもの zone5・zone6・zone7（§71）
const fs = require("fs");
const L = require("./lib/lab_core.js");

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i >= 0 ? process.argv[i + 1] : d; };
const J = JSON.parse(fs.readFileSync(process.argv[2]));
const TMIN = +arg("tmin", -Infinity), MAGMAX = +arg("magmax", Infinity);
// --depth-file・--max-depth：地震ごとの深さ {id: km} を読み、これより深い地震をデータから除く（深さのない地震は残す。§87）
const DEPTH = arg("depth-file", null) ? JSON.parse(fs.readFileSync(arg("depth-file"))) : null, MAXDEP = +arg("max-depth", Infinity);
if (MAXDEP < Infinity && !DEPTH) throw new Error("--max-depth には --depth-file が要る");
const ring = J.events.filter(e => e.x != null && e.t >= TMIN && (e.mr ?? e.mag) < MAGMAX && !(DEPTH && DEPTH[e.id] != null && DEPTH[e.id] > MAXDEP))
  .map(e => process.argv.includes("--mr") ? { ...e, mag: e.mr ?? e.mag } : e);
const N = +arg("n", 40), SEED0 = +arg("seed0", 0), DUMP = arg("dump", null);
// 1 周は基準線で変わる。拡張グループ（extOn）はここで数えるものに使わないので止める（1 回が約 1.5 秒から約 0.07 秒になる。数える値は変わらない）
const P = { ...L.CHAIN_DEFAULTS, detector: "line", ringKm: J.ring_km ?? L.CHAIN_DEFAULTS.ringKm, extOn: 0, ringOpen: process.argv.includes("--open") ? 1 : 0 };
if (arg("magmin", null) != null) P.lineMagMin = +arg("magmin");
if (process.argv.includes("--ordered")) P.lineOrdered = 1;
if (process.argv.includes("--backbone")) P.lineOrdered = 2;   // --backbone：順に進む本震（骨格）だけで場所の数を数える。逆向きに入った本震は派生の本震として線に残す   // --ordered：位置の順番が入れ替わる並びを線にしない（作業記録 36 節）
if (arg("line-w", null) != null) P.lineW = +arg("line-w");
if (arg("gap-km", null) != null) P.lineGapKm = +arg("gap-km");
// --v-min・--v-max：線を探す速さの範囲（km/年）。--gap-yr：次の地震まで待てる年数（主の条件は 4 年）（§104）
if (arg("v-min", null) != null) P.lineVMin = +arg("v-min");
if (arg("v-max", null) != null) P.lineVMax = +arg("v-max");
if (arg("gap-yr", null) != null) P.lineSkip = +arg("gap-yr") / P.lineStepYr;
if (arg("w-list", null) != null) P.lineWList = arg("w-list");
if (arg("max-p", null) != null) P.lineMaxP = +arg("max-p");
// --ext：拡張グループも探して数える（§89）。--ext-no-conn：繋ぎ（M6.0 以上の地震）の間隔を条件にしない
const EXT = process.argv.includes("--ext");
if (EXT) { P.extOn = 1; if (process.argv.includes("--ext-no-conn")) P.extGapSteps = 1e9; }   // 残す線の確率の上限（既定 0.01）。大きくすると、確率の大きい線も数える（§82）
// --ext-map：拡張の条件の地図（§90）。繋ぎを条件にせず、何歩先まで（extMaxSteps）× 帯を広げるか（extWiden）の 10 通りで数える。
//   数える値 m3_s<歩数>_w<0|1>_<lines|ext1|aft1|bef1|mains|frac1|fracA|fracB|per>（m3 = 線の確率 1e-3 以下、m4 = 1e-4 以下）
const EXT_MAP_ALL = process.argv.includes("--ext-map-all"), EXT_MAP = EXT_MAP_ALL || process.argv.includes("--ext-map");
const EXT_MAP_STEPS = [1, 2, 3, 5, 10], EXT_MAP_WIDEN = [1, 0];
const LD = require("./lib/line_detect.js");
// --ext-wide：距離で延ばす拡張（§91）。主の条件の伝播連鎖を入口にして、広い探し方（遅い線ほど長い間隔・帯の幅の候補を増やす、§87 の D2 と同じ）で、
//   入口の線の地震を全部含むもっと長い線があるかを数える。数える値 w3_*（入口 = 線の確率 1e-3 以下）・w4_*（1e-4 以下）：
//   lines（入口の本数）・sup（長い線がある）・rarer（長い線があり、線の確率が入口より小さい）・add（足された地震の数の合計。rarer の線で一番多いもの）と、割合 fsup・frarer
const EXT_WIDE = process.argv.includes("--ext-wide");
const P_WIDE = { lineGapKm: 3000, lineWList: "50,100,150,270,400,700", lineMaxP: 1e-3 };
const SLOW_V = +arg("slow-v", 750);
const UNIFORM = process.argv.includes("--uniform");   // 完全ランダム（§117）
const ERA = arg("era-edges", null) ? arg("era-edges").split(",").map(Number) : null;   // 時代の窓の境（年）。与えると、入れ替えを窓の中だけにする
const DUMP_LINES = process.argv.includes("--dump-lines");
// --incl：包括の線（飛び石の並びなど。lineInclOn = 1）も探して、L に入れる（§101）。数える値 incl_lines。目で選んだ並び（pinSets）は足さない
const INCL = process.argv.includes("--incl");
if (INCL) P.lineInclOn = 1;
// --dump-gaps：L の 1 行の後ろに、間隔のそろい方を 2 つ足す（§93）：[…, 時間の間隔の変動係数 × 100, 位置の歩幅の変動係数 × 100]。
//   変動係数 = 標準偏差 ÷ 平均（隣どうしの地震の間隔について）。0 に近いほど、等間隔に並んでいる
const DUMP_GAPS = process.argv.includes("--dump-gaps");
const cv100 = a => { const m = a.reduce((s, v) => s + v, 0) / a.length; return m > 0 ? Math.round(100 * Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length) / m) : 999; };
const DUMP_V = arg("dump-vrange", "0,Infinity").split(",").map(Number);   // L に残す線の速さの範囲（km/年、絶対値）。線の多い条件でファイルを小さくする
// データのファイルに line_rupture: 1 があれば（RAWD の ring_rawd.json）、区間での判定を既定にする。--no-rupture で点に戻す
if ((process.argv.includes("--rupture") || J.line_rupture) && !process.argv.includes("--no-rupture")) P.lineRupture = 1;
// 本震ごとの位置・区間を差し替える（§77 の区間 B・位置 C）。{id: {x?: 位置 km, rlo?: km, rhi?: km}}
const RUPF = arg("rupture-file", null);
if (RUPF) { const R = JSON.parse(fs.readFileSync(RUPF)); for (const e of ring) if (R[e.id]) Object.assign(e, R[e.id]); }
if (arg("merge-days", null) != null) P.mergeDtDays = +arg("merge-days");
if (arg("merge-km", null) != null) P.mergeDxKm = +arg("merge-km");
// 分類のやり直し（--etas-scale）。M ≥ lineMagMin の地震だけ分け直し、それより小さい地震は元の分類のまま
const SCALE = arg("etas-scale", null), BATH = arg("bath-dm", null);
const OVR = SCALE == null && BATH == null ? null
  : require("./lib/reclassify_ring.js").reclassifyRing(ring, +(SCALE ?? 1), P.lineMagMin, BATH == null ? {} : { bath_dm: +BATH });
const CLS = { mainshock: 1, aftershock: 2, foreshock: 4, independent: null };
let clsOf = e => OVR && OVR.has(e.id) ? CLS[OVR.get(e.id)] : e.cls;
// 先にまとめる（--premerge-days・--premerge-km、§70）：入れ替える前に、M ≥ lineMagMin の本震のうち近い組を強い方 1 件にまとめ、
// 残りを本震の集合とする。実際のデータと入れ替えたデータで本震の数がそろう（§69 は入れ替えた後にまとめたので、そろわなかった）
const PRE_D = arg("premerge-days", null), PRE_K = arg("premerge-km", null);
const PREDROP = new Set();
if (PRE_D != null) {
  const CD = require("./lib/chain_detect.js");
  const main = ring.filter(e => clsOf(e) === 1 && (e.mr ?? e.mag) >= P.lineMagMin).sort((a, b) => a.t - b.t);
  const kept = new Set(CD.mergeDoublets(main, { mergeCheck: true, mergeDtDays: +PRE_D, mergeDxKm: +PRE_K }).map(e => e.id));
  for (const e of main) if (!kept.has(e.id)) PREDROP.add(e.id);
  const c0 = clsOf;
  clsOf = e => PREDROP.has(e.id) ? CLS.aftershock : c0(e);
}
// 本震の集合をファイルで与える（--main-ids、§75）：mainshock_reference.py select の出力（1 行に「id <TAB> 分類」）。
// 今の分類で M ≥ lineMagMin の本震のうち、ファイルで mainshock でないもの（aftershock・foreshock・merged）を除く。
// 次の場合は止める（勝手に補わない）：今の本震がファイルにない、ファイルで mainshock なのに ring.json では本震でない。
// ファイルにあって ring.json にない id（環太平洋の外の地震）は使わない。
const MAIN_IDS = arg("main-ids", null);
if (MAIN_IDS != null) {
  if (PRE_D != null) throw new Error("--main-ids と --premerge-days は同時に使えない");
  const cls = new Map(fs.readFileSync(MAIN_IDS, "utf8").split("\n").filter(Boolean).map(l => l.split("\t")));
  const inRing = new Map(ring.filter(e => (e.mr ?? e.mag) >= P.lineMagMin).map(e => [e.id, e]));
  const main = [...inRing.values()].filter(e => clsOf(e) === 1);
  const missing = main.filter(e => !cls.has(e.id)).map(e => e.id);
  if (missing.length) throw new Error(`--main-ids に、ring.json の本震 ${missing.length} 件がない：${missing.slice(0, 5).join(" ")}`);
  const extra = [...cls].filter(([id, c]) => c === "mainshock" && inRing.has(id) && clsOf(inRing.get(id)) !== 1).map(([id]) => id);
  if (extra.length) throw new Error(`--main-ids で本震なのに、ring.json では本震でない id が ${extra.length} 件：${extra.slice(0, 5).join(" ")}`);
  for (const e of main) if (cls.get(e.id) !== "mainshock") PREDROP.add(e.id);
  const c0 = clsOf;
  clsOf = e => PREDROP.has(e.id) ? CLS.aftershock : c0(e);
  console.error(`--main-ids：M ≥ ${P.lineMagMin} の本震 ${main.length} 件のうち ${main.length - PREDROP.size} 件を使う（ring.json にない id ${[...cls.keys()].filter(id => !inRing.has(id)).length} 件は使わない）`);
}

function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// 線が何か所にわたるか（§71）。2 つの地震は、震源域が重なり、しかも線の速さに合わない動き方をしているときだけ同じ 1 か所とする。
// 震源域の長さ L(M) = 10^(−2.44 + 0.59 M) km（Wells & Coppersmith 1994、地下の破壊長）。重なる：|Δx| < (L_i + L_j) / 2。
// 線の速さに合う：|Δx − V Δt| ≤ max(midConeTol × |V Δt|, midConeFloorKm)（§34.4 と同じ 30%・30 km）
const RLD = m => 10 ** (-2.44 + 0.59 * m);
const circD = d => ((d + P.ringKm / 2) % P.ringKm + P.ringKm) % P.ringKm - P.ringKm / 2;
function sites(c) {
  const e = c.events, V = c.line.V, par = e.map((_, i) => i);
  const find = i => par[i] === i ? i : (par[i] = find(par[i]));
  for (let i = 0; i < e.length; i++) for (let j = i + 1; j < e.length; j++) {
    const dx = P.ringOpen ? e[j].x - e[i].x : circD(e[j].x - e[i].x), dt = e[j].t - e[i].t;
    const overlap = Math.abs(dx) < (RLD(e[i].mr ?? e[i].mag) + RLD(e[j].mr ?? e[j].mag)) / 2;
    const follows = Math.abs(dx - V * dt) <= Math.max(P.midConeTol * Math.abs(V * dt), P.midConeFloorKm);
    if (overlap && !follows) par[find(i)] = find(j);
  }
  return new Set(e.map((_, i) => find(i))).size;
}

function stats(ev) {
  const ovr = PREDROP.size ? new Map([...(OVR ?? new Map()), ...[...PREDROP].map(id => [id, "aftershock"])]) : OVR;
  const RC = L.runChains(L.chainInput(ev, ovr), P, ev), c = RC.chains;
  const ids = new Set(c.flatMap(x => x.events.map(e => e.id)));
  const slow = c.filter(x => Math.abs(x.line.V) < SLOW_V);   // 遅い線（§78）
  const r = { lines: c.length, len4: c.filter(x => x.length >= 4).length, len5: c.filter(x => x.length >= 5).length,
           len6: c.filter(x => x.length >= 6).length, p1e3: c.filter(x => x.p <= 1e-3).length, p1e4: c.filter(x => x.p <= 1e-4).length,
           events: ids.size, sumlogp: c.reduce((s, x) => s - Math.log10(Math.max(x.p, 1e-300)), 0),
           zone5: c.filter(x => sites(x) >= 5).length, zone6: c.filter(x => sites(x) >= 6).length, zone7: c.filter(x => sites(x) >= 7).length,
           len7: c.filter(x => x.length >= 7).length, len8: c.filter(x => x.length >= 8).length,
           slow_lines: slow.length, slow_len5: slow.filter(x => x.length >= 5).length, slow_len6: slow.filter(x => x.length >= 6).length,
           slow_p1e3: slow.filter(x => x.p <= 1e-3).length, slow_p1e4: slow.filter(x => x.p <= 1e-4).length,
           slow_sumlogp: slow.reduce((s, x) => s - Math.log10(Math.max(x.p, 1e-300)), 0) };
  // 線ごとの値：[速さ V, −log10 p, 地震の数, 帯の幅 W, 最初の地震の位置 km, 最後の地震の位置 km, 最初の時刻, 最後の時刻, M8.0 以上の数]
  if (EXT) {   // 伝播連鎖（線の確率 1e-3 以下）と、1e-4 以下の線について、拡張の本震の数を数える
    for (const [k, pm] of [["x3", 1e-3], ["x4", 1e-4]]) {
      const d = c.filter(x => x.p <= pm), n = d.map(x => x.ext ? x.ext.mains.length : 0);
      r[k + "_lines"] = d.length; r[k + "_ext1"] = n.filter(v => v >= 1).length; r[k + "_ext2"] = n.filter(v => v >= 2).length; r[k + "_mains"] = n.reduce((a, b) => a + b, 0);
      r[k + "_frac1"] = d.length ? r[k + "_ext1"] / d.length : 0; r[k + "_frac2"] = d.length ? r[k + "_ext2"] / d.length : 0; r[k + "_per_line"] = d.length ? r[k + "_mains"] / d.length : 0;
    }
  }
  if (EXT_MAP) {   // 拡張の条件の地図（§90）。繋ぎは条件にしないので、繋ぎの候補（all）は空で渡す（拡張の本震は変わらない）
    const M = RC.merged.filter(e => e.mag >= P.lineMagMin && e.x != null).sort((a, b) => a.t - b.t);
    const d3 = c.filter(x => x.p <= (EXT_MAP_ALL ? 1e-2 : 1e-3));   // --ext-map-all：線の確率 0.01 以下の全部の線も数える（m2、§90 の追加）
    for (const s of EXT_MAP_STEPS) for (const w of EXT_MAP_WIDEN) {
      const ex = d3.map(x => ({ p: x.p, e: LD.extendLine(x, M, [], { ...P, lineW: x.W ?? P.lineW, extMaxSteps: s, extWiden: w, extGapSteps: 1e9 }) }));
      for (const [k, pm] of [...(EXT_MAP_ALL ? [["m2", 1e-2]] : []), ["m3", 1e-3], ["m4", 1e-4]]) {
        const d = ex.filter(x => x.p <= pm), n = d.length, key = `${k}_s${s}_w${w}_`;
        const ext1 = d.filter(x => x.e.mains.length >= 1).length, aft1 = d.filter(x => x.e.after.length >= 1).length, bef1 = d.filter(x => x.e.before.length >= 1).length;
        const mains = d.reduce((a, x) => a + x.e.mains.length, 0);
        Object.assign(r, { [key + "lines"]: n, [key + "ext1"]: ext1, [key + "aft1"]: aft1, [key + "bef1"]: bef1, [key + "mains"]: mains,
          [key + "frac1"]: n ? ext1 / n : 0, [key + "fracA"]: n ? aft1 / n : 0, [key + "fracB"]: n ? bef1 / n : 0, [key + "per"]: n ? mains / n : 0 });
      }
    }
  }
  if (EXT_WIDE) {
    const wide = L.runChains(L.chainInput(ev, ovr), { ...P, ...P_WIDE, extOn: 0 }, ev).chains.map(x => ({ p: x.p, n: x.length, ids: new Set(x.events.map(e => e.id)) }));
    const base = c.filter(x => x.p <= 1e-3).map(x => {
      const sup = wide.filter(w => w.n > x.length && x.events.every(e => w.ids.has(e.id))), rarer = sup.filter(w => w.p < x.p);
      return { p: x.p, sup: sup.length > 0, rarer: rarer.length > 0, add: rarer.length ? Math.max(...rarer.map(w => w.n)) - x.length : 0 };
    });
    r.wide_lines = wide.length;
    for (const [k, pm] of [["w3", 1e-3], ["w4", 1e-4]]) {
      const d = base.filter(x => x.p <= pm), n = d.length, sup = d.filter(x => x.sup).length, rarer = d.filter(x => x.rarer).length;
      Object.assign(r, { [k + "_lines"]: n, [k + "_sup"]: sup, [k + "_rarer"]: rarer, [k + "_add"]: d.reduce((a, x) => a + x.add, 0),
        [k + "_fsup"]: n ? sup / n : 0, [k + "_frarer"]: n ? rarer / n : 0 });
    }
  }
  if (INCL) { r.incl_lines = RC.inclChains.length; c.push(...RC.inclChains); }
  if (DUMP_LINES) r.L = c.filter(x => Math.abs(x.line.V) >= DUMP_V[0] && Math.abs(x.line.V) <= DUMP_V[1]).map(x => { const e = x.events; return [Math.round(x.line.V), +(-Math.log10(Math.max(x.p, 1e-300))).toFixed(2), x.length, x.W ?? P.lineW,
    Math.round(e[0].x), Math.round(e.at(-1).x), +e[0].t.toFixed(1), +e.at(-1).t.toFixed(1), e.filter(v => (v.mr ?? v.mag) >= 8).length,
    ...(DUMP_GAPS ? [cv100(e.slice(1).map((v, i) => v.t - e[i].t)), cv100(e.slice(1).map((v, i) => Math.abs(P.ringOpen ? v.x - e[i].x : circD(v.x - e[i].x))))] : [])]; });
  return r;
}

const mi = ring.map((e, i) => clsOf(e) === 1 && (e.mr ?? e.mag) >= P.lineMagMin ? i : -1).filter(i => i >= 0);
console.error(`M${P.lineMagMin} 以上の本震 ${mi.length} 件`);

function shuffled(seed) {
  const rnd = mulberry32(seed), ev = ring.slice();
  const t = mi.map(i => ring[i].t);
  if (ERA) {   // --era-edges：時代の窓の中だけで入れ替える（§102 の置換 B）
    const blk = t.map(v => ERA.filter(e => v >= e).length), idx = t.map((_, i) => i);
    for (const b of new Set(blk)) { const q = idx.filter(i => blk[i] === b);
      for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [t[q[i]], t[q[j]]] = [t[q[j]], t[q[i]]]; } }
  } else
  for (let i = t.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; }
  if (UNIFORM) {   // --uniform：完全ランダム。M7.5 以上の本震の時刻と位置を、期間と 1 周の中で一様に置き直す（M・区間はそのまま。§117）
    const t0 = Math.min(...t), t1 = Math.max(...t);
    mi.forEach(i => { ev[i] = { ...ring[i], t: t0 + rnd() * (t1 - t0), x: rnd() * P.ringKm }; });
    return ev.sort((a, b) => a.t - b.t);
  }
  mi.forEach((i, k) => { ev[i] = { ...ring[i], t: t[k] }; });
  return ev.sort((a, b) => a.t - b.t);
}

const obs = stats(ring);
const nul = [];
for (let s = 1; s <= N; s++) { nul.push(stats(shuffled(SEED0 + s))); process.stderr.write("."); }
console.error("");
if (DUMP) fs.writeFileSync(DUMP, JSON.stringify({ mode: "each", obs, nul }));
console.log(`時刻を入れ替えたデータ ${N} 通り`);
for (const k of Object.keys(obs).filter(k => k !== "L")) {
  const v = nul.map(n => n[k]), m = v.reduce((a, b) => a + b, 0) / v.length;
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
  const p = (1 + v.filter(x => x >= obs[k]).length) / (1 + v.length);
  console.log(`${k}: 実際 ${+obs[k].toFixed(1)}、入れ替え ${m.toFixed(1)} ± ${sd.toFixed(1)}（最大 ${+Math.max(...v).toFixed(1)}）、z = ${sd ? ((obs[k] - m) / sd).toFixed(2) : "—"}、p = ${p.toFixed(3)}`);
}
