import { parseScrimmagePlan, runScrimmage, scrimmagePlanText } from './scrimmage-rules.js';

const statuses = { passed: '完成并停车', blocked: '遇障停止', timeout: '超时', invalid_stop: '停车条件不足', missing_stop: '没有停车命令' };
const arrows = { N: '↑', E: '→', S: '↓', W: '←' };
const key = (cell = []) => cell.join(',');

export function scrimmagePractice() {
  return `<section class="learning-live learning-scrimmage" data-learning-demo="scrimmage">
    <header><h3>课堂模拟赛试跑</h3><p>用同一份动作跑三轮基线和一轮变化。第四轮只增加一块挡板。逐步回放，找出哪条规则先影响分数。</p></header>
    <div class="scrimmage-controls">
      <label class="field">控制器动作<textarea name="scrimmagePlan" data-code-language="commands" rows="5" maxlength="420" spellcheck="false" autocapitalize="off" aria-describedby="scrimmage-grammar" disabled></textarea></label>
      <p id="scrimmage-grammar" class="muted">一行一条动作。<code>move 2</code> 前进两格，<code>turn -90</code> 左转，<code>turn 90</code> 右转，<code>turn 180</code> 掉头，<code>stop</code> 停车。</p>
      <div class="scrimmage-actions"><button class="btn btn-primary" type="button" data-sc-action="run" disabled>运行四轮</button>
      <button class="btn" type="button" data-sc-action="reset" disabled>还原示例</button>
      <button class="btn" type="button" data-sc-action="download" disabled>下载当前控制器 JSON</button>
      <button class="btn" type="button" data-sc-action="report" disabled>下载已运行的四轮记录</button></div>
      <p data-sc-status role="status" class="muted">正在读取课堂规则…</p>
      <details data-sc-rule-details hidden><summary>课堂计分与限时</summary><p data-sc-rules></p></details>
    </div>
    <div class="scrimmage-results" data-sc-results hidden>
      <div class="scrimmage-round-table"><table><caption data-sc-caption>四轮结果（选择轮次查看过程）</caption><thead><tr><th scope="col">轮次</th><th scope="col">状态</th><th scope="col">检查点</th><th scope="col">模拟用时</th><th scope="col">得分</th></tr></thead><tbody data-sc-rounds></tbody></table></div>
      <figure class="scrimmage-board"><div class="scrimmage-grid" data-sc-grid role="img"></div><figcaption class="muted">箭头为位置和朝向，数字为检查点顺序，深色格为挡板，红框为尝试进入的位置。坐标从左上角 [0,0] 起。</figcaption></figure>
      <div class="scrimmage-playback"><button class="btn" type="button" data-sc-action="prev">上一步</button><label>逐步回放<input type="range" data-sc-frame min="0" max="0" value="0"></label><button class="btn" type="button" data-sc-action="next">下一步</button></div>
      <p data-sc-event role="status" class="scrimmage-event"></p>
      <p data-sc-scoring class="muted"></p>
    </div>
    <footer class="muted"><p>这里使用教学课件的格点规则。正式比赛请以组委会规则为准。课程验收在「提交与验收」上传实作证据。</p>
    <button class="btn" type="button" data-learning-open="source">查看完整源码</button></footer>
  </section>`;
}

function eventDescription(frame) {
  const command = frame.command ? `第 ${frame.command} 条动作` : '';
  switch (frame.event) {
    case 'start': return '从起点重新开始';
    case 'command': return `${command} · ${scrimmagePlanText([frame.action])}`;
    case 'move': return `${command} · 前进一格`;
    case 'turn': return `${command} · 转向 ${frame.degrees}°`;
    case 'checkpoint': return `依次取得第 ${frame.checkpoint} 个检查点`;
    case 'blocked': return `${command} · 尝试进入 [${frame.attempted_cell.join(', ')}]，${frame.obstacle === 'wall' ? '有挡板' : '已越界'}`;
    case 'timeout': return `${command} · 预计用时超过上限`;
    case 'stop': return `${command} · ${frame.valid ? '符合终点停车条件' : '未满足终点停车条件'}`;
    default: return `停止处理后续动作 · ${statuses[frame.reason]}`;
  }
}

function drawGrid(grid, arena, frame, reached, label) {
  const walls = new Set(arena.walls.map(key));
  const checkpoints = new Map(arena.targets.map((cell, i) => [key(cell), i + 1]));
  const present = key(frame.cell);
  const attempted = key(frame.attempted_cell);
  grid.style.setProperty('--grid-columns', arena.width);
  grid.setAttribute('aria-label', `${label}。当前位置 [${frame.cell.join(', ')}]，朝向 ${frame.heading}，已取得 ${reached} 个检查点。`);
  const items = [];
  for (let y = 0; y < arena.height; y++) {
    for (let x = 0; x < arena.width; x++) {
      const cell = `${x},${y}`;
      const checkpoint = checkpoints.get(cell);
      const state = [walls.has(cell) ? 'wall' : '', checkpoint ? 'checkpoint' : '',
        checkpoint && checkpoint <= reached ? 'reached' : '', cell === attempted ? 'blocked' : '', cell === present ? 'robot' : ''].filter(Boolean).join(' ');
      const symbol = cell === present ? arrows[frame.heading] : checkpoint || (cell === key(arena.start) ? '起' : '');
      items.push(`<span class="${state}" aria-hidden="true">${symbol}</span>`);
    }
  }
  grid.innerHTML = items.join('');
}

