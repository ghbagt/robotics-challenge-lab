"""Optional adapter for locally installed Ultralytics and an approved local model."""
import argparse
import json
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description="Generate detection-box fixture from a local image")
    parser.add_argument("weights", type=Path)
    parser.add_argument("image", type=Path)
    args = parser.parse_args()
    if not args.weights.is_file() or not args.image.is_file():
        raise SystemExit("Provide approved local weight and image files")
    from ultralytics import YOLO
    source = YOLO(str(args.weights.resolve())).predict(
        source=str(args.image.resolve()), conf=0.01, iou=0.99, verbose=False
    )[0]
    rows = [{"id": str(index), "xyxy": bounding.tolist(), "confidence": float(score),
             "class_id": int(label)}
            for index, (bounding, score, label) in enumerate(zip(source.boxes.xyxy, source.boxes.conf, source.boxes.cls))]
    print(json.dumps({"detections": rows, "min_confidence": 0.5, "min_overlap": 0.5}, indent=2))


if __name__ == "__main__":
    main()
