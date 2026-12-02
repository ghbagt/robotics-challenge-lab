"""Verify the two ZIP variants with local fixtures only."""
import json
from importlib.util import find_spec
from pathlib import Path
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from action_preview import COLUMNS, inspect_actions, read_d6a, sha256
from lab import threshold_trial
from preflight import evaluate, read_profile
from vision_preview import measure, run, thresholds


ROOT = Path(__file__).resolve().parent
FIXTURES = ROOT / "fixtures"


def read(name):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


class TonyPiExerciseTests(unittest.TestCase):
    def test_preserved_lesson_output(self):
        self.assertEqual(threshold_trial(read("tonypi-actions.json")), read("expected.json")["tonypi-actions"])
        demo = read("tonypi-actions.json")
        demo["variant"]["settings"]["threshold"] = 41
        self.assertEqual(threshold_trial(demo)["changed"], ["light", "threshold"])
        self.assertFalse(threshold_trial(demo)["controlled"])

    def test_rejects_float_count_and_missing_fixed_variable(self):
        data = read("tonypi-actions.json")
        data["variant"]["detections"] = 8.0
        with self.assertRaisesRegex(ValueError, "integers"):
            threshold_trial(data)
        data = read("tonypi-actions.json")
        del data["variant"]["settings"]["threshold"]
        with self.assertRaisesRegex(ValueError, "identical"):
            threshold_trial(data)

    def test_reveals_first_invalid_frame_and_exact_servo(self):
        rows = read("action-rows.example.json")["rows"]
        limits = read("action-limits.example.json")
        report = inspect_actions(rows, limits)
        self.assertTrue(report["ready"])
        self.assertEqual(report["total_ms"], 1000)
        rows[1][2] = 511
        self.assertEqual(inspect_actions(rows, limits)["issues"],
                         [{"frame": 2, "issue": "tick_outside_limit", "servo": "Servo1", "value": 511}])
        del limits["servo_ticks"]["Servo18"]
        with self.assertRaisesRegex(ValueError, "18 servos"):
            inspect_actions(rows, limits)

    def test_checks_duration_and_frame_sequence(self):
        rows = read("action-rows.example.json")["rows"]
        rows[1][0] = 8
        rows[2][1] = 401
        result = inspect_actions(rows, read("action-limits.example.json"))
        self.assertEqual([item["issue"] for item in result["issues"]],
                         ["nonconsecutive_index", "frame_time_outside_limit", "total_time_over_limit"])

    def test_actual_d6a_structure_is_read_without_change(self):
        with TemporaryDirectory(dir=ROOT) as temp:
            path = Path(temp) / "example.d6a"
            db = sqlite3.connect(path)
            with db:
                db.execute("CREATE TABLE ActionGroup (" + ", ".join(f'"{name}" INTEGER' for name in COLUMNS) + ")")
                rows = read("action-rows.example.json")["rows"]
                db.executemany("INSERT INTO ActionGroup VALUES (" + ", ".join("?" for _ in COLUMNS) + ")", rows)
            db.close()
            digest = sha256(path)
            parsed, inspected = read_d6a(path)
            self.assertEqual([list(row) for row in parsed], rows)
            self.assertEqual(inspected, digest)
            self.assertEqual(sha256(path), digest)
            Path(str(path) + "-wal").touch()
            with self.assertRaisesRegex(ValueError, "sidecars"):
                read_d6a(path)
            Path(str(path) + "-wal").unlink()
            db = sqlite3.connect(path)
            with db:
                db.execute("ALTER TABLE ActionGroup RENAME COLUMN Servo18 TO Unexpected")
            db.close()
            with self.assertRaisesRegex(ValueError, "vendor order"):
                read_d6a(path)

    def test_lab_pixel_threshold_is_inclusive_and_diagonal_does_not_connect(self):
        document = read("lab-pixels.example.json")
        report = run(document)
        self.assertEqual([(row["selected_pixels"], row["largest_component_px"], row["detected"])
                          for row in report["samples"]], [(4, 3, True), (2, 1, False)])
        self.assertEqual(report["matches"], 1)
        low, high, _ = thresholds(document)
        corners = [[low, [0, 0, 0]], [[0, 0, 0], high]]
        self.assertEqual(measure(corners, low, high, 2),
                         {"selected_pixels": 2, "largest_component_px": 1, "detected": False})

    def test_paired_photo_path_binds_originals_and_rejects_wrong_folder(self):
        demo = read("lab-pixels.example.json")
        with TemporaryDirectory(dir=ROOT) as temp:
            folder = Path(temp)
            for i, sample in enumerate(demo["samples"]):
                sample["file"] = str(i) + ".jpg"
                (folder / sample["file"]).write_bytes(bytes([i]))
            with patch("vision_preview.prepare_photo", side_effect=[(sample["pixels"], "fixture") for sample in demo["samples"]]):
                result = run(demo, folder)
            self.assertEqual(result["samples"][1]["sha256"], sha256(folder / "1.jpg"))
            demo["samples"][1]["file"] = "../1.jpg"
            with patch("vision_preview.prepare_photo", return_value=(demo["samples"][0]["pixels"], "fixture")), self.assertRaisesRegex(ValueError, "basenames"):
                run(demo, folder)

    @unittest.skipUnless(find_spec("cv2") and find_spec("numpy"), "optional OpenCV photo test")
    def test_decode_two_synthetic_pngs_with_unicode_names(self):
        import cv2
        import numpy

        with TemporaryDirectory(dir=ROOT) as temp:
            folder = Path(temp)
            samples = []
            for name, color, light in [("高照度", 180, 80), ("低照度", 55, 55)]:
                image = numpy.full((12, 16, 3), [0, 0, color], dtype=numpy.uint8)
                ok, png = cv2.imencode(".png", image)
                self.assertTrue(ok)
                file = folder / (name + ".png")
                file.write_bytes(png.tobytes())
                samples.append({"name": name, "file": file.name, "light_lux": light, "target_present": True})
            bright = cv2.cvtColor(numpy.array([[[0, 0, 180]]], dtype=numpy.uint8), cv2.COLOR_BGR2LAB).tolist()[0][0]
            document = {"fixed_setup": "generated fixtures", "threshold": {"min": bright, "max": bright},
                        "min_component_px": 1, "samples": samples}
            report = run(document, folder)
            self.assertEqual(report["source"], "station-images")
            self.assertEqual(report["opencv_version"], cv2.__version__)
            self.assertEqual([row["largest_component_px"] for row in report["samples"]], [120_000, 0])

    def test_pi5_branch_and_os_checks_keep_demo_pending(self):
        data = read("station.example.json")
        profile = read_profile(data["profile"])
        args = data["board"], data["observed_os"], data["vendor_sha256"]
        good = evaluate(profile, "synthetic-fixture", *args)
        self.assertFalse(good["ready"])
        self.assertEqual(good["issues"], [])
        wrong = evaluate(profile, "linux-station", "Raspberry Pi 4 Model B", {"ID": "other"}, {})
        self.assertFalse(wrong["ready"])
        self.assertEqual(len(wrong["issues"]), 4)
        profile["model"] = "TonyPi"
        with self.assertRaisesRegex(ValueError, "TonyPi Pro"):
            read_profile(profile)

    @unittest.skipUnless((ROOT / "hardware/capture.py").exists(), "field evidence tools are present in the hardware ZIP")
    def test_field_descriptor_cli_binds_hardware_zip_and_unicode_log(self):
        template = ROOT / "hardware/station-record.template.json"
        station = json.loads(template.read_text(encoding="utf-8"))
        station = {field: value or "fixture" for field, value in station.items()}
        station.update(outcome="aborted", recorded_at="2025-01-01T10:30:00+08:00")
        with TemporaryDirectory(dir=ROOT) as temp:
            folder = Path(temp)
            station_path = folder / "station.json"
            station_path.write_text(json.dumps(station), encoding="utf-8")
            archive = folder / "test-hardware.zip"
            output = folder / "descriptor.json"
            origin = folder / "现场记录.log"
            origin.write_text("fixture only\n", encoding="utf-8")
            kit_info = {"id": "devices", "lessonId": "tonypi-actions", "version": "1.0.4", "mode": "hardware",
                        "models": ["TonyPi Pro"]}
            with ZipFile(archive, "w") as zip_file:
                zip_file.writestr("KIT.json", json.dumps(kit_info))
            command = [sys.executable, "-B", str(ROOT / "hardware/capture.py"), "--station", str(station_path),
                       "--archive", str(archive), "--output", str(output), str(origin)]
            result = subprocess.run(command, capture_output=True, check=False)
            self.assertEqual(result.returncode, 0, result.stderr)
            data = json.loads(output.read_text(encoding="utf-8"))
            self.assertEqual((data["outcome"], data["package_sha256"]), ("aborted", sha256(archive)))
            self.assertEqual(data["evidence"], [{"name": origin.name, "sha256": sha256(origin)}])
            output.unlink()
            station["outcome"] = "passed"
            station_path.write_text(json.dumps(station), encoding="utf-8")
            self.assertEqual(subprocess.run(command, capture_output=True, check=False).returncode, 2)
            self.assertFalse(output.exists())
            kit_info["mode"] = "local"
            with ZipFile(archive, "w") as zip_file:
                zip_file.writestr("KIT.json", json.dumps(kit_info))
            self.assertEqual(subprocess.run(command, capture_output=True, check=False).returncode, 2)


if __name__ == "__main__":
    unittest.main()
