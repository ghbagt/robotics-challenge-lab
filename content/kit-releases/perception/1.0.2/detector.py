"""A small, learned one-stage grid detector for two synthetic marker classes."""
import hashlib
from io import BytesIO

import cv2
import numpy as np

SIDE = 96
GRID = 8
CELL = SIDE // GRID
POOL = 4
PATCH = 24
BOX_SCALE = 32
FEATURES = (PATCH // POOL) ** 2 * 3
CLASSES = ("red-cone", "blue-square")
HIDDEN = 40
SHAPES = {"w1": (FEATURES, HIDDEN), "b1": (HIDDEN,), "w2": (HIDDEN, 7), "b2": (7,)}


def pad_image(frame):
    if frame.ndim != 3 or frame.shape[2] != 3 or frame.dtype != np.uint8:
        raise ValueError("Use an 8-bit, three-channel BGR image")
    height, width = frame.shape[:2]
    if min(height, width) < 2:
        raise ValueError("Image is too small")
    factor = min(SIDE / width, SIDE / height)
    out_width, out_height = max(1, round(width * factor)), max(1, round(height * factor))
    left, top = (SIDE - out_width) // 2, (SIDE - out_height) // 2
    resized = cv2.resize(frame, (out_width, out_height), interpolation=cv2.INTER_AREA if factor < 1 else cv2.INTER_LINEAR)
    canvas = np.full((SIDE, SIDE, 3), 70, dtype=np.uint8)
    canvas[top:top + out_height, left:left + out_width] = resized
    return canvas, (out_width / width, out_height / height, left, top)


def pooled_features(net_image):
    """Pool each 24×24 color patch, centered on one grid cell, to 6×6×3."""
    margin = (PATCH - CELL) // 2
    padded = np.pad(net_image, ((margin, margin), (margin, margin), (0, 0)), constant_values=70)
    samples = []
    reduced = PATCH // POOL
    for row in range(GRID):
        for column in range(GRID):
            y, x = row * CELL, column * CELL
            patch = padded[y:y + PATCH, x:x + PATCH]
            values = patch.reshape(reduced, POOL, reduced, POOL, 3).mean(axis=(1, 3))
            samples.append(values.reshape(-1))
    return np.asarray(samples, dtype=np.float32) / np.float32(255) - np.float32(0.5)


def sigmoid(logits):
    return 1.0 / (1.0 + np.exp(-np.clip(logits, -16, 16)))


def softmax(logits):
    energy = np.exp(logits - logits.max(axis=-1, keepdims=True))
    return energy / energy.sum(axis=-1, keepdims=True)


def forward(features, parameters):
    hidden = np.tanh(features @ parameters["w1"] + parameters["b1"])
    return hidden, hidden @ parameters["w2"] + parameters["b2"]


def load_weights(path, expected_sha256=None):
    if not path.is_file() or path.stat().st_size > 80_000:
        raise ValueError("Expected a small grid detector weight NPZ file")
    data = path.read_bytes()
    checksum = hashlib.sha256(data).hexdigest()
    if expected_sha256 and checksum != expected_sha256:
        raise ValueError("Model checksum does not match the teaching manifest")
    with np.load(BytesIO(data), allow_pickle=False) as contents:
        if set(contents.files) != set(SHAPES):
            raise ValueError("Wrong weight names")
        parameters = {name: np.asarray(contents[name], dtype=np.float32) for name in SHAPES}
    if any(array.shape != SHAPES[name] or not np.isfinite(array).all() for name, array in parameters.items()):
        raise ValueError("Wrong model dimensions or non-finite weights")
    return parameters, checksum


def restore_box(box, geometry, source_shape):
    sx, sy, left, top = geometry
    height, width = source_shape[:2]
    return [round(min(max((box[0] - left) / sx, 0), width), 3),
            round(min(max((box[1] - top) / sy, 0), height), 3),
            round(min(max((box[2] - left) / sx, 0), width), 3),
            round(min(max((box[3] - top) / sy, 0), height), 3)]


def decode(logits, geometry, source_shape, floor):
    """Map 64 object/class/regression slots to scored image-coordinate boxes."""
    objectness = sigmoid(logits[:, 0])
    probabilities = softmax(logits[:, 1:3])
    positions = sigmoid(logits[:, 3:])
    rows = []
    for index, (object_score, classes, offsets) in enumerate(zip(objectness, probabilities, positions, strict=True)):
        label = int(np.argmax(classes))
        score = float(object_score * classes[label])
        if score < floor:
            continue
        grid_row, grid_column = divmod(index, GRID)
        tx, ty, tw, th = map(float, offsets)
        cx, cy = (grid_column + tx) * CELL, (grid_row + ty) * CELL
        half_w, half_h = tw * BOX_SCALE / 2, th * BOX_SCALE / 2
        xyxy = restore_box((cx - half_w, cy - half_h, cx + half_w, cy + half_h), geometry, source_shape)
        if xyxy[2] > xyxy[0] and xyxy[3] > xyxy[1]:
            rows.append({"id": f"cell-{grid_row}-{grid_column}", "xyxy": xyxy, "confidence": round(score, 5),
                         "class_id": label, "label": CLASSES[label]})
    return rows
