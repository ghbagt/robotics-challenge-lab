"""Read archived slalom telemetry and reconstruct the recorded sequence."""

import csv
import json
from collections import Counter
from math import isfinite


ARCHIVE_EVENTS = {
    "sprint_open_loop_first_start", "sprint_open_loop_first_done", "competition_start",
    "target_found", "rush_target_lost", "turn_threshold_confirm_done",
    "turn_threshold_reached", "bypass_complete", "final_start", "final_stand_done",
    "final_done", "competition_done",
}
DISTANCE_FIELDS = (
    "time_ms", "mission_index", "target", "vision_seq", "raw_distance_cm",
    "filtered_distance_cm", "filter_accepted", "filter_reason", "quality",
)
TARGETS = ("red", "blue")


def number(value, subject):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not isfinite(value) or value < 0:
        raise ValueError(f"{subject}: expected a nonnegative finite number")
    return value


def read_events(source):
    events = []
    previous = -1
    with source.open(encoding="utf-8-sig") as stream:
        for line_number, line in enumerate(stream, 1):
            if not line.strip():
                continue
            event = json.loads(line)
            if not isinstance(event, dict) or event.get("event") not in ARCHIVE_EVENTS:
                raise ValueError(f"event line {line_number}: unknown event")
            mission = event.get("mission_index")
            if type(mission) is not int or not 0 <= mission <= len(TARGETS):
                raise ValueError(f"event line {line_number}: invalid mission index")
            timestamp = number(event.get("time_ms"), f"event line {line_number} time_ms")
            if timestamp < previous:
                raise ValueError(f"event line {line_number}: timestamps must be nondecreasing")
            previous = timestamp
            if event["event"] == "turn_threshold_confirm_done":
                if type(event.get("confirmed")) is not bool:
                    raise ValueError(f"event line {line_number}: confirmation flag is missing")
                check_window(event)
            events.append(event)
    if not events:
        raise ValueError("the event trace is empty")
    return events


def read_distances(source):
    distances = []
    previous = -1
    last_samples = {}
    with source.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if reader.fieldnames != list(DISTANCE_FIELDS):
            raise ValueError("distance CSV header differs from the course format")
        for line_number, row in enumerate(reader, 2):
            if None in row or any(value is None or not value.strip() for value in row.values()):
                raise ValueError(f"distance line {line_number}: missing or extra field")
            mission, seq = (int(row[field]) for field in ("mission_index", "vision_seq"))
            valid_flag = row["filter_accepted"].lower()
            numbers = {field: number(float(row[field]), f"distance line {line_number} {field}")
                       for field in ("time_ms", "raw_distance_cm", "filtered_distance_cm", "quality")}
            if not 0 <= mission < len(TARGETS) or row["target"] != TARGETS[mission]:
                raise ValueError(f"distance line {line_number}: target and mission index disagree")
            if numbers["time_ms"] < previous or seq <= last_samples.get(mission, -1):
                raise ValueError(f"distance line {line_number}: invalid time or repeated vision frame")
            if valid_flag not in {"true", "false"} or numbers["quality"] > 1:
                raise ValueError(f"distance line {line_number}: invalid filter flag or quality")
            previous = numbers["time_ms"]
            last_samples[mission] = seq
            distances.append({**row, **numbers, "mission_index": mission, "vision_seq": seq,
                              "filter_accepted": valid_flag == "true"})
    if not distances:
        raise ValueError("the distance trace is empty")
    return distances


def distance_summary(rows):
    missions = []
    for mission, target in enumerate(TARGETS):
        selected = [row for row in rows if row["mission_index"] == mission]
        accepted = sum(row["filter_accepted"] for row in selected)
        missions.append({"target": target, "observations": len(selected), "accepted": accepted,
                         "rejected": len(selected) - accepted,
                         "min_raw_distance_cm": min((row["raw_distance_cm"] for row in selected), default=None),
                         "min_filtered_distance_cm": min((row["filtered_distance_cm"] for row in selected), default=None)})
    reasons = Counter(row["filter_reason"] for row in rows if not row["filter_accepted"])
    return {"observation_count": len(rows), "missions": missions, "rejection_reasons": dict(sorted(reasons.items())),
            "measurement": "camera_estimated_forward_distance", "body_clearance_cm": None}


