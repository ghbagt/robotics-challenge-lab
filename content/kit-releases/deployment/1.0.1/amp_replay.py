"""Replay the pinned HighTorque walking actor in MuJoCo, without a viewer.

The simulated control loop is adapted from HighTorque-Robotics/Mini-Pi-Plus_AMP
legged_lab/scripts/sim2sim_pi_plus.py at the revision in official_amp_lock.json.
The upstream copyright notices and terms are in UPSTREAM-LICENSE.txt.
"""

import argparse
import hashlib
import json
import math
from pathlib import Path
import platform
import sys


HERE = Path(__file__).resolve().parent
LOCK = HERE / "official_amp_lock.json"
DT_S = 0.002
STEPS_PER_ACTION = 10
CONTROL_PERIOD_S = DT_S * STEPS_PER_ACTION
ACTION_SCALE = 0.25
OBSERVATIONS_PER_FRAME = 69
HISTORY_FRAMES = 5
VECTOR_CLIP = 100
MIN_BASE_HEIGHT_M = 0.30
MAX_TILT_DEG = 45
DEFAULT_POSE = (-0.25, 0, 0, 0.65, -0.4, 0, 0, 0.2, 0, -1.2,
                -0.25, 0, 0, 0.65, -0.4, 0, 0, -0.2, 0, -1.2)
KP = (80, 80, 80, 80, 60, 60, 30, 30, 30, 30) * 2
KD = (1.1, 1.1, 1.1, 1.1, 1.2, 1.2, 0.6, 0.6, 0.6, 0.6) * 2
PER_SIDE = ('hip_pitch', 'hip_roll', 'thigh', 'calf', 'ankle_pitch', 'ankle_roll',
            'shoulder_pitch', 'shoulder_roll', 'upper_arm', 'elbow')
MUJOCO_JOINTS = tuple(f'{side}_{part}_joint' for side in ('l', 'r') for part in PER_SIDE)
ISAAC_JOINTS = tuple(f'{name}_joint' for name in (
    'l_hip_pitch', 'l_shoulder_pitch', 'r_hip_pitch', 'r_shoulder_pitch',
    'l_hip_roll', 'l_shoulder_roll', 'r_hip_roll', 'r_shoulder_roll',
    'l_thigh', 'l_upper_arm', 'r_thigh', 'r_upper_arm',
    'l_calf', 'l_elbow', 'r_calf', 'r_elbow',
    'l_ankle_pitch', 'r_ankle_pitch', 'l_ankle_roll', 'r_ankle_roll',
))


def reorder_indices(source_names, destination_names):
    """Return indices that reorder a source vector to the destination order."""
    if len(set(source_names)) != len(source_names) or len(destination_names) != len(source_names) or set(source_names) != set(destination_names):
        raise ValueError('关节名或数量不匹配')
    return [source_names.index(name) for name in destination_names]


def file_digest(path):
    with Path(path).open('rb') as file:
        return hashlib.file_digest(file, 'sha256').hexdigest()


def verify_upstream(root, lock):
    """Check checkpoint, XML and meshes before a simulation engine reads them."""
    root = root.resolve(strict=True)
    policy = lock['policy']
    expected = {policy['path']: policy['sha256'], **lock['model_files']}
    for file, digest in expected.items():
        path = (root / file).resolve()
        if not path.is_relative_to(root) or not path.is_file():
            raise ValueError(f'缺少官方固定版本文件 {file}')
        if file_digest(path) != digest:
            raise ValueError(f'文件版本或内容不匹配 {file}')
    return {
        'scope': 'simulation', 'device': 'Mini Pi+ 20-DoF AMP 模型', 'official_commit': lock['commit'],
        'policy_sha256': policy['sha256'], 'model_sha256': lock['model_files'][lock['model']],
        'verified_file_count': len(expected), 'files_verified': True
    }


class UnusedNormalizerState:
    """Receive the old AMP training normalizer data without importing RSL-RL."""


