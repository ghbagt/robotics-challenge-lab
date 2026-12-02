"""Replay point-ball observations or audit a local annotated event trace."""

import argparse
import json
from math import isfinite
from pathlib import Path


FIXTURES = Path(__file__).parent / "fixtures"
BALL_X = (200, 220)
BALL_Y = (158, 225)
BALL_AREA = 500
GOAL_X = (130, 158)
GOAL_WINDOW = 4
GOAL_SPREAD = 8
BALL_REQUIRED_FRAMES = 3
FRESH_FRAME_MS = 250


def finite(value, label, low, high):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not low <= value <= high or not isfinite(value):
        raise ValueError(f"Invalid {label}")
    return value


def checked_detections(report):
    if not isinstance(report, dict) or not isinstance(report.get("cases"), dict):
        raise ValueError("Expected an object with the named detections in cases")
    if (report.get("width_px"), report.get("height_px")) != (320, 240):
        raise ValueError("The teaching calibration uses a 320 × 240 frame")
    if not report["cases"]:
        raise ValueError("The detection record is empty")
    for key, case in report["cases"].items():
        if not isinstance(case, dict) or case.get("kind") not in {"ball", "goal"} or "detection" not in case:
            raise ValueError(f"Invalid case {key}")
        point = case["detection"]
        if point is None:
            continue
        if not isinstance(point, dict):
            raise ValueError(f"Invalid observation for {key}")
        finite(point.get("x"), f"x in {key}", 0, 319)
        finite(point.get("y"), f"y in {key}", 0, 239)
        finite(point.get("area"), f"area in {key}", 0, 320 * 240)
    return report["cases"]


def side(x, target):
    return "left" if x < target[0] else "right" if x > target[1] else "in_window"


def ball_ready(point):
    return (point is not None and side(point["x"], BALL_X) == "in_window"
            and BALL_Y[0] <= point["y"] <= BALL_Y[1] and point["area"] >= BALL_AREA)


def inspect_observations(report):
    cases = checked_detections(report)
    result = {}
    for key, case in cases.items():
        point = case["detection"]
        target = BALL_X if case["kind"] == "ball" else GOAL_X
        if point is None:
            result[key] = {"kind": case["kind"], "status": "missing", "x_px": None, "offset_px": None}
        else:
            result[key] = {"kind": case["kind"], "status": side(point["x"], target), "x_px": point["x"],
                           "offset_px": round(point["x"] - sum(target) / 2, 2)}
        if case["kind"] == "ball":
            result[key]["ready_frame"] = ball_ready(point)
    return {"source": report.get("source", "learner_observations"), "observations": result}


def audit_trace(report, routine):
    cases = checked_detections(report)
    if not isinstance(routine, dict) or not isinstance(routine.get("events"), list) or not routine["events"]:
        raise ValueError("The audit input needs a nonempty event list")
    previous_t = -1
    ball_frames = 0
    ball_streak = 0
    goal_positions = []
    goal_entered = False
    latest_goal_t = None
    contact_t = None
    stop_t = None
    limits_met = False
    issues = []
    seen_frames = set()
    for item in routine["events"]:
        if not isinstance(item, dict):
            raise ValueError("Expected objects in the event list")
        timestamp = finite(item.get("time_ms"), "event time_ms", 0, 3_600_000)
        if timestamp <= previous_t:
            raise ValueError("Event timestamps must be increasing")
        elapsed = timestamp - previous_t
        previous_t = timestamp
        phase = item.get("event")
        if stop_t is not None:
            issues.append("event_after_stop")
            break
        if phase == "frame":
            frame = item.get("case")
            case = cases.get(frame)
            if case is None:
                raise ValueError("Frame event references an unknown observation")
            if frame in seen_frames:
                issues.append("reused_frame")
                if case["kind"] == "ball":
                    ball_streak = 0
                else:
                    goal_positions.clear()
                continue
            seen_frames.add(frame)
            if contact_t is not None:
                issues.append("frame_after_contact")
                continue
            point = case["detection"]
            if case["kind"] == "ball":
                if goal_entered:
                    issues.append("ball_frame_after_goal_phase")
                continuous = elapsed <= FRESH_FRAME_MS
                ball_streak = (ball_streak + 1 if continuous else 1) if ball_ready(point) else 0
                ball_frames = max(ball_frames, ball_streak)
            else:
                goal_entered = True
                if ball_streak < BALL_REQUIRED_FRAMES or (latest_goal_t is None and elapsed > FRESH_FRAME_MS):
                    issues.append("goal_before_fresh_ball_alignment")
                if point is None or side(point["x"], GOAL_X) != "in_window":
                    goal_positions.clear()
                else:
                    if elapsed > FRESH_FRAME_MS:
                        goal_positions.clear()
                    goal_positions = [*goal_positions[-(GOAL_WINDOW - 1):], point["x"]]
                latest_goal_t = timestamp
        elif phase == "contact_mark":
            if contact_t is not None:
                issues.append("repeated_contact_mark")
            contact_t = timestamp
            if len(goal_positions) < GOAL_WINDOW or max(goal_positions) - min(goal_positions) > GOAL_SPREAD:
                issues.append("goal_line_unstable_at_contact")
            elif latest_goal_t is None or timestamp - latest_goal_t > FRESH_FRAME_MS:
                issues.append("goal_line_stale_at_contact")
            elif not issues:
                limits_met = True
        elif phase == "stop_mark":
            stop_t = timestamp
            if contact_t is None:
                issues.append("stop_without_contact_mark")
        else:
            raise ValueError(f"Unknown event {phase}")
    if contact_t is None:
        issues.append("missing_contact_mark")
    if stop_t is None:
        issues.append("missing_stop_mark")
    return {"source": routine.get("source", "learner_trace"), "record_review_ok": limits_met and not issues,
            "ball_alignment_streak": ball_frames, "goal_window_x_px": goal_positions,
            "contact_mark_ms": contact_t, "stop_mark_ms": stop_t, "issues": list(dict.fromkeys(issues)),
            "field_release": "awaiting_on_site_review"}


def run(lesson, detections, trace=None):
    if lesson == "penalty-prepare":
        return inspect_observations(detections)
    if lesson == "penalty-video":
        return audit_trace(detections, trace)
    raise ValueError(f"Unknown lesson {lesson}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=("penalty-prepare", "penalty-video"))
    parser.add_argument("--detections", type=Path, default=FIXTURES / "vision" / "detections.json")
    parser.add_argument("--trace", type=Path, default=FIXTURES / "lineup-trace.json")
    args = parser.parse_args()
    try:
        values = json.loads(args.detections.read_text(encoding="utf-8-sig"))
        trace = json.loads(args.trace.read_text(encoding="utf-8-sig")) if args.lesson == "penalty-video" else None
        result = run(args.lesson, values, trace)
    except (OSError, TypeError, ValueError) as error:
        parser.exit(2, f"Observation audit failed: {error}\n")
    print(json.dumps(result, ensure_ascii=True, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
