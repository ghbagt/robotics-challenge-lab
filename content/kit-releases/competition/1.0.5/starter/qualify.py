"""Standalone student exercise: implement perception acceptance for one recorded frame."""
import argparse
import json
from pathlib import Path


def qualify(case):
    """Return {"accept": bool, "reason": str} according to starter/README.md."""
    raise NotImplementedError("Implement the student observation rule")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("case", type=Path)
    args = parser.parse_args()
    case = json.loads(args.case.read_text(encoding="utf-8"))
    try:
        print(json.dumps(qualify(case), ensure_ascii=False))
    except NotImplementedError as error:
        parser.exit(2, f"{error}\n")


if __name__ == "__main__":
    main()
