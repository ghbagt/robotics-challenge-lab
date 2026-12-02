"""Check a student's independent observation rule against public cases."""
from copy import deepcopy
import json
from pathlib import Path

from qualify import qualify


def cases(base):
    yield "baseline", deepcopy(base), True, "fresh_target"
    for age, accepted, reason in ((-1, False, "bad_age"), (250, True, "fresh_target"), (251, False, "bad_age")):
        case = deepcopy(base)
        case["request_ms"] = case["capture_ms"] + age
        yield f"age-{age}", case, accepted, reason
    case = deepcopy(base)
    case["observation"]["ambiguous"].append(case["target_color"])
    yield "ambiguity", case, False, "ambiguous"
    case = deepcopy(base)
    case["target_shape"] = "circle"
    yield "wrong-shape", case, False, "target_missing"
    for threshold, accepted, reason in ((968, True, "fresh_target"), (969, False, "too_small")):
        case = deepcopy(base)
        case["min_area_px"] = threshold
        yield f"area-{threshold}", case, accepted, reason


def main():
    path = Path(__file__).resolve().parents[1] / "fixtures" / "exercise.json"
    base = json.loads(path.read_text(encoding="utf-8"))
    failures = []
    for name, case, accepted, reason in cases(base):
        expected = {"accept": accepted, "reason": reason}
        try:
            output = qualify(case)
        except NotImplementedError as error:
            print(error)
            return 2
        if not isinstance(output, dict) or type(output.get("accept")) is not bool or output != expected:
            failures.append({"case": name, "expected": expected, "output": output})
    print(json.dumps({"failures": failures}, ensure_ascii=False))
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
