"""Render the original authored classroom projection from its observation coordinates."""
import argparse
from pathlib import Path
import struct
import zlib

from goal_review import FIXTURES, load, shape

SIGNATURE = b"\x89PNG\r\n\x1a\n"
SCENES = (
    ("goal-clear.json", "before", 1),
    ("goal-clear.json", "tail-on-line", 2),
    ("goal-clear.json", "clear", 3),
    ("goal-occluded.json", "occluded", 3),
    ("goal-outside.json", "outside", 3),
)


def chunk(kind, payload):
    return struct.pack(">I", len(payload)) + kind + payload + struct.pack(">I", zlib.crc32(kind + payload))


def pixels(document, index):
    width, height, line, top, bottom, margin = shape(document)
    scene = document["frames"][index]
    bounds = scene["ball_xyxy"]
    data = bytearray()
    for y in range(height):
        data.append(0)
        for x in range(width):
            rgb = (233, 240, 246)
            if 11 <= x <= width - 11 and 11 <= y <= height - 11:
                rgb = (72, 123, 97) if x > line and top < y < bottom else (41, 81, 66)
            if abs(x - line) <= 1 and top <= y <= bottom and scene["reference_visible"]:
                rgb = (248, 252, 255)
            if abs(x - line) <= margin and y in (top, bottom):
                rgb = (228, 235, 240)
            if bounds:
                x0, y0, x1, y1 = bounds
                px = (2 * x - x0 - x1) / (x1 - x0)
                py = (2 * y - y0 - y1) / (y1 - y0)
                if px * px + py * py <= 1:
                    rgb = (220, 163, 244)
            if not scene["reference_visible"] and line - 25 <= x <= line + 68 and top - 10 <= y <= bottom + 10:
                rgb = (173, 191, 200) if (x + y) % 14 < 7 else (147, 166, 176)
            data.extend(rgb)
    encoded = (SIGNATURE + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
               + chunk(b"IDAT", zlib.compress(data, 9)) + chunk(b"IEND", b""))
    return encoded


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    args = parser.parse_args()
    args.directory.mkdir()
    for source, name, index in SCENES:
        (args.directory / (name + ".png")).write_bytes(pixels(load(FIXTURES / source), index))


if __name__ == "__main__":
    main()
