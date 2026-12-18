#!/usr/bin/env python
# -*- coding: utf-8 -*-
# Copyright 2026 Suzuki Taka <tkykszk@gmail.com>
# Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
"""Rupture-adaptive window declustering（破壊域適応型の窓法）の参照実装

地震の目録を本震・余震・前震に分ける。余震とする範囲を、地震ごとに、その規模と破壊域の形に合わせて決める。

論文（本震抽出/paper/）の 3 章の手順を、この 1 ファイルで行う。標準モジュールだけを使う（pandas などは使わない）。
速さより、読みやすさと、ほかのコードに頼らないことを優先している。

定義の要点（2026-11-19 版。形と式の窓は 2026-11-12、7 は 2026-11-18、8 は 2026-11-19 に決めた）
  1. まれさ：同じ区画（geohash 3 文字）・同じ M の階級で、1980〜2025 年に 90 回以下の地震だけが、親・本震になれる
  2. 親の形：親は、震央 1 点ではなく形で表す。M5.5 以上の親は、発震から 1 日以内・M5.0 以上の地震のうち、
     震央の距離 50 km 以内の辺で親とつながる点（親を含む連結成分）の、球面上の凸包。1 点なら点、2 点なら線分
  3. 窓（親の後）：親の形からの距離 d km の地震は、親の発震から T(d, M) 日以内なら余震
        T(d, M) = min(730, (A × 10^(alpha (M − 7)) × (1 + d / (d0 × 10^(beta (M − 7))))^(−q))^(1/p))
     世界の M5.0 以上の目録で、「実際の数が偶然に入る数の 2 倍になる境」に当てはめた式
  4. 窓（親の前）：形の内側 100 日、形から 20 km まで 30 日、30 km まで 10 日、50 km まで 3 日（親の M によらない表）
  5. 深さ：親と子の深さの差が 70 km を超えたら、子にしない（どちらかの深さが目録にないときは使わない）
  6. M5.5 未満の親：形は震央の 1 点。窓は 3・4 と同じ式・同じ表（気象庁の目録で、式が M4.0〜5.4 の親にも合うことを確かめた）
  7. 親は子より M が大きい（M が同じなら、先に起きた方が親）。親が先なら余震、後なら前震。両方あれば余震
     （2026-11-18 より前は「0.5 以上大きい」。BATH_DM = 50 で再現できる）
  8. 先に起きた地震 e の「親の後の窓」（e の形・e の M で決まる、3 の式の窓）の中で、e より M が大きい地震 c が起きたら、e は c の前震
     （2026-11-19 から。4 の表より長く待つ。FORESHOCK_BY_OWN_WINDOW = False で、それより前の版を再現できる）
  9. 破壊力総和（2026-11-25 に足した。分類の結果は変えない）：本震のまとまり（本震と、親子をたどって本震につながる前震・余震の全部）について、
     地震 1 件のエネルギー 10^(1.5 M + 4.8) J（Gutenberg and Richter, 1956）を足した値。totals で書き出す

区画（geohash 2 文字）は、探すのを速くするための索引で、分類の規則ではない。1 件の地震について、
窓が届く範囲にかかる区画をすべて調べる。索引を使わない全探索（--brute-force）と、結果は 1 件も違わない。

以前の定義を再現するとき
  --window circle            震央を中心とする円の窓だけを使う（2026-11-12 より前の定義。形・式・深さを使わない）
  --window circle --same-cell  さらに、地震と同じ区画 1 つだけを調べる（環太平洋の震源移動の論文の、以前の本震の選び方）

入力は USGS の地震の目録の CSV（https://earthquake.usgs.gov/fdsnws/event/1/ の format=csv と同じ列）。
使う列は time・latitude・longitude・depth・mag・id。

使い方：
  1. USGS から目録を取ってくる（例：日本の周り）
       python mainshock_extraction.py fetch --min-mag 4.0 --start 1973-01-01 --end 2026-11-12 \\
           --box 28.125 50.625 123.75 157.5 > data/usgs_japan_M4.csv
  2. 分類する
       python mainshock_extraction.py select data/usgs_japan_M4.csv > classes.tsv
     出力は 1 行に 1 件、タブ区切り：id, time, lat, lon, depth, mag, class, parent_id, n_1980_2025
     class は mainshock（本震）・aftershock（余震）・foreshock（前震）・independent（どれでもない）・
     merged（手順 2 でまとめた本震。--merge-days を 0 より大きくしたときだけ）。
  3. 親の形を見る（M6.9 以上の地震の、形を作る点の数・差し渡し・凸包の頂点）
       python mainshock_extraction.py shapes data/usgs_japan_M4.csv --min-mag 6.9
  4. 破壊力総和を見る（M6.9 以上の本震ごとに、前震・余震の数、エネルギーの和、和を M に直した値）
       python mainshock_extraction.py totals data/usgs_japan_M4.csv --min-mag 6.9

注意：回数 N と親の形は「入力の目録」から作る。区画（geohash 3 文字）が入力の範囲の端で切れていると、
その区画の N は小さく出る。また、入力の範囲の端から 500 km 以内の地震は、範囲の外にいる親を見つけられない。
親の形は M5.0 以上の地震から作るので、入力は M5.0 以上を含むこと。入力の範囲は、調べたい場所より広く取ること。
"""
from __future__ import print_function

