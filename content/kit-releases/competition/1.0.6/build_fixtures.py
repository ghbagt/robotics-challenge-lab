"""Generate deterministic classroom markers and trace cases from their observations."""
import argparse
import hashlib
import json
from pathlib import Path

import cv2
import numpy as np

from vision import measure, read_image, COLOR_INTERVALS

ROOT = Path(__file__).resolve().parent / "fixtures"
FRAME_DIR = ROOT / "vision" / "frames"
PIXELS = {"red": (40, 42, 180), "blue": (210, 129, 26), "green": (38, 182, 53), "purple": (170, 38, 158)}
SCENES = {
    "red-a": ("red", 80, 92, 15), "red-b": ("red", 105, 102, 16), "red-jump": ("red", 155, 102, 17),
    "blue-a": ("blue", 124, 88, 16), "blue-b": ("blue", 133, 92, 16),
    "green-a": ("green", 87, 106, 18), "green-b": ("green", 93, 109, 18),
    "purple-a": ("purple", 162, 116, 16), "purple-b": ("purple", 174, 119, 17),
    "red-border": ("red", 130, 9, 16), "blue-border": ("blue", 130, 9, 16),
    "blue-noise": ("blue", 95, 75, 7), "blind-a": None, "blind-b": None, "blind-c": None,
}


def draw(name, feature):
    frame = np.full((180, 320, 3), (24, 29, 35), dtype=np.uint8)
    if feature is not None:
        color, x, y, radius = feature
        cy = 7 if name.endswith("border") else radius
        cv2.rectangle(frame, (x - radius * 2, y - cy), (x + radius * 2, y + cy), PIXELS[color], -1)
    index = list(SCENES).index(name)
    cv2.circle(frame, (4 + index * 4, 4), 1, (122, 122, 122), -1)
    return frame


def append(events, name, time, event, **fields):
    events.append({"run_id": name, "at_ms": time, "event": event, **fields})


def fixtures():
    lost = {"stage": "go_around", "frames": [
        {"at_ms": 0, "sample": "red-a"}, {"at_ms": 100, "sample": "red-b"},
        {"at_ms": 160, "sample": "red-jump"}, {"at_ms": 800, "sample": "blind-a"},
        {"at_ms": 3099, "sample": "blind-b"}, {"at_ms": 3100, "sample": "blind-c"},
    ]}
    course = {"run_id": "offline-normal", "events": []}
    events, name = course["events"], course["run_id"]
    append(events, name, 0, "preflight", safe=True)
    for index, (stage, color) in enumerate([("go_around", "red"), ("hurdles", "blue"),
                                            ("stairs", "green"), ("prop_delivery", "purple"),
                                            ("transition", None), ("card_match", None)]):
        start = 100 + index * 650
        if color:
            append(events, name, start, "frame", sample=color + "-a")
            append(events, name, start + 100, "frame", sample=color + "-b")
        append(events, name, start + 170, "start", stage=stage)
        append(events, name, start + 475, "check", stage=stage, visible_result=True)
    append(events, name, 4200, "stop", confirmed=True)
    interrupted = {"run_id": "offline-timeout", "events": []}
    events, name = interrupted["events"], interrupted["run_id"]
    append(events, name, 0, "preflight", safe=True)
    append(events, name, 50, "frame", sample="red-a")
    append(events, name, 800, "frame", sample="blind-a")
    append(events, name, 3000, "frame", sample="blind-b")
    append(events, name, 3200, "stop", confirmed=True)
    return {ROOT / "lost-target.json": lost, ROOT / "course-normal.json": course,
            ROOT / "course-fault.json": interrupted}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if (cv2.__version__, np.__version__) != ("4.11.0", "2.2.6"):
        parser.exit(2, "Install the locked OpenCV and NumPy versions\n")
    if not args.check:
        FRAME_DIR.mkdir(parents=True, exist_ok=True)
    measurements = {}
    for name, feature in SCENES.items():
        image = draw(name, feature)
        destination = FRAME_DIR / (name + ".png")
        if args.check:
            if not np.array_equal(read_image(destination), image):
                parser.exit(2, f"Image differs: {name}\n")
        else:
            ok, data = cv2.imencode(".png", image, [cv2.IMWRITE_PNG_COMPRESSION, 3])
            if not ok:
                parser.exit(2, f"Cannot encode {name}\n")
            destination.write_bytes(data.tobytes())
        measurements[name] = {key: measure(image, key) for key in COLOR_INTERVALS}
        measurements[name]["sha256"] = hashlib.sha256(destination.read_bytes()).hexdigest()
    outputs = {FRAME_DIR.parent / "observations.json": measurements, **fixtures()}
    for path, value in outputs.items():
        if args.check:
            if json.loads(path.read_text(encoding="utf-8")) != value:
                parser.exit(2, f"Review {path.name}\n")
        else:
            path.write_text(json.dumps(value, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    if args.check:
        print(f"Verified {len(measurements)} synthetic images and {len(outputs) - 1} traces")


if __name__ == "__main__":
    main()
