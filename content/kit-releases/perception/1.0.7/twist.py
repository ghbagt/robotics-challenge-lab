"""Course Twist data, deterministic inspection and simulated receive-state rules."""

import hashlib
import json
from math import isfinite
from pathlib import Path

ROOT = Path(__file__).resolve().parent
TOPIC = "/course_lab/twist_preview"
WRONG_TOPIC = "/course_lab/twist_other"
TYPE = "geometry_msgs/msg/Twist"
LOCAL_SCOPE = "classroom_loopback"
ZERO = {"linear": {"x": 0.0, "y": 0.0, "z": 0.0}, "angular": {"x": 0.0, "y": 0.0, "z": 0.0}}
MAX_GAP_MS = 250
MAX_MESSAGES = 24
MAX_LINE = 2048
TERMINALS = {"sender_closed", "idle_timeout", "accept_timeout", "transport_error", "message_limit"}


def encode(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read_json(path):
    if path.stat().st_size > 100000:
        raise ValueError("The course JSON exceeds 100 KB")
    return json.loads(path.read_text(encoding="utf-8-sig"))


def write_new(path, contents):
    with path.open("xb") as output:
        output.write(contents)


def number(value):
    if type(value) not in (int, float) or not isfinite(value):
        raise ValueError("Use finite JSON numbers for velocity")
    return float(value)


def sample_twist(linear_x, angular_z):
    return {"linear": {"x": number(linear_x), "y": 0.0, "z": 0.0},
            "angular": {"x": 0.0, "y": 0.0, "z": number(angular_z)}}


def normalized(value):
    if not isinstance(value, dict) or set(value) != {"linear", "angular"}:
        raise ValueError("Twist needs linear and angular vectors")
    result = {}
    for name, vector in value.items():
        if not isinstance(vector, dict) or set(vector) != {"x", "y", "z"}:
            raise ValueError("Both vectors need x, y and z")
        result[name] = {axis: number(item) for axis, item in vector.items()}
    if any(result[name][axis] for name, axis in (("linear", "y"), ("linear", "z"), ("angular", "x"), ("angular", "y"))):
        raise ValueError("This classroom only uses linear.x and angular.z")
    if abs(result["linear"]["x"]) > 0.20 or abs(result["angular"]["z"]) > 0.80:
        raise ValueError("Beyond the classroom bounds of 0.20 m/s and 0.80 rad/s")
    return result


def frames(case):
    if not isinstance(case, dict) or set(case) != {"topic", "samples"} or case["topic"] not in (TOPIC, WRONG_TOPIC):
        raise ValueError("Use one of the two fixed classroom topics")
    samples = case["samples"]
    if not isinstance(samples, list) or not 1 <= len(samples) <= MAX_MESSAGES:
        raise ValueError("Provide 1–24 course samples")
    result = []
    for index, sample in enumerate(samples, start=1):
        if not isinstance(sample, dict) or set(sample) != {"t_ms", "linear_x", "angular_z"}:
            raise ValueError("Samples need t_ms, linear_x and angular_z")
        tick = sample["t_ms"]
        if type(tick) is not int or not 0 <= tick <= 10000:
            raise ValueError("t_ms must be an integer from 0 to 10000")
        result.append({"seq": index, "t_ms": tick, "topic": case["topic"], "type": TYPE,
                       "twist": normalized(sample_twist(sample["linear_x"], sample["angular_z"]))})
    return result


def inspect(capture):
    rows, terminal = capture["frames"], capture["terminal"]
    if capture["scope"] != LOCAL_SCOPE or terminal not in TERMINALS or not isinstance(rows, list) or len(rows) > MAX_MESSAGES:
        raise ValueError("Use a versioned local classroom capture")
    log = []
    accepted = 0
    old_tick = None
    zero_arrived = False
    failure = None
    for index, row in enumerate(rows, start=1):
        if not isinstance(row, dict) or set(row) != {"seq", "t_ms", "topic", "type", "twist"}:
            failure = "invalid_packet"
        elif type(row["seq"]) is not int or row["seq"] != index:
            failure = "bad_sequence"
        elif row["topic"] != TOPIC:
            log.append({"event": "topic_filtered", "seq": index})
            continue
        elif row["type"] != TYPE:
            failure = "wrong_type"
        elif type(row["t_ms"]) is not int or not 0 <= row["t_ms"] <= 10000:
            failure = "invalid_timer"
        elif old_tick is not None and row["t_ms"] <= old_tick:
            failure = "nonincreasing_time"
        elif old_tick is not None and row["t_ms"] - old_tick > MAX_GAP_MS:
            failure = "watchdog_gap"
        elif zero_arrived:
            failure = "packet_after_stop"
        else:
            try:
                velocity = normalized(row["twist"])
            except (OverflowError, ValueError):
                failure = "invalid_twist"
            else:
                accepted += 1
                old_tick = row["t_ms"]
                zero_arrived = velocity == ZERO
                log.append({"event": "zero_received" if zero_arrived else "accepted",
                            "seq": index, "t_ms": old_tick, "twist": velocity})
                continue
        log.append({"event": "rejected", "seq": index, "reason": failure})
        break

    if failure:
        reason = failure
    elif terminal != "sender_closed":
        reason = terminal
    elif zero_arrived:
        reason = "zero_received"
    else:
        reason = "missing_stop" if accepted else "no_matching_topic"
    passed = reason == "zero_received"
    halt = {"event": "simulator_halt", "reason": reason, "effective_twist": ZERO}
    if reason == "watchdog_gap":
        halt["t_ms"] = old_tick + MAX_GAP_MS
    elif reason == "zero_received":
        halt["t_ms"] = old_tick
    log.append(halt)
    return {"scope": LOCAL_SCOPE, "topic": TOPIC, "type": TYPE, "packets_observed": len(rows),
            "messages_accepted": accepted, "received_zero": zero_arrived, "simulator_zeroed": True,
            "passed": passed, "reason": reason, "events": log}
