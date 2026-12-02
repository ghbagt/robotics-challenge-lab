"""Complete Git exercise in a disposable directory inside the extracted kit."""
import json
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory


def git(cwd, *args):
    return run(["git", *args], check=True, cwd=cwd, text=True, encoding="utf-8",
               capture_output=True, timeout=30).stdout.strip()


def main():
    base = Path(__file__).parent.resolve()
    with TemporaryDirectory(prefix="git-lab-", dir=base) as path:
        repository = Path(path)
        git(repository, "init", "-q")
        (repository / "README.md").write_text("first sample\n", encoding="utf-8")
        git(repository, "add", "README.md")
        git(repository, "-c", "user.name=Local Course", "-c",
            "user.email=course@fixture.invalid", "-c",
            "commit.gpgsign=false", "commit", "-qm", "create sample")
        (repository / "README.md").write_text("first sample\nverified note\n", encoding="utf-8")
        (repository / "ideas.txt").write_text("not staged\n", encoding="utf-8")
        git(repository, "add", "README.md")
        print(json.dumps({"staged": git(repository, "diff", "--cached", "--name-only").splitlines(),
                          "status": git(repository, "status", "--porcelain=v1").splitlines(),
                          "baseline_revision": git(repository, "rev-parse", "--short", "HEAD")}, indent=2))


if __name__ == "__main__":
    main()