import argparse
import bisect
import calendar
import csv
import io
import math
import sys
import time

# ---- 定数（論文の 3 章） ----
CANDIDATE_MIN_M100 = 400   # 親になれる地震の M の下限（0.01 単位。4.0）
BATH_DM = 0                # 親の M − 子の M の最小（0.01 単位）。0 = 親は子より大きければよい。M が同じなら、先に起きた方が親
#                            （2026-11-18 に 0.5 から 0 に変えた。0.5 では、M の差が小さい続発・同じ地震の別の記録が、両方とも本震として残った）
SEARCH_PAST_DAYS = 730     # 余震として、過去にさかのぼって親を探す日数
SEARCH_FUTURE_DAYS = 365   # 前震として、未来に親を探す日数
RATE_START = "1980-01-01"  # 発生の回数を数える期間の始め（この日を含む）
RATE_END = "2026-01-01"    # 発生の回数を数える期間の終わり（この日を含まない）。1980〜2025 年の 46 年間
RATE_MAX_COUNT = 90        # この期間の回数がこれ以下の地震だけが「まれ」で、親・本震になれる（年 2 回ほど以下）
MAX_RADIUS_KM = 500.0      # 距離の窓の上限（円の窓の半径・形からの距離のどちらも）。索引で調べる範囲もこれで決める
# ---- 形と式の窓（論文の 3 章。値の決め方は 4 章） ----
SHAPE_PARENT_MIN_M100 = 550   # この M 以上の親は、1 日以内の地震から形を作る（5.5）。それより小さい親の形は、震央の 1 点
SHAPE_POINT_MIN_M100 = 500    # 形を作る点に使う地震の M の下限（5.0）
SHAPE_TAU_DAYS = 1.0          # 形を作る点に使う期間（親の発震からの日数）
SHAPE_LINK_KM = 50.0          # 点どうしをつなぐ距離
AFTER_A, AFTER_ALPHA = 661.5, 0.21        # 親の後の窓の式の値（世界の M5.0 以上の目録に当てはめた。親はこの定義で選んだ本震）
AFTER_D0_KM, AFTER_BETA = 37.3, 0.35
AFTER_Q, AFTER_P = 3.30, 1.11
AFTER_MAX_DAYS = 730.0        # 親の後の窓の上限（当てはめに使った範囲）
BEFORE_TABLE = [(0.0, 100.0), (10.0, 30.0), (20.0, 30.0), (30.0, 10.0), (50.0, 3.0)]
#                             親の前の窓：(形からの距離の上限 km, 日数)。先頭は形の内側（距離 0）
BEFORE_MAX_DAYS = 100.0
DEPTH_DIFF_MAX_KM = 70.0      # 親と子の深さの差がこれを超えたら、子にしない
FORESHOCK_BY_OWN_WINDOW = True    # True：先に起きた地震 e の「親の後の窓」の中で、e より大きい地震 c が起きたら、e を c の前震にする
#                                   （大きい方が親、という決まりを、時間の順が逆の組にも同じ窓で当てはめる。2026-11-19 に採用。
#                                     False にすると、2026-11-18 の版と同じ結果になる）
ENERGY_LOG_A, ENERGY_LOG_B = 4.8, 1.5   # 地震 1 件のエネルギー E（J）：log10 E = 4.8 + 1.5 M（Gutenberg and Richter, 1956）。破壊力総和に使う
CELL_LAT_DEG = 5.625       # geohash 2 文字の区画の大きさ（緯度）
CELL_LON_DEG = 11.25       # 同（経度）
EARTH_R_KM = 6371.0
SHAPE_EDGE_EPS_KM = 1e-6   # 形からの距離がこれ（1 mm）より小さければ、形の上（距離 0）とする。計算の丸めで親の選び方が変わらないようにする
DAY_S = 86400.0
USGS_URL = "https://earthquake.usgs.gov/fdsnws/event/1/query"


def radius_km(m):
    """距離の窓：断層長 10^(−3.55 + 0.74 M) km の 2.5 倍を、50〜500 km に収める"""
    return min(max(2.5 * 10 ** (-3.55 + 0.74 * m), 50.0), MAX_RADIUS_KM)


def window_days(m):
    """時間の窓：親の M ごとの日数"""
    if m >= 7:
        return 730
    if m >= 6:
        return 365
    if m >= 5:
        return 180
    return 90


def distance_km(a, b):
    """震央の間の大円距離（haversine の式）"""
    r = math.pi / 180
    h = (math.sin((b["lat"] - a["lat"]) * r / 2) ** 2
         + math.cos(a["lat"] * r) * math.cos(b["lat"] * r) * math.sin((b["lon"] - a["lon"]) * r / 2) ** 2)
    return EARTH_R_KM * 2 * math.atan2(math.sqrt(h), math.sqrt(min(1.0, 1 - h)))


