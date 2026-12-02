import { bindScrimmagePractice, scrimmagePractice } from './scrimmage-practice.js';
import { bindRos1Practice, ros1Practice } from './ros1-practice.js';
import { bindLinuxTerminal, linuxTerminal } from './linux-practice.js';
import { bindMotionPlanPractice, motionPlanPractice } from './python-plan-practice.js';
import { bindFirstProgramPractice, firstProgramPractice } from './first-program-practice.js';
import { bindSafetyPractice, safetyPractice } from './safety-practice.js';
import { bindEvidencePractice, evidencePractice } from './evidence-practice.js';
import { bindGitPractice, gitPractice } from './git-practice.js';
import { bindRobotControlPractice, robotControlPractice } from './robot-control-practice.js';
import { bindVisionPractice, visionPractice } from './vision-practice.js';
import { bindRosmanGaitPractice, rosmanGaitPractice } from './rosman-gait-practice.js';
import { bindTonyPiActionPractice, tonyPiActionPractice } from './tonypi-action-practice.js';
import { bindMiniPiMotionPractice, miniPiMotionPractice } from './minipi-motion-practice.js';
import { bindSixlegSupportPractice, sixlegSupportPractice } from './sixleg-support-practice.js';

const motionLessons = new Set(['python-function', 'rookie-python-travel', 'minipi-motion']);
const travelExamples = [[0.05, 0.8], [-0.05, 0.8], [-0.05, 0]];
const swatches = [
  { label: '红球暗边', h: 176, s: 70, v: 78 },
  { label: '红球亮面', h: 3, s: 87, v: 93 },
  { label: '红球反光', h: 6, s: 22, v: 98 },
  { label: '草地', h: 64, s: 75, v: 68 },
  { label: '白场线', h: 38, s: 3, v: 98 },
  { label: '蓝色路标', h: 111, s: 73, v: 91 }
];

function slider(label, key, value, min, max, step = 1) {
  return `<label class="learning-range"><span>${label} <output data-number="${key}">${value}</output></span>
    <input type="range" name="${key}" value="${value}" min="${min}" max="${max}" step="${step}"></label>`;
}

