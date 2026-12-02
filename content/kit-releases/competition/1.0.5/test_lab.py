"""Run baseline and fault replays, independent measured images and field checks."""
from copy import deepcopy
import hashlib
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

from lab import ROOT, observations, read, run
from replay import evaluate

HAS_VISION = all(importlib.util.find_spec(module) for module in ("cv2", "numpy"))
HAS_HARDWARE = (Path(__file__).with_name("hardware") / "capture.py").is_file()


class ReplayTests(unittest.TestCase):
    def setUp(self):
        self.samples = observations()
        self.case = read(ROOT / "rospider-success.json")

    def test_teaching_outputs(self):
        for lesson, expected in read(ROOT / "expected.json").items():
            self.assertEqual(run(lesson), expected)

    def test_real_case_and_recovery_replay(self):
        report = evaluate(read(ROOT / "rospider-recovery.json"), self.samples)
        self.assertEqual(report["status"], "completed")
        self.assertEqual(report["completed_stages"], ["pillars", "s_path", "lines", "shapes"])
        self.assertEqual(report["faults"], [{"at_ms": 560, "reason": "missing_ack"}])
        self.assertEqual(report["ignored"], ["unexpected:ack"])
        stopped = run("embodied-video")["failure"]
        self.assertEqual(stopped["status"], "failed")
        self.assertEqual(stopped["completed_stages"], [])
        self.assertEqual(stopped["ignored"], ["unexpected:ack", "unexpected:complete"])
        self.assertEqual(stopped["faults"][-1], {"at_ms": 2225, "reason": "missing_completion"})

    def test_freshness_at_and_over_limit(self):
        for milliseconds, accepted in ((250, True), (251, False)):
            case = deepcopy(self.case)
            case["events"][1]["capture_ms"] = case["events"][2]["at_ms"] - milliseconds
            report = evaluate(case, self.samples)
            self.assertEqual("step-1" in report["accepted_requests"], accepted)
            self.assertEqual("stale_observation" in report["ignored"], not accepted)

    def test_duplicate_bad_id_and_missing_stop(self):
        for change in ({"command_id": "other"}, {"at_ms": 510}, {"run_id": "other"}):
            case = deepcopy(self.case)
            case["events"][3].update(change)
            if change == {"command_id": "other"}:
                self.assertIn("unexpected:ack", evaluate(case, self.samples)["ignored"])
            else:
                with self.assertRaisesRegex(ValueError, "one run ID"):
                    evaluate(case, self.samples)
        self.case["events"].pop()
        self.assertEqual(evaluate(self.case, self.samples)["status"], "done")
        self.assertFalse(evaluate(self.case, self.samples)["stopped"])

    def test_duplicate_ack_and_reused_command_id(self):
        repeating_ack = {**self.case["events"][3], "at_ms": 521}
        self.case["events"].insert(4, repeating_ack)
        report = evaluate(self.case, self.samples)
        self.assertEqual(report["ignored"], ["unexpected:ack"])
        self.case["events"][7]["command_id"] = "step-1"
        self.assertIn("command_id_reused", evaluate(self.case, self.samples)["ignored"])

    def test_recovery_confirmation_and_reused_observation(self):
        case = read(ROOT / "rospider-recovery.json")
        case["events"][5]["confirmed_stopped"] = False
        result = evaluate(case, self.samples)
        self.assertIn("recovery_stop_unconfirmed", [item["reason"] for item in result["faults"]])
        self.assertEqual(result["status"], "failed")
        retry = read(ROOT / "rospider-recovery.json")
        retry["events"][6]["sample"] = "blue"
        self.assertIn("observation_reused", evaluate(retry, self.samples)["ignored"])

    def test_safety_and_mismatched_target(self):
        self.case["events"][1]["sample"] = "paired-red"
        self.assertIn("invalid_target", evaluate(self.case, self.samples)["ignored"])
        case = read(ROOT / "rospider-success.json")
        case["events"].insert(3, {"event": "safety_fault", "at_ms": 515, "run_id": case["run_id"]})
        report = evaluate(case, self.samples)
        self.assertEqual(report["status"], "failed")
        self.assertEqual(report["completed_stages"], [])

    def test_deadline_and_positive_completion(self):
        case = read(ROOT / "spiderpi-success.json")
        initial = case["events"][:3]
        run_id = case["run_id"]
        for last, status in ((2510, "aborted"), (2511, "failed")):
            short = {"model": "SpiderPi", "run_id": run_id, "events": initial + [
                {"event": "ack", "at_ms": 1010, "command_id": "step-1", "run_id": run_id},
                {"event": "complete", "at_ms": last, "command_id": "step-1", "positive": True, "run_id": run_id},
                {"event": "stop", "at_ms": 2520, "run_id": run_id},
            ]}
            report = evaluate(short, self.samples)
            self.assertEqual(report["status"], status)
            self.assertEqual(bool(report["completed_stages"]), status == "aborted")


@unittest.skipUnless(HAS_VISION, "Install optional vision dependencies")
class VisionTests(unittest.TestCase):
    def test_remeasure_shipped_pixels(self):
        from vision import assess, load_image
        for name, record in observations().items():
            with self.subTest(name=name):
                original = ROOT / "vision" / "frames" / (name + ".png")
                expected = {key: field for key, field in record.items() if key != "sha256"}
                self.assertEqual(assess(load_image(original)), expected)

    def test_excluding_and_revealing_top_roi(self):
        from vision import assess, load_image
        frame = load_image(ROOT / "vision" / "frames" / "top-only.png")
        self.assertEqual(assess(frame)["detections"], {})
        self.assertEqual(assess(frame, 0.0)["detections"]["yellow"]["shape"], "triangle")


@unittest.skipUnless(HAS_HARDWARE, "Available in the hardware ZIP")
class FieldTests(unittest.TestCase):
    def test_descriptor_prefers_exact_lesson_and_rejects_teaching_fixtures(self):
        from hardware.capture import descriptor, FIELDS
        with TemporaryDirectory(dir=Path(__file__).resolve().parent, prefix="capture-test-") as name:
            folder = Path(name)
            zip_path = folder / "classroom-hardware.zip"
            sample = ROOT / "vision" / "frames" / "blue.png"
            identification = {"id": "competition", "version": "1.0.5", "mode": "hardware",
                              "lessonId": "embodied-video", "models": ["ROSpider", "SpiderPi"]}
            with ZipFile(zip_path, "w") as output:
                output.writestr("KIT.json", json.dumps(identification))
                output.write(sample, "fixtures/vision/frames/blue.png")
            notes = folder / "fixture.log"
            notes.write_bytes(b"Offline descriptor test; no robot present.")
            station = dict.fromkeys(FIELDS, "test")
            station.update(model="ROSpider", outcome="aborted", recorded_at="2026-12-01T12:00:00+08:00")
            actual = descriptor(station, zip_path, [notes], "embodied-video")
            self.assertEqual(actual["package_sha256"], hashlib.sha256(zip_path.read_bytes()).hexdigest())
            self.assertEqual(actual["evidence"][0]["sha256"], hashlib.sha256(notes.read_bytes()).hexdigest())
            with self.assertRaisesRegex(ValueError, "Synthetic"):
                descriptor(station, zip_path, [sample], "embodied-video")
            with self.assertRaisesRegex(ValueError, "1.0.5 lesson"):
                descriptor(station, zip_path, [notes], "embodied-task")
            with self.assertRaisesRegex(ValueError, "ROSpider or SpiderPi"):
                descriptor({**station, "model": "SpiderPi Pro"}, zip_path, [notes], "embodied-video")
