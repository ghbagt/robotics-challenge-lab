"""Compare color masks and shape candidates on fixed, local teaching crops."""

import argparse
from hashlib import sha256
import json
from pathlib import Path

import cv2
import numpy as np

from pipeline import RED_HUES, png_bytes, read_bytes, red_ball


ROOT = Path(__file__).resolve().parent
PROVENANCE = ROOT / "fixtures/hsv-provenance.json"
S_MIN, V_MIN = 110, 70


def mask_center(mask):
    moments = cv2.moments(mask, binaryImage=True)
    if not moments["m00"]:
        return None
    return [round(moments[key] / moments["m00"], 3) for key in ("m10", "m01")]


def measure(image, sat_min=S_MIN, low_only=False):
    if type(sat_min) is not int or not 0 <= sat_min <= 255:
        raise ValueError("S must be an integer from 0 to 255")
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    bands = RED_HUES[:1] if low_only else RED_HUES
    raw_counts = [cv2.countNonZero(cv2.inRange(hsv, (lo, sat_min, V_MIN), (hi, 255, 255)))
                  for lo, hi in bands]
    candidate, mask = red_ball(hsv, sat_min, V_MIN, low_only)
    center = mask_center(mask)
    overlay = image.copy()
    selected = mask > 0
    overlay[selected] = cv2.addWeighted(image, 0.60, np.full_like(image, (82, 193, 250)), 0.40, 0)[selected]
    if center:
        cv2.drawMarker(overlay, tuple(round(value) for value in center), (134, 30, 255),
                       cv2.MARKER_CROSS, 24, 2, cv2.LINE_AA)
    return {"hue_bands": [list(band) for band in bands], "sat_min": sat_min, "value_min": V_MIN,
            "raw_pixels_per_band": raw_counts, "mask_pixels": candidate["active_pixels"],
            "mask_centroid_px": center,
            "legacy_shape_candidate": {key: candidate[key] for key in ("status", "center_px", "area_px2")}}, mask, overlay


def read_crop(record):
    payload, image = read_bytes(ROOT / record["asset"])
    if (sha256(payload).hexdigest() != record["png_sha256"] or list(image.shape[1::-1]) != record["frame_wh"]
            or sha256(image.tobytes()).hexdigest() != record["bgr_pixels_sha256"]):
        raise ValueError("The teaching crop differs from its documented source")
    return image


def compare(custom_sat=None):
    provenance = json.loads(PROVENANCE.read_text(encoding="utf-8"))
    crops = provenance["crops"]
    frames = {name: read_crop(item) for name, item in crops.items()}
    cases = [("camera-both", "camera", S_MIN, False), ("camera-low-only", "camera", S_MIN, True),
             ("camera-relaxed-s", "camera", 30, False), ("arena-both", "arena", S_MIN, False)]
    if custom_sat is not None:
        cases.append(("camera-custom", "camera", custom_sat, False))
    report = {"scope": "archived_crops_pixel_comparison", "opencv": cv2.__version__,
              "inputs": {name: crops[name]["png_sha256"] for name in crops}, "cases": {}}
    artifacts = {}
    for name, source_name, saturation, low_only in cases:
        data, mask, overlay = measure(frames[source_name], saturation, low_only)
        report["cases"][name] = {"input": source_name, "reference_object": "red_cylinder", **data}
        artifacts[name + "-mask"] = mask
        artifacts[name + "-overlay"] = overlay

    divider = np.full((frames["camera"].shape[0], 10, 3), (247, 243, 239), np.uint8)
    artifacts["camera-comparison"] = cv2.hconcat((artifacts["camera-both-overlay"], divider,
                                                  artifacts["camera-low-only-overlay"], divider,
                                                  artifacts["camera-relaxed-s-overlay"]))
    return report, artifacts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--camera-min-s", type=int, help="additional one-variable saturation comparison")
    parser.add_argument("--out-dir", type=Path, help="write evidence into a new directory")
    args = parser.parse_args()
    try:
        report, artifacts = compare(args.camera_min_s)
        output = json.dumps(report, sort_keys=True, indent=2) + "\n"
        if args.out_dir:
            args.out_dir.mkdir()
            for name, image in artifacts.items():
                (args.out_dir / (name + ".png")).write_bytes(png_bytes(image))
            (args.out_dir / "report.json").write_text(output, encoding="utf-8")
        print(output, end="")
    except (OSError, ValueError, cv2.error) as error:
        parser.exit(2, "Cannot compare HSV teaching crops: " + str(error) + "\n")


if __name__ == "__main__":
    main()
