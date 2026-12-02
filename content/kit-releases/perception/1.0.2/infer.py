"""Run a learned grid on one local image and export checkable detections."""
import argparse
import hashlib
import json
from pathlib import Path

import cv2
import numpy as np

from detector import decode, forward, load_weights, pad_image, pooled_features
from lab import boxes

ROOT = Path(__file__).resolve().parent
DEFAULT_MODEL = ROOT / "model" / "synthetic-grid.npz"
DEFAULT_INFO = ROOT / "model" / "info.json"
DEFAULT_CONFIDENCE = 0.6


def read_image(path):
    data = path.read_bytes()
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR) if data else None
    if image is None:
        raise ValueError("Could not decode this local image")
    return data, image


def evaluate(image, learned, confidence=DEFAULT_CONFIDENCE, overlap_limit=0.45):
    if not 0 <= confidence <= 1 or not 0 <= overlap_limit <= 1:
        raise ValueError("Confidence and IoU thresholds must be 0–1")
    net, geometry = pad_image(image)
    _, values = forward(pooled_features(net), learned)
    rows = decode(values, geometry, image.shape, floor=confidence)
    retained = boxes({"detections": rows, "min_confidence": confidence, "min_overlap": overlap_limit})
    by_id = {row["id"]: row for row in rows}
    return {"detections": [by_id[key] for key in retained["ids"]], "retained": retained["kept"],
            "before_nms": len(rows), "input_wh": [int(net.shape[1]), int(net.shape[0])],
            "source_wh": [int(image.shape[1]), int(image.shape[0])], "min_confidence": confidence,
            "max_same_class_iou": overlap_limit}


def annotation(image, result):
    marked = image.copy()
    height, width = marked.shape[:2]
    for row in result["detections"]:
        x0, y0, x1, y1 = (round(value) for value in row["xyxy"])
        cv2.rectangle(marked, (x0, y0), (min(width - 1, x1 - 1), min(height - 1, y1 - 1)), (54, 219, 250), 1)
        text = row["label"] + " " + str(round(row["confidence"], 2))
        cv2.putText(marked, text, (max(0, min(x0, width - 73)), max(9, y0 - 4)),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.31, (54, 219, 250), 1, cv2.LINE_AA)
    return marked


def write_png(path, image):
    success, data = cv2.imencode(".png", image, [cv2.IMWRITE_PNG_COMPRESSION, 3])
    if not success:
        raise ValueError("Cannot encode PNG")
    path.write_bytes(data.tobytes())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path)
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL, help="trained locally from this same course architecture")
    parser.add_argument("--confidence", type=float, default=DEFAULT_CONFIDENCE)
    parser.add_argument("--iou", type=float, default=0.45)
    parser.add_argument("--out-dir", type=Path, help="new directory for annotated.png and report.json")
    args = parser.parse_args()
    try:
        source_data, photo = read_image(args.image)
        known_digest = None
        if args.model.resolve() == DEFAULT_MODEL.resolve():
            known_digest = json.loads(DEFAULT_INFO.read_text(encoding="utf-8"))["sha256"]
        learned, model_sha = load_weights(args.model, known_digest)
        result = evaluate(photo, learned, args.confidence, args.iou)
        result.update(source_sha256=hashlib.sha256(source_data).hexdigest(), model_sha256=model_sha)
        text = json.dumps(result, sort_keys=True, indent=2) + "\n"
        if args.out_dir:
            args.out_dir.mkdir()
            write_png(args.out_dir / "annotated.png", annotation(photo, result))
            (args.out_dir / "report.json").write_text(text, encoding="utf-8")
        print(text, end="")
    except (OSError, ValueError, KeyError, cv2.error) as error:
        parser.exit(2, f"Cannot run detector: {error}\n")


if __name__ == "__main__":
    main()
