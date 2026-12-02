"""Count connected regions in OpenCV Lab samples or captured photos."""
import argparse
from collections import deque
import json
from pathlib import Path
import sys
from action_preview import sha256


def channel_values(values):
    if not isinstance(values, list) or len(values) != 3 or any(type(value) is not int or not 0 <= value <= 255 for value in values):
        raise ValueError("Each pixel or bound needs three 8-bit Lab channel values")
    return values


def thresholds(data):
    box = data["threshold"]
    low, high = (channel_values(box[label]) for label in ("min", "max"))
    if any(first > last for first, last in zip(low, high)):
        raise ValueError("Each Lab minimum must be at most its maximum")
    area = data["min_component_px"]
    if type(area) is not int or area < 1:
        raise ValueError("min_component_px must be a positive integer")
    return low, high, area


def measure(pixels, low, high, min_area):
    if not isinstance(pixels, list) or not pixels or not pixels[0]:
        raise ValueError("Use a nonempty rectangular pixel matrix")
    width = len(pixels[0])
    if width * len(pixels) > 120_000 or any(not isinstance(row, list) or len(row) != width for row in pixels):
        raise ValueError("Use a rectangular matrix of at most 120000 pixels")
    matching = {(x, y) for y, row in enumerate(pixels) for x, pixel in enumerate(row)
                if all(lower <= value <= upper for lower, value, upper in zip(low, channel_values(pixel), high))}
    selected = len(matching)
    largest = 0
    while matching:
        pending = deque([matching.pop()])
        count = 0
        while pending:
            x, y = pending.popleft()
            count += 1
            for adjacent in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if adjacent in matching:
                    matching.remove(adjacent)
                    pending.append(adjacent)
        largest = max(largest, count)
    return {"selected_pixels": selected, "largest_component_px": largest, "detected": largest >= min_area}


def prepare_photo(path):
    path = path.resolve(strict=True)
    if path.suffix.lower() not in {".jpg", ".jpeg", ".png"} or not path.is_file() or path.stat().st_size > 25 * 1024 * 1024:
        raise ValueError("Choose a local PNG/JPEG photo under 25 MB")
    import cv2
    import numpy
    image = cv2.imdecode(numpy.frombuffer(path.read_bytes(), dtype=numpy.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError(f"OpenCV cannot decode {path.name}")
    resized = cv2.resize(image, (400, 300))
    blurred = cv2.GaussianBlur(resized, (3, 3), 3)
    return cv2.cvtColor(blurred, cv2.COLOR_BGR2LAB).tolist(), cv2.__version__


def run(data, image_folder=None):
    low, high, min_area = thresholds(data)
    frames = data["samples"]
    if not isinstance(frames, list) or not 2 <= len(frames) <= 12:
        raise ValueError("Record 2 to 12 samples from two or more light levels")
    if not isinstance(data["fixed_setup"], str) or not data["fixed_setup"].strip():
        raise ValueError("Describe the camera, target and fixed settings")
    seen, brightness, results = set(), set(), []
    opencv_version = None
    for frame in frames:
        name, light = frame["name"], frame["light_lux"]
        if (not isinstance(name, str) or not name.strip() or name in seen or type(light) is not int or light < 0
                or type(frame["target_present"]) is not bool):
            raise ValueError("Samples require unique names, integer lux and true/false target status")
        row = {"name": name, "light_lux": light, "target_present": frame["target_present"]}
        if image_folder:
            filename = frame["file"]
            if not isinstance(filename, str) or not filename or Path(filename).name != filename or "\\" in filename:
                raise ValueError("Use photo basenames in the paired-trial folder")
            photo = image_folder / filename
            if photo.is_symlink():
                raise ValueError("Copy each original photo into the paired-trial folder")
            before = sha256(photo)
            pixels, opencv_version = prepare_photo(photo)
            if sha256(photo) != before:
                raise ValueError(f"Photo changed during inspection: {filename}")
            row.update(file=filename, sha256=before)
        else:
            pixels = frame["pixels"]
        row.update(measure(pixels, low, high, min_area))
        brightness.add(light)
        seen.add(name)
        results.append(row)
    if len(brightness) < 2:
        raise ValueError("Keep camera and target fixed, and record two light levels")
    return {"source": "station-images" if image_folder else "synthetic-lab-pixels", "fixed_setup": data["fixed_setup"],
            "low": low, "high": high, "min_component_px": min_area, "opencv_version": opencv_version,
            "samples": results, "matches": sum(row["detected"] == row["target_present"] for row in results)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--fixture", type=Path)
    mode.add_argument("--images", type=Path, help="paired-trial JSON beside the original photo files")
    args = parser.parse_args()
    try:
        document = args.fixture or args.images
        data = json.loads(document.read_text(encoding="utf-8-sig"))
        print(json.dumps(run(data, args.images.parent if args.images else None), ensure_ascii=True, indent=2))
    except ModuleNotFoundError as error:
        if error.name not in {"cv2", "numpy"}:
            raise
        parser.exit(2, "Photo inspection needs OpenCV from the approved TonyPi Pro host image. The fixture runs without it.\n")
    except (OSError, ValueError, TypeError, KeyError) as error:
        parser.exit(2, f"Cannot compare these photos: {error}\n")


if __name__ == "__main__":
    sys.exit(main())
