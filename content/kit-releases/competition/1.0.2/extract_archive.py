"""Regenerate the teaching fixtures from the two pinned historical source files."""

import argparse
import csv
from decimal import Decimal
import hashlib
import io
import json
from pathlib import Path

from telemetry import ARCHIVE_EVENTS, DISTANCE_FIELDS


SOURCES = (
    ("competition_legacy_joy_sprint_20260531_130252.jsonl", "09f05e872b6b49225dfdc4f4bfc4982d154cd6ddc3c6f59ca6fabe67da51c9c9"),
    ("competition_legacy_joy_sprint_20260531_130252_rush_distance.csv", "8d5f147ece74b67297318f3754ab70f38486f19976d72de0d93460e5779f533b"),
)
SOURCE_COPY = "2026-07-30 绕桩交付材料 / provincial_slalom_2026_official_sprint_20260531_130252 / reference_official_race_logs"


def sha256(content):
    return hashlib.sha256(content).hexdigest()


def pinned_file(path, expected):
    raw = path.read_bytes()
    if sha256(raw) != expected:
        raise ValueError(f"Source file SHA-256 mismatch: {path.name}")
    return raw.decode("utf-8-sig")


def project(events, distances):
    start = next(index for index, row in enumerate(events) if row["event"] == "sprint_open_loop_first_start")
    stop = next(index for index, row in enumerate(events[start:], start) if row["event"] == "competition_done")
    origin = Decimal(str(events[start]["stamp"]))

    def time_ms(stamp):
        return float(round((Decimal(str(stamp)) - origin) * 1_000, 3))

    clipped = events[start:stop + 1]
    terminal_stand = next(index for index in range(len(clipped) - 1, -1, -1)
                          if clipped[index]["event"] == "primitive_done" and clipped[index].get("name") == "stand"
                          and clipped[index].get("state") == "final")
    projected = []
    pending_windows = {}
    for index, row in enumerate(clipped):
        kind = "final_stand_done" if index == terminal_stand else row["event"]
        if kind == "turn_threshold_confirm_start":
            pending_windows[row["mission_index"]] = row["required_samples"]
        if kind not in ARCHIVE_EVENTS:
            continue
        item = {"time_ms": time_ms(row["stamp"]), "event": kind, "mission_index": row["mission_index"]}
        if "target" in row:
            item["target"] = row["target"]
        if kind == "competition_start":
            item["targets"] = row["missions"]
        if kind == "turn_threshold_confirm_done":
            item.update({key: row[key] for key in ("confirmed", "threshold_cm", "margin_cm", "max_sample_cm", "samples_cm")})
            item["required_samples"] = pending_windows.pop(row["mission_index"])
        projected.append(item)

    output = io.StringIO(newline="")
    writer = csv.DictWriter(output, DISTANCE_FIELDS, lineterminator="\n")
    writer.writeheader()
    for row in distances:
        writer.writerow({field: time_ms(row["stamp"]) if field == "time_ms" else row[field] for field in DISTANCE_FIELDS})
    return ("".join(json.dumps(row, ensure_ascii=True, separators=(",", ":")) + "\n" for row in projected),
            output.getvalue())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("events", type=Path)
    parser.add_argument("distances", type=Path)
    parser.add_argument("--output", required=True, type=Path, help="a new directory for projected fixtures")
    args = parser.parse_args()
    try:
        event_text = pinned_file(args.events, SOURCES[0][1])
        distance_text = pinned_file(args.distances, SOURCES[1][1])
        trace = [json.loads(line) for line in event_text.splitlines() if line.strip()]
        distances = list(csv.DictReader(io.StringIO(distance_text)))
        events, samples = project(trace, distances)
        fixtures = {"events.jsonl": events.encode(), "distances.csv": samples.encode()}
        provenance = {"source": SOURCE_COPY, "run_local_date": "2026-05-31", "source_event_rows": len(trace),
                      "source_distance_rows": len(distances), "sources": dict(SOURCES),
                      "projected_sha256": {name: sha256(data) for name, data in fixtures.items()}}
        args.output.mkdir()
        for name, data in fixtures.items():
            (args.output / name).write_bytes(data)
        (args.output / "provenance.json").write_bytes((json.dumps(provenance, ensure_ascii=False, indent=2) + "\n").encode())
    except (KeyError, OSError, StopIteration, ValueError) as error:
        parser.exit(2, f"Archive projection failed: {error}\n")


if __name__ == "__main__":
    main()
