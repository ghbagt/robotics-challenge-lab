import unittest

from lab import play_gate


class PlayGateTests(unittest.TestCase):
    def test_open_at_boundary(self):
        self.assertEqual(play_gate([(8, 100, "FORCE_START"), (7, 103, "STOP")], 110, 10), "open_play")

    def test_new_stop(self):
        self.assertEqual(play_gate([(8, 100, "FORCE_START"), (9, 104, "STOP")], 110, 10), "hold_stop")

    def test_same_command_can_refresh(self):
        self.assertEqual(play_gate([(8, 100, "FORCE_START"), (8, 107, "FORCE_START")], 116, 10), "open_play")

    def test_exact_duplicate_cannot_refresh(self):
        self.assertEqual(play_gate([(8, 100, "FORCE_START"), (8, 100, "FORCE_START")], 111, 10), "hold_stale")

    def test_conflict_survives_same_counter(self):
        self.assertEqual(play_gate([(8, 100, "FORCE_START"), (8, 102, "STOP"), (8, 108, "FORCE_START")], 110, 10), "hold_conflict")

    def test_new_counter_clears_conflict(self):
        self.assertEqual(play_gate([(8, 100, "STOP"), (8, 105, "FORCE_START"), (9, 109, "HALT")], 110, 10), "hold_halt")

    def test_restart_stays_closed(self):
        self.assertEqual(play_gate([(4, 90, "PREPARE_KICKOFF_BLUE"), (5, 100, "NORMAL_START")], 101, 10), "hold_restart")

    def test_future_clock(self):
        self.assertEqual(play_gate([(8, 121, "FORCE_START")], 120, 10), "hold_clock")

    def test_missing(self):
        self.assertEqual(play_gate([], 120, 10), "hold_missing")
