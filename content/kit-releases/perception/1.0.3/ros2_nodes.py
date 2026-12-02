"""Optional ROS 2 Humble example with two local-only nodes and no actuator."""

import argparse
import json
import os
from pathlib import Path
from time import monotonic

from twist import LOCAL_SCOPE, ROOT, TOPIC, TYPE, ZERO, encode, frames, inspect, normalized, read_json, write_new

DOMAIN = "77"


def require_environment():
    if (os.environ.get("ROS_DISTRO"), os.environ.get("ROS_LOCALHOST_ONLY"), os.environ.get("ROS_DOMAIN_ID")) != (
        "humble", "1", DOMAIN
    ):
        raise ValueError("Source ROS 2 Humble and set ROS_LOCALHOST_ONLY=1 and ROS_DOMAIN_ID=77 before running")
    if any(os.environ.get(key) for key in ("ROS_DISCOVERY_SERVER", "ROS_STATIC_PEERS",
                                           "CYCLONEDDS_URI", "FASTDDS_DEFAULT_PROFILES_FILE",
                                           "FASTRTPS_DEFAULT_PROFILES_FILE")):
        raise ValueError("Use the clean classroom Humble environment without custom DDS discovery or profiles")


def native_message(message_class, value):
    message = message_class()
    for name, vector in value.items():
        target = getattr(message, name)
        for axis, velocity in vector.items():
            setattr(target, axis, velocity)
    return message


def listen(rclpy, node, twist_class, qos, output):
    start = monotonic()
    seen = []
    reason = "listener_timeout"

    def inspect_message(message):
        nonlocal reason
        stamp = round((monotonic() - start) * 1000)
        try:
            velocity = normalized({name: {axis: getattr(getattr(message, name), axis) for axis in ("x", "y", "z")}
                                   for name in ("linear", "angular")})
        except ValueError:
            reason = "invalid_twist"
        else:
            seen.append({"received_ms": stamp, "twist": velocity})
            if velocity == ZERO:
                reason = "zero_received"

    subscription = node.create_subscription(twist_class, TOPIC, inspect_message, qos)
    print(f"Subscriber ready on {TOPIC}, waiting up to 60 seconds.", flush=True)
    try:
        while rclpy.ok() and reason == "listener_timeout" and monotonic() - start < 60 and len(seen) < 24:
            rclpy.spin_once(node, timeout_sec=0.2)
    finally:
        node.destroy_subscription(subscription)
    stopped = reason == "zero_received"
    receipt = {"scope": "ros2_humble_local_only", "topic": TOPIC, "type": TYPE,
               "messages_received": len(seen), "received_zero": stopped, "reason": reason, "observations": seen}
    write_new(output, encode(receipt))
    print(json.dumps({key: value for key, value in receipt.items() if key != "observations"}, indent=2))
    return 0 if stopped else 1


def publish(rclpy, node, twist_class, qos, duration, rows):
    candidate = {"scope": LOCAL_SCOPE, "frames": rows, "terminal": "sender_closed"}
    if not inspect(candidate)["passed"]:
        raise ValueError("The ROS 2 extension accepts only a validated classroom case ending in zero")
    publisher = node.create_publisher(twist_class, TOPIC, qos)
    deadline = monotonic() + 10
    while not publisher.get_subscription_count() and monotonic() < deadline:
        rclpy.spin_once(node, timeout_sec=0.2)
    if not publisher.get_subscription_count():
        raise ValueError("No matching subscriber. Inspect domain, topic, type and QoS before retrying.")
    start = monotonic()
    for row in rows:
        scheduled = start + row["t_ms"] / 1000
        while monotonic() < scheduled:
            rclpy.spin_once(node, timeout_sec=max(0.0, min(0.05, scheduled - monotonic())))
        publisher.publish(native_message(twist_class, row["twist"]))
    acked = publisher.wait_for_all_acked(duration(seconds=2))
    print(f"Published {len(rows)} Twist messages. DDS acknowledged: {acked}. Compare the subscriber receipt.")
    return 0 if acked else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="role", required=True)
    subscriber = sub.add_parser("listen")
    subscriber.add_argument("--output", type=Path, required=True)
    publisher = sub.add_parser("publish")
    publisher.add_argument("--input", type=Path, default=ROOT / "fixtures" / "baseline.json")
    args = parser.parse_args()
    try:
        require_environment()
        import rclpy
        from geometry_msgs.msg import Twist
        from rclpy.duration import Duration
        from rclpy.qos import DurabilityPolicy, HistoryPolicy, QoSProfile, ReliabilityPolicy

        qos = QoSProfile(depth=10, history=HistoryPolicy.KEEP_LAST, reliability=ReliabilityPolicy.RELIABLE,
                         durability=DurabilityPolicy.VOLATILE)
        rclpy.init(args=[])
        node = rclpy.create_node("course_twist_" + args.role)
        try:
            if args.role == "listen":
                status = listen(rclpy, node, Twist, qos, args.output)
            else:
                status = publish(rclpy, node, Twist, qos, Duration, frames(read_json(args.input)))
        finally:
            node.destroy_node()
            if rclpy.ok():
                rclpy.shutdown()
    except (ImportError, OSError, TypeError, ValueError) as error:
        parser.exit(2, f"ROS 2 Humble extension: {error}\n")
    parser.exit(status)


if __name__ == "__main__":
    main()
