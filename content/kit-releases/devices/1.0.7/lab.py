"""Evaluate a hexapod stance example using desk fixtures."""
import argparse
import json
from math import isfinite
from pathlib import Path

LEGS = set(range(1, 7))


def number(value):
    return type(value) is int or (type(value) is float and isfinite(value))


def tripod(phase):
    return (isinstance(phase, list) and len(phase) == 3
            and all(type(leg) is int and leg in LEGS for leg in phase)
            and len(set(phase)) == 3)


def gait(data):
    """Return support validity, 1-based out-of-bounds steps and fixture readiness."""
    if not isinstance(data, dict):
        raise ValueError("input must be a JSON object")
    phases = data.get("support_phases")
    workspace = data.get("workspace_mm")
    targets = data.get("targets_mm")
    if not isinstance(phases, list):
        raise ValueError("support_phases must be a list of phase lists")
    if not number(workspace) or workspace <= 0:
        raise ValueError("workspace_mm must be positive and finite")
    if not isinstance(targets, list) or not targets or not all(map(number, targets)):
        raise ValueError("targets_mm must be a nonempty list of finite numbers")

    alternating = (len(phases) == 2 and all(map(tripod, phases))
                   and set(phases[0]).union(phases[1]) == LEGS)
    outside = [step for step, coordinate in enumerate(targets, start=1) if abs(coordinate) > workspace]
    return {"alternating_support": alternating, "out_of_bounds_steps": outside,
            "ready": alternating and not outside}


def main():
    cli = argparse.ArgumentParser(description="Check a hexapod tripod gait fixture")
    cli.add_argument("lesson", choices=("sixleg-walk",))
    cli.add_argument("--input", type=Path)
    args = cli.parse_args()
    fixture = args.input or Path(__file__).with_name("fixtures") / (args.lesson + ".json")
    try:
        result = gait(json.loads(fixture.read_text(encoding="utf-8-sig")))
    except (OSError, ValueError) as error:
        cli.error(str(error))
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