def geohash(lat, lon, n):
    """geohash（標準の符号化）の先頭 n 文字。2 文字は経度 11.25°× 緯度 5.625°、3 文字は 1.41°× 1.41°"""
    chars = "0123456789bcdefghjkmnpqrstuvwxyz"
    lat_rng, lon_rng = [-90.0, 90.0], [-180.0, 180.0]
    out, bits, nbits, use_lon = "", 0, 0, True
    while len(out) < n:
        rng, v = (lon_rng, lon) if use_lon else (lat_rng, lat)
        mid = (rng[0] + rng[1]) / 2
        if v > mid:
            bits, rng[0] = bits * 2 + 1, mid
        else:
            bits, rng[1] = bits * 2, mid
        use_lon = not use_lon
        nbits += 1
        if nbits == 5:
            out, bits, nbits = out + chars[bits], 0, 0
    return out


def mag_class(m100):
    """M の階級：0.5 刻みの一番近い値（ちょうど中間は偶数の側。Python の round と同じ）。0.01 単位の整数で返す"""
    k, rem = divmod(m100, 50)        # M×2 = m100 / 50 を、一番近い整数 k に丸める
    if rem > 25 or (rem == 25 and k % 2 == 1):
        k += 1
    return k * 50


def parse_time(s):
    """USGS の時刻（例 2011-03-11T05:46:24.120Z）を UNIX 秒にする。1970 年より前は負の値"""
    s = s.strip().rstrip("Z")
    frac = 0.0
    if "." in s:
        s, f = s.split(".", 1)
        frac = float("0." + f)
    return calendar.timegm(time.strptime(s, "%Y-%m-%dT%H:%M:%S")) + frac


def read_usgs_csv(f):
    """USGS の CSV を読む。M は 0.01 単位の整数 m100 にする（浮動小数の誤差で、0.5 の差の判定が揺れないように）"""
    events = []
    for row in csv.DictReader(f):
        if not row["mag"] or not row["time"]:
            continue
        events.append({"id": row["id"], "time": row["time"], "t": parse_time(row["time"]),
                       "lat": float(row["latitude"]), "lon": float(row["longitude"]),
                       "depth": row.get("depth", ""), "m100": int(round(float(row["mag"]) * 100))})
        events[-1]["dep"] = float(row["depth"]) if row.get("depth") else None
        events[-1]["v"] = unit_vector(events[-1]["lat"], events[-1]["lon"])
    events.sort(key=lambda e: (e["t"], e["id"]))
    for e in events:
        e["cell2"] = geohash(e["lat"], e["lon"], 2)
        e["cell3"] = geohash(e["lat"], e["lon"], 3)
        e["mcls"] = mag_class(e["m100"])
    return events


def annual_rates(events):
    """手順 0。区画（geohash 3 文字）と M の階級ごとに、RATE_START〜RATE_END の地震の数 N を数える"""
    t0 = calendar.timegm(time.strptime(RATE_START, "%Y-%m-%d"))
    t1 = calendar.timegm(time.strptime(RATE_END, "%Y-%m-%d"))
    count = {}
    for e in events:
        if t0 <= e["t"] < t1:
            key = (e["cell3"], e["mcls"])
            count[key] = count.get(key, 0) + 1
    for e in events:
        e["n"] = count.get((e["cell3"], e["mcls"]), 0)


def unit_vector(lat, lon):
    """緯度・経度を、球の中心からの単位ベクトルにする"""
    la, lo = math.radians(lat), math.radians(lon)
    return (math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la))


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def angle_km(a, b):
    """2 つの単位ベクトルの間の大円距離"""
    c = cross(a, b)
    return EARTH_R_KM * math.atan2(math.sqrt(dot(c, c)), dot(a, b))


def arc_distance_km(p, a, b):
    """点 p から、a と b を結ぶ大円の弧（短い方）までの距離"""
    n = cross(a, b)
    nn = math.sqrt(dot(n, n))
    if nn < 1e-15:                      # a と b が同じ点
        return angle_km(p, a)
    n = (n[0] / nn, n[1] / nn, n[2] / nn)
    k = dot(p, n)
    f = (p[0] - k * n[0], p[1] - k * n[1], p[2] - k * n[2])     # p を大円の面に下ろした足
    fn = math.sqrt(dot(f, f))
    if fn > 1e-15:
        f = (f[0] / fn, f[1] / fn, f[2] / fn)
        if dot(cross(a, f), n) >= 0 and dot(cross(f, b), n) >= 0:   # 足が弧の上にある
            return EARTH_R_KM * abs(math.asin(max(-1.0, min(1.0, k))))
    return min(angle_km(p, a), angle_km(p, b))


def convex_hull_on_sphere(vs):
    """単位ベクトルの列の、球面上の凸包の頂点（反時計回り）。
    点の重心を接点とする心射図法（大円が直線になる投影）の平面で凸包を求める。平面の凸包が、球面上の凸包になる"""
    c = (sum(v[0] for v in vs), sum(v[1] for v in vs), sum(v[2] for v in vs))
    cn = math.sqrt(dot(c, c))
    c = (c[0] / cn, c[1] / cn, c[2] / cn)
    east = cross((0.0, 0.0, 1.0), c)
    en = math.sqrt(dot(east, east))
    east = (east[0] / en, east[1] / en, east[2] / en)
    north = cross(c, east)
    pts = [(dot(v, east) / dot(v, c), dot(v, north) / dot(v, c)) for v in vs]
    order = []
    for i in sorted(range(len(pts)), key=lambda k: pts[k]):
        if not order or pts[order[-1]] != pts[i]:
            order.append(i)
    if len(order) <= 2:
        return [vs[i] for i in order]

    def turn(o, a, b):
        return ((pts[a][0] - pts[o][0]) * (pts[b][1] - pts[o][1]) - (pts[a][1] - pts[o][1]) * (pts[b][0] - pts[o][0]))

    lower, upper = [], []
    for i in order:
        while len(lower) >= 2 and turn(lower[-2], lower[-1], i) <= 0:
            lower.pop()
        lower.append(i)
    for i in reversed(order):
        while len(upper) >= 2 and turn(upper[-2], upper[-1], i) <= 0:
            upper.pop()
        upper.append(i)
    return [vs[i] for i in lower[:-1] + upper[:-1]]


