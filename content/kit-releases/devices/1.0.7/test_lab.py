import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

from lab import gait
from preflight import LAUNCH_FILE, inspect_example, os_release, report

ROOT = Path(__file__).resolve().parent


def fixture(name):
    return json.loads((ROOT / "fixtures" / name).read_text(encoding="utf-8"))


class WalkTests(unittest.TestCase):
    def test_default_matches_course_expected(self):
        self.assertEqual(gait(fixture("sixleg-walk.json")), fixture("expected.json")["sixleg-walk"])

    def test_signed_boundary_and_empty_out_of_bounds(self):
        data = fixture("sixleg-walk.json")
        data["targets_mm"] = [-30, 30, 0]
        self.assertTrue(gait(data)["ready"])
        data["targets_mm"] = [31, -31]
        self.assertEqual(gait(data)["out_of_bounds_steps"], [1, 2])

    def test_invalid_phase_does_not_create_new_numbering(self):
        data = fixture("sixleg-walk.json")
        data["targets_mm"] = [0]
        for leg in [True, 1.0, 0, 9, 3]:
            with self.subTest(leg=leg):
                data["support_phases"][0][0] = leg
                self.assertFalse(gait(data)["alternating_support"])
                self.assertFalse(gait(data)["ready"])
        data["support_phases"][0] = [1, 3, 6]
        self.assertFalse(gait(data)["alternating_support"])

    def test_reject_nonfinite_or_empty_inputs(self):
        for field, value in (("targets_mm", []), ("targets_mm", [float("nan")]),
                             ("workspace_mm", 0), ("targets_mm", [True])):
            with self.subTest(field=field, value=value):
                data = fixture("sixleg-walk.json")
                data[field] = value
                with self.assertRaises(ValueError):
                    gait(data)


class PreflightTests(unittest.TestCase):
    def test_environment_fixture_stays_pending(self):
        result = report("rospider-pi5", fixture("preflight-pi.example.json"), "fixture")
        self.assertTrue(result["prerequisites_detected"])
        self.assertEqual(result["source"], "fixture")
        self.assertEqual(result["hardware_verification"], "pending")
        self.assertIn("launch_and_stop_review", result["manual_review"])

    def test_wrong_board_or_non_humble_shell_requires_check(self):
        sample = fixture("preflight-pi.example.json")
        self.assertFalse(report("rospider-jetson-nano", sample, "fixture")["prerequisites_detected"])
        sample["board"] = "NVIDIA Jetson Orin Nano Developer Kit"
        self.assertTrue(report("rospider-jetson-orin", sample, "fixture")["prerequisites_detected"])
        self.assertFalse(report("rospider-jetson-nano", sample, "fixture")["prerequisites_detected"])
        sample["ros_distro"] = "jazzy"
        self.assertFalse(report("rospider-jetson-orin", sample, "fixture")["prerequisites_detected"])

    def test_spiderpi_needs_manual_pc_software_confirmation(self):
        sample = {"system": "Linux", "board": "Raspberry Pi 5 Model B",
                  "os_id": "debian", "os_version": "12"}
        result = report("spiderpi-pi5", sample, "fixture")
        self.assertTrue(result["prerequisites_detected"])
        self.assertIn("spiderpi_pc_software_and_stop", result["manual_review"])
        self.assertFalse(report("rospider-pi5", sample, "fixture")["prerequisites_detected"])

    def test_os_release_records_only_distribution(self):
        self.assertEqual(os_release('ID=ubuntu\nVERSION_ID="22.04"\nOTHER=discarded'),
                         {"ID": "ubuntu", "VERSION_ID": "22.04"})

    def test_first_ament_prefix_and_duplicate_launch_files(self):
        with TemporaryDirectory(dir=ROOT) as temporary:
            def add_example(prefix, directories):
                share = Path(temporary) / prefix / "share"
                marker = share / "ament_index" / "resource_index" / "packages" / "example"
                marker.parent.mkdir(parents=True)
                marker.touch()
                for folder in directories:
                    launch = share / "example" / folder / LAUNCH_FILE
                    launch.parent.mkdir(parents=True)
                    launch.touch()
                return share.parent

            good = add_example("good", ["launch"])
            duplicate = add_example("duplicate", ["launch", "shadow"])
            empty = add_example("empty", [])
            self.assertEqual(inspect_example([""]), {"example_installed": False, "launch_matches": 0})
            self.assertEqual(inspect_example([good, duplicate])["launch_matches"], 1)
            self.assertEqual(inspect_example([duplicate, good])["launch_matches"], 2)
            self.assertEqual(inspect_example([empty, good])["launch_matches"], 0)


@unittest.skipUnless((ROOT / "hardware" / "capture.py").is_file(), "field files are in the hardware archive")
class EvidenceTests(unittest.TestCase):
    def test_capture_requires_exact_hardware_archive_and_real_preflight_source(self):
        from hardware.capture import REQUIRED, descriptor, digest

        with TemporaryDirectory(dir=ROOT) as temporary:
            folder = Path(temporary)
            archive = folder / "candidate.zip"
            observed = folder / "preflight.json"
            notes = folder / "observations.csv"
            notes.write_text("0,preflight\n", encoding="utf-8")
            data = {name: "test" for name in REQUIRED}
            data.update(model="ROSpider", profile="rospider-pi5", outcome="passed",
                        recorded_at="2026-11-30T10:15:00+08:00")
            kit = {"id": "devices", "lessonId": "sixleg-walk", "version": "1.0.7", "models": ["ROSpider"]}

            def write_zip(mode):
                with ZipFile(archive, "w") as zipped:
                    zipped.writestr("KIT.json", json.dumps({**kit, "mode": mode}))
                    zipped.write(ROOT / "fixtures/support-baseline.json", "fixtures/support-baseline.json")
                    zipped.write(ROOT / "hardware/support-observation.template.csv", "hardware/support-observation.template.csv")

            sample = fixture("preflight-pi.example.json")
            observed.write_text(json.dumps(report("rospider-pi5", sample, "fixture")), encoding="utf-8")
            write_zip("hardware")
            with self.assertRaisesRegex(ValueError, "on-device preflight"):
                descriptor(data, archive, observed, [notes])

            observed.write_text(json.dumps(report("rospider-pi5", sample, "device_observation")), encoding="utf-8")
            write_zip("local")
            with self.assertRaisesRegex(ValueError, "hardware archive"):
                descriptor(data, archive, observed, [notes])

            write_zip("hardware")
            result = descriptor(data, archive, observed, [notes])
            self.assertEqual(result["package_sha256"], digest(archive))
            self.assertEqual(result["evidence"][1], {"name": "observations.csv", "sha256": digest(notes)})
            with self.assertRaisesRegex(ValueError, "distinct filenames"):
                descriptor(data, archive, observed, [observed])
            with self.assertRaisesRegex(ValueError, "Classroom graphics"):
                descriptor(data, archive, observed, [ROOT / "fixtures/support-baseline.json"])
            with self.assertRaisesRegex(ValueError, "blank templates"):
                descriptor(data, archive, observed, [ROOT / "hardware/support-observation.template.csv"])

            sample["board"] = "mismatched"
            observed.write_text(json.dumps(report("rospider-pi5", sample, "device_observation")), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "environment checks"):
                descriptor(data, archive, observed, [notes])
            data["outcome"] = "aborted"
            self.assertEqual(descriptor(data, archive, observed, [notes])["outcome"], "aborted")
