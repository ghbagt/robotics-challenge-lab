"""Process a named group of local camera stills for replay."""

import argparse
import hashlib
import json
from pathlib import Path

from vision import SIZE, find_ball, find_goal, read_image


def analyze_manifest(manifest, folder):
    if not isinstance(manifest, dict) or not isinstance(manifest.get("cases"), dict) or not manifest["cases"]:
        raise ValueError("List the named images and their phases in cases")
    root = folder.resolve()
    results = {}
    for key, row in manifest["cases"].items():
        if not isinstance(row, dict) or row.get("kind") not in {"ball", "goal"} or not isinstance(row.get("image"), str):
            raise ValueError(f"Invalid image entry {key}")
        path = (root / row["image"]).resolve()
        if not path.is_relative_to(root):
            raise ValueError(f"Keep {key} inside the observation folder")
        image = read_image(path)
        result = find_ball(image) if row["kind"] == "ball" else find_goal(image)
        results[key] = {**result, "image_sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
    return {"source": "learner_observations", "width_px": SIZE[0], "height_px": SIZE[1], "cases": results}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--output", type=Path, required=True, help="new JSON path for processed detections")
    args = parser.parse_args()
    try:
        data = json.loads(args.manifest.read_text(encoding="utf-8-sig"))
        result = analyze_manifest(data, args.manifest.parent)
        with args.output.open("x", encoding="utf-8") as stream:
            json.dump(result, stream, ensure_ascii=False, indent=2)
            stream.write("\n")
    except (OSError, ValueError) as error:
        parser.exit(2, f"Observation processing failed: {error}\n")


if __name__ == "__main__":
    main()
