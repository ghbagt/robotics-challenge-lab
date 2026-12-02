const decisionRules = [
  { condition: '目标不可见', action: 'search', label: '找目标', matches: visible => !visible },
  { condition: '偏差 < -0.1', action: 'turn_left', label: '向左转', matches: (_, offset) => offset < -0.1 },
  { condition: '偏差 > 0.1', action: 'turn_right', label: '向右转', matches: (_, offset) => offset > 0.1 },
  { condition: '已对齐，距离 > 0.30 m', action: 'forward', label: '前进', matches: (_, offset, distance) => distance > 0.30 },
  { condition: '已对齐，距离 ≤ 0.30 m', action: 'stop', label: '停车', matches: () => true }
];
const decisionSamples = [
  { label: '近处右偏', visible: true, offset: 0.33, distance: 0.17 },
  { label: '刚到停车阈值', visible: true, offset: 0.10, distance: 0.30 },
  { label: '丢失目标，保留旧观测', visible: false, offset: -0.38, distance: 0.14 },
  { label: '恰在左侧对齐边界', visible: true, offset: -0.10, distance: 0.31 },
  { label: '超出左侧对齐边界', visible: true, offset: -0.11, distance: 0.31 }
];

export function decisionBankQuestions() {
  const options = decisionRules.map(rule => rule.action);
  return decisionSamples.map(({label,visible,offset,distance}, index) => ({
    key:'decision-' + (index + 1), type:'choice', options,
    prompt:label + '。给定 visible=' + visible + '，offset=' + offset + '，distance=' + distance + ' m。应返回哪个动作？',
    correct:decisionRules.find(rule => rule.matches(visible,offset,distance)).action
  }));
}

export function robotControlPractice(id) {
  const message = id === 'rookie-message';
  return `<section class="learning-live" data-learning-demo="robot-control" data-control-lesson="${id}">
    <h3>${message ? '原始转速、发布值与接收证据' : '把观测代入优先级规则'}</h3>
    <p>${message ? '先预测负角速度的符号。保留原始角速度，分别切换显式停车和发布者消失，比较接收日志。'
      : '先预测动作，再移动目标。切换为不可见时保留旧观测，观察最先满足哪条条件。'}</p>
    ${message ? '' : `<table class="learning-decision-table"><caption>按顺序判断，命中即返回</caption>
      <thead><tr><th scope="col">条件</th><th scope="col">动作</th></tr></thead>
      <tbody>${decisionRules.map(({condition, action, label}) => `<tr data-decision-rule="${action}">
        <td>${condition.replace('<', '&lt;')}</td><td>${label} <code>${action}</code><span hidden data-decision-match> · 已命中</span></td>
      </tr>`).join('')}</tbody>
    </table>
    <p><code>visible</code> 表示目标是否可见。<code>offset</code> 是归一化水平偏差，左负右正。<code>distance</code> 以米计。</p>`}
    <form data-control-form>
      <div class="learning-live-inputs">${message
        ? `<label>原始角速度（°/s） <input type="range" name="yaw" min="-180" max="180" step="1" value="90"></label>
           <label>停止情况 <select name="mode"><option value="moving">继续发布</option><option value="stop">显式发布全零</option><option value="timeout">发布者消失</option><option value="topic">话题不匹配</option></select></label>`
        : `<label class="training-checkbox"><input type="checkbox" name="visible" checked> 目标可见</label>
           <label>水平偏差 <input type="range" name="offset" min="-1" max="1" step=".01" value="-.2"></label>
           <label>距离（m） <input type="range" name="distance" min="0" max="1" step=".01" value=".3"></label>`}</div>
      ${message ? '' : `<div class="learning-live-inputs">
        <label>选一个案例<select name="decisionSample">${decisionSamples.map(({label}, index) =>
          `<option value="${index}">${label}</option>`).join('')}</select>
          <small data-decision-inputs aria-live="polite"></small></label>
        <label>预测先命中的动作<select name="decisionGuess"><option value="">先选动作</option>${decisionRules.map(({action, label}) =>
          `<option value="${action}">${label} · ${action}</option>`).join('')}</select></label>
      </div>
      <button type="button" class="btn btn-secondary" data-decision-check>载入案例并核对</button>
      <p data-decision-feedback role="status"></p>`}
      <button type="reset" class="btn btn-secondary">恢复初始输入</button>
    </form>
    <div class="linux-practice-shell"><div class="linux-practice-location">${message ? '接收端日志模拟' : '决策结果'}</div>
      <pre data-control-result role="status"></pre></div>
  </section>`;
}

export function bindRobotControlPractice(box) {
  const form = box.querySelector('form');
  const result = box.querySelector('[data-control-result]');
  const message = box.dataset.controlLesson === 'rookie-message';
  const rows = [...box.querySelectorAll('[data-decision-rule]')];
  const feedback = box.querySelector('[data-decision-feedback]');
  const caseInputs = box.querySelector('[data-decision-inputs]');
  function render() {
    if (message) {
      const { yaw, mode } = form.elements;
      const received = {
        moving: `RX Twist.angular.z = ${(Number(yaw.value) * Math.PI / 180).toFixed(6)} rad/s`,
        stop: 'RX Twist.linear = (0, 0, 0) m/s\nRX Twist.angular = (0, 0, 0) rad/s\n接收端确实收到了全零帧。',
        timeout: 'RX 等待超时：未收到新消息\nWATCHDOG 本地输出归零',
        topic: 'RX 没有匹配话题的消息\nWATCHDOG 本地输出归零'
      };
      result.textContent = `原始角速度 ${yaw.value} °/s\n${received[mode.value]}`;
      return;
    }
    const { visible, offset, distance, decisionSample } = form.elements;
    const sample = decisionSamples[Number(decisionSample.value)];
    caseInputs.textContent = `可见：${sample.visible ? '是' : '否'} · 偏差 ${sample.offset.toFixed(2)} · 距离 ${sample.distance.toFixed(2)} m`;
    const x = offset.valueAsNumber;
    const meters = distance.valueAsNumber;
    const rule = decisionRules.find(({matches}) => matches(visible.checked, x, meters));
    for (const row of rows) {
      const active = row.dataset.decisionRule === rule.action;
      row.classList.toggle('learning-decision-active', active);
      row.querySelector('[data-decision-match]').hidden = !active;
    }
    result.textContent = `visible = ${visible.checked}\noffset = ${x.toFixed(2)}\ndistance = ${meters.toFixed(2)} m\n${rule.action} · ${rule.condition}`;
    return rule;
  }
  function update() {
    if (feedback) feedback.textContent = '';
    render();
  }
  form.querySelector('[data-decision-check]')?.addEventListener('click', () => {
    const { visible, offset, distance, decisionSample, decisionGuess } = form.elements;
    if (!decisionGuess.value) {
      feedback.textContent = '先选一个动作，再看哪行命中。';
      return;
    }
    const sample = decisionSamples[Number(decisionSample.value)];
    visible.checked = sample.visible;
    offset.value = String(sample.offset);
    distance.value = String(sample.distance);
    const rule = render();
    feedback.textContent = (decisionGuess.value === rule.action ? '预测正确。' : '请对照规则顺序。') +
      `首先命中「${rule.condition}」，返回 ${rule.action}。`;
  });
  form.addEventListener('input', update);
  form.addEventListener('reset', () => queueMicrotask(update));
  form.addEventListener('submit', event => event.preventDefault());
  render();
}
