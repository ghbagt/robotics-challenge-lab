const servoCount = 18;
const maxFrames = 12;
const pose = Array(servoCount).fill(500);
const sample = [[1, 300, ...pose], [2, 300, 510, ...pose.slice(1)], [3, 400, ...pose]];
const matches = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);
const exerciseRows = [sample[0], [2, 200, 505, ...pose.slice(1)], sample[2]];
const serialize = rows => '{\n  "rows": [\n    ' + rows.map(row => JSON.stringify(row)).join(',\n    ') + '\n  ]\n}';

export const tonyPiStarterTable = serialize(sample);
export const tonyPiEditedTable = serialize(exerciseRows);

export function inspectTonyPiRows(source) {
  let rows;
  try { ({rows} = JSON.parse(source)); }
  catch { throw Error('JSON 格式错误，请检查中括号、逗号和引号。'); }
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > maxFrames) throw Error('练习需要 1–12 帧。');
  for (const [index, row] of rows.entries()) {
    if (!Array.isArray(row) || row.length !== servoCount + 2 || !row.every(Number.isSafeInteger)) {
      throw Error('第 ' + (index + 1) + ' 行需要序号、毫秒数和 18 个整数刻度。');
    }
  }
  return rows;
}

export function previewTonyPiRows(rows) {
  const lines = [];
  let elapsed = 0;
  const start = rows[0][0];
  let valid = true;
  for (const [index, [id, duration, ...ticks]] of rows.entries()) {
    lines.push('第 ' + (index + 1) + ' 帧（Index=' + id + '）：' + elapsed + ' → ' + (elapsed + duration) + ' ms');
    elapsed += duration;
    if (![0, 1].includes(start) || id !== start + index) {
      lines.push('  序号须从 0 或 1 开始并连续。');
      valid = false;
    }
    if (duration < 20 || duration > 400) {
      lines.push('  Time=' + duration + ' 超出演练范围 20–400 ms。');
      valid = false;
    }
    for (const [servo, value] of ticks.entries()) {
      if (value < 490 || value > 510) {
        lines.push('  Servo' + (servo + 1) + '=' + value + ' 超出演练刻度 490–510。');
        valid = false;
      }
    }
  }
  lines.push('总时长 ' + elapsed + ' ms，帧数 ' + rows.length + '。');
  if (elapsed > 1000) {
    lines.push('总时长超过本练习上限 1000 ms。');
    valid = false;
  }
  if (!matches(rows[0].slice(2), rows.at(-1).slice(2))) {
    lines.push('首末姿态不同。检查最后一帧需要恢复哪些舵机值。');
    valid = false;
  }
  lines.push(valid ? '动作表可进行模拟逐帧预览。' : '可定位到报错帧，在下方修正后再次核对。');
  return {lines, valid, elapsed};
}

export function tonyPiActionPractice() {
  return '<section class="learning-live" data-learning-demo="tonypi-action"><h3>TonyPi Pro 动作帧练习</h3>' +
    '<p>按上位机的动作表顺序编辑。每行先写 Index 和 Time（ms），再写 Servo1 到 Servo18 的刻度。运行后核对逐帧结果和总时长。</p>' +
    '<p>独立练习：只把第 2 帧改为 200 ms、Servo1 改为 505，保持其它值和结束姿态。先预测总时长，再预览。可在下方选帧编辑，也可直接改 JSON。</p>' +
    '<details><summary>读懂动作表与每一帧</summary><dl>' +
    '<dt><code>{"rows": [...]}</code></dt><dd>大括号表示一个 JSON 对象，双引号里的 <code>rows</code> 是字段名，冒号后面是按播放顺序排列的帧列表。每对中括号包住一帧，逗号分隔数值或帧。</dd>' +
    '<dt><code>Index</code> 与 <code>Time</code></dt><dd>每帧前两列依次是帧序号和毫秒数。序号从 0 或 1 开始连续增长。基线三段为 0–300、300–600、600–1000 ms。只把第二帧时长改成 200 ms，第二帧结束于 500 ms，最后于 900 ms 结束。</dd>' +
    '<dt><code>Servo1</code> 到 <code>Servo18</code></dt><dd>紧接时长的 18 项依次是舵机 ID 1–18 的目标刻度。数组中从第 3 列开始，按通道号递增。500 是示例中位刻度，增减表示目标刻度改变，机械方向及关节映射需查看该台设备。刻度不是角度。</dd>' +
    '<dt>编辑与结束姿态</dt><dd>点「核对动作表」，选第 2 帧，在通道框选 Servo1 并应用。切换帧可读时间区间和 18 路目标。使用复制、交换或删除时，重新核对时长和首末位置。将刻度改成 511 可复现越界，恢复到范围内再核对。</dd></dl></details>' +
    '<form class="training-form" data-tonypi-form><label class="field">动作表 JSON' +
    '<textarea class="training-code" name="source" data-code-language="json" maxlength="8000" spellcheck="false" rows="9" required></textarea></label>' +
    '<div class="foundations-actions"><button type="submit" class="btn btn-primary">核对动作表</button><button type="reset" class="btn">恢复示例</button></div></form>' +
    '<div class="linux-practice-shell"><div class="linux-practice-location">动作表检查结果</div>' +
    '<pre data-tonypi-output role="log" aria-label="动作表检查结果" tabindex="0"></pre></div>' +
    '<div data-tonypi-preview hidden><label class="field">选中帧 <input type="range" min="1" value="1" data-tonypi-frame></label>' +
    '<p data-tonypi-caption aria-live="polite"></p><div class="foundations-actions">' +
    '<button type="button" class="btn" data-tonypi-action="first">回到首帧</button><button type="button" class="btn" data-tonypi-action="next">下一帧</button>' +
    '<button type="button" class="btn" data-tonypi-action="copy">复制到下一帧</button><button type="button" class="btn" data-tonypi-action="swap">与上一帧交换</button>' +
    '<button type="button" class="btn" data-tonypi-action="delete">删除当前帧</button></div>' +
    '<form class="training-form" data-tonypi-frame-edit><div class="learning-live-inputs">' +
    '<label class="field">Time（ms）<input type="number" name="duration" min="20" max="400" step="1" required></label>' +
    '<label class="field">通道<select name="channel">' + Array.from({length: servoCount}, (_, i) =>
      '<option value="' + i + '">Servo' + (i + 1) + '</option>').join('') + '</select></label>' +
    '<label class="field">刻度<input type="number" name="tick" min="490" max="510" step="1" required></label></div>' +
    '<button type="submit" class="btn">应用当前帧</button></form>' +
    '<details><summary>查看该帧的 18 路刻度</summary><pre class="training-code" data-tonypi-ticks></pre></details></div>' +
    '<p class="muted">演练用 TonyPi Pro 18 路动作表。490–510 刻度、每帧至多 400 ms、总时长至多 1000 ms 来自教学样例。课堂预览模拟帧数据。实机范围由工位台账核对。' +
    ' <a href="https://wiki.hiwonder.com/projects/TonyPi_Pro/en/latest/docs/4_pc_software_action_control_courses.html" target="_blank" rel="noopener noreferrer">厂商动作组课程</a></p></section>';
}

