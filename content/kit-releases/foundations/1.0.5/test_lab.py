import unittest

from lab import locate


class RelativePathDemo(unittest.TestCase):
    def test_position_changes_the_path(self):
        self.assertEqual(locate("/home/student", "result.txt"), "/home/student/result.txt")
        self.assertEqual(
            locate("/home/student/lab-practice", "result.txt"),
            "/home/student/lab-practice/result.txt",
        )

    def test_space_is_part_of_a_path(self):
        self.assertEqual(
            locate("/home/student/lab-practice", "bench notes/actions.log"),
            "/home/student/lab-practice/bench notes/actions.log",
        )
