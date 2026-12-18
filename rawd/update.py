#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Update the catalogue and the remarks embedded in viewer.html. Python standard library only.
viewer.html に埋め込んだ目録とリマーク（日付つきの注記）を入れ直す。標準モジュールだけを使う。

  python update.py show                                  # what viewer.html holds now / いまの中身
  python update.py remark "text of the remark"           # add a dated remark / リマークを 1 件足す
  python update.py remark "text" --date 2027-01-10
  python update.py data                                  # fetch the catalogue from the USGS up to today and embed it / USGS から取り直して埋め込む
  python update.py data --end 2027-01-01                 # up to (not including) this day, UTC
  python update.py data --csv my_catalogue.csv           # embed a CSV you already have (USGS columns)
  python update.py embed                                 # after editing remarks.json by hand / remarks.json を手で直した後
  python update.py check                                 # is there a newer release on GitHub? / GitHub に新しい版があるか
  python update.py upgrade                               # replace viewer.html with the latest release, keeping your remarks / 最新の版に入れ替える

What changes: viewer.html (only the two blocks between the RAWD-DATA and RAWD-REMARKS marks), remarks.json, UPDATES.md,
and data/usgs_japan_M4_latest.csv (the fetched catalogue). The reference data (reference_data/, data/rawd_*.csv) are not changed:
they stay at the classification version RAWD 2026-11-19.
"""
from __future__ import print_function

import argparse
import calendar
import csv
import io
import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
VIEWER = os.path.join(HERE, "viewer.html")
REMARKS = os.path.join(HERE, "remarks.json")
UPDATES = os.path.join(HERE, "UPDATES.md")
LATEST = os.path.join(HERE, "data", "usgs_japan_M4_latest.csv")
BOX = ["28.125", "50.625", "123.75", "157.5"]      # the region of the embedded catalogue: min/max latitude, min/max longitude
START = "1973-01-01"
REPO = "tkykszk/earthquake-research-2026"          # the releases of this repository carry viewer.html as an asset
MARKS = {"data": ("/*RAWD-DATA-BEGIN*/\n", "\n/*RAWD-DATA-END*/"), "remarks": ("/*RAWD-REMARKS-BEGIN*/\n", "\n/*RAWD-REMARKS-END*/")}


def read(p):
    with io.open(p, encoding="utf-8") as f:
        return f.read()


def write(p, text):
    tmp = p + ".tmp"
    with io.open(tmp, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    os.replace(tmp, p)                  # the file is replaced only after it is written completely


def block(page, name, new=None):
    """Return the text between the marks of `name`; with `new`, return the page with that text replaced."""
    a, b = MARKS[name]
    if page.count(a) != 1 or page.count(b) != 1:
        sys.exit("viewer.html does not have the marks of the %s block exactly once. Nothing was changed." % name)
    i, j = page.index(a) + len(a), page.index(b)
    return page[i:j] if new is None else page[:i] + new + page[j:]


def parse_time_ms(s):
    s = s.strip().rstrip("Z")
    frac = 0.0
    if "." in s:
        s, f = s.split(".", 1)
        frac = float("0." + f)
    return int(round((calendar.timegm(time.strptime(s, "%Y-%m-%dT%H:%M:%S")) + frac) * 1000))


def read_events(path):
    """The same packing as the page expects: times as milliseconds from the first event, positions in 1e-4 degree, M x 100."""
    rows = []
    with io.open(path, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            if not r["mag"] or not r["time"]:
                continue
            rows.append((parse_time_ms(r["time"]), r["id"], float(r["latitude"]), float(r["longitude"]),
                         int(round(float(r["mag"]) * 100)), r["depth"], r["place"]))
    if not rows:
        sys.exit("No earthquakes in %s. Nothing was changed." % path)
    rows.sort(key=lambda x: (x[0], x[1]))
    t0 = rows[0][0]
    return {
        "t0": t0,
        "dt": [r[0] - t0 for r in rows],
        "id": [r[1] for r in rows],
        "lat": [int(round(r[2] * 10000)) for r in rows],
        "lon": [int(round(r[3] * 10000)) for r in rows],
        "m100": [r[4] for r in rows],
        "dep": [int(round(float(r[5]) * 10)) if r[5] else -1 for r in rows],
    }


def current():
    """META and REMARKS as they are in viewer.html now."""
    lines = block(read(VIEWER), "remarks").split("\n")
    meta = json.loads(lines[0][len("var META = "):].rstrip(";"))
    return meta


def remarks_js(meta, remarks):
    return ("var META = " + json.dumps(meta, separators=(",", ":")) + ";\nvar REMARKS = "
            + json.dumps(remarks, ensure_ascii=False, separators=(",", ":")) + ";")


def save(meta, remarks, raw=None):
    remarks = sorted(remarks, key=lambda r: r["date"])
    page = read(VIEWER)
    if raw is not None:
        page = block(page, "data", "var RAW = " + json.dumps(raw, separators=(",", ":")) + ";")
    page = block(page, "remarks", remarks_js(meta, remarks))
    write(VIEWER, page)
    write(REMARKS, "[\n" + ",\n".join(" " + json.dumps(r, ensure_ascii=False) for r in remarks) + "\n]\n")
    out = ["# Updates and remarks / 更新とリマーク", "",
           "Written by `update.py`. The same list is shown in `viewer.html` (button \"更新とリマーク\").", "",
           "Embedded catalogue: {0:,} events, {1} to {2} UTC, fetched {3}.".format(meta["n"], meta["start"], meta["end"], meta["fetched"]), "",
           "| Date | Remark |", "|---|---|"]
    out += ["| %s | %s |" % (r["date"], r["text"].replace("|", "\\|").replace("\n", " ")) for r in reversed(remarks)]
    write(UPDATES, "\n".join(out) + "\n")
    print("viewer.html: {0:,} events ({1} to {2} UTC, fetched {3}), {4} remarks".format(meta["n"], meta["start"], meta["end"], meta["fetched"], len(remarks)))


def vkey(v):
    return [int(x) for x in v.lstrip("v").split(".")[:3]]


def latest_release():
    """(tag, published day, download URL of viewer.html or None, page URL) of the latest release on GitHub."""
    from urllib.request import urlopen, Request
    from urllib.error import HTTPError
    try:
        j = json.loads(urlopen(Request("https://api.github.com/repos/%s/releases/latest" % REPO,
                                       headers={"Accept": "application/vnd.github+json", "User-Agent": "rawd-update"}), timeout=60).read().decode("utf-8"))
    except HTTPError as e:
        sys.exit("No published release yet (GitHub answered %d). Nothing was changed." % e.code)
    url = [x["browser_download_url"] for x in j.get("assets", []) if x["name"] == "viewer.html"]
    return j["tag_name"], j.get("published_at", "")[:10], (url[0] if url else None), j["html_url"]


def upgrade(meta, remarks):
    from urllib.request import urlopen, Request
    tag, day, url, page = latest_release()
    if vkey(tag) <= vkey(meta.get("version", "0")):
        print("viewer.html is already the latest (this file v%s, latest release %s of %s)." % (meta.get("version", "0"), tag, day))
        return
    if not url:
        sys.exit("Release %s has no viewer.html attached. See %s. Nothing was changed." % (tag, page))
    new = urlopen(Request(url, headers={"User-Agent": "rawd-update"}), timeout=600).read().decode("utf-8")
    lines = block(new, "remarks").split("\n")                 # stops here, before anything is replaced, if the marks are missing
    block(new, "data")
    new_meta = json.loads(lines[0][len("var META = "):].rstrip(";"))
    theirs = json.loads(lines[1][len("var REMARKS = "):].rstrip(";"))
    seen = set((r["date"], r["text"]) for r in theirs)
    merged = theirs + [r for r in remarks if (r["date"], r["text"]) not in seen]      # the remarks you added are kept
    os.replace(VIEWER, VIEWER + ".bak")                         # the old file stays as viewer.html.bak
    write(VIEWER, new)
    print("v%s -> %s (%s). The old file is viewer.html.bak." % (meta.get("version", "0"), tag, day))
    save(new_meta, merged)


def today():
    return time.strftime("%Y-%m-%d", time.gmtime())


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd")
    sub.add_parser("show")
    sub.add_parser("embed")
    sub.add_parser("check")
    sub.add_parser("upgrade")
    r = sub.add_parser("remark")
    r.add_argument("text")
    r.add_argument("--date", default=today())
    d = sub.add_parser("data")
    d.add_argument("--end", default=today(), help="up to (not including) 00:00 UTC of this day")
    d.add_argument("--csv", help="embed this CSV (USGS columns) instead of fetching")
    d.add_argument("--fetched", help="the day the CSV was fetched (with --csv; default today)")
    d.add_argument("--no-remark", action="store_true", help="do not add the automatic remark")
    a = ap.parse_args()
    if not a.cmd:
        ap.print_help()
        return
    meta, remarks = current(), json.loads(read(REMARKS))
    if a.cmd == "show":
        print("viewer.html v{4}: {0:,} events ({1} to {2} UTC, fetched {3})".format(meta["n"], meta["start"], meta["end"], meta["fetched"], meta.get("version", "0")))
        for x in remarks:
            print("  %s  %s" % (x["date"], x["text"]))
        return
    if a.cmd == "check":
        tag, day, url, page = latest_release()
        print("this file: v%s. latest release: %s (%s). %s" % (meta.get("version", "0"), tag, day,
              "A newer version exists: python update.py upgrade, or " + page if vkey(tag) > vkey(meta.get("version", "0")) else "Up to date."))
        return
    if a.cmd == "upgrade":
        upgrade(meta, remarks)
        return
    if a.cmd == "embed":
        save(meta, remarks)
        return
    if a.cmd == "remark":
        time.strptime(a.date, "%Y-%m-%d")
        if not a.text.strip():
            sys.exit("The remark is empty. Nothing was changed.")
        save(meta, remarks + [{"date": a.date, "text": a.text.strip()}])
        return
    # data
    if a.csv:
        path, fetched = a.csv, a.fetched or today()
    else:
        path, fetched = LATEST, today()
        cmd = [sys.executable, os.path.join(HERE, "mainshock_extraction.py"), "fetch", "--min-mag", "4.0", "--start", START, "--end", a.end, "--box"] + BOX
        print("fetching from the USGS (a few minutes): " + " ".join(cmd[2:]))
        res = subprocess.run(cmd, stdout=subprocess.PIPE)
        if res.returncode != 0 or res.stdout.count(b"\n") < 1000:
            sys.exit("The fetch failed (exit code %d, %d lines). Nothing was changed." % (res.returncode, res.stdout.count(b"\n")))
        with open(path + ".tmp", "wb") as f:
            f.write(res.stdout)
        os.replace(path + ".tmp", path)
    raw = read_events(path)
    day = lambda ms: time.strftime("%Y-%m-%d", time.gmtime(ms / 1000.0))
    new = {"version": meta.get("version", "0"), "n": len(raw["id"]), "start": START, "end": day(raw["t0"] + raw["dt"][-1]), "fetched": fetched}
    if not a.no_remark:
        remarks = remarks + [{"date": fetched, "text": u"埋め込みの目録を入れ直した：{0:,} 件 → {1:,} 件、最後の地震は {2} → {3}（UTC）。参照データ（RAWD 2026-11-19）は変えていない。".format(
            meta["n"], new["n"], meta["end"], new["end"])}]
    save(new, remarks, raw)


if __name__ == "__main__":
    main()
