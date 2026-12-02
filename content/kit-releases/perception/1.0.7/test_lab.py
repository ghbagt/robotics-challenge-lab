import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from lab import export, run, summary, verify
from twist import LOCAL_SCOPE, ROOT, TYPE, ZERO, inspect, read_json


def fixture(name):
    return ROOT / "fixtures" / (name + ".json")


class MessageIntroTests(unittest.TestCase):
    def test_zero_linear_speed_does_not_zero_angular_speed(self):
        capture = run(fixture("spin-then-zero"))
        report = inspect(capture)
        self.assertEqual(capture["scope"], LOCAL_SCOPE)
        self.assertEqual(capture["terminal"], "sender_closed")
        self.assertEqual(capture["frames"][0]["type"], TYPE)
        self.assertEqual(capture["frames"][0]["twist"]["linear"], ZERO["linear"])
        self.assertEqual(capture["frames"][0]["twist"]["angular"]["z"], 0.18)
        self.assertEqual(capture["frames"][1]["twist"], ZERO)
        self.assertEqual(summary(report), read_json(fixture("expected"))["rookie-message"])
        self.assertEqual([entry["event"] for entry in report["events"]],
                         ["accepted", "zero_received", "simulator_halt"])

    def test_quit_without_zero_means_no_zero_was_received(self):
        report = inspect(run(fixture("spin-without-zero")))
        self.assertEqual(report["packets_observed"], 1)
        self.assertEqual(report["messages_accepted"], 1)
        self.assertEqual(report["reason"], "missing_stop")
        self.assertFalse(report["received_zero"])
        self.assertTrue(report["simulator_zeroed"])

    def test_other_topic_leaves_received_zero_false_even_for_zero_payload(self):
        report = inspect(run(fixture("wrong-topic")))
        self.assertEqual(report["packets_observed"], 2)
        self.assertEqual(report["messages_accepted"], 0)
        self.assertEqual(report["reason"], "no_matching_topic")
        self.assertFalse(report["received_zero"])

    def test_listening_without_sender_times_out_and_cleans_up(self):
        initial = set(ROOT.glob("run-*"))
        result = inspect(run(None))
        self.assertEqual(set(ROOT.glob("run-*")), initial)
        self.assertEqual(result["packets_observed"], 0)
        self.assertEqual(result["messages_accepted"], 0)
        self.assertEqual(result["reason"], "accept_timeout")
        self.assertFalse(result["received_zero"])
        self.assertTrue(result["simulator_zeroed"])

    def test_learner_variant_preserves_left_and_right_sign(self):
        starter = read_json(ROOT / "starter" / "turn-right.json")
        with TemporaryDirectory(dir=ROOT) as working:
            amended = Path(working) / "your trial.json"
            self.assertEqual(inspect(run(ROOT / "starter" / "turn-right.json"))["reason"], "missing_stop")
            starter["samples"].append({"t_ms": 100, "linear_x": 0.0, "angular_z": 0.0})
            amended.write_text(json.dumps(starter), encoding="utf-8")
            capture = run(amended)
            self.assertEqual(capture["frames"][0]["twist"]["angular"]["z"], -0.16)
            self.assertTrue(inspect(capture)["passed"])

    def test_replay_rejects_changed_receipt_and_existing_export(self):
        capture = run(fixture("spin-then-zero"))
        report = inspect(capture)
        with TemporaryDirectory(dir=ROOT) as working:
            folder = Path(working) / "my receipt"
            export(folder, capture, report)
            self.assertEqual(verify(folder), report)
            with self.assertRaises(FileExistsError):
                export(folder, capture, report)
            with (folder / "capture.json").open("ab") as stream:
                stream.write(b"\n")
            with self.assertRaisesRegex(ValueError, "differs from replay"):
                verify(folder)
