"""Create the backend descriptor for TonyPi Pro station originals."""
import argparse
import json
from pathlib import Path
import re
import sys
from zipfile import BadZipFile, ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from action_preview import sha256


FIELDS = ("model", "asset_id", "firmware", "os", "ros", "controller", "station",
          "recorded_at", "operator", "conditions", "criteria")
ALLOWED = {".mp4", ".mov", ".webm", ".png", ".jpg", ".jpeg", ".pdf",
           ".txt", ".log", ".csv", ".yaml", ".yml", ".json", ".jsonl"}
IDENTITY = {"id": "devices", "lessonId": "tonypi-actions", "version": "1.0.4", "mode": "hardware",
            "models": ["TonyPi Pro"]}


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def make_report(station, archive, preflight, action, vision, originals):
    if not isinstance(station, dict) or any(not isinstance(station.get(field), str) or not station[field].strip()
                                             for field in FIELDS):
        raise ValueError("Fill every station record field")
    fields = {field: station[field].strip() for field in FIELDS}
    outcome = station.get("outcome")
    if fields["model"] != "TonyPi Pro" or outcome not in ("passed", "failed", "aborted"):
        raise ValueError("Select exact TonyPi Pro and record passed, failed or aborted")
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", fields["recorded_at"][:10]):
        raise ValueError("Start recorded_at with the local date as YYYY-MM-DD")
    digest = sha256(archive)
    with ZipFile(archive) as bundle:
        info = json.loads(bundle.read("KIT.json"))
        if any(info.get(key) != expected for key, expected in IDENTITY.items()):
            raise ValueError("Choose the original TonyPi Pro 1.0.4 hardware ZIP")
    if sha256(archive) != digest:
        raise ValueError("The hardware ZIP changed during inspection")
    artifacts = [item for item in (preflight, action, vision, *originals) if item is not None]
    names = [path.name.casefold() for path in artifacts]
    if not 1 <= len(names) <= 7 or len(names) != len(set(names)):
        raise ValueError("Attach 1–7 originals with unique filenames")
    if any(not path.is_file() or path.suffix.lower() not in ALLOWED or len(path.name) > 170
           or path.stat().st_size == 0 for path in artifacts):
        raise ValueError("Attach original reports, photos, videos, logs or observation sheets")
    evidence = [{"name": path.name, "sha256": sha256(path)} for path in artifacts]
    if outcome == "passed":
        if not all((preflight, action, vision)):
            raise ValueError("A passed run requires independent preflight, D6A and paired-image reports")
        machine, motion, image = map(load, (preflight, action, vision))
        if (machine.get("source") != "linux-station" or machine.get("ready") is not True or
                any(machine.get("profile", {}).get(key) != fields[key]
                    for key in ("model", "asset_id", "firmware", "os", "ros", "controller", "station"))):
            raise ValueError("The preflight must match actual reported station versions")
        if motion.get("source") != "readonly-d6a" or motion.get("ready") is not True or motion.get("asset_id") != fields["asset_id"]:
            raise ValueError("The D6A report must show the read-only frame checks for this asset")
        if image.get("source") != "station-images" or not image.get("samples") or any(
            {"name": row["file"], "sha256": row["sha256"]} not in evidence for row in image["samples"]
        ):
            raise ValueError("The vision report must match the attached camera originals")
        if not any(path.suffix.lower() == ".csv" for path in originals):
            raise ValueError("Attach the station observations sheet")
    return {**fields, "outcome": outcome, "package_sha256": digest, "evidence": evidence}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--station", required=True, type=Path)
    parser.add_argument("--archive", required=True, type=Path)
    parser.add_argument("--preflight", type=Path)
    parser.add_argument("--action", type=Path)
    parser.add_argument("--vision", type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("originals", type=Path, nargs="*")
    args = parser.parse_args()
    try:
        report = make_report(load(args.station), args.archive, args.preflight, args.action, args.vision, args.originals)
        with args.output.open("x", encoding="utf-8") as output:
            output.write(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    except (BadZipFile, OSError, KeyError, TypeError, ValueError) as error:
        parser.exit(2, f"Cannot prepare the station evidence: {error}\n")


if __name__ == "__main__":
    main()
