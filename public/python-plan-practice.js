import { bindCodePracticeCheck } from './code-practice-check.js';

const presets = {
  normal: [[0.05, 0, 0.8], [0, 0.15, 0.8], [0, 0, 0.4]],
  roundTrip: [[0.1, 0, 1], [-0.1, 0, 1]],
  right: [[0, -0.2, 0.5]],
  zeroDuration: [[0.2, 0.15, 0]],
  empty: []
};
const fields = [['vx', '前向速度（m/s）'], ['wz', '偏航角速度（rad/s）'], ['seconds', '时长（s）']];
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 6, useGrouping: false });
const format = value => number.format(value || 0);
const roundTripPrompt = '以 +0.1 m/s 前进 1 s 后，追加 -0.1 m/s、1 s。预测净位移和总路程。';
const roundTripChoices = {
  'both-zero': '净位移 0 m，总路程 0 m',
  cancel: '净位移 0 m，总路程 0.2 m',
  'both-up': '净位移 0.2 m，总路程 0.2 m'
};
const roundTripAnswer = 'cancel';

export function motionPlanBankQuestion() {
  return {key:'round-trip', type:'choice', prompt:roundTripPrompt, options:Object.values(roundTripChoices),
    correct:roundTripChoices[roundTripAnswer]};
}

export function motionPlanPractice() {
  return `<section class="learning-live foundations-experiment" data-learning-demo="python-plan">
    <h3>动作计划实验台</h3>
    <p>选一个计划，改速度或时长，观察每段增量怎样影响净位移、总路程和偏航。把前进与后退设成相同距离，比较两种汇总。</p>
    <div class="foundations-actions" aria-label="加载练习计划">
      <button type="button" class="btn" data-plan-preset="normal">前进、左转、停下</button>
      <button type="button" class="btn" data-plan-preset="roundTrip">前进后退</button>
      <button type="button" class="btn" data-plan-preset="right">原地右转</button>
      <button type="button" class="btn" data-plan-preset="zeroDuration">末段时长为零</button>
      <button type="button" class="btn" data-plan-preset="empty">空计划</button>
    </div>
    <label>${roundTripPrompt}
      <select data-plan-prediction>
        <option value="">先选一个结果</option>
        ${Object.entries(roundTripChoices).map(([value,label]) => `<option value="${value}">${label}</option>`).join('')}
      </select>
    </label>
    <div class="foundations-actions"><button type="button" class="btn" data-plan-check>载入往返计划并核对预测</button></div>
    <p class="muted" data-plan-prediction-result role="status"></p>
    <div class="plan-rows" data-plan-rows></div>
    <div class="foundations-actions"><button type="button" class="btn btn-primary" data-plan-add>添加零速动作，再编辑</button></div>
    <dl class="plan-totals" aria-label="计算结果" aria-live="polite">
      <div><dt>净位移（m）</dt><dd data-plan-result="displacement_m"></dd></div>
      <div><dt>总路程（m）</dt><dd data-plan-result="distance_m"></dd></div>
      <div><dt>偏航变化（rad）</dt><dd data-plan-result="yaw_rad"></dd></div>
      <div><dt>末段两项速度均为零</dt><dd data-plan-result="ends_stopped"></dd></div>
    </dl>
    <p class="muted" data-plan-feedback role="status"></p>
    <details><summary>查看 Python 动作列表</summary>
      <pre class="plan-data"><code data-plan-data></code></pre>
    </details>
  </section>`;
}

function markup(values) {
  return `<fieldset class="plan-row">
    <legend></legend>
    <div class="plan-row-fields">${fields.map(([name, label], index) =>
      `<label>${label}<input type="number" step="any" name="${name}" value="${values[index]}" required${name === 'seconds' ? ' min="0"' : ''}></label>`).join('')}</div>
    <div class="plan-row-footer"><output aria-label="本段位移与偏航" data-plan-delta></output>
    <button type="button" class="btn" data-plan-remove>移除本段</button></div>
  </fieldset>`;
}