def shape_distance_km(hull, p):
    """点 p から、形（凸包の頂点の列）までの距離。形の内側なら 0"""
    if len(hull) == 1:
        return angle_km(p, hull[0])
    # 形の辺や頂点の上の点は、計算の丸めで 0 にも 1e-11 km にもなる。1 mm（SHAPE_EDGE_EPS_KM）より近ければ、形の上（距離 0）として扱う
    if len(hull) == 2:
        d = arc_distance_km(p, hull[0], hull[1])
        return 0.0 if d < SHAPE_EDGE_EPS_KM else d
    n = len(hull)
    if all(dot(cross(hull[i], hull[(i + 1) % n]), p) >= 0 for i in range(n)):
        return 0.0
    d = min(arc_distance_km(p, hull[i], hull[(i + 1) % n]) for i in range(n))
    return 0.0 if d < SHAPE_EDGE_EPS_KM else d


def build_shapes(events):
    """全部の地震に、形（e["hull"]）・形を作る点の数（e["npts"]）・震央から形の一番遠い点までの距離（e["far"]）を書く。
    M5.5 未満の地震の形は、震央の 1 点。M5.5 以上の地震は、次の点の凸包。
    形を作る点：発震から SHAPE_TAU_DAYS 日以内（同じ時刻を含む）・M5.0 以上の地震のうち、
    震央の距離 SHAPE_LINK_KM 以内の辺で親とつながる点（親を含む連結成分）"""
    pts = [e for e in events if e["m100"] >= SHAPE_POINT_MIN_M100]
    times = [e["t"] for e in pts]
    for p in events:
        if p["m100"] < SHAPE_PARENT_MIN_M100:
            p["hull"], p["npts"], p["far"] = [p["v"]], 1, 0.0      # 小さい親の形は、震央の 1 点
            continue
        lo = bisect.bisect_left(times, p["t"])
        hi = bisect.bisect_right(times, p["t"] + SHAPE_TAU_DAYS * DAY_S)
        rest = [x for x in pts[lo:hi] if x is not p]
        comp, frontier = [p], [p]
        while frontier:
            nxt, keep = [], []
            for x in rest:
                if any(angle_km(x["v"], f["v"]) <= SHAPE_LINK_KM for f in frontier):
                    nxt.append(x)
                else:
                    keep.append(x)
            comp.extend(nxt)
            frontier, rest = nxt, keep
        p["hull"] = convex_hull_on_sphere([x["v"] for x in comp])
        p["npts"] = len(comp)
        p["far"] = max(angle_km(p["v"], v) for v in p["hull"])


def after_days(d, m):
    """親の後の窓：親の形から d km の地震を余震とする日数。形から MAX_RADIUS_KM より遠ければ 0"""
    if d > MAX_RADIUS_KM:
        return 0.0
    d0 = AFTER_D0_KM * 10 ** (AFTER_BETA * (m - 7.0))
    base = AFTER_A * 10 ** (AFTER_ALPHA * (m - 7.0)) * (1 + d / d0) ** (-AFTER_Q)
    return min(AFTER_MAX_DAYS, base ** (1.0 / AFTER_P))


def before_days(d):
    """親の前の窓：親の形から d km の地震を前震とする日数"""
    if d == 0:
        return BEFORE_TABLE[0][1]
    for edge, days in BEFORE_TABLE[1:]:
        if d <= edge:
            return days
    return 0.0


def cells_within(lat, lon, km):
    """震央 (lat, lon) から km 以内にかかる可能性のある区画（geohash 2 文字）を、もれなく返す。
    半径 km の円を囲む緯度・経度の範囲を求め、その範囲に重なる区画を並べる"""
    eps = 1e-9                                   # 区画の境ちょうどの点を落とさないための余裕
    dlat = math.degrees(km / EARTH_R_KM)
    lat0, lat1 = lat - dlat - eps, lat + dlat + eps
    if lat0 <= -90 or lat1 >= 90:
        dlon = 180.0                             # 円が極を含むときは、全部の経度を調べる
    else:
        # 球の上の円の、経度方向の広がり：sin(Δλ) = sin(km / R) / cos(緯度)
        dlon = math.degrees(math.asin(min(1.0, math.sin(km / EARTH_R_KM) / math.cos(math.radians(lat))))) + eps
    rows = range(max(0, int(math.floor((lat0 + 90) / CELL_LAT_DEG))),
                 min(31, int(math.floor((lat1 + 90) / CELL_LAT_DEG))) + 1)
    ncol = int(round(360 / CELL_LON_DEG))        # 32 列
    if dlon >= 180:
        cols = range(ncol)
    else:
        c0 = int(math.floor((lon - dlon + 180) / CELL_LON_DEG))
        c1 = int(math.floor((lon + dlon + 180) / CELL_LON_DEG))
        cols = sorted(set(c % ncol for c in range(c0, c1 + 1)))    # 経度 ±180° をまたぐときは回り込む
    return [geohash(-90 + (r + 0.5) * CELL_LAT_DEG, -180 + (c + 0.5) * CELL_LON_DEG, 2) for r in rows for c in cols]


