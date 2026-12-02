import copy
from pathlib import Path
import json
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

from stop_evidence import FIXTURES, ROOT, compare, historical_excerpt, load


class StopEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.pair = load(FIXTURES / "rookie-physical.json")

    def test_compare_two_complete_runs_without_confusing_control_and_rest(self):
        report = compare(self.pair)
        self.assertEqual(report, load(FIXTURES / "expected.json")["rookie-physical"])
        self.assertEqual(report["range"], .5)
        self.assertEqual(report["unit"], "cm")
        self.assertEqual(report["runs"][0]["control_ack_ms"], 450)
        self.assertEqual(report["runs"][0]["rest_confirmed_ms"], 800)

    def test_obscured_window_is_not_stop_evidence(self):
        report = compare(load(FIXTURES / "occluded.json"))
        self.assertEqual(report["complete_runs"], 1)
        self.assertIsNone(report["range"])
        self.assertEqual(report["runs"][1]["issues"], ["final_rest_unconfirmed"])
        self.assertEqual(report["runs"][1]["control_ack_ms"], 450)

    def test_independent_stand_report_never_substitutes_for_observation(self):
        result = historical_excerpt(FIXTURES / "historical-stop.json")
        self.assertEqual(result["stand_report_ms"], 32863.747)
        self.assertIsNone(result["rest_confirmed_ms"])
        self.assertFalse(result["comparable"])

    def test_refuses_mixed_environment_or_limits(self):
        for field, value in (("asset_id", "other-asset"), ("setup", "different setup")):
            current = copy.deepcopy(self.pair)
            current["runs"][1]["context"][field] = value
            self.assertEqual(compare(current)["comparison_issues"], ["conditions_differ"])
        self.pair["runs"][1]["thresholds"]["tolerance"] = .5
        self.assertIsNone(compare(self.pair)["range"])

    def test_rejects_repeated_frame_and_nonfinite_observation(self):
        for field, value in (("frame", 4), ("value", float("nan"))):
            current = copy.deepcopy(self.pair)
            current["runs"][0]["samples"][5][field] = value
            with self.assertRaises(ValueError):
                compare(current)

    def test_acknowledgement_can_be_unavailable(self):
        self.pair["runs"][0]["marks"]["control_ack_ms"] = None
        result = compare(self.pair)
        self.assertTrue(result["comparable"])
        self.assertIsNone(result["runs"][0]["control_ack_ms"])

    @unittest.skipUnless((ROOT / "hardware/capture.py").is_file(), "hardware archive only")
    def test_capture_rejects_classroom_evidence_and_other_archives(self):
        from hardware.capture import descriptor, IDENTITY
        stamp = {**self.pair["runs"][0]["context"], "recorded_at": "2026-01-01", "operator": "student test",
                 "conditions": "synthetic offline QA", "criteria": "test validation logic"}
        with TemporaryDirectory(dir=ROOT) as directory:
            work = Path(directory)
            bundle = work / "fixture.zip"
            video = work / "only-a-name.mp4"
            video.write_bytes(b"Unit test placeholder. This is not a video or real evidence.")
            for version in ("1.0.0", "1.0.6"):
                with ZipFile(bundle, "w") as archive:
                    archive.writestr("KIT.json", json.dumps({**IDENTITY, "version": version, "models": [stamp["model"]]}))
                if version == "1.0.0":
                    with self.assertRaisesRegex(ValueError, "original rookie"):
                        descriptor({**stamp, "outcome": "aborted"}, bundle, [video])
            with self.assertRaisesRegex(ValueError, "station videos"):
                descriptor({**stamp, "outcome": "passed"}, bundle, [video], FIXTURES / "rookie-physical.json")
            self.assertEqual(descriptor({**stamp, "outcome": "aborted"}, bundle, [video])["outcome"], "aborted")

            other = work / "second-name.mp4"
            other.write_bytes(video.read_bytes())
            simulated = copy.deepcopy(self.pair)
            simulated["scope"] = "station_video_annotation"
            for run, file in zip(simulated["runs"], (video, other), strict=True):
                run["video_name"] = file.name
            annotations = work / "annotations.json"
            annotations.write_text(json.dumps(simulated), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "same bytes"):
                descriptor({**stamp, "outcome": "passed"}, bundle, [video, other], annotations)

    def test_continuous_single_video_segments_must_not_overlap(self):
        self.pair["scope"] = "station_video_annotation"
        for row in self.pair["runs"]:
            row["video_name"] = "neutral-video.mp4"
        with self.assertRaisesRegex(ValueError, "overlapping"):
            compare(self.pair)


if __name__ == "__main__":
    unittest.main()
