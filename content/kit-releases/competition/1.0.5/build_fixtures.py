"""Create deterministic synthetic test scenes and structured event replays."""
import argparse
import hashlib
import json
from pathlib import Path

import cv2
import numpy as np

from vision import assess, load_image

FIXTURES = Path(__file__).resolve().parent / "fixtures"
FRAME_DIR = FIXTURES / "vision" / "frames"
COLORS = {"red": (40, 42, 180), "light_blue": (230, 174, 30), "yellow": (32, 205, 220)}
SCENES = {
    "blue": [("light_blue", "quadrilateral", 86, 106, 22)],
    "blue-recovery": [("light_blue", "quadrilateral", 95, 111, 22)],
    "yellow": [("yellow", "triangle", 136, 105, 26)],
    "red-edge": [("red", "quadrilateral", 122, 117, 35)],
    "red-shape": [("red", "circle", 163, 100, 23)],
    "paired-red": [("red", "circle", 79, 116, 24), ("red", "circle", 224, 116, 22)],
    "top-only": [("yellow", "triangle", 144, 20, 15)],
    "noise": [("light_blue", "circle", 46, 81, 3), ("red", "circle", 100, 111, 2)],
    "blank": [],
}


def draw(name, objects):
    frame = np.full((180, 320, 3), fill_value=(24, 29, 35), dtype=np.uint8)
    for color, shape, x, y, size in objects:
        bgr = COLORS[color]
        if shape == "circle":
            cv2.circle(frame, (x, y), size, bgr, -1)
        elif shape == "triangle":
            points = np.array([(x, y - size), (x - size, y + size), (x + size, y + size)])
            cv2.fillConvexPoly(frame, points, bgr)
        else:
            cv2.rectangle(frame, (x - size, y - size // 2), (x + size, y + size // 2), bgr, -1)
    index = list(SCENES).index(name)
    cv2.circle(frame, (10 + index * 5, 7), 2, (110, 110, 110), -1)
    return frame


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, data):
    path.write_text(json.dumps(data, sort_keys=True, indent=2) + "\n", encoding="utf-8")


def add(events, run_id, at_ms, kind, **row):
    events.append({"run_id": run_id, "at_ms": at_ms, "event": kind, **row})


def stages_case(model, run_id, stages, events=None, start_ms=100):
    events = events if events is not None else [{"run_id": run_id, "at_ms": 0, "event": "preflight", "safe": True}]
    for index, (stage, sample) in enumerate(stages, 1):
        deadline = start_ms + index * 400
        command = f"step-{index}"
        add(events, run_id, deadline, "observe", sample=sample, capture_ms=deadline - 10)
        add(events, run_id, deadline + 10, "request", stage=stage, command_id=command)
        add(events, run_id, deadline + 20, "ack", command_id=command)
        add(events, run_id, deadline + 150, "complete", command_id=command, positive=True)
    add(events, run_id, events[-1]["at_ms"] + 30, "stop")
    return {"model": model, "run_id": run_id, "events": events}


def build_cases():
    rospider = [("pillars", "blue"), ("s_path", "yellow"), ("lines", "red-edge"), ("shapes", "red-shape")]
    spider = [("color_target", "blue"), ("edge", "yellow"), ("shape_match", "red-shape")]
    incident_id = "rospider-timeout"
    incident = []
    add(incident, incident_id, 0, "preflight", safe=True)
    add(incident, incident_id, 50, "observe", sample="blue", capture_ms=45)
    add(incident, incident_id, 60, "request", stage="pillars", command_id="lost")
    add(incident, incident_id, 561, "tick")
    add(incident, incident_id, 565, "ack", command_id="lost")
    add(incident, incident_id, 570, "recover", confirmed_stopped=True)
    recovery_id = "rospider-recovery"
    recovery_events = [{**item, "run_id": recovery_id} for item in incident]
    recovery = stages_case("ROSpider", recovery_id, [("pillars", "blue-recovery"), *rospider[1:]], recovery_events, 200)
    add(incident, incident_id, 600, "observe", sample="blue-recovery", capture_ms=592)
    add(incident, incident_id, 615, "request", stage="pillars", command_id="retry")
    add(incident, incident_id, 725, "ack", command_id="retry")
    add(incident, incident_id, 2226, "tick")
    add(incident, incident_id, 2230, "complete", command_id="retry", positive=True)
    add(incident, incident_id, 2240, "stop")
    return {
        "rospider-success": stages_case("ROSpider", "rospider-clean", rospider),
        "spiderpi-success": stages_case("SpiderPi", "spiderpi-clean", spider),
        "rospider-timeout": {"model": "ROSpider", "run_id": incident_id, "events": incident},
        "rospider-recovery": recovery,
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    if (cv2.__version__, np.__version__) != ("4.11.0", "2.2.6"):
        cli.exit(1, "Use the OpenCV and NumPy versions in requirements-vision.lock\n")
    if not args.check:
        FRAME_DIR.mkdir(parents=True, exist_ok=True)
    results = {}
    for name, data in SCENES.items():
        image = draw(name, data)
        path = FRAME_DIR / (name + ".png")
        if args.check:
            if not np.array_equal(image, load_image(path)):
                cli.exit(1, f"Shipped pixels differ for {name}\n")
        else:
            success, encoded = cv2.imencode(".png", image, [cv2.IMWRITE_PNG_COMPRESSION, 3])
            if not success:
                cli.exit(1, f"Cannot encode {name}\n")
            path.write_bytes(encoded.tobytes())
        results[name] = {**assess(image), "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
    target = FRAME_DIR.parent / "observations.json"
    cases = build_cases()
    if args.check:
        if read_json(target) != results or any(read_json(FIXTURES / (name + ".json")) != case for name, case in cases.items()):
            cli.exit(1, "Checked readings or replay cases differ from the archive\n")
        print(f"Verified {len(results)} images and {len(cases)} timelines")
    else:
        write_json(target, results)
        for name, case in cases.items():
            write_json(FIXTURES / (name + ".json"), case)


if __name__ == "__main__":
    main()