def load_actor(path, np, torch):
    from numpy._core.multiarray import _reconstruct

    # These are the globals in the exact pinned checkpoint. The AMP normalizer
    # is training-discriminator state. The official replay consumes the actor only.
    allowed = [
        (UnusedNormalizerState, 'rsl_rl.utils.utils.Normalizer'),
        (_reconstruct, 'numpy.core.multiarray._reconstruct'),
        np.ndarray, np.dtype, np.dtypes.Float64DType,
    ]
    with torch.serialization.safe_globals(allowed):
        checkpoint = torch.load(path, weights_only=True, map_location='cpu')
    actor = torch.nn.Sequential(
        torch.nn.Linear(345, 512), torch.nn.ELU(),
        torch.nn.Linear(512, 256), torch.nn.ELU(),
        torch.nn.Linear(256, 128), torch.nn.ELU(),
        torch.nn.Linear(128, 20),
    )
    weights = {name.removeprefix('actor.'): value for name, value in checkpoint['model_state_dict'].items()
               if name.startswith('actor.')}
    actor.load_state_dict(weights, strict=True)
    return actor.eval(), int(checkpoint['iter'])


def projected_gravity(quaternion, np):
    # MuJoCo uses w,x,y,z. Rotate the world-down unit vector into the IMU frame.
    scalar, vector = quaternion[0], quaternion[1:]
    down = np.array([0., 0., -1.])
    return down * (2 * scalar**2 - 1) - 2 * scalar * np.cross(vector, down) + 2 * vector * np.dot(vector, down)


def observe(data, last_action, command, default_pose, to_isaac, np):
    gravity = projected_gravity(data.sensor('orientation').data, np)
    return np.concatenate((data.sensor('angular-velocity').data, gravity, command,
                           (data.qpos[7:] - default_pose)[to_isaac], data.qvel[6:][to_isaac], last_action))


def summarize_trace(trace, duration_s, vx):
    """Count frames meeting the classroom pose criterion and measure actual x travel."""
    stable = sum(frame['z_m'] >= MIN_BASE_HEIGHT_M and frame['tilt_deg'] <= MAX_TILT_DEG for frame in trace[1:])
    count = len(trace) - 1
    distance = trace[-1]['x_m'] - trace[0]['x_m']
    return {
        'requested_vx_m_s': vx, 'duration_s': duration_s, 'frames': count,
        'distance_x_m': round(distance, 6), 'mean_vx_m_s': round(distance / duration_s, 6),
        'minimum_base_height_m': round(min(frame['z_m'] for frame in trace), 6),
        'maximum_tilt_deg': round(max(frame['tilt_deg'] for frame in trace), 6),
        'stable_frames': stable, 'stable_fraction': round(stable / count, 6),
        'minimum_stable_height_m': MIN_BASE_HEIGHT_M, 'maximum_stable_tilt_deg': MAX_TILT_DEG,
    }


