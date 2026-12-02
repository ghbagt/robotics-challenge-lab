"""Observe what a real Git index records, then check the selected commit in a second workspace."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parent
README = "README.md"
PRIVATE = "notes.local.txt"
FIXTURE = ROOT / "fixtures" / "git-snapshots.json"


def git(repo, *args, timestamp=None):
    environment = {key: value for key, value in os.environ.items() if not key.upper().startswith("GIT_")}
    environment.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull, GIT_TERMINAL_PROMPT="0",
                       LC_ALL="C")
    if timestamp:
        environment.update(GIT_AUTHOR_DATE=timestamp, GIT_COMMITTER_DATE=timestamp)
    result = subprocess.run(
        ["git", "-c", "core.autocrlf=false", "-c", "core.filemode=false", "-c", "commit.gpgsign=false",
         "-c", "user.name=Course Fixture", "-c", "user.email=course@fixture.invalid", *args],
        cwd=repo, env=environment, capture_output=True, text=True, encoding="utf-8", timeout=30, check=True
    )
    return result.stdout.rstrip("\n")


def write_readme(repo, hz):
    (repo / README).write_text(f"sensor_rate_hz={hz}\n", encoding="utf-8", newline="\n")


def capture_state(repo):
    return {
        "head": git(repo, "show", f"HEAD:{README}"),
        "index": git(repo, "show", f":{README}"),
        "worktree": (repo / README).read_text(encoding="utf-8").strip(),
        "short_status": git(repo, "status", "--porcelain=v1", "--untracked-files=all").splitlines(),
    }


def commit(repo, subject, day):
    git(repo, "commit", "-qm", subject, timestamp=f"2026-01-{day:02d}T12:00:00Z")
    return {
        "id": git(repo, "rev-parse", "HEAD"),
        "recorded_readme": git(repo, "show", f"HEAD:{README}"),
        "files": git(repo, "diff-tree", "--root", "--no-commit-id", "--name-only", "-r", "HEAD").splitlines(),
    }


def exercise(work, baseline_hz, staged_hz, later_hz):
    if any(type(rate) is not int or not 1 <= rate <= 60 for rate in (baseline_hz, staged_hz, later_hz)):
        raise ValueError("Three frequencies must be whole numbers from 1 to 60")
    if len({baseline_hz, staged_hz, later_hz}) != 3:
        raise ValueError("Choose three distinct frequencies")
    source = work / "practice"
    peer = work / "peer"
    source.mkdir()
    git(source, "init", "-q", "--initial-branch=main", "--object-format=sha1", "--template=")
    write_readme(source, baseline_hz)
    git(source, "add", "--", README)
    baseline = commit(source, "Record baseline", 1)

    write_readme(source, staged_hz)
    git(source, "add", "--", README)
    write_readme(source, later_hz)
    (source / PRIVATE).write_text("Course example of an untracked note. Contains no credentials.\n", encoding="utf-8")
    before = capture_state(source)
    cached_patch = git(source, "diff", "--cached", "--", README)
    working_patch = git(source, "diff", "--", README)

    selected = commit(source, "Record staged frequency", 2)
    after = capture_state(source)
    git(source, "add", "--", README)
    revised = commit(source, "Record later frequency", 3)

    git(work, "clone", "--quiet", "--local", "--no-hardlinks", "--no-checkout", "--template=", "--", str(source), str(peer))
    git(peer, "checkout", "--quiet", "--detach", selected["id"])
    git(peer, "remote", "remove", "origin")
    return {
        "scope": "local_git_experiment",
        "baseline": baseline,
        "before_commit": before,
        "staged_diff": cached_patch,
        "unstaged_diff": working_patch,
        "selected_commit": selected,
        "after_selected_commit": after,
        "later_commit": revised,
        "independent_checkout": {
            "id": git(peer, "rev-parse", "HEAD"),
            "readme": (peer / README).read_text(encoding="utf-8").strip(),
            "clean": not git(peer, "status", "--porcelain=v1"),
            "notes_present": (peer / PRIVATE).exists(),
            "remotes": git(peer, "remote").splitlines(),
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workspace", type=Path, help="Optional new directory to keep both workspaces and report")
    parser.add_argument("--input", type=Path, default=FIXTURE, help="JSON with baseline_hz, staged_hz and later_hz")
    args = parser.parse_args()
    if not shutil.which("git"):
        parser.exit(2, "Install Git and verify it appears in this terminal with git --version.\n")
    try:
        inputs = json.loads(args.input.read_text(encoding="utf-8-sig"))
        if args.workspace:
            work = args.workspace.resolve()
            work.mkdir()
            result = exercise(work, **inputs)
            with (work / "report.json").open("x", encoding="utf-8") as report:
                report.write(json.dumps(result, indent=2) + "\n")
        else:
            with TemporaryDirectory(prefix="git-experiment-", dir=ROOT) as name:
                result = exercise(Path(name), **inputs)
        print(json.dumps(result, indent=2))
    except subprocess.CalledProcessError as error:
        parser.exit(2, f"Git operation failed: {error.stderr.strip()}\n")
    except (OSError, ValueError, TypeError, subprocess.TimeoutExpired) as error:
        parser.exit(2, f"Cannot finish this exercise: {error}\n")


if __name__ == "__main__":
    main()
