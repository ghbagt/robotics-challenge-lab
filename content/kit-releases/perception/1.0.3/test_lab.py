import copy
from pathlib import Path
import socket
import tempfile
import unittest
from unittest.mock import patch

from lab import export, run, summary, verify
from ros2_nodes import require_environment
from transport import capture_socket
from twist import LOCAL_SCOPE, ROOT, ZERO, encode, frames, inspect, read_json


class LabTests(unittest.TestCase):
    def fixture(self, name):
        return ROOT / "fixtures" / (name + ".json")

    def capture(self):
        return {"scope": LOCAL_SCOPE, "terminal": "sender_closed", "frames": frames(read_json(self.fixture("baseline")))}

    def test_two_processes_deliver_zero(self):
        result = inspect(run(self.fixture("baseline")))
        self.assertEqual(summary(result), read_json(self.fixture("expected"))["ros"])
        self.assertEqual([item["event"] for item in result["events"]], ["accepted", "accepted", "zero_received", "simulator_halt"])
        self.assertEqual(result["events"][-1]["effective_twist"], ZERO)
        self.assertEqual(result["events"][-1]["t_ms"], 200)
        self.assertEqual(result["events"][0]["twist"]["angular"]["z"], -0.1)

    def test_two_processes_expose_three_distinct_faults(self):
        scenarios = {"missing-stop": ("missing_stop", 2), "wrong-topic": ("no_matching_topic", 0),
                     "late-stop": ("watchdog_gap", 2)}
        for name, (reason, accepted) in scenarios.items():
            with self.subTest(name=name):
                result = inspect(run(self.fixture(name)))
                self.assertEqual((result["passed"], result["received_zero"], result["simulator_zeroed"]), (False, False, True))
                self.assertEqual((result["reason"], result["messages_accepted"]), (reason, accepted))
                if reason == "watchdog_gap":
                    self.assertEqual(result["events"][-1]["t_ms"], 350)

    def test_gap_boundary_duplicate_clock_and_after_stop(self):
        capture = self.capture()
        capture["frames"][2]["t_ms"] = 350
        self.assertTrue(inspect(capture)["passed"])
        capture["frames"][2]["t_ms"] = 100
        self.assertEqual(inspect(capture)["reason"], "nonincreasing_time")
        capture["frames"][2]["t_ms"] = 200
        capture["frames"].append({**capture["frames"][0], "seq": 4, "t_ms": 300})
        result = inspect(capture)
        self.assertEqual(result["reason"], "packet_after_stop")
        self.assertTrue(result["received_zero"])
        self.assertFalse(result["passed"])

    def test_rejects_wrong_type_wrong_axis_and_bad_sequence(self):
        normal = self.capture()
        samples = [("wrong_type", {"type": "std_msgs/msg/String"}), ("bad_sequence", {"seq": 3}),
                   ("invalid_twist", {"twist": {**ZERO, "linear": {"x": 0.0, "y": 0.04, "z": 0.0}}}),
                   ("invalid_twist", {"twist": {**ZERO, "linear": {"x": float("nan"), "y": 0.0, "z": 0.0}}})]
        for reason, replacement in samples:
            with self.subTest(reason=reason, replacement=replacement):
                capture = copy.deepcopy(normal)
                capture["frames"][0].update(replacement)
                self.assertEqual(inspect(capture)["reason"], reason)
        case = read_json(self.fixture("baseline"))
        case["samples"][0]["linear_x"] = True
        with self.assertRaises(ValueError):
            frames(case)
        case["samples"][0]["linear_x"] = 0.21
        with self.assertRaises(ValueError):
            frames(case)

    def test_open_connection_without_updates_times_out(self):
        nonce = "a" * 32
        receiver, sender = socket.socketpair()
        with receiver, sender:
            sender.sendall(encode({"scope": LOCAL_SCOPE, "session": nonce}) + encode(self.capture()["frames"][0]))
            rows, terminal = capture_socket(receiver, nonce, 0.1)
        receipt = inspect({"scope": LOCAL_SCOPE, "frames": rows, "terminal": terminal})
        self.assertEqual(receipt["reason"], "idle_timeout")
        self.assertEqual(receipt["messages_accepted"], 1)
        self.assertFalse(receipt["received_zero"])
        self.assertTrue(receipt["simulator_zeroed"])

    def test_verified_receipts_reject_edited_content(self):
        capture = self.capture()
        receipt = inspect(capture)
        with tempfile.TemporaryDirectory(dir=ROOT) as folder:
            path = Path(folder) / "evidence"
            export(path, capture, receipt)
            self.assertEqual(verify(path), receipt)
            with self.assertRaises(FileExistsError):
                export(path, capture, receipt)
            with (path / "receipt.json").open("ab") as stream:
                stream.write(b"\n")
            with self.assertRaisesRegex(ValueError, "differs from replay"):
                verify(path)

    def test_ros2_requires_explicit_humble_local_only_and_domain(self):
        clean = {"ROS_DISTRO": "humble", "ROS_DOMAIN_ID": "77", "ROS_LOCALHOST_ONLY": "1"}
        with patch.dict("os.environ", clean, clear=True):
            require_environment()
        for change in ({"ROS_DOMAIN_ID": "0"}, {"ROS_LOCALHOST_ONLY": "0"}, {"ROS_DISTRO": "jazzy"},
                       {"ROS_DISCOVERY_SERVER": "configured"}, {"CYCLONEDDS_URI": "configured"}):
            with self.subTest(change=change), patch.dict("os.environ", {**clean, **change}, clear=True):
                with self.assertRaises(ValueError):
                    require_environment()


if __name__ == "__main__":
    unittest.main()
