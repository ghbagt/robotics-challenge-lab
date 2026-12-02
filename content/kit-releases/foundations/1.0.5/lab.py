"""小型路径观察例子。Bash 练习请运行 scripts/setup_practice.sh。"""
import argparse
import json
from pathlib import PurePosixPath


def locate(cwd, relative_file):
    return str(PurePosixPath(cwd) / relative_file)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=["linux"])
    parser.parse_args()
    start = "/home/student/lab-practice"
    target = "bench notes/actions.log"
    print(json.dumps({"cwd": start, "file": locate(start, target)}))


if __name__ == "__main__":
    main()
