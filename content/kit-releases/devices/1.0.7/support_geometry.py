"""Evaluate annotated contacts on a planar classroom footprint. No robot interface."""
import argparse
import json
from math import hypot
from pathlib import Path
import sys

FIXTURES = Path(__file__).resolve().parent / "fixtures"
FEET = {"LF", "LM", "LR", "RF", "RM", "RR"}


def load(path):
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(data, dict):
        raise ValueError("Expected an observation object")
    return data


def point(value):
    if not isinstance(value, list) or len(value) != 2:
        raise ValueError("Expected [x_mm, y_mm]")
    if any(type(component) is not int or abs(component) > 10_000 for component in value):
        raise ValueError("Expected integer coordinates in the teaching scale")
    return tuple(value)


def cross(origin, first, second):
    return ((first[0] - origin[0]) * (second[1] - origin[1])
            - (first[1] - origin[1]) * (second[0] - origin[0]))


def convex_hull(points):
    ordered = sorted(set(points))
    if len(ordered) < 3:
        return ordered

    def chain(source):
        vertices = []
        for item in source:
            while len(vertices) >= 2 and cross(vertices[-2], vertices[-1], item) <= 0:
                vertices.pop()
            vertices.append(item)
        return vertices[:-1]

    return chain(ordered) + chain(reversed(ordered))


def distance_to_segment(first, second, target):
    dx, dy = second[0] - first[0], second[1] - first[1]
    along = ((target[0] - first[0]) * dx + (target[1] - first[1]) * dy) / (dx * dx + dy * dy)
    along = min(1, max(0, along))
    return hypot(target[0] - first[0] - along * dx, target[1] - first[1] - along * dy)


def estimate(geometry, projection, error_mm):
    if len(geometry) < 3:
        return "no_area", None, "insufficient_support"
    edges = list(zip(geometry, geometry[1:] + geometry[:1], strict=True))
    directions = [cross(first, second, projection) for first, second in edges]
    if all(value > 0 for value in directions):
        region = "inside"
    elif all(value >= 0 for value in directions):
        region = "edge"
    else:
        region = "outside"
    distance = min(distance_to_segment(first, second, projection) for first, second in edges)
    signed = distance if region == "inside" else -distance if region == "outside" else 0.0
    confidence = "within_observation_band" if distance <= error_mm else "clear_" + region
    return region, round(signed, 6), confidence


def inspect(document):
    if document.get("scope") != "classroom_planar_support":
        raise ValueError("Only the labelled classroom projection can be analyzed")
    feet = document["feet_mm"]
    if set(feet) != FEET:
        raise ValueError("Provide each teaching foot label LF, LM, LR, RF, RM, RR exactly once")
    locations = {label: point(coordinate) for label, coordinate in feet.items()}
    if len(set(locations.values())) != len(FEET):
        raise ValueError("Each observation marker must occupy a distinct point")
    error_mm = document["observation_error_mm"]
    if type(error_mm) is not int or not 0 <= error_mm <= 100:
        raise ValueError("Use a nonnegative integer measurement uncertainty")
    stages = document["frames"]
    if not isinstance(stages, list) or not 1 <= len(stages) <= 200:
        raise ValueError("Use 1 to 200 observation frames")
    frames = []
    previous = -1
    for frame in stages:
        at = frame["time_ms"]
        if type(at) is not int or not previous < at <= 3_600_000:
            raise ValueError("Use distinct increasing observation times")
        previous = at
        states = frame["contacts"]
        if set(states) != FEET or any(state not in ("contact", "swing", "unknown") for state in states.values()):
            raise ValueError("Mark every leg contact, swing, or unknown")
        projection = point(frame["projection_mm"])
        stance = sorted(label for label, state in states.items() if state == "contact")
        unknown = sorted(label for label, state in states.items() if state == "unknown")
        polygon = convex_hull([locations[label] for label in stance])
        if unknown:
            region, margin, confidence = "undetermined", None, "contact_hidden"
        else:
            region, margin, confidence = estimate(polygon, projection, error_mm)
        frames.append({
            "time_ms": at, "observed_contacts": stance, "unknown_contacts": unknown,
            "projection_mm": list(projection), "observed_hull_mm": [list(vertex) for vertex in polygon],
            "region": region, "signed_distance_mm": margin, "geometry_evidence": confidence,
        })
    return {
        "scope": document["scope"], "case": document["case"], "observation_error_mm": error_mm,
        "frames": frames, "field_decision": "requires_actual_supervised_observation",
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--input", type=Path, default=FIXTURES / "support-baseline.json")
    args = cli.parse_args()
    try:
        result = inspect(load(args.input))
        print(json.dumps(result, indent=2))
    except (KeyError, OSError, TypeError, ValueError) as error:
        cli.exit(2, f"Cannot inspect the teaching observations: {error}\n")


if __name__ == "__main__":
    main()
