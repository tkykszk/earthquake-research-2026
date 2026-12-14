// 本震フィルタ（窓の中）とチェーン検索（環太平洋全体）をつなぐ計算。画面と evaluate.cjs の両方で使う。
// ring: 環太平洋の M5.5 以上（/api/ring）。各要素は { id, cls(1=本震,2=余震,4=前震), t(年), x(環太平洋の位置 km), mag, lat, lon, rate, ... }
// チェーン検索に入れるのは M6 以上の本震（今までと同じ）。M5.5〜5.9 は、直線の方式の中間点にだけ使う。
(function (root) {
const NODE = typeof module !== "undefined" && module.exports;
const CD = NODE ? require("./chain_detect.js") : root.ChainDetect;
const LD = NODE ? require("./line_detect.js") : root.LineDetect;
const CA = NODE ? require("./chain_audit.js") : root.ChainAudit;
const BL = NODE ? require("./line_bundle.js") : root.LineBundle;
const SL = NODE ? require("./stone_lines.js") : root.StoneLines;
const INPUT_MIN_MAG = 6.0;
// 画面の初期値：直線の方式（line）。今までの自己相似（self_sim）・Gamma（gamma）は detector を変えると使える
// 包括の線（lineInclOn）は、画面では初期値 1、Node.js では 0（検定のスクリプトは主の条件の線だけを数えるので、時間と結果を変えない）
const CHAIN_DEFAULTS = { ...CD.CHAIN_DEFAULTS, ...LD.LINE_DEFAULTS, detector: "line", ...(NODE ? {} : { lineInclOn: 1 }) };
const CLS_CODE = { mainshock: 1, aftershock: 2, foreshock: 4, independent: null };

// チェーン検索に入れる本震の一覧。窓の中の地震は、やり直した分類（overrides: id → 分類名）で置き換える。
function chainInput(ring, overrides, minMag = INPUT_MIN_MAG) {
  const out = [];
  for (const e of ring) {
    if ((e.mr ?? e.mag) < minMag) continue;   // mag は 1 けたに丸めてあるので、丸める前の mr で比べる
    const cls = overrides && overrides.has(e.id) ? CLS_CODE[overrides.get(e.id)] : e.cls;
    if (cls === 1) out.push(e);
  }
  return out;
}

// all：環太平洋の全地震（直線の方式の中間点の候補。分類は問わない）。省くと input を使う
function runChains(input, params, all) {
  const p = JSON.parse(JSON.stringify(params));  // detectChains は params に途中の数を書き込む
  if (p.detector === "line") {
    // 深い地震を線に入れない（lineNoDeep）：線に使う本震と、中間点・拡張の候補の両方から、深さが deepKm を超える地震を除く。
    // 深さ（dep）のないデータ（run_rawd_261112 まで）と、深い地震を除いてあるデータ（run_rawd_261118 から）では、何も変わらない
    let deep = [];   // 線に入れなかった深い本震（画面では、塗りつぶさない丸で描く）
    const input0 = input, all0 = all;   // 深い地震を除く前（deepChains を探すときに使う）
    if (p.lineNoDeep && p.deepKm > 0) {
      const shallow = e => !(e.dep != null && e.dep > p.deepKm);
      deep = input.filter(e => !shallow(e));
      input = input.filter(shallow); all = (all || input).filter(shallow);
    }
    const merged = CD.mergeDoublets(input, p);
    p._n_input = input.length; p._n_after_merge = merged.length;
    const chains = LD.detectLines(merged, all || input, p);
    // 深い地震を含む線（lineShowDeep）：深い地震を入れたデータでもう一度探し、深い地震を 1 件以上含む線だけを deepChains として返す。
    // 画面では、深い地震を塗りつぶさない丸で描き、線は実線で描く（ユーザーの指定、2026-11-18）。chains（主の条件の線）には入れないので、本数や検定の数え方は変わらない。
    // 深い地震がデータにないとき（deep が空）は、探さない
    let deepChains = [];
    if (deep.length && p.lineShowDeep) {
      const deepIds = new Set(deep.map(e => e.id));
      deepChains = LD.detectLines(CD.mergeDoublets(input0, p), all0 || input0, p).filter(c => c.events.some(e => deepIds.has(e.id)));
      for (const c of deepChains) c.hasDeep = true;
    }
    // 包括の線（lineInclOn）：広い探し方でもう一度探し、主の条件の線と同じ地震の並びのものを除いて inclChains として返す。拡張グループは付けない
    let inclChains = [], audit = null;
    if (p.lineInclOn) {
      const pi = { ...p, lineSkip: (p.inclGapYr || p.lineSkip * p.lineStepYr) / p.lineStepYr, lineGapKm: p.inclGapKm, lineWList: p.inclWList, lineMaxP: p.inclMaxP, lineShowVMin: p.inclVMin, lineShowVMax: p.inclVMax, extOn: 0 };
      const have = new Set(chains.map(chainKey));
      if (p.inclMode === "stones") {
        // 飛び石の並び：決まりを満たす並びを全部探し、その地震だけの線にする（偶然の期待値と線の確率は、ふつうの線と同じ式。帯の幅は、全部が入るいちばん狭い候補）
        const sets = SL.findStones(merged.filter(e => e.mag >= p.lineMagMin), p.ringKm, { vMin: p.inclVMin, vMax: p.inclVMax, gapYr: p.inclGapYr, relPct: p.inclRelPct, clearKm: p.inclClearKm });
        inclChains = LD.linesForEventSets(merged, all || input, { ...pi, lineWList: "50,100,150,270,400,700" }, sets).filter(c => c && !have.has(chainKey(c)));
      } else inclChains = LD.detectLines(merged, all || input, pi).filter(c => !have.has(chainKey(c)));
      // 位置の入れ替わりをなくす（inclMonotone）：包括の線ごとに、線の向きに沿って順に進む地震のうち、いちばん長い並びだけを残す。
      // 地震が減った線は、残った地震で直線と線の確率を計算し直す。3 件に満たなくなった線、ほかの線と同じ並びになった線は除く
      let nMono = 0;
      if (p.inclMonotone && p.inclMode !== "stones") {
        const circ = d => ((d + p.ringKm / 2) % p.ringKm + p.ringKm) % p.ringKm - p.ringKm / 2;
        const keep = [], redo = [];
        for (const c of inclChains) {
          const dir = Math.sign(c.line.V) || 1, res = e => circ(e.x - (c.line.x0 + c.line.V * (e.t - c.line.tA)));
          const sq = BL.monotoneSubseq(c.events, dir, p.ringKm, res);
          if (sq.length === c.events.length) keep.push(c); else if (sq.length >= p.lineMinMain) redo.push(sq.map(e => e.id));
        }
        nMono = inclChains.length - keep.length;
        const seen = new Set([...have, ...keep.map(chainKey)]);
        for (const c of LD.linesForEventSets(merged, all || input, pi, redo)) {
          if (!c || seen.has(chainKey(c))) continue;
          seen.add(chainKey(c)); keep.push(c);
        }
        inclChains = keep;
      }
      for (const c of inclChains) c.incl = true;
      // 接続漏れの点検：人が線に見る並び（3 件）のうち、どの線にも含まれないものを、その 3 件の線として足す。
      // audit：点検した並びの数（n）、線の探し方だけでは漏れていた数（missedBefore）、足した後も線にできなかった数（missedAfter）
      // 3 件の並びを足した後に、4 件の並びも同じように点検して足す（4 件が 1 本の線に入っていること）
      // 目で選んだ並び（p.pinSets：[{ name, ids }]。inclusive-group.md）：どの線にも全部は入っていない並びは、その地震だけの線として足す（pinned = 名前）。
      // 探す条件を絞っても、目で選んだ並びは必ず線として出る。帯の幅は 700 km まで、線の確率の上限はなし
      let nPinned = 0;
      for (const g of p.pinSets || []) {
        const inOne = cs => cs.find(c => { const s = new Set(c.events.map(e => e.id)); return g.ids.every(id => s.has(id)); });
        const hit = inOne(chains) || inOne(inclChains);
        if (hit) { hit.pinned = hit.pinned || g.name; continue; }   // 主の条件の線に入っている場合も、名前を付ける（画面で、束ねずに 1 本で出し、名前から移れるようにする）
        const c = LD.lineForEvents(merged, all || input, { ...pi, lineWList: "50,100,150,270,400,700" }, g.ids);
        if (c) { c.incl = true; c.pinned = g.name; c.pinAdded = true; inclChains.push(c); nPinned++; }
      }
      {
        const M = merged.filter(e => e.mag >= p.lineMagMin);
        audit = { byLen: {}, added: !!p.inclAudit, nPinned };
        for (const len of [3, 4]) {
          const a = CA.auditSeqs(M, [...chains, ...inclChains], p.ringKm, {}, len);
          let left = p.inclAudit ? 0 : a.missed.length;
          if (p.inclAudit) for (const c of LD.linesForEventSets(merged, all || input, pi, a.missed.map(m => m.events.map(e => e.id)))) {
            if (c) { c.incl = true; c.fromAudit = true; inclChains.push(c); } else left++;
          }
          audit.byLen[len] = { n: a.n, missedBefore: a.missed.length, missedAfter: left };
          audit.params = a.params;
        }
        audit.nMonotone = nMono;   // 入れ替わりがあって、地震を外した（または除いた）包括の線の数
        audit.n = audit.byLen[3].n; audit.missedBefore = audit.byLen[3].missedBefore; audit.missedAfter = audit.byLen[3].missedAfter;
      }
    }
    return { chains, merged, deep, deepChains, inclChains, audit, params: { ...p, magMin: p.lineMagMin } };   // カバー率などは主な点（M ≥ lineMagMin）で数える
  }
  const chains = CD.detectChains(input, p);
  const merged = CD.mergeDoublets(input, p);
  return { chains, merged, params: p };
}

// カバー率 = チェーンに入った地震 ÷ まとめた後の M≥magMin の地震（scripts/analysis/chain_coverage.cjs と同じ数え方）
function chainMetrics(res, idSet) {
  const { chains, merged, params } = res;
  const elig = merged.filter(e => e.mag >= params.magMin);
  const inChain = new Set();
  for (const c of chains) for (const e of c.events) inChain.add(e.id);
  const m7 = elig.filter(e => e.mag >= 7.0);
  const lens = chains.map(c => c.length);
  const out = {
    n_input: res.params._n_input, n_after_merge: merged.length, n_eligible: elig.length,
    n_chains: chains.length, n_in_chain: inChain.size,
    coverage: elig.length ? inChain.size / elig.length : 0,
    m7_coverage: m7.length ? m7.filter(e => inChain.has(e.id)).length / m7.length : 0,
    n_len5: lens.filter(l => l >= 5).length, n_len8: lens.filter(l => l >= 8).length,
    mean_len: lens.length ? lens.reduce((a, b) => a + b, 0) / lens.length : 0,
    max_len: lens.length ? Math.max(...lens) : 0,
  };
  out.outside = 1 - out.coverage;
  if (idSet) {
    const eligW = elig.filter(e => idSet.has(e.id));
    out.window_eligible = eligW.length;
    out.window_in_chain = eligW.filter(e => inChain.has(e.id)).length;
    out.window_coverage = eligW.length ? out.window_in_chain / eligW.length : null;
    out.window_chains = chains.filter(c => c.events.some(e => idSet.has(e.id))).length;
  }
  return out;
}

const chainKey = c => c.events.map(e => e.id).join(",");

// 2つの検出結果で、同じ地震の並びのチェーンを「同じ」とみなして分ける
function diffChains(base, cur) {
  const bk = new Map(base.chains.map(c => [chainKey(c), c]));
  const ck = new Map(cur.chains.map(c => [chainKey(c), c]));
  return {
    same: [...ck.keys()].filter(k => bk.has(k)).length,
    onlyCur: [...ck].filter(([k]) => !bk.has(k)).map(([, c]) => c),
    onlyBase: [...bk].filter(([k]) => !ck.has(k)).map(([, c]) => c),
  };
}

// 窓の中で、チェーン検索に入る・外れる地震（環太平洋の M6 以上だけ）
function inputChanges(ring, overrides, minMag = INPUT_MIN_MAG) {
  const added = [], removed = [];
  if (!overrides) return { added, removed };
  for (const e of ring) {
    if ((e.mr ?? e.mag) < minMag) continue;
    if (!overrides.has(e.id)) continue;
    const now = CLS_CODE[overrides.get(e.id)] === 1, before = e.cls === 1;
    if (now && !before) added.push(e);
    if (!now && before) removed.push(e);
  }
  return { added, removed };
}

const api = { CHAIN_DEFAULTS, chainInput, runChains, chainMetrics, diffChains, inputChanges, chainKey };
if (typeof module !== "undefined" && module.exports) module.exports = api;
else root.LabCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