def can_be_parent(c, e):
    """c が e の親になれるか：c の M が、e の M より BATH_DM 以上大きい。
    BATH_DM が 0 のときは、M が同じ地震も親になれる。そのときは、先に起きた方（同じ時刻なら id が小さい方）だけを親にする
    （両方が互いの子になって、両方とも本震でなくなることを防ぐ）"""
    dm = c["m100"] - e["m100"]
    if dm < BATH_DM:
        return False
    if dm == 0:
        return (c["t"], c["id"]) < (e["t"], e["id"])
    return True


def better(c, d, best):
    """親の候補の優劣：M が大きい → 震央が近い → 時刻が早い → id が小さい、の順。調べる順番によらない"""
    if best is None:
        return True
    return (c["m100"], -d, -c["t"], best[1]["id"]) > (best[1]["m100"], -best[0], -best[1]["t"], c["id"])


def find_parent(e, index, cells, best=None):
    """円の窓で、cells の区画の親の候補を調べる。過去の一番よい親（なければ未来の一番よい親）を返す。
    親がなければ (None, None)。best を渡すと、そこへ書き足して best を返す（形と式の窓の結果と合わせるとき）"""
    out = best if best is not None else {"past": None, "future": None}
    for cell in cells:
        if cell not in index:
            continue
        times, cands = index[cell]
        lo = bisect.bisect_left(times, e["t"] - SEARCH_PAST_DAYS * DAY_S)
        hi = bisect.bisect_right(times, e["t"] + SEARCH_FUTURE_DAYS * DAY_S)
        for c in cands[lo:hi]:
            if c is e or not can_be_parent(c, e):              # 親は M が BATH_DM 以上大きい
                continue
            dt = (c["t"] - e["t"]) / DAY_S                     # 親の時刻 − 子の時刻（日）
            mc = c["m100"] / 100.0
            if abs(dt) > window_days(mc):
                continue
            d = distance_km(c, e)
            if d > radius_km(mc):
                continue
            side = "past" if dt < 0 else "future"
            if better(c, d, out[side]):
                out[side] = (d, c)
    if best is not None:
        return out
    if out["past"] is not None:
        return "aftershock", out["past"][1]
    if out["future"] is not None:
        return "foreshock", out["future"][1]
    return None, None


def find_shape_parent(e, index, cells, best):
    """形と式の窓で、cells の区画の親の候補を調べ、best に書き足す"""
    for cell in cells:
        if cell not in index:
            continue
        times, cands = index[cell]
        lo = bisect.bisect_left(times, e["t"] - AFTER_MAX_DAYS * DAY_S)
        own = after_days(0.0, e["m100"] / 100.0) if FORESHOCK_BY_OWN_WINDOW else 0.0     # e 自身の「親の後の窓」の一番長い日数
        hi = bisect.bisect_right(times, e["t"] + max(BEFORE_MAX_DAYS, own) * DAY_S)
        for c in cands[lo:hi]:
            if c is e or not can_be_parent(c, e):              # 親は M が BATH_DM 以上大きい
                continue
            if e["dep"] is not None and c["dep"] is not None and abs(e["dep"] - c["dep"]) > DEPTH_DIFF_MAX_KM:
                continue                                       # 深さの差が大きい地震は、子にしない
            dt = (e["t"] - c["t"]) / DAY_S                     # 子の時刻 − 親の時刻（日）。正なら親が先
            mc = c["m100"] / 100.0
            if dt > c["tmax"]:                                 # 形の内側でも窓の外（早く捨てるための確認）
                continue
            if angle_km(e["v"], c["v"]) > MAX_RADIUS_KM + (max(c["far"], e["far"]) if FORESHOCK_BY_OWN_WINDOW else c["far"]):
                continue
            d = shape_distance_km(c["hull"], e["v"])
            if dt > 0:
                if dt > after_days(d, mc):
                    continue
                side = "past"
            else:
                if -dt > before_days(d):
                    # 親の前の窓には入らない。e 自身の「親の後の窓」（e の形・e の M）の中に c があれば、e は c の前震
                    if not (FORESHOCK_BY_OWN_WINDOW and -dt <= after_days(shape_distance_km(e["hull"], c["v"]), e["m100"] / 100.0)):
                        continue
                side = "future"
            if better(c, d, best[side]):
                best[side] = (d, c)


