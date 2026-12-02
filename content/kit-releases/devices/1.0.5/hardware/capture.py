"""Bind station originals to the exact image-setup hardware archive."""
import argparse
from datetime import date
import json
from pathlib import Path
import re
import sys
from zipfile import BadZipFile, ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from lab import MODELS, digest_file, load, values

FIELDS = ("model", "asset_id", "firmware", "os", "ros", "controller", "station",
          "recorded_at", "operator", "conditions", "criteria")
ORIGINALS = {".mp4", ".mov", ".webm", ".png", ".jpg", ".jpeg", ".pdf",
             ".txt", ".log", ".csv", ".yaml", ".yml", ".json", ".jsonl"}
IDENTITY = {"id": "devices", "lessonId": "image-setup", "version": "1.0.5", "mode": "hardware"}


def passed_checks(station, preflight, boot):
    for identity in ("model", "asset_id", "controller"):
        if (preflight.get("observed", {}).get(identity) != station[identity]
                or boot.get(identity) != station[identity]):
            raise ValueError("The preflight and first boot must match the recorded machine")
    required = ("sha256", "byte_size", "supported_model", "board_media", "model", "controller", "asset_id",
                "storage_type", "target_id", "original_id", "target_not_system", "target_not_boot", "separate_original")
    checks = preflight.get("checks", {})
    if (preflight.get("scope") != "station_observation" or preflight.get("preflight_match") is not True
            or any(checks.get(key) is not True for key in required)
            or not re.fullmatch(r"[0-9a-f]{64}", preflight.get("image_sha256", ""))):
        raise ValueError("A passed record requires successful read-only station preflight")
    if boot.get("scope") != "station_first_boot":
        raise ValueError("A passed record requires measured first boot at the station")
    for key in ("target_id", "original_id", "storage_type"):
        if not boot.get(key) or boot[key] != preflight["observed"].get(key):
            raise ValueError("The target and original media must match the preflight")
    for key in ("image_sha256", "image_version"):
        if not boot.get(key) or boot[key] != preflight.get(key):
            raise ValueError("The running image record must match the verified file")
    if boot.get("os") != station["os"] or boot.get("ros") != station["ros"]:
        raise ValueError("Record the measured OS and ROS after boot")
    if any(boot.get(flag) is not True for flag in ("writer_verified", "cold_boot_ok", "original_retained")):
        raise ValueError("Confirm writer verification, cold boot, and the retained original")


def make_report(station, archive, originals, preflight=None, boot=None):
    fields = values(station, FIELDS)
    date.fromisoformat(fields["recorded_at"][:10])
    outcome = station.get("outcome")
    if fields["model"] not in MODELS or outcome not in ("passed", "failed", "aborted"):
        raise ValueError("Select the equipment model and actual outcome")
    sha256, _ = digest_file(archive)
    with ZipFile(archive) as bundle:
        info = json.loads(bundle.read("KIT.json"))
        if any(info.get(key) != expected for key, expected in IDENTITY.items()) or fields["model"] not in info.get("models", []):
            raise ValueError("Choose the original devices 1.0.5 image-setup hardware ZIP")
    if sha256 != digest_file(archive)[0]:
        raise ValueError("The hardware ZIP changed during verification")
    artifacts = [item for item in (preflight, boot, *originals) if item is not None]
    names = [path.name.casefold() for path in artifacts]
    if not 1 <= len(names) <= 7 or len(names) != len(set(names)):
        raise ValueError("Attach 1–7 originals with distinct filenames")
    evidence = []
    for path in artifacts:
        if path.suffix.lower() not in ORIGINALS or len(path.name) > 170:
            raise ValueError("Attach the observation, log, photograph or video originals")
        digest, size = digest_file(path)
        if size == 0:
            raise ValueError("The original must contain a record")
        evidence.append({"name": path.name, "sha256": digest})
    if outcome == "passed":
        if not preflight or not boot or not originals:
            raise ValueError("Attach station preflight, the first-boot JSON and an independent original")
        passed_checks(fields, load(preflight), load(boot))
    return {**fields, "outcome": outcome, "package_sha256": sha256, "evidence": evidence}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("station", type=Path)
    parser.add_argument("archive", type=Path)
    parser.add_argument("originals", type=Path, nargs="*")
    parser.add_argument("--preflight", type=Path)
    parser.add_argument("--boot", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    try:
        report = make_report(load(args.station), args.archive, args.originals, args.preflight, args.boot)
        output = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
        if args.output:
            with args.output.open("x", encoding="utf-8") as target:
                target.write(output)
        else:
            sys.stdout.write(output)
    except (BadZipFile, OSError, ValueError, KeyError, AttributeError, TypeError) as error:
        parser.exit(2, f"Cannot prepare the station evidence: {error}\n")


if __name__ == "__main__":
    main()
