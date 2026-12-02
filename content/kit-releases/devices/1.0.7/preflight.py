"""Collect read-only environment observations without loading any driver or ROS code."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import platform
import re
import shutil

PROFILES = {
    "spiderpi-pi5": ("SpiderPi", r"\braspberry pi 5\b"),
    "rospider-pi5": ("ROSpider", r"\braspberry pi 5\b"),
    "rospider-jetson-nano": ("ROSpider", r"\bjetson nano\b"),
    "rospider-jetson-orin": ("ROSpider", r"\bjetson orin\b"),
}
LAUNCH_FILE = "tripod_gait.launch.py"
MODEL_PATHS = ("/proc/device-tree/model", "/sys/firmware/devicetree/base/model")


def read_host_file(path):
    try:
        with Path(path).open("rb") as source:
            return source.read(8192).decode("utf-8", errors="replace").replace("\0", "").strip()
    except OSError:
        return ""


def os_release(text):
    wanted = {"ID", "VERSION_ID"}
    result = {}
    for line in text.splitlines():
        key, separator, value = line.partition("=")
        if separator and key in wanted:
            result[key] = value.strip().strip("\"'")
    return result


def inspect_example(prefixes):
    """Inspect the first `example` marker in ament overlay order."""
    for prefix in prefixes:
        if not prefix:
            continue
        share = Path(prefix) / "share"
        marker = share / "ament_index" / "resource_index" / "packages" / "example"
        if marker.is_file():
            count = sum(LAUNCH_FILE in files for _, _, files in os.walk(share / "example"))
            return {"example_installed": True, "launch_matches": count}
    return {"example_installed": False, "launch_matches": 0}


def observe_host(profile):
    system = platform.system()
    board = ""
    release = {}
    if system == "Linux":
        release = os_release(read_host_file("/etc/os-release"))
        for path in MODEL_PATHS:
            board = read_host_file(path)
            if board:
                break

    observation = {"system": system, "board": board, "os_id": release.get("ID", ""),
                   "os_version": release.get("VERSION_ID", "")}
    if PROFILES[profile][0] == "ROSpider":
        observation.update(ros_version=os.environ.get("ROS_VERSION", ""),
                           ros_distro=os.environ.get("ROS_DISTRO", ""),
                           ros2_cli=shutil.which("ros2") is not None)
        observation.update(inspect_example(os.environ.get("AMENT_PREFIX_PATH", "").split(os.pathsep)))
    return observation


def report(profile, observed, source):
    model, board_pattern = PROFILES[profile]
    checks = []

    def check(name, found, expected, matches):
        checks.append({"name": name, "observed": found, "expected": expected,
                       "status": "detected" if matches else "check_required"})

    system = observed.get("system", "")
    board = observed.get("board", "")
    os_id = observed.get("os_id", "")
    os_version = observed.get("os_version", "")
    check("system", system, "Linux", system == "Linux")
    check("controller_board", board, profile, isinstance(board, str) and re.search(board_pattern, board, re.I))

    if model == "ROSpider":
        check("system_image", [os_id, os_version], ["ubuntu", "22.04"], (os_id, os_version) == ("ubuntu", "22.04"))
        vers = [observed.get("ros_version"), observed.get("ros_distro")]
        check("ros_shell", vers, ["2", "humble"], vers == ["2", "humble"])
        check("ros2_cli", observed.get("ros2_cli"), True, observed.get("ros2_cli") is True)
        count = observed.get("launch_matches")
        check("example_launch", count, "one " + LAUNCH_FILE,
              observed.get("example_installed") is True and type(count) is int and count == 1)
        manual = ["asset_and_model_label", "firmware_and_vendor_image", "launch_and_stop_review", "station_clearance"]
    else:
        check("system_image_recorded", [os_id, os_version], "distribution and version available", bool(os_id and os_version))
        manual = ["asset_and_model_label", "firmware_and_vendor_image", "spiderpi_pc_software_and_stop", "station_clearance"]
    return {
        "schema": "sixleg-environment-v1",
        "source": source,
        "captured_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "profile": profile,
        "model": model,
        "checks": checks,
        "prerequisites_detected": all(item["status"] == "detected" for item in checks),
        "manual_review": manual,
        "hardware_verification": "pending",
    }


def main():
    cli = argparse.ArgumentParser(description="Read-only SpiderPi and ROSpider environment check")
    cli.add_argument("--profile", choices=PROFILES, required=True)
    cli.add_argument("--fixture", type=Path, help="Replay a desktop fixture")
    args = cli.parse_args()
    try:
        observed = (json.loads(args.fixture.read_text(encoding="utf-8-sig")) if args.fixture
                    else observe_host(args.profile))
        if not isinstance(observed, dict):
            raise ValueError("a fixture must be a JSON object")
        result = report(args.profile, observed, "fixture" if args.fixture else "device_observation")
    except (OSError, ValueError) as error:
        cli.error(str(error))
    print(json.dumps(result, indent=2))
    return 0 if result["prerequisites_detected"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
