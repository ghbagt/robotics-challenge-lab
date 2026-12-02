"""Read annotations and position samples. This module does not control equipment."""
import argparse
import json
from math import isclose, isfinite
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent
FIXTURES = ROOT / "fixtures"
CONTEXT_FIELDS = ("model", "asset_id", "firmware", "os", "ros", "controller", "station",
                  "setup", "reference", "unit")
MODELS = ("ROSMan", "TonyPi Pro", "SpiderPi", "ROSpider", "Mini Pi+")
VIDEO_NAME = re.compile(r"[^<>:\"/\\|?*\x00-\x1f]{1,160}\.(?:mp4|mov|webm)", re.IGNORECASE)


def load(path):
    parsed = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(parsed, dict):
        raise ValueError("Expected a JSON object")
    return parsed


def filled(row, fields):
    if not isinstance(row, dict):
        raise ValueError("Expected a record with named fields")
    result = {}
    for key in fields:
        value = row.get(key)
        if not isinstance(value, str) or not value.strip():
            raise ValueError("Fill in " + key)
        result[key] = value.strip()
    return result


def time_ms(value):
    if type(value) is not int or not 0 <= value <= 86_400_000:
        raise ValueError("Use integer milliseconds in the original video timeline")
    return value


def number(value):
    if type(value) not in (int, float) or not isfinite(value):
        raise ValueError("Enter a finite measured number")
    return value


def rules(row):
    sampling = {
        "max_gap_ms": time_ms(row["max_gap_ms"]),
        "rest_window_ms": time_ms(row["rest_window_ms"]),
        "tolerance": number(row["tolerance"]),
        "minimum_movement": number(row["minimum_movement"]),
    }
    if not 0 < sampling["max_gap_ms"] <= sampling["rest_window_ms"]:
        raise ValueError("The allowed frame gap must not exceed the documented rest window")
    if not 0 <= sampling["tolerance"] < sampling["minimum_movement"]:
        raise ValueError("The movement criterion must exceed the measurement tolerance")
    return sampling


def samples_in_order(items, first, last):
    if not isinstance(items, list) or not 2 <= len(items) <= 2000:
        raise ValueError("Provide 2 to 2000 sample frames")
    points = []
    previous_time = first - 1
    previous_frame = -1
    for point in items:
        frame = point.get("frame")
        at = time_ms(point.get("time_ms"))
        value = point.get("value")
        if not previous_time < at <= last or type(frame) is not int or frame <= previous_frame:
            raise ValueError("Use distinct frames and increasing times within the trial")
        points.append((at, None if value is None else number(value)))
        previous_time, previous_frame = at, frame
    return points


def final_stationary_window(points, stop, cleanup, sampling):
    after_stop = [(at, value) for at, value in points if at >= stop]
    if not after_stop or cleanup - after_stop[-1][0] > sampling["max_gap_ms"] or after_stop[-1][1] is None:
        return []
    latest_time, latest_value = after_stop[-1]
    minimum = maximum = latest_value
    trailing = [(latest_time, latest_value)]
    for at, value in reversed(after_stop[:-1]):
        if value is None or trailing[-1][0] - at > sampling["max_gap_ms"]:
            break
        lower, upper = min(minimum, value), max(maximum, value)
        span = upper - lower
        tolerance = sampling["tolerance"]
        if span > tolerance and not isclose(span, tolerance, abs_tol=1e-9):
            break
        trailing.append((at, value))
        minimum, maximum = lower, upper
    if latest_time - trailing[-1][0] < sampling["rest_window_ms"]:
        return []
    return list(reversed(trailing))