export function lessonInteractive(id) {
  if (id === 'ssh') return '';
  if (id === 'rookie-first') return firstProgramPractice();
  if (id === 'safety') return safetyPractice();
  if (id === 'rosman-actions') return rosmanGaitPractice();
  if (id === 'tonypi-actions') return tonyPiActionPractice();
  if (id === 'sixleg-walk') return sixlegSupportPractice();
  const evidence = evidencePractice(id);
  if (evidence) return evidence;
  if (id === 'git') return gitPractice();
  if (id === 'rookie-message' || id === 'rookie-decision') return robotControlPractice(id);
  if (id === 'vision-line' || id === 'vision-yolo') return visionPractice(id);
  if (id === 'rookie-scrimmage') return scrimmagePractice();
  if (id === 'ros') return ros1Practice();
  if (id === 'linux') return linuxTerminal();
  if (id === 'python') return motionPlanPractice();
  if (id === 'vision-hsv') return `<section class="learning-live" data-learning-demo="hsv"><div><h3>HSV 阈值实验</h3>
      <p>拖动阈值，观察六个示意像素。OpenCV 色相为 0–179，左端大于右端时跨过 0。每张卡标出它在 3 × 2 小图里的 (x,y)。</p></div>
    <div class="learning-live-inputs">${slider('起始 H', 'start', 170, 0, 179)}${slider('结束 H', 'end', 10, 0, 179)}${slider('最低 S（%）', 's', 46, 0, 100)}${slider('最低 V（%）', 'v', 45, 0, 100)}</div>
    <label>在初始阈值下，只保留低 H 窗 [0,10] 会漏掉什么？
      <select data-hsv-prediction>
        <option value="">选择你的预测</option><option value="high">暗边 H=176</option>
        <option value="low">亮面 H=3</option><option value="none">两者都不会漏</option>
      </select>
    </label>
    <button type="button" class="btn btn-secondary" data-hsv-confirm>验证预测</button>
    <label class="training-checkbox"><input type="checkbox" data-hsv-low-only> 只保留低 H 窗 [0, 结束 H]</label>
    <p data-hsv-feedback role="status"></p>
    <div class="learning-swatches" data-demo-swatches></div><p data-demo-result role="status"></p>
    <button type="button" class="btn btn-secondary" data-demo-reset>恢复初始阈值</button></section>`;
  if (motionLessons.has(id)) return `<section class="learning-live" data-learning-demo="motion"><div><h3>速度与位移计算器</h3>
      <p>本练习计算理想直线位移。负速度表示与正方向相反。用于实机前的量纲检查。</p></div>
    <div class="learning-live-inputs">${slider('速度（m/s）', 'speed', 0.05, -0.3, 0.3, 0.01)}${slider('持续时间（s）', 'duration', 0.8, 0, 4, 0.1)}</div>
    ${id !== 'minipi-motion' ? `<div class="learning-live-inputs">
      <label>先手算一组输入<select data-travel-example>
        <option value="0">+0.05 m/s，0.8 s</option><option value="1">-0.05 m/s，0.8 s</option>
        <option value="2">-0.05 m/s，0 s</option></select></label>
      <label>预测终点<select data-travel-guess><option value="">先选择</option>
        <option value="positive">在正方向一侧</option><option value="negative">在负方向一侧</option>
        <option value="zero">仍在起点</option></select></label>
    </div>
    <button type="button" class="btn btn-secondary" data-travel-run>用这组输入校验预测</button>
    <p data-travel-feedback role="status"></p>` : ''}
    ${id === 'rookie-python-travel' ? `<figure class="learning-travel-axis" data-travel-axis>
      <div class="learning-travel-track" aria-hidden="true"><span></span></div>
      <figcaption><span>负方向</span><span>起点 0 m</span><span>正方向</span></figcaption>
    </figure>
    <p>向后运动时，位移带负号。返回绝对值会把终点错放在起点另一侧。</p>` : ''}
    ${id === 'python-function' ? `<fieldset class="training-choices"><legend>找出参数与调用者用到的返回表达式</legend>
      <pre><code>def travel(speed, time):
    return speed * time
result = travel(-0.05, 0.8)</code></pre>
      <div class="learning-live-inputs">
        <button type="button" class="btn btn-secondary" data-function-part="parameters">speed, time</button>
        <button type="button" class="btn btn-secondary" data-function-part="returned">return speed * time</button>
        <button type="button" class="btn btn-secondary" data-function-part="called">travel(-0.05, 0.8)</button>
      </div>
      <p role="status" data-function-feedback>点选一段代码，查看它承担的任务。</p>
    </fieldset>
    <details><summary>并排对照 print 和 return</summary>
      <div class="learning-live-inputs">
        <pre><code>def travel(speed, time):
    print(speed * time)</code></pre>
        <pre><code>def travel(speed, time):
    return speed * time</code></pre>
      </div>
      <p>用同一组速度和时间调用两次，左边在终端显示乘积且调用者得到 None，右边把数字交给调用者。</p>
    </details>
    <label>函数体 <select data-motion-implementation>
      <option value="numeric">return speed * time</option><option value="printed">print(speed * time)</option>
      <option value="string">return f"{speed * time} m"</option><option value="magnitude">return abs(speed * time)</option>
    </select></label><p>先把速度改成负数，再判断调用者会拿到数值、字符串还是 None。</p>` : ''}
    <output class="learning-motion-result" data-demo-result aria-live="polite"></output>
    <button type="button" class="btn btn-secondary" data-demo-reset>恢复初始输入</button></section>` +
    (id === 'minipi-motion' ? miniPiMotionPractice() : '');
  return '';
}

