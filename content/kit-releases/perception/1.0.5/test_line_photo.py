import json
import unittest

try:
    import cv2
except ImportError:
    cv2 = None


@unittest.skipUnless(cv2 is not None, "course photo needs the pinned vision libraries")
class PhotoMeasurements(unittest.TestCase):
    def test_same_photo_more_rows_can_have_worse_residual(self):
        import numpy as np

        from line_photo import ROOT, compare

        report, artifacts = compare()
        expected = json.loads((ROOT / "fixtures/photo-expected.json").read_text(encoding="utf-8"))
        self.assertEqual(report, expected)
        self.assertEqual([case["row_support"] for case in report["cases"].values()], [39, 82])
        self.assertEqual(report["cases"]["local"]["status"], "ok")
        self.assertEqual(report["cases"]["expanded"]["status"], "high_residual")
        self.assertIsNone(report["cases"]["expanded"]["orientation_deg"])
        for name, frame in artifacts.items():
            image = (ROOT / "figures" / ("photo-" + name + ".png")).read_bytes()
            stored = cv2.imdecode(np.frombuffer(image, dtype=np.uint8), cv2.IMREAD_UNCHANGED)
            self.assertIsNotNone(stored)
            self.assertTrue((stored == frame).all(), name)

    def test_student_region_can_change_but_outside_crop_is_refused(self):
        from line_photo import ROOT, examine
        from pipeline import read_bytes

        _, photo = read_bytes(ROOT / "fixtures/field-photo.png")
        within, _, _ = examine(photo, [120, 85, 95, 37])
        self.assertEqual(within["status"], "ok")
        self.assertGreater(within["row_support"], 20)
        for rect in ([120, -1, 95, 49], [120, 278, 95, 49], [120, 78.4, 95, 49], [120, 78, 95]):
            with self.subTest(rect=rect), self.assertRaises(ValueError):
                examine(photo, rect)
