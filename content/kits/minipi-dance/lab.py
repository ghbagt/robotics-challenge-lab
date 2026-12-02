import json
import sys


def clip_summary(frames, start, end, fps, sign, offset_rad):
    if (type(start) is not int or type(end) is not int
            or start < 0 or end > len(frames) or end - start < 2
            or fps <= 0 or sign not in (-1, 1)):
        return {"count": 0, "span_s": None, "first_rad": None, "last_rad": None}
    count = end - start
    return {
        "count": count,
        "span_s": (count - 1) / fps,
        "first_rad": sign * frames[start] + offset_rad,
        "last_rad": sign * frames[end - 1] + offset_rad,
    }


def tracking_step(default_rad, scale_rad, action, pose_error_rad,
                  prev_action, fallen, elapsed_s, limit_s):
    target_rad = default_rad + scale_rad * action
    tracking = max(0, 1 - abs(pose_error_rad) / 0.5)
    penalty = 0.25 * (action - prev_action) ** 2
    if fallen:
        ending = "fall"
    elif elapsed_s >= limit_s:
        ending = "timeout"
    else:
        ending = "running"
    return {"target_rad": target_rad, "reward": tracking - penalty, "ending": ending}


def replay_metrics(reference_rad, actual_rad, fallen, limit_rad):
    count = len(actual_rad)
    if not reference_rad or count > len(reference_rad) or limit_rad < 0:
        return {"coverage": None, "mae_rad": None, "status": "invalid"}
    coverage = count / len(reference_rad)
    errors = [abs(target - actual) for target, actual in zip(reference_rad, actual_rad)]
    mae = sum(errors) / count if count else None
    if fallen:
        status = "fallen"
    elif count < len(reference_rad):
        status = "incomplete"
    elif mae > limit_rad:
        status = "high_error"
    else:
        status = "passed"
    return {"coverage": coverage, "mae_rad": mae, "status": status}


if __name__ == "__main__":
    examples = {
        "minipi-dance-clip": (clip_summary, ([0, 0.2, 0.4, 0.6], 0, 4, 30, 1, 0)),
        "minipi-dance-train": (tracking_step, (0.30, 0.50, 0.25, 0.125, -0.25, False, 1, 2)),
        "minipi-dance-replay": (replay_metrics, ([0, 0.5, 1, 1.5], [0], True, 0.125)),
    }
    if len(sys.argv) != 2 or sys.argv[1] not in examples:
        sys.exit("请给出 minipi-dance-clip、minipi-dance-train 或 minipi-dance-replay")
    run, inputs = examples[sys.argv[1]]
    print(json.dumps(run(*inputs)))
