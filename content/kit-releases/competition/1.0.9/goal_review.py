"""Compare alignment evidence with original classroom goal-view annotations."""
import argparse
import json
from pathlib import Path
import sys

from lab import FIXTURES, audit_trace


def load(path):
    value = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(value, dict):
        raise ValueError("Expected an object")
    return value


def integer(value, minimum, maximum):
    if type(value) is not int or not minimum <= value <= maximum:
        raise ValueError("Expected an integer in the fixture range")
    return value


def shape(document):
    if document.get("scope") != "classroom_goal_projection":
        raise ValueError("Use the labelled classroom projection only")
    geometry = document["geometry"]
    width = integer(geometry["width_px"], 1, 4096)
    height = integer(geometry["height_px"], 1, 4096)
    line = integer(geometry["line_px"], 0, width - 1)
    top, bottom = (integer(value, 0, height - 1) for value in geometry["mouth_y_px"])
    margin = integer(geometry["margin_px"], 0, 100)
    if top + margin >= bottom - margin or line + margin >= width:
        raise ValueError("Margin leaves no observable mouth or goal area")
    return width, height, line, top, bottom, margin


def frame_status(frame, dimensions):
    if frame["view"] == "control":
        return "control_view_only"
    if frame["view"] != "independent_fixed":
        raise ValueError("Identify the observation view")
    visible = frame["reference_visible"]
    if type(visible) is not bool:
        raise ValueError("Mark whether the reference is visible")
    bounds = frame["ball_xyxy"]
    if bounds is None:
        return "ball_unobserved" if visible else "view_occluded"
    width, height, line, top, bottom, margin = dimensions
    x_near, y_top, x_far, y_bottom = (
        integer(value, 0, limit - 1) for value, limit in zip(bounds, (width, height, width, height), strict=True)
    )
    if x_near >= x_far or y_top >= y_bottom:
        raise ValueError("Use a nonempty bounding box")
    if not visible:
        return "line_unobserved"
    if x_far < line - margin:
        return "before_line"
    if x_near <= line + margin:
        return "partial_or_boundary_uncertain"
    if y_top <= top + margin or y_bottom >= bottom - margin:
        return "opening_not_confirmed"
    return "clear_beyond"


def review(detections, approach, external):
    alignment = audit_trace(detections, approach)
    dimensions = shape(external)
    max_gap = integer(external["continuity_gap_ms"], 1, 500)
    frames = external["frames"]
    if not isinstance(frames, list) or not 1 <= len(frames) <= 500:
        raise ValueError("Use 1 to 500 labelled observations")
    contact = alignment["contact_mark_ms"]
    stop = alignment["stop_mark_ms"]
    previous_frame, previous_time = -1, -1
    observations = []
    consecutive = []
    corroborated = []
    for frame in frames:
        index = integer(frame["frame"], 0, 10_000)
        at = integer(frame["time_ms"], 0, 3_600_000)
        if index <= previous_frame or at <= previous_time:
            raise ValueError("Identifier and source times must increase")
        previous_frame, previous_time = index, at
        status = frame_status(frame, dimensions)
        if contact is None or stop is None or not contact < at < stop:
            status = "outside_contact_to_stop"
        if status == "clear_beyond":
            if consecutive and (at - consecutive[-1]["time_ms"] > max_gap or index != consecutive[-1]["frame"] + 1):
                consecutive.clear()
            consecutive.append({"frame": index, "time_ms": at})
            if len(consecutive) >= 2 and not corroborated:
                corroborated = consecutive[:2]
        else:
            consecutive.clear()
        observations.append({"frame": index, "time_ms": at, "status": status})
    return {
        "scope": external["scope"], "case": external["case"], "alignment_sequence_ok": alignment["record_review_ok"],
        "contact_mark_ms": contact, "stop_mark_ms": stop,
        "independent_observation": "beyond_goal_line_observed" if corroborated else "result_not_established",
        "corroborating_frames": corroborated, "observations": observations,
        "field_decision": "requires_original_video_and_current_rules",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--case", type=Path, default=FIXTURES / "goal-clear.json")
    parser.add_argument("--approach", type=Path, default=FIXTURES / "lineup-trace.json")
    args = parser.parse_args()
    try:
        values = review(load(FIXTURES / "vision" / "detections.json"), load(args.approach), load(args.case))
        print(json.dumps(values, ensure_ascii=False, indent=2))
    except (KeyError, OSError, TypeError, ValueError) as error:
        parser.exit(2, f"Cannot review the course observations: {error}\n")


if __name__ == "__main__":
    main()
