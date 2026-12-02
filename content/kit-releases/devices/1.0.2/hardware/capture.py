"""Create a UTF-8 descriptor for the original ZIP and station artifacts."""
import argparse
import hashlib
import json
from pathlib import Path
from zipfile import BadZipFile, ZipFile


FIELDS = ("model", "asset_id", "firmware", "os", "ros", "controller", "station", "recorded_at", "operator", "conditions", "criteria")
KIT = {"id": "devices", "lessonId": "minipi-motion", "version": "1.0.2", "mode": "hardware"}
OUTCOMES = {"passed", "failed", "aborted"}


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(65_536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def descriptor(station, archive, evidence):
    if not isinstance(station, dict) or any(not isinstance(station.get(field), str) or not station[field].strip() for field in FIELDS):
        raise ValueError("Fill all text fields in station.example.json before copying the descriptor")
    if station["model"].lower().replace(" ", "") != "minipi+":
        raise ValueError("This hardware kit is for Mini Pi+")
    outcome = station.get("outcome")
    if not isinstance(outcome, str) or outcome not in OUTCOMES:
        raise ValueError("Use passed, failed or aborted as the observed outcome")
    with ZipFile(archive) as bundle:
        kit = json.loads(bundle.read("KIT.json"))
        if not isinstance(kit, dict) or any(kit.get(key) != expected for key, expected in KIT.items()):
            raise ValueError("Select the original minipi-motion 1.0.2 hardware ZIP from the teacher dashboard")
    names = [path.name.casefold() for path in evidence]
    if not names or len(names) != len(set(names)):
        raise ValueError("Supply one or more original material files with distinct names")
    return {**{key: station[key] for key in FIELDS}, "outcome": outcome, "package_sha256": sha256(archive),
            "evidence": [{"name": path.name, "sha256": sha256(path)} for path in evidence]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("station", type=Path)
    parser.add_argument("archive", type=Path)
    parser.add_argument("evidence", type=Path, nargs="+")
    parser.add_argument("--output", type=Path, required=True, help="new evidence descriptor JSON path")
    args = parser.parse_args()
    try:
        station = json.loads(args.station.read_text(encoding="utf-8-sig"))
        report = descriptor(station, args.archive, args.evidence)
        with args.output.open("x", encoding="utf-8") as stream:
            json.dump(report, stream, ensure_ascii=False, indent=2)
            stream.write("\n")
    except (BadZipFile, KeyError, OSError, TypeError, ValueError) as error:
        parser.exit(2, f"Cannot prepare field evidence: {error}\n")


if __name__ == "__main__":
    main()
