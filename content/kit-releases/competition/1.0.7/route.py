"""Deterministic cardinal-grid simulation for classroom scoring."""

HEADINGS = "NESW"
VECTORS = ((0, -1), (1, 0), (0, 1), (-1, 0))


def integer(value, low, high, label):
    if type(value) is not int or not low <= value <= high:
        raise ValueError(f"{label} must be an integer from {low} to {high}")
    return value


def point(value, width, height):
    if not isinstance(value, list) or len(value) != 2:
        raise ValueError("A grid position must be [x, y]")
    return integer(value[0], 0, width - 1, "x"), integer(value[1], 0, height - 1, "y")


def commands(plan, maximum):
    if not isinstance(plan, list) or not 1 <= len(plan) <= maximum:
        raise ValueError(f"Use 1–{maximum} controller commands")
    for action in plan:
        if not isinstance(action, dict):
            raise ValueError("A command must be an object")
        match action:
            case {"op": "move", "cells": distance} if set(action) == {"op", "cells"}:
                integer(distance, 1, 5, "move.cells")
            case {"op": "turn", "degrees": degrees} if set(action) == {"op", "degrees"}:
                if type(degrees) is not int or degrees not in (-90, 90, 180):
                    raise ValueError("turn.degrees must be -90, 90 or 180")
            case {"op": "stop"} if set(action) == {"op"}:
                pass
            case _:
                raise ValueError(f"Unsupported command: {action}")
    return plan


def parse_arena(arena):
    width = integer(arena["width"], 2, 24, "width")
    height = integer(arena["height"], 2, 24, "height")
    start = point(arena["start"], width, height)
    heading = arena["heading"]
    if heading not in tuple(HEADINGS):
        raise ValueError("Initial heading must be N, E, S or W")
    if not isinstance(arena["walls"], list) or not isinstance(arena["targets"], list):
        raise ValueError("Walls and ordered targets must be lists")
    walls = [point(cell, width, height) for cell in arena["walls"]]
    targets = [point(cell, width, height) for cell in arena["targets"]]
    reserved = set(walls + targets + [start])
    if not targets or len(reserved) != len(walls) + len(targets) + 1:
        raise ValueError("Use distinct non-overlapping walls, targets and start")
    return width, height, start, HEADINGS.index(heading), set(walls), targets


def simulate(arena, rules, plan):
    """Apply motions one cell at a time. Return observed results and all events."""
    width, height, position, direction, walls, targets = parse_arena(arena)
    commands(plan, rules["max_commands"])
    elapsed = 0
    visited = 0
    events = []

    def event(kind, **details):
        events.append({"event": kind, "i": len(events), "t_ms": elapsed,
                       "cell": list(position), "heading": HEADINGS[direction], **details})

    def advance(cost, index):
        nonlocal elapsed
        if elapsed + cost > rules["timeout_ms"]:
            elapsed = rules["timeout_ms"]
            event("timeout", command=index, attempted_cost_ms=cost)
            return False
        elapsed += cost
        return True

    def advance_command(action, index):
        nonlocal direction, position, visited
        if action["op"] == "turn":
            if not advance(rules["turn_ms"], index):
                return "timeout"
            direction = (direction + action["degrees"] // 90) % len(HEADINGS)
            event("turn", command=index, degrees=action["degrees"])
            return None
        if action["op"] == "stop":
            if not advance(rules["stop_ms"], index):
                return "timeout"
            valid = index == len(plan) and visited == len(targets) and position == targets[-1]
            event("stop", command=index, valid=valid)
            return "passed" if valid else "invalid_stop"

        dx, dy = VECTORS[direction]
        for _ in range(action["cells"]):
            if not advance(rules["move_ms"], index):
                return "timeout"
            candidate = position[0] + dx, position[1] + dy
            x, y = candidate
            if not (0 <= x < width and 0 <= y < height) or candidate in walls:
                event("blocked", command=index, attempted_cell=list(candidate),
                      obstacle="wall" if candidate in walls else "boundary")
                return "blocked"
            position = candidate
            event("move", command=index)
            if visited < len(targets) and position == targets[visited]:
                visited += 1
                event("checkpoint", command=index, checkpoint=visited)
        return None

    event("start")
    status = "missing_stop"
    for index, action in enumerate(plan, start=1):
        event("command", command=index, action=action)
        result = advance_command(action, index)
        if result:
            status = result
            break
    if status != "passed":
        event("safe_halt", reason=status)
    points = visited * rules["points_per_target"]
    bonus = rules["stop_bonus"] if status == "passed" else 0
    penalty = {"blocked": rules["blocked_penalty"], "timeout": rules["timeout_penalty"]}.get(status, 0)
    return {"status": status, "elapsed_ms": elapsed, "checkpoints": visited, "total_checkpoints": len(targets),
            "final_cell": list(position), "score": max(0, points + bonus - penalty),
            "scoring": {"checkpoints": points, "stop_bonus": bonus, "penalty": penalty},
            "event_count": len(events)}, events
