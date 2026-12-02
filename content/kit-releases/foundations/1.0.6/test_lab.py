import unittest

from examples.basics.motion_values import nominal_change, preview_rows
from scripts.check_plan import matching


class MotionValuesDemo(unittest.TestCase):
    def test_right_turn_sign(self):
        rows = list(preview_rows("right", 1.0))
        self.assertEqual(rows, [("forward", 0.05, 0.0), ("right", 0.0, -0.15), ("stop", 0.0, 0.0)])

    def test_negative_forward_speed(self):
        self.assertEqual(nominal_change((-0.5, 0), 2), (-1.0, 0.0))

    def test_boolean_and_number_are_distinct(self):
        self.assertFalse(matching({"ends_stopped": 1}, {"ends_stopped": True}))
        self.assertFalse(matching({"distance_m": True}, {"distance_m": 1}))
