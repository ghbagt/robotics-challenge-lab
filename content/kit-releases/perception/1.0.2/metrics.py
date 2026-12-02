"""Measure held-out classroom examples at class-correct IoU ≥ 0.5."""
import argparse
import json
from statistics import median

from dataset import training_scenes
from infer import DEFAULT_CONFIDENCE, DEFAULT_INFO, DEFAULT_MODEL, evaluate, load_weights
from lab import overlap

EVALUATION_SEED = 18011
EVALUATION_SCENES = 48


def match(predictions, targets, min_iou=0.5):
    unmatched = set(range(len(targets)))
    found = []
    for prediction in predictions:
        options = [(overlap(prediction["xyxy"], targets[index]["xyxy"]), index)
                   for index in sorted(unmatched) if prediction["class_id"] == targets[index]["class_id"]]
        if options:
            agreement, match_id = max(options)
            if agreement >= min_iou:
                unmatched.remove(match_id)
                found.append(round(agreement, 4))
    return {"true_positive": len(found), "false_positive": len(predictions) - len(found),
            "false_negative": len(unmatched), "matched_iou": found}


def population(model, confidence=DEFAULT_CONFIDENCE):
    totals = dict.fromkeys(("true_positive", "false_positive", "false_negative"), 0)
    overlaps = []
    for image, truth in training_scenes(EVALUATION_SEED, EVALUATION_SCENES):
        result = match(evaluate(image, model, confidence)["detections"], truth)
        for key in totals:
            totals[key] += result[key]
        overlaps.extend(result["matched_iou"])
    tp, fp, fn = [totals[key] for key in ("true_positive", "false_positive", "false_negative")]
    return {**totals, "images": EVALUATION_SCENES, "seed": EVALUATION_SEED, "confidence_threshold": confidence,
            "precision": round(tp / (tp + fp), 4) if tp + fp else 0,
            "recall": round(tp / (tp + fn), 4) if tp + fn else 0,
            "median_iou": round(median(overlaps), 4) if overlaps else None}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--confidence", type=float, default=DEFAULT_CONFIDENCE)
    args = parser.parse_args()
    try:
        known = json.loads(DEFAULT_INFO.read_text(encoding="utf-8"))["sha256"]
        loaded, model_sha = load_weights(DEFAULT_MODEL, known)
        report = population(loaded, args.confidence)
        print(json.dumps({"model_sha256": model_sha, **report}, sort_keys=True))
    except (OSError, ValueError, KeyError) as error:
        parser.exit(2, f"Cannot evaluate the held-out dataset: {error}\n")


if __name__ == "__main__":
    main()
