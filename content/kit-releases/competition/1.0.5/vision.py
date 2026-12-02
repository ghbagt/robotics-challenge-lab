"""Read-only LAB observations from BGR camera images, with no device interface."""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np

THRESHOLDS = {
    "red": ((75, 145, 100), (150, 235, 235)),
    "light_blue": ((45, 90, 45), (210, 160, 95)),
    "yellow": ((120, 20, 140), (255, 150, 255)),
}
MIN_AREA = 150


def load_image(path):
    data = np.frombuffer(path.read_bytes(), dtype=np.uint8)
    if not data.size:
        raise ValueError("Empty image")
    frame = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if frame is None:
        raise ValueError("Could not decode the image")
    return frame


def describe(contour, area):
    perimeter = cv2.arcLength(contour, True)
    vertices = len(cv2.approxPolyDP(contour, 0.03 * perimeter, True))
    circularity = 4 * np.pi * area / perimeter ** 2
    if vertices == 3:
        shape = "triangle"
    elif vertices == 4:
        shape = "quadrilateral"
    elif vertices >= 5 and circularity >= 0.75:
        shape = "circle"
    else:
        shape = "other"
    x, y, width, height = cv2.boundingRect(contour)
    return {
        "shape": shape,
        "area_px": area,
        "bounds_xywh": [x, y, width, height],
        "center_xy": [x + width // 2, y + height // 2],
    }


def assess(frame, roi_top=0.25):
    if frame is None or frame.ndim != 3 or frame.shape[2] != 3 or not 0 <= roi_top < 1:
        raise ValueError("A BGR image and an ROI top between 0 (inclusive) and 1 are required")
    height, width = frame.shape[:2]
    top = int(height * roi_top)
    area = cv2.cvtColor(frame[top:, :], cv2.COLOR_BGR2LAB)
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))
    detections, ambiguous = {}, []
    for color, bounds in THRESHOLDS.items():
        mask = cv2.inRange(area, np.array(bounds[0]), np.array(bounds[1]))
        cleaned = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)
        contours, _ = cv2.findContours(cleaned, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE, offset=(0, top))
        candidates = sorted(((cv2.contourArea(contour), contour) for contour in contours),
                            key=lambda result: result[0], reverse=True)
        if not candidates or candidates[0][0] < MIN_AREA:
            continue
        if len(candidates) > 1 and candidates[1][0] >= max(MIN_AREA, candidates[0][0] * 0.65):
            ambiguous.append(color)
            continue
        largest, contour = candidates[0]
        detections[color] = describe(contour, largest)
    return {"frame_wh": [width, height], "roi_top_px": top, "detections": detections, "ambiguous": ambiguous}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path)
    parser.add_argument("--roi-top", type=float, default=0.25)
    args = parser.parse_args()
    try:
        print(json.dumps(assess(load_image(args.image), args.roi_top), indent=2))
    except (OSError, ValueError) as error:
        parser.exit(2, f"Cannot measure image: {error}\n")


if __name__ == "__main__":
    main()
