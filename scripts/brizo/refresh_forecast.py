"""Refresh the wind in every area's forecast.json from the newest complete RRFS run.

    python refresh_forecast.py <areas dir> [--force] [--run=YYYYMMDDHH]

Stands alone on purpose (numpy, eccodes, requests only) so a scheduled job can run it away from this repo.
It does not rebuild an area. The cells, their corners, fetch and land shares come from the forecast.json that
build_pack.py made and are kept as they are. Only the run, the times and each cell's ws / wd / gust are replaced.
Writes <areas dir>/latest.json (model, run_utc, built_utc), which the page reads to see if it is behind.

Exit code 0 either way. Prints "changed=true" or "changed=false" as its last line.
"""
import json, math, os, sys, time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import eccodes
import numpy as np
import requests

MODEL = "RRFS"
END = 84                      # last forecast hour of a 00/06/12/18Z run
KEYS = ("UGRD:10 m above ground", "VGRD:10 m above ground", "GUST:surface")
MAX_CELL_KM = 0.5             # a stored cell must sit this close to a grid cell centre, or the grid has changed
FMT = "%Y-%m-%dT%H:%MZ"
S = requests.Session()
S.headers["User-Agent"] = "forecast-refresh/0.1"


def url(run, f):
    return f"https://noaa-rrfs-ops-pds.s3.amazonaws.com/rrfs.{run:%Y%m%d}/{run:%H}/rrfs.t{run:%H}z.2dfld.3km.f{f:03d}.conus.grib2"


