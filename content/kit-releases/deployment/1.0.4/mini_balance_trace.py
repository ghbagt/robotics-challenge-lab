"""Seeded one-axis toy simulator to demonstrate controlled policy comparisons."""
import argparse
import json
import random


def run(seed, gain, frames):
    rng = random.Random(seed)
    angle = 0.12
    dt = 0.05
    trace = []
    for step in range(frames):
        disturbance = rng.uniform(-0.03, 0.03)
        if step == frames // 2:
            disturbance += 0.18
        action = max(-1.0, min(1.0, -gain * angle))
        angle += dt * (angle + action) + disturbance
        trace.append({"step": step, "stable": abs(angle) <= 0.22,
                      "reward": round(1.0 - abs(angle) - 0.05 * abs(action), 6)})
    return {"dt_s": dt, "policy": {"seed": seed, "gain": gain}, "trace": trace}


def main():
    cli = argparse.ArgumentParser(description="Produce a one-axis simulator trace")
    cli.add_argument("--seed", type=int, default=7)
    cli.add_argument("--gain", type=float, default=2.0)
    cli.add_argument("--frames", type=int, choices=range(1, 121), default=30)
    args = cli.parse_args()
    print(json.dumps(run(args.seed, args.gain, args.frames), indent=2))


if __name__ == "__main__":
    main()
