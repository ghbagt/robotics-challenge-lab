"""Read the public fixture and print the greeting as structured data."""
import argparse
import json
from pathlib import Path


def greeting(name):
    name = name.strip()
    return {"message": f"hello, {name}", "characters": len(name)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("lesson", choices=["rookie-first"])
    parser.add_argument("--input", type=Path, default=Path(__file__).parent / "fixtures/rookie-first.json")
    args = parser.parse_args()
    fixture = json.loads(args.input.read_text(encoding="utf-8"))
    print(json.dumps(greeting(fixture["name"]), ensure_ascii=False))


if __name__ == "__main__":
    main()
