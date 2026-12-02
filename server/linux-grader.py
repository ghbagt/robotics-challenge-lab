"""Run a Bash exercise in separate, unprivileged per-case workspaces."""
import json
import os
import resource
import signal
import stat
import subprocess
import sys
import tempfile
from pathlib import Path


def child_limits():
    resource.setrlimit(resource.RLIMIT_CPU, (2, 2))
    resource.setrlimit(resource.RLIMIT_FSIZE, (256 * 1024, 256 * 1024))
    resource.setrlimit(resource.RLIMIT_NOFILE, (64, 64))


def open_directory(name, parent):
    try:
        return os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_DIRECTORY, dir_fd=parent)
    except OSError:
        return None


def matches_file(parent, name, expected, mode=None):
    if parent is None:
        return False
    try:
        fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
        with os.fdopen(fd, "rb") as stream:
            details = os.fstat(stream.fileno())
            if not stat.S_ISREG(details.st_mode) or details.st_size != len(expected):
                return False
            if mode is not None and stat.S_IMODE(details.st_mode) != mode:
                return False
            return stream.read(len(expected) + 1) == expected
    except OSError:
        return False


def run_case(program, case, uid, root, rule):
    context = root / case["id"]
    context.mkdir(mode=0o755)
    work = context / "work"
    work.mkdir(mode=0o700)
    os.chown(work, uid, uid)
    input_dir = work / case["inputDir"]
    input_dir.mkdir(mode=0o700)
    os.chown(input_dir, uid, uid)
    log_name = rule["inputFile"]
    original = case["input"].encode("utf-8")
    log = input_dir / log_name
    log.write_bytes(original)
    log.chmod(0o600)
    os.chown(log, uid, uid)

    if case["existingOutput"]:
        output_dir = work / case["outputDir"]
        output_dir.mkdir(mode=0o700)
        os.chown(output_dir, uid, uid)
        for filename in (log_name, rule["stopFile"], rule["summaryFile"]):
            stale = output_dir / filename
            stale.write_text("stale output\n", encoding="utf-8")
            os.chown(stale, uid, uid)

    # Pass relative arguments exactly as Bash receives them from a terminal.
    proc = subprocess.Popen(
        ["/bin/bash", str(program), case["inputDir"], case["outputDir"]], cwd=work,
        env={"PATH": "/usr/bin:/bin", "LANG": "C.UTF-8", "HOME": str(work)},
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        start_new_session=True, user=uid, group=uid, extra_groups=[], umask=0o022,
        preexec_fn=child_limits,
    )
    try:
        try:
            code = proc.wait(timeout=2)
        except subprocess.TimeoutExpired:
            code = None
    finally:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        proc.wait()

    workspace = open_directory(str(work), None)
    if workspace is None:
        raise RuntimeError("Workspace disappeared")
    source_dir = open_directory(case["inputDir"], workspace)
    result_dir = open_directory(case["outputDir"], workspace)
    try:
        return {
            "id": case["id"], "exitCode": code,
            "source": matches_file(source_dir, log_name, original),
            "directory": result_dir is not None,
            "copy": matches_file(result_dir, log_name, original),
            "mode": matches_file(result_dir, log_name, original, rule["mode"]),
            "stops": matches_file(result_dir, rule["stopFile"], case["stops"].encode("utf-8")),
            "summary": matches_file(result_dir, rule["summaryFile"], case["summary"].encode("utf-8")),
        }
    finally:
        for fd in (result_dir, source_dir, workspace):
            if fd is not None:
                os.close(fd)


def main():
    request = json.load(sys.stdin)
    with tempfile.TemporaryDirectory(prefix="bash-lesson-", ignore_cleanup_errors=True) as temp:
        root = Path(temp)
        root.chmod(0o755)
        program = root / "submission.sh"
        program.write_text(request["source"].replace("\r\n", "\n"), encoding="utf-8")
        program.chmod(0o644)
        rule = request["rule"]
        results = [run_case(program, case, 65530 + idx, root, rule)
                   for idx, case in enumerate(rule["cases"])]
        print(json.dumps(results), flush=True)


if __name__ == "__main__":
    main()