def latest_run():
    """The newest run whose last hour is posted."""
    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    t = now.replace(hour=now.hour // 6 * 6)
    for _ in range(8):
        if S.head(url(t, END) + ".idx", timeout=20).status_code == 200:
            return t
        t -= timedelta(hours=6)
    return None


def index_of(u):
    rows = [line.split(":") for line in S.get(u + ".idx", timeout=30).text.strip().splitlines()]
    return {f"{p[3]}:{p[4]}": (int(p[1]), int(rows[i + 1][1]) - 1 if i + 1 < len(rows) else None) for i, p in enumerate(rows)}


def message(u, idx, key):
    a, b = idx[key]
    r = S.get(u, headers={"Range": f"bytes={a}-{'' if b is None else b}"}, timeout=180)
    r.raise_for_status()
    return eccodes.codes_new_from_message(r.content)


def retry(fn, *a, tries=4):
    for k in range(tries):
        try:
            return fn(*a)
        except (requests.ConnectionError, requests.Timeout, requests.HTTPError):
            if k == tries - 1:
                raise
            time.sleep(3 * (k + 1))


class Grid:
    def __init__(self, run):
        u = url(run, 1)
        h = message(u, index_of(u), KEYS[0])
        self.ny, self.nx = eccodes.codes_get(h, "Ny"), eccodes.codes_get(h, "Nx")
        self.lats = eccodes.codes_get_array(h, "latitudes").reshape(self.ny, self.nx)
        lons = eccodes.codes_get_array(h, "longitudes").reshape(self.ny, self.nx)
        self.lons = np.where(lons > 180, lons - 360, lons)
        assert eccodes.codes_get(h, "gridType") == "lambert"
        self.rel = eccodes.codes_get(h, "uvRelativeToGrid")
        lov = eccodes.codes_get(h, "LoVInDegrees")
        self.lov = lov - 360 if lov > 180 else lov
        self.rotcon = math.sin(math.radians(eccodes.codes_get(h, "Latin1InDegrees")))
        eccodes.codes_release(h)

    def cell(self, lat, lon):
        d = (self.lats - lat) ** 2 + ((self.lons - lon) * math.cos(math.radians(lat))) ** 2
        j, i = np.unravel_index(np.argmin(d), d.shape)
        km = math.hypot((self.lats[j, i] - lat) * 111.32, (self.lons[j, i] - lon) * 111.32 * math.cos(math.radians(lat)))
        return int(j), int(i), km


def one_hour(grid, run, f, J, I):
    """Wind speed (m/s), direction it blows from (degrees true) and gust (m/s) at the cells, for one forecast hour."""
    u_ = url(run, f)
    idx = index_of(u_)
    hs = [message(u_, idx, k) for k in KEYS]
    U, V, G = (eccodes.codes_get_values(h).reshape(grid.ny, grid.nx)[J, I] for h in hs)
    for h in hs:
        eccodes.codes_release(h)
    if grid.rel:                                   # winds are along the model grid: turn them to true east and north
        a = np.radians(grid.rotcon * (grid.lons[J, I] - grid.lov))
        U, V = np.cos(a) * U + np.sin(a) * V, -np.sin(a) * U + np.cos(a) * V
    return np.hypot(U, V), (np.degrees(np.arctan2(-U, -V)) + 360) % 360, G


def main():
    root = sys.argv[1]
    force = "--force" in sys.argv
    areas = {}
    for aid in sorted(os.listdir(root)):
        p = os.path.join(root, aid, "forecast.json")
        if os.path.exists(p):
            areas[aid] = json.load(open(p))
    assert areas, f"no forecast.json under {root}"
    pick = [x for x in sys.argv if x.startswith("--run=")]             # --run=2026122212 rebuilds a named run, for checking
    run = datetime.strptime(pick[0][6:], "%Y%m%d%H").replace(tzinfo=timezone.utc) if pick else latest_run()
    if run is None:
        print("no complete run found on NOAA's server; nothing changed"); print("changed=false"); return
    stamp = run.strftime(FMT)
    have = {a["run_utc"] for a in areas.values()}
    latest = os.path.join(root, "latest.json")
    if have == {stamp} and os.path.exists(latest) and not force:
        print("already on run", stamp); print("changed=false"); return
    print("refreshing", ", ".join(areas), "from", sorted(have), "to", stamp)

    grid = retry(Grid, run)
    J, I, at = [], [], {}
    for aid, fc in areas.items():
        at[aid] = (len(J), len(fc["cells"]))
        for c in fc["cells"]:
            j, i, km = grid.cell(c["lat"], c["lon"])
            assert km < MAX_CELL_KM, f"{aid}: cell {c['lat']},{c['lon']} is {km:.2f} km from the nearest grid cell. Rebuild the area."
            J.append(j); I.append(i)
    J, I = np.array(J), np.array(I)
    with ThreadPoolExecutor(8) as ex:
        hours = list(ex.map(lambda f: retry(one_hour, grid, run, f, J, I), range(END + 1)))
    ws, wd, gust = (np.array([h[k] for h in hours]) for k in range(3))        # hour x cell
    assert np.isfinite(ws).all() and np.isfinite(gust).all() and ws.max() < 100, "wind values look wrong"

    built = datetime.now(timezone.utc).strftime(FMT)
    times = [(run + timedelta(hours=f)).strftime(FMT) for f in range(END + 1)]
    for aid, fc in areas.items():
        a, n = at[aid]
        fc.update(model=MODEL, run_utc=stamp, built_utc=built, times=times)
        for k, c in enumerate(fc["cells"]):
            c["ws"] = [round(float(x), 2) for x in ws[:, a + k]]
            c["wd"] = [int(round(float(x))) % 360 for x in wd[:, a + k]]
            c["gust"] = [round(float(x), 2) for x in gust[:, a + k]]
        p = os.path.join(root, aid, "forecast.json")
        json.dump(fc, open(p + ".tmp", "w"), separators=(",", ":"))
        os.replace(p + ".tmp", p)
        print("  %s: %d cells, %.0f KB, wind %.1f to %.1f m/s" % (aid, n, os.path.getsize(p) / 1024, ws[:, a:a + n].min(), ws[:, a:a + n].max()))
    json.dump(dict(model=MODEL, run_utc=stamp, built_utc=built, ends_utc=times[-1]), open(latest, "w"))
    print("changed=true")


if __name__ == "__main__":
    main()
