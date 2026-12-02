"""Report the default read-only lesson observation."""
import argparse
import json
from stop_evidence import FIXTURES, compare, load


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=("rookie-physical",))
    parser.parse_args()
    print(json.dumps(compare(load(FIXTURES / "rookie-physical.json")), ensure_ascii=True, indent=2))


if __name__ == "__main__":
    main()
