"""Test the feedback with small original examples kept within this folder."""

from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from check_travel import ROOT, check_file


class LearnerFeedback(unittest.TestCase):
    def observe(self, text):
        with TemporaryDirectory(dir=ROOT) as directory:
            source = Path(directory) / "your practice.py"
            source.write_text(text, encoding="utf-8")
            return check_file(source)

    def test_reference_and_unfinished_student_file_have_different_results(self):
        teacher = check_file(ROOT / "lab.py")
        self.assertEqual((teacher["status"], teacher["passed_count"]), ("passed", 5))
        starter = check_file(ROOT / "exercises/travel.py")
        self.assertEqual((starter["status"], starter["passed_count"]), ("review", 0))
        self.assertEqual({case["status"] for case in starter["checks"]}, {"unfinished"})

    def test_print_without_return_and_empty_body_have_specific_feedback(self):
        printed = self.observe("def travel(speed, duration):\n    print(speed * duration)\n")
        self.assertEqual({case["status"] for case in printed["checks"]}, {"printed_only"})
        empty = self.observe("def travel(speed, duration):\n    pass\n")
        self.assertEqual({case["status"] for case in empty["checks"]}, {"missing_return"})

    def test_sign_zero_and_small_values_distinguish_common_faults(self):
        fixed = self.observe("def travel(speed, duration):\n    return 0\n")
        self.assertEqual([case["status"] for case in fixed["checks"]],
                         ["wrong_value", "wrong_value", "passed", "passed", "wrong_value"])
        direction_lost = self.observe("def travel(speed, duration):\n    return abs(speed * duration)\n")
        self.assertEqual([case["id"] for case in direction_lost["checks"] if case["status"] == "wrong_value"],
                         ["reverse"])
        rounding = self.observe("def travel(speed, duration):\n    return round(speed * duration, 6)\n")
        self.assertEqual([case["id"] for case in rounding["checks"] if case["status"] == "wrong_value"],
                         ["small-fraction"])

    def test_boolean_and_nonfinite_outputs_never_pass(self):
        boolean = self.observe("def travel(speed, duration):\n    return False\n")
        self.assertEqual({case["status"] for case in boolean["checks"]}, {"not_a_number"})
        nonfinite = self.observe("def travel(speed, duration):\n    return float('nan')\n")
        self.assertEqual({case["status"] for case in nonfinite["checks"]}, {"invalid_value"})

    def test_load_function_and_parameter_errors_have_specific_feedback(self):
        syntax = self.observe("def travel(speed, duration)\n    return 0\n")
        self.assertEqual((syntax["status"], syntax["error"], syntax["line"]), ("load_error", "SyntaxError", 1))
        wrong_name = self.observe("def wrong(speed, duration):\n    return 0\n")
        self.assertEqual(wrong_name["status"], "missing_function")
        wrong_parameters = self.observe("def travel(speed):\n    return 0\n")
        self.assertEqual({case["error"] for case in wrong_parameters["checks"]}, {"TypeError"})
