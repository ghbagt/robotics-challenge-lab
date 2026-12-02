"""Check teaching joint-angle frames on a regular computer."""
import argparse
import json
from math import isfinite
from pathlib import Path


def finite_number(value):
    return type(value) is int or (type(value) is float and isfinite(value))


def poses(document):
    if not isinstance(document, dict):
        raise ValueError("input must be a JSON object")
    frames = document.get("frames")
    limits = document.get("limits")
    if not isinstance(frames, list) or not all(isinstance(frame, dict) and frame for frame in frames):
        raise ValueError("frames must be a list of nonempty joint objects")
    if not isinstance(limits, dict):
        raise ValueError("limits must map each joint to a lower and upper bound")
    for joint, bounds in limits.items():
        if (not isinstance(bounds, list) or len(bounds) != 2 or not all(map(finite_number, bounds))
                or bounds[0] > bounds[1]):
            raise ValueError("invalid limits for " + joint)

    unsafe = []
    for index, frame in enumerate(frames, 1):
        for joint, angle in frame.items():
            bounds = limits.get(joint)
            if not bounds or not finite_number(angle) or not bounds[0] <= angle <= bounds[1]:
                unsafe.append({"frame": index, "joint": joint})
    return {"ready": bool(frames) and not unsafe, "unsafe": unsafe}


def main():
    cli = argparse.ArgumentParser(description="Check course ROSMan angle fixtures")
    cli.add_argument("lesson", choices=("rosman-actions",))
    cli.add_argument("--input", type=Path)
    args = cli.parse_args()
    path = args.input or Path(__file__).with_name("fixtures") / (args.lesson + ".json")
    try:
        result = poses(json.loads(path.read_text(encoding="utf-8-sig")))
    except (OSError, ValueError) as error:
        cli.error(str(error))
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
