"""Create an animated course track and three static reference frames."""
import argparse
from pathlib import Path
import struct
import zlib

from frame_clock import FRAME_HEADER, SIGNATURE

WIDTH = 248
HEIGHT = 108
POSITIONS = (23, 45, 70, 102, 138, 174, 202, 202)
DELAYS_MS = (80, 120, 240, 60, 160, 100, 120, 150)
DIGITS = (
    "111101101101111", "010110010010111", "111001111100111", "111001111001111",
    "101101111001001", "111100111001111", "111100111101111", "111001010010010",
)


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def header():
    return chunk(b"IHDR", struct.pack(">IIBBBBB", WIDTH, HEIGHT, 8, 2, 0, 0, 0))


def pixels(index):
    position = POSITIONS[index]
    rows = bytearray()
    for y in range(HEIGHT):
        rows.append(0)
        for x in range(WIDTH):
            rgb = (235, 242, 248)
            if 27 <= y <= 83:
                rgb = (34, 66, 95)
                if y in (27, 83) or (abs(x - 43) < 3 or abs(x - 171) < 3):
                    rgb = (242, 246, 250)
                if abs(x - position) <= 5 and 47 <= y <= 63:
                    rgb = (251, 177, 80)
            col = (x - 14) // 2
            row = (y - 9) // 2
            if 0 <= col < 3 and 0 <= row < 5 and DIGITS[index][row * 3 + col] == "1":
                rgb = (25, 53, 79)
            rows.extend(rgb)
    return zlib.compress(rows, level=9)


def animation(delays):
    content = bytearray(SIGNATURE + header() + chunk(b"acTL", struct.pack(">II", len(delays), 0)))
    sequence = 0
    for index, delay in enumerate(delays):
        content.extend(chunk(b"fcTL", struct.pack(FRAME_HEADER, sequence, WIDTH, HEIGHT, 0, 0, delay, 1000, 0, 0)))
        sequence += 1
        if index == 0:
            content.extend(chunk(b"IDAT", pixels(index)))
        else:
            content.extend(chunk(b"fdAT", struct.pack(">I", sequence) + pixels(index)))
            sequence += 1
    return bytes(content) + chunk(b"IEND", b"")


def still(index):
    return SIGNATURE + header() + chunk(b"IDAT", pixels(index)) + chunk(b"IEND", b"")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="A new folder")
    parser.add_argument("--hold-frame", type=int, choices=range(len(DELAYS_MS)), default=2)
    parser.add_argument("--delay-ms", type=int, help="Replace the selected frame's default duration")
    args = parser.parse_args()
    if args.delay_ms is not None and not 1 <= args.delay_ms <= 10000:
        parser.error("Use a positive frame duration up to 10 s")
    delays = list(DELAYS_MS)
    if args.delay_ms is not None:
        delays[args.hold_frame] = args.delay_ms
    try:
        args.output.mkdir()
        (args.output / "sprint-variable.png").write_bytes(animation(delays))
        for index, name in ((1, "sprint-start.png"), (5, "sprint-finish.png"), (7, "sprint-stop.png")):
            (args.output / name).write_bytes(still(index))
    except OSError as error:
        parser.exit(2, f"Cannot create the exercise media: {error}\n")


if __name__ == "__main__":
    main()
