import unittest

from lab import SAMPLE_H, ground_point, soccer_request


class GroundPointTests(unittest.TestCase):
    def test_right_and_left(self):
        self.assertEqual(ground_point(440, 420, SAMPLE_H), {"x_m": 0.4, "y_m": -0.1})
        self.assertEqual(ground_point(200, 420, SAMPLE_H), {"x_m": 0.4, "y_m": 0.1})

    def test_horizon_rejected(self):
        almost_zero = [[1, 0, 0], [0, 1, 0], [0, 0, 0.0000005]]
        self.assertEqual(ground_point(320, 120, SAMPLE_H), {"x_m": None, "y_m": None})
        self.assertEqual(ground_point(320, 120, almost_zero), {"x_m": None, "y_m": None})

    def test_negative_w_preserves_position(self):
        negative = [[-value for value in row] for row in SAMPLE_H]
        self.assertEqual(ground_point(440, 420, negative), ground_point(440, 420, SAMPLE_H))


class SoccerRequestTests(unittest.TestCase):
    def test_calibration_to_turn(self):
        ball = dict(ground_point(440, 420, SAMPLE_H), confidence=0.9, age_ms=30)
        self.assertEqual(soccer_request(True, True, ball, 0.6, 100), "turn_right")
        rejected_point = dict(ground_point(320, 120, SAMPLE_H), confidence=0.9, age_ms=30)
        self.assertEqual(soccer_request(True, True, rejected_point, 0.6, 100), "stop_geometry")

    def test_permissions_before_observation(self):
        self.assertEqual(soccer_request(False, False, None, 0.6, 100), "stop_referee")
        self.assertEqual(soccer_request(True, False, None, 0.6, 100), "stop_unstable")
        self.assertEqual(soccer_request(True, True, None, 0.6, 100), "stop_missing")

    def test_timing_and_confidence(self):
        ball = dict(x_m=0.45, y_m=0.06, confidence=0.6, age_ms=100)
        for updates, expected in [
            ({}, "ready_to_kick"),
            ({"age_ms": 101}, "stop_stale"),
            ({"age_ms": -1}, "stop_clock"),
            ({"confidence": 0.59}, "stop_low_confidence"),
        ]:
            with self.subTest(updates=updates):
                self.assertEqual(soccer_request(True, True, dict(ball, **updates), 0.6, 100), expected)

    def test_approach_and_near_limit(self):
        ball = dict(x_m=0.46, y_m=-0.06, confidence=1, age_ms=0)
        self.assertEqual(soccer_request(True, True, ball, 0.6, 100), "approach")
        self.assertEqual(soccer_request(True, True, dict(ball, x_m=0.19), 0.6, 100), "hold_too_close")
        self.assertEqual(soccer_request(True, True, dict(ball, x_m=0), 0.6, 100), "stop_geometry")
