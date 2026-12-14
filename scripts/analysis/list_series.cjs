#!/usr/bin/env node
// Lists the migration series of the main setting with their member mainshocks.
//   node scripts/analysis/list_series.cjs data/events/ring_rawd_20261119.json [--out series_members.csv]
// Uses the same detector and the same setting as line_null_stats.cjs --backbone (abstract v0.5.0).
// Written in December 2026 to publish the members of each series and the count "78 series use 191 mainshocks".
//
// 主の条件の移動系列を、系列に入る本震の id と一緒に書き出す。検出の手順と条件は line_null_stats.cjs --backbone と同じ。
// 列：series（番号）, speed_km_per_year, neg_log10_p, n_mainshocks（順に進む本震の数。系列の条件に数える）, n_members（系列に入る本震の全部）,
//     t_first, t_last, member_ids（時刻の順。空白で区切る）
"use strict";
const fs = require("fs");
const L = require("./lib/lab_core.js");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i >= 0 ? process.argv[i + 1] : d; };
const J = JSON.parse(fs.readFileSync(process.argv[2]));
const ring = J.events.filter(e => e.x != null);
const P = { ...L.CHAIN_DEFAULTS, detector: "line", ringKm: J.ring_km ?? L.CHAIN_DEFAULTS.ringKm, extOn: 0, ringOpen: 0, lineOrdered: 2 };
if (J.line_rupture) P.lineRupture = 1;
const c = L.runChains(L.chainInput(ring, null), P, ring).chains;
const rows = c.map(x => {
  const e = [...x.events].sort((a, b) => a.t - b.t);
  return { V: Math.round(x.line.V), lp: +(-Math.log10(Math.max(x.p, 1e-300))).toFixed(2), n: x.length, ids: e.map(v => v.id), t0: e[0].t, t1: e[e.length - 1].t };
}).sort((a, b) => a.t0 - b.t0 || a.V - b.V);
const lines = ["series,speed_km_per_year,neg_log10_p,n_mainshocks,n_members,t_first,t_last,member_ids"];
rows.forEach((r, i) => lines.push([i + 1, r.V, r.lp, r.n, r.ids.length, r.t0.toFixed(3), r.t1.toFixed(3), r.ids.join(" ")].join(",")));
const out = arg("out", null);
if (out) fs.writeFileSync(out, lines.join("\n") + "\n");
const EDGES = [150, 200, 270, 330, 400, 500, 600, 700, 850, 1000];
console.log(`series ${rows.length}, with 5 or more mainshocks ${rows.filter(r => r.n >= 5).length}, mainshocks in at least one series ${new Set(rows.flatMap(r => r.ids)).size}`);
console.log("speed km/yr | series with 5+ | distinct mainshocks used | memberships");
for (let k = 0; k + 1 < EDGES.length; k++) {
  const S = rows.filter(r => r.n >= 5 && Math.abs(r.V) >= EDGES[k] && Math.abs(r.V) < EDGES[k + 1]);
  console.log(`${EDGES[k]}-${EDGES[k + 1]} | ${S.length} | ${new Set(S.flatMap(r => r.ids)).size} | ${S.reduce((s, r) => s + r.ids.length, 0)}`);
}
