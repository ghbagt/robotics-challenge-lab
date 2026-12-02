"""Run the embodied offline lessons or load an independent replay exercise."""
import argparse
import hashlib
import json
from pathlib import Path

from replay import evaluate

ROOT = Path(__file__).resolve().parent / "fixtures"


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def observations():
    values = read(ROOT / "vision" / "observations.json")
    for sample, item in values.items():
        frame = ROOT / "vision" / "frames" / (sample + ".png")
        if hashlib.sha256(frame.read_bytes()).hexdigest() != item["sha256"]:
            raise ValueError(f"Packaged image digest differs: {sample}")
    return values


def run(lesson, case=None):
    samples = observations()
    if case is not None:
        return evaluate(case, samples)
    if lesson == "embodied-task":
        return {
            "observations": {key: value["detections"] for key, value in samples.items()},
            "ambiguous": {key: value["ambiguous"] for key, value in samples.items() if value["ambiguous"]},
            "spiderpi": evaluate(read(ROOT / "spiderpi-success.json"), samples),
        }
    if lesson == "embodied-video":
        return {
            "rospider": evaluate(read(ROOT / "rospider-success.json"), samples),
            "failure": evaluate(read(ROOT / "rospider-timeout.json"), samples),
        }
    raise ValueError("Unknown lesson")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=("embodied-task", "embodied-video"))
    parser.add_argument("--input", type=Path)
    args = parser.parse_args()
    try:
        data = read(args.input) if args.input is not None else None
        if args.input is not None and not isinstance(data, dict):
            raise ValueError("Input must be a replay object")
        print(json.dumps(run(args.lesson, data), ensure_ascii=False, sort_keys=True))
    except (KeyError, OSError, ValueError) as error:
        parser.exit(2, f"Cannot replay these events: {error}\n")


if __name__ == "__main__":
    main()
