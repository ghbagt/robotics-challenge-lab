"""Train the compact two-class detector deterministically with NumPy."""
import argparse
import json
import os

# A single BLAS thread keeps the instructional workload and reduction order predictable.
os.environ["OPENBLAS_NUM_THREADS"] = "1"
os.environ["MKL_NUM_THREADS"] = "1"

from pathlib import Path

import numpy as np

from dataset import encode_training, training_scenes
from detector import forward, pooled_features, sigmoid, softmax, SHAPES

SEED = 712
SCENE_COUNT = 360
DEFAULT_STEPS = 240


def sample_table(seed, count):
    features, targets = [], []
    for frame, labels in training_scenes(seed + 1000, count):
        model_input, shape = encode_training(frame, labels)
        features.append(pooled_features(model_input))
        targets.append(shape)
    return np.concatenate(features), np.concatenate(targets)


def gradient(features, target, parameters):
    hidden, output = forward(features, parameters)
    positive = target[:, 0] == 1
    objectness = sigmoid(output[:, 0])
    classes = softmax(output[positive, 1:3])
    label_index = target[positive, 1].astype(np.int32)
    boxes = sigmoid(output[positive, 3:])
    difference = boxes - target[positive, 2:]
    grad = np.zeros_like(output)
    grad[:, 0] = (objectness - target[:, 0]) / target.shape[0]
    positive_count = max(1, len(label_index))
    classes[np.arange(len(label_index)), label_index] -= 1
    grad[positive, 1:3] = 0.55 * classes / positive_count
    grad[positive, 3:] = 3.2 * difference * boxes * (1 - boxes) / positive_count
    prev_grad = (grad @ parameters["w2"].T) * (1 - hidden * hidden)
    return {"w1": features.T @ prev_grad, "b1": prev_grad.sum(axis=0),
            "w2": hidden.T @ grad, "b2": grad.sum(axis=0)}


def train(seed=SEED, count=SCENE_COUNT, steps=DEFAULT_STEPS):
    rng = np.random.default_rng(seed)
    features, target = sample_table(seed, count)
    parameters = {key: (rng.normal(0, 0.1, shape) if key.startswith("w") else np.zeros(shape)).astype(np.float32)
                  for key, shape in SHAPES.items()}
    first = {key: np.zeros_like(amount) for key, amount in parameters.items()}
    second = {key: np.zeros_like(amount) for key, amount in parameters.items()}
    positive = np.flatnonzero(target[:, 0] == 1)
    negative = np.flatnonzero(target[:, 0] == 0)
    for step in range(1, steps + 1):
        sample = np.concatenate((rng.choice(positive, 240), rng.choice(negative, 720)))
        changes = gradient(features[sample], target[sample], parameters)
        for key, grad in changes.items():
            first[key] = 0.9 * first[key] + 0.1 * grad
            second[key] = 0.999 * second[key] + 0.001 * grad * grad
            adapted = (first[key] / (1 - 0.9 ** step)) / (np.sqrt(second[key] / (1 - 0.999 ** step)) + 1e-7)
            parameters[key] -= np.float32(0.008) * adapted
    return parameters, {"seed": seed, "training_images": count, "steps": steps, "positives": int(len(positive))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    options = parser.parse_args()
    model, result = train()
    try:
        with options.output.open("xb") as stream:
            np.savez(stream, **model)
    except OSError as error:
        parser.exit(2, f"Cannot write learned weights: {error}\n")
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