def check_window(row, alternate_margin=None):
    threshold = number(row.get("threshold_cm"), "turn threshold")
    archived_margin = number(row.get("margin_cm"), "archived margin")
    margin = archived_margin if alternate_margin is None else number(alternate_margin, "alternate margin")
    required = row.get("required_samples")
    samples = row.get("samples_cm")
    if type(required) is not int or required < 1 or not isinstance(samples, list) or not samples:
        raise ValueError("turn confirmation requires a positive sample count and nonempty samples")
    observed_maximum = max(number(value, "sample") for value in samples)
    if number(row.get("max_sample_cm"), "max sample") != observed_maximum:
        raise ValueError("logged maximum differs from the samples")
    return {"target": row.get("target"), "samples": len(samples), "required_samples": required,
            "limit_cm": round(threshold + margin, 3), "max_sample_cm": observed_maximum,
            "confirmed": len(samples) >= required and observed_maximum <= threshold + margin,
            "recorded_confirmed": row["confirmed"]}


def compare_windows(events, alternate_margin=None):
    return [check_window(row, alternate_margin) for row in events if row["event"] == "turn_threshold_confirm_done"]


def audit_sequence(events):
    start_time = None
    done_time = None
    open_loop = 0
    finish = 0
    selected = 0
    phase = 0
    losses = 0
    confirmations = []
    bypassed = []
    issues = []
    for row in events:
        kind = row["event"]
        target = row.get("target")
        if kind == "sprint_open_loop_first_start" and row["mission_index"] == 0 and open_loop == 0 and start_time is None:
            open_loop = 1
        elif kind == "sprint_open_loop_first_done" and row["mission_index"] == 0 and open_loop == 1 and start_time is None:
            open_loop = 2
        elif kind == "competition_start" and row["mission_index"] == 0 and start_time is None and open_loop == 2 and row.get("targets") == list(TARGETS):
            start_time = row["time_ms"]
        elif start_time is not None and selected < len(TARGETS) and row["mission_index"] == selected and target == TARGETS[selected]:
            if kind == "target_found" and phase <= 1:
                phase = 1
            elif kind == "rush_target_lost" and phase == 1:
                phase = 0
                losses += 1
            elif kind == "turn_threshold_confirm_done" and phase == 1:
                result = check_window(row)
                confirmations.append(result)
                if result["confirmed"] != result["recorded_confirmed"]:
                    issues.append(f"confirmation_disagrees:{target}:{row['time_ms']}")
                elif result["confirmed"]:
                    phase = 2
            elif kind == "turn_threshold_reached" and phase == 2:
                phase = 3
            elif kind == "bypass_complete" and phase == 3:
                bypassed.append(target)
                selected += 1
                phase = 0
            else:
                issues.append(f"out_of_order:{kind}:{selected}")
        elif selected == len(TARGETS) and row["mission_index"] == selected and done_time is None:
            expected = ("final_start", "final_stand_done", "final_done", "competition_done")[finish]
            if kind == expected:
                finish += 1
                if kind == "competition_done":
                    done_time = row["time_ms"]
            else:
                issues.append(f"expected:{expected}:got:{kind}")
        else:
            issues.append(f"unexpected:{kind}:{row['mission_index']}")
    if start_time is None:
        issues.append("missing:competition_start")
    for target in TARGETS[selected:]:
        issues.append(f"missing:bypass_complete:{target}")
    if done_time is None:
        issues.append("missing:competition_done")
    return {"event_count": len(events), "open_loop_recorded": open_loop == 2,
            "target_loss_events": losses, "turn_confirmations": confirmations,
            "completed_bypasses": bypassed, "stand_recorded": finish >= 2,
            "software_segment_ms": round(done_time - start_time, 3) if done_time is not None and start_time is not None else None,
            "controller_trace_complete": not issues, "issues": issues, "field_release": "awaiting_on_site_review"}
