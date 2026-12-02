"""Run public examples against a reviewed local Python file written by the learner."""

import argparse
from contextlib import redirect_stdout
from io import StringIO
import json
from math import isfinite
from pathlib import Path
from runpy import run_path


ROOT = Path(__file__).resolve().parent
ABSOLUTE_TOLERANCE = 1e-8
MESSAGES = {
    "unfinished": "Write the function body in your copy of exercises/travel.py.",
    "missing_return": "Check that the body uses return to send a number back.",
    "printed_only": "The console showed a value, but the call returned None. Use return.",
    "not_a_number": "Return a finite int or float, rather than text or True/False.",
    "invalid_value": "Return a finite numeric value.",
    "wrong_value": "Check both inputs, keep the sign, and avoid rounding the result early.",
    "invocation_error": "Check the two parameters and the line raising the reported error.",
}


def check_case(function, case):
    result = dict(case)
    printed = StringIO()
    try:
        with redirect_stdout(printed):
            value = function(case["speed"], case["duration"])
    except NotImplementedError:
        status = "unfinished"
    except (Exception, SystemExit) as error:
        status = "invocation_error"
        result["error"] = type(error).__name__
    else:
        if value is None:
            status = "printed_only" if printed.getvalue().strip() else "missing_return"
        elif type(value) not in (float, int):
            status = "not_a_number"
        elif (type(value) is float and not isfinite(value)) or abs(value) > 1e100:
            status = "invalid_value"
        else:
            result["returned_m"] = value
            status = "passed" if abs(value - case["expected_m"]) < ABSOLUTE_TOLERANCE else "wrong_value"
    result["status"] = status
    if status in MESSAGES:
        result["hint"] = MESSAGES[status]
    return result


def check_file(source):
    report = {"scope": "local_public_examples", "source": source.name, "checks": []}
    if not source.is_file() or source.suffix.lower() != ".py":
        return {**report, "status": "file_not_found", "hint": "Select your saved .py file."}
    try:
        with redirect_stdout(StringIO()):
            scope = run_path(str(source))
    except (Exception, SystemExit) as error:
        return {**report, "status": "load_error", "error": type(error).__name__,
                "line": getattr(error, "lineno", None),
                "hint": "Check syntax, indentation and any instructions outside the function."}
    function = scope.get("travel")
    if not callable(function):
        return {**report, "status": "missing_function", "hint": "Define a callable travel(speed, duration)."}
    cases = json.loads((ROOT / "fixtures/travel-public.json").read_text(encoding="utf-8"))
    report["checks"] = [check_case(function, case) for case in cases]
    report["passed_count"] = sum(item["status"] == "passed" for item in report["checks"])
    report["status"] = "passed" if report["passed_count"] == len(cases) else "review"
    return report


def main():
    parser = argparse.ArgumentParser(description="Run public examples against your own saved Python file.")
    parser.add_argument("source", type=Path, help="for example: exercises/travel.py")
    args = parser.parse_args()
    report = check_file(args.source)
    print(json.dumps(report, indent=2, allow_nan=False))
    return 0 if report["status"] == "passed" else 1


if __name__ == "__main__":
    raise SystemExit(main())
