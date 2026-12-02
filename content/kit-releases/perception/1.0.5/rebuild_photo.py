"""Reproduce the unpackaged competition photo's classroom crop from an authorized original."""

import argparse
from hashlib import sha256
import json
from pathlib import Path

import cv2
import numpy as np

from pipeline import png_bytes


ROOT = Path(__file__).resolve().parent
PHOTO = ROOT / "fixtures/photo-provenance.json"


def rebuild(source, metadata):
    original = source.read_bytes()
    if sha256(original).hexdigest() != metadata["original"]["sha256"]:
        raise ValueError("Original JPEG SHA-256 does not match the documented source")
    decoded = cv2.imdecode(np.frombuffer(original, dtype=np.uint8),
                           cv2.IMREAD_COLOR | cv2.IMREAD_IGNORE_ORIENTATION)
    if decoded is None or list(decoded.shape[1::-1]) != metadata["original"]["frame_wh"]:
        raise ValueError("Original JPEG dimensions differ from the source record")
    recipe = metadata["recipe"]
    oriented = cv2.rotate(decoded, cv2.ROTATE_90_CLOCKWISE)
    view = cv2.resize(oriented, tuple(recipe["scaled_wh"]), interpolation=cv2.INTER_AREA)
    x, y, w, h = recipe["crop_xywh"]
    crop = view[y:y + h, x:x + w]
    pixels = sha256(crop.tobytes()).hexdigest()
    if pixels != metadata["classroom"]["bgr_pixels_sha256"]:
        raise ValueError("Reproduced BGR bytes differ; check the locked OpenCV environment")
    return png_bytes(crop)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("original", type=Path)
    cli.add_argument("--output", type=Path, required=True, help="new PNG filename")
    args = cli.parse_args()
    try:
        metadata = json.loads(PHOTO.read_text(encoding="utf-8"))
        crop = rebuild(args.original, metadata)
        if sha256(crop).hexdigest() != metadata["classroom"]["png_sha256"]:
            raise ValueError("Rebuilt PNG encoding differs from the distributed crop")
        with args.output.open("xb") as target:
            target.write(crop)
        print(json.dumps({"crop_sha256": sha256(crop).hexdigest(), "frame_wh": metadata["classroom"]["frame_wh"]}))
    except (OSError, ValueError, cv2.error) as error:
        cli.exit(2, "Cannot rebuild the course crop: " + str(error) + "\n")


if __name__ == "__main__":
    main()
