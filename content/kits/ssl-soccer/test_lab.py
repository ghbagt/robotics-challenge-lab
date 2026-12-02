import unittest

from lab import approach


class ApproachTests(unittest.TestCase):
    def test_referee_has_priority(self):
        self.assertEqual(approach(False, None, 400, 100), "stop_referee")

    def test_missing_ball(self):
        self.assertEqual(approach(True, None, 400, 100), "stop_missing")

    def test_observation_at_limit(self):
        self.assertEqual(approach(True, 300, 400, 100), "approach")

    def test_past_limit(self):
        self.assertEqual(approach(True, 299, 400, 100), "stop_stale")

    def test_future_frame(self):
        self.assertEqual(approach(True, 401, 400, 100), "invalid_clock")
