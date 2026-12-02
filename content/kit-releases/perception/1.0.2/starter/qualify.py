"""Return a restored, clipped original-image box for the learner exercise."""
import argparse
import json
from pathlib import Path


def project(case):
    raise NotImplementedError("Implement the inverse letterbox exercise")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("case", type=Path)
    args = parser.parse_args()
    try:
        print(json.dumps(project(json.loads(args.case.read_text(encoding="utf-8"))), sort_keys=True))
    except NotImplementedError as error:
        parser.exit(2, f"{error}\n")


if __name__ == "__main__":
    main()
