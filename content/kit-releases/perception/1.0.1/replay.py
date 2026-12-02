"""Check inter-stage freshness in saved vision events, without any device API."""
import argparse
import hashlib
import json
from pathlib import Path

FIXTURES = Path(__file__).resolve().parent / "fixtures"
PAIR_MAX_MS = 150
MAX_STALE_MS = 250


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def verified_measurements(root=FIXTURES / "vision"):
    measurements = load(root / "measurements.json")
    for sample, item in measurements.items():
        source = root / "frames" / (sample + ".png")
        if hashlib.sha256(source.read_bytes()).hexdigest() != item["source_sha256"]:
            raise ValueError(f"Packaged frame digest differs for {sample}")
    return measurements


def evaluate(case, measurements):
    rows = case.get("events") if isinstance(case, dict) else None
    if not isinstance(rows, list) or not 1 <= len(rows) <= 500:
        raise ValueError("Each replay needs 1–500 ordered events")
    output, seen = [], set()
    last_ms = -1
    last_frame_ms = None
    last_good_ms = None
    valid_run = 0
    for row in rows:
        if not isinstance(row, dict) or set(row) not in ({"at_ms"}, {"at_ms", "sample"}):
            raise ValueError("Each row contains at_ms and optionally sample")
        time = row["at_ms"]
        if type(time) is not int or time <= last_ms:
            raise ValueError("Use strictly increasing millisecond timestamps")
        last_ms = time
        event = "await_frame"
        if "sample" not in row:
            if last_frame_ms is not None and time - last_frame_ms >= MAX_STALE_MS:
                event = "stale_frame"
                valid_run = 0
                last_good_ms = None
        else:
            sample = row["sample"]
            if not isinstance(sample, str) or sample not in measurements:
                raise ValueError("Use a source frame in the manifest")
            report = measurements[sample]
            identity = report["source_sha256"]
            if identity in seen:
                event = "duplicate_frame"
                valid_run = 0
                last_good_ms = None
            else:
                seen.add(identity)
                last_frame_ms = time
                ball, line = report["ball"]["status"], report["line"]["status"]
                if ball != "ok" or line != "ok":
                    faults = [key + "_" + status for key, status in (("ball", ball), ("line", line)) if status != "ok"]
                    event = "+".join(faults)
                    valid_run = 0
                    last_good_ms = None
                else:
                    continuous = last_good_ms is not None and time - last_good_ms <= PAIR_MAX_MS
                    valid_run = valid_run + 1 if continuous else 1
                    last_good_ms = time
                    event = "ready_for_review" if valid_run >= 2 else "await_fresh_pair"
        output.append({"at_ms": time, "sample": row.get("sample"), "outcome": event, "fresh_pair": valid_run >= 2})
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("trace", type=Path, nargs="?", default=FIXTURES / "recording.json")
    args = parser.parse_args()
    try:
        print(json.dumps(evaluate(load(args.trace), verified_measurements()), sort_keys=True, indent=2))
    except (OSError, KeyError, ValueError) as error:
        parser.exit(2, f"Cannot replay the vision trace: {error}\n")


if __name__ == "__main__":
    main()