def classify(events, min_m100, probe="within", window="shape"):
    """手順 1。M ≥ M_min の地震ごとに、分類と親を e["class"]・e["parent"] に書く。
    window：窓の種類
      "shape"（既定）：全部の親に、形と式の窓（M5.5 未満の親の形は、震央の 1 点）
      "circle"       ：全部の親に円の窓（2026-11-12 より前の定義）
    probe：親の候補を調べる区画の選び方
      "within"（既定）：窓が届く範囲にかかる区画をすべて調べる。結果は全探索と同じ
      "all"           ：索引を使わず、全部の候補を調べる（検証用）
      "same"          ：地震と同じ区画 1 つだけを調べる（以前の解析の再現用。区画の境で親を見落とす）"""
    annual_rates(events)
    use_shape = window == "shape"
    far_max = 0.0
    if use_shape:
        build_shapes(events)
    # 親の候補：M4.0 以上で、まれ（N ≤ 90）な地震。区画ごとに時刻の順に並べた索引を、窓の種類ごとに作る
    circle_index, shape_index = {}, {}
    for e in events:
        if e["m100"] >= CANDIDATE_MIN_M100 and e["n"] <= RATE_MAX_COUNT:
            key = "*" if probe == "all" else e["cell2"]
            if use_shape:
                e["tmax"] = after_days(0.0, e["m100"] / 100.0)
                far_max = max(far_max, e["far"])
                idx = shape_index
            else:
                idx = circle_index
            idx.setdefault(key, ([], []))
            idx[key][0].append(e["t"])
            idx[key][1].append(e)
    for e in events:
        e["class"], e["parent"] = None, None
        if e["m100"] < min_m100:
            continue
        rare = e["n"] <= RATE_MAX_COUNT
        # 2026-11-27：M4.0 より小さく、まれでない地震も、親を探す（それまでは探さずに independent にしていた。
        # 定義（論文 3.7 節）にない処理で、M4.0 より小さい前震・余震を落としていた。M4.0 以上の目録の結果は変わらない）
        best = {"past": None, "future": None}
        if probe == "all":
            near = far = ["*"]
        elif probe == "same":
            near = far = [e["cell2"]]
        else:
            near = cells_within(e["lat"], e["lon"], MAX_RADIUS_KM)
            # 形の窓は「親の形」から測るので、親の震央は、形の広がりの分だけ遠くにあることがある
            far = cells_within(e["lat"], e["lon"], MAX_RADIUS_KM + (max(far_max, e["far"]) if FORESHOCK_BY_OWN_WINDOW else far_max)) if use_shape else near
        find_parent(e, circle_index, near, best)
        if use_shape:
            find_shape_parent(e, shape_index, far, best)
        if best["past"] is not None:
            cls, parent = "aftershock", best["past"][1]
        elif best["future"] is not None:
            cls, parent = "foreshock", best["future"][1]
        else:
            cls, parent = ("mainshock" if rare else "independent"), None
        e["class"], e["parent"] = cls, parent


def merge_close(mains, days, km):
    """手順 2。mains：時刻の順の本震。前から順に見て、days 日・km km 以内の後の本震と比べ、
    M が大きい方を残す（同じ M なら先の本震を残す）。まとめて消した本震に e["parent"] を書き、id の集合を返す"""
    keep = [True] * len(mains)
    for i, a in enumerate(mains):
        if not keep[i]:
            continue
        for j in range(i + 1, len(mains)):
            b = mains[j]
            if b["t"] - a["t"] > days * DAY_S:
                break
            if not keep[j] or distance_km(a, b) > km:
                continue
            if b["m100"] > a["m100"]:
                keep[i] = False
                a["parent"] = b
                break
            keep[j] = False
            b["parent"] = a
    return set(e["id"] for e, k in zip(mains, keep) if not k)


def cmd_select(a):
    min_m100 = int(round(a.min_mag * 100))
    with io.open(a.csv, encoding="utf-8", newline="") as f:
        events = read_usgs_csv(f)
    if a.same_cell and a.window != "circle":
        sys.exit("--same-cell は --window circle と一緒に使う（以前の解析の再現用）")
    classify(events, min_m100, probe="same" if a.same_cell else "all" if a.brute_force else "within", window=a.window)
    merged = set()
    if a.merge_days > 0:
        mains = [e for e in events if e["class"] == "mainshock"]
        merged = merge_close(mains, a.merge_days, a.merge_km)
    out = sys.stdout
    out.write("id\ttime\tlat\tlon\tdepth\tmag\tclass\tparent_id\tn_1980_2025\n")
    counts = {}
    for e in events:
        if e["class"] is None:
            continue
        cls = "merged" if e["id"] in merged else e["class"]
        counts[cls] = counts.get(cls, 0) + 1
        out.write("{0}\t{1}\t{2}\t{3}\t{4}\t{5:.2f}\t{6}\t{7}\t{8}\n".format(
            e["id"], e["time"], e["lat"], e["lon"], e["depth"], e["m100"] / 100.0, cls,
            e["parent"]["id"] if e["parent"] else "", e["n"]))
    sys.stderr.write("M {0} 以上：{1}\n".format(a.min_mag, "、".join(
        "{0} {1} 件".format(k, counts[k]) for k in sorted(counts))))


