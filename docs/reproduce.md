# Recomputing the results / 結果を計算し直す

The scripts in `scripts/analysis/` are the versions used for abstract v0.5.0. Node.js 20 or newer and Python 3 (standard library only for items 1–3; numpy for item 4). Run the commands from the top of the repository.

`scripts/analysis/` のスクリプトは、予稿 v0.5.0 のときの版です。Node.js 20 以上と Python 3（項目 1〜3 は標準モジュールだけ、項目 4 は numpy）で動きます。リポジトリの一番上で実行します。

| Item | What you can recompute here | Status |
|---|---|---|
| 1. Number of migration series | everything, from the event file | included |
| 2. Speeds; halves split at 1950 | the speed bands, the bundles, the mainshocks used, the halves correlation | included |
| 3. Mainshocks not used for detection | everything, from the event file | included |
| 4. Weekly probability in the estimated interval | the probability, its interval, the position-shift test and the opposite-side comparison, from intermediate files | included; building the intermediate files from the event file is to be added |

In the commands, `R=results/migration_series_v0.5.0` and `E=data/events/ring_rawd_20261119.json`.

## Item 1: migration series against surrogates / 項目 1

The surrogates permute the origin times of the 360 M7.5+ mainshocks; positions and magnitudes stay. One surrogate takes about 3 seconds, so the 2,000 surrogates were run as 8 jobs of 250 (seeds 1000–2999).

```sh
for k in 0 1 2 3 4 5 6 7; do
  node scripts/analysis/line_null_stats.cjs $E --n 250 --seed0 $((1000+250*k)) --dump-lines --dump out_$k.json --backbone &
done; wait
```

`out_k.json` equals `$R/surrogates/line_null_each_k.json`. Expected: series with 5 or more mainshocks 306, surrogate mean 243.0, one-sided p = 0.0025. A quick check with 2 surrogates: `--n 2 --seed0 1000` gives the same observed counts and the first two surrogates of `line_null_each_0.json`.

`$R/series.csv`, `surrogate_counts.csv` and `summary.json` are tables made from these files.

## Item 2: speeds / 項目 2

```sh
python scripts/analysis/long_line_angle.py $R/surrogates --nmin 5 --fold 1 --bins 150,200,270,330,400,500,600,700,850,1000
```

This rewrites `$R/surrogates/long_angle_n5_fold.json`. Expected: 700–850 km/year 78 series against a surrogate mean of 45.6 (local p = 0.0005, corrected p = 0.004); 200–270 km/year 29 against 16.7 (local p = 0.0105). The value `p_shape` = 0.18 compares the shape of the speed distribution alone (the total number removed) with the same 2,000 surrogates.

Halves split at 1950 (series detected separately in 1900–1949 and 1950–2026; 1,000 surrogates that place times and positions at random):

```sh
for k in 0 1 2 3 4 5 6 7; do
  LINE_ORDERED=2 node scripts/analysis/speed_halves.cjs $E --n 125 --seed0 $((1000+125*k)) --dump h_$k.json &
done; wait
python scripts/analysis/speed_halves.py $R/halves_1950
```

`h_k.json` equals `$R/halves_1950/halves_k.json`. Expected: correlation 0.251, surrogate mean 0.012, p = 0.003.

## Item 3: mainshocks not used for detection / 項目 3

```sh
LINE_ORDERED=2 node scripts/analysis/tail_on_chain_map.cjs $E --b 2000 --out on_chain_map.json > on_chain_map.txt
```

The output equals `$R/unused_mainshocks/on_chain_map.txt`. Expected, for the threshold M7.7 and ±400 km: 33 unused mainshocks near 27 series, surrogate mean 17.5, local p = 0.001. The corrected value p ≤ 0.015 in the abstract is 0.001 × 15 (5 thresholds × 3 distances, Bonferroni).

## Item 2, continued: members and bundles / 項目 2 の続き：系列に入る本震と、束

These two scripts were written in December 2026 from the code used for the abstract.

```sh
node scripts/analysis/list_series.cjs $E --out series_members.csv
python scripts/analysis/speed_band_bundles.py $R/surrogates $E --out speed_band_bundles.json
```

`series_members.csv` equals `$R/series_members.csv`: every series with the ids of its mainshocks. Expected for 700–850 km/year and 5 or more mainshocks: 78 series that use 191 distinct mainshocks. `speed_band_bundles.json` equals `$R/speed_band_bundles.json`. Expected for 700–850 km/year: 54 bundles against a surrogate mean of 35.7 (+3.3σ, local p = 0.0015, global p = 0.0055). A bundle joins series that run at nearly the same speed through nearly the same places.

この 2 本は、予稿のときのコードから 2026 年 12 月に書き起こしたスクリプトです。`series_members.csv` は、系列ごとの本震の id の一覧です。700〜850 km/年・本震 5 件以上の 78 本は、重ねて数えずに本震 191 件を使います。束は、ほぼ同じ場所をほぼ同じ速さで通る系列を 1 つにまとめたものです。

