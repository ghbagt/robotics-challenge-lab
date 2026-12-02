"""Compare a regular image file and an independently observed station."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import stat
import sys
from os import fstat
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
MODELS = ("ROSMan", "TonyPi Pro", "SpiderPi", "ROSpider", "Mini Pi+")
IDENTITY_FIELDS = ("model", "controller", "asset_id", "storage_type", "target_id", "original_id")
ROSPIDER_MEDIA = {
    "Raspberry Pi 5": "microSD",
    "Jetson Nano": "microSD",
    "Jetson Orin Nano": "M.2 NVMe SSD",
    "Jetson Orin NX": "M.2 NVMe SSD",
}


def load(path):
    value = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(value, dict):
        raise ValueError("Use a JSON object")
    return value


def file_identity(metadata):
    return metadata.st_dev, metadata.st_ino, metadata.st_size, metadata.st_mtime_ns


def digest_file(path):
    if not stat.S_ISREG(path.lstat().st_mode):
        raise ValueError("Choose a regular downloaded file")
    with path.open("rb") as image:
        before = fstat(image.fileno())
        if not stat.S_ISREG(before.st_mode):
            raise ValueError("Choose a regular downloaded file")
        sha256 = hashlib.file_digest(image, "sha256").hexdigest()
        after = fstat(image.fileno())
    if file_identity(before) != file_identity(after):
        raise ValueError("The file changed during calculation")
    return sha256, after.st_size


def values(data, required):
    result = {}
    for key in required:
        value = data.get(key)
        if not isinstance(value, str) or not value.strip():
            raise ValueError("Fill in " + key)
        result[key] = value.strip()
    return result


def check(image, approval, observation):
    scope = (approval.get("scope"), observation.get("scope"))
    if scope not in (("classroom_fixture", "classroom_fixture"), ("station_reference", "station_observation")):
        raise ValueError("Use matched classroom files or a station reference and observation")
    approved = values(approval, (*IDENTITY_FIELDS, "image_version", "expected_sha256", "reference"))
    actual = values(observation, IDENTITY_FIELDS)
    if not re.fullmatch(r"[0-9a-fA-F]{64}", approved["expected_sha256"]):
        raise ValueError("The trusted SHA-256 must have 64 hexadecimal digits")
    expected_bytes = approval.get("expected_bytes")
    if type(expected_bytes) is not int or expected_bytes < 1:
        raise ValueError("Enter a positive expected file size in bytes")
    if scope[0] == "station_reference":
        reference = urlsplit(approved["reference"])
        if reference.scheme != "https" or not reference.hostname or reference.username or reference.password or reference.query or reference.fragment:
            raise ValueError("Enter the authorized HTTPS reference without credentials or download tokens")
    flags = ("target_is_system", "target_is_boot", "original_retained")
    if any(type(observation.get(flag)) is not bool for flag in flags):
        raise ValueError("Observe and explicitly record all three target / backup flags")
    actual_sha, actual_bytes = digest_file(image)
    medium_ok = approved["model"] != "ROSpider" or (
        ROSPIDER_MEDIA.get(approved["controller"]) == approved["storage_type"]
    )
    checks = {
        "sha256": actual_sha == approved["expected_sha256"].lower(),
        "byte_size": actual_bytes == expected_bytes,
        "supported_model": approved["model"] in MODELS,
        "board_media": medium_ok,
        **{key: actual[key] == approved[key] for key in IDENTITY_FIELDS},
        "target_not_system": not observation["target_is_system"],
        "target_not_boot": not observation["target_is_boot"],
        "separate_original": observation["original_retained"] and actual["original_id"] != actual["target_id"],
    }
    return {
        "scope": scope[1], "image_sha256": actual_sha, "image_bytes": actual_bytes,
        "image_version": approved["image_version"], "observed": actual, "checks": checks,
        "mismatches": [key for key, matched in checks.items() if not matched],
        "preflight_match": all(checks.values()),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=("image-setup",))
    parser.add_argument("--image", type=Path)
    parser.add_argument("--approval", type=Path)
    parser.add_argument("--observation", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    provided = (args.image, args.approval, args.observation)
    if any(provided) and not all(provided):
        parser.error("Supply all of --image, --approval and --observation")
    try:
        image, approval, observation = provided if all(provided) else (
            ROOT / "fixtures/training.txt", ROOT / "fixtures/reference.json", ROOT / "fixtures/observation.json"
        )
        result = check(image, load(approval), load(observation))
        output = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
        if args.output:
            with args.output.open("x", encoding="utf-8") as report:
                report.write(output)
        else:
            sys.stdout.write(output)
    except (ValueError, OSError, OverflowError) as error:
        parser.exit(2, f"Cannot check the files: {error}\n")
    return 0 if result["preflight_match"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
