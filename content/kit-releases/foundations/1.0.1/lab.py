"""Read the course's small staging example using only Python."""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def revision(data):
    changed, staged = set(data["changed"]), set(data["staged"])
    if not staged <= changed:
        raise ValueError("a staged file is missing from the set of changed files")
    return {"in_next_commit": sorted(staged), "unstaged": sorted(changed - staged), "clean": not changed}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=("git",))
    parser.add_argument("--input", type=Path, default=ROOT / "fixtures" / "git.json")
    args = parser.parse_args()
    result = revision(json.loads(args.input.read_text(encoding="utf-8-sig")))
    print(json.dumps(result, sort_keys=True, indent=2))


if __name__ == "__main__":
    main()
