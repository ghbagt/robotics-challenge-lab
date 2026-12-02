import copy
from pathlib import Path
import json
from tempfile import TemporaryDirectory
import unittest

from build_goal_frames import SCENES, pixels
from goal_review import FIXTURES, load, review


class GoalEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.detections = load(FIXTURES / "vision" / "detections.json")
        self.trace = load(FIXTURES / "lineup-trace.json")
        self.case = load(FIXTURES / "goal-clear.json")

    def analyze(self, case):
        return review(self.detections, self.trace, case)

    def test_clear_independent_observation_matches_the_annotated_example(self):
        result = self.analyze(self.case)
        self.assertEqual(result, load(FIXTURES / "expected-goal.json"))
        self.assertEqual([row["frame"] for row in result["corroborating_frames"]], [10, 11])
        self.assertEqual(result["observations"][0]["status"], "control_view_only")
        self.assertNotEqual(result["contact_mark_ms"], result["corroborating_frames"][0]["time_ms"])

    def test_same_alignment_never_substitutes_for_the_result(self):
        statuses = {"partial": "partial_or_boundary_uncertain",
                    "occluded": "view_occluded", "outside": "opening_not_confirmed"}
        for fixture, reason in statuses.items():
            with self.subTest(fixture=fixture):
                result = self.analyze(load(FIXTURES / f"goal-{fixture}.json"))
                self.assertTrue(result["alignment_sequence_ok"])
                self.assertEqual(result["independent_observation"], "result_not_established")
                self.assertEqual(result["observations"][-1]["status"], reason)

    def test_a_gap_missing_frame_or_after_stop_cannot_corroborate(self):
        for index, at in ((12, 635), (11, 646), (11, 685)):
            trial = copy.deepcopy(self.case)
            trial["frames"][-1].update(frame=index, time_ms=at)
            self.assertEqual(self.analyze(trial)["corroborating_frames"], [])

    def test_geometry_at_tolerance_boundary_remains_unconfirmed(self):
        for row in self.case["frames"][-2:]:
            row["ball_xyxy"][0] = self.case["geometry"]["line_px"] + self.case["geometry"]["margin_px"]
        result = self.analyze(self.case)
        self.assertEqual(result["independent_observation"], "result_not_established")

    def test_repeated_frame_and_station_claim_are_not_valid_classroom_input(self):
        self.case["frames"][-1]["frame"] = 10
        with self.assertRaisesRegex(ValueError, "increase"):
            self.analyze(self.case)
        self.case["scope"] = "observed_match"
        with self.assertRaisesRegex(ValueError, "classroom"):
            self.analyze(self.case)

    def test_raw_examples_can_be_rebuilt_from_json_coordinates(self):
        for source, label, index in SCENES:
            with self.subTest(label=label):
                raster = pixels(load(FIXTURES / source), index)
                self.assertEqual(raster, (FIXTURES.parent / "figures" / (label + ".png")).read_bytes())


if __name__ == "__main__":
    unittest.main()
