"""Validate measured scenes, timing rows and preservation of review evidence."""
from copy import deepcopy
import hashlib
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

from lab import FIXTURES, load, run, samples
from scene import Confirmation, audit, route_state, track
from timing import load_rows, original_rows, summarize

CAN_RENDER = all(importlib.util.find_spec(name) for name in ("cv2", "numpy"))
HARDWARE = Path(__file__).with_name("hardware") / "capture.py"


class ReplayTests(unittest.TestCase):
    def setUp(self):
        self.observations = samples()
        self.case = load(FIXTURES / "course-normal.json")

    def test_default_output(self):
        for lesson, expected in load(FIXTURES / "expected.json").items():
            self.assertEqual(run(lesson), expected)

    def test_existing_exercise_shape(self):
        limit = {"visible": False, "since_valid_s": 2.4, "timeout_s": 1.8}
        self.assertEqual(run("raicom-scene", limit), {"action": "stop", "reason": "observation_timed_out"})
        self.assertEqual(route_state({**limit, "visible": True})["action"], "approach")
        self.assertEqual(route_state({**limit, "since_valid_s": 1.7})["action"], "observe")

    def test_timing_and_distance_edges(self):
        for separation, position, expected in ((300, (129, 92), "confirmed"), (301, (129, 92), "candidate"),
                                               (90, (130, 92), "candidate"), (10, (129, 92), "confirmed")):
            with self.subTest(separation=separation, position=position):
                confirmation = Confirmation(0)
                self.assertEqual(confirmation.step(100, (80, 92)), "candidate")
                self.assertEqual(confirmation.step(100 + separation, position), expected)
        trace = track(load(FIXTURES / "lost-target.json"), self.observations)
        self.assertEqual([entry["state"] for entry in trace[-2:]], ["hold", "timeout"])
        state = Confirmation(0)
        self.assertEqual(state.step(3000, (80, 92)), "timeout")
        self.assertEqual(state.step(3150, (81, 91)), "stopped")

    def test_duplicate_timestamp_and_frame(self):
        example = load(FIXTURES / "lost-target.json")
        for change in ({"at_ms": 0}, {"sample": "red-a"}):
            case = deepcopy(example)
            case["frames"][1].update(change)
            with self.assertRaises(ValueError):
                track(case, self.observations)
        self.case["events"][2]["sample"] = self.case["events"][1]["sample"]
        result = audit(self.case, self.observations)
        self.assertFalse(result["sequence_complete"])
        self.assertEqual(result["issues"][0]["reason"], "repeated_exposure")

    def test_video_proof_order_and_single_run(self):
        alternate = deepcopy(self.case)
        alternate["events"][3]["stage"] = "stairs"
        invalid_order = audit(alternate, self.observations)
        self.assertFalse(invalid_order["sequence_complete"])
        self.assertEqual(invalid_order["issues"][0]["reason"], "wrong_stage_or_event")
        self.case["events"][3]["run_id"] = "cross-run"
        with self.assertRaisesRegex(ValueError, "one run ID"):
            audit(self.case, self.observations)

    def test_visible_result_and_stop_both_required(self):
        alternate = deepcopy(self.case)
        alternate["events"][-1]["confirmed"] = False
        self.assertFalse(audit(alternate, self.observations)["stop_confirmed"])
        self.case["events"][4]["visible_result"] = False
        result = audit(self.case, self.observations)
        self.assertEqual(result["completed"], [])
        self.assertEqual(result["issues"][0]["reason"], "stage_result_not_visible")


class TimingTests(unittest.TestCase):
    def test_archived_raw_durations(self):
        rows = load_rows(FIXTURES / "action-timing.csv")
        self.assertEqual(summarize(rows)["calib"],
                         {"frame_count": 3, "nominal_ms": 3000, "min_ms": 1000, "max_ms": 1000})
        self.assertEqual(summarize(rows)["climb_stairs"],
                         {"frame_count": 15, "nominal_ms": 8000, "min_ms": 300, "max_ms": 1200})
        rows["climb_stairs"][-1] = rows["climb_stairs"][0]
        with self.assertRaises(ValueError):
            summarize(rows)

    def test_original_reader_rejects_wrong_digest_before_sqlite(self):
        with self.assertRaisesRegex(ValueError, "differ"):
            original_rows(FIXTURES / "action-timing.csv", "calib")


@unittest.skipUnless(CAN_RENDER, "Install the optional image dependencies")
class VisionTests(unittest.TestCase):
    def test_all_pixels_reproduce_color_measurements(self):
        from vision import COLOR_INTERVALS, measure, read_image
        for image, observations in samples().items():
            frame = read_image(FIXTURES / "vision" / "frames" / (image + ".png"))
            self.assertTrue(all(measure(frame, color) == observations[color] for color in COLOR_INTERVALS), image)

    def test_roi_exception_and_area_floor(self):
        from vision import measure, read_image
        frame = read_image(FIXTURES / "vision" / "frames" / "red-border.png")
        self.assertEqual(measure(frame, "red")["center_px"], [130, 8])
        self.assertIsNone(measure(frame, "red", limit_red_roi=True)["center_px"])
        measurement = samples()["blue-noise"]["blue"]
        self.assertEqual(measurement["area_px2"], 392.0)
        self.assertIsNone(measurement["center_px"])


@unittest.skipUnless(HARDWARE.exists(), "Available in the field archive")
class FieldToolsTests(unittest.TestCase):
    def test_bound_original_and_denied_course_data(self):
        from hardware.capture import FIELDS, descriptor
        with TemporaryDirectory(dir=Path(__file__).resolve().parent, prefix="test-capture-") as name:
            root = Path(name)
            bundle, evidence = root / "workstation.zip", root / "test-only.log"
            evidence.write_bytes(b"Offline verification only. No device activated.")
            sample = FIXTURES / "action-timing.csv"
            with ZipFile(bundle, "w") as archive:
                archive.writestr("KIT.json", json.dumps({"id": "competition", "mode": "hardware",
                                                        "lessonId": "raicom-video", "version": "1.0.6",
                                                        "models": ["ROSMan"]}))
                archive.write(sample, "fixtures/action-timing.csv")
            station = dict.fromkeys(FIELDS, "offline sample")
            station.update(recorded_at="2026-12-01T00:00:00+08:00", model="ROSMan", outcome="aborted")
            actual = descriptor(station, bundle, [evidence], "raicom-video")
            self.assertEqual(actual["package_sha256"], hashlib.sha256(bundle.read_bytes()).hexdigest())
            self.assertEqual(actual["evidence"][0]["sha256"], hashlib.sha256(evidence.read_bytes()).hexdigest())
            with self.assertRaisesRegex(ValueError, "Packaged course files"):
                descriptor(station, bundle, [sample], "raicom-video")
            with self.assertRaisesRegex(ValueError, "select|Select"):
                descriptor(station, bundle, [evidence], "raicom-scene")
            with self.assertRaisesRegex(ValueError, "ROSMan"):
                descriptor({**station, "model": "TonyPi Pro"}, bundle, [evidence], "raicom-video")


if __name__ == "__main__":
    unittest.main()
