import hashlib
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

from first_twist import MOTION_FRAMES, ZERO_FRAMES, plan, play
from lab import watchdog
from ros_course import LISTENER, MASTER_URI, MESSAGE_TYPE, TOPIC, require_course_environment, require_course_subscriber


ROOT = Path(__file__).parent
LOCAL_ENV = {"ROS_VERSION": "1", "ROS_DISTRO": "noetic", "ROS_MASTER_URI": MASTER_URI, "ROS_HOSTNAME": "127.0.0.1"}


class TeachingGraph:
    def __init__(self, subscribers=None, publishers=None, listener_uri="http://127.0.0.1:19643/", message_type=MESSAGE_TYPE):
        self.subscribers = ["/" + LISTENER] if subscribers is None else subscribers
        self.publishers = publishers or []
        self.listener_uri = listener_uri
        self.message_type = message_type

    def getSystemState(self):
        return [[(TOPIC, self.publishers)], [(TOPIC, self.subscribers)], []]

    def lookupNode(self, name):
        return self.listener_uri

    def getTopicTypes(self):
        return [(TOPIC, self.message_type)]


class ReferenceCases(unittest.TestCase):
    def setUp(self):
        self.sample = json.loads((ROOT / "fixtures/minipi-motion.json").read_text(encoding="utf-8"))

    def test_reference_fixture(self):
        expected = json.loads((ROOT / "fixtures/expected.json").read_text(encoding="utf-8"))
        self.assertEqual(watchdog(self.sample), expected["minipi-motion"])

    def test_around_exact_deadline(self):
        sample = dict(self.sample, last_update_s=0.2, timeout_s=0.1)
        self.assertEqual(watchdog(dict(sample, now_s=0.299)), dict(sample["requested"], stale=False))
        for value in (0.3, 0.301):
            self.assertEqual(watchdog(dict(sample, now_s=value)), {"linear_x": 0, "angular_z": 0, "stale": True})

    def test_rejects_backward_clock_and_nonfinite_motion(self):
        for sample in (dict(self.sample, now_s=0.4), dict(self.sample, timeout_s=0),
                       dict(self.sample, requested={"linear_x": float("nan"), "angular_z": 0}),
                       dict(self.sample, last_update_s=True)):
            with self.subTest(sample=sample), self.assertRaises(ValueError):
                watchdog(sample)

    def test_offline_preview_cli(self):
        run = subprocess.run([sys.executable, "-B", str(ROOT / "first_twist.py"), "--motion", "turn"],
                             check=True, capture_output=True, text=True, timeout=3)
        display = json.loads(run.stdout)
        self.assertEqual(display["mode"], "offline_preview")
        self.assertEqual(display["topic"], TOPIC)
        self.assertEqual(display["movement"], {"linear_x": 0, "angular_z": 0.12, "frames": MOTION_FRAMES})
        self.assertEqual(display["stop"], {"linear_x": 0, "angular_z": 0, "frames": ZERO_FRAMES})

    def test_messages_have_one_axis_and_finish_with_zero(self):
        for motion, pair in (("forward", (0.05, 0)), ("turn", (0, 0.12))):
            delivered = []
            self.assertFalse(play(plan(motion), lambda *value: delivered.append(value), pause=lambda _delay: None))
            self.assertEqual(delivered, [pair] * MOTION_FRAMES + [(0, 0)] * ZERO_FRAMES)

    def test_interruption_enters_stop_sequence(self):
        delivered = []

        def interrupt_first_sample(_delay):
            if len(delivered) == 1:
                raise KeyboardInterrupt()

        self.assertTrue(play(plan("forward"), lambda *value: delivered.append(value), pause=interrupt_first_sample))
        self.assertEqual(delivered, [(0.05, 0)] + [(0, 0)] * ZERO_FRAMES)

    def test_connection_guard_keeps_course_master_and_topic_isolation(self):
        require_course_environment(LOCAL_ENV)
        for key, outside in (("ROS_MASTER_URI", "http://localhost:11311"), ("ROS_HOSTNAME", "robot.test"),
                             ("ROS_DISTRO", "humble"), ("ROS_IP", "192.0.2.1"), ("ROS_NAMESPACE", "/robot")):
            with self.subTest(key=key), self.assertRaises(ValueError):
                require_course_environment(dict(LOCAL_ENV, **{key: outside}))
        require_course_subscriber(TeachingGraph())
        for graph in (TeachingGraph(subscribers=[]), TeachingGraph(subscribers=["/" + LISTENER, "/bridge"]),
                      TeachingGraph(publishers=["/prior_publisher"]), TeachingGraph(listener_uri="http://192.0.2.1:19643/"),
                      TeachingGraph(message_type="std_msgs/String")):
            with self.subTest(graph=graph), self.assertRaises(ValueError):
                require_course_subscriber(graph)


