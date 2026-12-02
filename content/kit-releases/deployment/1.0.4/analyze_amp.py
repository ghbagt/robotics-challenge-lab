"""Calculate a student's own time-window measurements from locked simulator logs."""
import argparse
from decimal import Decimal, InvalidOperation
from hashlib import sha256
import json
from pathlib import Path

from amp_replay import CONTROL_PERIOD_S, LOCK, MAX_TILT_DEG, MIN_BASE_HEIGHT_M
from compare_amp import compare

FIXTURES = Path(__file__).resolve().parent / "fixtures"
MANIFEST = "amp-archive.json"
LOGS = ("amp-hold.json", "amp-middle.json", "amp-forward.json")
PERIOD = Decimal(str(CONTROL_PERIOD_S))


def exact_frame(second, limit):
    if not second.is_finite() or not 0 <= second <= limit:
        raise ValueError(f"时间须在 0 到 {limit} 秒内")
    if second % PERIOD:
        raise ValueError(f"时间须对齐到 {PERIOD} 秒的采样刻度")
    return int(second / PERIOD)


def load_record(folder, filename, manifest):
    data = (folder / filename).read_bytes()
    digest = sha256(data).hexdigest()
    if digest != manifest[filename]:
        raise ValueError(f"{filename} 的 SHA-256 不匹配，重新解压课程包")
    return json.loads(data), digest


def measure_window(report, start, end):
    trace = report["trace"]
    samples = trace[start + 1:end + 1]
    elapsed = (end - start) * CONTROL_PERIOD_S
    distance = trace[end]["x_m"] - trace[start]["x_m"]
    requested = report["requested_vx_m_s"]
    mean = distance / elapsed
    stable = sum(sample["z_m"] >= MIN_BASE_HEIGHT_M and sample["tilt_deg"] <= MAX_TILT_DEG for sample in samples)
    return {
        "requested_vx_m_s": requested,
        "distance_x_m": round(distance, 6),
        "mean_vx_m_s": round(mean, 6),
        "mean_vx_minus_command_m_s": round(mean - requested, 6),
        "minimum_base_height_m": round(min(sample["z_m"] for sample in samples), 6),
        "maximum_tilt_deg": round(max(sample["tilt_deg"] for sample in samples), 6),
        "stable_frames": stable,
    }


def analyze(start_s, end_s, *, fixtures=FIXTURES):
    manifest = json.loads((fixtures / MANIFEST).read_text(encoding="utf-8"))
    lock = json.loads(LOCK.read_text(encoding="utf-8"))
    records = [load_record(fixtures, name, manifest["sha256"]) for name in LOGS]
    reference = records[0][0]
    for expected_vx, (report, _) in zip((0., .25, .5), records, strict=True):
        if report["requested_vx_m_s"] != expected_vx:
            raise ValueError("归档指令须依次为 0、0.25、0.5 m/s")
    for report, _ in records[1:]:
        compare(reference, report, lock)
    start = exact_frame(start_s, reference["duration_s"])
    end = exact_frame(end_s, reference["duration_s"])
    if end <= start:
        raise ValueError("结束时间须晚于起始时间，至少包含一个控制周期")
    return {
        "scope": "archived_simulation_analysis",
        "official_commit": lock["commit"],
        "recorded_environment": reference["environment"],
        "window": {
            "start_s": float(start_s), "end_s": float(end_s), "actor_period_s": CONTROL_PERIOD_S,
            "control_cycles": end - start,
        },
        "stability_rule": {"minimum_base_height_m": MIN_BASE_HEIGHT_M, "maximum_tilt_deg": MAX_TILT_DEG},
        "trials": [
            {"file": name, "sha256": digest, **measure_window(report, start, end)}
            for name, (report, digest) in zip(LOGS, records, strict=True)
        ],
    }


def main():
    parser = argparse.ArgumentParser(description="复算已归档的 Mini Pi+ MuJoCo 逐帧数据")
    parser.add_argument("--start-s", type=Decimal, default=Decimal("0"))
    parser.add_argument("--end-s", type=Decimal, default=Decimal("5"))
    parser.add_argument("--output", type=Path, help="独占创建分析 JSON，可选")
    args = parser.parse_args()
    try:
        result = analyze(args.start_s, args.end_s)
        output = json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2) + "\n"
        if args.output:
            with args.output.open("x", encoding="utf-8") as target:
                target.write(output)
        else:
            print(output, end="")
    except (InvalidOperation, KeyError, TypeError, ValueError, OSError) as error:
        parser.exit(2, f"归档复算未完成：{error}\n")


if __name__ == "__main__":
    main()
