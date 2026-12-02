"""Run, export or replay the 3+1 classroom scrimmage experiment."""

import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
import re
from zipfile import BadZipFile, ZipFile

from route import commands, integer, parse_arena, point, simulate


ROOT = Path(__file__).resolve().parent
LESSON = "rookie-scrimmage"
VERSION = "1.0.7"
RULESET = "classroom-v1"
SCOPE = "classroom_simulation"
SOURCES = ("lab.py", "route.py")
RULE_LIMITS = {
    "timeout_ms": (100, 120000), "move_ms": (1, 2000), "turn_ms": (1, 2000), "stop_ms": (1, 2000),
    "points_per_target": (1, 100), "stop_bonus": (0, 100), "blocked_penalty": (0, 100),
    "timeout_penalty": (0, 100), "max_commands": (1, 60),
}
RUN_ID = re.compile(r"[a-z0-9][a-z0-9-]{0,39}")
RESERVED_IDS = {"con", "prn", "aux", "nul", *(f"{prefix}{number}" for prefix in ("com", "lpt") for number in range(1, 10))}
BUNDLE_FILES = ("input.json", "report.json", "runs.csv")


def canonical(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n").encode("utf-8")


def read_json(path):
    if path.stat().st_size > 200000:
        raise ValueError(f"JSON input exceeds 200 KB: {path.name}")
    return json.loads(path.read_text(encoding="utf-8-sig"))


def sha(data):
    return hashlib.sha256(data).hexdigest()


def version_info(archive):
    sources = {name: sha((ROOT / name).read_bytes()) for name in SOURCES}
    info = {"package_version": VERSION, "source_sha256": sources, "archive_sha256": None}
    if archive is None:
        return info
    with ZipFile(archive) as original:
        meta = json.loads(original.read("KIT.json"))
        if (meta.get("id"), meta.get("lessonId"), meta.get("version"), meta.get("mode")) != (
            "competition", LESSON, VERSION, "simulation"
        ):
            raise ValueError("Select this lesson's original 1.0.7 simulation ZIP")
        if any(sha(original.read(name)) != digest for name, digest in sources.items()):
            raise ValueError("The original ZIP source differs from the running source")
    with archive.open("rb") as stream:
        info["archive_sha256"] = hashlib.file_digest(stream, "sha256").hexdigest()
    return info


def experiment(case):
    if set(case) != {"arena", "rules", "controller", "variation", "runs"}:
        raise ValueError("Use the documented arena, rules, controller, variation and runs inputs")
    if not all(isinstance(case[name], dict) for name in ("arena", "rules", "variation", "runs")):
        raise ValueError("Arena, rules, variation and run registration must be objects")
    arena, rules, variation, run_ids = (case[name] for name in ("arena", "rules", "variation", "runs"))
    if set(arena) != {"width", "height", "start", "heading", "walls", "targets"}:
        raise ValueError("Arena has unknown or missing fields")
    if set(rules) != RULE_LIMITS.keys() | {"id"} or rules["id"] != RULESET:
        raise ValueError(f"Use the full {RULESET} point and timing rules")
    for key, (low, high) in RULE_LIMITS.items():
        integer(rules[key], low, high, key)
    plan = commands(case["controller"], rules["max_commands"])
    width, height, start, _, walls, targets = parse_arena(arena)
    if set(variation) != {"type", "cell"} or variation["type"] != "add_obstacle":
        raise ValueError("Change exactly one thing: add one obstacle")
    changed_cell = point(variation["cell"], width, height)
    if changed_cell in walls or changed_cell == start or changed_cell in targets:
        raise ValueError("Add the obstacle to an unoccupied non-target cell")
    if set(run_ids) != {"baseline", "variation"} or not isinstance(run_ids["baseline"], list) or len(run_ids["baseline"]) != 3:
        raise ValueError("Register three baseline runs and one variation")
    names = run_ids["baseline"] + [run_ids["variation"]]
    if any(not isinstance(name, str) or not RUN_ID.fullmatch(name) or name in RESERVED_IDS for name in names) or len(set(names)) != 4:
        raise ValueError("Register four distinct portable run IDs using lowercase letters, numbers and hyphens")
    changed_arena = {**arena, "walls": [*arena["walls"], list(changed_cell)]}
    traces = {}
    results = []
    for index, run_id in enumerate(names):
        condition = "baseline" if index < 3 else "variation"
        outcome, trace = simulate(arena if condition == "baseline" else changed_arena, rules, plan)
        traces[run_id] = [{"scope": SCOPE, "run_id": run_id, **event} for event in trace]
        results.append({"run_id": run_id, "condition": condition, **outcome})
    summary = {
        "baseline_passes": sum(run["status"] == "passed" for run in results[:3]),
        "baseline_score_mean": sum(run["score"] for run in results[:3]) / 3,
        "variation_status": results[3]["status"], "variation_score": results[3]["score"],
    }
    return results, traces, summary


def artifacts(case, version):
    results, traces, summary = experiment(case)
    trace_files = {f"runs/{name}.jsonl": b"".join(map(canonical, events)) for name, events in traces.items()}
    input_record = {"scope": SCOPE, "case": case}
    report = {
        "scope": SCOPE, "lesson": LESSON, "ruleset": RULESET, "version": version,
        "input_sha256": sha(canonical(input_record)), "variation": case["variation"],
        "summary": summary, "runs": [{
            **result, "trace_sha256": sha(trace_files[f"runs/{result['run_id']}.jsonl"]),
        } for result in results],
    }
    table = io.StringIO(newline="")
    fields = ("run_id", "condition", "status", "score", "checkpoints", "elapsed_ms", "trace_sha256")
    writer = csv.DictWriter(table, fieldnames=("scope", *fields), lineterminator="\n")
    writer.writeheader()
    for result in report["runs"]:
        writer.writerow({"scope": SCOPE, **{key: result[key] for key in fields}})
    output = {BUNDLE_FILES[0]: canonical(input_record), BUNDLE_FILES[1]: canonical(report),
              BUNDLE_FILES[2]: table.getvalue().encode("utf-8"), **trace_files}
    output["files.sha256"] = "".join(f"{sha(data)}  {name}\n" for name, data in sorted(output.items())).encode("ascii")
    return report, output


def export(output, path):
    path.mkdir()
    (path / "runs").mkdir()
    for name, data in output.items():
        (path / name).write_bytes(data)


def verify(path, version):
    source = read_json(path / "input.json")
    if source.get("scope") != SCOPE:
        raise ValueError("This is not a classroom simulation evidence bundle")
    report, expected = artifacts(source["case"], version)
    actual = {member.relative_to(path).as_posix() for member in path.rglob("*") if member.is_file()}
    if actual != set(expected):
        raise ValueError("Evidence files are missing or extra")
    for name, data in expected.items():
        member = path / name
        if member.is_symlink() or member.stat().st_size != len(data) or member.read_bytes() != data:
            raise ValueError(f"Evidence differs from replay: {name}")
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=[LESSON])
    parser.add_argument("--input", type=Path, default=ROOT / "fixtures" / "rookie-scrimmage.json")
    parser.add_argument("--plan", type=Path, help="a student controller JSON list")
    parser.add_argument("--archive", type=Path, help="original simulation archive, if available")
    output = parser.add_mutually_exclusive_group()
    output.add_argument("--export", type=Path, help="create a new folder of reproducible evidence")
    output.add_argument("--verify", type=Path, help="verify and replay an existing evidence folder")
    args = parser.parse_args()
    if args.verify and args.plan:
        parser.error("--verify uses the archived input and cannot accept --plan")
    try:
        version = version_info(args.archive)
        if args.verify:
            report = verify(args.verify, version)
        else:
            case = read_json(args.input)
            if args.plan:
                case["controller"] = read_json(args.plan)
            report, files = artifacts(case, version)
            if args.export:
                export(files, args.export)
        print(json.dumps(report["summary"], ensure_ascii=True, indent=2))
    except (AttributeError, BadZipFile, KeyError, OSError, TypeError, ValueError) as error:
        parser.exit(2, f"Cannot run classroom scrimmage: {error}\n")


if __name__ == "__main__":
    main()
