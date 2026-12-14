// 環太平洋の地震（ring.json の events、M5.5 以上）のうち M ≥ minMag の地震だけを、窓の大きさを変えた ETAS v4.2 の規則で分類し直す（作業記録 §64 の 3-c）。
// 親の本震は自分より M が 0.5 以上大きいので、M7.5 以上を分け直すのに要る親（M8.0 以上）は ring.json の中にそろっている。
// scale：距離の窓（半径の倍率・最小・最大）と時間の窓（M ごとの日数と、親を探す日数）に掛ける倍率。1 なら元の規則と同じ。
// 返り値：id → 分類名（mainshock / aftershock / foreshock / independent）。lab_core.chainInput の overrides にそのまま渡せる。
const EC = require("./etas_classify.js");

const B32 = "0123456789bcdefghjkmnpqrstuvwxyz";
// geohash（緯度・経度を短い文字列にしたもの）。分類の same_gh2 は先頭 2 文字しか使わないので 3 文字まで作る
function geohash(lat, lon, n = 3) {
  let la = [-90, 90], lo = [-180, 180], out = "", bits = 0, k = 0, even = true;
  while (out.length < n) {
    const r = even ? lo : la, v = even ? lon : lat, mid = (r[0] + r[1]) / 2;
    if (v > mid) { bits = bits * 2 + 1; r[0] = mid; } else { bits = bits * 2; r[1] = mid; }
    even = !even;
    if (++k === 5) { out += B32[bits]; bits = 0; k = 0; }
  }
  return out;
}

// extra：倍率のほかに変える定数（例 { bath_dm: 0.01 } = 親は自分より M が大きければよい。作業記録 §69）
function scaledConstants(scale, extra = {}) {
  const C = { ...EC.ETAS_DEFAULTS, ...extra };
  for (const k of ["radius_mult", "radius_min", "radius_max", "win_m8", "win_m7", "win_m6", "win_m5", "win_lo", "search_after_days", "search_fore_days"]) C[k] *= scale;
  return C;
}

function reclassifyRing(ring, scale, minMag, extra = {}) {
  // 時刻は日付（UTC の 0 時）にする。ring.json の t（年の小数）は 3 けたで約 9 時間の幅があるため
  const ev = ring.map(e => ({ id: e.id, t: Date.parse(e.date + "T00:00:00Z"), mag: e.mr ?? e.mag, lat: e.lat, lon: e.lon, rate: e.rate, gh3: geohash(e.lat, e.lon) }))
    .sort((a, b) => a.t - b.t);
  const targets = ev.filter(e => e.mag >= minMag);
  EC.classifyAll(ev, targets, scaledConstants(scale, extra));
  return new Map(targets.map(e => [e.id, e.n.cls]));
}

module.exports = { reclassifyRing, scaledConstants, geohash };
