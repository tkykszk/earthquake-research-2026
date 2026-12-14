// 自動生成。手で直さない。元：scripts/visualize_chain_explorer_dynamic.py（sha256 de04dca53aac）
// 作り直し：.venv/bin/python scripts/analysis/build_chain_lib.py
(function (root) {
const CHAIN_DEFAULTS = {"detector": "self_sim", "tolDt": 0.3, "tolDx": 0.3, "priorDT": {"a": 2.0, "theta": 1.0}, "priorDX": {"a": 2.0, "theta": 1500.0}, "alpha": 0.9, "seedDtMin": 1.5, "seedDtMax": 5.0, "seedDxMin": 2500.0, "seedDxMax": 8750.0, "magMin": 6.5, "minLen": 3, "mergeCheck": true, "mergeDtDays": 7.0, "mergeDxKm": 100.0, "geoCheck": true, "geoRatio": 2.0};

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371.0;
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a = Math.sin(dLat / 2) ** 2
          + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function passesGeoCheck(eventA, eventB, params, ringDx) {
  // returns true if pair passes the ring_km / great_circle ratio constraint
  if (!params.geoCheck) return true;
  const gc = haversineKm(eventA.lat, eventA.lon, eventB.lat, eventB.lon);
  if (gc <= 0) return true;
  return (ringDx / gc) <= params.geoRatio;
}

function gammaln(x) {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091,
             -1.231739572450155, 0.0012086509738662, -5.395239384953e-6];
  let y = x, tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log(2.5066282746310005 * ser / x);
}

function gammaP(a, x) {
  // Lower regularized incomplete gamma P(a, x) = γ(a, x) / Γ(a)
  if (x <= 0) return 0;
  if (x < a + 1) {
    let term = 1 / a, sum = term;
    for (let k = 1; k < 200; k++) {
      term *= x / (a + k);
      sum += term;
      if (Math.abs(term) < 1e-14 * Math.abs(sum)) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - gammaln(a));
  }
  // Continued fraction (Numerical Recipes Lentz's method)
  let b = x + 1 - a, cc = 1e30, d = 1 / b, h = d;
  for (let i = 1; i < 200; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-30) d = 1e-30;
    cc = b + an / cc; if (Math.abs(cc) < 1e-30) cc = 1e-30;
    d = 1 / d;
    const del = d * cc; h *= del;
    if (Math.abs(del - 1) < 1e-14) break;
  }
  return 1 - h * Math.exp(-x + a * Math.log(x) - gammaln(a));
}

function gammaQuantile(p, a, theta) {
  // Bisect on x in [0, 100*mean]
  let lo = 0, hi = a * theta * 200;
  // Expand hi if needed
  while (gammaP(a, hi / theta) < p) hi *= 2;
  for (let i = 0; i < 80; i++) {
    const mid = 0.5 * (lo + hi);
    if (gammaP(a, mid / theta) < p) lo = mid; else hi = mid;
  }
  return 0.5 * (lo + hi);
}

function gammaPDF(x, a, theta) {
  if (x <= 0) return 0;
  return Math.exp((a - 1) * Math.log(x) - x / theta - a * Math.log(theta) - gammaln(a));
}

function detectChains(events, params) {
  // Pre-merge near-clustered doublets (Bath's law leak fix)
  const merged = mergeDoublets(events, params);
  // Stash pruning stats on params for status display
  params._n_input = events.length;
  params._n_after_merge = merged.length;
  return params.detector === 'gamma'
    ? detectChainsGamma(merged, params)
    : detectChainsSelfSimilar(merged, params);
}

