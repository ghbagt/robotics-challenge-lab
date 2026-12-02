"""Create a local evidence descriptor from real artifacts without moving hardware."""
import argparse
import hashlib
import json
from pathlib import Path


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def descriptor(station, archive, evidence):
    fields = ("model", "asset_id", "firmware", "os", "ros", "controller",
              "station", "recorded_at", "operator", "conditions", "criteria")
    empty = [field for field in fields
             if not isinstance(station.get(field), str) or not station[field].strip()]
    if empty:
        raise ValueError("Fill these entries: " + ", ".join(empty))
    if station.get("outcome") not in {"passed", "failed", "aborted"}:
        raise ValueError("Use passed, failed, or aborted as outcome")
    return {**station, "package_sha256": sha256(archive),
            "evidence": [{"name": path.name, "sha256": sha256(path)} for path in evidence]}


def main():
    parser = argparse.ArgumentParser(description="Build a candidate record for on-site review")
    parser.add_argument("station", type=Path)
    parser.add_argument("archive", type=Path)
    parser.add_argument("evidence", type=Path, nargs="+")
    args = parser.parse_args()
    station = json.loads(args.station.read_text(encoding="utf-8"))
    print(json.dumps(descriptor(station, args.archive, args.evidence), ensure_ascii=True, indent=2))


if __name__ == "__main__":
    main()
