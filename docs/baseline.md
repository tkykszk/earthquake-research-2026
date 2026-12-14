# The ring-of-fire baseline: what it is for and how it was chosen

> **Note (2026-12-19).** The comparison tables in this document (baseline v2 against v3) were computed in November 2026 with the earlier definition of mainshocks and of lines ("initial groups" and "extended groups"). The baseline itself has not changed. The current definition and results are in the README.

日本語版：[baseline.ja.md](baseline.ja.md)

The "ring-of-fire baseline" used in this research is **not an existing line. We defined it ourselves for this study.** This document explains why the line is needed, how it was built, which parts are choices, and how the results change when those choices change.

Version: v3 (2026-10-26). Waypoints: [`data/baseline/ring_of_fire_waypoints_v3.json`](../data/baseline/ring_of_fire_waypoints_v3.json).

## Summary

- **The line is a ruler.** It turns the location of each earthquake in the circum-Pacific seismic belt into one number: the distance along the line in km. The line itself is not an observed quantity.
- **The line follows plate boundaries (mainly subduction trenches), not volcanoes.** The waypoints sit on the public plate-boundary model PB2002 (Bird 2003), so anyone can rebuild the same line.
- **The line is computed as one closed loop without branches.** It starts in southern New Zealand and ends in southern Chile. **On the map the line is broken between southern New Zealand and southern South America** (about 7,900 km, on the Antarctic side). In the computation the two end points are the same position (0 km = one lap, 46,293.4 km), as if the line were connected (section 3.1).
- **From northern Sumatra the line runs 2,826 km back east to Borneo.** Seen from the Pacific, the Sunda arc (Java, Sumatra) is a dead end, so the line goes out and comes back. No plate boundary lies under the return segment (section 3.2).
- **The main result does not depend on the choice of line.** The alignment of M7.5+ earthquakes is found with both the old line (v2) and the new line (v3). The excess of M6.5–6.9 events on the lines is found with v2 but not with v3 (see "How the results change with the line").

## 1. Why a line is needed

The research question is: *does the migration of large earthquakes along the circum-Pacific seismic belt chain at a constant speed?*

To test this, each epicentre (latitude, longitude) must become a single number that says *where along the belt* it is. We plot that number against time. A sequence of earthquakes moving at constant speed appears as a straight line on this plot.

The only way to get one number is to represent the belt by one line and measure distance along it. That line is the baseline.

## 2. The circum-Pacific seismic belt is a belt, not a line

- The circum-Pacific seismic belt (also called the Ring of Fire when its volcanoes are meant) is a belt of subduction zones around the Pacific, up to about 500 km wide and about 40,000 km long. There is no agreed single line.
- PB2002 has no "circum-Pacific belt" category either. It gives boundaries between pairs of its 52 plates and, for each step, one of 7 boundary types (subduction, ridge, transform, and so on).
- Around the Pacific the boundaries split into many small plates and branch. Near Kanto (Japan), for example, five boundaries meet.

So **we had to decide which boundaries to follow and which branch to take.** The choices are listed below.

## 3. Choices and reasons

| Choice | What we did | Why | Effect of choosing differently |
|---|---|---|---|
| What the line follows | Plate boundaries, mainly subduction trenches; waypoints on PB2002 | Most M7.5+ earthquakes occur on subduction plate boundaries. Tying the line to public data makes it reproducible | The volcanic front lies 100–300 km landward of the trench. A volcanic-front line would change the positions. **Not decided yet** (section 6) |
| Closed loop | One lap = 46,293.4 km. The last point (southern Chile) and the first point (southern New Zealand), which are not connected on the map, are the same position; there is no segment between them | Treat the rim as one continuous system so that sequences are not cut at an end (section 3.1) | The two points are about 7,900 km apart (Antarctic side); that gap counts as 0 km. 245 events beyond the ends pile up at the end positions |
| Start point | Southern New Zealand (45.00°S, 174.00°E) = 0 km | On a loop, distances and speeds do not depend on where you start. Same start as v2 | The plot has a seam at 0 km / one lap. The live preview draws copies shifted by one lap above and below the seam |
| Branches | Near Japan: Nankai Trough → Sagami Trough → Japan Trench. The Izu–Bonin–Mariana arc is not followed | A single number requires an unbranched line. We kept the main branch with the most large earthquakes | Izu–Bonin–Mariana events are assigned to nearby segments (Sagami, Nankai, …) or dropped if farther than 1,500 km |
| Areas left out | Izu–Bonin–Mariana arc, Antarctic Peninsula, north of northern Sumatra (Andaman), south of southern New Zealand (Puysegur Trench) | To keep one branch; also inherited from v2 | Events there are assigned to nearby segments or not used |
| Sumatra → Borneo return | One segment (2,826 km) back east from northern Sumatra to Borneo | The Sunda arc is a dead end seen from the Pacific; an unbranched line can include it only by going out and back (section 3.2) | No plate boundary under this segment (up to 1,170 km away). Andaman and northern Sumatra events are assigned to its first few hundred km |
| Waypoint positions | 94 points: the 93 v2 points moved onto PB2002 boundaries (section 4) | The v2 points were placed by hand with no record of their source. Snapping to public data makes them reproducible | Moving points shifts event positions by tens to hundreds of km |
| Shape between points | Straight lines in the latitude–longitude plane (not great-circle arcs) | Same computation as v2, so v2 and v3 can be compared under the same rules | Median spacing is 437 km; long high-latitude segments differ most from great circles |
| Distance scale | Segment length = great-circle distance between its end points (R = 6,371 km); position = sum of segment lengths from the start | Close to the real length along the line | — |
| Assigning an earthquake | Drop the epicentre perpendicularly onto each segment and take the segment with the shortest distance. If other segments lie within 1.3 × that distance + 50 km, prefer one on the same plate as the epicentre. Drop events more than 1,500 km from the line | Reduces assignment to the wrong arc where boundaries run close together (e.g. Japan). 1,500 km removes events far from the rim (continental interiors, ridges). No regional exceptions | 30,067 of 39,823 M5.5+ events are kept |

