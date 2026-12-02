"""Rebuild the exact teaching regions for staff with access to the original manual."""

import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
from zipfile import BadZipFile, ZipFile

import cv2
import numpy as np

from hsv_photo import PROVENANCE
from pipeline import png_bytes


def rebuild(source, recipe):
    doc = source.read_bytes()
    if sha256(doc).hexdigest() != recipe["manual"]["sha256"]:
        raise ValueError("The source manual SHA-256 differs")
    result = {}
    with ZipFile(BytesIO(doc)) as archive:
        for name, item in recipe["crops"].items():
            media = archive.read(item["member"])
            if sha256(media).hexdigest() != item["member_sha256"]:
                raise ValueError("The source image SHA-256 differs: " + name)
            pixels = cv2.imdecode(np.frombuffer(media, np.uint8), cv2.IMREAD_COLOR)
            if pixels is None or list(pixels.shape[1::-1]) != item["member_wh"]:
                raise ValueError("The source image dimensions differ: " + name)
            x, y, w, h = item["xywh"]
            crop = pixels[y:y + h, x:x + w]
            if list(crop.shape[1::-1]) != item["frame_wh"] or sha256(crop.tobytes()).hexdigest() != item["bgr_pixels_sha256"]:
                raise ValueError("The reproduced crop pixels differ: " + name)
            data = png_bytes(crop)
            if sha256(data).hexdigest() != item["png_sha256"]:
                raise ValueError("The reproduced PNG differs: " + name)
            result[Path(item["asset"]).name] = data
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manual", type=Path)
    parser.add_argument("--output", type=Path, required=True, help="new directory for the two PNGs")
    args = parser.parse_args()
    try:
        result = rebuild(args.manual, json.loads(PROVENANCE.read_text(encoding="utf-8")))
        args.output.mkdir()
        for name, data in result.items():
            (args.output / name).write_bytes(data)
        print(json.dumps({name: sha256(data).hexdigest() for name, data in result.items()}, indent=2))
    except (OSError, ValueError, BadZipFile, KeyError, cv2.error) as error:
        parser.exit(2, "Cannot rebuild HSV crops: " + str(error) + "\n")


if __name__ == "__main__":
    main()
