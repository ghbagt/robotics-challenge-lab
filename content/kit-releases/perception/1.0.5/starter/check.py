"""Check the student's own quality decision against public examples."""
from copy import deepcopy
import json
from pathlib import Path

from qualify import qualify


def public_cases(base):
    for age, status in ((0, "ready"), (249, "ready"), (250, "stale"), (-1, "stale")):
        yield f"age_{age}", {**deepcopy(base), "age_ms": age}, status
    for element, status in (("ball", "missing"), ("line", "glare"), ("line", "ambiguous")):
        test = deepcopy(base)
        test[element]["status"] = status
        yield element + "_" + status, test, element + "_weak"
    test = deepcopy(base)
    test["age_ms"] = 250
    test["ball"]["status"] = "missing"
    yield "stale_precedence", test, "stale"


def main():
    exercise = Path(__file__).resolve().parents[1] / "fixtures" / "exercise.json"
    base = json.loads(exercise.read_text(encoding="utf-8"))
    faults = []
    try:
        for name, data, reason in public_cases(base):
            expected = {"ready": reason == "ready", "reason": reason}
            value = qualify(data)
            if not isinstance(value, dict) or type(value.get("ready")) is not bool or value != expected:
                faults.append({"case": name, "expected": expected, "actual": value})
    except NotImplementedError as error:
        print(error)
        return 2
    print(json.dumps({"failures": faults}, sort_keys=True))
    return 1 if faults else 0


if __name__ == "__main__":
    raise SystemExit(main())
