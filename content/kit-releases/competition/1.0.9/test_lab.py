"""Exercises for the recorded observations and the optional production image processor."""

import copy
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from zipfile import ZipFile

from lab import FIXTURES, audit_trace, inspect_observations, run
from vision import find_ball, find_goal, read_image, vision_modules
from session import analyze_manifest


def fixture(name):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


class PointBallCourse(TestCase):
    def setUp(self):
        self.detections = fixture("vision/detections.json")
        self.trace = fixture("lineup-trace.json")

    def test_image_provenance_and_expected_side(self):
        self.assertEqual(self.detections["source"], "synthetic_course_fixture")
        self.assertEqual(len(self.detections["cases"]), 12)
        summary = inspect_observations(self.detections)["observations"]
        self.assertEqual((summary["left-ball"]["offset_px"], summary["right-ball"]["offset_px"]), (-39, 32))
        self.assertEqual([summary[key]["status"] for key in ("purple-strip", "clipped-ball", "horizontal-stripe")], ["missing"] * 3)
        for key, case in self.detections["cases"].items():
            self.assertEqual(hashlib.sha256((FIXTURES / "vision" / "frames" / (key + ".png")).read_bytes()).hexdigest(), case["image_sha256"])

    def test_complete_synthetic_review_and_partial_window(self):
        observed = audit_trace(self.detections, self.trace)
        self.assertTrue(observed["record_review_ok"])
        self.assertEqual(observed["ball_alignment_streak"], 3)
        self.assertEqual(observed["goal_window_x_px"], [138, 142, 145, 143])
        self.assertEqual(observed["field_release"], "awaiting_on_site_review")
        dropout = audit_trace(self.detections, fixture("dropout-trace.json"))
        self.assertFalse(dropout["record_review_ok"])
        self.assertEqual(dropout["issues"], ["goal_line_unstable_at_contact"])

    def test_contact_requires_fresh_frame_and_matching_stop(self):
        late = copy.deepcopy(self.trace)
        late["events"][-2]["time_ms"] = 691
        late["events"][-1]["time_ms"] = 800
        self.assertIn("goal_line_stale_at_contact", audit_trace(self.detections, late)["issues"])
        late["events"][-2]["time_ms"] = 690
        self.assertTrue(audit_trace(self.detections, late)["record_review_ok"])
        del late["events"][-1]
        missing_stop = audit_trace(self.detections, late)
        self.assertFalse(missing_stop["record_review_ok"])
        self.assertIn("missing_stop_mark", missing_stop["issues"])

    def test_reusing_an_image_does_not_prove_consecutive_frames(self):
        reused = copy.deepcopy(self.trace)
        reused["events"][2]["case"] = "aligned-a"
        result = audit_trace(self.detections, reused)
        self.assertFalse(result["record_review_ok"])
        self.assertIn("reused_frame", result["issues"])
        self.assertIn("goal_before_fresh_ball_alignment", result["issues"])

    def test_reject_bad_frame_data_and_time(self):
        backward = copy.deepcopy(self.trace)
        backward["events"][4]["time_ms"] = 179
        with self.assertRaisesRegex(ValueError, "timestamps"):
            audit_trace(self.detections, backward)
        wrong = copy.deepcopy(self.detections)
        wrong["cases"]["goal-a"]["detection"]["x"] = float("nan")
        with self.assertRaisesRegex(ValueError, "Invalid x"):
            inspect_observations(wrong)

    def test_both_default_outputs_match_recorded_expectations(self):
        expected = fixture("expected.json")
        for id, baseline in expected.items():
            self.assertEqual(run(id, self.detections, self.trace), baseline)

    def test_pinned_opencv_reproduces_classifier_and_rejects_false_positives(self):
        try:
            cv2, np = vision_modules()
        except ValueError:
            self.skipTest("install requirements-vision.lock for direct image replay")
        if (cv2.__version__, np.__version__) != ("4.11.0", "2.2.6"):
            self.skipTest("exact fixture numbers are checked on the pinned image dependencies")
        for key, recorded in self.detections["cases"].items():
            path = FIXTURES / "vision" / "frames" / (key + ".png")
            extracted = find_ball(read_image(path)) if recorded["kind"] == "ball" else find_goal(read_image(path))
            with self.subTest(key=key):
                self.assertEqual(extracted, {k: v for k, v in recorded.items() if k != "image_sha256"})
        strip = read_image(FIXTURES / "vision" / "frames" / "purple-strip.png")
        self.assertIsNone(find_ball(strip)["detection"])
        self.assertIsNotNone(find_ball(strip, 0.10)["detection"])
        batch = analyze_manifest({"cases": {"one": {"kind": "ball", "image": "frames/left-ball.png"}}}, FIXTURES / "vision")
        self.assertEqual(batch["cases"]["one"], self.detections["cases"]["left-ball"])
        with self.assertRaisesRegex(ValueError, "inside the observation folder"):
            analyze_manifest({"cases": {"one": {"kind": "ball", "image": "../lineup-trace.json"}}}, FIXTURES / "vision")

    def test_hardware_evidence_is_bound_to_exact_lesson_and_excludes_teaching_data(self):
        if not (FIXTURES.parent / "hardware" / "capture.py").exists():
            self.skipTest("the workstation tool is in the hardware ZIP")
        from hardware.capture import FIELDS, descriptor

        with TemporaryDirectory(dir=FIXTURES) as directory:
            path = Path(directory)
            archive = path / "demo.zip"
            with ZipFile(archive, "w") as bundle:
                bundle.writestr("KIT.json", json.dumps({"id": "competition", "lessonId": "penalty-video", "mode": "hardware", "version": "1.0.9", "models": ["TonyPi Pro"]}))
                bundle.write(FIXTURES / "lineup-trace.json", "fixtures/lineup-trace.json")
            log = path / "工位记录.log"
            log.write_text("Standalone tool test.", encoding="utf-8")
            station = {**dict.fromkeys(FIELDS, "fixture"), "model": "TonyPi Pro", "recorded_at": "2026-12-01T08:00:00+08:00", "outcome": "aborted"}
            result = descriptor(station, archive, [log], "penalty-video")
            self.assertEqual(result["package_sha256"], hashlib.sha256(archive.read_bytes()).hexdigest())
            with self.assertRaisesRegex(ValueError, 'exact point-ball lesson'):
                descriptor(station, archive, [log], "penalty-prepare")
            with self.assertRaisesRegex(ValueError, 'Synthetic course files'):
                descriptor(station, archive, [FIXTURES / "lineup-trace.json"], "penalty-video")