def replay(root, lock, verified, seconds, vx):
    import mujoco
    import numpy as np
    import torch

    if mujoco.__version__ != '3.3.2':
        raise ValueError(f'请使用 MuJoCo 3.3.2，当前为 {mujoco.__version__}')
    torch.set_num_threads(1)
    model = mujoco.MjModel.from_xml_path(str(root / lock['model']))
    model.opt.timestep = DT_S
    names = tuple(model.joint(i).name for i in range(1, model.njnt))
    motor_joints = tuple(model.joint(row[0]).name for row in model.actuator_trnid)
    if names != MUJOCO_JOINTS or names != motor_joints or (model.nq, model.nv, model.nu) != (27, 26, 20):
        raise ValueError('官方模型的关节或执行器顺序与课程固定版本不匹配')
    to_isaac = reorder_indices(names, ISAAC_JOINTS)
    to_mujoco = reorder_indices(ISAAC_JOINTS, names)
    data = mujoco.MjData(model)
    pose = np.array(DEFAULT_POSE)
    data.qpos[7:] = pose
    mujoco.mj_forward(model, data)
    actor, iteration = load_actor(root / lock['policy']['path'], np, torch)
    history = np.zeros((HISTORY_FRAMES, OBSERVATIONS_PER_FRAME), dtype=np.float32)
    action = np.zeros(model.nu, dtype=np.float32)
    command = (vx, 0., 0.)
    frames = round(seconds / CONTROL_PERIOD_S)

    def sample():
        gravity = projected_gravity(data.sensor('orientation').data, np)
        tilt = math.degrees(math.acos(float(np.clip(-gravity[2], -1, 1))))
        return {'time_s': round(data.time, 8), 'x_m': float(data.qpos[0]),
                'z_m': float(data.qpos[2]), 'tilt_deg': tilt}

    trace = [sample()]
    with torch.inference_mode():
        for frame in range(1, frames + 1):
            history[:-1] = history[1:]
            history[-1] = observe(data, action, command, pose, to_isaac, np)
            observations = np.clip(history, -VECTOR_CLIP, VECTOR_CLIP).flatten()
            action = np.clip(actor(torch.from_numpy(observations).unsqueeze(0)).numpy()[0], -VECTOR_CLIP, VECTOR_CLIP)
            if not np.all(np.isfinite(action)):
                raise ValueError(f'第 {frame} 帧动作出现非有限值')
            target = pose + ACTION_SCALE * action[to_mujoco]
            for _ in range(STEPS_PER_ACTION):
                data.ctrl[:] = (target - data.qpos[7:]) * KP - data.qvel[6:] * KD
                mujoco.mj_step(model, data)
            if not np.all(np.isfinite(data.qpos)) or not np.all(np.isfinite(data.qvel)) or not math.isclose(data.time, frame * CONTROL_PERIOD_S, abs_tol=1e-6):
                raise ValueError(f'第 {frame} 帧物理步进出错，检查模型和依赖版本')
            trace.append(sample())
    summary = {
        **verified, **summarize_trace(trace, seconds, vx), 'checkpoint_iteration': iteration,
        'environment': {'os': platform.system(), 'python': platform.python_version(), 'mujoco': mujoco.__version__,
                        'numpy': np.__version__, 'torch': torch.__version__, 'inference': 'cpu'},
        'physics_step_s': DT_S, 'actor_period_s': CONTROL_PERIOD_S,
        'actor_shape': [OBSERVATIONS_PER_FRAME * HISTORY_FRAMES, 512, 256, 128, model.nu],
    }
    return summary, trace


def main():
    cli = argparse.ArgumentParser(description='Mini Pi+ 厂商 AMP 策略的 MuJoCo 本机回放')
    cli.add_argument('--official-root', type=Path, required=True, help='已按讲义检出的厂商仓库目录')
    cli.add_argument('--verify-only', action='store_true', help='只核对上游文件摘要，不需要仿真依赖')
    cli.add_argument('--seconds', type=int, choices=range(1, 31), default=5, metavar='1..30')
    cli.add_argument('--vx', type=float, default=0.5, help='仿真前向指令 0 到 0.5 m/s')
    cli.add_argument('--output', type=Path, help='保存摘要和逐帧原始数据的 JSON 文件')
    args = cli.parse_args()
    if not 0 <= args.vx <= 0.5:
        cli.error('--vx 须位于 0 到 0.5 m/s')
    try:
        lock = json.loads(LOCK.read_text(encoding='utf-8'))
        verified = verify_upstream(args.official_root, lock)
        summary, trace = (verified, []) if args.verify_only else replay(args.official_root, lock, verified, args.seconds, args.vx)
        if args.output:
            report = {**summary, 'trace': trace} if trace else summary
            with args.output.open('x', encoding='utf-8') as file:
                json.dump(report, file, ensure_ascii=False, allow_nan=False, indent=2)
                file.write('\n')
        print(json.dumps(summary, ensure_ascii=True, allow_nan=False, indent=2))
    except (ImportError, AttributeError, OSError, ValueError, RuntimeError) as error:
        cli.exit(2, f'仿真未完成：{error}\n')


if __name__ == '__main__':
    main()
