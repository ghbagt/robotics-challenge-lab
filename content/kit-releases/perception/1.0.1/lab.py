"""Run the existing small-input vision and line grading examples."""
import colorsys
from math import atan2, degrees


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


def observations(data):
    return {"observations": [{"scene": scene["name"], "ball": red_centroid(scene["image"]),
                              "line": principal_line(scene["line"])} for scene in data["scenes"]]}


ENTRIES = {
    'vision-hsv': red_centroid,
    'vision-line': principal_line,
    'rookie-vision-record': observations,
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
