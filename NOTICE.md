# Notice

Earthquake research 2026: hypocentre migration along the circum-Pacific seismic belt
Copyright 2026 Suzuki Taka <tkykszk@gmail.com>

Code in this repository is licensed under the Apache License, Version 2.0 ([LICENSE](LICENSE)).
Documents, figures, the baseline, derived data and results are licensed under CC BY 4.0 ([LICENSE-CC-BY-4.0.md](LICENSE-CC-BY-4.0.md)).

## Third-party data and software

| Item | Files | Source | Terms |
|---|---|---|---|
| Earthquake catalogue | `data/events/*`, `rawd/data/*.csv`, the catalogue embedded in `rawd/viewer.html` (origin time, location, depth, magnitude, id, place) | USGS ANSS Comprehensive Earthquake Catalog (ComCat), https://earthquake.usgs.gov/ | Public domain (US Government work) |
| ISC-GEM events inside the USGS catalogue | Events whose id starts with `iscgem` or `iscgemsup`: 10,002 of the 28,369 events in `data/events/ring_rawd_20261119.json` (169 of the 360 M7.5+ mainshocks), 17,138 of the 107,110 rows of `rawd/data/rawd_world_M5_1900_2026.csv`, and 17 rows of `rawd/data/rawd_japan_M4_1973_2026.csv` | ISC-GEM Global Instrumental Earthquake Catalogue, International Seismological Centre, doi:10.31905/D808B825 | CC BY-SA 3.0 |
| Plate boundaries PB2002 | `data/reference/PB2002_*.json` | Bird, P. (2003), An updated digital model of plate boundaries, *Geochemistry, Geophysics, Geosystems*, 4(3), 1027, doi:10.1029/2001GC000252. GeoJSON by Hugo Ahlenius, Nordpil and Peter Bird | ODC-BY 1.0 |
| Coastlines | `data/reference/world_50m.json`, `world_110m.json`, the coastlines embedded in `rawd/viewer.html` | Natural Earth | Public domain |
| plotly.js v2.34.0 | embedded in `rawd/viewer.html` | Copyright 2012-2024 Plotly, Inc. | MIT |

The columns added by this study (classification, parent id, occurrence count, cluster totals, position on the baseline, rupture extent on the baseline) are covered by CC BY 4.0. The catalogue values next to them keep the terms above.

Data of the Japan Meteorological Agency unified hypocentre catalogue were used for one check in the RAWD paper (section 4.6). They are not included in this repository.
