"""Summarize the low-dependency trace used in the first course exercise."""

import argparse
import json
import math
from pathlib import Path


def summarize_trace(data):
    dt, trace = data['dt_s'], data['trace']
    if type(dt) not in (int, float) or not math.isfinite(dt) or dt <= 0 or not trace:
        raise ValueError('需要正数采样间隔和非空轨迹')
    stable = sum(frame['stable'] is True for frame in trace)
    reward = sum(float(frame['reward']) for frame in trace)
    if not math.isfinite(reward):
        raise ValueError('回报必须为有限数')
    return {'duration_s': round(len(trace) * dt, 6), 'stable_frames': stable,
            'success_rate': round(stable / len(trace), 4), 'total_reward': round(reward, 4)}


def main():
    cli = argparse.ArgumentParser(description='复算课程示例轨迹')
    cli.add_argument('lesson', choices=['minipi-rl'])
    cli.add_argument('--input', type=Path, help='自定义轨迹 JSON')
    args = cli.parse_args()
    fixture = args.input or Path(__file__).with_name('fixtures') / (args.lesson + '.json')
    metrics = summarize_trace(json.loads(fixture.read_text(encoding='utf-8-sig')))
    print(json.dumps(metrics, sort_keys=True, indent=2))


if __name__ == '__main__':
    main()
