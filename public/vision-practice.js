const boxes = [
  { id: 'A', kind: '球', confidence: 0.92, rect: [18, 18, 58, 58] },
  { id: 'B', kind: '球', confidence: 0.82, rect: [22, 22, 62, 62] },
  { id: 'C', kind: '路标', confidence: 0.82, rect: [22, 22, 62, 62] },
  { id: 'D', kind: '球', confidence: 0.60, rect: [68, 58, 92, 86] }
];

function iou([ax, ay, ar, ab], [bx, by, br, bb]) {
  const width = Math.max(0, Math.min(ar, br) - Math.max(ax, bx));
  const height = Math.max(0, Math.min(ab, bb) - Math.max(ay, by));
  const overlap = width * height;
  return overlap / ((ar - ax) * (ab - ay) + (br - bx) * (bb - by) - overlap);
}

export function visionPractice(id) {
  const line = id === 'vision-line';
  return `<section class="learning-live" data-learning-demo="vision" data-vision-lesson="${id}">
    <h3>${line ? '缩放选区，查看白线证据' : '逐个跟踪检测框淘汰原因'}</h3>
    <p>${line ? '左上角是 (0,0)，x 向右，y 向下。拖动滑块改黄色选区或亮度下限，观察白色入选点。'
      : '先预测同分的 B 和 C 会怎样处理。改变一个阈值，逐个比较被保留或移除的原因。'}</p>
    <form>
      <div class="learning-live-inputs">${line
        ? `<label>教学样图 <select name="scene">
            <option value="reflection">暗反光出现在画面下方</option>
            <option value="double">两条亮度相同的白线</option>
            <option value="dim">单条偏暗的白线</option>
          </select></label>
          <label>选区下边界（y） <input type="range" name="bottom" min="10" max="100" value="61"></label>
          <label>选区右边界（x） <input type="range" name="right" min="10" max="100" value="100"></label>
          <label>亮度下限（0–255） <input type="range" name="brightness" min="0" max="255" value="180"></label>
          <label class="training-checkbox"><input type="checkbox" name="blocked"> 遮挡主线中段</label>`
        : `<label>置信度下限 <input type="range" name="score" min="0" max="1" value=".60" step=".01"></label>
          <label>同类 IoU 阈值 <input type="range" name="overlap" min="0" max="1" value=".50" step=".01"></label>`}</div>
      <button type="reset" class="btn btn-secondary">恢复初始参数</button>
    </form>
    <canvas data-vision-canvas width="300" height="${line ? 300 : 224}" style="display:block;max-width:100%;height:auto;margin-block:12px" aria-hidden="true"></canvas>
    <pre class="training-code" data-vision-result role="status"></pre>
    ${line ? `<div data-line-questions>
      <p>换成两条等亮白线或一条偏暗白线，只改一个参数。你会先改哪一项？</p>
      <div class="learning-live-inputs">
        <button type="button" class="btn btn-secondary" data-line-check="roi">先改变选区</button>
        <button type="button" class="btn btn-secondary" data-line-check="threshold">先改变亮度下限</button>
      </div>
      <p>把选区缩到最上方，得到 0 个点。怎样记录方向？</p>
      <div class="learning-live-inputs">
        <button type="button" class="btn btn-secondary" data-line-check="missing">方向缺失</button>
        <button type="button" class="btn btn-secondary" data-line-check="zero">正常的 0°</button>
      </div>
      <p data-line-feedback role="status"></p>
    </div>` : ''}
  </section>`;
}

function lineExperiment(form, canvas, drawing) {
  const bottom = Number(form.elements.bottom.value);
  const right = Number(form.elements.right.value);
  const brightness = Number(form.elements.brightness.value);
  const scene = form.elements.scene.value;
  const blocked = form.elements.blocked.checked;
  const rows = Array.from({ length: 13 }, (_, i) => 12 + 6 * i);
  const main = rows.filter(y => !blocked || y < 28 || y > 67).map(y => [39 + 0.12 * y, y, scene === 'dim' ? 150 : 240]);
  const extra = scene === 'dim' ? [] : rows.filter(y => scene === 'double' || y > 64)
    .map(y => [70 - 0.04 * y, y, scene === 'double' ? 240 : 207]);
  const points = [...main, ...extra];
  const included = ([x, y, intensity]) => x <= right && y <= bottom && intensity >= brightness;
  const selected = points.filter(included);
  const support = new Set(selected.map(([, y]) => y)).size;
  const width = canvas.width / 100;
  const height = canvas.height / 100;
  drawing.fillStyle = '#305544';
  drawing.fillRect(0, 0, canvas.width, canvas.height);
  drawing.strokeStyle = '#ffdb65';
  drawing.strokeRect(1, 1, Math.min(canvas.width - 2, right * width - 1), Math.min(canvas.height - 2, bottom * height - 1));
  drawing.fillStyle = '#fff';
  drawing.font = '12px sans-serif';
  drawing.fillText('(0,0)  x →', 6, 14);
  drawing.fillText('y ↓', 6, 29);
  for (const point of points) {
    const [x, y, intensity] = point;
    drawing.fillStyle = included(point) ? '#ffffff' : `rgb(${intensity - 70}, ${intensity - 70}, ${intensity - 70})`;
    drawing.beginPath();
    drawing.arc(x * width, y * height, 3, 0, Math.PI * 2);
    drawing.fill();
  }
  const caption = `x ≤ ${right}，y ≤ ${bottom}，亮度 ≥ ${brightness}\n${selected.length} 个点 · ${support} 个支撑行\n`;
  if (support < 5) return caption + '无有效结果。示意算法至少需要 5 个支撑行。';
  const mean = axis => selected.reduce((sum, point) => sum + point[axis], 0) / selected.length;
  const [mx, my] = [mean(0), mean(1)];
  const slope = selected.reduce((sum, [x, y]) => sum + (x - mx) * (y - my), 0) /
    selected.reduce((sum, [, y]) => sum + (y - my) ** 2, 0);
  const rms = Math.sqrt(selected.reduce((sum, [x, y]) => sum + (x - mx - slope * (y - my)) ** 2, 0) / selected.length);
  if (rms > 5) return caption + `残差 ${rms.toFixed(2)} px。示意算法拒绝报告方向，检查是否混入另一条线或反光。`;
  const start = selected[0][1];
  drawing.strokeStyle = '#4ce5ff';
  drawing.beginPath();
  drawing.moveTo((mx + slope * (start - my)) * width, start * height);
  drawing.lineTo((mx + slope * (bottom - my)) * width, bottom * height);
  drawing.stroke();
  const length = Math.hypot(slope, 1);
  return caption + `方向 (dx, dy) = (${(slope / length).toFixed(2)}, ${(1 / length).toFixed(2)})\n均方根残差 ${rms.toFixed(2)} px。`;
}

