"""Extract ball or goal-line observations from a local still image."""

import argparse
import json
import math
from pathlib import Path


SIZE = (320, 240)
PURPLE_MIN = (130, 60, 35)
PURPLE_MAX = (165, 255, 255)


def vision_modules():
    try:
        import cv2
        import numpy as np
    except ModuleNotFoundError as error:
        raise ValueError("Install requirements-vision.lock for image processing; recorded fixtures use the standard library") from error
    return cv2, np


def read_image(path):
    cv2, np = vision_modules()
    if path.suffix.lower() not in {".png", ".jpeg", ".jpg"}:
        raise ValueError("Choose a local PNG or JPEG still image")
    data = path.read_bytes()
    if not data:
        raise ValueError("The image is empty")
    try:
        image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    except cv2.error as error:
        raise ValueError("OpenCV could not decode this image") from error
    if image is None:
        raise ValueError("OpenCV could not decode this image")
    height, width = image.shape[:2]
    if width * SIZE[1] != height * SIZE[0]:
        raise ValueError("Use an undistorted 4:3 camera image")
    return cv2.resize(image, SIZE, interpolation=cv2.INTER_AREA) if (width, height) != SIZE else image


def find_ball(image, circularity_floor=0.65):
    cv2, np = vision_modules()
    if not 0 < circularity_floor <= 1:
        raise ValueError("Circularity floor must be in (0, 1]")
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    mask = cv2.inRange(hsv, PURPLE_MIN, PURPLE_MAX)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    accepted = []
    rejected = []
    for contour in contours:
        area = cv2.contourArea(contour)
        perimeter = cv2.arcLength(contour, True)
        if perimeter <= 0:
            continue
        (x, y), radius = cv2.minEnclosingCircle(contour)
        circularity = 4 * math.pi * area / perimeter ** 2
        reasons = []
        if not 40 <= area <= 30_000 or radius < 8:
            reasons.append("size")
        if circularity < circularity_floor:
            reasons.append("circularity")
        if x - radius <= 0 or y - radius <= 0 or x + radius >= SIZE[0] - 1 or y + radius >= SIZE[1] - 1:
            reasons.append("clipped")
        candidate = {"x": round(x, 2), "y": round(y, 2), "radius": round(radius, 2),
                     "area": round(area, 2), "circularity": round(circularity, 4)}
        (rejected if reasons else accepted).append({**candidate, "reasons": reasons} if reasons else candidate)
    rank = lambda item: (-item["area"], item["x"], item["y"])
    accepted.sort(key=rank)
    rejected.sort(key=rank)
    return {"kind": "ball", "detection": accepted[0] if accepted else None, "rejected": rejected}


def find_goal(image):
    cv2, np = vision_modules()
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    pale = cv2.inRange(hsv, (0, 0, 150), (179, 70, 255))
    mask = cv2.bitwise_and(pale, cv2.inRange(gray, 160, 255))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    accepted = []
    rejected = []
    for contour in contours:
        x, y, width, height = cv2.boundingRect(contour)
        candidate = {"x": x + (width - 1) / 2, "y": y + (height - 1) / 2, "width": width,
                     "height": height, "area": cv2.contourArea(contour)}
        if height >= 40 and width <= 22 and height >= 3 * width and candidate["area"] >= 70:
            accepted.append(candidate)
        else:
            rejected.append({**candidate, "reasons": ["vertical_stripe"]})
    rank = lambda item: (-item["area"], item["x"], item["y"])
    accepted.sort(key=rank)
    rejected.sort(key=rank)
    return {"kind": "goal", "detection": accepted[0] if accepted else None, "rejected": rejected}


def preview(image, result):
    cv2, _ = vision_modules()
    copy = image.copy()
    point = result["detection"]
    if point:
        center = (round(point["x"]), round(point["y"]))
        cv2.drawMarker(copy, center, (0, 220, 0), cv2.MARKER_CROSS, 15, 2)
        if result["kind"] == "ball":
            cv2.circle(copy, center, round(point["radius"]), (0, 220, 0), 2)
        else:
            half_x, half_y = point["width"] // 2, point["height"] // 2
            cv2.rectangle(copy, (center[0] - half_x, center[1] - half_y),
                          (center[0] + half_x, center[1] + half_y), (0, 220, 0), 2)
    return copy


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kind", choices=("ball", "goal"))
    parser.add_argument("image", type=Path)
    parser.add_argument("--circularity-floor", type=float, default=0.65)
    parser.add_argument("--preview", type=Path, help="a new PNG path for the annotated image")
    args = parser.parse_args()
    try:
        image = read_image(args.image)
        result = find_ball(image, args.circularity_floor) if args.kind == "ball" else find_goal(image)
        if args.preview:
            cv2, _ = vision_modules()
            ok, encoded = cv2.imencode(".png", preview(image, result))
            if not ok:
                raise ValueError("Could not encode the result")
            with args.preview.open("xb") as output:
                output.write(encoded.tobytes())
    except (OSError, ValueError) as error:
        parser.exit(2, f"Image analysis failed: {error}\n")
    print(json.dumps(result, ensure_ascii=True, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