def cmd_shapes(a):
    """親の形を書き出す：id, time, mag, 点の数, 差し渡し km, 凸包の頂点（緯度,経度 を ; で区切る）"""
    with io.open(a.csv, encoding="utf-8", newline="") as f:
        events = read_usgs_csv(f)
    build_shapes(events)
    sys.stdout.write("id\ttime\tmag\tpoints\tdiameter_km\thull\n")
    for e in events:
        if e["m100"] >= max(int(round(a.min_mag * 100)), SHAPE_PARENT_MIN_M100):
            h = e["hull"]
            dia = max([0.0] + [angle_km(u, w) for u in h for w in h])
            ll = ";".join("{0:.3f},{1:.3f}".format(math.degrees(math.asin(max(-1.0, min(1.0, v[2])))),
                                                   math.degrees(math.atan2(v[1], v[0]))) for v in h)
            sys.stdout.write("{0}\t{1}\t{2:.2f}\t{3}\t{4:.0f}\t{5}\n".format(e["id"], e["time"], e["m100"] / 100.0, e["npts"], dia, ll))


def energy_joule(m):
    """地震 1 件のエネルギー（J）：10^(4.8 + 1.5 M)"""
    return 10 ** (ENERGY_LOG_A + ENERGY_LOG_B * m)


def cluster_totals(events):
    """破壊力総和。分類の済んだ events から、本震ごとに、まとまり（本震と、親子をたどって本震につながる前震・余震の全部）を集める。
    返す値：本震の id → {"main": 本震, "fore": 前震の数, "after": 余震の数, "e_main": 本震のエネルギー,
                        "e_fore": 前震のエネルギーの和, "e_after": 余震のエネルギーの和,
                        "e_total": 破壊力総和（本震 + 前震 + 余震のエネルギーの和。J）, "m_total": 破壊力総和を M に直した値}
    前震・余震の区別は、その地震自身の分類による（前震の余震は、余震に数える）。
    親は、子より M が大きいか、同じ M で前に起きた地震なので、親をたどる道は必ず終わる"""
    root_of = {}

    def root(e):
        path = []
        while e["id"] not in root_of and e["parent"] is not None:
            path.append(e)
            e = e["parent"]
        r = root_of.get(e["id"], e)
        for x in path:
            root_of[x["id"]] = r
        return r

    out = {}
    for e in events:
        if e["class"] == "mainshock":
            out[e["id"]] = {"main": e, "fore": 0, "after": 0, "e_fore": 0.0, "e_after": 0.0}
    for e in events:
        if e["class"] not in ("aftershock", "foreshock"):
            continue
        r = root(e)
        if r["id"] not in out:          # 親をたどった先が本震でない
            continue
        k = "fore" if e["class"] == "foreshock" else "after"
        out[r["id"]][k] += 1
        out[r["id"]]["e_" + k] += energy_joule(e["m100"] / 100.0)
    for t in out.values():
        t["e_main"] = energy_joule(t["main"]["m100"] / 100.0)
        t["e_total"] = t["e_main"] + t["e_fore"] + t["e_after"]
        t["m_total"] = (math.log10(t["e_total"]) - ENERGY_LOG_A) / ENERGY_LOG_B
    return out


def cmd_totals(a):
    """本震ごとの破壊力総和を書き出す：id, time, mag, 前震の数, 余震の数, 本震のエネルギー, 破壊力総和, 和を M に直した値,
    前震と余震のエネルギーの和 ÷ 本震のエネルギー"""
    with io.open(a.csv, encoding="utf-8", newline="") as f:
        events = read_usgs_csv(f)
    classify(events, int(round(a.member_min_mag * 100)))
    tot = cluster_totals(events)
    sys.stdout.write("id\ttime\tmag\tforeshocks\taftershocks\tenergy_main_J\tenergy_total_J\tmag_total\trest_over_main\n")
    for e in events:
        if e["class"] == "mainshock" and e["m100"] >= int(round(a.min_mag * 100)):
            t = tot[e["id"]]
            sys.stdout.write("{0}\t{1}\t{2:.2f}\t{3}\t{4}\t{5:.4e}\t{6:.4e}\t{7:.3f}\t{8:.4f}\n".format(
                e["id"], e["time"], e["m100"] / 100.0, t["fore"], t["after"], t["e_main"], t["e_total"], t["m_total"],
                (t["e_fore"] + t["e_after"]) / t["e_main"]))


USGS_LIMIT = 20000         # USGS の 1 回の問い合わせで返る件数の上限