export function bindMotionPlanPractice(box) {
  const rows = box.querySelector('[data-plan-rows]');
  const feedback = box.querySelector('[data-plan-feedback]');
  const data = box.querySelector('[data-plan-data]');
  const add = box.querySelector('[data-plan-add]');
  const prediction = box.querySelector('[data-plan-prediction]');
  const predictionResult = box.querySelector('[data-plan-prediction-result]');
  const results = Object.fromEntries([...box.querySelectorAll('[data-plan-result]')].map(item => [item.dataset.planResult, item]));

  function render() {
    let displacement = 0;
    let distance = 0;
    let yaw = 0;
    let valid = true;
    const steps = [...rows.children].map((row, index) => {
      row.querySelector('legend').textContent = '动作 ' + (index + 1);
      row.querySelector('button').setAttribute('aria-label', '移除动作 ' + (index + 1));
      const input = name => row.querySelector('[name="' + name + '"]');
      const step = Object.fromEntries(fields.map(([name]) => [name, input(name).valueAsNumber]));
      const delta = row.querySelector('[data-plan-delta]');
      const move = step.vx * step.seconds;
      const heading = step.wz * step.seconds;
      if (!fields.every(([name]) => input(name).validity.valid) || !Number.isFinite(move) || !Number.isFinite(heading)) {
        valid = false;
        delta.textContent = '请填写有效的速度和非负时长。';
      } else {
        displacement += move;
        distance += Math.abs(move);
        yaw += heading;
        delta.textContent = '本段位移 ' + format(move) + ' m · 偏航 ' + format(heading) + ' rad';
      }
      return step;
    });

    if (!valid || ![displacement, distance, yaw].every(Number.isFinite)) {
      for (const cell of Object.values(results)) cell.textContent = '—';
      feedback.textContent = '补齐有效输入后计算整组结果。';
      data.textContent = '';
      return;
    }
    const last = steps.at(-1);
    results.displacement_m.textContent = format(displacement);
    results.distance_m.textContent = format(distance);
    results.yaw_rad.textContent = format(yaw);
    const stopped = last?.vx === 0 && last.wz === 0;
    results.ends_stopped.textContent = stopped ? '是' : '否';
    feedback.textContent = steps.length ? '净位移保留每段的正负，总路程把每段位移取绝对值再相加。'
      : '空计划的三个累计量为零，也没有末段停车指令。';
    if (last?.seconds === 0 && !stopped) feedback.textContent += '末段时长为 0，所以不增加位移或偏航。末段速度仍非零，停车状态为否。';
    data.textContent = JSON.stringify(steps, null, 2);
  }

  function setPreset(name) {
    predictionResult.textContent = '';
    rows.innerHTML = presets[name].map(markup).join('');
    for (const button of box.querySelectorAll('[data-plan-preset]')) {
      button.setAttribute('aria-pressed', String(button.dataset.planPreset === name));
    }
    render();
  }

  function clearPreset() {
    predictionResult.textContent = '';
    for (const button of box.querySelectorAll('[data-plan-preset]')) button.setAttribute('aria-pressed', 'false');
  }

  rows.addEventListener('input', () => { clearPreset(); render(); });
  prediction.addEventListener('change', () => { predictionResult.textContent = ''; });
  box.addEventListener('click', event => {
    if (event.target.closest('[data-plan-check]')) {
      if (!prediction.value) {
        predictionResult.textContent = '先选择一个预测。';
        return;
      }
      setPreset('roundTrip');
      predictionResult.textContent = (prediction.value === roundTripAnswer ? '预测正确。' : '请重新核对。') +
        '带符号的位移相加为 0 m，两段的路程各为 0.1 m，加起来是 0.2 m。';
      return;
    }
    const preset = event.target.closest('[data-plan-preset]');
    if (preset) setPreset(preset.dataset.planPreset);
    if (event.target.closest('[data-plan-add]')) {
      rows.insertAdjacentHTML('beforeend', markup([0, 0, 1]));
      clearPreset();
      render();
      rows.lastElementChild.querySelector('input').focus();
    }
    const remove = event.target.closest('[data-plan-remove]');
    if (remove) {
      const row = remove.closest('fieldset');
      const next = row.nextElementSibling ?? row.previousElementSibling;
      row.remove();
      clearPreset();
      render();
      (next?.querySelector('[data-plan-remove]') ?? add).focus();
    }
  });
  setPreset('normal');
}
export function pythonPlanCheck(lesson, esc) {
  if (!lesson.motionPlanPublicCases?.length) return '';
  return `<section class="learning-live foundations-experiment" data-python-plan-check><h3>用课包公开输入自测汇总函数</h3>
    <p>在编辑器实现 summarize_plan(steps)，运行后会核对返回的四项结果。公开练习使用与 1.0.6 课包相同的三组输入。通过后可把这份代码带入正式验收。</p>
    <details><summary>查看公开输入和预期结果</summary><dl>${lesson.motionPlanPublicCases.map(({label, steps, expected}) =>
      `<dt>${esc(label)}</dt><dd><pre><code>${esc(JSON.stringify({steps, expected}, null, 2))}</code></pre></dd>`).join('')}</dl>
      <p>steps 按顺序保存每段的前向速度（m/s）、偏航角速度（rad/s）和时长（s）。expected 中的三个数值分别为净位移、总路程和偏航。末段速度两项都为 0 时 ends_stopped 为 true；没有末段时为 false。</p></details>
    <form class="training-form" data-python-plan-check-form>
      <label class="field">summarize_plan.py<textarea class="training-code" name="source" data-code-language="python" rows="10" maxlength="8000" spellcheck="false" required></textarea></label>
      <div class="foundations-actions"><button type="submit" class="btn btn-primary">运行公开用例</button>
        <button type="reset" class="btn">恢复函数骨架</button><button type="button" class="btn" data-practice-use-source hidden>将通过自测的函数带入验收</button></div>
    </form>
    <div class="linux-practice-shell"><div class="linux-practice-location">隔离 Python 返回值检查</div>
      <pre data-python-plan-check-output role="log" aria-label="动作汇总公开用例结果" tabindex="0"></pre></div>
  </section>`;
}

export function bindPythonPlanCheck(root, api, starter, useSource) {
  bindCodePracticeCheck(root.querySelector('[data-python-plan-check-form]'), {
    output: root.querySelector('[data-python-plan-check-output]'), starter,
    readyText:'等待运行 summarize_plan.py', runningText:'正在隔离环境测试课包公开用例…', useSource,
    check: source => api('/api/learn/python-practice', {method:'POST', body:{
      lessonId:root.dataset.lessonId, trackId:root.dataset.trackId, mode:'plan-public', source
    }})
  });
}
