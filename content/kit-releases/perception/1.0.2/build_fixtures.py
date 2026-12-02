"""Generate and recheck exact labels, sample images and CPU outputs for the teaching model."""
import argparse
import hashlib
import json

import cv2
import numpy as np

from dataset import held_out
from infer import DEFAULT_MODEL, DEFAULT_INFO, ROOT, annotation, evaluate, load_weights, write_png
from metrics import match, population

DEMO = ROOT / "fixtures" / "demo"


def save(path, data, check):
    if check:
        if json.loads(path.read_text(encoding="utf-8")) != data:
            raise ValueError(f"Reference differs: {path.name}")
    else:
        path.write_text(json.dumps(data, sort_keys=True, indent=2) + "\n", encoding="utf-8")


def image_fixture(path, image, check):
    if check:
        actual = cv2.imdecode(np.frombuffer(path.read_bytes(), dtype=np.uint8), cv2.IMREAD_COLOR)
        if not np.array_equal(actual, image):
            raise ValueError(f"Fixture pixels differ: {path.name}")
    else:
        write_png(path, image)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    try:
        if (cv2.__version__, np.__version__) != ("4.11.0", "2.2.6"):
            raise ValueError("Use the pinned OpenCV and NumPy in requirements-yolo.lock")
        known_digest = json.loads(DEFAULT_INFO.read_text(encoding="utf-8"))["sha256"]
        model, checksum = load_weights(DEFAULT_MODEL, known_digest)
        frames, outputs = DEMO / "frames", DEMO / "outputs"
        if not args.check:
            frames.mkdir(parents=True, exist_ok=True)
            outputs.mkdir(parents=True, exist_ok=True)
        reports = {}
        for key, image, labels in held_out():
            source = frames / (key + ".png")
            image_fixture(source, image, args.check)
            predictions = evaluate(image, model)
            image_fixture(outputs / (key + ".png"), annotation(image, predictions), args.check)
            reports[key] = {"input_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
                            "annotation": labels, "result": predictions,
                            "evidence": match(predictions["detections"], labels)}
        save(DEMO / "measurements.json", {"model_sha256": checksum, "scenes": reports}, args.check)
        save(DEMO / "metrics.json", {"model_sha256": checksum, **population(model)}, args.check)
        if args.check:
            print(f"Verified {len(reports)} source and {len(reports)} annotated images, 48 held-out scenes")
    except (OSError, ValueError, KeyError, cv2.error) as error:
        parser.exit(2, f"Cannot verify fixtures: {error}\n")


if __name__ == "__main__":
    main()
