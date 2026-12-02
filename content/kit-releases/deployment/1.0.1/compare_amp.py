"""Recalculate the two MuJoCo trial reports from the recorded frames."""

import argparse
import json
import math
from pathlib import Path

from amp_replay import CONTROL_PERIOD_S, LOCK, summarize_trace


def recompute(report, lock):
    if report['scope'] != 'simulation' or report['files_verified'] is not True:
        raise ValueError('需要 amp_replay.py 生成的仿真数据')
    if (report['official_commit'], report['policy_sha256'], report['model_sha256']) != (
            lock['commit'], lock['policy']['sha256'], lock['model_files'][lock['model']]):
        raise ValueError('模型或策略的摘要不属于课程固定版本')
    seconds, vx, trace = report['duration_s'], report['requested_vx_m_s'], report['trace']
    if type(seconds) is not int or not 1 <= seconds <= 30 or not 0 <= vx <= 0.5:
        raise ValueError('时长或前向指令超出课程范围')
    frames = round(seconds / CONTROL_PERIOD_S)
    if len(trace) != frames + 1 or report['actor_period_s'] != CONTROL_PERIOD_S:
        raise ValueError('采样周期或实际帧数与仿真时长不一致')
    for number, frame in enumerate(trace):
        if not all(math.isfinite(frame[key]) for key in ('time_s', 'x_m', 'z_m', 'tilt_deg')):
            raise ValueError(f'第 {number} 帧含非有限数值')
        if not math.isclose(frame['time_s'], number * CONTROL_PERIOD_S, abs_tol=1e-7) or not 0 <= frame['tilt_deg'] <= 180:
            raise ValueError(f'第 {number} 帧的时间或倾角无效')
    metrics = summarize_trace(trace, seconds, vx)
    changed = [key for key, expected in metrics.items() if report.get(key) != expected]
    if changed:
        raise ValueError('原始帧与声明的指标不一致 ' + ', '.join(changed))
    return metrics


def compare(reference, variant, lock):
    for key in ('environment', 'duration_s', 'physics_step_s', 'actor_period_s', 'actor_shape'):
        if reference[key] != variant[key]:
            raise ValueError(f'先固定两次实验的 {key}')
    control, trial = recompute(reference, lock), recompute(variant, lock)
    if control['requested_vx_m_s'] == trial['requested_vx_m_s']:
        raise ValueError('两次实验需要不同的前向指令')
    return {
        'scope': 'simulation', 'changed_parameter': 'requested_vx_m_s',
        'reference': control, 'variant': trial,
        'distance_difference_m': round(trial['distance_x_m'] - control['distance_x_m'], 6),
        'peak_tilt_difference_deg': round(trial['maximum_tilt_deg'] - control['maximum_tilt_deg'], 6),
    }


def main():
    cli = argparse.ArgumentParser(description='复核两次课程仿真的原始逐帧数据')
    cli.add_argument('reference', type=Path)
    cli.add_argument('variant', type=Path)
    args = cli.parse_args()
    try:
        load = lambda path: json.loads(path.read_text(encoding='utf-8-sig'))
        result = compare(load(args.reference), load(args.variant), load(LOCK))
        print(json.dumps(result, ensure_ascii=True, sort_keys=True, indent=2))
    except (KeyError, TypeError, ValueError, OSError) as error:
        cli.exit(2, f'对照未完成：{error}\n')


if __name__ == '__main__':
    main()