function detectChainsGamma(events, params) {
  const N = events.length;
  // Eligible events
  const eligIdx = [];
  for (let i = 0; i < N; i++) if (events[i].mag >= params.magMin) eligIdx.push(i);
  const M = eligIdx.length;
  if (M < params.minLen) return [];

  const tElig = new Float64Array(M), xElig = new Float64Array(M);
  for (let k = 0; k < M; k++) { tElig[k] = events[eligIdx[k]].t; xElig[k] = events[eligIdx[k]].x; }

  // CR quantiles
  const dtLo = gammaQuantile((1 - params.alpha) / 2, params.priorDT.a, params.priorDT.theta);
  const dtHi = gammaQuantile((1 + params.alpha) / 2, params.priorDT.a, params.priorDT.theta);
  const dxLo = gammaQuantile((1 - params.alpha) / 2, params.priorDX.a, params.priorDX.theta);
  const dxHi = gammaQuantile((1 + params.alpha) / 2, params.priorDX.a, params.priorDX.theta);

  // Seed enumeration (vectorized via tElig sorted)
  const seeds = [];
  for (let i = 0; i < M; i++) {
    const ti = tElig[i], xi = xElig[i];
    let j = i + 1;
    // skip events within seed_dt_min (excludes doublets at the seed level)
    while (j < M && tElig[j] - ti < params.seedDtMin) j++;
    while (j < M && tElig[j] - ti <= params.seedDtMax) {
      const dx = Math.abs(xElig[j] - xi);
      if (dx >= params.seedDxMin && dx <= params.seedDxMax
          && passesGeoCheck(events[eligIdx[i]], events[eligIdx[j]], params, dx)) {
        seeds.push([eligIdx[i], eligIdx[j]]);
      }
      j++;
    }
  }

  // Greedy extension
  const chains = [];
  for (const seed of seeds) {
    const ext = extendChainGamma(seed, events, eligIdx, tElig, xElig,
                            params, dtLo, dtHi, dxLo, dxHi);
    if (ext.length >= params.minLen) chains.push(ext);
  }

  // Build chain dicts
  const chainObjs = chains.map(idx => buildChainDict(idx, events));

  // Dedup
  return dedupChains(chainObjs);
}

function detectChainsSelfSimilar(events, params) {
  const N = events.length;
  const eligIdx = [];
  for (let i = 0; i < N; i++) if (events[i].mag >= params.magMin) eligIdx.push(i);
  const M = eligIdx.length;
  if (M < params.minLen) return [];

  const tElig = new Float64Array(M), xElig = new Float64Array(M);
  for (let k = 0; k < M; k++) { tElig[k] = events[eligIdx[k]].t; xElig[k] = events[eligIdx[k]].x; }

  // Seed enumeration (same gates as Gamma version)
  const seeds = [];
  for (let i = 0; i < M; i++) {
    const ti = tElig[i], xi = xElig[i];
    let j = i + 1;
    while (j < M && tElig[j] - ti < params.seedDtMin) j++;
    while (j < M && tElig[j] - ti <= params.seedDtMax) {
      const dx = Math.abs(xElig[j] - xi);
      if (dx >= params.seedDxMin && dx <= params.seedDxMax
          && passesGeoCheck(events[eligIdx[i]], events[eligIdx[j]], params, dx)) {
        seeds.push([eligIdx[i], eligIdx[j]]);
      }
      j++;
    }
  }

  const chains = [];
  for (const seed of seeds) {
    const ext = extendChainSelfSimilar(seed, events, eligIdx, tElig, xElig, params);
    if (ext.length >= params.minLen) chains.push(ext);
  }
  const chainObjs = chains.map(idx => buildChainDict(idx, events));
  return dedupChains(chainObjs);
}