## Item 4: weekly probability in the estimated interval / 項目 4

`Q=results/estimated_interval_v0.5.0`. The file `$Q/interval_weeks_input.npz` is an intermediate table: for each of the 3,486 weeks from 1960 and each cell of the baseline, the number of M6.9+ target earthquakes in the next week (`y`), the long-term-average expectation (`mu0`), and the list of estimated intervals (`bands`). `$Q/series_mainshock_counts.npy` gives the number of mainshocks of the series behind each interval.

```sh
python scripts/analysis/prob_week.py $Q/interval_weeks_input.npz $Q/series_mainshock_counts.npy out_prob
python scripts/analysis/prob_ci.py   $Q/interval_weeks_input.npz $Q/series_mainshock_counts.npy out_ci
```

`out_prob/summary.json` equals `$Q/probability/summary.json` and `out_ci/summary.json` equals `$Q/interval/summary.json`. Expected for the main setting (series with 8 or more mainshocks, observed/expected ratio ≥ 2.0; key `8_2.0`): 1,731 interval-weeks in 824 weeks (2005–2026), 20 with a target earthquake (16 earthquakes), probability 1.16% against a long-term-average 0.34% (3.4 times); 95% interval 0.49–2.46% and 1.6–6.7 times (bootstrap over the 16 latest mainshocks, 10,000 resamples); from 2010, with the gain fixed from earlier weeks only, the probabilities sum to 11.99 weeks against 12 observed (long-term average 3.74).

Position-shift Monte Carlo test (10,000 trials; `$Q/position_shift/position_shift_trials.json` holds the counts of every trial):

```sh
python scripts/analysis/position_shift_summary.py $Q/position_shift/position_shift_trials.json --out ps.json
```

The statistic of this test is the ratio: targets inside ÷ expected targets, where the expected number is the long-term-average number of targets in the places and weeks covered. A shifted placement covers a different amount, so the ratio is compared, not the count. Expected for `8_2.0`: 16 target earthquakes inside against 4.2 expected, ratio 3.81; 1 trial of 10,000 has a ratio at least as large; p = 0.0002. The corrected value p ≤ 0.0032 in the abstract is 0.0002 × 16 settings (Bonferroni). Compared by count alone, 330 of the 10,000 trials have 16 or more targets inside (p = 0.033); those trials cover more expected targets (5.6 on average against 4.2). The summary prints both.

Comparison with the opposite side (the interval on the other side of the latest mainshock, same distance):

```sh
python scripts/analysis/rev_reason.py data/events/ring_rawd_20261119.json $Q/opposite_side/dump_n8_r2.0.json $Q/opposite_side/dump_n7_r2.0.json $Q/opposite_side/dump_n6_r2.5.json $Q/opposite_side/dump_n5_r1.5.json
```

The output equals `$Q/opposite_side/out.txt`. Expected for the main setting, weeks after the two intervals have separated: 3.88 times in the estimated interval, 0.72 times on the opposite side; 95% interval of the ratio 0.82–28.95 (bootstrap over 16 latest mainshocks, 2,000 resamples). The interval includes 1.

Detection half width: the series behind the estimated intervals are detected within ±400 km of the line (the same width as the interval), not the ±270 km of items 1 and 2. / 項目 4 の系列は、直線の上下 400 km で探したものです（項目 1・2 は 270 km）。

Two notes on the numbers. (1) The 1,731 interval-weeks and 1.16% come from the intermediate table, in which the speed of each series is rounded to an integer; the same count without rounding gives 1,752 interval-weeks and 1.14% (this is the count in `out.txt`, "週 1752"). (2) The scripts that build the intermediate table and the dumps from the event file (and that run the 10,000 position-shift trials) are not included yet.

項目 4 は、途中の結果（推定区間と週の組の表、位置シフト検定の試行ごとの数、反対側との比べの元のデータ）から計算し直せます。主の条件（本震 8 件以上の系列、観測期待比 2.0 以上）で出るはずの値：延べ 1,731、824 週、起きた 20（地震 16 件）、確率 1.16%、長期平均確率 0.34%（3.4 倍）、95% 信頼区間 0.49〜2.46%・1.6〜6.7 倍、2010 年以降の確率の合計 11.99 週（実際 12 週、長期平均 3.74 週）、位置シフト検定 16 件対 4.2 件・倍率 3.81（倍率がこれ以上の試行は 10,000 回のうち 1 回、p = 0.0002。この検定は、件数ではなく倍率＝中に入った数 ÷ 期待数で比べる。件数だけで比べると、16 件以上の試行は 330 回で p = 0.033）、反対側との比べ 3.88 倍と 0.72 倍（比の 95% 信頼区間 0.82〜28.95）。延べ 1,731・1.16% は、系列の速さを整数に丸めた表から出た値で、丸めない数え方では 1,752・1.14% です。途中の結果を地震のファイルから作るスクリプトは、まだ入っていません。
