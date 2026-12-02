"""Check a learner's independent rule with measured and boundary inputs."""
import json
from pathlib import Path

from qualify import qualify


def cases(base):
    yield "measured_pair", base, True, "stable"
    for delay, accepted, reason in ((300, True, "stable"), (301, False, "stale"), (0, False, "stale")):
        yield f"delay_{delay}", {**base, "later_ms": base["earlier_ms"] + delay}, accepted, reason
    for x, accepted, reason in ((129, True, "stable"), (130, False, "unstable")):
        yield f"distance_{x - 80}", {**base, "later_center": [x, 92]}, accepted, reason
    yield "missing", {**base, "later_center": None}, False, "missing"


def main():
    source = Path(__file__).resolve().parents[1] / "fixtures" / "starter-input.json"
    base = json.loads(source.read_text(encoding="utf-8"))
    failures = []
    try:
        for name, case, accepted, reason in cases(base):
            actual = qualify(case)
            expected = {"ready": accepted, "reason": reason}
            if not isinstance(actual, dict) or type(actual.get("ready")) is not bool or actual != expected:
                failures.append({"case": name, "expected": expected, "actual": actual})
    except NotImplementedError as error:
        print(error)
        return 2
    print(json.dumps({"failures": failures}, ensure_ascii=False))
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
