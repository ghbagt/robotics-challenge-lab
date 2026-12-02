"""Bind supervised field observations to the exact scrimmage hardware ZIP."""

import argparse
from datetime import datetime
import hashlib
import json
from pathlib import Path
from zipfile import BadZipFile, ZipFile

FIELDS = ("model", "asset_id", "firmware", "os", "ros", "controller", "station",
          "recorded_at", "operator", "conditions", "criteria")
MODELS = {"ROSMan", "TonyPi Pro", "SpiderPi", "ROSpider", "Mini Pi+"}
OUTCOMES = {"passed", "failed", "aborted"}
VIDEO = {".mp4", ".mov", ".webm"}
FORMATS = VIDEO | {".png", ".jpg", ".jpeg", ".pdf", ".txt", ".log", ".csv", ".json", ".jsonl", ".yaml", ".yml"}
SCOPE_MARKER = b"classroom_simulation"
LESSON = "rookie-scrimmage"
VERSION = "1.0.7"


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def descriptor(station, archive, evidence):
    if not isinstance(station, dict) or any(not isinstance(station.get(key), str) or not station[key].strip() for key in FIELDS):
        raise ValueError("Complete all fields in the workstation template")
    values = {key: station[key].strip() for key in FIELDS}
    if values["model"] not in MODELS:
        raise ValueError("Use the exact laboratory model name")
    date = datetime.fromisoformat(values["recorded_at"])
    if "T" not in values["recorded_at"] or date.tzinfo is None:
        raise ValueError("recorded_at needs time and an explicit offset, for example +08:00")
    outcome = station.get("outcome")
    if not isinstance(outcome, str) or outcome not in OUTCOMES:
        raise ValueError("Record the observed result: passed, failed or aborted")
    expected = {"id": "competition", "mode": "hardware", "version": VERSION, "lessonId": LESSON}
    with ZipFile(archive) as bundle:
        meta = json.loads(bundle.read("KIT.json"))
        if not isinstance(meta, dict) or any(meta.get(key) != value for key, value in expected.items()):
            raise ValueError("Select the original hardware ZIP for rookie-scrimmage 1.0.7")
        if set(meta.get("models", [])) != MODELS:
            raise ValueError("The ZIP does not describe the five supported workstation models")
        if bundle.read("hardware/capture.py") != Path(__file__).read_bytes():
            raise ValueError("The original ZIP capture source differs from the running source")
        samples = {hashlib.sha256(bundle.read(item)).hexdigest() for item in bundle.infolist()
                   if item.filename not in {"MANIFEST.sha256", "KIT.json"} and not item.is_dir()}
    if not 1 <= len(evidence) <= 7 or len({item.name.casefold() for item in evidence}) != len(evidence):
        raise ValueError("Supply 1–7 evidence files with distinct names")
    if outcome == "passed" and not any(path.suffix.lower() in VIDEO for path in evidence):
        raise ValueError("A pass needs at least one original continuous video for teacher review")
    files = []
    for path in evidence:
        suffix = path.suffix.lower()
        if not path.is_file() or not path.stat().st_size or suffix not in FORMATS:
            raise ValueError(f"Evidence is unavailable, empty or unsupported: {path.name}")
        digest = sha256(path)
        if digest in samples:
            raise ValueError(f"Packaged source and samples are not field evidence: {path.name}")
        if suffix not in VIDEO:
            # The local export places its scope near the beginning of each structured record.
            with path.open("rb") as stream:
                if SCOPE_MARKER in stream.read(200000):
                    raise ValueError(f"Classroom simulation output is not field evidence: {path.name}")
        files.append({"name": path.name, "sha256": digest})
    return {**values, "outcome": outcome, "package_sha256": sha256(archive), "evidence": files}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("station", type=Path)
    parser.add_argument("archive", type=Path)
    parser.add_argument("evidence", type=Path, nargs="+")
    parser.add_argument("--lesson", choices=[LESSON], default=LESSON)
    parser.add_argument("--output", type=Path, required=True, help="new UTF-8 descriptor path")
    args = parser.parse_args()
    try:
        station = json.loads(args.station.read_text(encoding="utf-8-sig"))
        report = descriptor(station, args.archive, args.evidence)
        with args.output.open("x", encoding="utf-8", newline="\n") as stream:
            json.dump(report, stream, ensure_ascii=False, indent=2)
            stream.write("\n")
    except (BadZipFile, KeyError, OSError, TypeError, ValueError) as error:
        parser.exit(2, f"Cannot prepare supervised evidence: {error}\n")


if __name__ == "__main__":
    main()
