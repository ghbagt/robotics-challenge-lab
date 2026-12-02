"""Prepare review evidence for this exact rookie-physical hardware archive."""
import argparse
from datetime import date
from hashlib import file_digest
import json
from pathlib import Path
import sys
from zipfile import BadZipFile, ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from stop_evidence import filled, load, MODELS, compare

FIELDS = ("model", "asset_id", "firmware", "os", "ros", "controller", "station",
          "recorded_at", "operator", "conditions", "criteria")
ALLOWED = {".mp4", ".mov", ".webm", ".png", ".jpg", ".jpeg", ".pdf",
           ".txt", ".log", ".csv", ".yaml", ".yml", ".json", ".jsonl"}
IDENTITY = {"id": "devices", "lessonId": "rookie-physical", "version": "1.0.6", "mode": "hardware"}


def sha256(path):
    if path.is_symlink() or not path.is_file() or path.stat().st_size == 0:
        raise ValueError("Attach a nonempty original file")
    with path.open("rb") as file:
        return file_digest(file, "sha256").hexdigest()


def descriptor(station, archive, originals, annotations=None):
    station_values = filled(station, FIELDS)
    date.fromisoformat(station_values["recorded_at"][:10])
    outcome = station.get("outcome")
    if station_values["model"] not in MODELS or outcome not in ("passed", "failed", "aborted"):
        raise ValueError("Enter the actual model and the verified outcome")
    archive_digest = sha256(archive)
    with ZipFile(archive) as hardware:
        marker = json.loads(hardware.read("KIT.json"))
        if (any(marker.get(key) != value for key, value in IDENTITY.items())
                or station_values["model"] not in marker.get("models", [])):
            raise ValueError("Use the original rookie-physical 1.0.6 hardware ZIP")
    if sha256(archive) != archive_digest:
        raise ValueError("The ZIP changed during inspection")

    attachments = [*originals, annotations] if annotations else list(originals)
    names = [path.name.casefold() for path in attachments]
    if not 1 <= len(names) <= 7 or len(names) != len(set(names)):
        raise ValueError("Attach 1 to 7 distinct named originals")
    evidence = []
    for path in attachments:
        if path.suffix.lower() not in ALLOWED or len(path.name) > 170:
            raise ValueError("Use an expected evidence filename")
        evidence.append({"name": path.name, "sha256": sha256(path)})

    if outcome == "passed":
        if annotations is None:
            raise ValueError("A passed record requires the original station annotations")
        report = compare(load(annotations))
        if report["scope"] != "station_video_annotation" or not report["comparable"]:
            raise ValueError("A passed record requires two complete comparable station videos or independent segments")
        by_name = {item["name"].casefold(): item["sha256"] for item in evidence}
        video_names = [row["video_name"].casefold() for row in report["runs"]]
        for row in report["runs"]:
            if row["video_name"].casefold() not in names:
                raise ValueError("Attach each annotated video by its original filename")
            if any(row["context"][key] != station_values[key] for key in FIELDS[:7]):
                raise ValueError("Trial and station versions or device fields differ")
        if video_names[0] != video_names[1] and by_name[video_names[0]] == by_name[video_names[1]]:
            raise ValueError("Two filenames cannot turn the same bytes into two originals")
    return {**station_values, "outcome": outcome, "package_sha256": archive_digest, "evidence": evidence}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("station", type=Path)
    cli.add_argument("archive", type=Path)
    cli.add_argument("originals", type=Path, nargs="*")
    cli.add_argument("--annotations", type=Path)
    cli.add_argument("--output", type=Path)
    args = cli.parse_args()
    try:
        report = descriptor(load(args.station), args.archive, args.originals, args.annotations)
        output = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
        if args.output:
            with args.output.open("x", encoding="utf-8") as file:
                file.write(output)
        else:
            sys.stdout.write(output)
    except (AttributeError, BadZipFile, KeyError, ValueError, TypeError, OSError, OverflowError) as error:
        cli.exit(2, f"Cannot prepare originals: {error}\n")


if __name__ == "__main__":
    main()
