"""计算一次前进、转向、停车的理想运动量。"""
import argparse
import math


VELOCITY = {
    "forward": (0.05, 0.0),
    "left": (0.0, 0.15),
    "right": (0.0, -0.15),
    "stop": (0.0, 0.0),
}


def nominal_change(velocity, seconds):
    vx, wz = velocity
    return vx * seconds, wz * seconds


def preview_rows(turn, seconds):
    for label in ("forward", turn, "stop"):
        travel, yaw = nominal_change(VELOCITY[label], seconds)
        yield label, travel, yaw


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--turn", choices=("left", "right"), default="left")
    parser.add_argument("--seconds", type=float, default=0.8, help="每段动作的秒数")
    options = parser.parse_args()
    if not math.isfinite(options.seconds) or options.seconds <= 0:
        parser.error("--seconds 需要有限的正数")
    for label, travel, yaw in preview_rows(options.turn, options.seconds):
        print(f"{label}: travel={travel:.3f} m, yaw={yaw:.3f} rad")


if __name__ == "__main__":
    main()
