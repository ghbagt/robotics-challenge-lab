import sqlite3
import unittest
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from lab import read_action_timing, schedule_window, trigger_action


class BeatWindowTests(unittest.TestCase):
    def test_nonuniform_boundary_and_exact_fit(self):
        self.assertEqual(schedule_window([0, 500, 1040, 1500], 2, 2, 1000, 80),
                         {"status": "fit", "trigger_ms": 420, "finish_ms": 1500, "slack_ms": 0})

    def test_lead_at_audio_start(self):
        self.assertEqual(schedule_window([0, 500, 1040], 1, 1, 450, 80),
                         {"status": "overrun", "trigger_ms": 0, "finish_ms": 530, "slack_ms": -30})

    def test_invalid_beats_and_arguments(self):
        for args in [([0, 500], 2, 1, 100, 30), ([0, 450, 450], 1, 2, 100, 30),
                     ([0, 500], 0, 1, 100, 30), ([0, 500], 1.5, 1, 100, 30),
                     ([-30, 500], 1, 1, 100, 30), ([0, 500], 1, 1, 100, -30)]:
            with self.subTest(args=args):
                self.assertEqual(schedule_window(*args),
                                 {"status": "invalid", "trigger_ms": None, "finish_ms": None, "slack_ms": None})


class CueTests(unittest.TestCase):
    def setUp(self):
        self.event = {"source": "vision", "event_id": "v2", "label": "hands_up", "confidence": 0.7, "age_ms": 100}
        self.actions = {"hands_up": "pose_up"}

    def check(self, updates, expected, event_id=None, occupied=False):
        actual = trigger_action("vision", dict(self.event, **updates), event_id, occupied, self.actions, 0.7, 100)
        self.assertEqual(actual, {"status": expected, "action": "pose_up" if expected == "accepted" else None})

    def test_boundaries_and_repeat(self):
        self.check({}, "accepted", "v1")
        self.check({}, "duplicate", "v2")

    def test_occupied_source_age_and_confidence_order(self):
        self.check({"source": "voice"}, "busy", occupied=True)
        self.check({"source": "voice", "age_ms": 101}, "wrong_source")
        self.check({"age_ms": 101, "confidence": 0.2}, "stale")
        self.check({"age_ms": -1}, "stale")
        self.check({"confidence": 0.69}, "low_confidence")
        self.check({"label": "unknown"}, "unknown")


class ActionTimingTests(unittest.TestCase):
    def test_readonly_database_and_invalid_time(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "sample.d6a"
            with closing(sqlite3.connect(path)) as database, database:
                database.execute("CREATE TABLE ActionGroup(Time)")
                database.executemany("INSERT INTO ActionGroup VALUES (?)", [(120,), (280,), (100,)])
            original = path.read_bytes()
            self.assertEqual(read_action_timing(path), {"frames": 3, "total_ms": 500, "min_ms": 100, "max_ms": 280})
            self.assertEqual(path.read_bytes(), original)
            with closing(sqlite3.connect(path)) as database, database:
                database.execute("INSERT INTO ActionGroup VALUES (0)")
            with self.assertRaises(ValueError):
                read_action_timing(path)
