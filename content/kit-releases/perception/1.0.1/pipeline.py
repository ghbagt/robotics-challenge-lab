"""Extract a red ball and white line from a local BGR image."""
import argparse
import hashlib
import json
from math import atan2, degrees, sqrt
from pathlib import Path

import cv2
import numpy as np

RED_HUES = ((0, 10), (170, 179))
DEFAULT_ROI = 0.32
BALL_MIN_AREA = 120
LINE_MIN_ROWS = 12
LINE_MAX_RESIDUAL = 4.0
LINE_MAX_COVERAGE = 0.35


def read_bytes(path):
    data = path.read_bytes()
    frame = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR) if data else None
    if frame is None:
        raise ValueError("Cannot decode the source image")
    return data, frame


def red_ball(hsv, sat_min, value_min, lower_hue_only=False):
    """Apply both inclusive hue bands, open small noise, and find one ball-like component."""
    raw = np.zeros(hsv.shape[:2], dtype=np.uint8)
    for start, end in RED_HUES[:1] if lower_hue_only else RED_HUES:
        segment = cv2.inRange(hsv, (start, sat_min, value_min), (end, 255, 255))
        raw = cv2.bitwise_or(raw, segment)
    mask = cv2.morphologyEx(raw, cv2.MORPH_OPEN, np.ones((3, 3), dtype=np.uint8))
    components, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    viable = []
    for contour in components:
        area = cv2.contourArea(contour)
        if area < BALL_MIN_AREA:
            continue
        perimeter = cv2.arcLength(contour, True)
        circularity = 4 * np.pi * area / (perimeter * perimeter)
        if circularity >= 0.72:
            viable.append((area, contour))
    viable.sort(reverse=True, key=lambda item: item[0])
    result = {"active_pixels": cv2.countNonZero(mask), "center_px": None, "area_px2": None, "status": "missing"}
    if len(viable) > 1 and viable[1][0] >= 0.7 * viable[0][0]:
        result["status"] = "ambiguous"
    elif viable:
        area, contour = viable[0]
        moments = cv2.moments(contour)
        result.update(center_px=[round(moments[key] / moments["m00"], 2) for key in ("m10", "m01")],
                      area_px2=area, status="ok")
    return result, mask


def row_centers(mask):
    """Find exactly one narrow white run in each useful scan row."""
    points = []
    discarded = 0
    width_limit = max(3, mask.shape[1] // 7)
    for row, line in enumerate(mask):
        changes = np.diff(np.pad((line > 0).astype(np.int8), 1))
        left, right = np.flatnonzero(changes == 1), np.flatnonzero(changes == -1)
        if any(end - start > width_limit for start, end in zip(left, right, strict=True)):
            discarded += 1
            continue
        candidates = [(int(start) + int(end) - 1) / 2 for start, end in zip(left, right, strict=True)
                      if 3 <= end - start <= width_limit]
        if len(candidates) == 1:
            points.append((candidates[0], row))
        elif len(candidates) > 1:
            discarded += 1
    return points, discarded


def white_line(hsv, roi_top):
    """Fit the lane direction from row centers and require support and a small residual."""
    height = hsv.shape[0]
    top = int(height * roi_top)
    mask = cv2.inRange(hsv, (0, 0, 180), (179, 55, 255))
    mask[:top] = 0
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((3, 3), dtype=np.uint8))
    fraction = cv2.countNonZero(mask) / max(1, mask[top:].size)
    estimate = {"status": "missing", "row_support": 0, "discarded_rows": 0, "roi_top_px": top,
                "coverage": round(fraction, 5), "point_px": None, "direction": None, "orientation_deg": None, "rms_px": None}
    if fraction >= LINE_MAX_COVERAGE:
        estimate["status"] = "glare"
        return estimate, mask
    points, discarded = row_centers(mask)
    estimate.update(row_support=len(points), discarded_rows=discarded)
    if len(points) < LINE_MIN_ROWS or points[-1][1] - points[0][1] < 20:
        estimate["status"] = "ambiguous" if discarded >= LINE_MIN_ROWS else "low_support"
        return estimate, mask
    samples = np.asarray(points, dtype=np.float32)
    vx, vy, cx, cy = map(float, cv2.fitLine(samples, cv2.DIST_L2, 0, 0.01, 0.01).ravel())
    if vy < 0:
        vx, vy = -vx, -vy
    offsets = (samples[:, 0] - cx) * vy - (samples[:, 1] - cy) * vx
    rms = sqrt(float(np.mean(offsets * offsets)))
    estimate.update(status="ok" if rms <= LINE_MAX_RESIDUAL else "high_residual", rms_px=round(rms, 3))
    if estimate["status"] == "ok":
        estimate.update(point_px=[round(cx, 3), round(cy, 3)],
                        direction=[round(vx, 5), round(vy, 5)],
                        orientation_deg=round(degrees(atan2(vy, vx)), 3))
    return estimate, mask