def run_summary(run, scope):
    name = filled(run, ("id",))["id"]
    context = filled(run.get("context"), CONTEXT_FIELDS)
    if context["model"] not in MODELS or context["unit"] not in ("cm", "deg"):
        raise ValueError("Use a supported model and cm or deg")
    sampling = rules(run["thresholds"])
    marks = run["marks"]
    precheck, command, stop, cleanup = (time_ms(marks[key]) for key in
                                         ("preflight_ms", "movement_request_ms", "stop_request_ms", "cleanup_ms"))
    ack = marks.get("control_ack_ms")
    if not precheck < command < stop < cleanup or (ack is not None and not stop <= time_ms(ack) <= cleanup):
        raise ValueError("Evidence events must follow the annotated workflow")
    video = run.get("video_name")
    if scope == "station_video_annotation" and (not isinstance(video, str) or not VIDEO_NAME.fullmatch(video)):
        raise ValueError("Identify the video original with a basename")
    points = samples_in_order(run.get("samples"), precheck, cleanup)
    before = [point for point in points if point[0] < command]
    baseline = before[-1] if before and command - before[-1][0] <= sampling["max_gap_ms"] and before[-1][1] is not None else None
    window = final_stationary_window(points, stop, cleanup, sampling)
    displacement = round(window[-1][1] - baseline[1], 6) if window and baseline else None
    issues = []
    if not baseline:
        issues.append("baseline_unobserved")
    if not window:
        issues.append("final_rest_unconfirmed")
    if displacement is not None and abs(displacement) < sampling["minimum_movement"]:
        issues.append("motion_under_measurement_threshold")
    earliest_confirmation = next((at for at, _ in window if at - window[0][0] >= sampling["rest_window_ms"]), None)
    return {
        "id": name, "context": context, "thresholds": sampling, "video_name": video,
        "preflight_ms": precheck, "cleanup_ms": cleanup, "stop_request_ms": stop,
        "control_ack_ms": ack, "rest_from_ms": window[0][0] if window else None,
        "rest_confirmed_ms": earliest_confirmation, "displacement": displacement,
        "issues": issues, "complete": not issues,
    }


def compare(record):
    scope = record.get("scope")
    if scope not in ("classroom_annotation", "station_video_annotation"):
        raise ValueError("Choose classroom annotation or station video annotation")
    runs = record.get("runs")
    if not isinstance(runs, list) or len(runs) != 2:
        raise ValueError("This lesson compares exactly two attempts")
    first, second = [run_summary(run, scope) for run in runs]
    if first["id"] == second["id"]:
        raise ValueError("Use distinct trial IDs")
    if scope == "station_video_annotation" and first["video_name"].casefold() == second["video_name"].casefold():
        earlier, later = sorted((first, second), key=lambda row: row["preflight_ms"])
        if later["preflight_ms"] <= earlier["cleanup_ms"]:
            raise ValueError("The same original cannot supply overlapping segments")
    issues = []
    if not first["complete"] or not second["complete"]:
        issues.append("incomplete_attempt")
    if first["context"] != second["context"] or first["thresholds"] != second["thresholds"]:
        issues.append("conditions_differ")
    return {
        "scope": scope, "complete_runs": sum(run["complete"] for run in (first, second)),
        "comparable": not issues, "comparison_issues": issues,
        "range": round(abs(first["displacement"] - second["displacement"]), 6) if not issues else None,
        "unit": first["context"]["unit"] if not issues else None, "runs": [first, second],
    }


def historical_excerpt(path):
    source = load(path)
    if source.get("scope") != "historical_command_log_excerpt":
        raise ValueError("Expected a labelled historical command log")
    tag = next((item for item in source["events"] if item.get("event") == "final_stand_done"), None)
    return {
        "scope": source["scope"], "archive_date": source["archive_date"], "source_projection_sha256": source["source_projection_sha256"],
        "stand_report_ms": tag["time_ms"] if tag else None, "stop_request_ms": None, "control_ack_ms": None,
        "rest_confirmed_ms": None, "comparable": False, "issues": ["independent_observation_missing"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    choice = parser.add_mutually_exclusive_group()
    choice.add_argument("--input", type=Path)
    choice.add_argument("--history", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    try:
        result = historical_excerpt(args.history) if args.history else compare(load(args.input or FIXTURES / "rookie-physical.json"))
        output = json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2) + "\n"
        if args.output:
            with args.output.open("x", encoding="utf-8") as file:
                file.write(output)
        else:
            sys.stdout.write(output)
    except (AttributeError, KeyError, ValueError, TypeError, OSError, OverflowError) as error:
        parser.exit(2, f"Cannot read the observation record: {error}\n")


if __name__ == "__main__":
    main()
