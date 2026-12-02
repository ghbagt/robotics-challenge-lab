const footLabels = ['LF', 'LM', 'LR', 'RF', 'RM', 'RR'];
const feet = {LF:[-45,52], LM:[-56,0], LR:[-45,-52], RF:[45,52], RM:[56,0], RR:[45,-52]};
const leftTripod = {LF:'contact', LM:'swing', LR:'contact', RF:'swing', RM:'contact', RR:'swing'};
const rightTripod = {LF:'swing', LM:'contact', LR:'swing', RF:'contact', RM:'swing', RR:'contact'};
const allContacts = Object.fromEntries(footLabels.map(label => [label, 'contact']));
const sameSide = side => Object.fromEntries(footLabels.map(label => [label, label.startsWith(side) ? 'contact' : 'swing']));
const frame = (time_ms, x, contacts) => ({time_ms, projection_mm:[x,0], contacts});
const observation = (name, frames) => ({scope:'classroom_planar_support', case:name, feet_mm:feet, observation_error_mm:4, frames});

const examples = {
  baseline: observation('alternating_tripods', [frame(0, 0, leftTripod), frame(100, 0, allContacts), frame(200, 0, rightTripod), frame(300, 0, allContacts)]),
  sameSide: observation('same_side_tripod', [frame(0, 0, sameSide('L')), frame(100, 0, allContacts), frame(200, 0, sameSide('R')), frame(300, 0, allContacts)]),
  boundary: observation('boundary_uncertainty', [-43, -45, -47].map((x, index) => frame(index * 100, x, leftTripod))),
  occluded: observation('hidden_foot', [frame(0, 0, leftTripod), frame(100, 0, {...leftTripod, RM:'unknown'})])
};

const initialChallenge = observation('independent_support', [frame(0, -43, leftTripod), frame(120, -45, leftTripod), frame(240, 0, rightTripod)]);
const encode = value => JSON.stringify(value, null, 2);
export const sixlegStarterObservation = encode(initialChallenge);

const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const isPoint = value => Array.isArray(value) && value.length === 2 && value.every(part => integer(part, -10000, 10000));
const hasFootLabels = object => object && Object.keys(object).length === 6 && footLabels.every(label => Object.hasOwn(object, label));

function cross([ox, oy], [ax, ay], [bx, by]) {
  return (ax - ox) * (by - oy) - (ay - oy) * (bx - ox);
}

function convexHull(points) {
  const ordered = [...points].sort(([ax, ay], [bx, by]) => ax - bx || ay - by);
  if (ordered.length < 3) return ordered;
  function chain(path) {
    const vertices = [];
    for (const point of path) {
      while (vertices.length >= 2 && cross(vertices.at(-2), vertices.at(-1), point) <= 0) vertices.pop();
      vertices.push(point);
    }
    return vertices.slice(0, -1);
  }
  return [...chain(ordered), ...chain([...ordered].reverse())];
}

function segmentDistance([ax, ay], [bx, by], [x, y]) {
  const dx = bx - ax, dy = by - ay;
  const along = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
  const clipped = Math.min(1, Math.max(0, along));
  return Math.hypot(x - ax - clipped * dx, y - ay - clipped * dy);
}

function estimate(polygon, projection, uncertainty, unknown) {
  if (unknown.length) return {region:'undetermined', margin:null, evidence:'contact_hidden'};
  if (polygon.length < 3) return {region:'no_area', margin:null, evidence:'insufficient_support'};
  const edges = polygon.map((point, index) => [point, polygon[(index + 1) % polygon.length]]);
  const signs = edges.map(([first, second]) => cross(first, second, projection));
  const region = signs.some(value => value < 0) ? 'outside' : signs.includes(0) ? 'edge' : 'inside';
  const distance = Math.min(...edges.map(([first, second]) => segmentDistance(first, second, projection)));
  const margin = region === 'edge' ? 0 : Number((region === 'outside' ? -distance : distance).toFixed(6));
  return {region, margin, evidence:distance <= uncertainty ? 'within_observation_band' : `clear_${region}`};
}

export function inspectSixlegSupport(source) {
  let input;
  try { input = JSON.parse(source); }
  catch { throw new Error('JSON 无法解析。检查引号、逗号、方括号和花括号。'); }
  if (input?.scope !== 'classroom_planar_support') throw new Error('scope 须为 classroom_planar_support。');
  const {feet_mm:locations, observation_error_mm:uncertainty, frames} = input;
  if (!hasFootLabels(locations) || !footLabels.every(label => isPoint(locations[label])) ||
      new Set(footLabels.map(label => locations[label].join(','))).size !== 6) {
    throw new Error('feet_mm 须为六个脚标各给一个互不重合的整数坐标 [x, y]，每个分量在 ±10000 mm 内。');
  }
  if (!integer(uncertainty, 0, 100)) throw new Error('observation_error_mm 须为 0–100 的整数。');
  if (!Array.isArray(frames) || !frames.length || frames.length > 200) throw new Error('frames 须含 1–200 帧。');
  let previous = -1;
  const results = frames.map((item, index) => {
    const {time_ms:time, contacts, projection_mm:projection} = item ?? {};
    const location = `第 ${index + 1} 帧`;
    if (!integer(time, previous + 1, 3600000)) throw new Error(`${location}的 time_ms 须为递增的整数毫秒。`);
    if (!isPoint(projection)) throw new Error(`${location}的 projection_mm 须为两个整数坐标。`);
    if (!hasFootLabels(contacts) || !footLabels.every(label => ['contact', 'swing', 'unknown'].includes(contacts[label]))) {
      throw new Error(`${location}需给出六脚状态。可选值为 contact、swing、unknown。`);
    }
    previous = time;
    const stance = footLabels.filter(label => contacts[label] === 'contact');
    const unknown = footLabels.filter(label => contacts[label] === 'unknown');
    const polygon = convexHull(stance.map(label => locations[label]));
    return {time, projection, stance, unknown, polygon, ...estimate(polygon, projection, uncertainty, unknown)};
  });
  const logs = [`平面支撑几何复算 · 观测误差 ${uncertainty} mm`];
  for (const result of results) {
    const {time, projection, stance, unknown, polygon, region, margin, evidence} = result;
    const distance = margin === null ? '无可确认距离' : `${margin > 0 ? '+' : ''}${margin} mm`;
    logs.push(`${time} ms · 接触 ${stance.join('、') || '无'} · 未知 ${unknown.join('、') || '无'} · 投影 (${projection.join(', ')})`,
      `边界 ${polygon.map(point => '(' + point.join(', ') + ')').join(' → ') || '无'} · ${region} · ${distance} · ${evidence}`);
  }
  logs.push('现场结论需由指导人员结合真实观测确认。');
  return {input, results, logs};
}