### 3.1 The Antarctic seam: a broken line computed as connected

- **On the map the line is broken.** There is no segment between the last point (southern Chile, 44.91°S 75.83°W) and the first point (southern New Zealand, 45.00°S 174.00°E). They are about 7,900 km apart (great circle). Between them, around the Antarctic plate, PB2002 has ridges and transform faults.
- **In the computation it is connected.** Southern Chile at 46,293.4 km and southern New Zealand at 0 km are the same position; as angles, 359° and 0° are neighbours.
- **What crosses 0 km and what does not:** The initial and extended groups of the live preview and their tests (`scripts/lib/line_detect.js`, `scripts/line_null_stats.cjs`) draw lines and measure distances across 0 km. The paper-style counting (the older velocity scan, not yet in this repository) does not; a sequence crossing 0 km is split in two there.
- **Why:** To treat the rim as one continuous system so that sequences are not cut at 0 km. Few M7.5+ mainshocks occur on the Antarctic side.
- **Consequence 1: South America and New Zealand become neighbours.** The 7,900 km between them is 0 km in position, so a line passing between the two regions looks much faster (or shorter) than it really is.
- **Consequence 2: events beyond the ends pile up at the end positions.** Events beyond the ends (Macquarie Ridge, south of New Zealand, the southern tip of South America) within 1,500 km of the line are assigned to an end point (0 km or 46,293.4 km): 245 events (170 at 0 km, 75 at 46,293.4 km), including 9 M7.5+ mainshocks (e.g. 1989 Macquarie Ridge M8.0, 2004 Tasman Sea M8.1). Their median distance from the end point is 796 km.
- **Not yet examined:** a line that includes the Antarctic side as a segment of its real length (about 7,900 km).

### 3.2 The east–west segment across Malaysia: out to the Sunda arc and back

- **Route:** The line runs west along the Sunda Trench: Timor → Bali → Java → southern, central and northern Sumatra (2.90°N 93.91°E). It then returns east in one straight 2,826 km segment to Borneo (0.92°N 119.26°E). Both points are near the same latitude, so on the map the segment runs east–west across the Malay Peninsula and Borneo. The line continues to northern Sulawesi → Mindanao → the Philippines.
- **Why:** Seen from the boundaries around the Pacific, the Sunda arc is a dead end: north of Sumatra it continues through the Andaman Islands towards the Himalaya (the Alpine–Himalayan belt), not back to the Pacific. Yet the Sunda arc has many large earthquakes (e.g. 2004 Sumatra–Andaman M9.1). The only way to include it in one unbranched line is to go out and come back; the shortest return is a straight segment.
- **Record:** This route was inherited from the old v2 (2026-05-06, no record of how it was made). The reason above is the intent read from the shape of the line. v3 moved the points onto PB2002 but kept the order.
- **Consequence 1: 6% of the lap has no plate boundary under it.** The Sumatra-N → Borneo segment (16,080–18,906 km) is up to 1,170 km from any boundary.
- **Consequence 2: Andaman and northern Sumatra events land at the start of this segment.** 432 events are assigned to it; half of them within 256 km of its start, because events north-east of the Sumatra-N point (Andaman–Nicobar, near Myanmar) fall onto it when dropped perpendicularly. The 2004 Sumatra–Andaman earthquake (M9.1, 16,306 km), the 1907 Sumatra earthquake (M8.2) and the 2010 northern Sumatra earthquake (M7.8) are among them. 84 events lie more than 600 km into the segment (Indonesia 75, Malaysia 7, Philippines 2).
- **Consequence 3: the Sunda arc and the Philippines are 2,826 km farther apart than in reality.** A line joining events in northern Sumatra and Mindanao is measured through this segment.
- **Alternatives not yet tried:** (a) leave out the Sunda arc and go from the Banda Sea directly to Sulawesi; (b) treat the dead end separately from the other segments.

