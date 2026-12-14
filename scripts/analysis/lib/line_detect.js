// チェーン検索の方式「直線（一定の速さ）」と、その線の上の中間点（作業記録 §34）。画面と Node.js の両方で使う。
//
// 主グループ(>M7.5)：チェーン検索に入る本震（近い地震をまとめた後）のうち M ≥ lineMagMin（今は 7.5。今後調整する）が、
//   1 本の直線の上に lineMinMain 個以上並んだもの（ユーザーの命名、2026-10-25）。コードの中では「主な点」と書く。
// lineMids = 0（初期値）のときは主グループだけを探し、中間点は使わない。1 のときは中間点も使う。
// 線：2 つの主な点から引いた、環太平洋に沿った位置 x = x0 + V (t − t0) の帯（±lineW km）。位置は 1 周 ringKm でつながる。
// 線をたどる：主な点から前と後ろの両方へ、帯の中の次の主な点 B を探す。A と B の間の中間点も拾い、
//   A・中間点・B の隣どうしの間隔が lineSkip × lineStepYr 年以内なら B につなぐ（隣が空いていても、lineSkip 個先まで探す）。
// 中間点：A と B のうち大きい方の M より midDmLo〜midDmHi 小さい地震（分類は問わない。余震も入れる）。
//   A・B から midEndKm 以内の地震（両端の近く）は、帯に入るだけでは数えない（両端の近くでは、どの傾きの線にも乗ってしまうため）。
//   midEndMode = 1（初期値、ユーザーの案 2026-10-25）：両端の近くでも、端の主な点からの速さが線の速さ ±midConeTol に入れば数える
//     （端を頂点にしたくさびの中。位置のずれは最低 ±midConeFloorKm 認める）。midEndMode = 0：両端の近くは数えない。
//   両端の近くでは、その端の主な点そのものの余震・前震（震源からほとんど動いていない）は数えない（midExcludeOwn）。
//   ほかの本震の余震は、中間点に入れる。
// 線を 1 本ずつ評価する：主な点の数を、その帯・期間に偶然入る数の期待値（地震の多い場所と時代を差し引いたもの）と比べた
//   Poisson の p。中間点も、期待値と並べて出す。同じ地震が複数の線に乗ってよい。並べる順は p の小さい順。
(function (root) {
const LINE_DEFAULTS = {
  lineMagMin: 7.5,      // 主グループの最小 M（今は 7.5。今後調整する）
  lineMids: 0,          // 中間点を使うか（0 = 主グループだけ、1 = 中間点も使う）
  // 2026-11-18、ユーザーの決定（作業記録）：対象は遅い側 150〜1,000 km/年だけ。2,000〜3,000 km/年は捨てる。以前は 100〜3,000
  lineVMin: 150, lineVMax: 1000,  // 線の速さ |V|（km/年）。2000〜2008 の 5 つ（ユーザーの指摘）は 292 km/年なので、最小は 100（論文と同じ）
  lineW: 270,           // 帯の幅（±km）。見本（2011〜2016 の 5 つ）が 1 本の線から最大 269 km ずれるため
  lineStepYr: 1.0,      // 隣の点までの 1 歩の長さ（年）。見本（2011〜2016）の 1 歩は 0.77〜1.59 年
  lineSkip: 12,         // 2026-11-19、ユーザーの決定：次の地震まで待てる年数は 12 年（作業記録 §112 の地図による）。以前は 10（2026-11-18）、その前は 4。          // 何個先まで探すか（1 = 隣だけ。隣どうしの間隔の上限 = lineSkip × lineStepYr 年）
  lineWList: "",        // 帯の幅の候補（「270,400,700」のように書く。空 = lineW の 1 通り）。幅ごとに探し、同じ並びは p が一番小さい幅を残す
  lineGapKm: 0,         // 遅い線ほど長い間隔を許す（ユーザーの指定、2026-11-17）。0 = 使わない。0 より大きいとき、速さ V の線の間隔の上限を
                        //   max(lineSkip × lineStepYr, lineGapKm ÷ |V|) 年にする（隣どうしの間に線が進む距離が lineGapKm km 以内）
  lineMinMain: 3,       // 主グループに要る地震の数
  lineSeedWMult: 2.0,   // 最初に点を拾う帯の幅の倍率（2 点を通る線のずれを吸収する）
  lineMaxSpanYr: 30,    // 線の長さの上限（年）
  lineOrdered: (typeof process !== "undefined" && process.env && process.env.LINE_ORDERED != null && process.env.LINE_ORDERED !== "") ? +process.env.LINE_ORDERED : 2,   // 主の条件は 2（2026-11-23、ユーザーの決定。作業記録 36 節）。環境変数 LINE_ORDERED=0 で、以前の決まり（順序を問わない）に戻して計算できる
                        // 2 = 順に進む本震（骨格）だけで場所の数と線の確率を数え、逆向きに入った本震は派生の本震として線に残す。1 = 位置の順番が入れ替わる並びを線にしない（作業記録 36 節、ユーザーの決定 2026-11-23「線上に順序で並ぶ」）。時刻の順に隣り合う本震が別の場所のとき、後の本震は速さ V の向きに進んでいなければならない。震源域が重なる本震（同じ 1 か所）どうしは問わない
  lineMaxP: 0.01,       // 表示する線の p の上限（1 本ごと。探し回りの補正はしていない）
  deepKm: 300,                       // 深い地震とする深さ（km）。これより深い本震（dep > deepKm）を、画面では塗りつぶさない丸で描く
  lineNoDeep: 1,                     // 1 = 深い地震を線に入れない（主の条件。作業記録 §88）。0 = 深さに関係なく使う。深さ（dep）のない地震は浅い扱い
  // 包括の線（ユーザーの指定、2026-11-18：人が見て線に見える並びを、漏らさずに線として出す）。
  //   主の条件の線（chains）とは別に、広い探し方（遅い線ほど長い間隔・帯の幅の候補を増やす・線の確率の上限をゆるめる）でもう一度探して、
  //   主の条件にない線を inclChains として返す。画面では細い線で描く。主の条件の本数・検定には数えない。
  //   初期値は、Node.js では 0（検定のスクリプトの時間と結果を変えない）、画面では 1（lab_core.js の CHAIN_DEFAULTS）
  lineInclOn: 0,
  // 2026-11-18 に絞った（ユーザーの指定：目で選んだグループがなるべく入る形で、ゆるい条件を限界まで絞って本数を減らす。作業記録 §97）。
  //   絞る前：6,000 km・帯 700 まで・p 0.1・150〜700 km/年・点検で足す（包括の線 約 2,500 本）。
  //   今：11 グループのうち 8 つが探し方だけで入る所まで絞った（包括の線 約 330 本）。入らないグループは、目で選んだ並びそのものを線として足す（pinSets）
  inclMode: "stones",                // 包括の線の探し方："stones" = 飛び石の並び（lib/stone_lines.js。人が線に見る並びの決まりで探す。§98）、"band" = 帯で探す（§97 まで）
  inclRelPct: 21,                    // 包括（飛び石）：まっすぐさ。直線からのずれが、歩幅の平均のこの % 以内
  inclClearKm: 500,                  // 包括（飛び石）：割り込みを見る幅（km）。並びの間の時期に、直線からこの距離の中に、ほかの本震がないこと
  inclGapYr: 10,                     // 包括：次の地震まで待てる年数（年）。ユーザーの指定（2026-11-18）：4 年にこだわらず 10 年にする。主の条件（4 年）は変えない
  inclGapKm: 0,                      // 包括：次の地震までに線が進んでよい距離（km）。0 = 使わない（年数だけで決める）。0 より大きいと、待てる年数 = max(inclGapYr, この距離 ÷ 速さ)
  inclWList: "50,100,150,270,400",   // 包括：帯の幅の候補（±km）
  inclMaxP: 0.04,                    // 包括：線の確率の上限
  inclVMin: 200, inclVMax: 540,      // 包括：線の速さ |V|（km/年）の範囲。0 = 絞らない（11 グループは 208〜535）
  inclMonotone: 1,                   // 包括：線の上で位置の順が入れ替わる地震を外す（1/0。ユーザーの指定、2026-11-18）。線の向きに沿って順に進む地震だけを残す
  inclAudit: 0,                      // 包括：接続漏れの点検（lib/chain_audit.js）で見つかった並びを、線として足す（1/0）。足した線は fromAudit = true。
                                     //   0 のときも点検はして、線になっていない並びの数を返す（足すと、線が 1,000 本以上増える）
  lineShowDeep: 1,                   // 1 = lineNoDeep が 1 のときも、深い地震を含む線を別に探して返す（deepChains。主の条件の本数には数えない）
  lineShowVMin: 0, lineShowVMax: 0,  // 表示する線の速さ |V|（km/年）の範囲。0 = 絞らない。線を探す範囲（lineVMin〜lineVMax）は変えず、
                        //   探し終えた後に絞る（論文の「速さの帯ごとの本数」と同じ数え方。2026-11-17）
  midDmLo: 1.0, midDmHi: 2.0,  // 中間点の M：大きい方の主な点より、この範囲だけ小さい
  midAbs: 0,            // 1 にすると、中間点の M を主な点との差ではなく、値（midAbsLo〜midAbsHi）で決める
  midAbsLo: 6.7, midAbsHi: 7.2,  // §30：波が現れたのは M6.7〜7.2
  midMinMag: 5.5,       // 中間点に使う地震の最小 M（データの下限）
  midEndKm: 270,        // 両端の主な点から、この距離以内を「両端の近く」とする
  midEndMode: 1,        // 両端の近くの扱い（0 = 数えない、1 = 端からの速さが線の速さに近ければ数える）
  midConeTol: 0.3,      // 両端の近くで認める速さのずれ（±割合）
  midConeFloorKm: 30,   // 両端の近くで認める位置のずれの最低（km。震源の位置の誤差のため）
  midExcludeOwn: 1,     // 両端の近くで、その端の主な点の余震・前震（ETAS v4.2 の親がその主な点）は数えない（1 = 数えない）
  midWeight: 0,         // 中間点の重み（0 = 1 件 1 点、1 = 珍しさ log10(1 / 年間発生率)）
  // 拡張グループ（ユーザーの案、2026-10-25）：主グループの直線を前後に延ばし、N 歩先までの M ≥ lineMagMin の本震を探す。
  //   その間を M ≥ extConnMinMag の地震（繋ぎ）でつなげたら、拡張グループに入れる。1 歩は主グループの地震の間隔の平均
  extOn: 1,             // 拡張グループを探す（1/0）
  extMaxSteps: 10,      // 何歩先まで探すか（N）
  extConnMinMag: 6.0,   // 繋ぎに使う地震の最小 M（分類は問わない）
  extGapSteps: 1.5,     // 繋ぎどうしの間隔の上限（歩）
  extExcludeOwn: 1,     // 両端の地震自身の余震・前震は繋ぎにしない（1/0）
  extWiden: 1,          // k 歩先を探すときは、帯の幅も k 倍に広げる（1/0。ユーザーの仕様「N 倍まで検索」、2026-10-25）
  ringKm: 45487.6,      // 環太平洋の 1 周（km）
  ringOpen: 0,          // 1：チリとニュージーランドのつなぎ目で切り、位置を開いた線として扱う（作業記録 §63）
};

const circ = (d, L) => ((d + L / 2) % L + L) % L - L / 2;

// ---- 偶然の場合の期待値（scripts/analysis/line_poisson_scan.py の Model と同じ考え方）----
// 位置：50 km の箱を ±300 km でならす（円の上。open のときは線の外へ回さない）。時刻：0.05 年の格子を ±1 年でならす。
function buildModel(ts, xs, L, open = false) {
  const nb = Math.round(L / 50), h = new Float64Array(nb);
  for (const x of xs) h[Math.min(nb - 1, Math.floor((((x % L) + L) % L) / L * nb))]++;
  const hs = new Float64Array(nb);
  for (let i = 0; i < nb; i++) if (h[i]) for (let k = -18; k <= 18; k++) {
    if (open && (i + k < 0 || i + k >= nb)) continue;
    hs[(i + k + nb) % nb] += h[i] * Math.exp(-0.5 * (k * 50 / 300) ** 2);
  }
  const tot = hs.reduce((a, b) => a + b, 0), cdf = new Float64Array(nb + 1);
  for (let i = 0; i < nb; i++) cdf[i + 1] = cdf[i] + hs[i] / tot;
  const DT = 0.05, t0 = Math.min(...ts) - 1, t1 = Math.max(...ts) + 1, ng = Math.ceil((t1 - t0) / DT) + 1;
  const ht = new Float64Array(ng);
  for (const t of ts) ht[Math.min(ng - 1, Math.round((t - t0) / DT))]++;
  const ft = new Float64Array(ng);
  for (let i = 0; i < ng; i++) if (ht[i]) for (let k = -40; k <= 40; k++) { const j = i + k; if (j >= 0 && j < ng) ft[j] += ht[i] * Math.exp(-0.5 * (k * DT) ** 2); }
  const ftot = ft.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ng; i++) ft[i] /= ftot;
  const F = y => { if (open && (y <= 0 || y >= L)) return y <= 0 ? 0 : 1; const q = Math.floor(y / L), r = y - q * L, p = r / L * nb, i = Math.min(nb - 1, Math.floor(p)); return q + cdf[i] + (cdf[i + 1] - cdf[i]) * (p - i); };
  // 線 x = x0 + V (t − tA) の ±W の帯に、[ta, tb] の間に入る割合。W は数か、時刻 t の関数（くさびのとき）
  const frac = (x0, tA, V, W, ta, tb) => {
    if (tb <= ta) return 0;
    let s = 0;
    for (let i = Math.max(0, Math.ceil((ta - t0) / DT)); i < ng; i++) {
      const t = t0 + i * DT; if (t > tb) break;
      const c = x0 + V * (t - tA), w = typeof W === "function" ? W(t) : W;
      s += ft[i] * (F(c + w) - F(c - w));
    }
    return s;
  };
  return { frac };
}
function poissonSf(k, mu) {   // P(K ≥ k)
  if (k <= 0) return 1;
  let term = Math.exp(-mu), cdf = term;
  for (let i = 1; i < k; i++) { term *= mu / i; cdf += term; }
  return Math.max(0, 1 - cdf);
}
const weightOf = (e, P) => P.midWeight ? Math.log10(1 / Math.max(e.rate ?? 1 / 45, 1 / 45)) : 1;

// mains：チェーン検索に入る本震（近い地震をまとめた後）。all：環太平洋の全地震（中間点の候補、分類は問わない）
// 帯の幅 P.lineW の 1 通りで線を探す。返すのは、絞り込む前の全部の線と、主な点の列 M
function findLines(mains, all, P) {
  const L = P.ringKm, W = P.lineW, gapMax = P.lineSkip * P.lineStepYr;
  const cd = P.ringOpen ? d => d : d => circ(d, L);
  // 速さ V の線で許す間隔（年）。lineGapKm = 0 なら、速さによらず gapMax
  const gapFor = V => P.lineGapKm > 0 ? Math.max(gapMax, P.lineGapKm / Math.abs(V)) : gapMax;
  const gapSeed = P.lineGapKm > 0 ? Math.max(gapMax, P.lineGapKm / P.lineVMin) : gapMax;   // 種の 2 点を探す範囲（一番遅い線の間隔）
  const M = mains.filter(e => e.mag >= P.lineMagMin && e.x != null).sort((a, b) => a.t - b.t);
  const mainIds = new Set(M.map(e => e.id));
  const pool = all.filter(e => e.mag >= P.midMinMag && e.x != null && !mainIds.has(e.id)).sort((a, b) => a.t - b.t);
  if (M.length < P.lineMinMain) return { lines: [], M };
  const mMain = buildModel(M.map(e => e.t), M.map(e => e.x), L, !!P.ringOpen);
  const mPool = buildModel(pool.map(e => e.t), pool.map(e => e.x), L, !!P.ringOpen);
  const poolMags = pool.map(e => e.mag).sort((a, b) => a - b);
  const countMag = (lo, hi) => upper(poolMags, hi + 1e-9) - lower(poolMags, lo - 1e-9);
  const pt = pool.map(e => e.t);
  // 区間（§77）：lineRupture = 1 のとき、主な点を震央の 1 点ではなく、基準線に沿った区間 [x − rlo, x + rhi] とする。
  // rlo・rhi（km）が本震に付いていればそれ（USGS の断層モデル）、なければ経験式の断層長の半分 L(M)/2、L = 10^(−2.44 + 0.59 M)
  const halfLen = m => 0.5 * 10 ** (-2.44 + 0.59 * m);
  const ext = e => P.lineRupture && mainIds.has(e.id) ? [e.rlo ?? halfLen(e.mag), e.rhi ?? halfLen(e.mag)] : [0, 0];
  // 線 c からのずれ（区間の端から測る。区間が線をまたぐときは 0 以下）
  const excess = (e, c) => { const d = cd(e.x - c), [lo, hi] = ext(e); return d >= 0 ? d - lo : -d - hi; };
  // 期待値 E 用：主な点の区間の幅（前後の平均）を 10 km 刻みでまとめた数
  const extGroups = new Map();
  for (const e of M) { const [lo, hi] = ext(e), h = Math.round((lo + hi) / 2 / 10) * 10; extGroups.set(h, (extGroups.get(h) ?? 0) + 1); }

  // 場所の数（作業記録 §99、ユーザーの決定 2026-11-18：2 か所しかない並びを、未来永劫、線として扱わない）。
  // 震源域（位置のまわりの区間。断層モデルがあればその長さ、なければ経験式の断層長の半分ずつ）が重なる地震は、同じ 1 か所とする。重なりは次々につなげる。
  // 線には、場所が lineMinMain（3）か所以上要る。線の確率も、地震の数ではなく場所の数で計算する
  const span = e => { const d = [e.rlo ?? halfLen(e.mag), e.rhi ?? halfLen(e.mag)]; return d; };
  function placeCount(ms) {
    const n = ms.length, par = ms.map((_, i) => i), find = i => par[i] === i ? i : (par[i] = find(par[i]));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const d = cd(ms[j].x - ms[i].x), [li, hi] = span(ms[i]), [lj, hj] = span(ms[j]);
      if (d >= 0 ? d < hi + lj : -d < li + hj) par[find(i)] = find(j);   // j が i の ＋側：i の ＋側の長さ + j の −側の長さ より近ければ重なる
    }
    return new Set(ms.map((_, i) => find(i))).size;
  }
  // 順序（作業記録 36 節）：時刻の順に並んだ本震 ms が、速さ V の向きに順に進んでいるか。
  // 隣り合う 2 件が同じ 1 か所（震源域が重なる。placeCount と同じつなげ方）なら問わない。別の場所なら、後の本震の位置は V の向きに進んでいなければならない
  function inOrder(ms, V) {
    const n = ms.length, par = ms.map((_, i) => i), find = i => par[i] === i ? i : (par[i] = find(par[i]));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const d = cd(ms[j].x - ms[i].x), [li, hi] = span(ms[i]), [lj, hj] = span(ms[j]);
      if (d >= 0 ? d < hi + lj : -d < li + hj) par[find(i)] = find(j);
    }
    for (let i = 1; i < n; i++) if (find(i) !== find(i - 1) && Math.sign(V) * cd(ms[i].x - ms[i - 1].x) <= 0) return false;
    return true;
  }
  // 骨格（作業記録 36 節、ユーザーの決定 2026-11-23「派生的に発生している M7.5 以上は主グループに入れてよい」）：
  // 時刻の順に並んだ本震 ms のうち、速さ V の向きに順に進む一番長い並び。同じ 1 か所（震源域が重なる）の本震は続けて入れてよい。
  // 骨格に入らない本震（逆向きに入った本震）は「派生の本震」として線に残すが、場所の数と線の確率には数えない
  function backbone(ms, V) {
    const n = ms.length, par = ms.map((_, i) => i), find = i => par[i] === i ? i : (par[i] = find(par[i])), s = Math.sign(V);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const d = cd(ms[j].x - ms[i].x), [li, hi] = span(ms[i]), [lj, hj] = span(ms[j]);
      if (d >= 0 ? d < hi + lj : -d < li + hj) par[find(i)] = find(j);
    }
    const len = new Array(n).fill(1), prev = new Array(n).fill(-1);
    let best = 0;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < j; i++) if ((find(i) === find(j) || s * cd(ms[j].x - ms[i].x) > 0) && len[i] + 1 > len[j]) { len[j] = len[i] + 1; prev[j] = i; }
      if (len[j] > len[best]) best = j;
    }
    const out = [];
    for (let k = best; k >= 0; k = prev[k]) out.unshift(ms[k]);
    return out;
  }
  // 線（x0, tA, V）を、主な点 si から前と後ろの両方へたどる。帯の幅は Wb
  function walk(si, x0, tA, V, Wb) {
    const on = e => excess(e, x0 + V * (e.t - tA)) <= Wb;
    // 端の主な点 Q からの速さが、線の速さ V に近いか（s = 1：Q のあと、s = −1：Q の前）
    const inCone = (Q, e, s) => {
      const dt = s * (e.t - Q.t), d = s * cd(e.x - Q.x);
      return dt > 0 && Math.abs(d - V * dt) <= Math.max(P.midConeTol * Math.abs(V) * dt, P.midConeFloorKm);
    };
    const midsBetween = (A, B) => {      // A（前）と B（後ろ）の間の中間点
      const big = Math.max(A.mag, B.mag), out = [];
      if (!P.lineMids) return { mids: out, lo: 0, hi: -1 };   // 主グループだけのとき
      const lo = P.midAbs ? P.midAbsLo : big - P.midDmHi, hi = P.midAbs ? P.midAbsHi : big - P.midDmLo;
      for (let q = lower(pt, A.t); q < pool.length && pool[q].t < B.t; q++) {
        const e = pool[q];
        if (e.t <= A.t || e.mag < lo || e.mag > hi) continue;
        const nearA = Math.abs(cd(e.x - A.x)) <= P.midEndKm, nearB = Math.abs(cd(e.x - B.x)) <= P.midEndKm;
        if (nearA || nearB) {
          if (!P.midEndMode) continue;
          if (nearA && (!inCone(A, e, 1) || (P.midExcludeOwn && e.par === A.id))) continue;
          if (nearB && (!inCone(B, e, -1) || (P.midExcludeOwn && e.par === B.id))) continue;
        } else if (!on(e)) continue;
        out.push(e);
      }
      return { mids: out, lo, hi };
    };
    // A・中間点・B の隣どうしの間隔が、lineSkip 個先までに収まるか
    const linked = (A, B, mids) => {
      const seq = [A.t, ...mids.map(e => e.t), B.t];
      for (let i = 1; i < seq.length; i++) if (seq[i] - seq[i - 1] > gapFor(V)) return false;
      return true;
    };
    const seq = [si];
    for (let k = si + 1, a = si; k < M.length && M[k].t - M[si].t <= P.lineMaxSpanYr; k++) {
      if (!on(M[k])) continue;
      if (!linked(M[a], M[k], midsBetween(M[a], M[k]).mids)) break;
      seq.push(k); a = k;
    }
    for (let k = si - 1, a = si; k >= 0 && M[seq.at(-1)].t - M[k].t <= P.lineMaxSpanYr; k--) {
      if (!on(M[k])) continue;
      if (!linked(M[k], M[a], midsBetween(M[k], M[a]).mids)) break;
      seq.unshift(k); a = k;
    }
    const mains_ = seq.map(k => M[k]), mids = [], gaps = [];
    for (let i = 1; i < mains_.length; i++) {
      const g = midsBetween(mains_[i - 1], mains_[i]);
      mids.push(...g.mids); gaps.push({ A: mains_[i - 1], b: mains_[i], lo: g.lo, hi: g.hi });
    }
    return { mains: mains_, mids, gaps };
  }
  // 主な点に最小二乗で直線を引き直す（円の上の位置を、線の近くで 1 本につなげてから）
  function refit(ms, x0, tA, V) {
    const t = ms.map(e => e.t), u = ms.map(e => (x0 + V * (e.t - tA)) + cd(e.x - (x0 + V * (e.t - tA))));
    const n = t.length, mt = t.reduce((a, b) => a + b, 0) / n, mu = u.reduce((a, b) => a + b, 0) / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { sxy += (t[i] - mt) * (u[i] - mu); sxx += (t[i] - mt) ** 2; syy += (u[i] - mu) ** 2; }
    const V2 = sxx > 0 ? sxy / sxx : V;
    const r2 = sxx > 0 && syy > 0 ? (sxy * sxy) / (sxx * syy) : 1;
    return { x0: mu + V2 * (tA - mt), V: V2, r2 };
  }

  // 決まった地震の並び（P._forEventSets：id の配列の配列）に線を引く場合（linesForEventSets）：並びごとに、その地震だけに直線を当てはめ、
  // 全部が帯（±W）に入れば、ふつうの線と同じ式で、偶然の期待値 E と線の確率 p を出す。帯に入らなければ null
  if (P._forEventSets) {
    const byId = new Map(M.map(e => [e.id, e]));
    const one = ids => {
      const s = ids.map(id => byId.get(id)).filter(Boolean).sort((a, b) => a.t - b.t);
      if (s.length < 2 || s.length < ids.length || s.at(-1).t <= s[0].t) return null;
      // はじめの速さ：隣どうしの位置の差を足して決める（最初と最後の差だけで決めると、半周を超えて進む長い並びで、向きを取り違える）
      let dxSum = 0; for (let q = 1; q < s.length; q++) dxSum += cd(s[q].x - s[q - 1].x);
      const tA = s[0].t, f = refit(s, s[0].x, tA, dxSum / (s.at(-1).t - tA));
      if (Math.max(...s.map(e => excess(e, f.x0 + f.V * (e.t - tA)))) > W) return null;
      const tS = tA, tE = s.at(-1).t;
      const E = P.lineRupture ? [...extGroups].reduce((a, [h, n]) => a + n * mMain.frac(f.x0, tA, f.V, W + h, tS, tE), 0) : M.length * mMain.frac(f.x0, tA, f.V, W, tS, tE);
      const places = placeCount(P.lineOrdered === 2 ? backbone(s, f.V) : s);   // lineOrdered = 2：場所の数は骨格だけで数える
      if (places < P.lineMinMain) return null;   // 3 か所に満たない並びは、線にしない
      if (P.lineOrdered === 1 && !inOrder(s, f.V)) return null;   // 位置の順番が入れ替わる並びは、線にしない
      return { mains: s, mids: [], x0: f.x0, tA, V: f.V, r2: f.r2, E, p: poissonSf(places, E), midE: 0, midW: 0, W, places };
    };
    return { lines: P._forEventSets.map(one), M };
  }
  const found = new Map();
  for (let i = 0; i < M.length; i++) {
    for (let j = i + 1; j < M.length && M[j].t - M[i].t <= gapSeed; j++) {
      const dt = M[j].t - M[i].t; if (dt <= 0) continue;
      const V = cd(M[j].x - M[i].x) / dt;
      if (Math.abs(V) < P.lineVMin || Math.abs(V) > P.lineVMax) continue;
      if (dt > gapFor(V)) continue;
      // 2 点を通る線は両端の点を通るので、ちょうどよい線から帯の幅ほどずれる。最初は帯を lineSeedWMult 倍に広げて拾う
      // 当てはめ直すと、線は残った点に引っぱられる。そこで、全部の点が帯（±W）に入るまで、一番ずれた点を 1 つずつ外す
      const trim = (ms, f0) => {
        let s = ms.slice(), f = f0;
        while (s.length >= P.lineMinMain) {
          f = refit(s, f.x0, M[i].t, f.V);
          const res = s.map(e => Math.max(excess(e, f.x0 + f.V * (e.t - M[i].t)), 0));
          const k = res.indexOf(Math.max(...res));
          if (res[k] <= W) return { s, f };
          if (s[k] === M[i]) return null;          // 出発の点が外れるなら、この種からは作らない
          s.splice(k, 1);
        }
        return null;
      };
      let w = walk(i, M[i].x, M[i].t, V, P.lineSeedWMult * W);
      if (w.mains.length < P.lineMinMain) continue;
      let tr = trim(w.mains, { x0: M[i].x, V });
      if (!tr) continue;
      let f = tr.f;
      for (let it = 0; it < 2; it++) {               // 当てはめた線で、決めた幅でたどり直す（点が増えることがある）
        if (Math.abs(f.V) < P.lineVMin || Math.abs(f.V) > P.lineVMax) { tr = null; break; }
        w = walk(i, f.x0, M[i].t, f.V, W);
        tr = trim(w.mains, f);
        if (!tr) break;
        f = tr.f;
      }
      if (!tr || Math.abs(f.V) < P.lineVMin || Math.abs(f.V) > P.lineVMax) continue;
      w = walk(i, f.x0, M[i].t, f.V, W);
      if (w.mains.length < P.lineMinMain) continue;
      const key = w.mains.map(e => e.id).join(",");
      if (found.has(key)) continue;
      const tS = w.mains[0].t, tE = w.mains.at(-1).t;
      const E = P.lineRupture ? [...extGroups].reduce((a, [h, n]) => a + n * mMain.frac(f.x0, M[i].t, f.V, W + h, tS, tE), 0)
                              : M.length * mMain.frac(f.x0, M[i].t, f.V, W, tS, tE);
      const places = placeCount(P.lineOrdered === 2 ? backbone(w.mains, f.V) : w.mains);   // lineOrdered = 2：場所の数は骨格だけで数える
      if (places < P.lineMinMain) continue;      // 3 か所に満たない並びは、線にしない
      if (P.lineOrdered === 1 && !inOrder(w.mains, f.V)) continue;   // 位置の順番が入れ替わる並びは、線にしない
      const p = poissonSf(places, E);
      // 中間点の期待値：区間ごとに、その M の範囲の地震の数 × 帯に入る割合。
      // 両端の近く（midEndKm の分の時間）は、数えないなら 0、速さで判定するなら端を頂点にしたくさびに入る割合
      const cut = P.midEndKm / Math.max(Math.abs(f.V), 1e-9);
      const cone = Q => t => Math.max(P.midConeTol * Math.abs(f.V) * Math.abs(t - Q.t), P.midConeFloorKm);
      let midE = 0;
      for (const g of P.lineMids ? w.gaps : []) {
        const n = countMag(g.lo, g.hi);
        midE += n * mPool.frac(f.x0, M[i].t, f.V, W, g.A.t + cut, g.b.t - cut);
        if (P.midEndMode) midE += n * (mPool.frac(g.A.x, g.A.t, f.V, cone(g.A), g.A.t, Math.min(g.A.t + cut, g.b.t)) +
                                       mPool.frac(g.b.x, g.b.t, f.V, cone(g.b), Math.max(g.b.t - cut, g.A.t), g.b.t));
      }
      const midW = w.mids.reduce((s, e) => s + weightOf(e, P), 0);
      found.set(key, { mains: w.mains, mids: w.mids, x0: f.x0, tA: M[i].t, V: f.V, r2: f.r2, E, p, midE, midW, places });
    }
  }
  return { lines: [...found.values()].map(l => ({ ...l, W })), M };
}
// 帯の幅の候補（lineWList。空なら lineW の 1 通り）。「270,400,700」のように書く
const widthList = P => { const ws = String(P.lineWList ?? "").split(/[,\s、]+/).map(Number).filter(w => w > 0); return ws.length ? [...new Set(ws)] : [P.lineW]; };
// mains：チェーン検索に入る本震（近い地震をまとめた後）。all：環太平洋の全地震（中間点の候補、分類は問わない）
// 帯の幅の候補が 2 つ以上のとき（ユーザーの指定、2026-11-17）：幅ごとに線を探して 1 つに集める。帯を広げると偶然に入る地震の見込み E が増えて
//   p は大きくなるが、乗る地震が増えれば p は小さくなる。この 2 つの釣り合いを p で比べ、同じ地震の並びは p が一番小さい幅のものを残す。
//   短い線が、もっと p の小さい長い線（幅は違ってよい）の一部なら、短い線を除く
function detectLines(mains, all, P) {
  const byKey = new Map();
  let M = [];
  for (const W of widthList(P)) {
    const r = findLines(mains, all, { ...P, lineW: W });
    M = r.M;
    for (const l of r.lines) { const key = l.mains.map(e => e.id).join(","), o = byKey.get(key); if (!o || l.p < o.p) byKey.set(key, l); }
  }
  // 主な点の並びが、もっと p の小さい線の一部になっているものは除く
  let lines = [...byKey.values()].filter(l => l.p <= P.lineMaxP).sort((a, b) => a.p - b.p || b.mains.length - a.mains.length);
  const kept = [];
  for (const l of lines) {
    const ids = new Set(l.mains.map(e => e.id));
    if (kept.some(k => k.mains.length > l.mains.length && [...ids].every(id => k._ids.has(id)))) continue;
    l._ids = ids; kept.push(l);
  }
  const shown = kept.filter(l => (!P.lineShowVMin || Math.abs(l.V) >= P.lineShowVMin) && (!P.lineShowVMax || Math.abs(l.V) < P.lineShowVMax));
  const chains = shown.map((l, i) => toChain(l, i, P));
  if (P.extOn) for (const c of chains) c.ext = extendLine(c, M, all, { ...P, lineW: c.W });
  return chains;
}
// 決まった地震の並び（sets：id の配列の配列）に線を引く。帯の幅の候補ごとに当てはめ、線の確率が一番小さい幅のものを返す（どの幅にも入らなければ null）。
// 使い道：接続漏れの点検で見つかった並びを線として足す（lab_core.js）、画面で選んだ地震の並びを調べる
function linesForEventSets(mains, all, P, sets) {
  const best = sets.map(() => null);
  for (const W of widthList(P)) {
    const ls = findLines(mains, all, { ...P, lineW: W, _forEventSets: sets }).lines;
    ls.forEach((l, k) => { if (l && (!best[k] || l.p < best[k].p)) best[k] = l; });
  }
  return best.map(l => l ? toChain(l, -1, P) : null);
}
const lineForEvents = (mains, all, P, ids) => linesForEventSets(mains, all, P, [ids])[0];
// 拡張グループ：主グループ c の直線の速さで、両端から前後に延ばす
//   extWiden = 1：今の端の地震を起点に、同じ速さの線を引き、k 歩先では帯の幅を W × k にする（ユーザーの仕様「N 倍まで検索」）。
//     つないだら、その地震を新しい起点にして k を数え直す（遠くへ行くほど幅が広がり続けないように）。
//   extWiden = 0：主グループの直線の帯（±W）のまま延ばす。
function extendLine(c, M, all, P) {
  const L = P.ringKm, W = P.lineW, ln = c.line, ev = c.events;
  const cd = P.ringOpen ? d => d : d => circ(d, L);
  const step = ev.length > 1 ? (ev.at(-1).t - ev[0].t) / (ev.length - 1) : P.lineStepYr;
  const inGroup = new Set(ev.map(e => e.id));
  const onFrom = (end, e) => {
    if (!P.extWiden) return Math.abs(cd(e.x - (ln.x0 + ln.V * (e.t - ln.tA)))) <= W;
    const k = Math.abs(e.t - end.t) / step;
    return Math.abs(cd(e.x - (end.x + ln.V * (e.t - end.t)))) <= W * Math.max(1, k);
  };
  const conn0 = all.filter(e => e.x != null && e.mag >= P.extConnMinMag && !inGroup.has(e.id)).sort((a, b) => a.t - b.t);
  const big0 = M.filter(e => !inGroup.has(e.id)).sort((a, b) => a.t - b.t);
  const out = { step, before: [], after: [] };   // before・after：[{ main, conns: [...] }]（端から外へ向かう順）
  const used = new Set();
  for (const dir of [1, -1]) {
    let end = dir > 0 ? ev.at(-1) : ev[0];
    for (;;) {
      // 今の端から N 歩先までで、帯の中にある一番近い M ≥ lineMagMin の本震
      const cand = big0.filter(e => !used.has(e.id) && dir * (e.t - end.t) > 0 && dir * (e.t - end.t) <= P.extMaxSteps * step && onFrom(end, e))
        .sort((a, b) => dir * (a.t - b.t));
      let linked = null;
      for (const E of cand) {
        const lo = Math.min(end.t, E.t), hi = Math.max(end.t, E.t);
        const own = e => P.extExcludeOwn && (e.par === end.id || e.par === E.id);
        const cs = conn0.filter(e => e.t > lo && e.t < hi && e.id !== E.id && !used.has(e.id) && !own(e) && onFrom(end, e));
        const seq = [end.t, ...cs.map(e => e.t).sort((a, b) => dir * (a - b)), E.t];
        let ok = true;
        for (let i = 1; i < seq.length; i++) if (Math.abs(seq[i] - seq[i - 1]) > P.extGapSteps * step) { ok = false; break; }
        if (ok) { linked = { main: E, conns: cs.sort((a, b) => dir * (a.t - b.t)) }; break; }
      }
      if (!linked) break;
      (dir > 0 ? out.after : out.before).push(linked);
      used.add(linked.main.id); linked.conns.forEach(e => used.add(e.id));
      end = linked.main;
    }
  }
  out.mains = [...out.before, ...out.after].map(x => x.main);
  out.conns = [...out.before, ...out.after].flatMap(x => x.conns);
  // 描く線：主グループの端から、繋ぎを通って、拡張の本震まで（向きごと）
  out.paths = [[ev[0], out.before], [ev.at(-1), out.after]].filter(([, xs]) => xs.length)
    .map(([e0, xs]) => [e0, ...xs.flatMap(x => [...x.conns, x.main])]);
  return out;
}
function toChain(l, i, P) {
  const ev = l.mains;
  return {
    chainId: i, kind: "line", events: ev, mids: [...l.mids].sort((a, b) => a.t - b.t), length: ev.length,
    year_start: ev[0].t, year_end: ev.at(-1).t, seg_start: ev[0].seg, seg_end: ev.at(-1).seg,
    V_fit: l.V, r2: l.r2, mag_max: Math.max(...ev.map(e => e.mag)),
    line: { x0: l.x0, tA: l.tA, V: l.V, t1: ev[0].t, t2: ev.at(-1).t, ringKm: P.ringKm },
    W: l.W,   // この線を見つけた帯の幅（±km）
    places: l.places,   // 場所の数（震源域が重なる地震は 1 か所。§99）
    p: l.p, E: l.E, n_mid: l.mids.length, midE: l.midE, midW: l.midW,
  };
}
function lower(a, x) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; }
function upper(a, x) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= x) lo = m + 1; else hi = m; } return lo; }

// 線を描くための点の列（1 周を越えるところで切る）
function linePath(line, step = 0.2) {
  const xs = [], ts = [], L = line.ringKm;
  let prev = null;
  for (let t = line.t1; t <= line.t2 + 1e-9; t += step) {
    const x = (((line.x0 + line.V * (t - line.tA)) % L) + L) % L;
    if (prev != null && Math.abs(x - prev) > L / 2) { ts.push(null); xs.push(null); }
    ts.push(t); xs.push(x); prev = x;
  }
  return { ts, xs };
}

const api = { LINE_DEFAULTS, detectLines, linePath, extendLine, lineForEvents, linesForEventSets };   // extendLine：拡張の条件を変えて数え直すため（line_null_stats.cjs --ext-map、§90）
if (typeof module !== "undefined" && module.exports) module.exports = api;
else root.LineDetect = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
