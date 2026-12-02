"""Deterministic examples. Detection fixtures are teaching data, not calibration."""
import colorsys
from math import atan2, degrees, isfinite


def twist(data):
    x, yaw = float(data["linear_x"]), float(data["angular_z"])
    if not isfinite(x) or not isfinite(yaw):
        raise ValueError("Twist components must be finite")
    return {"linear": [x, 0, 0], "angular": [0, 0, yaw],
            "stopped": x == 0 and yaw == 0}


def pixel_mask(rgb, hue_ranges, s_min, v_min):
    if len(rgb) != 3 or any(not isinstance(v, int) or not 0 <= v <= 255 for v in rgb):
        raise ValueError("invalid RGB pixel")
    h, s, v = colorsys.rgb_to_hsv(*(channel / 255.0 for channel in rgb))
    hue = min(179, round(h * 180))
    return s >= s_min and v >= v_min and any(lo <= hue <= hi for lo, hi in hue_ranges)


def red_centroid(data):
    width, height = data["width"], data["height"]
    if width <= 0 or height <= 0 or width * height != len(data["pixels"]):
        raise ValueError("width and height do not describe input pixels")
    points = [(index % width, index // width) for index, rgb in enumerate(data["pixels"])
              if pixel_mask(rgb, data["hue_ranges"], data["s_min"], data["v_min"])]
    count = len(points)
    return {"selected": count,
            "cx": round(sum(x for x, _ in points) / count, 4) if count else None,
            "cy": round(sum(y for _, y in points) / count, 4) if count else None}


def principal_line(data):
    """Fit an orientation. A vertical line remains finite."""
    points = data["points"]
    if len(points) < 2:
        raise ValueError("at least two points required")
    x = sum(point[0] for point in points) / len(points)
    y = sum(point[1] for point in points) / len(points)
    xx = sum((px - x) ** 2 for px, _ in points)
    yy = sum((py - y) ** 2 for _, py in points)
    xy = sum((px - x) * (py - y) for px, py in points)
    if xx == yy and xy == 0:
        raise ValueError("orientation is ambiguous for these points")
    return {"cx": x, "cy": y, "orientation_deg": round(degrees(atan2(2 * xy, xx - yy) / 2), 4)}


def overlap(first, second):
    a, b, c, d = first
    e, f, g, h = second
    ia = max(0, min(c, g) - max(a, e)) * max(0, min(d, h) - max(b, f))
    union = (c - a) * (d - b) + (g - e) * (h - f) - ia
    return ia / union if union > 0 else 0


def boxes(data):
    ordered = sorted(data["detections"], key=lambda row: -row["confidence"])
    selected = []
    for row in ordered:
        box = row["xyxy"]
        if len(box) != 4 or box[2] <= box[0] or box[3] <= box[1]:
            raise ValueError("xyxy box must have positive area")
        if row["confidence"] < data["min_confidence"]:
            continue
        if any(row["class_id"] == other["class_id"]
               and overlap(box, other["xyxy"]) > data["min_overlap"] for other in selected):
            continue
        selected.append(row)
    return {"kept": len(selected), "ids": [row["id"] for row in selected]}


def route(data):
    directions = ["N", "E", "S", "W"]
    moves = ((0, -1), (1, 0), (0, 1), (-1, 0))
    x, y = data["start"]
    direction = directions.index(data["heading"])
    walls = {tuple(item) for item in data["walls"]}
    targets, plan = data["targets"], data["plan"]
    reached, stopped = 0, False
    if not 1 <= len(plan) <= 18 or not targets:
        raise ValueError("plan and target bounds invalid")
    for index, command in enumerate(plan):
        operation = command["op"]
        if operation == "stop" and index == len(plan) - 1:
            stopped = True
            break
        if operation == "turn" and command.get("degrees") in (-90, 90, 180):
            direction = (direction + command["degrees"] // 90) % 4
            continue
        if operation != "move" or type(command.get("cells")) is not int or not 1 <= command["cells"] <= 5:
            raise ValueError("invalid move, turn or stop")
        dx, dy = moves[direction]
        for _ in range(command["cells"]):
            x, y = x + dx, y + dy
            if not (0 <= x < data["width"] and 0 <= y < data["height"]) or (x, y) in walls:
                return {"success": False, "last_cell": [x, y], "reached": reached, "reason": "blocked"}
            if reached < len(targets) and targets[reached] == [x, y]:
                reached += 1
    passed = stopped and reached == len(targets) and [x, y] == targets[-1]
    return {"success": passed, "last_cell": [x, y], "reached": reached, "reason": "passed" if passed else "incomplete"}


def compare(data):
    image = data["image"]
    baseline = red_centroid({**image, **data["baseline"]})
    changed = red_centroid({**image, **data["variant"]})
    keys = set(data["baseline"]) | set(data["variant"])
    changed_keys = sorted(key for key in keys
                          if data["baseline"].get(key) != data["variant"].get(key))
    return {"baseline": baseline, "variant": changed, "controlled_change": len(changed_keys) == 1,
            "changed_settings": changed_keys}


def observations(data):
    return {"observations": [{"scene": scene["name"], "ball": red_centroid(scene["image"]),
                              "line": principal_line(scene["line"])} for scene in data["scenes"]]}


ENTRIES = {
    'ros': twist,
    'rookie-message': twist,
    'vision-hsv': red_centroid,
    'vision-line': principal_line,
    'vision-yolo': boxes,
    'rookie-route': route,
    'rookie-vision-record': observations,
    'rookie-reproduce': compare,
}

def run(lesson_id, document):
    if not isinstance(document, dict):
        raise ValueError("the fixture must be a JSON object")
    return ENTRIES[lesson_id](document)


def main():
    import argparse
    import json
    from pathlib import Path

    cli = argparse.ArgumentParser(description="Run one robotics teaching laboratory case")
    cli.add_argument("lesson", choices=ENTRIES)
    cli.add_argument("--input", type=Path, help="Use an alternative JSON input instead of the matching fixture")
    options = cli.parse_args()
    fixture = options.input or Path(__file__).with_name("fixtures") / (options.lesson + ".json")
    result = run(options.lesson, json.loads(fixture.read_text(encoding="utf-8")))
    print(json.dumps(result, ensure_ascii=True, sort_keys=True, indent=2))


if __name__ == "__main__":
    main()