export function evaluateSixlegSupport(source) {
  const {input, results, logs} = inspectSixlegSupport(source);
  const expected = [frame(0, -51, leftTripod), frame(120, -45, leftTripod), frame(240, 0, {...rightTripod, LM:'unknown'})];
  const same = (point, reference) => point.every((coordinate, index) => coordinate === reference[index]);
  const check = (title, passed) => ({title, passed:Boolean(passed)});
  return {logs, checks:[
    check('保留原有脚点、4 mm 误差和三帧时间，只改指定投影及接触状态',
      input.case === initialChallenge.case && input.observation_error_mm === 4 && footLabels.every(label => same(input.feet_mm[label], feet[label])) &&
      input.frames.length === expected.length && input.frames.every((item, index) => {
        const reference = expected[index];
        return item.time_ms === reference.time_ms && same(item.projection_mm, reference.projection_mm) &&
          footLabels.every(label => item.contacts[label] === reference.contacts[label]);
      })),
    check('第 1 帧在区域外，距边 −6 mm，超过观测误差', results[0]?.evidence === 'clear_outside' && results[0].margin === -6),
    check('第 2 帧落在边上，仍处于误差带', results[1]?.region === 'edge' && results[1].evidence === 'within_observation_band'),
    check('第 3 帧记录 LM 遮挡，距离保持未知', results[2]?.unknown.includes('LM') && results[2].margin === null)
  ]};
}

export function sixlegSupportPractice() {
  return `<section class="learning-live" data-learning-demo="sixleg-support"><h3>编辑六足支撑观测，复算投影到边界的距离</h3>
    <p>脚标 L/R 是左/右，F/M/R 是前/中/后。这里 x 左负右正，y 前正后负。先预测四帧里哪两帧的投影到边界更远，再运行并比较距离。</p>
    <form class="training-form" data-sixleg-form>
      <label class="field">观测样例<select data-sixleg-example><option value="baseline">交替三脚和六脚</option><option value="sameSide">同侧三脚反例</option><option value="boundary">边界内外</option><option value="occluded">一脚被遮挡</option></select></label>
      <label class="field">支撑观测 JSON<textarea class="training-code" name="source" data-code-language="json" rows="13" maxlength="16000" spellcheck="false" required>${encode(examples.baseline)}</textarea></label>
      <div class="foundations-actions"><button type="submit" class="btn btn-primary">复算支撑观测</button><button type="button" class="btn" data-sixleg-reset>恢复选中样例</button></div>
    </form>
    <div class="linux-practice-shell"><div class="linux-practice-location">平面几何计算 · 毫米</div><pre tabindex="0" role="log" aria-label="支撑几何输出" data-sixleg-output>等待运行。</pre></div>
    <p>先对照「同侧三脚反例」的 0 ms 和 200 ms，核对三脚数量相同、支撑面积却转移到机身一侧的现象。选「边界内外」，只把第一帧的 x 从 −43 改为 −55，复算之前预测距离的正负。选「一脚被遮挡」，把第二帧的 RM 从 unknown 试改为 swing。若确认仅两脚接触，脚点围不出面积。故意把状态写成 swng，再根据报错定位并修复。</p></section>`;
}

export function bindSixlegSupportPractice(root) {
  const form = root.querySelector('[data-sixleg-form]');
  const selection = form.querySelector('[data-sixleg-example]');
  const editor = form.elements.source;
  const output = root.querySelector('[data-sixleg-output]');
  function loadExample() {
    editor.value = encode(examples[selection.value]);
    output.textContent = '样例已载入。先看输入，再复算支撑观测。';
  }
  selection.addEventListener('change', loadExample);
  form.querySelector('[data-sixleg-reset]').addEventListener('click', loadExample);
  editor.addEventListener('input', () => { output.textContent = '输入已修改，复算后更新。'; });
  form.addEventListener('submit', event => {
    event.preventDefault();
    try { output.textContent = [...inspectSixlegSupport(editor.value).logs, '退出码 0'].join('\n'); }
    catch (error) { output.textContent = `${error.message}\n退出码 2`; }
  });
}
