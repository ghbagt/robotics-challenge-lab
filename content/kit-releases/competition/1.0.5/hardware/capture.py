"""Bind field notes and original media to the downloaded embodied workstation ZIP."""

import argparse
from datetime import datetime
import hashlib
import json
from pathlib import Path
from zipfile import BadZipFile, ZipFile


FIELDS = ("model", "asset_id", "firmware", "os", "ros", "controller", "station", "recorded_at", "operator", "conditions", "criteria")
OUTCOMES = {"passed", "failed", "aborted"}
LESSONS = {"embodied-task", "embodied-video"}
FORMATS = {".mp4", ".mov", ".webm", ".png", ".jpg", ".jpeg", ".pdf", ".txt", ".log", ".csv", ".json", ".jsonl", ".yaml", ".yml"}


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def descriptor(station, archive, evidence, lesson):
    if not isinstance(station, dict) or any(not isinstance(station.get(key), str) or not station[key].strip() for key in FIELDS):
        raise ValueError("Complete each field in the station template")
    values = {key: station[key].strip() for key in FIELDS}
    if values["model"] not in {"ROSpider", "SpiderPi"}:
        raise ValueError("Use the workstation model name ROSpider or SpiderPi")
    if datetime.fromisoformat(values["recorded_at"]).tzinfo is None:
        raise ValueError("recorded_at needs an explicit time zone such as +08:00")
    outcome = station.get("outcome")
    if not isinstance(outcome, str) or outcome not in OUTCOMES:
        raise ValueError("Use passed, failed, or aborted as your observed result")
    if lesson not in LESSONS:
        raise ValueError("Choose the exact embodied lesson being reviewed")
    expected = {"id": "competition", "mode": "hardware", "version": "1.0.5", "lessonId": lesson}
    with ZipFile(archive) as bundle:
        meta = json.loads(bundle.read("KIT.json"))
        if not isinstance(meta, dict) or any(meta.get(key) != value for key, value in expected.items()):
            raise ValueError("Select the original hardware ZIP for this 1.0.5 lesson")
        models = meta.get("models")
        if not isinstance(models, list) or values["model"] not in models:
            raise ValueError("The ZIP does not support this workstation model")
        samples = {hashlib.sha256(bundle.read(item)).hexdigest() for item in bundle.infolist()
                   if item.filename.startswith("fixtures/") and not item.is_dir()}
    if not 1 <= len(evidence) <= 7 or len({item.name.casefold() for item in evidence}) != len(evidence):
        raise ValueError("Supply 1–7 evidence files with distinct names")
    files = []
    for path in evidence:
        if not path.is_file() or not path.stat().st_size or path.suffix.lower() not in FORMATS:
            raise ValueError(f"Evidence is empty, unavailable or unsupported: {path.name}")
        digest = sha256(path)
        if digest in samples:
            raise ValueError(f"Synthetic course files cannot support a bench verdict: {path.name}")
        files.append({"name": path.name, "sha256": digest})
    return {**values, "outcome": outcome, "package_sha256": sha256(archive), "evidence": files}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("station", type=Path)
    parser.add_argument("archive", type=Path)
    parser.add_argument("evidence", type=Path, nargs="+")
    parser.add_argument("--lesson", choices=sorted(LESSONS), required=True)
    parser.add_argument("--output", type=Path, required=True, help="new UTF-8 descriptor path")
    args = parser.parse_args()
    try:
        station = json.loads(args.station.read_text(encoding="utf-8-sig"))
        report = descriptor(station, args.archive, args.evidence, args.lesson)
        with args.output.open("x", encoding="utf-8") as stream:
            json.dump(report, stream, ensure_ascii=False, indent=2)
            stream.write("\n")
    except (BadZipFile, KeyError, OSError, ValueError) as error:
        parser.exit(2, f"Cannot prepare field evidence: {error}\n")


if __name__ == "__main__":
    main()