function extendChainSelfSimilar(seed, events, eligIdx, tElig, xElig, params) {
  const chain = [seed[0], seed[1]];
  const used = new Set(chain);
  const M = eligIdx.length;
  const MAX_LEN = 30;

  while (chain.length < MAX_LEN) {
    const ia = chain[chain.length - 2], ib = chain[chain.length - 1];
    const tA = events[ia].t, xA = events[ia].x;
    const tB = events[ib].t, xB = events[ib].x;
    const dT_prev = tB - tA;
    const dX_prev = Math.abs(xB - xA);
    const direction = xB > xA ? 1 : (xB < xA ? -1 : 0);
    if (direction === 0 || dT_prev <= 0 || dX_prev <= 0) break;

    // Expected next position (constant-interval extrapolation)
    const t_expected = tB + dT_prev;
    const x_expected = xB + dX_prev * direction;
    const dt_tol = params.tolDt * dT_prev;
    const dx_tol = params.tolDx * dX_prev;
    const tLo = t_expected - dt_tol, tHi = t_expected + dt_tol;
    const xLo = x_expected - dx_tol, xHi = x_expected + dx_tol;

    // Binary search for time window
    let l = 0, r = M;
    while (l < r) { const m = (l + r) >> 1; if (tElig[m] < tLo) l = m + 1; else r = m; }
    const kStart = l;
    l = 0; r = M;
    while (l < r) { const m = (l + r) >> 1; if (tElig[m] <= tHi) l = m + 1; else r = m; }
    const kEnd = l;

    // Pick candidate closest to expected (normalized by tolerance)
    let bestIdx = -1, bestScore = Infinity;
    for (let k = kStart; k < kEnd; k++) {
      const x = xElig[k];
      if (x < xLo || x > xHi) continue;
      const oi = eligIdx[k];
      if (used.has(oi)) continue;
      const dx_signed = (x - xB) * direction;
      if (dx_signed <= 0) continue;
      // geo polyline-distortion check (against the immediate previous event)
      if (!passesGeoCheck(events[ib], events[oi], params, dx_signed)) continue;
      const dt_dev = Math.abs(tElig[k] - t_expected) / dt_tol;
      const dx_dev = Math.abs(x - x_expected) / dx_tol;
      const score = dt_dev * dt_dev + dx_dev * dx_dev;  // squared distance
      if (score < bestScore) { bestScore = score; bestIdx = oi; }
    }
    if (bestIdx < 0) break;
    chain.push(bestIdx);
    used.add(bestIdx);
  }
  return chain;
}

function extendChainGamma(seed, events, eligIdx, tElig, xElig, params, dtLo, dtHi, dxLo, dxHi) {
  const chain = [seed[0], seed[1]];
  const used = new Set(chain);
  const M = eligIdx.length;
  const MAX_LEN = 30;

  while (chain.length < MAX_LEN) {
    const ia = chain[chain.length - 2], ib = chain[chain.length - 1];
    const tA = events[ia].t, xA = events[ia].x;
    const tB = events[ib].t, xB = events[ib].x;
    const dxsign = xB - xA;
    if (dxsign === 0) break;
    const direction = dxsign > 0 ? 1 : -1;

    const tLo = tB + dtLo, tHi = tB + dtHi;
    const xLo = direction > 0 ? xB + dxLo : xB - dxHi;
    const xHi = direction > 0 ? xB + dxHi : xB - dxLo;

    // Binary search lower bound in tElig for tLo
    let kStart = 0, kEnd = M;
    let l = 0, r = M;
    while (l < r) { const m = (l + r) >> 1; if (tElig[m] <= tLo) l = m + 1; else r = m; }
    kStart = l;
    l = 0; r = M;
    while (l < r) { const m = (l + r) >> 1; if (tElig[m] <= tHi) l = m + 1; else r = m; }
    kEnd = l;

    let bestIdx = -1, bestDens = 0;
    for (let k = kStart; k < kEnd; k++) {
      const x = xElig[k];
      if (x < xLo || x > xHi) continue;
      const oi = eligIdx[k];
      if (used.has(oi)) continue;
      const dT = tElig[k] - tB;
      const dX_signed = (x - xB) * direction;
      if (dT <= 0 || dX_signed <= 0) continue;
      // geo polyline-distortion check
      if (!passesGeoCheck(events[ib], events[oi], params, dX_signed)) continue;
      const fT = gammaPDF(dT, params.priorDT.a, params.priorDT.theta);
      const fX = gammaPDF(dX_signed, params.priorDX.a, params.priorDX.theta);
      const dens = fT * fX;
      if (dens > bestDens) { bestDens = dens; bestIdx = oi; }
    }
    if (bestIdx < 0) break;
    chain.push(bestIdx);
    used.add(bestIdx);
  }
  return chain;
}