def analyze(frame, sat_min=110, value_min=70, roi_top=DEFAULT_ROI, lower_hue_only=False):
    if frame is None or frame.ndim != 3 or frame.shape[2] != 3 or frame.dtype != np.uint8:
        raise ValueError("Use an 8-bit BGR image")
    if not 0 <= sat_min <= 255 or not 0 <= value_min <= 255 or not 0 <= roi_top <= 0.9:
        raise ValueError("S/V values must be 0–255 and ROI top 0–0.9")
    hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
    ball, ball_mask = red_ball(hsv, sat_min, value_min, lower_hue_only)
    line, line_mask = white_line(hsv, roi_top)
    report = {"frame_wh": [frame.shape[1], frame.shape[0]], "ball": ball, "line": line}
    overlay = frame.copy()
    if ball["center_px"] is not None:
        center = tuple(round(value) for value in ball["center_px"])
        cv2.circle(overlay, center, 7, (52, 232, 250), 2, cv2.LINE_AA)
        cv2.drawMarker(overlay, center, (52, 232, 250), cv2.MARKER_CROSS, 18, 2)
    if line["direction"] is not None:
        point = np.asarray(line["point_px"])
        direction = np.asarray(line["direction"])
        extent = max(frame.shape[:2])
        ends = [tuple(np.round(point + factor * extent * direction).astype(int)) for factor in (-1, 1)]
        cv2.line(overlay, *ends, (255, 169, 64), 2, cv2.LINE_AA)
    return report, {"red-mask": ball_mask, "white-mask": line_mask, "overlay": overlay}


def png_bytes(frame):
    success, encoded = cv2.imencode(".png", frame, [cv2.IMWRITE_PNG_COMPRESSION, 3])
    if not success:
        raise ValueError("PNG encoding failed")
    return encoded.tobytes()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path)
    parser.add_argument("--sat-min", type=int, default=110)
    parser.add_argument("--value-min", type=int, default=70)
    parser.add_argument("--roi-top", type=float, default=DEFAULT_ROI)
    parser.add_argument("--lower-hue-only", action="store_true")
    parser.add_argument("--out-dir", type=Path, help="create a new directory for masks and annotated PNG")
    args = parser.parse_args()
    try:
        source, frame = read_bytes(args.image)
        report, artifacts = analyze(frame, args.sat_min, args.value_min, args.roi_top, args.lower_hue_only)
        report["source_sha256"] = hashlib.sha256(source).hexdigest()
        if args.out_dir:
            args.out_dir.mkdir()
            for name, artifact in artifacts.items():
                (args.out_dir / (name + ".png")).write_bytes(png_bytes(artifact))
            (args.out_dir / "report.json").write_text(json.dumps(report, sort_keys=True, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(report, sort_keys=True))
    except (OSError, ValueError, cv2.error) as error:
        parser.exit(2, f"Cannot analyze the image: {error}\n")


if __name__ == "__main__":
    main()
