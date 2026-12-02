const directions = ['N', 'E', 'S', 'W'];
const movement = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export function gradeRobotRoute(map, submission) {
  let plan;
  try { plan = JSON.parse(submission); } catch {}
  let [x, y] = map.start;
  let facing = directions.indexOf(map.heading);
  let reached = 0;
  const frames = [];
  function frame(commandIndex) {
    frames.push({ x, y, heading: directions[facing], targetsReached: reached, commandIndex });
  }
  function result(passed, feedback, blocked) {
    return { passed, feedback, simulation: { frames, targetsReached: reached, ...(blocked ? { blocked } : {}) } };
  }
  frame();
  if (!Array.isArray(plan) || !plan.length || plan.length > map.maxCommands) {
    return result(false, `请提交包含 1 到 ${map.maxCommands} 条动作的 JSON 数组`);
  }
  const walls = new Set(map.walls.map((point) => point.join(',')));
  for (const [index, step] of plan.entries()) {
    const instruction = '第 ' + (index + 1) + ' 条指令';
    if (step?.op === 'stop') {
      if (index !== plan.length - 1) return result(false, `${instruction}提前停车，stop 只能写在最后`);
      if (reached < map.targets.length) {
        const [nextX, nextY] = map.targets[reached];
        return result(false, `在 (${x}, ${y}) 停车，已按序到达 ${reached}/${map.targets.length} 个目标。先到第 ${reached + 1} 个目标 (${nextX}, ${nextY})。`);
      }
      const point = map.targets.at(-1);
      const passed = point[0] === x && point[1] === y;
      return result(passed, passed ? `按顺序到达 ${reached} 个目标并在终点停车` : `在 (${x}, ${y}) 停车，已按序到达 ${reached}/${map.targets.length} 个目标。请在最后一个点停车。`);
    }
    if (step?.op === 'turn' && [-90, 90, 180].includes(step.degrees)) {
      facing = (facing + step.degrees / 90 + 4) % 4;
      frame(index + 1);
      continue;
    }
    if (step?.op !== 'move' || !Number.isInteger(step.cells) || step.cells < 1 || step.cells > 5) {
      return result(false, `${instruction}格式有误。move 的 cells 需要填 1–5 的整数，turn 的 degrees 需要填 -90、90 或 180。`);
    }
    const [dx, dy] = movement[facing];
    for (let distance = 0; distance < step.cells; distance++) {
      const nextX = x + dx;
      const nextY = y + dy;
      const outside = nextX < 0 || nextY < 0 || nextX >= map.width || nextY >= map.height;
      if (outside || walls.has(nextX + ',' + nextY)) {
        return result(false, `${instruction}试图进入不可走的格子 (${nextX}, ${nextY})，${outside ? '已超出地图边界' : '该格是障碍'}。已检查到目标 ${reached}/${map.targets.length}`,
          { x: nextX, y: nextY, outside, commandIndex: index + 1 });
      }
      x = nextX; y = nextY;
      const next = map.targets[reached];
      if (next?.[0] === x && next[1] === y) reached++;
      frame(index + 1);
    }
  }
  return result(false, `已按序到达 ${reached}/${map.targets.length} 个目标。请明确提交 stop。`);
}
