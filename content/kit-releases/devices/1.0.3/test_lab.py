from contextlib import closing
import json
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
import unittest

from action_preview import preview_export, review_rows
from lab import poses
from preflight import DEMO_PATH, observe, report

ROOT = Path(__file__).resolve().parent


def fixture(name):
    return json.loads((ROOT / "fixtures" / name).read_text(encoding="utf-8"))


class AngleTests(unittest.TestCase):
    def test_baseline(self):
        self.assertEqual(poses(fixture("rosman-actions.json")), fixture("expected.json")["rosman-actions"])

    def test_boundaries_and_nonnumeric_values(self):
        data = {"frames": [{"joint": -4}, {"joint": 5}], "limits": {"joint": [-4, 5]}}
        self.assertTrue(poses(data)["ready"])
        for value in (True, "5", float("inf"), 5.01):
            with self.subTest(value=value):
                data["frames"][1]["joint"] = value
                self.assertEqual(poses(data)["unsafe"], [{"frame": 2, "joint": "joint"}])

    def test_missing_joint_and_reversed_limits(self):
        self.assertEqual(poses({"frames": [{"hip": 5}], "limits": {}})["unsafe"], [{"frame": 1, "joint": "hip"}])
        with self.assertRaises(ValueError):
            poses({"frames": [{"hip": 5}], "limits": {"hip": [8, 5]}})


class ExportTests(unittest.TestCase):
    def setUp(self):
        self.rows = fixture("action-rows.example.json")
        self.limits = fixture("action-limits.example.json")

    def test_fixture_preview_and_required_servo_limits(self):
        result = review_rows(self.rows, self.limits)
        self.assertTrue(result["preview_complete"])
        self.assertEqual(result["valid_duration_sum_ms"], 1000)
        self.assertEqual(result["hardware_verification"], "pending")
        incomplete = review_rows(self.rows, {"1": [490, 520]})
        self.assertFalse(incomplete["preview_complete"])
        self.assertEqual(incomplete["missing_limits_for_servos"], [2])

    def test_bad_tick_duration_and_exceeded_limit(self):
        self.rows[0] = [1, 19, 1001, 511]
        result = review_rows(self.rows, self.limits)
        self.assertEqual(result["issues"], [
            {"frame": 1, "code": "invalid_duration_ms"},
            {"frame": 1, "code": "invalid_servo_ticks", "servo": 1},
            {"frame": 1, "code": "servo_limits_exceeded", "servo": 2},
        ])
        self.assertFalse(result["preview_complete"])

    def test_issues_display_is_bounded_without_losing_total(self):
        data = review_rows([[item, -1, -1] for item in range(40)], {})
        self.assertEqual(data["issue_count"], 80)
        self.assertEqual(len(data["issues"]), 50)

    def test_read_only_sqlite_export(self):
        with TemporaryDirectory(dir=ROOT) as temporary:
            export = Path(temporary) / "01 action.d6a"
            with closing(sqlite3.connect(export)) as db:
                db.execute("CREATE TABLE ActionGroup (idx INTEGER, duration INTEGER, s1 INTEGER, s2 INTEGER)")
                db.executemany("INSERT INTO ActionGroup VALUES (?, ?, ?, ?)", self.rows)
                db.commit()
            original = export.read_bytes()
            before = export.stat().st_mtime_ns
            result = preview_export(export, self.limits)
            self.assertEqual(result["source"], "action_export")
            self.assertTrue(result["preview_complete"])
            self.assertEqual(result["frame_count"], 3)
            self.assertEqual(export.read_bytes(), original)
            self.assertEqual(export.stat().st_mtime_ns, before)
            self.assertEqual(list(Path(temporary).iterdir()), [export])
            export.with_name(export.name + "-wal").touch()
            with self.assertRaisesRegex(ValueError, "sidecar"):
                preview_export(export, self.limits)

    def test_requires_a_regular_action_table(self):
        with TemporaryDirectory(dir=ROOT) as temporary:
            invalid = Path(temporary) / "wrong.d6a"
            with closing(sqlite3.connect(invalid)) as db:
                db.execute("CREATE VIEW ActionGroup AS SELECT 1, 300, 500")
            with self.assertRaisesRegex(ValueError, "ordinary ActionGroup"):
                preview_export(invalid, self.limits)


class EnvironmentTests(unittest.TestCase):
    def test_ros1_and_directory_are_required(self):
        sample = fixture("ros-container.example.json")
        result = report("ros-container", sample, "fixture")
        self.assertTrue(result["prerequisites_detected"])
        self.assertEqual(result["hardware_verification"], "pending")
        sample["ros_version"] = "2"
        self.assertFalse(report("ros-container", sample, "fixture")["prerequisites_detected"])
        sample["ros_version"] = "1"
        sample["action_directories"].append("ROSMan_controller/ActionGroups")
        self.assertFalse(report("ros-container", sample, "fixture")["prerequisites_detected"])

    def test_pi_host_profile_does_not_accept_jetson(self):
        data = {"system": "Linux", "os_id": "debian", "os_version": "12", "board": "Raspberry Pi 5 Model B"}
        self.assertTrue(report("host", data, "fixture")["prerequisites_detected"])
        data["board"] = "NVIDIA Jetson Orin Nano Developer Kit"
        self.assertFalse(report("host", data, "fixture")["prerequisites_detected"])

    def test_file_presence_and_hash_without_running_vendor_demo(self):
        with TemporaryDirectory(dir=ROOT) as temporary:
            home = Path(temporary)
            workspace = home / "ros_ws"
            script = workspace / DEMO_PATH
            script.parent.mkdir(parents=True)
            script.write_text("raise RuntimeError('vendor demo must not execute')", encoding="utf-8")
            (home / "software" / "ROSMan_controller" / "ActionGroups").mkdir(parents=True)
            facts = observe("ros-container", workspace, home)
            self.assertEqual(len(facts["tutorial_demo_sha256"]), 64)
            self.assertEqual(facts["action_directories"], ["ROSMan_controller/ActionGroups"])
