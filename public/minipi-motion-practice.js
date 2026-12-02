const starter = 'run_plan([\n    (0.05, 0.0, 0.8),\n], mode="lesson")';
const checkPlan = [[0.05, 0, 0.4], [0, -0.15, 0.4]];
const movementFields = ['前向速度（m/s）', '偏航角速度（rad/s）', '持续时间（s）'];
const topic = '/minipi_lab/cmd_vel';
const interval = 0.1;
const stopAfter = 0.25;

function readPlan(source) {
  const code = source.split(/\r?\n/).map(line => line.split('#')[0]).join('\n').trim();
  const call = /^run_plan\(\s*(\[[\s\S]*\])\s*(?:,\s*mode\s*=\s*(["'])(preview|lesson|robot)\2)?\s*,?\s*\)$/.exec(code);
  if (!call) throw Error('请输入 run_plan([(vx, wz, seconds)], mode="lesson") 形式的调用。');
  let segments;
  try {
    const rows = call[1].replaceAll('(', '[').replaceAll(')', ']').replace(/,\s*\]/g, ']');
    const numbers = rows.replace(/([\[,])\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(?=\s*[,\]])/gi,
      (_, separator, value) => separator + String(Number(value)));
    segments = JSON.parse(numbers);
  }
  catch { throw Error('动作段写成三个普通数字，例如 (0.05, 0, 0.8)。请检查逗号和括号。'); }
  if (segments.length < 1 || segments.length > 8) throw Error('一次可练习 1–8 段。');
  let duration = 0;
  for (const [index, segment] of segments.entries()) {
    if (!Array.isArray(segment) || segment.length !== 3 || !segment.every(Number.isFinite) || segment[2] <= 0) {
      throw Error('第 ' + (index + 1) + ' 段需包含两个有限速度值和大于 0 的时长。');
    }
    duration += segment[2];
  }
  if (duration > 6) throw Error('一次练习的总时长最多 6 秒。');
  return {segments, duration, mode: call[3] || 'preview'};
}

export function simulateMiniPiMotion(source, condition) {
  const plan = readPlan(source);
  const logs = plan.segments.map(([vx, wz, seconds], index) =>
    '第 ' + (index + 1) + ' 段：linear.x=' + vx + ' m/s，angular.z=' + wz + ' rad/s，时长=' + seconds + ' s');
  const frames = [];
  if (plan.mode === 'robot') throw Error('练习台支持 preview 和 lesson。请为模拟选择其中一种模式。');
  if (plan.mode === 'preview') {
    return {...plan, frames, logs: [...logs, '仅预览动作计划。接收端没有消息。']};
  }
  if (condition === 'missing' || condition === 'wrong-topic') {
    const detail = condition === 'missing' ? '未启动订阅：请先在 B 监听。' : '话题不一致：订阅端应监听 ' + topic + '。';
    return {...plan, frames, logs: [...logs, '等待连接 5 s 后结束。' + detail, '没有开始发送速度。']};
  }
  logs.push('B 正在监听 ' + topic + '。');
  const faults = condition === 'interrupt' || condition === 'lost';
  const didStopEarly = faults && plan.duration > stopAfter;
  let elapsed = 0;
  for (const [vx, wz, seconds] of plan.segments) {
    const count = Math.max(1, Math.ceil(seconds / interval - 1e-9));
    for (let index = 0; index < count; index++) {
      const time = elapsed + index * interval;
      if (didStopEarly && time >= stopAfter) break;
      frames.push({time, vx, wz, phase: 'motion'});
    }
    elapsed += seconds;
    if (didStopEarly && elapsed >= stopAfter) break;
  }
  const end = didStopEarly ? stopAfter : plan.duration;
  if (didStopEarly) logs.push(condition === 'interrupt' ? '0.25 s 收到 Ctrl+C，结束动作。' : '0.25 s 订阅端断开，结束动作。');
  const stopReceived = didStopEarly && condition === 'lost' ? 0 : 10;
  for (let index = 0; index < stopReceived; index++) {
    frames.push({time: end + index * interval, vx: 0, wz: 0, phase: 'stop'});
  }
  logs.push('发布端进入收尾并尝试发送 10 条全零帧。', '订阅端收到收尾零速帧 ' + stopReceived + ' / 10。');
  if (!stopReceived) logs.push('连接已断开，当前记录无法确认零速已送达。');
  return {...plan, frames, logs, didStopEarly, stopReceived};
}

export function miniPiMotionPractice() {
  return '<section class="learning-live" data-minipi-plan><h3>小派运控函数终端</h3>' +
    '<p>编辑 <code>run_plan</code> 的动作段。每段依次填前向速度（m/s）、偏航角速度（rad/s）、持续时间（s）。负偏航表示右转。先预测，再核对 B 收到的速度。</p>' +
    '<p>独立练习：先以 0.05 m/s 直行请求 0.4 s，再以 −0.15 rad/s 原地右转请求 0.4 s。完整运行后，再选择 Ctrl+C 与订阅断开，对照发布和接收的停车记录。' +
    ' <a href="https://github.com/ghbagt/minipi-guide/blob/2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8/docs/06-minipi-motion.md" target="_blank" rel="noopener noreferrer">小派基础运控课件</a></p>' +
    '<details><summary>逐行理解动作列表、发布和停止</summary><ol>' +
    '<li><code>run_plan([</code> 调用已在模拟台准备好的运控函数。圆括号包住参数，中括号创建一个列表，动作段按列表顺序执行。</li>' +
    '<li><code>(0.05, 0.0, 0.8),</code> 是一段含三个数的元组。依次表示前向速度 0.05 m/s、偏航角速度 0 rad/s、持续 0.8 s。外层逗号分隔动作段。这个匀速请求对应 0.05 × 0.8 = 0.04 m 的理想前向位移。</li>' +
    '<li><code>], mode="lesson")</code> 先结束动作列表，再用参数名 <code>mode</code> 明确选择练习发布。课件中 <code>preview</code> 只输出参数，<code>lesson</code> 使用练习话题。网页运行在模拟台。</li></ol>' +
    '<p>在第二段中把 <code>vx</code> 设为 0，可只让 <code>wz</code> 请求原地转向。保持 0.4 s 不变，把偏航从 −0.15 改为 +0.15，再读接收端的 <code>angular.z</code> 如何翻转。向前、左转的请求为正。<code>linear.x</code> 与 <code>angular.z</code> 分别是 Twist 消息的前向和偏航分量。</p>' +
    '<p>先跑正常连接的基线，再只切换订阅端断开。发布端记录收尾发送尝试，接收端记录实际收到的帧。断开时可能是 0/10，此时日志无法确认零速已送达。选 <code>Ctrl+C</code> 中断时仍要检查接收端。实机停稳还需独立现场观察。</p></details>' +
    '<form class="training-form" data-minipi-plan-form><label class="field">函数调用<textarea class="training-code" name="source" data-code-language="python" rows="6" maxlength="2400" spellcheck="false" required></textarea></label>' +
    '<label class="field">订阅环境<select name="condition"><option value="normal">正常连接</option><option value="interrupt">0.25 s 时按 Ctrl+C</option>' +
    '<option value="lost">0.25 s 时订阅断开</option><option value="missing">没有启动订阅</option><option value="wrong-topic">监听了其他话题</option></select></label>' +
    '<div class="foundations-actions"><button type="submit" class="btn btn-primary">运行练习</button><button type="reset" class="btn">恢复示例</button></div></form>' +
    '<div class="linux-practice-shell"><div class="linux-practice-location">C · 发布端</div><pre data-minipi-sender role="log" tabindex="0" aria-label="发布端输出"></pre></div>' +
    '<div class="linux-practice-shell"><div class="linux-practice-location">B · 接收端</div><pre data-minipi-receiver role="log" tabindex="0" aria-label="接收端输出"></pre></div>' +
    '<p class="muted">日志模拟独立练习话题，页面用 100 ms 间隔演练消息。实机位移与停稳状态需要现场观察。</p></section>';
}

export function bindMiniPiMotionPractice(root) {
  const form = root.querySelector('[data-minipi-plan-form]');
  if (!form) return;
  const output = root.querySelector('[data-minipi-sender]');
  const receiver = root.querySelector('[data-minipi-receiver]');
  form.elements.source.defaultValue = starter;
  function reset() {
    output.textContent = '等待运行动作计划。';
    receiver.textContent = '等待消息。';
  }
  form.addEventListener('reset', reset);
  reset();
  form.addEventListener('submit', event => {
    event.preventDefault();
    receiver.textContent = '未收到 Twist。';
    try {
      const result = simulateMiniPiMotion(form.elements.source.value, form.elements.condition.value);
      if (result.segments.length !== checkPlan.length) {
        result.logs.push('独立练习需要两段。先直行，再原地右转。');
      } else {
        const segment = result.segments.findIndex((values, i) =>
          values.some((value, j) => value !== checkPlan[i][j]));
        if (segment !== -1) {
          const field = result.segments[segment].findIndex((value, i) => value !== checkPlan[segment][i]);
          result.logs.push('第 ' + (segment + 1) + ' 段的' + movementFields[field] +
            '为 ' + result.segments[segment][field] + '，任务要求 ' + checkPlan[segment][field] + '。');
        } else if (!result.didStopEarly && result.stopReceived === 10) {
          result.logs.push('独立练习通过：直行、右转和收尾零速均已收到。');
        } else {
          result.logs.push('动作段符合任务。用正常连接和 lesson 模式收齐动作及零速消息，再比较不同故障条件。');
        }
      }
      output.textContent = result.logs.join('\n');
      if (result.frames.length) receiver.textContent = result.frames.map(frame =>
        't=' + frame.time.toFixed(2) + ' s · ' + (frame.phase === 'stop' ? '收尾零速' : '动作帧') +
        ' · linear.x=' + frame.vx + ' · angular.z=' + frame.wz).join('\n');
    } catch (error) {
      output.textContent = error.message;
    }
  });
}
