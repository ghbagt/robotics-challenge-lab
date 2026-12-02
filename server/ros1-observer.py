"""Trusted observer for a single network-isolated Noetic assessment."""
import json
import math
import subprocess
import threading
import time

import rosgraph
import rospy
from geometry_msgs.msg import Twist


def observe(rule):
    master = rosgraph.Master("/assessment_observer")
    core = subprocess.Popen(["roscore", "-p", "11371"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        deadline = time.monotonic() + 5
        while True:
            try:
                master.getPid()
                break
            except OSError:
                if time.monotonic() >= deadline or core.poll() is not None:
                    raise
                time.sleep(0.08)

        rospy.init_node("assessment_observer", anonymous=True, disable_signals=True)
        lock = threading.Lock()
        arrivals = []
        # Store the first mismatch per component and only bounded timing data.
        mismatches = [None] * len(rule["fields"])
        overflow = False

        def callback(message):
            nonlocal overflow
            now = time.monotonic()
            with lock:
                if arrivals and now - arrivals[0] >= rule["sampleSeconds"]:
                    return
                if len(arrivals) >= 600:
                    overflow = True
                    return
                arrivals.append(now)
                for index, (group, axis, expected) in enumerate(rule["fields"]):
                    actual = getattr(getattr(message, group), axis)
                    if mismatches[index] is None and (
                        not math.isfinite(actual) or abs(actual - expected) > rule["absoluteTolerance"]
                    ):
                        mismatches[index] = repr(actual)

        subscriber = rospy.Subscriber(rule["topic"], Twist, callback, queue_size=100, tcp_nodelay=True)
        print(json.dumps({"ready": True}), flush=True)
        publisher_types = set()
        deadline = time.monotonic() + 7
        while time.monotonic() < deadline:
            publisher_types.update(msg_type for topic, msg_type in master.getPublishedTopics("/")
                                   if topic == rule["topic"])
            with lock:
                if arrivals:
                    deadline = arrivals[0] + rule["sampleSeconds"]
            time.sleep(0.08)

        subscriber.unregister()
        with lock:
            count = len(arrivals)
            span = arrivals[-1] - arrivals[0] if count >= 2 else 0.0
            hz = (count - 1) / span if span > 0 else None
            longest_gap = max((end - start for start, end in zip(arrivals, arrivals[1:])), default=None)
            return {"types": sorted(publisher_types)[:12], "count": count, "span": span,
                    "hz": hz, "longestGap": longest_gap, "overflow": overflow, "mismatches": mismatches}
    finally:
        core.terminate()


if __name__ == "__main__":
    print(json.dumps(observe(RULE), allow_nan=False), flush=True)
