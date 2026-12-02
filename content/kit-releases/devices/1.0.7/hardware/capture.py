"""Associate on-site originals with the exact sixleg-walk hardware ZIP."""
import argparse
from datetime import datetime
from hashlib import sha256
import json
from pathlib import Path
import sys
from zipfile import BadZipFile, ZipFile

# Allow the documented `python3 hardware/capture.py` entry point.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from preflight import PROFILES

REQUIRED = ("model", "profile", "asset_id", "firmware", "os", "ros", "controller",
            "station", "recorded_at", "operator", "conditions", "criteria", "outcome")
STATUSES = {"passed", "failed", "aborted"}
TEMPLATES = {"hardware/station.example.json", "hardware/observations.csv",
             "hardware/support-observation.template.csv"}


def read_json(path):
    value = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(value, dict):
        raise ValueError(path.name + " must contain a JSON object")
    return value


def digest(path):
    if not path.is_file():
        raise ValueError(path.name + " must be a file")
    hashed = sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(65536), b""):
            hashed.update(block)
    return hashed.hexdigest()


def kit_identity(archive, model):
    with ZipFile(archive) as zipped:
        matches = [info for info in zipped.infolist() if info.filename == "KIT.json"]
        if len(matches) != 1 or matches[0].file_size > 30000:
            raise ValueError("the selected ZIP has an invalid KIT.json")
        identity = json.loads(zipped.read(matches[0]))
        teaching = {sha256(zipped.read(entry)).hexdigest() for entry in zipped.infolist()
                    if not entry.is_dir() and (entry.filename.startswith(("fixtures/", "figures/"))
                                               or entry.filename in TEMPLATES)
                    and entry.file_size <= 1_500_000}
    if (not isinstance(identity, dict) or identity.get("id") != "devices"
            or identity.get("lessonId") != "sixleg-walk" or identity.get("version") != "1.0.7"
            or identity.get("mode") != "hardware" or not isinstance(identity.get("models"), list)
            or model not in identity["models"]):
        raise ValueError("select the 1.0.7 hardware archive for this lesson and model")
    return identity, teaching


def descriptor(station, archive, preflight, evidence):
    empty = [name for name in REQUIRED if not isinstance(station.get(name), str) or not station[name].strip()]
    if empty:
        raise ValueError("fill these station entries: " + ", ".join(empty))
    recorded_at = datetime.fromisoformat(station["recorded_at"].replace("Z", "+00:00"))
    if recorded_at.utcoffset() is None:
        raise ValueError("recorded_at requires a timezone offset")
    model = station["model"]
    profile = station["profile"]
    if profile not in PROFILES or PROFILES[profile][0] != model:
        raise ValueError("the profile and model must identify the same course variant")
    if station["outcome"] not in STATUSES:
        raise ValueError("use passed, failed or aborted as outcome")
    identity, teaching = kit_identity(archive, model)
    observed = read_json(preflight)
    if (observed.get("schema") != "sixleg-environment-v1" or observed.get("source") != "device_observation"
            or observed.get("profile") != profile or observed.get("model") != model):
        raise ValueError("use on-device preflight output from the same profile and model")
    if station["outcome"] == "passed" and observed.get("prerequisites_detected") is not True:
        raise ValueError("resolve required environment checks or enter failed/aborted")

    names = [path.name.casefold() for path in [preflight, *evidence]]
    if not evidence or len(names) != len(set(names)) or archive.name.casefold() in names:
        raise ValueError("include the original observations or video under distinct filenames")
    artifacts = []
    for path in [preflight, *evidence]:
        if not path.is_file() or path.stat().st_size == 0:
            raise ValueError(path.name + " must be a nonempty file")
        fingerprint = digest(path)
        if fingerprint in teaching:
            raise ValueError("Classroom graphics, fixtures and blank templates cannot be attached as station originals")
        artifacts.append({"name": path.name, "sha256": fingerprint})
    return {**station, "lesson_id": identity["lessonId"], "version": identity["version"],
            "package_sha256": digest(archive), "evidence": artifacts}


def main():
    cli = argparse.ArgumentParser(description="Hash originals for the sixleg-walk field review")
    cli.add_argument("station", type=Path)
    cli.add_argument("archive", type=Path)
    cli.add_argument("preflight", type=Path)
    cli.add_argument("evidence", type=Path, nargs="+")
    args = cli.parse_args()
    try:
        result = descriptor(read_json(args.station), args.archive, args.preflight, args.evidence)
    except (OSError, ValueError, BadZipFile) as error:
        cli.error(str(error))
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
