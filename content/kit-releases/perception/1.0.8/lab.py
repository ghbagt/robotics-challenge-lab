"""在无 ROS 的电脑检查本章三帧 Twist 示例的输出格式。"""
import argparse
import json

SAMPLES = ((0.05, 0.0), (0.0, -0.12), (0.0, 0.0))


def summarize(forward, yaw):
    return f"vx={forward:+.2f} m/s   wz={yaw:+.2f} rad/s"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=["ros"])
    parser.parse_args()
    print(json.dumps([summarize(*sample) for sample in SAMPLES]))
