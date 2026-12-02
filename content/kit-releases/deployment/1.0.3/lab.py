"""Capture and verify one fixed, desktop-only Mini Pi+ GitHub exercise."""

import argparse
import hashlib
import json
import platform
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent
LOCK = json.loads((ROOT / "source-lock.json").read_text(encoding="utf-8"))
ARGUMENTS = {
    "baseline": ["--turn", "left", "--seconds", "0.8"],
    "variant": ["--turn", "left", "--seconds", "1.0"],
}
EXPECTED = {
    "baseline": [
        ("forward", "0.040", "0.000"),
        ("left", "0.000", "0.120"),
        ("stop", "0.000", "0.000"),
    ],
    "variant": [
        ("forward", "0.050", "0.000"),
        ("left", "0.000", "0.150"),
        ("stop", "0.000", "0.000"),
    ],
}


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def run_command(arguments, *, cwd, input_data=None):
    """Run argument lists directly and keep the original output bytes."""
    try:
        result = subprocess.run(
            arguments, cwd=cwd, input=input_data, capture_output=True,
            timeout=15, check=False,
        )
    except FileNotFoundError as error:
        raise ValueError(f"找不到 {arguments[0]}，请核对安装和终端环境。") from error
    except subprocess.TimeoutExpired as error:
        raise ValueError(f"{arguments[0]} 执行超时，请核对工作目录和解释器。") from error
    if result.returncode != 0:
        raise ValueError(f"{arguments[0]} 返回退出码 {result.returncode}，请核对检出目录和输入。")
    return result.stdout


def checked_source(checkout):
    """Verify the Git commit, object bytes and working copy before execution."""
    checkout = checkout.resolve(strict=True)

    def git(*arguments):
        return run_command(["git", *arguments], cwd=checkout)

    toplevel = git("rev-parse", "--show-toplevel").decode("utf-8").strip()
    if Path(toplevel).resolve() != checkout:
        raise ValueError("请把 --checkout 指到检出仓库的顶层。")
    commit = git("rev-parse", "--verify", "HEAD").decode("ascii").strip()
    if commit != LOCK["commit"]:
        raise ValueError("检出提交与课程固定提交不符。")
    origin = git("config", "--get", "remote.origin.url").decode("utf-8").strip()
    if origin not in {LOCK["repository"], LOCK["repository"].removesuffix(".git")}:
        raise ValueError("请核对原始仓库的 HTTPS 地址。")
    entry = checkout / LOCK["entry"]
    if entry.resolve(strict=True) != entry:
        raise ValueError("课程入口须是仓库内的原始文件。")
    recorded = git("cat-file", "blob", f"{commit}:{LOCK['entry']}")
    if sha256(recorded) != LOCK["entry_sha256"] or entry.read_bytes() != recorded:
        raise ValueError("课程脚本原始字节已变化。请检查换行设置或重新检出。")
    return checkout, recorded


def verify_outputs(outputs):
    """Keep row order and units explicit, accepting either newline convention."""
    rows = {}
    for run, expected in EXPECTED.items():
        raw = outputs[run]
        lines = raw.decode("utf-8").splitlines()
        expected_lines = [
            f"{motion}: travel={distance} m, yaw={yaw} rad"
            for motion, distance, yaw in expected
        ]
        if lines != expected_lines:
            raise ValueError(f"{run} 的顺序、距离、角度或单位与本课判据不符。")
        rows[run] = [
            {"motion": motion, "travel_m": distance, "yaw_rad": yaw}
            for motion, distance, yaw in expected
        ]
    return rows


def capture(checkout):
    work, source = checked_source(checkout)
    outputs = {}
    for run, arguments in ARGUMENTS.items():
        outputs[run] = run_command(
            [sys.executable, "-I", "-S", "-B", "-", *arguments], cwd=work, input_data=source
        )
    verify_outputs(outputs)
    environment = {
        "python": platform.python_version(), "system": platform.system(),
        "git": run_command(["git", "--version"], cwd=work).decode("utf-8").strip(),
    }
    return outputs, environment


def manifest(outputs, environment, record_kind):
    return {
        "schema": "whu.project-repro.v1",
        "record_kind": record_kind,
        "source": LOCK,
        "environment": environment,
        "runs": {run: {"argv": arguments, "sha256": sha256(outputs[run])}
                 for run, arguments in ARGUMENTS.items()},
    }


def save_capture(output, outputs, environment):
    output.mkdir()
    for run, data in outputs.items():
        (output / f"{run}.txt").write_bytes(data)
    (output / "record.json").write_text(
        json.dumps(manifest(outputs, environment, "local_capture"), ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8", newline="\n",
    )


def load_capture(directory):
    recorded = json.loads((directory / "record.json").read_text(encoding="utf-8"))
    if not isinstance(recorded, dict):
        raise ValueError("record.json 应为 JSON 对象。")
    environment = recorded.get("environment")
    if (not isinstance(environment, dict) or set(environment) != {"python", "system", "git"}
            or not all(isinstance(item, str) and 0 < len(item) <= 100 for item in environment.values())):
        raise ValueError("记录缺少可读的 Python、Git 或系统版本。")
    kind = recorded.get("record_kind")
    if kind not in ("reference_capture", "local_capture"):
        raise ValueError("记录缺少有效的采集来源类别。")
    outputs = {run: (directory / f"{run}.txt").read_bytes() for run in ARGUMENTS}
    if recorded != manifest(outputs, environment, kind):
        raise ValueError("记录的来源、参数或原始输出 SHA-256 不符。")
    return outputs


def summary(mode, outputs, source_rechecked):
    return {
        "mode": mode,
        "source_rechecked": source_rechecked,
        "commit": LOCK["commit"],
        "entry_sha256": LOCK["entry_sha256"],
        "changed_parameter": "seconds",
        "seconds": {"baseline": "0.8", "variant": "1.0"},
        "observations": verify_outputs(outputs),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=["project-repro"])
    parser.add_argument("--checkout", type=Path, help="已检出固定提交的本地仓库顶层")
    parser.add_argument("--output", type=Path, help="新的记录目录")
    parser.add_argument("--verify", type=Path, help="待校验的记录目录")
    args = parser.parse_args()
    if args.output and (not args.checkout or args.verify):
        parser.error("--output 须配合 --checkout 采集使用。")
    if args.checkout and not args.output and not args.verify:
        parser.error("采集时请用 --output 指定尚不存在的记录目录。")
    try:
        if args.verify:
            outputs = load_capture(args.verify)
            if args.checkout:
                repeated, _ = capture(args.checkout)
                if verify_outputs(repeated) != verify_outputs(outputs):
                    raise ValueError("独立复跑的数值与原始记录不符。")
                report = summary("independent_replay", outputs, True)
            else:
                report = summary("records_only", outputs, False)
        elif args.checkout:
            outputs, environment = capture(args.checkout)
            save_capture(args.output, outputs, environment)
            report = summary("local_capture", outputs, True)
        else:
            report = summary("reference_fixture", load_capture(ROOT / "fixtures" / "reference"), False)
    except (OSError, UnicodeError, ValueError) as error:
        parser.exit(2, f"失败：{error}\n")
    print(json.dumps(report, ensure_ascii=True, indent=2))


if __name__ == "__main__":
    main()
