"""Launch the localhost lab, inspect a capture or reproduce an exported receipt."""

import argparse
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import monotonic, sleep

from twist import ROOT, encode, inspect, read_json, sha, write_new

VERSION = "1.0.4"
SOURCES = ("twist.py", "transport.py", "lab.py")


def run(case_path):
    with TemporaryDirectory(prefix="run-", dir=ROOT) as folder:
        scratch = Path(folder)
        session, capture = scratch / "session.json", scratch / "capture.json"
        command = [sys.executable, "-E", "-s", "-S", "-B", str(ROOT / "transport.py")]
        listener = [*command, "listen", "--session", str(session), "--capture", str(capture)]
        if case_path is None:
            listener.extend(["--timeout", "0.6"])
        with subprocess.Popen(listener,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE) as receiver:
            try:
                if case_path is not None:
                    deadline = monotonic() + 4
                    while monotonic() < deadline and receiver.poll() is None:
                        try:
                            if read_json(session).get("port"):
                                break
                        except (OSError, ValueError):
                            pass
                        sleep(0.02)
                    else:
                        raise RuntimeError("Subscriber could not open the local classroom listener")
                    result = subprocess.run([*command, "publish", "--session", str(session),
                                             "--input", str(case_path.resolve())],
                                            capture_output=True, check=False, timeout=4)
                    if result.returncode:
                        raise RuntimeError(result.stderr.decode("utf-8", errors="replace").strip())
                _, stderr = receiver.communicate(timeout=4)
                if receiver.returncode:
                    raise RuntimeError(stderr.decode("utf-8", errors="replace").strip())
            finally:
                if receiver.poll() is None:
                    receiver.kill()
        return read_json(capture)


def evidence(capture, receipt):
    source = {name: sha((ROOT / name).read_bytes()) for name in SOURCES}
    provenance = {"version": VERSION, "scope": capture["scope"], "source_sha256": source}
    files = {"capture.json": encode(capture), "receipt.json": encode(receipt), "provenance.json": encode(provenance)}
    files["files.sha256"] = "".join(f"{sha(data)}  {name}\n" for name, data in sorted(files.items())).encode("ascii")
    return files


def export(folder, capture, receipt):
    folder.mkdir()
    for name, value in evidence(capture, receipt).items():
        write_new(folder / name, value)


def verify(folder):
    capture = read_json(folder / "capture.json")
    receipt = inspect(capture)
    files = evidence(capture, receipt)
    if {member.name for member in folder.iterdir()} != set(files):
        raise ValueError("Evidence directory has missing or extra members")
    for name, expected in files.items():
        item = folder / name
        if item.is_symlink() or item.stat().st_size != len(expected) or item.read_bytes() != expected:
            raise ValueError(f"Evidence differs from replay: {name}")
    return receipt


def summary(receipt):
    return {key: receipt[key] for key in ("messages_accepted", "received_zero", "simulator_zeroed", "passed", "reason")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=["rookie-message"])
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--input", type=Path, help="send a course case through two localhost processes")
    action.add_argument("--inspect", type=Path, help="classify an existing subscriber capture")
    action.add_argument("--verify", type=Path, help="reproduce and check a previously exported folder")
    action.add_argument("--without-publisher", action="store_true", help="run the local receiver until connection timeout")
    parser.add_argument("--export", type=Path, help="write into a new evidence directory")
    parser.add_argument("--require-pass", action="store_true", help="exit 1 if normal receipt criteria are unmet")
    args = parser.parse_args()
    if args.verify and args.export:
        parser.error("--verify cannot be used with --export")
    try:
        if args.verify:
            receipt = verify(args.verify)
        else:
            case = None if args.without_publisher else args.input or ROOT / "fixtures" / "spin-then-zero.json"
            capture = read_json(args.inspect) if args.inspect else run(case)
            receipt = inspect(capture)
            if args.export:
                export(args.export, capture, receipt)
        print(json.dumps(summary(receipt), ensure_ascii=True, indent=2))
    except (AttributeError, KeyError, OSError, RuntimeError, subprocess.TimeoutExpired, TypeError, ValueError) as error:
        parser.exit(2, f"ROS lesson: {error}\n")
    if args.require_pass and not receipt["passed"]:
        parser.exit(1)


if __name__ == "__main__":
    main()