export function bindTonyPiActionPractice(box) {
  const form = box.querySelector('[data-tonypi-form]');
  const editor = form.elements.source;
  const output = box.querySelector('[data-tonypi-output]');
  const controls = box.querySelector('[data-tonypi-preview]');
  const frame = box.querySelector('[data-tonypi-frame]');
  const caption = box.querySelector('[data-tonypi-caption]');
  const ticks = box.querySelector('[data-tonypi-ticks]');
  const edit = box.querySelector('[data-tonypi-frame-edit]');
  const {duration: durationInput, channel, tick} = edit.elements;
  const buttons = [...box.querySelectorAll('[data-tonypi-action]')];
  let rows = [];
  editor.defaultValue = tonyPiStarterTable;
  output.textContent = '等待核对动作表。';
  function showFrame() {
    const selected = frame.valueAsNumber - 1;
    const [id, duration, ...values] = rows[selected];
    const begin = rows.slice(0, selected).reduce((sum, row) => sum + row[1], 0);
    caption.textContent = '第 ' + (selected + 1) + ' / ' + rows.length + ' 帧 · Index=' + id +
      ' · ' + begin + ' → ' + (begin + duration) + ' ms · Servo1=' + values[0];
    ticks.textContent = values.map((value, i) => 'Servo' + (i + 1) + ' = ' + value).join('\n');
    durationInput.value = String(duration);
    tick.value = String(values[Number(channel.value)]);
    buttons[0].disabled = selected === 0;
    buttons[1].disabled = selected === rows.length - 1;
    buttons[2].disabled = rows.length >= maxFrames;
    buttons[3].disabled = selected === 0;
    buttons[4].disabled = rows.length === 1;
  }
  function simulate(selected = 1) {
    controls.hidden = true;
    try {
      rows = inspectTonyPiRows(editor.value);
      const {lines, valid} = previewTonyPiRows(rows);
      if (valid && rows.length === exerciseRows.length && rows.every((row, i) => matches(row, exerciseRows[i]))) {
        lines.push('独立练习通过：只修改第 2 帧的 Time 和 Servo1。');
      }
      output.textContent = lines.join('\n');
      controls.hidden = false;
      frame.max = String(rows.length);
      frame.value = String(Math.min(selected, rows.length));
      showFrame();
    } catch (error) {
      output.textContent = error.message;
    }
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    simulate();
  });
  editor.addEventListener('input', () => {
    controls.hidden = true;
    output.textContent = '动作表已编辑，请重新核对。';
  });
  form.addEventListener('reset', () => queueMicrotask(() => simulate()));
  frame.addEventListener('input', showFrame);
  channel.addEventListener('change', () => {
    tick.value = String(rows[frame.valueAsNumber - 1][2 + Number(channel.value)]);
  });
  edit.addEventListener('submit', event => {
    event.preventDefault();
    if (controls.hidden || !edit.checkValidity()) return;
    const position = frame.valueAsNumber;
    const row = rows[position - 1];
    row[1] = durationInput.valueAsNumber;
    row[2 + Number(channel.value)] = tick.valueAsNumber;
    editor.value = serialize(rows);
    simulate(position);
  });
  controls.addEventListener('click', event => {
    const action = event.target.closest('[data-tonypi-action]')?.dataset.tonypiAction;
    if (!action || controls.hidden) return;
    const position = frame.valueAsNumber;
    if (action === 'first' || action === 'next') {
      frame.value = String(action === 'first' ? 1 : position + 1);
      showFrame();
      return;
    }
    const start = rows[0][0];
    if (action === 'copy') rows.splice(position, 0, [...rows[position - 1]]);
    if (action === 'delete') rows.splice(position - 1, 1);
    if (action === 'swap') {
      [rows[position - 2], rows[position - 1]] = [rows[position - 1], rows[position - 2]];
    }
    editor.value = serialize(rows.map((row, i) => [start + i, ...row.slice(1)]));
    simulate(action === 'copy' ? position + 1 : action === 'swap' ? position - 1 : position);
  });
}
