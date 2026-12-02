"""Build deterministic synthetic sprint images and digest-bound derived observations."""

import argparse
import hashlib
import json
from pathlib import Path
from statistics import median
from time import perf_counter_ns

import cv2
import numpy as np

from lane import HEIGHT, WIDTH, assess_image


ARCHIVE = Path(__file__).with_name("fixtures") / "vision"
SCENES = (
    ("center", 0, "both", False), ("left", -22, "both", False), ("right", 22, "both", False),
    ("one-edge", -14, "left", False), ("reflection", 0, "both", True), ("reacquired", 3, "both", False),
    ("stripe-a", 6, "both", True), ("stripe-b", 4, "both", True), ("stripe-c", 2, "both", True),
    ("stopped", 1, "both", False), ("blank", 0, "none", False),
    ("bright", 0, "none", False), ("yellow-distractor", 0, "none", False),
)


def draw(name, shift, lines, stripe, index):
    brightness = 235 if name == "bright" else 42
    image = np.full((HEIGHT, WIDTH, 3), brightness, dtype=np.uint8)
    if lines in ("both", "left"):
        cv2.line(image, (133 + shift, 57), (108 + shift, 160), (226, 226, 226), 6, cv2.LINE_8)
    if lines == "both":
        cv2.line(image, (187 + shift, 57), (212 + shift, 160), (226, 226, 226), 6, cv2.LINE_8)
    if stripe:
        cv2.rectangle(image, (55, 119 + (index % 3)), (265, 124 + (index % 3)), (233, 233, 233), -1)
    if name == "yellow-distractor":
        cv2.line(image, (132, 68), (119, 155), (0, 202, 250), 9, cv2.LINE_8)
    # Dots above the region of interest identify two otherwise similar synthetic exposures.
    cv2.circle(image, (9 + index * 4, 9), 2, (120, 120, 120), -1)
    return image


def measure():
    if (cv2.__version__, np.__version__) != ("4.11.0", "2.2.6"):
        raise ValueError("Use OpenCV 4.11.0 with NumPy 2.2.6 from requirements-vision.lock")
    results, frames = {}, {}
    for index, (name, shift, lines, stripe) in enumerate(SCENES):
        image = draw(name, shift, lines, stripe, index)
        okay, encoded = cv2.imencode(".png", image, [cv2.IMWRITE_PNG_COMPRESSION, 3])
        if not okay:
            raise ValueError(f"Cannot encode synthetic scene {name}")
        data = encoded.tobytes()
        frames[name] = data
        results[name] = {"sha256": hashlib.sha256(data).hexdigest(), **assess_image(image)}
    return results, frames


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true", help="Compare generated images and outputs with shipped fixtures")
    cli.add_argument("--benchmark", action="store_true", help="Print a local diagnostic median after warm-up")
    args = cli.parse_args()
    results, frames = measure()
    if args.check:
        shipped = json.loads((ARCHIVE / "observations.json").read_text(encoding="utf-8"))
        if results.keys() != shipped.keys():
            cli.exit(1, "Synthetic observation names differ from the shipped output\n")
        for index, (name, shift, lines, stripe) in enumerate(SCENES):
            data = (ARCHIVE / "frames" / (name + ".png")).read_bytes()
            if hashlib.sha256(data).hexdigest() != shipped[name]["sha256"]:
                cli.exit(1, f"Shipped PNG digest differs for {name}\n")
            shipped_image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
            if not np.array_equal(shipped_image, draw(name, shift, lines, stripe, index)):
                cli.exit(1, f"Synthetic pixels differ for {name}\n")
            measured = {key: value for key, value in results[name].items() if key != "sha256"}
            expected = {key: value for key, value in shipped[name].items() if key != "sha256"}
            if measured != expected:
                cli.exit(1, f"Synthetic observations differ for {name}\n")
        print(f"PNG and observation checks passed for {len(frames)} synthetic frames")
    else:
        (ARCHIVE / "frames").mkdir(parents=True, exist_ok=True)
        for name, data in frames.items():
            (ARCHIVE / "frames" / (name + ".png")).write_bytes(data)
        (ARCHIVE / "observations.json").write_text(json.dumps(results, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    if args.benchmark:
        samples = []
        for index in range(33):
            name, shift, lines, stripe = SCENES[index % len(SCENES)]
            image = draw(name, shift, lines, stripe, index)
            start = perf_counter_ns()
            assess_image(image)
            if index >= 3:
                samples.append((perf_counter_ns() - start) / 1_000_000)
        print(json.dumps({"measured_frames": len(samples), "median_cpu_ms": round(median(samples), 3)}))


if __name__ == "__main__":
    main()
