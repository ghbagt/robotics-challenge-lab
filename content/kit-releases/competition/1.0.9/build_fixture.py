"""Create reproducible synthetic point-ball images and run the OpenCV detector."""

import argparse
import hashlib
import json
from pathlib import Path

from vision import SIZE, find_ball, find_goal, read_image, vision_modules


BLUEPRINT = Path(__file__).parent / "fixtures" / "blueprint.json"


def render_case(case):
    cv2, np = vision_modules()
    width, height = SIZE
    background = np.random.default_rng(case["seed"]).integers(34, 53, (height, width), dtype=np.uint8)
    image = cv2.cvtColor(background, cv2.COLOR_GRAY2BGR)
    cv2.line(image, (20, 222), (315, 203), (80, 80, 80), 3)
    for item in case["objects"]:
        hsv = np.array([[item["hsv"]]], dtype=np.uint8)
        color = tuple(int(channel) for channel in cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR)[0, 0])
        if item["shape"] == "circle":
            cv2.circle(image, tuple(item["center"]), item["radius"], color, -1)
        elif item["shape"] == "rect":
            cv2.rectangle(image, tuple(item["from"]), tuple(item["to"]), color, -1)
        else:
            raise ValueError(f"Unknown shape: {item['shape']}")
    return image


def generate(blueprint, output):
    cv2, np = vision_modules()
    cases = blueprint["cases"]
    (output / "frames").mkdir(parents=True)
    results = {}
    for key, case in cases.items():
        image = render_case(case)
        target = output / "frames" / (key + ".png")
        ok, encoded = cv2.imencode(".png", image)
        if not ok:
            raise ValueError(f"Failed to encode {key}")
        target.write_bytes(encoded.tobytes())
        actual = read_image(target)
        result = find_ball(actual) if case["kind"] == "ball" else find_goal(actual)
        results[key] = {**result, "image_sha256": hashlib.sha256(target.read_bytes()).hexdigest()}
    report = {"source": "synthetic_course_fixture", "width_px": SIZE[0], "height_px": SIZE[1],
              "versions": {"opencv": cv2.__version__, "numpy": np.__version__}, "cases": results}
    (output / "detections.json").write_bytes((json.dumps(report, indent=2, ensure_ascii=True) + "\n").encode())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True, help="a new local output directory")
    args = parser.parse_args()
    try:
        if args.output.exists():
            raise ValueError("Choose a new output directory")
        generate(json.loads(BLUEPRINT.read_text(encoding="utf-8")), args.output)
    except (OSError, ValueError) as error:
        parser.exit(2, f"Fixture generation failed: {error}\n")


if __name__ == "__main__":
    main()