function detectionExperiment(form, canvas, drawing) {
  const score = Number(form.elements.score.value);
  const threshold = Number(form.elements.overlap.value);
  const kept = [];
  const notes = [`confidence ≥ ${score.toFixed(2)} · 同类 IoU > ${threshold.toFixed(2)} 时抑制`];
  const width = canvas.width / 100;
  const height = canvas.height / 100;
  drawing.fillStyle = '#305544';
  drawing.fillRect(0, 0, canvas.width, canvas.height);
  drawing.font = 'bold 14px sans-serif';
  for (const box of boxes) {
    const suppressor = kept.find(other => other.kind === box.kind && iou(other.rect, box.rect) > threshold);
    const low = box.confidence < score;
    const retain = !low && !suppressor;
    if (retain) kept.push(box);
    const [x, y, right, bottom] = box.rect;
    drawing.lineWidth = box.id === 'C' ? 3 : 2;
    drawing.strokeStyle = retain ? (box.kind === '球' ? '#ffdc6d' : '#8af2ff') : '#adbdbe';
    drawing.setLineDash(retain ? [] : [4, 4]);
    drawing.strokeRect(x * width, y * height, (right - x) * width, (bottom - y) * height);
    drawing.fillStyle = drawing.strokeStyle;
    drawing.fillText(box.id, x * width + (box.id === 'C' ? 18 : 2), y * height + 15);
    notes.push(`${box.id} · ${box.kind} · ${box.confidence.toFixed(2)}：${low ? '置信度不足'
      : suppressor ? `与同类 ${suppressor.id} 的 IoU 为 ${iou(suppressor.rect, box.rect).toFixed(4)}，被抑制` : '保留'}`);
  }
  notes.push('输出顺序：' + (kept.map(box => box.id).join(' → ') || '空'));
  return notes.join('\n');
}

export function bindVisionPractice(box) {
  const canvas = box.querySelector('canvas');
  const drawing = canvas.getContext('2d');
  const form = box.querySelector('form');
  const output = box.querySelector('[data-vision-result]');
  const experiment = box.dataset.visionLesson === 'vision-line' ? lineExperiment : detectionExperiment;
  const feedback = box.querySelector('[data-line-feedback]');
  const render = () => {
    output.textContent = experiment(form, canvas, drawing);
    if (feedback) feedback.textContent = '';
  };
  box.querySelector('[data-line-questions]')?.addEventListener('click', event => {
    const choice = event.target.closest('[data-line-check]')?.dataset.lineCheck;
    if (!choice) return;
    const scene = form.elements.scene.value;
    if (choice === 'missing' || choice === 'zero') {
      feedback.textContent = (choice === 'missing' ? '判断正确。' : '请重新判断。') + '0 个点没有方向证据，应记录缺失。0° 是有足够支撑时的一种方向。';
      return;
    }
    const preferred = scene === 'dim' ? 'threshold' : scene === 'double' ? 'roi' : choice;
    const hint = scene === 'dim' ? '单条线的亮度为 150。降低亮度下限可恢复选点，扩大选区仍选不到。'
      : scene === 'double' ? '两条线同为 240，阈值无法分开。把右边界缩到 x=55，保留左线。'
        : '将亮度下限提高到 208，或保持阈值并把下边界收回到反光之前。每次只试一项。';
    feedback.textContent = (choice === preferred ? '判断正确。' : '请重新判断。') + hint;
  });
  form.addEventListener('input', render);
  form.addEventListener('reset', () => queueMicrotask(render));
  form.addEventListener('submit', event => event.preventDefault());
  render();
}
