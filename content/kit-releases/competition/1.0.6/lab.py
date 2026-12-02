"""Run the ROSMan RAICOM fixture analyses and raw timing exercise."""
import argparse
import hashlib
import json
from pathlib import Path

from scene import audit, route_state, track
from timing import load_rows, summarize

FIXTURES = Path(__file__).resolve().parent / "fixtures"


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def samples():
    directory = FIXTURES / "vision"
    data = load(directory / "observations.json")
    for name, record in data.items():
        image = directory / "frames" / (name + ".png")
        if hashlib.sha256(image.read_bytes()).hexdigest() != record["sha256"]:
            raise ValueError(f"Image integrity check failed for {name}")
    return data


def run(lesson, case=None):
    if lesson == "raicom-scene":
        if case is not None and "visible" in case:
            return route_state(case)
        observations = samples()
        if case is not None:
            return track(case, observations)
        return {"trace": track(load(FIXTURES / "lost-target.json"), observations),
                "red_outside_roi": observations["red-border"]["red"]["center_px"],
                "blue_outside_roi": observations["blue-border"]["blue"]["center_px"],
                "archived_action_timing": summarize(load_rows(FIXTURES / "action-timing.csv"))}
    if lesson == "raicom-video":
        observations = samples()
        if case is not None:
            return audit(case, observations)
        return {"normal": audit(load(FIXTURES / "course-normal.json"), observations),
                "fault": audit(load(FIXTURES / "course-fault.json"), observations)}
    raise ValueError("Unknown lesson")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=("raicom-scene", "raicom-video"))
    parser.add_argument("--input", type=Path)
    args = parser.parse_args()
    try:
        case = load(args.input) if args.input is not None else None
        if args.input is not None and not isinstance(case, dict):
            raise ValueError("Input must be an object")
        print(json.dumps(run(args.lesson, case), ensure_ascii=False, sort_keys=True))
    except (OSError, KeyError, ValueError) as error:
        parser.exit(2, f"Cannot replay scene: {error}\n")


if __name__ == "__main__":
    main()