def cmd_fetch(a):
    """USGS から 2 年ずつ取ってつなぐ。1 回の問い合わせは 20,000 件までなので、超えた期間は半分に分けて取り直す
    （2026-12-14。それまでは、超えた期間で HTTP 400 になって止まった）。同じ id の行は 1 回だけ書く"""
    import datetime
    from urllib.request import urlopen
    from urllib.parse import urlencode
    from urllib.error import HTTPError
    fmt = "%Y-%m-%dT%H:%M:%S"

    def parse(s):
        return datetime.datetime.strptime(s, "%Y-%m-%d" if len(s) == 10 else fmt)

    def get(t0, t1):
        """t0 以上 t1 以下の行（見出しつき）。件数が上限を超えたら None"""
        q = {"format": "csv", "starttime": t0.strftime(fmt), "endtime": t1.strftime(fmt), "minmagnitude": a.min_mag,
             "eventtype": "earthquake", "orderby": "time-asc"}
        if a.box:
            q.update({"minlatitude": a.box[0], "maxlatitude": a.box[1],
                      "minlongitude": a.box[2], "maxlongitude": a.box[3]})
        try:
            lines = urlopen(USGS_URL + "?" + urlencode(q), timeout=300).read().decode("utf-8").splitlines()
        except HTTPError as e:
            if e.code == 400:                           # 件数が上限を超えたとき、USGS は 400 を返す
                return None
            raise
        return None if len(lines) - 1 >= USGS_LIMIT else lines

    state = {"header": None, "seen": set(), "id_col": None}

    def emit(t0, t1):
        lines = get(t0, t1)
        time.sleep(1)
        if lines is None:
            if t1 - t0 <= datetime.timedelta(hours=1):
                raise SystemExit("{0}〜{1}：1 時間に分けても {2} 件を超える。--min-mag を上げるか、--box で範囲を狭くする".format(
                    t0.strftime(fmt), t1.strftime(fmt), USGS_LIMIT))
            mid = t0 + (t1 - t0) // 2
            mid = mid.replace(microsecond=0)
            sys.stderr.write("{0}〜{1}：{2} 件を超えたので、半分に分ける\n".format(t0.strftime(fmt), t1.strftime(fmt), USGS_LIMIT))
            emit(t0, mid)
            emit(mid, t1)
            return
        if not lines:
            sys.stderr.write("{0}〜{1}：0 件\n".format(t0.strftime(fmt), t1.strftime(fmt)))
            return
        if state["header"] is None:
            state["header"] = lines[0]
            state["id_col"] = lines[0].split(",").index("id")
            sys.stdout.write(lines[0] + "\n")
        n = 0
        for line in lines[1:]:
            if not line:
                continue
            i = next(csv.reader([line]))[state["id_col"]]
            if i in state["seen"]:                      # 分けた境の時刻ちょうどの地震は、両方の期間に入る
                continue
            state["seen"].add(i)
            n += 1
            sys.stdout.write(line + "\n")               # USGS が返した行を、そのまま書く
        sys.stderr.write("{0}〜{1}：{2} 件\n".format(t0.strftime(fmt), t1.strftime(fmt), n))

    y0, y1 = int(a.start[:4]), int(a.end[:4])
    for y in range(y0, y1 + 1, a.step_years):
        start = a.start if y == y0 else "{0}-01-01".format(y)
        end = a.end if y + a.step_years > y1 else "{0}-01-01".format(y + a.step_years)
        if parse(start) < parse(end):
            emit(parse(start), parse(end))
    sys.stderr.write("合計 {0} 件\n".format(len(state["seen"])))


def main():
    ap = argparse.ArgumentParser(description="Rupture-adaptive window declustering（破壊域適応型の窓法）の参照実装")
    sub = ap.add_subparsers(dest="cmd")
    s = sub.add_parser("select", help="USGS の CSV の地震を、本震・余震・前震に分ける")
    s.add_argument("csv")
    s.add_argument("--min-mag", type=float, default=4.0, help="分類する地震の M の下限（既定 4.0）")
    s.add_argument("--merge-days", type=float, default=0.0, help="手順 2 の日数（既定 0 = 手順 2 をしない）")
    s.add_argument("--merge-km", type=float, default=300.0, help="手順 2 の距離（既定 300 km）")
    s.add_argument("--window", choices=["shape", "circle"], default="shape",
                   help="窓の種類。shape（既定）：形と式の窓。circle：円の窓だけ（2026-11-12 より前の定義）")
    s.add_argument("--same-cell", action="store_true", help="地震と同じ区画 1 つだけを調べる（--window circle と一緒に。以前の解析の再現用）")
    s.add_argument("--brute-force", action="store_true", help="索引を使わず全部の候補を調べる（検証用。結果は既定と同じ）")
    h = sub.add_parser("shapes", help="親の形（形を作る点の数・差し渡し・凸包の頂点）を書き出す")
    h.add_argument("csv")
    h.add_argument("--min-mag", type=float, default=6.9)
    tt = sub.add_parser("totals", help="本震ごとの破壊力総和（まとまりのエネルギーの和）を書き出す")
    tt.add_argument("csv")
    tt.add_argument("--min-mag", type=float, default=6.9, help="書き出す本震の M の下限（既定 6.9）")
    tt.add_argument("--member-min-mag", type=float, default=4.0, help="まとまりに数える地震の M の下限（既定 4.0）")
    f = sub.add_parser("fetch", help="USGS から目録の CSV を取ってきて、標準出力に書く")
    f.add_argument("--min-mag", type=float, default=4.0)
    f.add_argument("--start", default="1973-01-01")
    f.add_argument("--end", required=True, help="この日の 0 時（UTC）より前まで。例 2026-11-12")
    f.add_argument("--box", type=float, nargs=4, metavar=("MINLAT", "MAXLAT", "MINLON", "MAXLON"))
    f.add_argument("--step-years", type=int, default=2)
    a = ap.parse_args()
    if a.cmd == "select":
        cmd_select(a)
    elif a.cmd == "shapes":
        cmd_shapes(a)
    elif a.cmd == "totals":
        cmd_totals(a)
    elif a.cmd == "fetch":
        cmd_fetch(a)
    else:
        ap.print_help()


if __name__ == "__main__":
    main()
