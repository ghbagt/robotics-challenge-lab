"""Implement an independent alert from a vision report."""
import argparse
import json
from pathlib import Path


def qualify(case):
    """Return {"ready": bool, "reason": str} from the exercise conditions."""
    raise NotImplementedError("Implement the learner quality check")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("case", type=Path)
    args = parser.parse_args()
    try:
        data = json.loads(args.case.read_text(encoding="utf-8"))
        print(json.dumps(qualify(data), sort_keys=True))
    except NotImplementedError as error:
        parser.exit(2, f"{error}\n")


if __name__ == "__main__":
    main()
