#!/usr/bin/env python
# -*- coding: utf-8 -*-
# Copyright 2026 Suzuki Taka <tkykszk@gmail.com>
# Licensed under the Apache License, Version 2.0 (see LICENSE)
"""手元で分類した結果を、参照データ（この研究の分類の結果）と、地震の id で照合する。

  python verify_reference.py <USGS の目録の CSV> reference_data/classes_japan_M4_rawd_261119.ids.tsv

することは 3 つ。
  1. 目録の CSV を、参照実装（mainshock_extraction.py）で分類する
  2. 参照データ（id・分類・親の id・発生数 N）を読む
  3. 両方にある id について、分類と親の id が同じかを数える

USGS の目録は、後から地震が足されたり、M や位置が直されたりする。取得した日が違うと、目録そのものが少し違う。
そのため、この道具は「両方にある id のうち、何件が同じ分類か」を報告する。目録が参照データと同じ日のものなら、全件が一致する。
終了コード：両方にある id の分類と親が全部同じなら 0、違いがあれば 1。標準モジュールだけを使う。
"""
from __future__ import print_function

import csv
import io
import sys

import mainshock_extraction as mx


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    with io.open(sys.argv[1], encoding="utf-8", newline="") as f:
        events = mx.read_usgs_csv(f)
    mx.classify(events, 400)
    mine = {}
    for e in events:
        if e["class"] is not None:
            mine[e["id"]] = (e["class"], e["parent"]["id"] if e["parent"] else "")
    ref = {}
    with io.open(sys.argv[2], encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f, delimiter="\t"):
            ref[r["id"]] = (r["class"], r["parent_id"])
    both = [i for i in mine if i in ref]
    same_class = sum(1 for i in both if mine[i][0] == ref[i][0])
    same_both = sum(1 for i in both if mine[i] == ref[i])
    print("手元の分類：{0} 件。参照データ：{1} 件。両方にある id：{2} 件".format(len(mine), len(ref), len(both)))
    print("  手元にだけある id：{0} 件。参照データにだけある id：{1} 件（目録を取得した日が違うと、0 にならない）".format(
        len(mine) - len(both), len(ref) - len(both)))
    print("  分類が同じ：{0} 件（{1:.3f}%）。分類も親の id も同じ：{2} 件（{3:.3f}%）".format(
        same_class, 100.0 * same_class / max(len(both), 1), same_both, 100.0 * same_both / max(len(both), 1)))
    diff = [i for i in both if mine[i] != ref[i]]
    for i in diff[:10]:
        print("  違いの例：{0}　手元 {1}／親 {2}　参照 {3}／親 {4}".format(i, mine[i][0], mine[i][1] or "なし", ref[i][0], ref[i][1] or "なし"))
    if not diff:
        print("両方にある id は、全件が一致した。")
    sys.exit(1 if diff else 0)


if __name__ == "__main__":
    main()
