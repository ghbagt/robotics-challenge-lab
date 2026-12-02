"""Verify the original NMS exercises and the learned CPU detection workflow."""
import importlib.util
import json
from pathlib import Path
import unittest

from lab import boxes, overlap, run

ROOT = Path(__file__).resolve().parent
HAS_MODEL = all(importlib.util.find_spec(module) for module in ("cv2", "numpy"))


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


class BaselineTests(unittest.TestCase):
    def test_original_assessment_sample(self):
        expected = read(ROOT / "fixtures" / "expected.json")["vision-yolo"]
        self.assertEqual(run("vision-yolo", read(ROOT / "fixtures" / "vision-yolo.json")), expected)

    def test_equal_overlap_and_inclusive_confidence(self):
        rows = [
            {"id": "first", "xyxy": [0, 0, 10, 10], "confidence": 0.5, "class_id": 0},
            {"id": "different-class", "xyxy": [0, 0, 10, 10], "confidence": 0.5, "class_id": 1},
            {"id": "same-class", "xyxy": [0, 0, 10, 10], "confidence": 0.5, "class_id": 0},
        ]
        fixture = {"detections": rows, "min_confidence": 0.5, "min_overlap": 1.0}
        self.assertEqual(boxes(fixture)["ids"], ["first", "different-class", "same-class"])
        self.assertEqual(boxes({**fixture, "min_overlap": 0.5})["ids"], ["first", "different-class"])
        self.assertEqual(overlap([0, 0, 10, 10], [10, 0, 20, 10]), 0)


@unittest.skipUnless(HAS_MODEL, "Install the optional NumPy and OpenCV dependencies")
class ModelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from infer import DEFAULT_INFO, DEFAULT_MODEL, load_weights
        cls.info = read(DEFAULT_INFO)
        cls.model, cls.digest = load_weights(DEFAULT_MODEL, cls.info["sha256"])

    def test_repository_model_fits_authored_data(self):
        from dataset import held_out
        from infer import evaluate
        from metrics import match
        for name, image, targets in held_out():
            report = evaluate(image, self.model)
            self.assertEqual(report["retained"], len(targets), name)
            result = match(report["detections"], targets)
            self.assertEqual(result["true_positive"], len(targets), name)
            self.assertTrue(all(iou > 0.8 for iou in result["matched_iou"]), name)

    def test_actual_pixels_and_bound_model(self):
        import hashlib
        from infer import evaluate, read_image
        root = ROOT / "fixtures" / "demo"
        readings = read(root / "measurements.json")
        self.assertEqual(readings["model_sha256"], self.digest)
        for name, row in readings["scenes"].items():
            original, image = read_image(root / "frames" / (name + ".png"))
            self.assertEqual(row["input_sha256"], hashlib.sha256(original).hexdigest())
            self.assertEqual(row["result"], evaluate(image, self.model))

    def test_confidence_and_nms_on_actual_inference(self):
        from dataset import held_out
        from infer import evaluate
        _, image, _ = next(held_out())
        self.assertEqual(evaluate(image, self.model)["before_nms"], 4)
        self.assertEqual(evaluate(image, self.model)["retained"], 2)
        self.assertEqual(evaluate(image, self.model, overlap_limit=1)["retained"], 4)
        self.assertEqual(evaluate(image, self.model, confidence=0.99)["retained"], 0)

    def test_larger_held_out_metrics(self):
        from metrics import population
        expected = read(ROOT / "fixtures" / "demo" / "metrics.json")
        self.assertEqual({**population(self.model), "model_sha256": self.digest}, expected)

    def test_bad_checksum_and_projection_edges(self):
        import numpy as np
        from detector import load_weights, pad_image, restore_box
        from infer import DEFAULT_MODEL
        with self.assertRaisesRegex(ValueError, "checksum"):
            load_weights(DEFAULT_MODEL, "0" * 64)
        frame = np.zeros((96, 120, 3), dtype=np.uint8)
        _, geometry = pad_image(frame)
        self.assertEqual(geometry, (0.8, 77 / 96, 0, 9))
        self.assertEqual(restore_box((22.4, 37.875, 37.6, 54.71875), geometry, frame.shape),
                         [28, 36, 47, 57])
        self.assertEqual(restore_box((-1, -70, 900, 900), geometry, frame.shape),
                         [0, 0, 120, 96])

    def test_real_model_handles_invalid_threshold(self):
        from dataset import held_out
        from infer import evaluate
        _, image, _ = next(held_out())
        with self.assertRaisesRegex(ValueError, "threshold"):
            evaluate(image, self.model, confidence=1.3)


if __name__ == "__main__":
    unittest.main()
