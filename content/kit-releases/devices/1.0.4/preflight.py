"""Record the current TonyPi Pro Pi 5 station from local files."""
import argparse
import json
from pathlib import Path
import platform
import re
import sys
from action_preview import sha256


FIRMWARE_FILES = ("HiwonderSDK/hiwonder/ActionGroupControl.py", "lab_config.yaml")
PROFILE_FIELDS = ("model", "asset_id", "firmware", "os", "ros", "controller", "station",
                  "image_revision", "approved_os_id", "approved_os_version")


def read_profile(data):
    if any(not isinstance(data.get(key), str) or not data[key].strip() for key in PROFILE_FIELDS):
        raise ValueError("Fill the station profile with the actual asset and approved versions")
    if data["model"].strip() != "TonyPi Pro":
        raise ValueError("This course profile covers the TonyPi Pro Pi 5 edition")
    return {key: data[key].strip() for key in PROFILE_FIELDS}


def os_release(path):
    release = {}
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        key, delimiter, value = line.partition("=")
        if delimiter and key in {"ID", "VERSION_ID", "PRETTY_NAME"}:
            release[key] = value.strip().strip('"\'')
    return release


def evaluate(profile, source, board, os_data, observed_digests):
    problems = []
    if not re.match(r"^Raspberry Pi 5(?: |$)", board):
        problems.append("Raspberry Pi 5 board identity is required")
    if (os_data.get("ID"), os_data.get("VERSION_ID")) != (profile["approved_os_id"], profile["approved_os_version"]):
        problems.append("Host OS ID or VERSION_ID differs from the approved station profile")
    for name in FIRMWARE_FILES:
        if not re.fullmatch(r"[a-f0-9]{64}", observed_digests.get(name, "")):
            problems.append("Missing or unreadable vendor file: " + name)
    return {"source": source, "profile": profile, "board": board, "observed_os": os_data,
            "vendor_sha256": observed_digests, "issues": problems, "ready": not problems and source == "linux-station"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--fixture", type=Path)
    mode.add_argument("--station", type=Path)
    parser.add_argument("--vendor-root", type=Path, default=Path("/home/pi/TonyPi"))
    args = parser.parse_args()
    try:
        if args.fixture:
            data = json.loads(args.fixture.read_text(encoding="utf-8-sig"))
            report = evaluate(read_profile(data["profile"]), "synthetic-fixture", data["board"],
                              data["observed_os"], data["vendor_sha256"])
        else:
            if platform.system() != "Linux":
                raise ValueError("Run station preflight in the approved TonyPi Pro Pi 5 host terminal")
            profile = read_profile(json.loads(args.station.read_text(encoding="utf-8-sig")))
            board = Path("/proc/device-tree/model").read_text(encoding="utf-8").strip("\0\r\n")
            digests = {}
            for name in FIRMWARE_FILES:
                source = args.vendor_root / name
                if source.is_file():
                    digests[name] = sha256(source)
            report = evaluate(profile, "linux-station", board, os_release(Path("/etc/os-release")), digests)
        print(json.dumps(report, ensure_ascii=True, indent=2))
        return 0 if args.fixture or report["ready"] else 1
    except (OSError, ValueError, TypeError, KeyError) as error:
        parser.exit(2, f"Cannot check this station: {error}\n")


if __name__ == "__main__":
    sys.exit(main())
