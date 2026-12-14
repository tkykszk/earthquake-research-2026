#!/usr/bin/env python
"""環太平洋火山帯線（本論文の基準線）と PB2002 のプレート境界を重ねた図を、SVG で書き出す

図 1：全体（正距円筒図法、太平洋を中心に東経 85°〜西経 65°）
図 2：千島列島〜沖縄の拡大図（メルカトル図法、東経 120°〜162°、北緯 22°〜52°）
描くもの：陸（Natural Earth）、PB2002 の境界（沈み込み帯とそれ以外を分ける）、基準線 v2（2026-05-06）と v3（PB2002 に合わせたもの）
色は CSS の変数（--land, --pb-sub, --pb-other, --v2, --v3, --ink, --mut）で塗るので、ページの明るい・暗い表示に合わせて変わる。

usage: python scripts/baseline_figure.py figures [--standalone]
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REF = ROOT / "data" / "reference"


def topo_land(path):
    """topojson の land を、外周の点の列（経度, 緯度）の一覧にする"""
    t = json.loads(Path(path).read_text())
    sc, tr = t["transform"]["scale"], t["transform"]["translate"]
    arcs = []
    for a in t["arcs"]:
        x = y = 0
        pts = []
        for dx, dy in a:
            x += dx; y += dy
            pts.append((x * sc[0] + tr[0], y * sc[1] + tr[1]))
        arcs.append(pts)
    arc = lambda i: arcs[i] if i >= 0 else arcs[~i][::-1]
    rings = []
    for g in t["objects"]["land"]["geometries"]:
        polys = g["arcs"] if g["type"] == "MultiPolygon" else [g["arcs"]]
        for poly in polys:
            for ring in poly[:1]:
                pts = []
                for i in ring:
                    pts += arc(i)
                rings.append(pts)
    return rings


def waypoints(name):
    return json.loads((ROOT / "data" / "baseline" / f"ring_of_fire_waypoints_{name}.json").read_text())


def pb_lines():
    out = []
    for f in json.loads((REF / "PB2002_boundaries.json").read_text())["features"]:
        out.append((f["properties"]["Type"] == "subduction", f["geometry"]["coordinates"]))
    return out


def path_d(pts, X, Y, close=False, unwrap=True):
    """点の列を SVG の path にする。経度が 180° 以上とぶところで線を切る"""
    d, prev = [], None
    for lo, la in pts:
        if prev is not None and unwrap and abs(lo - prev) > 180:
            d.append(None)
        d.append((X(lo), Y(la)))
        prev = lo
    s, first = "", True
    for p in d:
        if p is None:
            first = True
            continue
        s += ("M" if first else "L") + f"{p[0]:.1f} {p[1]:.1f}"
        first = False
    return s + ("Z" if close else "")


def svg(w, h, X, Y, land, title, aria, wp_labels=None, lon_ticks=(), lat_ticks=(), notes=()):
    lo360 = lambda lo: lo % 360
    s = [f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="{aria}" font-family="var(--f-body)" font-size="12">',
         f'<defs><clipPath id="clip-{title}"><rect x="0" y="0" width="{w}" height="{h}"/></clipPath></defs>',
         f'<rect x="0" y="0" width="{w}" height="{h}" fill="var(--sea)"/>', f'<g clip-path="url(#clip-{title})">']
    inside = lambda lo, la: -50 <= X(lo360(lo)) <= w + 50 and -50 <= Y(la) <= h + 50
    for ring in land:
        if not any(inside(lo, la) for lo, la in ring):   # 図の外の陸は描かない
            continue
        s.append(f'<path d="{path_d([(lo360(lo), la) for lo, la in ring], X, Y, True)}" fill="var(--land)" stroke="none"/>')
    for la in lat_ticks:
        s.append(f'<line x1="0" x2="{w}" y1="{Y(la):.1f}" y2="{Y(la):.1f}" stroke="var(--grid)" stroke-width="0.6"/>'
                 f'<text x="4" y="{Y(la) - 3:.1f}" fill="var(--mut)" font-size="10">{abs(la)}°{"N" if la > 0 else "S" if la < 0 else ""}</text>')
    for lo in lon_ticks:
        s.append(f'<line y1="0" y2="{h}" x1="{X(lo):.1f}" x2="{X(lo):.1f}" stroke="var(--grid)" stroke-width="0.6"/>'
                 f'<text x="{X(lo) + 3:.1f}" y="{h - 4}" fill="var(--mut)" font-size="10">{lo if lo <= 180 else lo - 360}°{"E" if lo <= 180 else "W"}</text>'.replace("-", "−", 0))
    for sub, cs in pb_lines():
        if not sub:
            s.append(f'<path d="{path_d([(lo360(lo), la) for lo, la in cs], X, Y)}" fill="none" stroke="var(--pb-other)" stroke-width="1.2"/>')
    for sub, cs in pb_lines():
        if sub:
            s.append(f'<path d="{path_d([(lo360(lo), la) for lo, la in cs], X, Y)}" fill="none" stroke="var(--pb-sub)" stroke-width="2.2"/>')
    for name, style in (("v2", 'stroke="var(--v2)" stroke-width="1.6" stroke-dasharray="5 4"'), ("v3", 'stroke="var(--v3)" stroke-width="2"')):
        wp = waypoints(name)
        s.append(f'<path d="{path_d([(lo360(w_["lon"]), w_["lat"]) for w_ in wp], X, Y)}" fill="none" {style}/>')
        r = 2.6 if name == "v3" else 2.2
        for w_ in wp:
            fill = "var(--v3)" if name == "v3" else "var(--paper)"
            s.append(f'<circle cx="{X(lo360(w_["lon"])):.1f}" cy="{Y(w_["lat"]):.1f}" r="{r}" fill="{fill}" stroke="var(--{name})" stroke-width="1"/>')
    if wp_labels:
        wp = {w_["name"]: w_ for w_ in waypoints("v3")}
        s.append('<g paint-order="stroke" stroke="var(--paper)" stroke-width="3" stroke-linejoin="round">')
        for name, dx, dy, anc in wp_labels:
            w_ = wp[name]
            s.append(f'<text x="{X(lo360(w_["lon"])) + dx:.1f}" y="{Y(w_["lat"]) + dy:.1f}" text-anchor="{anc}" fill="var(--ink)" font-size="11">'
                     f'{name} {w_["km"]:,.0f} km</text>')
        s.append("</g>")
    if notes:   # 注記：(経度, 緯度, dx, dy, 寄せ方, 行の一覧)
        s.append('<g paint-order="stroke" stroke="var(--paper)" stroke-width="3" stroke-linejoin="round">')
        for lo, la, dx, dy, anc, lines in notes:
            x, y = X(lo360(lo)) + dx, Y(la) + dy
            s.append(f'<text x="{x:.1f}" y="{y:.1f}" text-anchor="{anc}" fill="var(--ink)" font-size="11">'
                     + "".join(f'<tspan x="{x:.1f}" dy="{0 if i == 0 else 13}">{t}</tspan>' for i, t in enumerate(lines)) + "</text>")
        s.append("</g>")
    s.append("</g></svg>")
    return "\n".join(s)


# --standalone：色を SVG の中に持たせる（GitHub などで、ページの CSS なしに開くとき）。明るい表示と暗い表示の両方
STANDALONE_STYLE = (
    "<style>svg{--paper:#ffffff;--ink:#1d2430;--mut:#5a6473;--land:#e6e9ee;--sea:#f4f7fa;--grid:#e1e6ec;"
    "--pb-sub:#2563eb;--pb-other:#93a4bd;--v2:#6b7280;--v3:#c2410c;--f-body:system-ui,sans-serif}"
    "@media (prefers-color-scheme:dark){svg{--paper:#1a2028;--ink:#e3e8ef;--mut:#9aa5b4;--land:#252d37;--sea:#141a21;"
    "--grid:#26303b;--pb-sub:#60a5fa;--pb-other:#52627a;--v2:#9aa5b4;--v3:#fb923c}}</style>")


# 全体の図の注記：地図の上で途切れている所と、行って戻る区間（docs/baseline.ja.md 3.1・3.2 節）
PACIFIC_NOTES = [
    (174.0, -45.0, 8, 4, "start", ["始点 0 km（ニュージーランド南部）"]),
    (-75.83, -44.91, -10, -30, "end", ["終点 46,293 km（チリ南部）", "計算では始点と同じ位置。", "地図の上では、ここで途切れる"]),
    (93.91, 2.9, 2, -30, "start", ["スマトラ北部 → ボルネオ：", "東へ 2,826 km 戻る（下に境界なし）"]),
]


def write(path, text, standalone):
    if standalone:
        text = text.replace('<svg viewBox', '<svg xmlns="http://www.w3.org/2000/svg" viewBox', 1)
        text = text.replace("<defs>", STANDALONE_STYLE + "<defs>", 1)
    path.write_text(text, encoding="utf-8")


def main():
    out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
    standalone = "--standalone" in sys.argv[2:]
    # 図 1：全体。東経 85°〜西経 65°（= 295°）、南緯 50°〜北緯 65°
    W, H, L0, L1, B0, B1 = 900, 500, 85.0, 295.0, -50.0, 65.0
    X = lambda lo: (lo - L0) / (L1 - L0) * W
    Y = lambda la: (B1 - la) / (B1 - B0) * H
    land = topo_land(REF / "world_110m.json")
    write(out / "baseline_pacific.svg", svg(W, H, X, Y, land, "pac", "PB2002 のプレート境界と、環太平洋火山帯線 v2・v3（太平洋全体）",
                                                   lon_ticks=range(90, 300, 30), lat_ticks=range(-40, 70, 20), notes=PACIFIC_NOTES), standalone)
    # 図 2：千島列島〜沖縄。メルカトル図法
    L0, L1, B0, B1, W = 120.0, 162.0, 22.0, 52.0, 760
    merc = lambda la: math.log(math.tan(math.pi / 4 + math.radians(la) / 2))
    k = W / math.radians(L1 - L0)
    H = round((merc(B1) - merc(B0)) * k)
    X = lambda lo: math.radians(lo - L0) * k
    Y = lambda la: (merc(B1) - merc(la)) * k
    land = topo_land(REF / "world_50m.json")
    labels = [("Taiwan", 8, -6, "start"), ("Ryukyu-S", 8, 14, "start"), ("Ryukyu-N", 8, 14, "start"), ("Kyushu-S", 8, 14, "start"),
              ("Japan-S", 6, 16, "start"), ("Tokai", -6, 16, "end"), ("Sagami", -6, -8, "end"), ("Sagami-E", 6, 16, "start"),
              ("Boso", 8, 4, "start"), ("Japan-N", 8, 4, "start"), ("Sanriku", 8, 4, "start"), ("Hokkaido-E", 8, 4, "start"),
              ("Kuril-S", 8, 4, "start"), ("Kuril", 8, 4, "start"), ("Kuril-N", -8, -6, "end"), ("Kamchatka-S", -8, -6, "end")]
    write(out / "baseline_japan.svg", svg(W, H, X, Y, land, "jp", "PB2002 のプレート境界と、環太平洋火山帯線 v2・v3（千島列島〜沖縄）", labels,
                                                 lon_ticks=range(125, 162, 5), lat_ticks=range(25, 52, 5)), standalone)
    print("wrote", out / "baseline_pacific.svg", out / "baseline_japan.svg", f"japan {W}x{H}")


if __name__ == "__main__":
    main()
