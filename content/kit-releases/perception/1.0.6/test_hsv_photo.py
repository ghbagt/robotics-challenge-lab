import json
import unittest

try:
    import cv2
except ImportError:
    cv2 = None


@unittest.skipUnless(cv2 is not None, "course photo needs the pinned vision libraries")
class ArchivedHueTests(unittest.TestCase):
    def test_switch_one_band_then_only_saturation(self):
        from hsv_photo import ROOT, compare

        report, artifacts = compare()
        self.assertEqual(report, json.loads((ROOT / "fixtures/hsv-photo-expected.json").read_text(encoding="utf-8")))
        cases = report["cases"]
        self.assertEqual([cases[name]["mask_pixels"] for name in ("camera-both", "camera-low-only", "camera-relaxed-s")],
                         [8621, 0, 59823])
        self.assertIsNone(cases["camera-low-only"]["mask_centroid_px"])
        self.assertEqual(cases["camera-relaxed-s"]["mask_centroid_px"], [226.783, 136.195])
        self.assertNotEqual(cases["camera-both"]["mask_centroid_px"], cases["camera-both"]["legacy_shape_candidate"]["center_px"])
        self.assertEqual(artifacts["camera-comparison"].shape[:2], (252, 1277))

    def test_candidate_does_not_establish_object_category(self):
        from hsv_photo import compare

        cases = compare()[0]["cases"]
        for key in ("camera-both", "arena-both"):
            self.assertEqual(cases[key]["reference_object"], "red_cylinder")
            self.assertIsNotNone(cases[key]["mask_centroid_px"])
        self.assertEqual(cases["camera-both"]["legacy_shape_candidate"]["status"], "ok")
        self.assertEqual(cases["arena-both"]["legacy_shape_candidate"]["status"], "missing")

    def test_custom_saturation_and_invalid_range(self):
        from hsv_photo import compare

        custom = compare(80)[0]["cases"]["camera-custom"]
        self.assertEqual(custom["sat_min"], 80)
        self.assertGreater(custom["mask_pixels"], 8621)
        self.assertLess(custom["mask_pixels"], 59823)
        with self.assertRaisesRegex(ValueError, "integer"):
            compare(256)
