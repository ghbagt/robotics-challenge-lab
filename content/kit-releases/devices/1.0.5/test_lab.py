import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

from lab import ROOT, check, load


class ImageSetupTests(unittest.TestCase):
    def setUp(self):
        self.fixtures = ROOT / "fixtures"
        self.reference = load(self.fixtures / "reference.json")
        self.observation = load(self.fixtures / "observation.json")
        self.image = self.fixtures / "training.txt"

    def test_baseline_matches_expected_report(self):
        expected = load(self.fixtures / "expected.json")["image-setup"]
        self.assertEqual(check(self.image, self.reference, self.observation), expected)

    def test_same_size_change_fails_only_digest(self):
        report = check(self.fixtures / "altered.txt", self.reference, self.observation)
        self.assertEqual(report["image_bytes"], self.reference["expected_bytes"])
        self.assertEqual(report["mismatches"], ["sha256"])
        self.assertFalse(report["preflight_match"])

    def test_board_media_mapping(self):
        self.observation["controller"] = "Jetson Orin Nano"
        self.assertEqual(check(self.image, self.reference, self.observation)["mismatches"], ["controller"])
        self.reference["controller"] = "Jetson Orin Nano"
        self.assertEqual(check(self.image, self.reference, self.observation)["mismatches"], ["board_media"])
        self.reference["storage_type"] = self.observation["storage_type"] = "M.2 NVMe SSD"
        self.assertTrue(check(self.image, self.reference, self.observation)["preflight_match"])

    def test_target_flags_and_retained_copy(self):
        for key, observation, error in (
            ("target_id", "unrelated-tag", "target_id"),
            ("target_is_system", True, "target_not_system"),
            ("target_is_boot", True, "target_not_boot"),
            ("original_retained", False, "separate_original"),
        ):
            with self.subTest(key=key):
                report = check(self.image, self.reference, {**self.observation, key: observation})
                self.assertEqual(report["mismatches"], [error])
        label = self.observation["target_id"]
        report = check(self.image, {**self.reference, "original_id": label}, {**self.observation, "original_id": label})
        self.assertEqual(report["mismatches"], ["separate_original"])

    def test_malformed_or_mixed_inputs_rejected(self):
        for reference, observation, image in (
            ({**self.reference, "expected_sha256": "abcd"}, self.observation, self.image),
            (self.reference, {**self.observation, "target_is_system": "false"}, self.image),
            (self.reference, {**self.observation, "scope": "station_observation"}, self.image),
            (self.reference, self.observation, self.fixtures),
        ):
            with self.subTest(reference=reference, observation=observation, image=image):
                with self.assertRaises(ValueError):
                    check(image, reference, observation)

    def test_exit_status_distinguishes_mismatch_and_missing_file(self):
        for file, status in (("altered.txt", 1), ("missing.txt", 2)):
            with self.subTest(file=file):
                call = subprocess.run([
                    sys.executable, "-B", "lab.py", "image-setup", "--image", f"fixtures/{file}",
                    "--approval", "fixtures/reference.json", "--observation", "fixtures/observation.json",
                ], cwd=ROOT, capture_output=True, check=False)
                self.assertEqual(call.returncode, status)

    @unittest.skipUnless((ROOT / "hardware/capture.py").is_file(), "hardware archive only")
    def test_capture_rejects_classroom_report_and_different_zip(self):
        from hardware.capture import make_report

        with TemporaryDirectory(dir=ROOT) as scratch:
            folder = Path(scratch)
            archive = folder / "hardware.zip"
            preflight_file, boot_file, original = (folder / f for f in ("preflight.json", "boot.json", "original.log"))
            station = {
                "model": self.reference["model"], "asset_id": self.reference["asset_id"], "controller": self.reference["controller"],
                "firmware": "unit-test", "os": "unit-test", "ros": "unit-test", "station": "unit-test",
                "recorded_at": "2026-01-01", "operator": "unit-test", "conditions": "synthetic", "criteria": "unit test",
                "outcome": "passed",
            }
            identity = {"id": "devices", "lessonId": "image-setup", "version": "1.0.5", "mode": "hardware",
                        "models": [station["model"]]}
            result = check(self.image, self.reference, self.observation)
            boot = {
                **result["observed"], "scope": "station_first_boot", "image_sha256": result["image_sha256"],
                "image_version": result["image_version"], "os": station["os"], "ros": station["ros"],
                "writer_verified": True, "cold_boot_ok": True, "original_retained": True,
            }
            boot_file.write_text(json.dumps(boot), encoding="utf-8")
            original.write_text("Synthetic test log only", encoding="utf-8")
            preflight_file.write_text(json.dumps(result), encoding="utf-8")
            for version in ("1.0.0", "1.0.5"):
                with ZipFile(archive, "w") as bundle:
                    bundle.writestr("KIT.json", json.dumps({**identity, "version": version}))
                issue = "1.0.5" if version == "1.0.0" else "station preflight"
                with self.subTest(version=version), self.assertRaisesRegex(ValueError, issue):
                    make_report(station, archive, [original], preflight_file, boot_file)
            self.assertEqual(make_report({**station, "outcome": "aborted"}, archive, [original])["outcome"], "aborted")
            result = check(self.image, {
                **self.reference, "scope": "station_reference", "reference": "https://example.invalid/image-reference",
            }, {**self.observation, "scope": "station_observation"})
            preflight_file.write_text(json.dumps(result), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "retained original"):
                boot_file.write_text(json.dumps({**boot, "cold_boot_ok": False}), encoding="utf-8")
                make_report(station, archive, [original], preflight_file, boot_file)
            boot_file.write_text(json.dumps(boot), encoding="utf-8")
            report = make_report(station, archive, [original], preflight_file, boot_file)
            self.assertEqual(report["outcome"], "passed")  # Synthetic validation of tool rules only.
            self.assertEqual([entry["name"] for entry in report["evidence"]], ["preflight.json", "boot.json", "original.log"])


if __name__ == "__main__":
    unittest.main()
