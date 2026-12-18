# RAWD: rupture-adaptive window declustering / 破壊域適応型の窓法

A method that divides an earthquake catalogue into mainshocks, aftershocks and foreshocks. The range treated as aftershocks is set for each earthquake from its magnitude and the shape of its rupture zone, instead of a circle around the epicentre. Classification version: RAWD 2026-11-19.

地震の目録を、本震・余震・前震に分ける方法です。余震とする範囲を、震央を中心とする円ではなく、地震ごとに、規模と破壊域の形に合わせて決めます。分類の版は RAWD 2026-11-19 です。

| File | Contents |
|---|---|
| `viewer.html` | Viewer (v1.0.0, © 2026 tkykszk). Open it in a browser; no network needed. It holds the Japan-region catalogue (M4.0+, 49,262 events) and classifies it in the page. "CSV を開く" loads any CSV with the USGS columns. ビューアー。ブラウザで開くだけで動く |
| `update.py` | Re-embeds the catalogue and the dated remarks into `viewer.html` at any time (see below). ビューアーの中の目録とリマークを、いつでも入れ直す |
| `remarks.json`, `UPDATES.md` | The dated remarks, and the same list as a table. The viewer shows them under "更新とリマーク". 日付つきの注記 |
| `mainshock_extraction.py` | Reference implementation: one file, Python standard library only. `fetch`, `select`, `shapes`, `totals`. 参照実装 |
| `verify_reference.py` | Compares your own classification with the reference data by event id. 手元の分類を参照データと照合する |
| `reference_data/` | Event id, class, parent id, occurrence count, and cluster totals. 参照データ |
| `data/rawd_japan_M4_1973_2026.csv` | Japan region (28.125–50.625°N, 123.75–157.5°E), M4.0+, 49,262 events: USGS columns plus `class`, `parent_id`, `n_1980_2025` |
| `data/rawd_japan_M4_mainshocks.csv` | The 9,386 mainshocks among them |
| `data/rawd_japan_M69_mainshocks_totals.csv` | The 66 mainshocks of M6.9+ with the numbers of foreshocks and aftershocks, the cluster energy sum as a magnitude, and the sum coefficient |
| `data/rawd_world_M5_1900_2026.csv` | World, M5.0+, 1900–2026, 107,110 events, same columns. The viewer loads it with "CSV を開く" |
| `data/rawd_world_M5_mainshocks.csv` | The 62,257 mainshocks among them |

Columns: `class` is `mainshock`, `aftershock`, `foreshock` or `independent` (a small earthquake that is neither rare nor inside any window). `parent_id` is the id of the parent of an aftershock or a foreshock. `n_1980_2025` is the number of earthquakes in the same cell (geohash, 3 characters) and magnitude class in 1980–2025, used to decide rarity.

## Reproduce / 同じ結果を出す

```sh
python mainshock_extraction.py select data/rawd_japan_M4_1973_2026.csv > classes.tsv          # about 20 s
python verify_reference.py data/rawd_japan_M4_1973_2026.csv reference_data/classes_japan_M4_rawd_261119.ids.tsv
python mainshock_extraction.py fetch --min-mag 5.0 --start 1900-01-01 --end 2026-11-12 > world.csv   # world catalogue from the USGS, about 10 min
```

## Update the data and add remarks / データの更新とリマーク

`viewer.html` is a static file: the catalogue and the remarks are written inside it. `update.py` (Python standard library only) rewrites those two parts in place, so the file can be refreshed at any time and still opens without a network.

`viewer.html` は、目録とリマークを中に書き込んだ静的なファイルです。`update.py` は、その 2 か所だけを書き換えます。

```sh
python update.py show                         # what the viewer holds now / いまの中身
python update.py data                         # fetch the Japan-region catalogue (M4.0+, from 1973) from the USGS up to today and embed it, a few minutes
python update.py data --csv my_catalogue.csv  # embed a CSV you already have (USGS columns)
python update.py remark "text of the remark"  # add a dated remark / リマークを足す
python update.py embed                        # after editing remarks.json by hand
python update.py check                        # is there a newer release of the viewer on GitHub?
python update.py upgrade                      # replace viewer.html with the latest release; your remarks are kept, the old file stays as viewer.html.bak
```

Versions of the viewer are published on the Releases page of this repository (https://github.com/tkykszk/earthquake-research-2026/releases), each with `viewer.html` attached. The viewer shows its own version next to the title; the button "更新を確認" in "更新とリマーク" asks GitHub for the latest release (only when pressed) and gives the link to the new file.

ビューアーの版は、このリポジトリの Releases のページで管理します。ビューアーの「更新とリマーク」の中の「更新を確認」を押すと、最新の版があるかを GitHub に問い合わせます（押したときだけ通信します）。

- `data` also saves the fetched catalogue as `data/usgs_japan_M4_latest.csv` (not tracked by git) and adds a remark with the old and new numbers of events.
- The reference data (`reference_data/`, `data/rawd_*.csv`) are not changed by `update.py`. They stay at the classification version RAWD 2026-11-19, so the numbers in the paper can still be checked.
- The USGS revises its catalogue, so a refreshed viewer can differ from the reference data in a small number of events.

The definition, how each value was decided, and the checks are in `../docs/rawd_paper_draft.ja.pdf` and `../docs/rawd_subnote.ja.pdf`.
