"""Recompute the archived action timing without using actuator data."""
import argparse
from contextlib import closing
import csv
import hashlib
import json
from pathlib import Path
import sqlite3

ARCHIVE = {
    "calib": "64359cf6df61a71a880cf98ffa15278e1320654c754dca1dbb621d55d0936258",
    "climb_stairs": "03ded7fdcbbcf8d8976aaec8b2b9f87991e76ef51f3a0dd143267e53d1dc7607",
}


def original_rows(path, action):
    if hashlib.sha256(path.read_bytes()).hexdigest() != ARCHIVE[action]:
        raise ValueError("Action file bytes differ from the archived original")
    uri = path.resolve().as_uri() + "?mode=ro&immutable=1"
    with closing(sqlite3.connect(uri, uri=True)) as database:
        database.execute("PRAGMA trusted_schema=OFF")
        return database.execute('SELECT "Index", "Time" FROM ActionGroup ORDER BY "Index"').fetchall()


def load_rows(path):
    with path.open(encoding="utf-8", newline="") as stream:
        reader = csv.DictReader(stream)
        if reader.fieldnames != ["action", "step", "duration_ms"]:
            raise ValueError("Timing CSV needs action, step and duration_ms")
        results = {name: [] for name in ARCHIVE}
        for row in reader:
            name = row["action"]
            if name not in results:
                raise ValueError("Unlisted archive action")
            results[name].append((int(row["step"]), int(row["duration_ms"])))
    return results


def summarize(rows):
    results = {}
    for action, values in rows.items():
        keys = [index for index, _ in values]
        if not values or keys != sorted(set(keys)) or any(index <= 0 or elapsed <= 0 for index, elapsed in values):
            raise ValueError("Use ordered positive action steps and durations")
        durations = [duration for _, duration in values]
        results[action] = {"frame_count": len(durations), "nominal_ms": sum(durations), "min_ms": min(durations),
                           "max_ms": max(durations)}
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--compare-original", type=Path, help="local 11.16 ActionGroups archive folder")
    options = parser.parse_args()
    try:
        rows = load_rows(options.csv)
        if options.compare_original is not None:
            for name, selected in rows.items():
                source = options.compare_original / (name + ".d6a")
                if original_rows(source, name) != selected:
                    raise ValueError(f"Timing rows for {name} differ from the archived original")
        print(json.dumps(summarize(rows), sort_keys=True))
    except (OSError, ValueError, sqlite3.Error) as error:
        parser.exit(2, f"Cannot inspect timings: {error}\n")


if __name__ == "__main__":
    main()