function downloadJson(file, value) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2) + '\n'], {type:'application/json'}));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function bindScrimmagePractice(root, ctx) {
  const status = root.querySelector('[data-sc-status]');
  const source = root.querySelector('[name="scrimmagePlan"]');
  const results = root.querySelector('[data-sc-results]');
  const table = root.querySelector('[data-sc-rounds]');
  const caption = root.querySelector('[data-sc-caption]');
  const frameInput = root.querySelector('[data-sc-frame]');
  const event = root.querySelector('[data-sc-event]');
  const scoring = root.querySelector('[data-sc-scoring]');
  const grid = root.querySelector('[data-sc-grid]');
  const controls = Object.fromEntries([...root.querySelectorAll('[data-sc-action]')].map(button => [button.dataset.scAction, button]));
  let round;
  let rounds;
  let experiment;
  let lastPlan;
  let report;
  try {
    experiment = await ctx.api('/api/learn/scrimmage-practice');
  } catch {
    status.textContent = '暂时无法读取课堂规则。重新打开本关可重试。';
    return;
  }
  if (!root.isConnected) return;
  const rules = experiment.rules;
  root.querySelector('[data-sc-rule-details]').hidden = false;
  root.querySelector('[data-sc-rules]').textContent = `每个顺序检查点 ${rules.points_per_target} 分，符合终点停车条件加 ${rules.stop_bonus} 分。遇障扣 ${rules.blocked_penalty} 分，超时扣 ${rules.timeout_penalty} 分。前进每格 ${rules.move_ms} ms，转向一次 ${rules.turn_ms} ms，停车 ${rules.stop_ms} ms。总时限 ${rules.timeout_ms} ms。`;

  function showFrame() {
    const index = Number(frameInput.value);
    const frame = round.events[index];
    const reached = round.events.slice(0, index + 1).filter(item => item.event === 'checkpoint').length;
    drawGrid(grid, round.arena, frame, reached, round.name);
    event.textContent = `${round.name} · ${index + 1} / ${round.events.length} · ${frame.t_ms} ms · 位置 [${frame.cell.join(', ')}]。${eventDescription(frame)}。`;
    controls.prev.disabled = index === 0;
    controls.next.disabled = index === round.events.length - 1;
  }

  function selectRound(id) {
    round = rounds.find(item => item.id === id);
    for (const button of table.querySelectorAll('button[data-sc-round]')) button.setAttribute('aria-pressed', String(button.dataset.scRound === id));
    const halt = round.events.findIndex(item => item.event === 'blocked' || item.event === 'timeout' || (item.event === 'stop' && !item.valid));
    frameInput.max = String(round.events.length - 1);
    frameInput.value = String(halt >= 0 ? halt : round.events.length - 1);
    const { checkpoints, stop_bonus, penalty } = round.result.scoring;
    scoring.textContent = `${round.name}计分 · 检查点 ${checkpoints} + 停车 ${stop_bonus} − 罚分 ${penalty}，总分 ${round.result.score}。`;
    showFrame();
  }

  function run(plan) {
    lastPlan = source.value;
    caption.textContent = '四轮结果（选择轮次查看过程）';
    rounds = runScrimmage(experiment, plan);
    report = {scope:'classroom_simulation', lesson:'rookie-scrimmage', kitVersion:experiment.kitVersion,
      rules:experiment.rules, variation:experiment.variation, controller:plan, rounds};
    controls.report.disabled = false;
    table.innerHTML = rounds.map(({ id, name, result }) => `<tr><th scope="row"><button type="button" class="btn" data-sc-round="${id}" aria-pressed="false">${name}</button></th>
      <td>${statuses[result.status]}</td><td>${result.checkpoints} / ${result.total_checkpoints}</td><td>${result.elapsed_ms} ms</td><td>${result.score}</td></tr>`).join('');
    results.hidden = false;
    selectRound(rounds.at(-1).id);
    const count = rounds.filter(item => item.result.status === 'passed').length;
    status.textContent = `已运行四轮，${count} 轮完成并停车。规则 ${experiment.rules.id} · 课件 ${experiment.kitVersion}。`;
  }

  function readPlan() {
    try {
      return parseScrimmagePlan(source.value, experiment.rules.max_commands);
    } catch (error) {
      caption.textContent = '上次运行结果（当前动作有错误）';
      status.textContent = error.message;
      source.focus();
      return null;
    }
  }

  controls.run.addEventListener('click', () => {
    const plan = readPlan();
    if (plan) run(plan);
  });
  controls.reset.addEventListener('click', () => {
    source.value = scrimmagePlanText(experiment.controller);
    run(experiment.controller);
  });
  controls.download.addEventListener('click', () => {
    const plan = readPlan();
    if (plan) downloadJson('controller.json', plan);
  });
  controls.report.addEventListener('click', () => downloadJson('scrimmage-report.json', report));
  source.addEventListener('input', () => {
    const modified = source.value !== lastPlan;
    caption.textContent = modified ? '上次运行结果（当前动作尚未运行）' : '四轮结果（选择轮次查看过程）';
    status.textContent = modified ? '点击「运行四轮」更新结果。' : '当前动作与上次运行一致。';
  });
  table.addEventListener('click', event => {
    const chosen = event.target.closest('[data-sc-round]');
    if (chosen) selectRound(chosen.dataset.scRound);
  });
  frameInput.addEventListener('input', showFrame);
  controls.prev.addEventListener('click', () => { frameInput.stepDown(); showFrame(); });
  controls.next.addEventListener('click', () => { frameInput.stepUp(); showFrame(); });
  source.value = scrimmagePlanText(experiment.controller);
  for (const control of [source, controls.run, controls.reset, controls.download]) control.disabled = false;
  run(experiment.controller);
}
