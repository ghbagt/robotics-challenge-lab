"""Inspect the installed Mini Pi+ Orin controller and its local Noetic graph without publishing."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import platform
import re
from urllib.parse import urlsplit


REFERENCE_BUILD = "motion-orin-2.1.2-20260203"
TOPIC = "/cmd_vel"
CONTROLLER = "/sim2real_master_node"
FILES = (
    "version.json",
    "sim2real_pi_plus_orin.sh",
    "install/share/sim2real_master/launch/joy_control_pi_plus_orin.launch",
    "install/share/sim2real_master/launch/joy_teleop.launch",
    "install/share/sim2real_master/joy.yaml",
)


def inspect_installation(root):
    if not root.is_dir():
        raise ValueError("The selected controller directory does not exist on this computer")
    checks = {filename: (root / filename).is_file() for filename in FILES}
    with (root / "version.json").open(encoding="utf-8-sig") as stream:
        version_text = stream.read(65_537)
    if len(version_text) > 65_536:
        raise ValueError("Confirm that version.json is the controller version record")
    json.loads(version_text)
    reference_seen = bool(re.search(r"(?<![\w.-])" + re.escape(REFERENCE_BUILD) + r"(?![\w.-])", version_text))
    return {"reference_build": REFERENCE_BUILD, "reference_build_seen": reference_seen, "files": checks,
            "reference_layout_matches": reference_seen and all(checks.values())}


def inspect_graph(master):
    publishers, subscribers, _services = master.getSystemState()
    current_publishers = dict(publishers).get(TOPIC, [])
    current_subscribers = dict(subscribers).get(TOPIC, [])
    twist_visible = dict(master.getTopicTypes()).get(TOPIC) == "geometry_msgs/Twist"
    return {"expected_topic": TOPIC, "twist_visible": twist_visible, "publisher_count": len(current_publishers),
            "handset_publisher_visible": "/joy_teleop" in current_publishers,
            "subscriber_count": len(current_subscribers), "controller_subscribed": CONTROLLER in current_subscribers}


def live_graph(env):
    master_uri = urlsplit(env.get("ROS_MASTER_URI", ""))
    if (env.get("ROS_DISTRO") != "noetic" or env.get("ROS_VERSION") != "1" or master_uri.scheme != "http"
            or master_uri.hostname not in {"localhost", "127.0.0.1"} or master_uri.port in (None, 11371)
            or master_uri.username or master_uri.password or master_uri.path not in {"", "/"}
            or master_uri.query or master_uri.fragment):
        raise ValueError("Source the station-approved local Noetic Master, outside the course practice graph")
    from rosgraph import Master, MasterException

    try:
        return inspect_graph(Master("/minipi_course_readonly_check", master_uri=master_uri.geturl()))
    except MasterException as error:
        raise RuntimeError("The local ROS Master could not provide a graph; ask the station instructor") from error


def os_version():
    try:
        lines = Path("/etc/os-release").read_text(encoding="utf-8").splitlines()
    except OSError:
        return {"system": platform.system(), "release": platform.release()}
    version = dict(line.split("=", 1) for line in lines if line.startswith(("ID=", "VERSION_ID=")))
    return {key: value.strip('"') for key, value in version.items()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--controller-root", required=True, type=Path, help="confirmed controller installation directory on the station")
    parser.add_argument("--inspect-ros", action="store_true", help="read topic registry from the already active local station Master")
    parser.add_argument("--output", type=Path, help="new JSON evidence path")
    args = parser.parse_args()
    try:
        record = {"scope": "read_only_preflight", "recorded_at": datetime.now(timezone.utc).isoformat(),
                  "machine": platform.machine(), "os": os_version(), "installation": inspect_installation(args.controller_root),
                  "ros": live_graph(os.environ) if args.inspect_ros else {"queried": False}}
        encoded = json.dumps(record, indent=2) + "\n"
        if args.output:
            with args.output.open("x", encoding="utf-8") as stream:
                stream.write(encoded)
        else:
            print(encoded, end="")
    except (ImportError, OSError, RuntimeError, ValueError) as error:
        parser.exit(2, f"Read-only preflight failed: {error}\n")


if __name__ == "__main__":
    main()
