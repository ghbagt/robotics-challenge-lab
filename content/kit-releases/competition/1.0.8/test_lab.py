"""Executable tests for the sprint classroom and field tools."""
from copy import deepcopy
import hashlib
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

from lab import FIXTURES, observations, read_json, run, timeline, timing

HAS_VISION = all(importlib.util.find_spec(module) for module in ("cv2", "numpy"))
HAS_HARDWARE = (Path(__file__).with_name("hardware") / "capture.py").is_file()


class ReplayTests(unittest.TestCase):
    def setUp(self):
        self.clean = read_json(FIXTURES / "clean-trace.json")
        self.sampled = observations()

    def test_recorded_examples(self):
        for lesson, expected in read_json(FIXTURES / "expected.json").items():
            self.assertEqual(run(lesson), expected)

    def test_frame_duration_matches_existing_submit_shape(self):
        self.assertEqual(timing({"start_frame": 2, "finish_frame": 9, "fps": 3}),
                         {"frames": 7, "elapsed_s": 2.333333})
        self.assertEqual(timing({"start_frame": 7, "finish_frame": 7, "fps": 29.97}),
                         {"frames": 0, "elapsed_s": 0.0})
        for invalid in ({"start_frame": 8, "finish_frame": 7, "fps": 25},
                        {"start_frame": 0, "finish_frame": 8, "fps": 0},
                        {"start_frame": 0, "finish_frame": 8, "fps": float("nan")},
                        {"start_frame": False, "finish_frame": 8, "fps": 25},
                        {"start_frame": 0, "finish_frame": 8, "fps": True}):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                timing(invalid)

    def test_isolated_reflection_and_interrupted_sequence(self):
        self.assertTrue(self.sampled["reflection"]["finish_hint"])
        self.assertTrue(self.sampled["bright"]["glare"])
        self.assertFalse(self.sampled["bright"]["finish_hint"])
        self.assertEqual(self.sampled["yellow-distractor"]["lane"], "unavailable")
        clean = timeline(self.clean, self.sampled)
        broken = timeline(read_json(FIXTURES / "interrupted-trace.json"), self.sampled)
        self.assertEqual(clean["finish_window_frames"], [17])
        self.assertEqual(broken["finish_window_frames"], [])
        self.assertEqual(broken["manual_finish_frame"], clean["manual_finish_frame"])
        self.assertEqual(broken["elapsed_s"], 0.24)
        self.assertFalse(broken["classroom_evidence_complete"])

    def test_gap_threshold_and_boundary_override(self):
        for gap, expected in ((160, [17]), (161, [])):
            trace = deepcopy(self.clean)
            increase = gap - 40
            for item in trace["frames"][6:]:
                item["ms"] += increase
            with self.subTest(gap=gap):
                self.assertEqual(timeline(trace, self.sampled)["finish_window_frames"], expected)
        for name in ("boundary_crossed", "fall"):
            trace = deepcopy(self.clean)
            trace["marks"][name] = True
            self.assertFalse(timeline(trace, self.sampled)["classroom_evidence_complete"])

    def test_repeat_or_bad_annotation_is_rejected(self):
        for index, changes in ((1, {"ms": 400}), (1, {"sample": "center"}), (1, {"sample": "missing"}), (2, {"index": 10})):
            trace = deepcopy(self.clean)
            trace["frames"][index].update(changes)
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                timeline(trace, self.sampled)
        self.clean["marks"]["stop_frame"] = 99
        with self.assertRaisesRegex(ValueError, "refer to frames"):
            timeline(self.clean, self.sampled)


@unittest.skipUnless(HAS_VISION, "Install the optional vision dependencies")
class VisionTests(unittest.TestCase):
    def test_recompute_from_all_shipped_pngs(self):
        from lane import assess_image, read_image
        for name, result in observations().items():
            with self.subTest(name=name):
                expected = {key: value for key, value in result.items() if key != "sha256"}
                path = FIXTURES / "vision" / "frames" / (name + ".png")
                self.assertEqual(assess_image(read_image(path)), expected)


@unittest.skipUnless(HAS_HARDWARE, "Available in the hardware archive")
class EvidenceTests(unittest.TestCase):
    def test_exact_lesson_format_model_time_and_synthetic_fixture(self):
        from hardware.capture import FIELDS, descriptor
        with TemporaryDirectory(dir=Path(__file__).resolve().parent, prefix="capture-check-") as raw:
            folder = Path(raw)
            archive = folder / "original.zip"
            evidence = folder / "offline-only.log"
            original = b"Test evidence for rejected physical confirmation. No attached equipment."
            evidence.write_bytes(original)
            sample = FIXTURES / "vision" / "frames" / "center.png"
            with ZipFile(archive, "w") as bundle:
                bundle.writestr("KIT.json", json.dumps({"id": "competition", "mode": "hardware", "version": "1.0.8",
                                                       "lessonId": "sprint-prepare", "models": ["Mini Pi+", "ROSMan"]}))
                bundle.write(sample, "fixtures/vision/frames/center.png")
            station = dict.fromkeys(FIELDS, "offline-test")
            station.update(recorded_at="2026-12-01T08:00:00+08:00", outcome="aborted")
            for model in ("Mini Pi+", "ROSMan"):
                report = descriptor({**station, "model": model}, archive, [evidence], "sprint-prepare")
                self.assertEqual(report["package_sha256"], hashlib.sha256(archive.read_bytes()).hexdigest())
                self.assertEqual(report["evidence"][0]["sha256"], hashlib.sha256(original).hexdigest())
                self.assertEqual(report["outcome"], "aborted")
            station["model"] = "Mini Pi+"
            with self.assertRaisesRegex(ValueError, "exact sprint lesson"):
                descriptor(station, archive, [evidence], "sprint-video")
            with self.assertRaisesRegex(ValueError, "Synthetic"):
                descriptor(station, archive, [sample], "sprint-prepare")
            with self.assertRaisesRegex(ValueError, "explicit time zone"):
                descriptor({**station, "recorded_at": "2026-12-01T08:00:00"}, archive, [evidence], "sprint-prepare")


if __name__ == "__main__":
    unittest.main()
