"""Evaluate one Mini Pi+ watchdog fixture without importing ROS."""
import argparse
from decimal import Decimal
import json
import math
from pathlib import Path


def finite_number(value, name):
    if type(value) not in (int, float) or (isinstance(value, float) and not math.isfinite(value)):
        raise ValueError(f"{name} must be a finite number")
    return value


def watchdog(data):
    now = finite_number(data["now_s"], "now_s")
    previous = finite_number(data["last_update_s"], "last_update_s")
    duration = finite_number(data["timeout_s"], "timeout_s")
    if previous < 0 or now < previous or duration <= 0:
        raise ValueError("require 0 <= last_update_s <= now_s and timeout_s > 0")
    requested = data["requested"]
    linear = finite_number(requested["linear_x"], "linear_x")
    angular = finite_number(requested["angular_z"], "angular_z")
    # The exercise compares decimal seconds from text fixtures, including an exact deadline.
    stale = Decimal(str(now)) - Decimal(str(previous)) >= Decimal(str(duration))
    return {"linear_x": 0 if stale else linear, "angular_z": 0 if stale else angular, "stale": stale}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=["minipi-motion"])
    parser.add_argument("--input", type=Path, default=Path(__file__).parent / "fixtures/minipi-motion.json")
    args = parser.parse_args()
    try:
        data = json.loads(args.input.read_text(encoding="utf-8-sig"))
        print(json.dumps(watchdog(data), indent=2, allow_nan=False))
    except (KeyError, OSError, TypeError, ValueError) as error:
        parser.exit(2, f"Input error: {error}\n")


if __name__ == "__main__":
    main()
