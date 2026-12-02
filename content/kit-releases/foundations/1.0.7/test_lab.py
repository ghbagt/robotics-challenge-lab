import subprocess
import sys
import unittest
from pathlib import Path

from lab import greeting


class FirstProgramTests(unittest.TestCase):
    def test_console_example(self):
        script = Path(__file__).with_name("hello.py")
        output = subprocess.check_output([sys.executable, str(script)], text=True)
        self.assertEqual(output.splitlines(), ["hello, robot team", "10"])

    def test_custom_name(self):
        self.assertEqual(greeting(" Ada "), {"message": "hello, Ada", "characters": 3})
