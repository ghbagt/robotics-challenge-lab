"""Measure the same archived course photo in two nested regions."""

import argparse
from hashlib import sha256
import json
from pathlib import Path

import cv2
import numpy as np

from pipeline import png_bytes, read_bytes, row_centers, white_line


ROOT = Path(__file__).resolve().parent


def examine(image, rect):
    if not isinstance(rect, list) or len(rect) != 4 or any(type(value) is not int for value in rect):
        raise ValueError("Use four integer values: x, y, width, height")
    x, y, width, height = rect
    if x < 0 or y < 0 or width < 3 or height < 3 or x + width > image.shape[1] or y + height > image.shape[0]:
        raise ValueError("Region must be wholly inside the teaching crop and at least 3 by 3")
    hsv = cv2.cvtColor(image[y:y + height, x:x + width], cv2.COLOR_BGR2HSV)
    report, mask = white_line(hsv, 0)
    support, _ = row_centers(mask)
    overlay = image.copy()
    cv2.rectangle(overlay, (x, y), (x + width - 1, y + height - 1), (64, 190, 255), 1)
    for u, v in support:
        cv2.circle(overlay, (x + round(u), y + v), 1, (81, 224, 110), -1)
    if report["direction"]:
        point = np.array(report["point_px"]) + (x, y)
        direction = np.array(report["direction"])
        ends = [tuple(np.round(point + direction * step * height).astype(int)) for step in (-1, 1)]
        clipped, first, last = cv2.clipLine(tuple(rect), *ends)
        if clipped:
            cv2.line(overlay, first, last, (204, 72, 181), 2, cv2.LINE_AA)
        report["point_px"] = [round(value, 3) for value in point.tolist()]
    canvas = np.zeros(image.shape[:2], dtype=np.uint8)
    canvas[y:y + height, x:x + width] = mask
    return {**report, "roi_xywh": rect, "point_reference": "classroom_crop"}, canvas, overlay


def compare():
    metadata = json.loads((ROOT / "fixtures/photo-provenance.json").read_text(encoding="utf-8"))
    source, image = read_bytes(ROOT / "fixtures/field-photo.png")
    digest = sha256(source).hexdigest()
    if digest != metadata["classroom"]["png_sha256"] or list(image.shape[1::-1]) != metadata["classroom"]["frame_wh"]:
        raise ValueError("The fixed photo crop differs from the recorded source")
    report = {"scope": "historical_single_photo_pixels", "frame_wh": metadata["classroom"]["frame_wh"],
              "source_sha256": digest, "opencv": cv2.__version__, "cases": {}}
    artifacts = {}
    for name, rect in metadata["regions"].items():
        result, mask, overlay = examine(image, rect)
        report["cases"][name] = result
        artifacts[name + "-mask"] = mask
        artifacts[name + "-overlay"] = overlay
    divider = np.full((image.shape[0], 12, 3), (246, 242, 237), dtype=np.uint8)
    artifacts["comparison"] = cv2.hconcat((artifacts["local-overlay"], divider, artifacts["expanded-overlay"]))
    return report, artifacts


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--out-dir", type=Path, help="new output folder for measurements and overlays")
    args = cli.parse_args()
    try:
        report, artifacts = compare()
        text = json.dumps(report, ensure_ascii=True, sort_keys=True, indent=2) + "\n"
        if args.out_dir:
            args.out_dir.mkdir()
            for name, frame in artifacts.items():
                (args.out_dir / (name + ".png")).write_bytes(png_bytes(frame))
            (args.out_dir / "report.json").write_text(text, encoding="utf-8")
        print(text, end="")
    except (OSError, ValueError, cv2.error) as error:
        cli.exit(2, "Cannot compare the teaching photo: " + str(error) + "\n")


if __name__ == "__main__":
    main()