## 4. Waypoint placement (v3)

The 93 v2 points were moved onto PB2002 boundaries by these rules:

1. If the nearest point on a subduction segment is within 260 km, move there.
2. Otherwise, if the nearest point on any boundary is within 260 km, move there.
3. Otherwise, keep the point. Southern New Zealand (nearest boundary 298 km) and Luzon (nearest subduction zone 344 km) were kept.

Four points would break the line under these rules, so their boundary was named explicitly:

| Point | What the rule would do | Boundary used |
|---|---|---|
| Taiwan | Land on the same spot as Taiwan-S | ON-PS |
| Sagami | Move west of Tokai, reversing the order | OK-PS (Sagami Trough) |
| Yakutat | Land on the same spot as Alaska-E | NA-PA |
| BC (western Canada) | Be pulled onto a subduction zone | NA-PA (Queen Charlotte Fault) |

The Sagami Trough curves south of the Boso Peninsula, so one point was added between Sagami and Boso (Sagami-E, 34.51°N 140.91°E). The v2 line crossed the tip of the Boso Peninsula; v3 passes about 17 km south of it (Nojimazaki).

Points moved by a median of 79.6 km (maximum 253.6 km, Mindanao-S). Sampling v3 every 25 km, the distance to the nearest PB2002 boundary has a median of 14 km, and 90% of the line is within 130 km.

![Kuril Islands to Okinawa (Mercator)](../figures/baseline_japan.svg)

Blue thick line: PB2002 subduction boundaries. Grey line: other boundaries. Orange: baseline v3. Grey dashed: old v2. Labels give the v3 position in km. The blue line running south from Sagami is the Izu–Bonin Trench, which the baseline does not follow. Whole Pacific: [`figures/baseline_pacific.svg`](../figures/baseline_pacific.svg).

## 5. How the results change with the line

Everything was recomputed with both v2 and v3 on the same earthquake data (up to 2026-10-24).

| Test | v3 | v2 (old) | Effect of the line |
|---|---|---|---|
| Alignment of M7.5+ (paper counting, clusters of 30 days / 100 km merged) | p = 0.015 | p = 0.009 | None |
| Number of initial groups with line probability ≤ 10⁻⁴, vs. 2,000 time-shuffled datasets | 81 vs. mean 47.8, p = 0.0005 | 76 vs. 48.1, p = 0.0040 | None |
| Initial groups | 362 | 358 | Almost none |
| Extended groups | 275 | 277 | Almost none |
| M6.5–6.9 on the lines (pre-specified test) | 248 vs. 233.3, p = 0.17 | 285 vs. 246.7, p = 0.009 | **Changes** (not significant with v3) |

The main result (M7.5+ alignment) holds for both lines. The M6.5–6.9 result depends on the line, so we report it only as a candidate.

## 6. Open questions

- **What to follow:** v3 follows plate boundaries (trenches). We plan to repeat the analysis with a volcanic-front line (e.g. built from the Smithsonian Global Volcanism Program list) and check whether the results change.
- **Branches left out:** Lines including Izu–Bonin–Mariana, Andaman or the Antarctic Peninsula have not been tried.
- **The Antarctic seam:** The effect of treating southern Chile and southern New Zealand as the same position has not been examined (section 3.1).
- **The Sunda return:** No comparison yet with a line that leaves out the Sunda arc (section 3.2).

## 7. Rebuilding

```sh
# Rebuild the v3 points (SHA-256 410312ac…, identical to the bundled file)
python scripts/waypoints_snap_pb2002.py data/reference/PB2002_steps.json --out v3.json \
  --max-km 260 --fix Taiwan=ON-PS Sagami=OK-PS Yakutat=NA-PA BC=NA-PA

# Distances from the v2 points to PB2002
python scripts/waypoint_pb2002_check.py data/reference/PB2002_boundaries.json check.json

# Position of one earthquake (2011 Tohoku → 25,016.5 km, 137 km from the line)
python scripts/ring_position.py 38.297 142.373 PA

# Check that the bundled positions follow these rules
python scripts/ring_position.py --verify data/events/ring_of_fire_events_v3_20261026.parquet

# Figures
python scripts/baseline_figure.py figures --standalone
```

## References

- Bird, P. (2003). An updated digital model of plate boundaries. *Geochemistry, Geophysics, Geosystems*, 4(3), 1027. doi:10.1029/2001GC000252
- PB2002 GeoJSON: Hugo Ahlenius, Nordpil and Peter Bird (Open Data Commons Attribution License 1.0)
