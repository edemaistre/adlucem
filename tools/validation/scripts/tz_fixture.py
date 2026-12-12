#!/usr/bin/env python3
"""Builds tools/validation/fixtures/tz-zoneinfo.json: UTC offsets of IANA zones from Python zoneinfo.

Independent tzdata copy: the operating system zoneinfo database read by Python (zoneinfo), not the ICU data inside Node.
Run: python3 -I tools/validation/scripts/tz_fixture.py                      (seed 20261212, tz-zoneinfo.json)
     TZ_SEED=7340919 TZ_OUT=tz-zoneinfo-seed7340919.json python3 -I tools/validation/scripts/tz_fixture.py   (fresh sample used by the hardening test)
Random instants: random.Random(seed) with the seed recorded in the file. DST transition days are found by a daily scan
of the offset and a bisection to the second, then the instants one second before and after each transition are added.
Standard offset = utcoffset - dst() (the tzdata notion, negative DST of Europe/Dublin included).
"""
import json, os, random, sys, platform
from datetime import datetime, timedelta, timezone
from pathlib import Path
import zoneinfo

SEED = int(os.environ.get("TZ_SEED", "20261212"))
OUT_NAME = os.environ.get("TZ_OUT", "tz-zoneinfo.json")
ZONES = [
    "Europe/Paris", "Europe/London", "Europe/Dublin", "Europe/Berlin", "Europe/Moscow", "Europe/Istanbul", "Europe/Lisbon", "Europe/Athens",
    "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Anchorage", "America/Phoenix", "America/Halifax",
    "America/St_Johns", "America/Sao_Paulo", "America/Argentina/Buenos_Aires", "America/Santiago", "America/Mexico_City", "America/Caracas",
    "Pacific/Honolulu", "Pacific/Auckland", "Pacific/Chatham", "Pacific/Apia", "Pacific/Kiritimati", "Pacific/Pago_Pago", "Pacific/Fiji",
    "Australia/Sydney", "Australia/Adelaide", "Australia/Lord_Howe", "Australia/Perth", "Australia/Darwin", "Asia/Tokyo", "Asia/Seoul",
    "Asia/Shanghai", "Asia/Kolkata", "Asia/Kathmandu", "Asia/Tehran", "Asia/Dubai", "Asia/Jerusalem", "Asia/Dhaka", "Asia/Singapore",
    "Africa/Cairo", "Africa/Johannesburg", "Africa/Casablanca", "Africa/Lagos", "Africa/Nairobi", "Atlantic/Azores", "Atlantic/Reykjavik",
    "Antarctica/Troll", "Indian/Maldives", "UTC", "Asia/Pyongyang", "America/Caracas", "Asia/Colombo", "Europe/Kaliningrad",
]
START = datetime(1970, 1, 1, tzinfo=timezone.utc)
END = datetime(2037, 12, 31, tzinfo=timezone.utc)

def off(z, ts):
    d = datetime.fromtimestamp(ts, tz=timezone.utc).astimezone(z)
    return int(d.utcoffset().total_seconds()), int((d.dst() or timedelta(0)).total_seconds())

def transitions(z):
    out = []
    ts = int(START.timestamp())
    end = int(END.timestamp())
    prev = off(z, ts)[0]
    while ts < end:
        nxt = ts + 86400 * 3
        cur = off(z, nxt)[0]
        if cur != prev:
            lo, hi = ts, nxt
            while hi - lo > 1:
                mid = (lo + hi) // 2
                if off(z, mid)[0] == prev:
                    lo = mid
                else:
                    hi = mid
            out.append(hi)
            prev = cur
        ts = nxt
    return out

def main():
    rng = random.Random(SEED)
    zones = []
    for name in sorted(set(ZONES)):
        z = zoneinfo.ZoneInfo(name)
        instants = set()
        for _ in range(250):
            instants.add(rng.randrange(int(START.timestamp()), int(END.timestamp())))
        tr = transitions(z)
        for t in tr[:: max(1, len(tr) // 40)]:
            instants.update([t - 3600, t - 1, t, t + 1, t + 3600])
        rows = []
        for ts in sorted(instants):
            o, dst = off(z, ts)
            rows.append([ts * 1000, o // 60 if o % 60 == 0 else None, (o - dst) // 60 if (o - dst) % 60 == 0 else None])
        zones.append({"zone": name, "transitions": len(tr), "rows": rows})
        print(name, len(rows), "rows", len(tr), "transitions", file=sys.stderr)
    doc = {
        "provenance": {
            "source": "Python zoneinfo (operating system tzdata), independent of the ICU data used by Node",
            "python": platform.python_version(),
            "generator": "tools/validation/scripts/tz_fixture.py",
            "prng": "random.Random",
            "seed": SEED,
            "range": "1970-01-01 .. 2037-12-31 UTC",
            "retrieved": datetime.now(timezone.utc).isoformat(),
            "tzpath": list(zoneinfo.TZPATH),
            "columns": ["unix ms", "utc offset minutes (null if not whole minutes)", "standard offset minutes = utcoffset - dst (null if not whole minutes)"],
        },
        "zones": zones,
    }
    out = Path(__file__).resolve().parent.parent / "fixtures" / OUT_NAME
    out.write_text(json.dumps(doc))
    print("wrote", out, file=sys.stderr)

main()
