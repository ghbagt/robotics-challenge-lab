"""Verify the grading schema, source PNG measurements and inter-stage review."""
from copy import deepcopy
import importlib.util
import unittest

from lab import run
from replay import FIXTURES, evaluate, load, verified_measurements

HAS_VISION = all(importlib.util.find_spec(module) for module in ("cv2", "numpy"))


class GradingTests(unittest.TestCase):
    def test_original_default_values(self):
        for lesson, expected in load(FIXTURES / "expected.json").items():
            self.assertEqual(run(lesson, load(FIXTURES / (lesson + ".json"))), expected)

    def test_no_red_returns_null_and_vertical_is_finite(self):
        values = load(FIXTURES / "vision-hsv.json")
        values["pixels"] = [[255, 255, 255]] * (values["width"] * values["height"])
        self.assertEqual(run("vision-hsv", values), {"selected": 0, "cx": None, "cy": None})
        self.assertEqual(run("vision-line", {"points": [[4, 0], [4, 3], [4, 5]]})["orientation_deg"], 90)


class ReplayTests(unittest.TestCase):
    def setUp(self):
        self.samples = verified_measurements()

    def test_playback_defect_reasons(self):
        expected = load(FIXTURES / "recording-expected.json")
        actual = evaluate(load(FIXTURES / "recording.json"), self.samples)
        self.assertEqual(actual, expected)
        self.assertEqual([row["outcome"] for row in actual], ["await_fresh_pair", "ready_for_review", "ball_missing",
                         "await_fresh_pair", "ready_for_review", "duplicate_frame", "await_frame", "stale_frame",
                         "line_glare", "line_ambiguous", "ball_ambiguous"])

    def test_pair_and_staleness_boundaries(self):
        for gap, expectation in ((150, True), (151, False)):
            events = [{"at_ms": 0, "sample": "reference"}, {"at_ms": gap, "sample": "right"},
                      {"at_ms": gap + 249}, {"at_ms": gap + 250}]
            values = evaluate({"events": events}, self.samples)
            self.assertEqual(values[1]["fresh_pair"], expectation)
            self.assertEqual(values[2]["outcome"], "await_frame")
            self.assertEqual(values[3]["outcome"], "stale_frame")

    def test_same_exposure_as_an_alias_cannot_pass(self):
        values = deepcopy(self.samples)
        values["wrong-alias"] = values["reference"]
        result = evaluate({"events": [{"at_ms": 1, "sample": "reference"}, {"at_ms": 2, "sample": "wrong-alias"}]}, values)
        self.assertFalse(result[1]["fresh_pair"])
        self.assertEqual(result[1]["outcome"], "duplicate_frame")

    def test_equal_time_and_unknown_sample_fail_clearly(self):
        for change in ({"at_ms": 0}, {"sample": "unknown"}):
            rows = [{"at_ms": 0, "sample": "reference"}, {"at_ms": 30, "sample": "right", **change}]
            with self.assertRaises(ValueError):
                evaluate({"events": rows}, self.samples)


@unittest.skipUnless(HAS_VISION, "Install optional image dependencies")
class ImageTests(unittest.TestCase):
    def get_frame(self, sample):
        from pipeline import read_bytes
        return read_bytes(FIXTURES / "vision" / "frames" / (sample + ".png"))[1]

    def test_read_and_measure_every_png(self):
        from pipeline import analyze
        for name, value in verified_measurements().items():
            expected = {key: data for key, data in value.items() if key != "source_sha256"}
            self.assertEqual(analyze(self.get_frame(name))[0], expected)

    def test_hue_halves_exposure_and_empty_check(self):
        from pipeline import analyze
        frame = self.get_frame("reference")
        self.assertEqual(analyze(frame)[0]["ball"]["center_px"], [96.0, 96.0])
        half = analyze(frame, lower_hue_only=True)[0]["ball"]
        self.assertEqual(half["active_pixels"], 918)
        self.assertEqual(half["status"], "missing")
        dim = self.get_frame("dark-ball")
        self.assertEqual(analyze(dim)[0]["ball"]["status"], "missing")
        self.assertEqual(analyze(dim, value_min=45)[0]["ball"]["status"], "ok")
        self.assertEqual(analyze(self.get_frame("no-ball"), value_min=45)[0]["ball"]["status"], "missing")

    def test_roi_fit_support_and_rejected_line(self):
        from pipeline import analyze
        reference = analyze(self.get_frame("reference"))[0]["line"]
        occluded = analyze(self.get_frame("occluded"))[0]["line"]
        self.assertEqual(reference["row_support"], 123)
        self.assertEqual(occluded["row_support"], 90)
        self.assertLess(abs(reference["orientation_deg"] - occluded["orientation_deg"]), 0.01)
        self.assertEqual(analyze(self.get_frame("vertical"))[0]["line"]["orientation_deg"], 90)
        outside = self.get_frame("above-roi")
        altered = analyze(outside, roi_top=0.0)[0]["line"]
        self.assertEqual(analyze(outside)[0]["line"]["status"], "ok")
        self.assertEqual(altered["status"], "high_residual")
        self.assertIsNone(altered["direction"])


if __name__ == "__main__":
    unittest.main()
