"""Check a student's frozen controller on both documented classroom boards."""

import argparse
from pathlib import Path
import sys

# Allow this script to be called from either the ZIP root or starter/.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from lab import ROOT, experiment, read_json


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("controller", type=Path)
    args = parser.parse_args()
    try:
        case = read_json(ROOT / "fixtures" / "rookie-scrimmage.json")
        case["controller"] = read_json(args.controller)
        runs, _, _ = experiment(case)
    except (OSError, TypeError, ValueError) as error:
        parser.exit(2, f"Invalid controller: {error}\n")
    for result in runs:
        print(f"{result['run_id']}: {result['status']}; {result['checkpoints']}/{result['total_checkpoints']} "
              f"checkpoints; {result['elapsed_ms']} ms; score {result['score']}")
    if any(run["status"] != "passed" for run in runs):
        parser.exit(1, "A pass needs all checkpoints in order and a final stop on both boards.\n")


if __name__ == "__main__":
    main()
