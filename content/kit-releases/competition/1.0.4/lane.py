"""Offline Mini Pi+ RGB lane observations using local PNG/JPEG images."""

import argparse
import json
from pathlib import Path
from statistics import median

import cv2
import numpy as np


WIDTH, HEIGHT = 320, 180
REGION_TOP, REGION_BOTTOM = int(0.35 * HEIGHT), int(0.88 * HEIGHT)
MIN_HITS, CAPTURED_LANE_WIDTH = 3, 80


def white_mask(frame):
    if frame is None or frame.ndim != 3 or frame.shape[2] != 3:
        raise ValueError("This exercise expects a three-channel BGR image")
    image = cv2.resize(frame, (WIDTH, HEIGHT), interpolation=cv2.INTER_AREA)
    region = image[REGION_TOP:REGION_BOTTOM, :]
    _, saturation, value = cv2.split(cv2.cvtColor(region, cv2.COLOR_BGR2HSV))
    lightness, red_green, blue_yellow = cv2.split(cv2.cvtColor(region, cv2.COLOR_BGR2LAB))
    value_floor = max(150, int(np.percentile(value, 75)))
    hsv_white = (saturation < 70) & (value > value_floor)
    lab_white = ((lightness > 175) & (np.abs(red_green.astype(np.int16) - 128) < 28)
                 & (np.abs(blue_yellow.astype(np.int16) - 128) < 28))
    mask = np.where(hsv_white | lab_white, 255, 0).astype(np.uint8)
    kernel = np.ones((3, 3), dtype=np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
    whole = np.zeros((HEIGHT, WIDTH), dtype=np.uint8)
    whole[REGION_TOP:REGION_BOTTOM] = mask
    return whole


def edge_centres(row):
    values = np.pad((row > 0).astype(np.int8), 1)
    borders = np.diff(values)
    starts, ends = np.flatnonzero(borders == 1), np.flatnonzero(borders == -1)
    segments = [(start, end) for start, end in zip(starts, ends, strict=True) if 3 <= end - start <= 18]
    centres = [(int(start) + int(end) - 1) / 2 for start, end in segments]
    left = max((x for x in centres if x < WIDTH / 2), default=None)
    right = min((x for x in centres if x >= WIDTH / 2), default=None)
    return left, right


def finish_rows(mask):
    region = mask[int(.50 * HEIGHT):int(.88 * HEIGHT), int(.15 * WIDTH):int(.85 * WIDTH)]
    run = peak = 0
    for coverage in np.mean(region > 0, axis=1):
        run = run + 1 if coverage > .45 else 0
        peak = max(peak, run)
    return peak


def assess_image(frame):
    mask = white_mask(frame)
    glare = np.mean(mask[REGION_TOP:REGION_BOTTOM] > 0) >= .65
    pairs, left_only, right_only = [], [], []
    for y in np.linspace(REGION_TOP + 5, REGION_BOTTOM - 6, 12, dtype=int):
        # A thin reflection or terminal line can cover this scan row.
        if np.mean(mask[y] > 0) > .45:
            continue
        left, right = edge_centres(mask[y])
        if left is not None and right is not None:
            if right - left >= 35:
                pairs.append((left + right) / 2)
        elif left is not None:
            left_only.append(left)
        elif right is not None:
            right_only.append(right)
    centre = None
    lane = "unavailable"
    if not glare:
        if len(pairs) >= MIN_HITS:
            lane, centre = "paired", median(pairs)
        elif len(left_only) >= MIN_HITS and not right_only and not pairs:
            lane, centre = "left_only", median(left_only) + CAPTURED_LANE_WIDTH / 2
        elif len(right_only) >= MIN_HITS and not left_only and not pairs:
            lane, centre = "right_only", median(right_only) - CAPTURED_LANE_WIDTH / 2
    rows = finish_rows(mask)
    return {
        "lane": lane, "offset_px": None if centre is None else round(centre - WIDTH / 2, 2),
        "paired_rows": len(pairs), "finish_rows": rows,
        "finish_hint": lane == "paired" and rows >= 4,
        "glare": bool(glare),
    }


def read_image(path):
    payload = np.frombuffer(path.read_bytes(), dtype=np.uint8)
    if not payload.size:
        raise ValueError(f"Image is empty: {path.name}")
    image = cv2.imdecode(payload, cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError(f"Cannot decode image: {path.name}")
    return image


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("image", type=Path)
    args = cli.parse_args()
    try:
        print(json.dumps(assess_image(read_image(args.image)), indent=2))
    except (ValueError, OSError) as error:
        cli.exit(2, f"{error}\n")


if __name__ == "__main__":
    main()
