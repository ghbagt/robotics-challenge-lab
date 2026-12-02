"""Offline regression tests for metrics, ordering and provenance checks."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from amp_replay import ISAAC_JOINTS, LOCK, MUJOCO_JOINTS, file_digest, reorder_indices, summarize_trace, verify_upstream
from compare_amp import compare, recompute
from lab import summarize_trace as summarize_toy
from mini_balance_trace import run as toy_trace


class ReproducibilityTests(unittest.TestCase):
    def test_fixed_toy_track(self):
        fixture = Path(__file__).parent / 'fixtures'
        sample = json.loads((fixture / 'minipi-rl.json').read_text(encoding='utf-8'))
        expected = json.loads((fixture / 'expected.json').read_text(encoding='utf-8'))
        self.assertEqual(summarize_toy(sample), expected['minipi-rl'])
        self.assertEqual(toy_trace(7, 2, 20), toy_trace(7, 2, 20))
        with self.assertRaises(ValueError):
            summarize_toy({'dt_s': 0.02, 'trace': []})

    def test_joint_reordering_matches_upstream_and_can_round_trip(self):
        forward = reorder_indices(MUJOCO_JOINTS, ISAAC_JOINTS)
        backward = reorder_indices(ISAAC_JOINTS, MUJOCO_JOINTS)
        self.assertEqual(forward, [0, 6, 10, 16, 1, 7, 11, 17, 2, 8, 12, 18, 3, 9, 13, 19, 4, 14, 5, 15])
        self.assertEqual(backward, [0, 4, 8, 12, 16, 18, 1, 5, 9, 13, 2, 6, 10, 14, 17, 19, 3, 7, 11, 15])
        self.assertEqual([forward[i] for i in backward], list(range(20)))
        with self.assertRaises(ValueError):
            reorder_indices(('x', 'x'), ('x', 'y'))

    def test_pose_criterion_and_distance_use_measured_values(self):
        trace = [{'x_m': 1., 'z_m': .50, 'tilt_deg': 0.}, {'x_m': 1.4, 'z_m': .30, 'tilt_deg': 45.},
                 {'x_m': 1.6, 'z_m': .50, 'tilt_deg': 45.1}]
        metrics = summarize_trace(trace, 2, 0.5)
        self.assertEqual(metrics['frames'], 2)
        self.assertEqual(metrics['stable_frames'], 1)
        self.assertEqual(metrics['stable_fraction'], .5)
        self.assertEqual(metrics['mean_vx_m_s'], .3)

    def test_file_digest_gate_requires_the_model_mesh_and_checkpoint(self):
        with TemporaryDirectory(dir=Path(__file__).parent) as directory:
            root = Path(directory)
            for name in ('mesh.stl', 'model.xml', 'model.pt'):
                (root / name).write_text(name, encoding='utf-8')
            model_files = {name: file_digest(root / name) for name in ('mesh.stl', 'model.xml')}
            lock = {'policy': {'path': 'model.pt', 'sha256': file_digest(root / 'model.pt')},
                    'model_files': model_files, 'model': 'model.xml', 'commit': 'course-fixture'}
            self.assertEqual(verify_upstream(root, lock)['verified_file_count'], 3)
            (root / 'mesh.stl').write_text('changed!', encoding='utf-8')
            with self.assertRaisesRegex(ValueError, 'mesh.stl'):
                verify_upstream(root, lock)
            (root / 'mesh.stl').unlink()
            with self.assertRaisesRegex(ValueError, 'mesh.stl'):
                verify_upstream(root, lock)

    def test_recorded_amp_pair_recalculates_from_raw_frames(self):
        fixture = Path(__file__).parent / 'fixtures'
        lock = json.loads(LOCK.read_text(encoding='utf-8'))
        hold = json.loads((fixture / 'amp-hold.json').read_text(encoding='utf-8'))
        forward = json.loads((fixture / 'amp-forward.json').read_text(encoding='utf-8'))
        result = compare(hold, forward, lock)
        self.assertEqual(result['distance_difference_m'], 2.412404)
        self.assertEqual(result['reference']['frames'], 250)
        self.assertEqual(result['variant']['stable_frames'], 250)
        with self.assertRaisesRegex(ValueError, 'distance_x_m'):
            recompute(dict(forward, distance_x_m=1.), lock)
        forward['trace'][9]['time_s'] = 1.
        with self.assertRaisesRegex(ValueError, '第 9 帧'):
            recompute(forward, lock)


if __name__ == '__main__':
    unittest.main()
