"""Read ROSMan ActionGroup rows and compare tick values with declared limits."""
import argparse
from contextlib import closing
from hashlib import sha256
import json
from pathlib import Path
import sqlite3

MAX_ISSUES = 50


def digest(path):
    result = sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(65536), b""):
            result.update(block)
    return result.hexdigest()


def review_rows(rows, limits):
    if limits is not None:
        if not isinstance(limits, dict):
            raise ValueError("limits must be a JSON object keyed by servo number")
        for name, interval in limits.items():
            if (not name.isdecimal() or not isinstance(interval, list) or len(interval) != 2
                    or not all(type(value) is int for value in interval)
                    or not 0 <= interval[0] <= interval[1] <= 1000):
                raise ValueError("invalid servo tick limits for " + name)

    issues = []
    frame_count = 0
    issue_count = 0
    duration_ms = 0
    servo_count = None
    expected_lim = []

    def issue(frame, code, servo=None):
        nonlocal issue_count
        issue_count += 1
        if len(issues) < MAX_ISSUES:
            item = {"frame": frame, "code": code}
            if servo is not None:
                item["servo"] = servo
            issues.append(item)

    for index, row in enumerate(rows, 1):
        frame_count = index
        if not isinstance(row, (list, tuple)) or len(row) < 3:
            issue(index, "missing_frame_columns")
            continue
        if servo_count is None:
            servo_count = len(row) - 2
            if limits is not None:
                expected_lim = [servo for servo in range(1, servo_count + 1) if str(servo) not in limits]
        if len(row) - 2 != servo_count:
            issue(index, "inconsistent_servo_count")
        if type(row[1]) is not int or not 20 <= row[1] <= 30000:
            issue(index, "invalid_duration_ms")
        else:
            duration_ms += row[1]
        for servo, value in enumerate(row[2:], 1):
            if type(value) is not int or not 0 <= value <= 1000:
                issue(index, "invalid_servo_ticks", servo)
                continue
            interval = limits.get(str(servo)) if limits is not None else None
            if interval is not None and not interval[0] <= value <= interval[1]:
                issue(index, "servo_limits_exceeded", servo)

    if not frame_count:
        issue(None, "empty_action_group")
    missing_limits = (list(range(1, (servo_count or 0) + 1)) if limits is None else expected_lim)
    return {"frame_count": frame_count, "servo_count": servo_count or 0,
            "valid_duration_sum_ms": duration_ms, "missing_limits_for_servos": missing_limits,
            "issue_count": issue_count, "issues": issues,
            "preview_complete": bool(frame_count and not issue_count and not missing_limits),
            "hardware_verification": "pending"}


def preview_export(path, limits):
    path = path.resolve(strict=True)
    if path.suffix.lower() != ".d6a" or not path.is_file():
        raise ValueError("select an archived .d6a action group file")
    if any(path.with_name(path.name + suffix).exists() for suffix in ("-wal", "-journal")):
        raise ValueError("close the editor and create a finished export without sidecar files")
    # Read an exported snapshot. immutable mode avoids SQLite sidecar creation.
    uri = path.as_uri() + "?mode=ro&immutable=1"
    with closing(sqlite3.connect(uri, uri=True)) as db:
        db.execute("PRAGMA query_only=ON")
        structure = db.execute("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'ActionGroup'").fetchone()
        if not structure or not (structure[0] or "").lstrip().upper().startswith("CREATE TABLE"):
            raise ValueError("this export has no ordinary ActionGroup table")
        data = review_rows(db.execute("SELECT * FROM ActionGroup"), limits)
    return {"source": "action_export", "file": path.name, "sha256": digest(path), **data}


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def main():
    cli = argparse.ArgumentParser(description="Preview ROSMan action group data without starting ROS")
    inputs = cli.add_mutually_exclusive_group(required=True)
    inputs.add_argument("--action", type=Path, help="Exported .d6a file")
    inputs.add_argument("--fixture", type=Path, help="Teaching JSON row fixture")
    cli.add_argument("--limits", type=Path, help="Approved servo tick limits JSON")
    args = cli.parse_args()
    try:
        limits = load_json(args.limits) if args.limits else None
        if args.action:
            result = preview_export(args.action, limits)
        else:
            rows = load_json(args.fixture)
            if not isinstance(rows, list):
                raise ValueError("fixture must contain a list of action rows")
            result = {"source": "fixture", **review_rows(rows, limits)}
    except (OSError, ValueError, sqlite3.Error) as error:
        cli.error(str(error))
    print(json.dumps(result, indent=2))
    return 0 if result["preview_complete"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
