# Earthquake research 2026: hypocentre migration along the circum-Pacific seismic belt

日本語の説明は下にあります（[日本語](#日本語)）。

Mogi (1968) reported that the source regions of great earthquakes migrated along the circum-Pacific seismic belt at 150–270 km per year. This repository holds the data, the definitions and the tools used to test whether such migration can be told apart from chance, using M7.5+ mainshocks from 1900 to 2026.

Each earthquake is placed on a **baseline**: one closed line around the Pacific, drawn along plate boundaries. Its position is the distance along that line (km). On a plot of origin time against position, a migration at constant speed is a straight line.

## Main results (abstract v0.6.1, data up to 2026-10-24)

The study uses 360 mainshocks of M7.5 or larger (depth ≤ 300 km), selected with the rupture-adaptive window declustering described below. The comparison uses surrogate data: the occurrence times are shuffled at random among the mainshocks. The uneven distribution in space and the clustering of the times are kept; which mainshock occurred at which time is not, so pairs that followed each other at nearby places are broken up too.

| Item | Result |
|---|---|
| 1. Are there more migration series than in surrogate data? | Yes. Series with 5 or more mainshocks: 306, against a surrogate mean of 243.0 (2,000 surrogates, one-sided p = 0.0025) |
| 2. Do the speeds cluster? | Yes. 700–850 km/year stands out (+4.1σ, local p = 0.0005, global p = 0.0040); 200–270 km/year, the range reported by Mogi, is next (local p = 0.011). The speed distribution found before 1950 and after 1950 correlate (r = 0.251, p = 0.003) |
| 3. Do mainshocks not used for detection fall near the series? | Yes. Series detected from M7.5–7.69 mainshocks only have 33 unused M7.7+ mainshocks within ±400 km (the series are detected with the same half width), against a surrogate mean of 17.5 (local p = 0.001; p ≤ 0.015 after correction over 15 settings) |
| 4. Is the weekly probability higher where a series is extended forward in time? | In the estimated interval (the series extended at the same speed past its latest mainshock), the probability of an M6.9+ earthquake in the next week is 1.16%, against a long-term-average probability of 0.34% at the same place: 3.4 times (95% interval 1.6–6.7). Of the 16 settings tried, this is the largest value among the 10 settings with 15 or more events, which give 1.3–3.4 times; the other 6 settings have fewer than 15 events and give 2.5–10.2 times. The series of this item are detected within ±400 km of the line. The intervals hold 16 earthquakes against 4.2 expected from the long-term average (3.8 times); when the intervals are shifted at random along the belt, the ratio to the expected number is that large once in 10,000 trials (p = 0.0002) |

What is not yet settled: whether the higher probability in item 4 is limited to the side toward which the series moves. The comparison with the opposite side rests on 16 latest mainshocks in 4 regions, and its interval includes "no difference".

A migration series is a set of M7.5+ mainshocks at 3 or more places that advance in order of time along a straight line of speed 150–1,000 km/year, within ±270 km of the line (items 1 and 2; ±400 km in items 3 and 4), with at most 12 years between neighbours. Pairs are not used: two points always lie on a line.

## Documents

| Document | Contents |
|---|---|
| [docs/eqpsj2026_abstract_v0.6.1.ja.pdf](docs/eqpsj2026_abstract_v0.6.1.ja.pdf) | Extended abstract (Japanese, 7 pages): definitions, the four items above, figures. v0.6.1 revises the submitted and printed version ([v0.5.0](docs/eqpsj2026_abstract_v0.5.0.ja.pdf), 6 pages); the numbers and conclusions are the same. What changed: (1) the position-shift test compares the ratio to the expected number, not the count, and the count comparison is now given beside it (330 of 10,000 trials, p = 0.033); (2) the 1,731 interval-weeks are counted with series speeds rounded to integers (1,752 and 1.14% without rounding); (3) what the shape comparison p = 0.18 is compared with; (4) what the surrogate data keep; (5) the 3.4 times is the largest among the 10 settings with 15 or more events; (6) the series of items 3 and 4 are detected within ±400 km of the line |
| [docs/rawd_paper_draft.ja.pdf](docs/rawd_paper_draft.ja.pdf) | How mainshocks are selected: rupture-adaptive window declustering (RAWD). Draft paper (Japanese) |
| [docs/rawd_subnote.ja.pdf](docs/rawd_subnote.ja.pdf) | A companion note to the RAWD paper in question-and-answer form (Japanese) |
| [docs/baseline.md](docs/baseline.md) ([日本語](docs/baseline.ja.md)) | Why the baseline exists and every choice made in building it |
| [docs/data.md](docs/data.md) | Every data file: contents, columns, source, licence |
| [docs/reproduce.md](docs/reproduce.md) | Commands that recompute items 1–4 from the files in this repository, with the expected values |

## Layout

```
data/baseline/    baseline waypoints (v3 current, v2 old)
data/events/      circum-Pacific M5.5+ earthquakes with positions on the baseline and the RAWD classification;
                  the 360 M7.5+ mainshocks as CSV
data/reference/   PB2002 plate boundaries, Natural Earth coastlines
results/          migration_series_v0.5.0/: the 480 series, the 2,000 surrogates, the halves split at 1950, the unused-mainshock test
                  estimated_interval_v0.5.0/: weekly probability, its interval, the position-shift test, the opposite-side comparison
rawd/             mainshock selection: single-file reference implementation, reference data, offline viewer
scripts/analysis/ detection of migration series and the tests of items 1–4 (versions used for abstract v0.5.0)
scripts/baseline/ baseline construction and positions on the baseline
figures/          maps of PB2002 and the baseline (SVG)
```

## Quick start

```sh
shasum -a 256 -c SHA256SUMS                                   # check the data files
open rawd/viewer.html                                         # mainshock / aftershock viewer; works offline
python rawd/mainshock_extraction.py select rawd/data/rawd_japan_M4_1973_2026.csv > classes.tsv     # about 20 s, standard library only
python rawd/verify_reference.py rawd/data/rawd_japan_M4_1973_2026.csv rawd/reference_data/classes_japan_M4_rawd_261119.ids.tsv
```

Items 1–3 can be recomputed from the event file in this repository. Item 4 can be recomputed from an intermediate table of interval-weeks that is included; the scripts that build that table from the event file will be added after the December 2026 meeting. The commands and the expected values are in [docs/reproduce.md](docs/reproduce.md).

## Licences

Code: Apache License 2.0 ([LICENSE](LICENSE)). Documents, figures, the baseline, derived data and results: CC BY 4.0 ([LICENSE-CC-BY-4.0.md](LICENSE-CC-BY-4.0.md)). Third-party data keep their own terms; see [NOTICE.md](NOTICE.md).

---

## 日本語

茂木清夫（Mogi, 1968）は、巨大地震の震源域が環太平洋地震帯に沿って年 150〜270 km で移動することを示しました。このリポジトリは、この震源移動が偶然の並びと区別できるかを、1900〜2026 年の M7.5 以上の本震で調べるための、データ・定義・道具を置く場所です。

地震の位置は、**基準線**（プレート境界に沿って引いた、太平洋をかこむ 1 本の閉じた線）に沿った長さ（km）で表します。横軸を発震時刻、縦軸を位置とする図で、一定の速さの移動は直線になります。

### 主な結果（予稿 v0.6.1、2026-10-24 までのデータ）

対象は、M7.5 以上・深さ 300 km 以下の本震 360 件です。本震は、下の「破壊域適応型の窓法」で選びました。比べる相手は代替データで、本震の発生時刻を、本震の間でランダムに入れ替えて作ります。位置の偏りと、時刻の集まり方は残ります。どの本震がどの時刻に起きたかの対応は残らないので、近い場所で続けて起きた本震の組も崩れます。

| 項目 | 結果 |
|---|---|
| 1. 移動系列は、代替データより多いか | 多い。本震 5 件以上の系列は 306 本で、代替データ 2,000 通りの平均は 243.0 本（片側 p = 0.0025） |
| 2. 系列の速さは、特定の値に集まるか | 集まる。700〜850 km/年が最も多く（+4.1σ、局所 p = 0.0005、大域 p = 0.0040）、茂木の報告に当たる 200〜270 km/年が次ぐ（局所 p = 0.011）。1950 年より前と後で別々に抽出した速さの分布は相関する（相関係数 0.251、p = 0.003） |
| 3. 抽出に使っていない本震も、系列の近くに起きるか | 起きる。M7.5 以上 7.7 未満の本震だけで系列を抽出すると、使っていない M7.7 以上の本震が、直線の上下 400 km に 33 件入る（系列を探す幅も上下 400 km。代替データの平均 17.5 件、局所 p = 0.001。15 通りの補正後も p ≤ 0.015） |
| 4. 系列を後の時刻へ延ばした位置で、次の 1 週間の確率は高いか | 推定区間（系列を、最新の本震より後へ同じ速さで延ばした位置の区間）で、次の 1 週間に M6.9 以上が起きる確率は 1.16%。同じ場所の長期平均確率 0.34% の 3.4 倍（95% 信頼区間 1.6〜6.7）。試した 16 通りのうち、件数が 15 件以上の 10 通り（1.3〜3.4 倍）の中で最大の値。残りの 6 通りは件数が 15 件未満で、2.5〜10.2 倍。この項目の系列は、直線の上下 400 km で探したもの。推定区間の中の地震は 16 件で、長期平均から見込む 4.2 件の 3.8 倍。推定区間を地震帯に沿ってランダムにずらすと、見込みに対する倍率がこれ以上になるのは 10,000 回のうち 1 回（p = 0.0002） |

まだ確定していないこと：項目 4 の確率の上昇が、系列の進む側に限られるかどうか。反対側との比べは、最新の本震 16 件・4 つの地域に基づいていて、信頼区間が「違いがない」を含みます。

移動系列は、M7.5 以上の本震が 3 か所以上、速さ 150〜1,000 km/年の直線に沿って、発震時刻の順に進む組です。直線の上下 270 km 以内（項目 1・2。項目 3・4 は上下 400 km）、隣の本震との間隔は 12 年以内とします。2 か所の組は使いません。2 つの点は必ず 1 本の直線に乗るからです。

### 文書

| 文書 | 中身 |
|---|---|
| [docs/eqpsj2026_abstract_v0.6.1.ja.pdf](docs/eqpsj2026_abstract_v0.6.1.ja.pdf) | 予稿（7 ページ）：定義、上の 4 項目、図。v0.6.1 は、学会へ出して印刷された版（[v0.5.0](docs/eqpsj2026_abstract_v0.5.0.ja.pdf)、6 ページ）を直した版で、数字と結論は同じです。変えた所：(1) 位置シフト・モンテカルロ検定で比べた量は、件数ではなく、期待数に対する倍率。件数だけの比べ（10,000 回のうち 330 回、p = 0.033）も並べて書いた。(2) 延べ 1,731 は、系列の速さを整数に丸めた数え方の値（丸めないと 1,752・1.14%）。(3) 速さの分布の形の p = 0.18 が、何との比べか。(4) 代替データに残る性質。(5) 3.4 倍は、件数が 15 件以上の 10 通りの中の最大。(6) 項目 3・4 で系列を探した幅は、上下 400 km |
| [docs/rawd_paper_draft.ja.pdf](docs/rawd_paper_draft.ja.pdf) | 本震の選び方：破壊域適応型の窓法（Rupture-adaptive window declustering、RAWD）。論文の草稿 |
| [docs/rawd_subnote.ja.pdf](docs/rawd_subnote.ja.pdf) | RAWD の論文を、問いと答えの形で読むための補助のノート |
| [docs/baseline.ja.md](docs/baseline.ja.md)（[English](docs/baseline.md)） | 基準線が要る理由と、作るときに決めたことの全部 |
| [docs/data.md](docs/data.md) | データのファイルごとの、中身・列・出典・ライセンス |
| [docs/reproduce.md](docs/reproduce.md) | 項目 1〜4 を、このリポジトリのファイルだけから計算し直すコマンドと、出るはずの値 |

### すぐ試す

```sh
shasum -a 256 -c SHA256SUMS                                   # データのファイルを確かめる
open rawd/viewer.html                                         # 本震と余震のビューアー。通信なしで開ける
python rawd/mainshock_extraction.py select rawd/data/rawd_japan_M4_1973_2026.csv > classes.tsv     # 約 20 秒。標準モジュールだけ
python rawd/verify_reference.py rawd/data/rawd_japan_M4_1973_2026.csv rawd/reference_data/classes_japan_M4_rawd_261119.ids.tsv
```

項目 1〜3 は、このリポジトリの地震のファイルから計算し直せます。項目 4 は、推定区間と週の組の表（途中の結果）を入れてあり、そこから計算し直せます。この表を地震のファイルから作るスクリプトは、2026 年 12 月の講演会の後に追加します。コマンドと、出るはずの値は [docs/reproduce.md](docs/reproduce.md) にあります。

### ライセンス

プログラム：Apache License 2.0（[LICENSE](LICENSE)）。文書・図・基準線・本研究が作ったデータと結果：CC BY 4.0（[LICENSE-CC-BY-4.0.md](LICENSE-CC-BY-4.0.md)）。ほかの機関のデータは、それぞれの条件に従います（[NOTICE.md](NOTICE.md)）。
