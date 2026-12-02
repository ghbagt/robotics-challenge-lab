import gzip
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from oci_lab import FIXTURES, assemble, blob_path, build, compare, digest, files_in_tar, inspect, json_bytes, tar_bytes


class OciLabTests(unittest.TestCase):
    def setUp(self):
        self.baseline = FIXTURES / "baseline.oci.tar"
        self.variant = FIXTURES / "variant.oci.tar"
        self.data = self.baseline.read_bytes()

    def test_build_reproduces_both_sample_archives(self):
        for name, archive in (("a", self.baseline), ("b", self.variant)):
            with self.subTest(name=name):
                observation = (FIXTURES / f"observation-{name}.txt").read_bytes()
                self.assertEqual(build(observation), archive.read_bytes())

    def test_same_label_and_platform_different_content(self):
        expected = json.loads((FIXTURES / "expected.json").read_text(encoding="utf-8"))["docker"]
        output = compare(self.baseline, self.variant)
        self.assertEqual(output, expected)
        self.assertEqual(len(self.data), len(self.variant.read_bytes()))
        self.assertEqual(len(output["changed"]), 5)
        self.assertEqual(compare(self.baseline, self.baseline)["changed"], [])

    def test_compressed_bytes_and_uncompressed_diff_id_are_distinct(self):
        result = inspect(self.data)
        layer = files_in_tar(self.data, 5)[blob_path(result["layer_blob_digest"])]
        self.assertEqual(digest(layer), result["layer_blob_digest"])
        self.assertEqual(digest(gzip.decompress(layer)), result["layer_diff_id"])
        self.assertNotEqual(result["layer_diff_id"], result["layer_blob_digest"])

    def test_descriptor_size_and_digest_are_checked(self):
        raw = files_in_tar(self.data, 5)
        index = json.loads(raw["index.json"])
        image = index["manifests"][0]
        original_size = image["size"]
        image["size"] += 1
        with self.assertRaisesRegex(ValueError, "size mismatch"):
            inspect(tar_bytes({**raw, "index.json": json_bytes(index)}))
        manifest = blob_path(image["digest"])
        modified = raw[manifest].replace(b"schemaVersion", b"schEmaVersion")
        self.assertEqual(len(modified), original_size)
        with self.assertRaisesRegex(ValueError, "digest mismatch"):
            inspect(tar_bytes({**raw, manifest: modified}))

    def test_valid_descriptor_graph_cannot_hide_a_wrong_diff_id(self):
        result = inspect(self.data)
        blobs = files_in_tar(self.data, 5)
        layer = blobs[blob_path(result["layer_blob_digest"])]
        config = json.loads(blobs[blob_path(result["config_digest"])])
        config["rootfs"]["diff_ids"][0] = "sha256:" + "0" * 64
        with self.assertRaisesRegex(ValueError, "DiffID"):
            inspect(tar_bytes(assemble(layer, config)))

    def test_select_a_matching_target_platform(self):
        with self.assertRaisesRegex(ValueError, "expected linux/arm64"):
            inspect(self.data, "linux/arm64")

    def test_cli_build_refuses_to_overwrite_the_output(self):
        with TemporaryDirectory(dir=FIXTURES.parent) as folder:
            output = Path(folder) / "exercise.oci.tar"
            command = [sys.executable, "-B", "oci_lab.py", "build", "fixtures/observation-a.txt", str(output)]
            first = subprocess.run(command, cwd=FIXTURES.parent, capture_output=True, check=False)
            self.assertEqual(first.returncode, 0)
            self.assertEqual(output.read_bytes(), self.data)
            second = subprocess.run(command, cwd=FIXTURES.parent, capture_output=True, check=False)
            self.assertEqual(second.returncode, 2)


if __name__ == "__main__":
    unittest.main()
