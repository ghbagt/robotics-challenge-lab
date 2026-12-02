"""Rebuild the synthetic fixtures, diagrams' raster examples and expected measurements."""
import argparse
import hashlib
import json
from pathlib import Path

import cv2
import numpy as np

from pipeline import analyze, png_bytes
from replay import evaluate

FIXTURES = Path(__file__).resolve().parent / "fixtures"
VISION = FIXTURES / "vision"
SIZE = (180, 320)
SCENES = {
    "reference": {"ball": (96, 96)},
    "right": {"ball": (133, 96)},
    "dark-ball": {"ball": (96, 96), "dim": True},
    "no-ball": {},
    "occluded": {"ball": (96, 96), "occlusion": True},
    "vertical": {"ball": (96, 96), "vertical": True},
    "glare": {"ball": (96, 96), "glare": True},
    "line-pair": {"ball": (96, 96), "double_line": True},
    "ambiguous-ball": {"ball": (96, 96), "double_ball": True},
    "above-roi": {"ball": (96, 96), "outside_roi": True},
}
ARTIFACTS = {
    "reference": ("red-mask", "white-mask", "overlay"),
    "occluded": ("overlay",),
    "glare": ("white-mask",),
}


def draw(name, options):
    height, width = SIZE
    frame = np.full((height, width, 3), (33, 37, 42), dtype=np.uint8)
    if options.get("glare"):
        cv2.rectangle(frame, (12, 59), (306, 160), (250, 250, 250), -1)
    end_x = 194 if options.get("vertical") else 218
    cv2.line(frame, (194, 18), (end_x, 176), (232, 233, 233), 7, cv2.LINE_8)
    if options.get("double_line"):
        cv2.line(frame, (251, 20), (263, 176), (232, 233, 233), 7, cv2.LINE_8)
    if options.get("occlusion"):
        cv2.rectangle(frame, (180, 103), (223, 135), (33, 37, 42), -1)
    if options.get("outside_roi"):
        cv2.line(frame, (88, 2), (87, 54), (250, 250, 250), 12, cv2.LINE_8)
    if options.get("ball"):
        x, y = options["ball"]
        value = 55 if options.get("dim") else 235
        colors = cv2.cvtColor(np.asarray([[(4, 228, value), (176, 228, value)]], dtype=np.uint8),
                             cv2.COLOR_HSV2BGR)[0]
        y_grid, x_grid = np.ogrid[:height, :width]
        circle = (x_grid - x) ** 2 + (y_grid - y) ** 2 <= 24 * 24
        frame[circle & (x_grid <= x)] = colors[0]
        frame[circle & (x_grid > x)] = colors[1]
        if options.get("double_ball"):
            cv2.circle(frame, (47, 128), 23, [int(channel) for channel in colors[0]], -1)
    index = list(SCENES).index(name)
    cv2.circle(frame, (6 + index * 4, 7), 1, (120, 120, 120), -1)
    return frame


def check_image(path, image):
    payload = np.frombuffer(path.read_bytes(), dtype=np.uint8)
    if not np.array_equal(cv2.imdecode(payload, cv2.IMREAD_UNCHANGED), image):
        raise ValueError(f"Different image pixels: {path.name}")


def save_result(path, value, check):
    if check:
        if json.loads(path.read_text(encoding="utf-8")) != value:
            raise ValueError(f"Different expected result: {path.name}")
    else:
        path.write_text(json.dumps(value, sort_keys=True, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    frames, artifacts = VISION / "frames", VISION / "artifacts"
    reports = {}
    try:
        if (cv2.__version__, np.__version__) != ("4.11.0", "2.2.6"):
            raise ValueError("Use the pinned versions from requirements-vision.lock")
        for directory in (frames, artifacts):
            if not args.check:
                directory.mkdir(parents=True, exist_ok=True)
        for name, details in SCENES.items():
            image = draw(name, details)
            path = frames / (name + ".png")
            if args.check:
                check_image(path, image)
            else:
                path.write_bytes(png_bytes(image))
            report, images = analyze(image)
            report["source_sha256"] = hashlib.sha256(path.read_bytes()).hexdigest()
            reports[name] = report
            for artifact in ARTIFACTS.get(name, ()):
                target = artifacts / (name + "-" + artifact + ".png")
                if args.check:
                    check_image(target, images[artifact])
                else:
                    target.write_bytes(png_bytes(images[artifact]))
        save_result(VISION / "measurements.json", reports, args.check)
        recording = json.loads((FIXTURES / "recording.json").read_text(encoding="utf-8"))
        save_result(FIXTURES / "recording-expected.json", evaluate(recording, reports), args.check)
        if args.check:
            print(f"Verified {len(reports)} synthetic source images and {sum(map(len, ARTIFACTS.values()))} artifacts")
    except (ValueError, OSError, cv2.error) as error:
        parser.exit(2, f"Fixture check failed: {error}\n")


if __name__ == "__main__":
    main()
