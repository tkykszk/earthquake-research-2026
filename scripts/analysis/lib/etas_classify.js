// ETAS v4.2 の本震・余震の4分類（scripts/etas_distributed_worker_v4.py の classify_earthquake と同じ規則）。
// 画面（etas_viewer.html, etas_chain_lab.html）と Node.js（evaluate.cjs）の両方で使う。
(function (root) {
const ETAS_DEFAULTS = {
  target_min_mag: 3.0,   // 分類する地震の最小 M（本番の Phase 2: mag >= 3.0）
  cand_min_mag: 4.0,     // 本震候補の最小 M（load_mainshock_candidates: mag >= 4.0）
  rate_max: 2.0,         // 本震候補になる年間発生率の上限（annual_rate <= 2.0）
  indep_mag: 4.0,        // 年間発生率が上限を超え、この M 未満なら、すぐ independent
  bath_dm: 0.5,          // 親の本震は、自分より この値以上 大きい（Båth の法則）
  search_after_days: 730,  // 余震として、過去 この日数までの本震を探す（AFTERSHOCK_DAYS）
  search_fore_days: 365,   // 前震として、未来 この日数までの本震を探す（FORESHOCK_DAYS）
  win_m8: 730, win_m7: 730, win_m6: 365, win_m5: 180, win_lo: 90,  // 本震の M ごとの時間窓（日）
  fault_a: -3.55, fault_b: 0.74,  // 断層長 = 10^(a + b·M) km
  radius_mult: 2.5, radius_min: 50, radius_max: 500,  // 半径 = 断層長 × 倍率 を 最小〜最大 に収める
  omori_c: 0.1, omori_p: 1.1,     // 大森則 (c / (c + t))^p
  very_rare_max: 0.1, rare_max: 1.0,  // 希少度の段階（表示用）
  same_gh2: 1,           // 1 = 本震候補を geohash 先頭2文字が同じ区画に限る（本番と同じ）
};
const ETAS_UI = [
  ["対象", [["target_min_mag", "分類する地震の最小 M"], ["cand_min_mag", "本震候補の最小 M"]]],
  ["本震候補", [["rate_max", "年間発生率の上限（回/年）"], ["indep_mag", "上限超えで即 independent にする M 未満"], ["same_gh2", "候補を geohash 2文字の区画に限る（1/0）"]]],
  ["親の本震の探し方", [["bath_dm", "親は自分より M がこれ以上大きい"], ["search_after_days", "過去を探す日数（余震）"], ["search_fore_days", "未来を探す日数（前震）"]]],
  ["時間窓（親の本震の M ごと、日）", [["win_m8", "M8 以上"], ["win_m7", "M7 以上"], ["win_m6", "M6 以上"], ["win_m5", "M5 以上"], ["win_lo", "M5 未満"]]],
  ["距離窓（半径 km）", [["fault_a", "断層長の係数 a"], ["fault_b", "断層長の係数 b"], ["radius_mult", "断層長に掛ける倍率"], ["radius_min", "半径の最小"], ["radius_max", "半径の最大"]]],
  ["大森則・希少度", [["omori_c", "大森則 c（日）"], ["omori_p", "大森則 p"], ["very_rare_max", "very_rare の上限（回/年）"], ["rare_max", "rare の上限（回/年）"]]],
];

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371.0, r = Math.PI / 180;
  const dlat = (lat2 - lat1) * r, dlon = (lon2 - lon1) * r;
  const a = Math.sin(dlat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dlon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function windowOf(m, C) {
  const fault = 10 ** (C.fault_a + C.fault_b * m);
  const radius = Math.min(Math.max(fault * C.radius_mult, C.radius_min), C.radius_max);
  const days = m >= 8 ? C.win_m8 : m >= 7 ? C.win_m7 : m >= 6 ? C.win_m6 : m >= 5 ? C.win_m5 : C.win_lo;
  return { radius, days };
}
function omori(t, C) { return Math.max(0, Math.min(1, (C.omori_c / (C.omori_c + t)) ** C.omori_p)); }
function rarityOf(rate, C) {
  if (rate === 0) return "first_ever";
  if (rate <= C.very_rare_max) return "very_rare";
  if (rate <= C.rare_max) return "rare";
  if (rate <= C.rate_max) return "uncommon";
  return "common";
}
function lowerBound(a, x) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; }
function upperBound(a, x) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= x) lo = m + 1; else hi = m; } return lo; }

// ev: 読み込んだ全イベント（時刻順、t はミリ秒）。targets: 分類する範囲内のイベント。
// 各 target の e.n に { cls, parent, rarity, omori, pdist, pdt } を書く。
function classifyAll(ev, targets, C) {
  const cands = ev.filter(e => e.mag >= C.cand_min_mag && (e.rate ?? 0) <= C.rate_max);
  const ct = cands.map(e => e.t);
  const DAY = 86400000;
  for (const e of targets) {
    const rate = e.rate ?? 0;
    const rarity = rarityOf(rate, C), isRare = rate <= C.rate_max;
    e.n = { cls: null, parent: null, rarity, omori: null, pdist: null, pdt: null };
    if (!isRare && e.mag < C.indep_mag) { e.n.cls = "independent"; continue; }
    const lo = lowerBound(ct, e.t - C.search_after_days * DAY), hi = upperBound(ct, e.t + C.search_fore_days * DAY);
    let bestPast = null, bestFut = null;
    const gh2 = e.gh3.slice(0, 2);
    for (let k = lo; k < hi; k++) {
      const c = cands[k];
      if (c.id === e.id) continue;
      if (c.mag < e.mag + C.bath_dm) continue;
      if (C.same_gh2 && c.gh3.slice(0, 2) !== gh2) continue;
      const d = haversine(e.lat, e.lon, c.lat, c.lon);
      const w = windowOf(c.mag, C);
      const dtDays = (c.t - e.t) / 1000 / 86400;
      if (d > w.radius || Math.abs(dtDays) > w.days) continue;
      const rec = { c, d, dtDays };
      if (c.t < e.t) { if (!bestPast || c.mag > bestPast.c.mag || (c.mag === bestPast.c.mag && d < bestPast.d)) bestPast = rec; }
      else { if (!bestFut || c.mag > bestFut.c.mag || (c.mag === bestFut.c.mag && d < bestFut.d)) bestFut = rec; }
    }
    if (bestPast) Object.assign(e.n, { cls: "aftershock", parent: bestPast.c.id, pdist: bestPast.d, pdt: -bestPast.dtDays, omori: omori(-bestPast.dtDays, C) });
    else if (bestFut) Object.assign(e.n, { cls: "foreshock", parent: bestFut.c.id, pdist: bestFut.d, pdt: bestFut.dtDays });
    else e.n.cls = isRare ? "mainshock" : "independent";
  }
}

// サーバの /api/events の返り値（列名と行の配列）を、イベントの配列に直す
function rowsToEvents(r) {
  const ci = Object.fromEntries(r.columns.map((k, i) => [k, i]));
  return r.rows.map(a => { const o = {}; for (const k in ci) o[k] = a[ci[k]]; return o; });
}
// 読み込む範囲（定数で決まる）。定数を広げたら読み直しが要る。
function fetchSpan(C) {
  return { tmin: C.target_min_mag, cmin: C.cand_min_mag, margin_km: C.radius_max, before_days: C.search_after_days, after_days: C.search_fore_days };
}

const api = { ETAS_DEFAULTS, ETAS_UI, classifyAll, rowsToEvents, fetchSpan, haversine, windowOf, rarityOf };
if (typeof module !== "undefined" && module.exports) module.exports = api;
else root.EtasClassify = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
