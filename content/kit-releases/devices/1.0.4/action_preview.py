"""Read a TonyPi Pro D6A copy or an offline teaching fixture without running it."""
import argparse
from contextlib import closing
import hashlib
import json
from pathlib import Path
import sqlite3
import sys


SERVOS = tuple(f"Servo{id}" for id in range(1, 19))
COLUMNS = ("Index", "Time", *SERVOS)
MAX_ROWS = 1000
MAX_BYTES = 4 * 1024 * 1024


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def read_d6a(path):
    path = path.resolve(strict=True)
    if path.suffix.lower() != ".d6a" or not path.is_file() or path.stat().st_size > MAX_BYTES:
        raise ValueError("Choose a regular .d6a copy smaller than 4 MB")
    if any(Path(str(path) + suffix).exists() for suffix in ("-wal", "-shm", "-journal")):
        raise ValueError("Export a closed D6A copy without SQLite sidecars")
    with path.open("rb") as stream:
        if stream.read(16) != b"SQLite format 3\x00":
            raise ValueError("Expected an SQLite D6A file")
    digest = sha256(path)
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro&immutable=1", uri=True)) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("PRAGMA trusted_schema=OFF")
        kind = db.execute("SELECT type FROM sqlite_master WHERE name='ActionGroup'").fetchone()
        if kind != ("table",):
            raise ValueError("D6A must contain a real ActionGroup table")
        columns = [entry[1] for entry in db.execute('PRAGMA table_info("ActionGroup")')]
        if tuple(columns) != COLUMNS:
            raise ValueError("Expected Index, Time and Servo1 through Servo18 in vendor order")
        rows = db.execute('SELECT * FROM "ActionGroup" ORDER BY "Index" LIMIT ?', (MAX_ROWS + 1,)).fetchall()
    if sha256(path) != digest:
        raise ValueError("The D6A copy changed during inspection")
    return rows, digest


def read_limits(data):
    ranges = data.get("servo_ticks")
    max_frame = data.get("max_frame_ms")
    max_total = data.get("max_total_ms")
    caps = (max_frame, max_total)
    if not all(type(cap) is int and cap > 0 for cap in caps) or max_frame > max_total:
        raise ValueError("Record positive, ordered frame and total duration limits")
    if not isinstance(ranges, dict) or set(ranges) != set(SERVOS):
        raise ValueError("Supply approved tick ranges for all 18 servos")
    for servo, pair in ranges.items():
        if (not isinstance(pair, list) or len(pair) != 2 or not all(type(bound) is int for bound in pair)
                or not 0 <= pair[0] <= pair[1] <= 1000):
            raise ValueError(f"{servo}: supply two ordered integer bounds")
    return ranges, max_frame, max_total


def inspect_actions(rows, limits):
    ranges, max_frame, max_total = read_limits(limits)
    if not 0 < len(rows) <= MAX_ROWS:
        raise ValueError(f"Use 1 to {MAX_ROWS} action frames")
    events = []
    total = 0
    for step, row in enumerate(rows):
        if not isinstance(row, (list, tuple)) or len(row) != len(COLUMNS) or any(type(cell) is not int for cell in row):
            raise ValueError(f"Frame {step + 1} requires Index, Time and 18 integer ticks")
        index, duration, *ticks = row
        if rows[0][0] not in (0, 1) or index != rows[0][0] + step:
            events.append({"frame": index, "issue": "nonconsecutive_index"})
        if not 0 < duration <= max_frame:
            events.append({"frame": index, "issue": "frame_time_outside_limit", "value": duration})
        total += duration
        for servo, tick in zip(SERVOS, ticks):
            low, high = ranges[servo]
            if not low <= tick <= high:
                events.append({"frame": index, "issue": "tick_outside_limit", "servo": servo, "value": tick})
    if total > max_total:
        events.append({"issue": "total_time_over_limit", "value": total})
    return {"frame_count": len(rows), "total_ms": total, "servo_count": len(SERVOS),
            "first_frame": list(rows[0]), "last_frame": list(rows[-1]), "issues": events, "ready": not events}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    choice = parser.add_mutually_exclusive_group(required=True)
    choice.add_argument("--fixture", type=Path)
    choice.add_argument("--action", type=Path)
    parser.add_argument("--limits", required=True, type=Path)
    args = parser.parse_args()
    try:
        limits = json.loads(args.limits.read_text(encoding="utf-8-sig"))
        if args.action:
            if limits.get("source") != "teacher-approved-station" or not str(limits.get("asset_id", "")).strip():
                raise ValueError("Real D6A inspection requires the teacher-approved station limits")
            rows, digest = read_d6a(args.action)
            report = {"source": "readonly-d6a", "asset_id": limits["asset_id"],
                      "action_name": args.action.name, "action_sha256": digest}
        else:
            rows = json.loads(args.fixture.read_text(encoding="utf-8-sig"))["rows"]
            report = {"source": "synthetic-fixture"}
        report.update(inspect_actions(rows, limits))
        print(json.dumps(report, indent=2))
        return 0 if report["ready"] else 1
    except (OSError, ValueError, TypeError, KeyError, sqlite3.Error) as error:
        parser.exit(2, f"Cannot inspect the action group: {error}\n")


if __name__ == "__main__":
    sys.exit(main())
