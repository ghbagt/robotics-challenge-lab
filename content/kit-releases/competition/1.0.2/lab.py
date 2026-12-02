"""Run the archived slalom lesson on a standard Python installation."""

import argparse
import json
from pathlib import Path

from telemetry import audit_sequence, compare_windows, distance_summary, read_distances, read_events


ROOT = Path(__file__).resolve().parent
ARCHIVE = ROOT / "fixtures" / "archive"
ENTRIES = ("slalom-prepare", "slalom-video")


def run(lesson, events=ARCHIVE / "events.jsonl", distances=ARCHIVE / "distances.csv", alternate_margin=None):
    if lesson == "slalom-prepare":
        trace = read_events(events)
        return {**distance_summary(read_distances(distances)),
                "confirmation_windows": compare_windows(trace, alternate_margin),
                "analysis_mode": "archived" if alternate_margin is None else "what_if_margin"}
    if lesson == "slalom-video":
        if alternate_margin is not None:
            raise ValueError("the video's historical audit uses the archived margin")
        return audit_sequence(read_events(events))
    raise ValueError(f"unknown lesson: {lesson}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=ENTRIES)
    parser.add_argument("--events", type=Path, default=ARCHIVE / "events.jsonl")
    parser.add_argument("--distances", type=Path, default=ARCHIVE / "distances.csv")
    parser.add_argument("--what-if-margin-cm", type=float, help="compare the existing window with a different offline margin")
    args = parser.parse_args()
    try:
        result = run(args.lesson, args.events, args.distances, args.what_if_margin_cm)
    except (KeyError, OSError, TypeError, ValueError) as error:
        parser.exit(2, f"Slalom telemetry is invalid: {error}\n")
    print(json.dumps(result, ensure_ascii=True, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