function hsvRgb(h, s, v) {
  const chroma = v * s / 10000;
  const hue = h / 30;
  const x = chroma * (1 - Math.abs(hue % 2 - 1));
  const m = v / 100 - chroma;
  const choices = [[chroma,x,0],[x,chroma,0],[0,chroma,x],[0,x,chroma],[x,0,chroma],[chroma,0,x]];
  const rgb = choices[Math.floor(hue)].map(value => Math.round((value + m) * 255));
  return `rgb(${rgb.join(', ')})`;
}

export function bindLessonInteractive(root, ctx) {
  bindMiniPiMotionPractice(root);
  const box = root.querySelector('[data-learning-demo]');
  if (!box) return;
  if (box.dataset.learningDemo === 'first-program') return bindFirstProgramPractice(box);
  if (box.dataset.learningDemo === 'safety') return bindSafetyPractice(box);
  if (box.dataset.learningDemo === 'rosman-gait') return bindRosmanGaitPractice(box);
  if (box.dataset.learningDemo === 'tonypi-action') return bindTonyPiActionPractice(box);
  if (box.dataset.learningDemo === 'sixleg-support') return bindSixlegSupportPractice(box);
  if (box.dataset.learningDemo === 'connection') return bindEvidencePractice(box, ctx.user.id, ctx.api);
  if (box.dataset.learningDemo === 'git') return bindGitPractice(box);
  if (box.dataset.learningDemo === 'robot-control') return bindRobotControlPractice(box);
  if (box.dataset.learningDemo === 'vision') return bindVisionPractice(box);
  if (box.dataset.learningDemo === 'scrimmage') return void bindScrimmagePractice(box, ctx);
  if (box.dataset.learningDemo === 'ros') return bindRos1Practice(box);
  if (box.dataset.learningDemo === 'linux') return bindLinuxTerminal(box);
  if (box.dataset.learningDemo === 'python-plan') return bindMotionPlanPractice(box);
  const inputs = [...box.querySelectorAll('input[type="range"]')];
  const result = box.querySelector('[data-demo-result]');
  const swatchBox = box.querySelector('[data-demo-swatches]');
  const implementation = box.querySelector('[data-motion-implementation]');
  const travelExample = box.querySelector('[data-travel-example]');
  const travelGuess = box.querySelector('[data-travel-guess]');
  const travelFeedback = box.querySelector('[data-travel-feedback]');
  const travelAxis = box.querySelector('[data-travel-axis]');
  const functionFeedback = box.querySelector('[data-function-feedback]');
  const lowOnly = box.querySelector('[data-hsv-low-only]');
  const prediction = box.querySelector('[data-hsv-prediction]');
  const hsvFeedback = box.querySelector('[data-hsv-feedback]');
  if (swatchBox) {
    swatchBox.innerHTML = swatches.map(({ label, h, s, v }, index) =>
      `<div><span class="learning-swatch-color" style="background:${hsvRgb(h, s, v)}"></span>
        <strong>${label} (${index % 3},${Math.floor(index / 3)})</strong><small>H ${h} · S ${s}% · V ${v}%</small><span data-demo-mask></span></div>`
    ).join('');
  }
  function update() {
    const values = {};
    for (const input of inputs) {
      values[input.name] = input.valueAsNumber;
      box.querySelector('[data-number="' + input.name + '"]').textContent = input.value;
    }
    if (box.dataset.learningDemo === 'motion') {
      const distance = values.speed * values.duration;
      const calculation = `${values.speed.toFixed(2)} m/s × ${values.duration.toFixed(1)} s = ${distance.toFixed(3)} m`;
      const returned = {
        numeric: `调用者收到数字 ${distance.toFixed(6)}。`,
        printed: `终端打印 ${distance.toFixed(6)}。调用者收到 None。`,
        string: `调用者收到字符串 "${distance.toFixed(6)} m"。数字验收要求返回数值。`,
        magnitude: `调用者收到数字 ${Math.abs(distance).toFixed(6)}。取绝对值会丢掉反向位移的负号。`
      };
      const position = distance === 0 ? '仍在起点' : distance < 0 ? '在起点负方向一侧' : '在起点正方向一侧';
      result.textContent = calculation + (implementation ? '。' + returned[implementation.value] : '。终点' + position + '。');
      if (travelAxis) travelAxis.style.setProperty('--travel-position', (50 + 46 * distance / 1.2) + '%');
      return;
    }
    let selected = 0;
    let xSum = 0;
    let ySum = 0;
    const { end, s: minS, v: minV } = values;
    const start = lowOnly.checked ? 0 : values.start;
    swatches.forEach(({ h, s, v }, index) => {
      const hueOk = start <= end ? h >= start && h <= end : h >= start || h <= end;
      const matched = hueOk && s >= minS && v >= minV;
      const marker = swatchBox.children[index].querySelector('[data-demo-mask]');
      marker.textContent = matched ? '掩膜 255 · 保留' : '掩膜 0 · 排除';
      marker.classList.toggle('learning-swatch-selected', matched);
      if (matched) {
        selected++;
        xSum += index % 3;
        ySum += Math.floor(index / 3);
      }
    });
    const center = selected ? `(${(xSum / selected).toFixed(4)}, ${(ySum / selected).toFixed(4)})` : '(null, null)';
    result.textContent = `把六个样例按行优先排为 3 × 2。当前保留 ${selected} 个像素，质心 ${center}。`;
  }
  box.addEventListener('input', update);
  box.querySelector('[data-travel-run]')?.addEventListener('click', () => {
    if (!travelGuess.value) {
      travelFeedback.textContent = '先预测终点，再运行这组输入。';
      return;
    }
    const [speed, duration] = travelExamples[Number(travelExample.value)];
    inputs[0].value = speed;
    inputs[1].value = duration;
    const distance = speed * duration;
    const side = distance === 0 ? 'zero' : distance < 0 ? 'negative' : 'positive';
    update();
    travelFeedback.textContent = (travelGuess.value === side ? '预测正确。' : '请重新核对。') +
      (duration === 0 ? '没有经过时间，位移是 0 m。' : '时间保持为正，速度符号决定乘积及终点方向。');
  });
  box.querySelector('[data-travel-example]')?.addEventListener('change', () => { travelFeedback.textContent = ''; });
  if (functionFeedback) box.addEventListener('click', event => {
    const part = event.target.closest('[data-function-part]')?.dataset.functionPart;
    if (!part) return;
    functionFeedback.textContent = {
      parameters: 'speed 和 time 是定义里的形参。调用时传入两个实参，按顺序对应。',
      returned: 'return 后的表达式是返回值。调用者可以把它赋给 result。',
      called: '这是函数调用。这里把 -0.05 和 0.8 传给函数。'
    }[part];
  });
  box.querySelector('[data-hsv-confirm]')?.addEventListener('click', () => {
    if (!prediction.value) {
      hsvFeedback.textContent = '先选择一个预测，再检查掩膜。';
      return;
    }
    for (const input of inputs) input.value = input.defaultValue;
    lowOnly.checked = true;
    update();
    hsvFeedback.textContent = (prediction.value === 'high' ? '预测正确。' : '请重新核对。') +
      '低 H 窗仍能选到 H=3 的亮面，但 H=176 的暗边落在关闭的高窗。再把 V 下限提高到 100，掩膜会变空。';
  });
  box.querySelector('[data-demo-reset]')?.addEventListener('click', () => {
    for (const input of inputs) input.value = input.defaultValue;
    if (implementation) implementation.selectedIndex = 0;
    if (travelExample) {
      travelExample.selectedIndex = travelGuess.selectedIndex = 0;
      travelFeedback.textContent = '';
    }
    if (functionFeedback) functionFeedback.textContent = '点选一段代码，查看它承担的任务。';
    if (lowOnly) {
      lowOnly.checked = false;
      prediction.selectedIndex = 0;
      hsvFeedback.textContent = '';
    }
    update();
  });
  update();
}
