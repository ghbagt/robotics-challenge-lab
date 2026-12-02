"""Evaluate public inverse-letterbox cases without supplying their implementation."""
import json
from pathlib import Path

from qualify import project


def examples(base):
    yield "known-marker", base, [28, 36, 47, 57]
    unit = {"source_wh": [100, 80], "scale_xy": [0.75, 0.5], "padding_xy": [2, 20]}
    for name, box, expect in (
        ("full", [-10, -10, 100, 100], [0, 0, 100, 80]),
        ("partial", [0, 25, 20, 49], [0, 10, 24, 58]),
        ("padding-only", [12, 3, 50, 19], None),
        ("reversed", [55, 30, 32, 38], None),
        ("scales-differ", [17, 25, 32, 30], [20, 10, 40, 20]),
        ("zero-width-after-clip", [-8, 30, 1, 40], None),
    ):
        yield name, {**unit, "box_xyxy": box}, expect


def main():
    base = Path(__file__).resolve().parents[1] / "fixtures" / "exercise.json"
    failures = []
    try:
        for name, values, expected in examples(json.loads(base.read_text(encoding="utf-8"))):
            actual = project(values)
            if actual != {"xyxy": expected}:
                failures.append({"case": name, "expected": {"xyxy": expected}, "actual": actual})
    except NotImplementedError as error:
        print(error)
        return 2
    print(json.dumps({"failures": failures}, sort_keys=True))
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
