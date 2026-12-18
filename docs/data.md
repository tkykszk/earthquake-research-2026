# Data files / データのファイル

All times are UTC. Checksums are in `SHA256SUMS` at the top of the repository. 時刻は全部 UTC。ハッシュ値はリポジトリの一番上の `SHA256SUMS`。

## data/events/

| File | Contents |
|---|---|
| `ring_rawd_20261119.json` | 28,369 earthquakes of M5.5+ and depth ≤ 300 km along the circum-Pacific seismic belt, 1900-01-01 to 2026-10-24, with the position on the baseline and the classification of RAWD 2026-11-19. 環太平洋地震帯の M5.5 以上・深さ 300 km 以下の地震と、基準線の上の位置、分類 |
| `mainshocks_M75_rawd_20261119.csv` | The 360 M7.5+ mainshocks used in the abstract. 予稿で使った M7.5 以上の本震 |
| `ring_of_fire_events_v3_20261026.parquet` | The same catalogue before classification (M5.5+, all depths), with positions on baseline v3. 分類の前の目録 |

Fields of one event in `ring_rawd_20261119.json`:

| Field | Meaning |
|---|---|
| `id` | USGS event id |
| `t`, `date` | origin time as a decimal year and as a date |
| `lat`, `lon`, `dep` | epicentre (degrees) and depth (km; `null` when the catalogue has none) |
| `mag` | magnitude used in the study; `mr` is the catalogue value before rounding |
| `x` | position on the baseline (km, 0 to `ring_km`) |
| `pd` | distance from the epicentre to the baseline (km) |
| `seg` | name of the baseline segment |
| `cls` | 1 = mainshock, 2 = aftershock, 4 = foreshock |
| `par` | id of the parent earthquake, for foreshocks and aftershocks |
| `rlo`, `rhi` | extent of the rupture zone projected on the baseline, below and above `x` (km); present for mainshocks with a rupture shape |
| `rate` | occurrence count of the cell and magnitude class, used for rarity |

Columns of `mainshocks_M75_rawd_20261119.csv`: `id, date_utc, decimal_year, latitude, longitude, depth_km, mag, x_km, rupture_below_km, rupture_above_km, segment, place`.

## results/migration_series_v0.5.0/

Main setting of the abstract (items 1 and 2; items 3 and 4 use a half width of 400 km): speed 150–1,000 km/year, half width 270 km, at most 12 years between neighbouring mainshocks, line probability ≤ 0.01, 3 or more places advancing in order.
予稿の主の条件（項目 1・2。項目 3・4 は直線の上下 400 km）：速さ 150〜1,000 km/年、直線の上下 270 km、隣の本震との間隔 12 年以内、線の確率 0.01 以下、順に進む 3 か所以上。

| File | Contents |
|---|---|
| `series.csv` | The 480 migration series. One row per series. 移動系列。1 行に 1 本 |
| `surrogate_counts.csv` | Counts in each of the 2,000 surrogates (origin times of the M7.5+ mainshocks permuted). 代替データ 1 通りごとの本数 |
| `summary.json` | Observed count, surrogate mean and one-sided p for each statistic. 数えたものごとの、実際の数・代替データの平均・片側 p |
| `surrogates/line_null_each_0..7.json` | Raw output of the item 1 test: the observed series and, for each of the 2,000 surrogates, the counts and the list of series. 項目 1 の検定の出力そのもの |
| `surrogates/long_angle_n5*.json` | Speed bands of series with 5 or more mainshocks (item 2). 速さの区間ごとの本数 |
| `series_members.csv` | Every series with the ids of its mainshocks (`n_mainshocks` = mainshocks advancing in order, counted for the series condition; `n_members` = all mainshocks in the series). 系列ごとの本震の id |
| `speed_band_bundles.json` | Per speed band: series, bundles of overlapping series, mainshocks used; against the surrogates. 速さの区間ごとの、系列・束・使う本震の数 |
| `halves_1950/` | Series detected separately before and after 1950, with 1,000 surrogates (item 2). 1950 年で分けた抽出 |
| `unused_mainshocks/` | Mainshocks not used for detection that fall near the series (item 3). 抽出に使っていない本震 |

Columns of `series.csv`:

| Column | Meaning |
|---|---|
| `speed_km_per_year` | speed of the line; positive = position on the baseline increases with time |
| `neg_log10_p` | −log10 of the line probability (the chance that as many places fall in the band) |
| `n_mainshocks` | number of M7.5+ mainshocks in the series |
| `half_width_km` | half width of the band |
| `x_first_km`, `x_last_km` | positions of the first and the last mainshock |
| `t_first`, `t_last` | their origin times (decimal year) |
| `n_M8plus` | number of M8.0+ mainshocks in the series |

Statistics in `surrogate_counts.csv` and `summary.json`: `lines` = all series; `len4`…`len8` = series with that many mainshocks or more (`len5` is item 1 of the README); `p1e3`, `p1e4` = series with line probability ≤ 10⁻³, 10⁻⁴; `events` = mainshocks that belong to at least one series; `sumlogp` = sum of `neg_log10_p`; `zone5`…`zone7` = series with that many distinct places or more; `slow_*` = the same for speeds up to 750 km/year.

## results/estimated_interval_v0.5.0/

| File | Contents |
|---|---|
| `interval_weeks_input.npz` | Intermediate table for item 4. `t0`: start of each of the 3,486 weeks (decimal year); `sub_c`: centres of the 463 cells of the baseline (km); `y`, `mu0`: M6.9+ targets in the next week and their long-term-average expectation, per week and cell (`y60`, `m60`: the same for M6.0+); `bands`: one row per estimated interval and week; `ev_*`: the target earthquakes. 項目 4 の途中の結果 |
| `series_mainshock_counts.npy` | Number of mainshocks of the series behind each row of `bands`. `bands` の行ごとの、系列の本震の数 |
| `probability/summary.json` | Weekly probability for the 16 settings (key `<mainshocks>_<ratio>`). 16 通りの条件の確率 |
| `interval/summary.json` | 95% intervals of the probability and of the ratio. 信頼区間 |
| `position_shift/position_shift_trials.json` | Counts of the real placement (trial `0`) and of 10,000 shifted placements. 位置シフト検定の試行ごとの数 |
| `position_shift/summary.json` | Observed, expected and p for the 16 settings. まとめ |
| `opposite_side/dump_*.json`, `out.txt` | Weeks, targets and latest mainshocks of the estimated interval and of the interval on the opposite side; the comparison. 反対側との比べ |

## rawd/data/ and rawd/reference_data/

See `rawd/README.md`.

## data/baseline/, data/reference/

See `docs/baseline.md`. Baseline v3 is current.
