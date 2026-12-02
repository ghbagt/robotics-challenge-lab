import unittest

from lab import SAMPLES, summarize


class TwistSampleTests(unittest.TestCase):
    def test_example_lines(self):
        self.assertEqual(
            [summarize(*sample) for sample in SAMPLES],
            ["vx=+0.05 m/s   wz=+0.00 rad/s",
             "vx=+0.00 m/s   wz=-0.12 rad/s",
             "vx=+0.00 m/s   wz=+0.00 rad/s"],
        )


if __name__ == "__main__":
    unittest.main()
