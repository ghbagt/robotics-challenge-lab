"""Read container metadata from a saved clip without changing its frames."""
import argparse
import hashlib
import json
from pathlib import Path

import cv2

ARCHIVE_SHA256 = "82b4b4d0941d2bbf2165d364ab32735219a8e3a92e2b38a22cbe6c55d2f2e3cd"


def inspect_video(path, verify_archive=False):
    with path.open("rb") as source:
        digest = hashlib.file_digest(source, "sha256").hexdigest()
    if verify_archive and digest != ARCHIVE_SHA256:
        raise ValueError("Media does not match the archived file digest")
    video = cv2.VideoCapture(str(path))
    try:
        if not video.isOpened():
            raise ValueError("Container cannot be opened")
        result = {"sha256": digest, "reported_width": int(video.get(cv2.CAP_PROP_FRAME_WIDTH)),
                  "reported_height": int(video.get(cv2.CAP_PROP_FRAME_HEIGHT)),
                  "reported_frame_count": int(video.get(cv2.CAP_PROP_FRAME_COUNT)),
                  "reported_fps": video.get(cv2.CAP_PROP_FPS)}
        result["first_frame_decodes"] = bool(video.read()[0])
        return result
    finally:
        video.release()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("clip", type=Path)
    parser.add_argument("--verify-archive", action="store_true")
    args = parser.parse_args()
    try:
        print(json.dumps(inspect_video(args.clip, args.verify_archive), sort_keys=True))
    except (OSError, ValueError, cv2.error) as error:
        parser.exit(2, f"Cannot inspect the clip: {error}\n")


if __name__ == "__main__":
    main()
