#!/usr/bin/env python
"""Map epicentres onto the ring-of-fire baseline (position along the line, in km).

Same rules as the parquet in data/events/ (see docs/baseline.md, "How an earthquake gets its position"):
  1. Segments join consecutive waypoints with straight lines in the lat/lon plane
     (longitudes are unwrapped to 0-360 when a segment crosses 180 deg).
  2. Segment length = great-circle distance between its end points (R = 6371 km);
     position = cumulative length to the segment start + length x fraction along the segment.
  3. Each epicentre is dropped perpendicularly onto every segment (in the lat/lon plane);
     the segment with the shortest great-circle distance to the foot point wins.
  4. Plate tie-breaker: among segments within 1.3 x best + 50 km, prefer one whose end-point
     subducting-plate code equals the event's plate_id.
  5. Events farther than 1,500 km from the line are dropped.
There is no segment from the last waypoint (S-Chile) back to the first (NZ-S):
position L (one lap) and 0 are the same point.

usage:
  python scripts/ring_position.py LAT LON [PLATE]                       # one point
  python scripts/ring_position.py --verify data/events/ring_of_fire_events_v3_20261026.parquet
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WAYPOINTS_JSON = ROOT / "data" / "baseline" / "ring_of_fire_waypoints_v3.json"
MAX_DIST_KM = 1500


def haversine_km(lat1, lon1, lat2, lon2):
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = math.sin(dlat / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    return 6371.0 * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def load_waypoints(path=WAYPOINTS_JSON):
    """[(name, km, lat, lon, p_under, p_over)] with km = cumulative great-circle length"""
    raw = json.loads(Path(path).read_text())
    out, cum = [], 0.0
    for i, w in enumerate(raw):
        if i > 0:
            cum += haversine_km(raw[i - 1]["lat"], raw[i - 1]["lon"], w["lat"], w["lon"])
        out.append((w["name"], round(cum, 1), w["lat"], w["lon"], w["p_under"], w["p_over"]))
    return out


def project_to_segment(wp, lat, lon, i):
    _, km0, lat0, lon0, _, _ = wp[i]
    _, km1, lat1, lon1, _, _ = wp[i + 1]
    elon, elon0, elon1 = lon, lon0, lon1
    if abs(lon1 - lon0) > 180:
        if elon0 < 0: elon0 += 360
        if elon1 < 0: elon1 += 360
        if elon < 0: elon += 360
    dx, dy = elon1 - elon0, lat1 - lat0
    sq = dx * dx + dy * dy
    t = 0.0 if sq < 1e-10 else max(0.0, min(1.0, ((elon - elon0) * dx + (lat - lat0) * dy) / sq))
    plat, plon = lat0 + t * dy, elon0 + t * dx
    if plon > 180: plon -= 360
    return km0 + t * (km1 - km0), haversine_km(lat, lon, plat, plon)


def ring_position(wp, lat, lon, plate_id=None):
    """(position km, distance from the line km, segment index); None if farther than 1,500 km"""
    cands = sorted((d, km, i) for i in range(len(wp) - 1) for km, d in [project_to_segment(wp, lat, lon, i)])
    best = cands[0]
    if plate_id:
        lim = best[0] * 1.3 + 50
        match = [c for c in cands if c[0] <= lim and plate_id in (wp[c[2]][4], wp[c[2] + 1][4])]
        if match:
            best = match[0]
    d, km, i = best
    return None if d > MAX_DIST_KM else (km, d, i)


def verify(parquet):
    import pandas as pd
    wp = load_waypoints()
    df = pd.read_parquet(parquet)
    diff = 0.0
    for r in df.itertuples():
        km, d, _ = ring_position(wp, r.lat, r.lon, r.plate_id if isinstance(r.plate_id, str) else None)
        diff = max(diff, abs(km - r.ring_km))
    print(f"{len(df)} events, one lap {wp[-1][1]:,.1f} km, largest |difference| from the parquet = {diff:.6f} km")
    return 0 if diff < 1e-6 else 1


if __name__ == "__main__":
    if sys.argv[1:2] == ["--verify"]:
        raise SystemExit(verify(sys.argv[2]))
    lat, lon = float(sys.argv[1]), float(sys.argv[2])
    wp = load_waypoints()
    r = ring_position(wp, lat, lon, sys.argv[3] if len(sys.argv) > 3 else None)
    if r is None:
        print("farther than 1,500 km from the line (not used)")
    else:
        km, d, i = r
        print(f"position {km:,.1f} km ({km / wp[-1][1] * 360:.2f} deg), {d:,.0f} km from the line, segment {wp[i][0]} -> {wp[i + 1][0]}")
