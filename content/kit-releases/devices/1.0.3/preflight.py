"""Observe ROSMan host/container identity and tutorial files without running ROS."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import platform
import re

from action_preview import digest

DEMO_PATH = Path("src/rosman_tutorial/scripts/gait_control/run_action_demo.py")
HOST_MODEL_PATHS = ("/proc/device-tree/model", "/sys/firmware/devicetree/base/model")


def small_file(path):
    try:
        with Path(path).open("rb") as file:
            return file.read(8192).decode("utf-8", errors="replace").replace("\0", "").strip()
    except OSError:
        return ""


def action_group_folders(home):
    try:
        folders = list((home / "software").iterdir())
    except OSError:
        return []
    return sorted(folder.name + "/ActionGroups" for folder in folders
                  if folder.name in {"rosman_controller", "ROSMan_controller"}
                  and (folder / "ActionGroups").is_dir())


def observe(scope, workspace, home):
    system = platform.system()
    raw_release = small_file("/etc/os-release") if system == "Linux" else ""
    release = {}
    for line in raw_release.splitlines():
        key, separator, value = line.partition("=")
        if separator and key in {"ID", "VERSION_ID"}:
            release[key] = value.strip().strip("\"'")
    observation = {"system": system, "os_id": release.get("ID", ""), "os_version": release.get("VERSION_ID", "")}
    if scope == "host":
        observation["board"] = next((model for path in HOST_MODEL_PATHS if (model := small_file(path))), "")
    else:
        entry = workspace / DEMO_PATH
        observation.update(ros_version=os.environ.get("ROS_VERSION", ""), ros_distro=os.environ.get("ROS_DISTRO", ""),
                           tutorial_demo_sha256=digest(entry) if entry.is_file() else "",
                           action_directories=action_group_folders(home))
    return observation


def report(scope, observation, source):
    checks = []

    def check(name, found, expected, valid):
        checks.append({"name": name, "observed": found, "expected": expected,
                       "status": "detected" if valid else "check_required"})

    system = observation.get("system", "")
    os_fields = [observation.get("os_id", ""), observation.get("os_version", "")]
    check("system", system, "Linux", system == "Linux")
    check("os_identity", os_fields, "Linux distribution and version", all(os_fields))
    if scope == "host":
        board = observation.get("board", "")
        check("supported_board", board, "Raspberry Pi 5", isinstance(board, str) and re.search(r"\braspberry pi 5\b", board, re.I))
        manual = ["asset_label_rosman", "board_revision_and_firmware", "approved_robot_image"]
    else:
        version = observation.get("ros_version", "")
        distro = observation.get("ros_distro", "")
        demo_sha = observation.get("tutorial_demo_sha256", "")
        directories = observation.get("action_directories", [])
        check("ros_environment", [version, distro], "ROS 1 and recorded distribution",
              version == "1" and isinstance(distro, str) and bool(distro.strip()))
        check("tutorial_demo", demo_sha, "SHA-256 of installed run_action_demo.py",
              isinstance(demo_sha, str) and re.fullmatch(r"[0-9a-f]{64}", demo_sha))
        check("action_directory", directories, "one reviewed action group directory",
              isinstance(directories, list) and len(directories) == 1)
        manual = ["official_container_and_ros_version", "action_filename_and_approved_limits", "stop_and_reset_review"]
    return {"schema": "rosman-actions-environment-v1", "model": "ROSMan", "scope": scope,
            "source": source, "observed_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "checks": checks, "prerequisites_detected": all(item["status"] == "detected" for item in checks),
            "manual_review": manual, "hardware_verification": "pending"}


def main():
    cli = argparse.ArgumentParser(description="Read-only ROSMan Raspberry Pi 5 / ROS 1 preflight")
    cli.add_argument("--scope", choices=("host", "ros-container"), required=True)
    cli.add_argument("--workspace", type=Path, default=Path.home() / "ros_ws")
    cli.add_argument("--fixture", type=Path)
    args = cli.parse_args()
    try:
        observed = (json.loads(args.fixture.read_text(encoding="utf-8-sig")) if args.fixture
                    else observe(args.scope, args.workspace, Path.home()))
        if not isinstance(observed, dict):
            raise ValueError("fixture must contain a JSON object")
        result = report(args.scope, observed, "fixture" if args.fixture else "device_observation")
    except (OSError, ValueError) as error:
        cli.error(str(error))
    print(json.dumps(result, indent=2))
    return 0 if result["prerequisites_detected"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
