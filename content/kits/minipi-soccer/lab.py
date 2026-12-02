import json
import sys

SAMPLE_H = [[0, 0, 120], [-0.25, 0, 80], [0, 1, -120]]


def ground_point(u, v, h):
    row_x, row_y, row_w = h
    w = row_w[0] * u + row_w[1] * v + row_w[2]
    if abs(w) <= 0.000001:
        return {"x_m": None, "y_m": None}
    x = (row_x[0] * u + row_x[1] * v + row_x[2]) / w
    y = (row_y[0] * u + row_y[1] * v + row_y[2]) / w
    return {"x_m": x, "y_m": y}


def soccer_request(running, stable, ball, min_confidence, max_age_ms):
    if not running:
        return "stop_referee"
    if not stable:
        return "stop_unstable"
    if ball is None:
        return "stop_missing"
    age = ball["age_ms"]
    if age < 0:
        return "stop_clock"
    if age > max_age_ms:
        return "stop_stale"
    if ball["confidence"] < min_confidence:
        return "stop_low_confidence"
    x = ball["x_m"]
    y = ball["y_m"]
    if x is None or y is None or x <= 0:
        return "stop_geometry"
    if x < 0.20:
        return "hold_too_close"
    if y > 0.06:
        return "turn_left"
    if y < -0.06:
        return "turn_right"
    return "approach" if x > 0.45 else "ready_to_kick"


if __name__ == "__main__":
    point = ground_point(440, 420, SAMPLE_H)
    if sys.argv[1:] == ["minipi-soccer-calibration"]:
        print(json.dumps(point))
    elif sys.argv[1:] == ["minipi-soccer-ball"]:
        ball = dict(point, confidence=0.9, age_ms=30)
        action = soccer_request(True, True, ball, 0.6, 100)
        print(json.dumps({"action": action}))
    else:
        sys.exit("用法：lab.py minipi-soccer-calibration 或 lab.py minipi-soccer-ball")
