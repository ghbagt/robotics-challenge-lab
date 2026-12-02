const headings = ['N', 'E', 'S', 'W'];
const vectors = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const cellKey = point => point.join(',');

export function parseScrimmagePlan(source, maximum) {
  const commands = [];
  for (const [index, raw] of source.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line) continue;
    if (line === 'stop') {
      commands.push({ op: 'stop' });
      continue;
    }
    const match = /^(move|turn)\s+(-?[0-9]+)$/.exec(line);
    const value = Number(match?.[2]);
    if (match?.[1] === 'move' && Number.isInteger(value) && value >= 1 && value <= 5) {
      commands.push({ op: 'move', cells: value });
    } else if (match?.[1] === 'turn' && [-90, 90, 180].includes(value)) {
      commands.push({ op: 'turn', degrees: value });
    } else {
      throw new Error(`第 ${index + 1} 行有误。请使用 move 1–5、turn -90／90／180 或 stop。`);
    }
  }
  if (!commands.length || commands.length > maximum) throw new Error(`请输入 1 至 ${maximum} 条动作。`);
  return commands;
}

export const scrimmagePlanText = plan => plan.map(action => ({
  move: 'move ' + action.cells, turn: 'turn ' + action.degrees, stop: 'stop',
})[action.op]).join('\n');

export function stepScrimmage(arena, rules, plan) {
  const walls = new Set(arena.walls.map(cellKey));
  const targets = arena.targets.map(cellKey);
  const events = [];
  let position = arena.start;
  let direction = headings.indexOf(arena.heading);
  let elapsed = 0;
  let checkpoints = 0;
  let status = 'missing_stop';

  function event(kind, details = {}) {
    events.push({ event: kind, i: events.length, t_ms: elapsed, cell: position, heading: headings[direction], ...details });
  }

  function advance(cost, command) {
    if (elapsed + cost <= rules.timeout_ms) {
      elapsed += cost;
      return true;
    }
    elapsed = rules.timeout_ms;
    event('timeout', { command, attempted_cost_ms: cost });
    return false;
  }

  function apply(action, command) {
    if (action.op === 'turn') {
      if (!advance(rules.turn_ms, command)) return 'timeout';
      direction = (direction + action.degrees / 90 + headings.length) % headings.length;
      event('turn', { command, degrees: action.degrees });
      return null;
    }
    if (action.op === 'stop') {
      if (!advance(rules.stop_ms, command)) return 'timeout';
      const valid = command === plan.length && checkpoints === targets.length && cellKey(position) === targets.at(-1);
      event('stop', { command, valid });
      return valid ? 'passed' : 'invalid_stop';
    }
    const [dx, dy] = vectors[direction];
    for (let cell = 0; cell < action.cells; cell++) {
      if (!advance(rules.move_ms, command)) return 'timeout';
      const next = [position[0] + dx, position[1] + dy];
      const [x, y] = next;
      const wall = walls.has(cellKey(next));
      if (wall || x < 0 || y < 0 || x >= arena.width || y >= arena.height) {
        event('blocked', { command, attempted_cell: next, obstacle: wall ? 'wall' : 'boundary' });
        return 'blocked';
      }
      position = next;
      event('move', { command });
      if (cellKey(position) === targets[checkpoints]) event('checkpoint', { command, checkpoint: ++checkpoints });
    }
    return null;
  }

  event('start');
  for (const [index, action] of plan.entries()) {
    const command = index + 1;
    event('command', { command, action });
    const stopped = apply(action, command);
    if (stopped) {
      status = stopped;
      break;
    }
  }
  if (status !== 'passed') event('safe_halt', { reason: status });
  const points = checkpoints * rules.points_per_target;
  const bonus = status === 'passed' ? rules.stop_bonus : 0;
  const penalty = { blocked: rules.blocked_penalty, timeout: rules.timeout_penalty }[status] || 0;
  return {
    result: {
      status, elapsed_ms: elapsed, checkpoints, total_checkpoints: targets.length, final_cell: position,
      score: Math.max(0, points + bonus - penalty), scoring: { checkpoints: points, stop_bonus: bonus, penalty },
      event_count: events.length,
    },
    events,
  };
}

export function runScrimmage(experiment, plan) {
  const rounds = experiment.runs.baseline.map((id, index) => ({ id, name: `基线 ${index + 1}`, arena: experiment.arena }));
  const variant = { ...experiment.arena, walls: [...experiment.arena.walls, experiment.variation.cell] };
  rounds.push({ id: experiment.runs.variation, name: '变化轮', arena: variant });
  return rounds.map(round => ({ ...round, ...stepScrimmage(round.arena, experiment.rules, plan) }));
}
