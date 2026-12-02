"""Desk checks before field work. This program does not drive any robot."""
from re import fullmatch


def checks(data):
    failures = [name for name in data["required"] if data["observed"].get(name) is not True]
    return {"ready": not failures, "failed_checks": failures}


def device_control(data):
    controls = {"pose_replay": "teaching", "shared_intent": "collaborative",
                "sensor_policy": "closed_loop"}
    mechanisms = {"servo": "position", "motor": "speed_or_torque"}
    return {"primary_output": mechanisms[data["drive"]], "control_style": controls[data["logic"]]}


def image(data):
    supplied = data["sha256"].lower()
    known = data["reference"].lower()
    digest_matches = bool(fullmatch(r"[0-9a-f]{64}", supplied)) and supplied == known
    target_ok = data["target_asset"] == data["approved_target"]
    return {"checksum_ok": digest_matches, "target_ok": target_ok, "ready": digest_matches and target_ok}


def poses(data):
    unsafe = []
    for number, frame in enumerate(data["frames"], start=1):
        for joint, angle in frame.items():
            limits = data["limits"].get(joint)
            if not limits or not limits[0] <= angle <= limits[1]:
                unsafe.append({"frame": number, "joint": joint})
    return {"ready": bool(data["frames"]) and not unsafe, "unsafe": unsafe}


def threshold_trial(data):
    baseline = data["baseline"]
    variant = data["variant"]
    settings = set(baseline["settings"]) | set(variant["settings"])
    changed = sorted(item for item in settings if baseline["settings"].get(item) != variant["settings"].get(item))
    return {"changed": changed, "controlled": len(changed) == 1,
            "detected_delta": variant["detections"] - baseline["detections"]}


def gait(data):
    groups = [set(phase) for phase in data["support_phases"]]
    expected = set(range(1, 7))
    valid = len(groups) == 2 and all(len(phase) == 3 for phase in groups) and groups[0].isdisjoint(groups[1])
    valid = valid and groups[0] | groups[1] == expected
    over = [index for index, span in enumerate(data["targets_mm"], start=1)
            if abs(span) > data["workspace_mm"]]
    return {"alternating_support": bool(valid), "out_of_bounds_steps": over,
            "ready": bool(valid) and not over}


def watchdog(data):
    silent = data["now_s"] - data["last_update_s"]
    if silent < 0 or data["timeout_s"] <= 0:
        raise ValueError("timestamps and watchdog deadline are inconsistent")
    timed_out = silent >= data["timeout_s"]
    return {"linear_x": 0 if timed_out else data["requested"]["linear_x"],
            "angular_z": 0 if timed_out else data["requested"]["angular_z"],
            "stale": timed_out}


def verify_video(data):
    events = [item["event"] for item in sorted(data["timeline"], key=lambda item: item["time_s"])]
    required = ["preflight", "start", "move", "stop", "cleanup"]
    index = 0
    for event in events:
        if index < len(required) and event == required[index]:
            index += 1
    return {"sequence_ok": index == len(required), "missing_in_order": required[index:],
            "environment_recorded": bool(data.get("asset_id") and data.get("firmware"))}


def compare_runs(data):
    outcomes = [verify_video(record) for record in data["runs"]]
    distances = [item["distance_cm"] for item in data["runs"]]
    return {"complete_runs": sum(item["sequence_ok"] and item["environment_recorded"] for item in outcomes),
            "range_cm": max(distances) - min(distances) if distances else None}


ENTRIES = {
    'safety': checks,
    'device-motion': device_control,
    'image-setup': image,
    'rosman-actions': poses,
    'tonypi-actions': threshold_trial,
    'sixleg-walk': gait,
    'minipi-motion': watchdog,
    'hardware-video': verify_video,
    'rookie-physical': compare_runs,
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
