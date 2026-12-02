"""Build reproducible synthetic scenes with exact per-object ground-truth geometry."""
import cv2
import numpy as np

from detector import BOX_SCALE, CELL, GRID, SIDE, pad_image


COLORS = ((48, 40, 218), (222, 85, 36))


def background(rng, width, height):
    lightness = int(rng.integers(32, 100))
    texture = rng.integers(-8, 9, (height, width, 1))
    frame = np.broadcast_to(np.clip(lightness + texture, 0, 255), (height, width, 3)).astype(np.uint8).copy()
    for index in range(4):
        x, y = int(rng.integers(6, width - 6)), int(rng.integers(6, height - 6))
        color = (44, 156, 154) if index % 2 else (70, 145, 52)
        cv2.circle(frame, (x, y), int(rng.integers(2, 6)), color, -1, cv2.LINE_8)
    return frame


def marker(frame, class_id, center, size, saturation_noise=0):
    x, y = center
    half_width, half_height = size
    left, top, right, bottom = x - half_width, y - half_height, x + half_width, y + half_height
    if left < 0 or top < 0 or right >= frame.shape[1] or bottom >= frame.shape[0]:
        raise ValueError("Marker is outside the source frame")
    color = tuple(int(np.clip(channel + saturation_noise, 0, 255)) for channel in COLORS[class_id])
    if class_id == 0:
        cv2.fillConvexPoly(frame, np.array([(x, top), (right, bottom), (left, bottom)]), color, cv2.LINE_8)
    else:
        cv2.rectangle(frame, (left, top), (right, bottom), color, -1, cv2.LINE_8)
    return {"class_id": class_id, "xyxy": [left, top, right + 1, bottom + 1]}


def training_scenes(seed, count):
    rng = np.random.default_rng(seed)
    for index in range(count):
        width, height = ((108, 90) if index % 3 == 0 else (90, 108) if index % 3 == 1 else (96, 96))
        frame = background(rng, width, height)
        found = []
        centers = []
        for slot in range(index % 3 if index % 7 == 0 else 1 + index % 2):
            for attempt in range(60):
                x, y = int(rng.integers(13, width - 13)), int(rng.integers(13, height - 13))
                if not any(abs(x - xx) < 27 and abs(y - yy) < 26 for xx, yy in centers):
                    break
            else:
                continue
            cx, cy = int(rng.integers(6, 11)), int(rng.integers(7, 12))
            class_id = (slot + index // 3) % 2
            found.append(marker(frame, class_id, (x, y), (cx, cy), int(rng.integers(-18, 13))))
            centers.append((x, y))
        yield frame, found


def encode_training(frame, labels):
    canvas, (scale_x, scale_y, left, top) = pad_image(frame)
    target = np.zeros((GRID * GRID, 6), dtype=np.float32)
    for row in labels:
        x0, y0, x1, y1 = row["xyxy"]
        cx, cy = ((x0 + x1) / 2) * scale_x + left, ((y0 + y1) / 2) * scale_y + top
        column, line = int(cx // CELL), int(cy // CELL)
        index = line * GRID + column
        if target[index, 0]:
            raise ValueError("Two objects share a single grid target")
        target[index] = (1, row["class_id"], cx / CELL - column, cy / CELL - line,
                         (x1 - x0) * scale_x / BOX_SCALE, (y1 - y0) * scale_y / BOX_SCALE)
    return canvas, target


def held_out():
    scenes = {
        "two-markers": ((120, 96), ((0, (37, 46), (9, 10)), (1, (87, 58), (9, 9)))),
        "left-cone": ((96, 96), ((0, (24, 40), (10, 11)),)),
        "tall-square": ((93, 123), ((1, (61, 66), (10, 10)),)),
        "empty": ((118, 92), ()),
    }
    for index, (name, ((width, height), targets)) in enumerate(scenes.items()):
        image = background(np.random.default_rng(4093 + index), width, height)
        labels = [marker(image, kind, center, size, -4 if index == 2 else 0) for kind, center, size in targets]
        yield name, image, labels