@unittest.skipUnless((ROOT / "hardware/capture.py").is_file(), "Only present in the hardware kit")
class FieldToolCases(unittest.TestCase):
    def test_capture_pins_the_archive_and_unicode_artifact(self):
        from hardware.capture import KIT, descriptor

        with TemporaryDirectory(dir=ROOT) as directory:
            folder = Path(directory)
            package = folder / "minipi-motion-1.0.2-hardware.zip"
            with ZipFile(package, "w") as archive:
                archive.writestr("KIT.json", json.dumps(KIT))
            evidence = folder / "现场预检.json"
            evidence.write_text('{"scope":"fixture"}\n', encoding="utf-8")
            station = json.loads((ROOT / "hardware/station.example.json").read_text(encoding="utf-8"))
            station.update({key: "复测样本" for key, value in station.items() if not value})
            station["outcome"] = "aborted"
            actual = descriptor(station, package, [evidence])
            self.assertEqual(actual["package_sha256"], hashlib.sha256(package.read_bytes()).hexdigest())
            self.assertEqual(actual["evidence"], [{"name": "现场预检.json", "sha256": hashlib.sha256(evidence.read_bytes()).hexdigest()}])
            self.assertEqual(actual["outcome"], "aborted")
            with self.assertRaisesRegex(ValueError, "distinct names"):
                descriptor(station, package, [evidence, evidence])
            with ZipFile(package, "w") as archive:
                archive.writestr("KIT.json", json.dumps(dict(KIT, mode="local")))
            with self.assertRaisesRegex(ValueError, "hardware ZIP"):
                descriptor(station, package, [evidence])

    def test_preflight_checks_installed_files_and_reads_graph_without_ros(self):
        from hardware.site_preflight import CONTROLLER, FILES, REFERENCE_BUILD, inspect_graph, inspect_installation, live_graph

        with TemporaryDirectory(dir=ROOT) as directory:
            folder = Path(directory)
            for name in FILES:
                target = folder / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(json.dumps({"build": REFERENCE_BUILD}) if name == "version.json" else "fixture", encoding="utf-8")
            self.assertTrue(inspect_installation(folder)["reference_layout_matches"])
            (folder / FILES[-1]).unlink()
            self.assertFalse(inspect_installation(folder)["reference_layout_matches"])

        class StationGraph:
            def getSystemState(self):
                return [[("/cmd_vel", ["/joy_teleop"])], [("/cmd_vel", [CONTROLLER])], []]

            def getTopicTypes(self):
                return [("/cmd_vel", "geometry_msgs/Twist")]

        expected = {"expected_topic": "/cmd_vel", "twist_visible": True, "publisher_count": 1,
                    "handset_publisher_visible": True, "subscriber_count": 1, "controller_subscribed": True}
        self.assertEqual(inspect_graph(StationGraph()), expected)
        with self.assertRaisesRegex(ValueError, "station-approved local"):
            live_graph(LOCAL_ENV)


if __name__ == "__main__":
    unittest.main()
