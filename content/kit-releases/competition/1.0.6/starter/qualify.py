"""Implement independent fresh-frame classification before loading robot logs."""
import argparse
import json
from pathlib import Path


def qualify(case):
    """Return {"ready": bool, "reason": str} using the rules in README.md."""
    raise NotImplementedError("Implement the two-frame learner exercise")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sample", type=Path)
    args = parser.parse_args()
    case = json.loads(args.sample.read_text(encoding="utf-8"))
    try:
        print(json.dumps(qualify(case), ensure_ascii=False))
    except NotImplementedError as error:
        parser.exit(2, f"{error}\n")


if __name__ == "__main__":
    main()
