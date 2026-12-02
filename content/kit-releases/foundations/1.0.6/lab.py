"""运行课包的三段动作示例并以 JSON 打印每段的结果。"""
import argparse
import json

from examples.basics.motion_values import preview_rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=["python"])
    parser.parse_args()
    print(json.dumps([
        {"action": label, "travel_m": round(travel, 6), "yaw_rad": round(yaw, 6)}
        for label, travel, yaw in preview_rows("left", 0.8)
    ]))
