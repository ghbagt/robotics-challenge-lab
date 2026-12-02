"""Run the course's original detection-box assessment cases."""

def overlap(first, second):
    a, b, c, d = first
    e, f, g, h = second
    ia = max(0, min(c, g) - max(a, e)) * max(0, min(d, h) - max(b, f))
    union = (c - a) * (d - b) + (g - e) * (h - f) - ia
    return ia / union if union > 0 else 0


def boxes(data):
    ordered = sorted(data["detections"], key=lambda row: -row["confidence"])
    selected = []
    for row in ordered:
        box = row["xyxy"]
        if len(box) != 4 or box[2] <= box[0] or box[3] <= box[1]:
            raise ValueError("xyxy box must have positive area")
        if row["confidence"] < data["min_confidence"]:
            continue
        if any(row["class_id"] == other["class_id"]
               and overlap(box, other["xyxy"]) > data["min_overlap"] for other in selected):
            continue
        selected.append(row)
    return {"kept": len(selected), "ids": [row["id"] for row in selected]}


ENTRIES = {'vision-yolo': boxes}

def run(lesson_id, document):
    if not isinstance(document, dict):
        raise ValueError("the fixture must be a JSON object")
    return ENTRIES[lesson_id](document)


def main():
    import argparse
    import json
    from pathlib import Path

    cli = argparse.ArgumentParser(description="Run one robotics teaching laboratory case")
    cli.add_argument("lesson", choices=ENTRIES)
    cli.add_argument("--input", type=Path, help="Use an alternative JSON input instead of the matching fixture")
    options = cli.parse_args()
    fixture = options.input or Path(__file__).with_name("fixtures") / (options.lesson + ".json")
    result = run(options.lesson, json.loads(fixture.read_text(encoding="utf-8")))
    print(json.dumps(result, ensure_ascii=True, sort_keys=True, indent=2))


if __name__ == "__main__":
    main()