function buildChainDict(idx, events) {
  const ev = idx.map(i => events[i]);
  const ts = ev.map(e => e.t), xs = ev.map(e => e.x);
  // LSQ V_fit, R²
  const n = ev.length;
  const tMean = ts.reduce((a, b) => a + b, 0) / n;
  const xMean = xs.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0, ssT = 0;
  for (let i = 0; i < n; i++) {
    num += (ts[i] - tMean) * (xs[i] - xMean);
    den += (ts[i] - tMean) ** 2;
    ssT += (xs[i] - xMean) ** 2;
  }
  const V = den > 0 ? num / den : 0;
  const b = xMean - V * tMean;
  let ssR = 0;
  for (let i = 0; i < n; i++) {
    const xp = V * ts[i] + b;
    ssR += (xs[i] - xp) ** 2;
  }
  const r2 = ssT > 0 ? 1 - ssR / ssT : 0;
  // Per-pair intervals
  const dts = [], dxs = [];
  for (let i = 1; i < n; i++) {
    dts.push(ts[i] - ts[i - 1]);
    dxs.push(Math.abs(xs[i] - xs[i - 1]));
  }
  return {
    indices: idx,
    events: ev,
    length: n,
    V_fit: V, r2: r2, b_fit: b,
    dt_total: ts[n - 1] - ts[0],
    dx_total: Math.max(...xs) - Math.min(...xs),
    mag_max: Math.max(...ev.map(e => e.mag)),
    year_start: ts[0], year_end: ts[n - 1],
    seg_start: ev[0].seg, seg_end: ev[n - 1].seg,
    dT: agg(dts, 3), dX: agg(dxs, 0), V: agg(dxs.map((d, i) => d / Math.max(1e-9, dts[i])), 0),
  };
}

function agg(arr, dec) {
  if (!arr.length) return {mean:0,std:0,min:0,max:0,median:0};
  const a = arr.slice().sort((x, y) => x - y);
  const mean = arr.reduce((s, x) => s + x, 0) / arr.length;
  const std = arr.length > 1 ? Math.sqrt(arr.reduce((s, x) => s + (x - mean) ** 2, 0) / (arr.length - 1)) : 0;
  return {
    mean: round(mean, dec), std: round(std, dec),
    min: round(a[0], dec), max: round(a[a.length - 1], dec),
    median: round(a[Math.floor(a.length / 2)], dec),
  };
}

function round(x, d) { return d >= 0 ? Math.round(x * Math.pow(10, d)) / Math.pow(10, d) : x; }

function dedupChains(chains, thr = 0.5) {
  if (!chains.length) return [];
  // Sort by length desc, then r2 desc
  chains.sort((a, b) => b.length - a.length || b.r2 - a.r2);
  const kept = [];
  const used = new Set();
  for (const c of chains) {
    const ev = new Set(c.indices);
    let overlap = 0;
    for (const i of ev) if (used.has(i)) overlap++;
    if (overlap / ev.size <= thr) {
      kept.push(c);
      for (const i of ev) used.add(i);
    }
  }
  // Assign chainId
  kept.forEach((c, i) => c.chainId = i);
  return kept;
}

function mergeDoublets(events, params) {
  if (!params.mergeCheck) return events;
  const dtYr = params.mergeDtDays / 365.25;
  const dxKm = params.mergeDxKm;
  const N = events.length;
  // Process in time order (events already sorted by t)
  const keep = new Uint8Array(N).fill(1);
  for (let i = 0; i < N; i++) {
    if (!keep[i]) continue;
    const ti = events[i].t, mi = events[i].mag;
    // Check forward window only (since events sorted by time, drop later weaker ones)
    for (let j = i + 1; j < N; j++) {
      if (events[j].t - ti > dtYr) break;
      if (!keep[j]) continue;
      const gc = haversineKm(events[i].lat, events[i].lon, events[j].lat, events[j].lon);
      if (gc <= dxKm) {
        // Same cluster → keep the stronger one
        if (events[j].mag > mi) {
          keep[i] = 0; break;  // i is dominated; stop checking i's window
        } else {
          keep[j] = 0;  // j is dominated; continue
        }
      }
    }
  }
  const out = [];
  for (let i = 0; i < N; i++) if (keep[i]) out.push(events[i]);
  return out;
}

const api = { CHAIN_DEFAULTS, detectChains, mergeDoublets, haversineKm };
if (typeof module !== "undefined" && module.exports) module.exports = api;
else root.ChainDetect = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
