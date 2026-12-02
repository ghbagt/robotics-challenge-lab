"""Competition fixtures, metrics and proof summaries for supervised field lessons."""
from math import isfinite


def route_state(data):
    age = data["since_valid_s"]
    if age < 0 or data["timeout_s"] <= 0:
        raise ValueError("invalid timestamps")
    if data["visible"]:
        return {"action": "approach", "reason": "target_available"}
    if age >= data["timeout_s"]:
        return {"action": "stop", "reason": "observation_timed_out"}
    return {"action": "observe", "reason": "wait_for_observation"}


def penalty(data):
    width, center = data["width_px"], data["center_px"]
    if width <= 0 or not 0 <= center < width:
        raise ValueError("center is outside the image")
    offset = center - width / 2
    if abs(offset) <= data["tolerance_px"]:
        direction = "on_axis"
    else:
        direction = "right" if offset > 0 else "left"
    return {"offset_px": offset, "relative_error": round(offset / (width / 2), 4),
            "direction": direction}


def slalom(data):
    passages = data["passages"]
    minimum = min(passages) if passages else None
    return {"min_clearance_cm": minimum,
            "clearance_ok": minimum is not None and minimum >= data["required_cm"],
            "late_triggers": sum(delay > data["trigger_limit_ms"] for delay in data["trigger_ms"])}


def timing(data):
    start, finish, fps = data["start_frame"], data["finish_frame"], data["fps"]
    if not isfinite(fps) or fps <= 0 or start < 0 or finish < start:
        raise ValueError("frames and fps must describe a forward recording")
    return {"elapsed_s": round((finish - start) / fps, 6), "frames": finish - start}


def embodied(data):
    if data["safety_ok"] is not True:
        return {"next": "stop", "reason": "safety_check"}
    if data["target_valid"] is not True:
        return {"next": "pause", "reason": "observation_missing"}
    if data["finished"] is True:
        return {"next": "complete", "reason": "criteria_met"}
    return {"next": "execute_step", "reason": "target_confirmed"}


def audit(data, required):
    seen = [item["event"] for item in sorted(data["trace"], key=lambda row: row["time_s"])]
    next_event = 0
    for event in seen:
        if next_event < len(required) and event == required[next_event]:
            next_event += 1
    return {"required_sequence_ok": next_event == len(required),
            "missing_in_order": list(required[next_event:])}


def audit_raicom(data):
    return audit(data, ("preflight", "observe", "perform", "stop", "review"))


def audit_penalty(data):
    return {**audit(data, ("locate", "align", "touch", "stop")), **penalty(data["image"])}


def audit_slalom(data):
    return {**audit(data, ("detect", "turn", "pass", "stop")), **slalom(data["measures"])}


def audit_sprint(data):
    return {**audit(data, ("ready", "start", "finish", "stop")), **timing(data["video"])}


def audit_embodied(data):
    return {**audit(data, ("observe", "act", "verification", "fault_test", "stop")),
            "fault_response": embodied(data["fault"])["next"]}


def scrimmage(data):
    runs = data["runs"]
    baseline = [row["score"] for row in runs if row["variant"] == "baseline"]
    changed = [row["score"] for row in runs if row["variant"] == "changed"]
    return {"baseline_count": len(baseline), "variant_count": len(changed),
            "baseline_mean": round(sum(baseline) / len(baseline), 3) if baseline else None,
            "has_required_runs": len(baseline) >= 3 and len(changed) >= 1}


ENTRIES = {
    'raicom-scene': route_state,
    'penalty-prepare': penalty,
    'slalom-prepare': slalom,
    'sprint-prepare': timing,
    'embodied-task': embodied,
    'raicom-video': audit_raicom,
    'penalty-video': audit_penalty,
    'slalom-video': audit_slalom,
    'sprint-video': audit_sprint,
    'embodied-video': audit_embodied,
    'rookie-scrimmage': scrimmage,
}

def run(lesson_id, document):
    if not isinstance(document, dict):
        raise ValueError("the fixture must be a JSON object")
    return ENTRIES[lesson_id](document)


def main():
    import argparse
    import json
    from pathlib import Path

    cli = argparse.ArgumentParser(description="Run one robotics teaching laboratory case")
    cli.add_argument("lesson", choices=ENTRIES)
    cli.add_argument("--input", type=Path, help="Use an alternative JSON input instead of the matching fixture")
    options = cli.parse_args()
    fixture = options.input or Path(__file__).with_name("fixtures") / (options.lesson + ".json")
    result = run(options.lesson, json.loads(fixture.read_text(encoding="utf-8")))
    print(json.dumps(result, ensure_ascii=True, sort_keys=True, indent=2))


if __name__ == "__main__":
    main()
