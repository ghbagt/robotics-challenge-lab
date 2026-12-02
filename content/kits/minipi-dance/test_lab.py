import unittest

from lab import clip_summary, replay_metrics, tracking_step


class ClipTests(unittest.TestCase):
    def test_exclusive_end_and_signed_offset(self):
        result = clip_summary([0, 0.25, 0.5, 0.75], 1, 3, 20, -1, 0.125)
        self.assertEqual(result, {"count": 2, "span_s": 0.05, "first_rad": -0.125, "last_rad": -0.375})

    def test_fps_only_changes_span(self):
        slow = clip_summary([0, 1, 2, 3], 0, 4, 30, 1, 0)
        fast = clip_summary([0, 1, 2, 3], 0, 4, 60, 1, 0)
        self.assertEqual(slow, dict(fast, span_s=fast["span_s"] * 2))

    def test_invalid_bounds_and_settings(self):
        for args in [(-1, 3, 30, 1), (1, 2, 30, 1), (0, 4, 30, 1),
                     (0.5, 3, 30, 1), (0, 3, 0, 1), (0, 3, 20, 2)]:
            with self.subTest(args=args):
                self.assertEqual(clip_summary([0, 1, 2], *args, 0),
                                 {"count": 0, "span_s": None, "first_rad": None, "last_rad": None})


class TrackingTests(unittest.TestCase):
    def test_reward_uses_absolute_pose_error(self):
        first = tracking_step(0.3, 0.5, 0.25, 0.125, -0.25, False, 1, 2)
        second = tracking_step(0.3, 0.5, 0.25, -0.125, -0.25, False, 1, 2)
        self.assertEqual(first, second)
        self.assertAlmostEqual(first["target_rad"], 0.425)
        self.assertEqual(first["reward"], 0.6875)

    def test_fall_wins_over_timeout(self):
        result = tracking_step(0.3, 0.5, 0, 0, 0, True, 2, 2)
        self.assertEqual(result, {"target_rad": 0.3, "reward": 1, "ending": "fall"})

    def test_timeout_and_negative_reward(self):
        result = tracking_step(0.2, 0.2, 0.5, 0.75, 0, False, 2, 2)
        self.assertEqual(result["ending"], "timeout")
        self.assertEqual(result["reward"], -0.0625)


class ReplayTests(unittest.TestCase):
    def test_absolute_error_does_not_cancel(self):
        self.assertEqual(replay_metrics([0, 0.5], [0.125, 0.375], False, 0.125),
                         {"coverage": 1, "mae_rad": 0.125, "status": "passed"})

    def test_fall_and_low_coverage(self):
        self.assertEqual(replay_metrics([0, 0.5, 1, 1.5], [0], True, 0.125),
                         {"coverage": 0.25, "mae_rad": 0, "status": "fallen"})

    def test_empty_actual_and_excess_error(self):
        self.assertEqual(replay_metrics([0, 0.5], [], False, 0.125),
                         {"coverage": 0, "mae_rad": None, "status": "incomplete"})
        self.assertEqual(replay_metrics([0, 0.5], [0.25, 0.25], False, 0.125)["status"], "high_error")

    def test_invalid_comparison(self):
        for reference, actual, limit in [([], [], 0.1), ([0], [0, 1], 0.1), ([0], [0], -0.1)]:
            with self.subTest(reference=reference, actual=actual, limit=limit):
                self.assertEqual(replay_metrics(reference, actual, False, limit),
                                 {"coverage": None, "mae_rad": None, "status": "invalid"})
