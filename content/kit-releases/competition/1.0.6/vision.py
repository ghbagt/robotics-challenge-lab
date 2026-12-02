"""Measure color-marker contours in a single saved BGR image."""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np

COLOR_INTERVALS = {
    "red": ((85, 164, 145), (125, 202, 184)),
    "blue": ((117, 114, 63), (154, 146, 95)),
    "green": ((147, 51, 169), (189, 85, 207)),
    "purple": ((85, 175, 66), (123, 210, 101)),
}
AREA_CUTOFF_PX = 500


def measure(frame, color, *, limit_red_roi=False):
    if color not in COLOR_INTERVALS:
        raise ValueError("Use a listed target color")
    if frame is None or frame.ndim != 3 or frame.shape[2] != 3:
        raise ValueError("Use a BGR image")
    height, width = frame.shape[:2]
    top, bottom = (0, height) if color == "red" and not limit_red_roi else (height // 10, 9 * height // 10)
    lab = cv2.cvtColor(frame, cv2.COLOR_BGR2LAB)
    lower, upper = COLOR_INTERVALS[color]
    mask = cv2.inRange(lab, lower, upper)
    mask[:top] = 0
    mask[bottom:] = 0
    kernel = np.ones((5, 5), dtype=np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    area = 0.0
    center = None
    if contours:
        largest = max(contours, key=cv2.contourArea)
        area = cv2.contourArea(largest)
        if area > AREA_CUTOFF_PX:
            moments = cv2.moments(largest)
            center = [int(moments["m10"] / moments["m00"]), int(moments["m01"] / moments["m00"])]
    return {"color": color, "frame_wh": [width, height], "roi_y_px": [top, bottom], "area_px2": area, "center_px": center}


def read_image(path):
    encoded = np.frombuffer(path.read_bytes(), dtype=np.uint8)
    frame = cv2.imdecode(encoded, cv2.IMREAD_COLOR) if encoded.size else None
    if frame is None:
        raise ValueError("Cannot decode input image")
    return frame


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path)
    parser.add_argument("--color", choices=COLOR_INTERVALS, required=True)
    parser.add_argument("--limit-red-roi", action="store_true")
    args = parser.parse_args()
    try:
        result = measure(read_image(args.image), args.color, limit_red_roi=args.limit_red_roi)
        print(json.dumps(result, sort_keys=True))
    except (OSError, ValueError) as error:
        parser.exit(2, f"Cannot measure scene: {error}\n")


if __name__ == "__main__":
    main()
