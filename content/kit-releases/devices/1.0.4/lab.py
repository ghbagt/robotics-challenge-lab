"""Run the platform's TonyPi Pro controlled-comparison exercise."""
import argparse
import json
from pathlib import Path


def threshold_trial(data):
    if not isinstance(data, dict):
        raise ValueError("Expected a comparison object")
    baseline, variant = data["baseline"], data["variant"]
    counts = [trial["detections"] for trial in (baseline, variant)]
    if any(type(count) is not int or count < 0 for count in counts):
        raise ValueError("detections must be nonnegative integers")
    fixed, changed_settings = baseline["settings"], variant["settings"]
    if not isinstance(fixed, dict) or not isinstance(changed_settings, dict) or fixed.keys() != changed_settings.keys():
        raise ValueError("Use identical setting names in both observations")
    changed = sorted(key for key in fixed if fixed[key] != changed_settings[key])
    return {"changed": changed, "controlled": len(changed) == 1, "detected_delta": counts[1] - counts[0]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=["tonypi-actions"])
    parser.add_argument("--input", type=Path)
    args = parser.parse_args()
    source = args.input or Path(__file__).with_name("fixtures") / (args.lesson + ".json")
    print(json.dumps(threshold_trial(json.loads(source.read_text(encoding="utf-8-sig"))), sort_keys=True))


if __name__ == "__main__":
    main()
