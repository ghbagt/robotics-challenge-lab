import { simulateRosmanGait } from './rosman-gait-practice.js';
import { inspectTonyPiRows, previewTonyPiRows, tonyPiStarterTable } from './tonypi-action-practice.js';
import { simulateMiniPiMotion } from './minipi-motion-practice.js';
import { evaluateSixlegSupport, sixlegStarterObservation } from './sixleg-support-practice.js';

const check = (title, passed) => ({title, passed:Boolean(passed)});

function rosman(source) {
  const result = simulateRosmanGait(source);
  const [advance, turn] = result.movements ?? [];
  return {logs:result.logs, checks:[
    check('成功解析所有步态和动作组调用', !result.failed),
    check('第一段连续正向步幅 0.012 m，并显式停止', advance?.dx === 0.012 && advance.dy === 0 && advance.rotation === 0 &&
      advance.count === 0 && advance.stoppedBy === 'stop'),
    check('随后原地转 −6°、执行 3 步，全程无摆臂请求', result.movements?.length === 2 && turn.dx === 0 && turn.dy === 0 &&
      turn.rotation === -6 && turn.count === 3 && advance.arm === 0 && turn.arm === 0),
    check('两段都使用课堂步态向量 [600, 0.2, 0.04]', result.movements?.length === 2 &&
      result.movements.every(step => step.period === 600 && step.support === 0.2 && step.swing === 0.04)),
    check('关闭步态，最后回到 stand', !result.failed && !result.enabled && result.stance === 'stand')
  ]};
}

const initialTonyPi = inspectTonyPiRows(tonyPiStarterTable);
function tonyPi(source) {
  const rows = inspectTonyPiRows(source);
  const {lines, valid, elapsed} = previewTonyPiRows(rows);
  const onlyRequestedChanges = rows.length === initialTonyPi.length && rows.every((row, index) => row.every((value, column) =>
    value === (index === 1 && column === 1 ? 240 : index === 1 && column === 3 ? 507 : initialTonyPi[index][column])));
  return {logs:lines, checks:[
    check('每帧的序号、时长、18 路刻度及首末姿态通过核对', valid),
    check('只把第 2 帧 Time 改为 240 ms、Servo2 改为 507', onlyRequestedChanges),
    check('三帧总时长为 940 ms', elapsed === 940)
  ]};
}

function miniPi(source, conclusion) {
  const normal = simulateMiniPiMotion(source, 'normal');
  const interrupted = simulateMiniPiMotion(source, 'lost');
  const expected = [[0.04, 0, 0.5], [0, 0.12, 0.6]];
  const matches = normal.segments.length === expected.length && normal.segments.every((row, index) =>
    row.every((value, column) => value === expected[index][column]));
  const frames = normal.frames.map(frame => `t=${frame.time.toFixed(2)} s · ${frame.phase === 'stop' ? '收尾零速' : '动作帧'} · linear.x=${frame.vx} · angular.z=${frame.wz}`);
  return {logs:['正常连接', ...normal.logs, ...frames, '', '订阅端断开', ...interrupted.logs], checks:[
    check('按顺序直行 0.5 s，再原地左转 0.6 s', matches),
    check('正常连接实际收到两段内容与 10 条收尾零速帧', normal.mode === 'lesson' && normal.stopReceived === 10 &&
      normal.frames.some(frame => frame.vx === 0.04) && normal.frames.some(frame => frame.wz === 0.12)),
    check('从断开日志判断零速送达证据', interrupted.didStopEarly && interrupted.stopReceived === 0 && conclusion === 'not-confirmed')
  ]};
}

const definitions = {
  'rosman-actions':{language:'python', maxLength:3400, evaluate:rosman,
    starter:'walking_param = gait_manager.get_gait_param()\n',
    task:'使用 [600, 0.2, 0.04] 与零摆臂。先请求正向 0.012 m 步幅连续走，显式停止，随后原地转 −6° 执行 3 步，关闭步态并回到 stand。'},
  'tonypi-actions':{language:'json', maxLength:8000, evaluate:tonyPi, starter:tonyPiStarterTable,
    task:'只修改第 2 帧，把 Time 改为 240 ms、Servo2 改为 507。保持其它位置和结束姿态。先核对时间与通道，再提交。'},
  'sixleg-walk':{language:'json', label:'支撑观测 JSON', maxLength:8000, evaluate:evaluateSixlegSupport, starter:sixlegStarterObservation,
    task:'只把第 1 帧的投影 x 改为 −51 mm，把第 3 帧 LM 标为 unknown。保留第 2 帧作为边界对照。分别从日志核对明确在外、误差带和遮挡后无法确认。'},
  'minipi-motion':{language:'python', maxLength:2400, evaluate:miniPi, starter:'run_plan([\n    \n], mode="lesson")',
    task:'写两段请求。先以 0.04 m/s 直行 0.5 s，再以 +0.12 rad/s 原地左转 0.6 s。预演会对照正常连接与订阅中断。读日志后选择结论。'}
};

export const hasDevicePractice = lessonId => Object.hasOwn(definitions, lessonId);
export const devicePracticeLimit = lessonId => definitions[lessonId].maxLength;
export const devicePracticeTask = lessonId => definitions[lessonId].task;
export const devicePracticeExtension = lessonId => definitions[lessonId].language === 'json' ? 'json' : 'py';

export function evaluateDevicePractice(lessonId, source, conclusion) {
  try { return definitions[lessonId].evaluate(source, conclusion); }
  catch (error) { return {logs:[error.message], checks:[check(error.message, false)]}; }
}

export function devicePracticeField(lessonId, esc) {
  if (!hasDevicePractice(lessonId)) return '';
  const {language, label, maxLength, starter, task} = definitions[lessonId];
  return `<fieldset class="training-worksheet" data-device-practice><legend>机型独立实操</legend>
    <p>${esc(task)}</p>
    <label class="field">${label || (language === 'json' ? '动作表 JSON' : 'Python 调用')}<textarea class="training-code" name="practicalSource" data-code-language="${language}" rows="7" maxlength="${maxLength}" spellcheck="false" required>${esc(starter)}</textarea></label>
    ${lessonId === 'minipi-motion' ? `<label class="field">订阅端断开后的零速记录能证明什么？<select name="practicalConclusion" required>
      <option value="">阅读日志后选择</option><option value="delivered">发布端尝试发送即可证明零速送达</option>
      <option value="not-confirmed">接收端零帧，当前记录无法确认已送达</option></select></label>` : ''}
    <button type="button" class="btn" data-device-preview>预演本次输入</button>
    <div class="linux-practice-shell"><div class="linux-practice-location">机型模拟输出</div><pre data-device-output role="log" tabindex="0" aria-label="实操日志">等待预演。</pre></div>
  </fieldset>`;
}

export function bindDevicePractice(form, lessonId) {
  const panel = form.querySelector('[data-device-practice]');
  if (!panel) return;
  const output = panel.querySelector('[data-device-output]');
  panel.querySelector('[data-device-preview]').addEventListener('click', () => {
    const result = evaluateDevicePractice(lessonId, form.elements.practicalSource.value, form.elements.practicalConclusion?.value);
    output.textContent = [...result.logs, '', ...result.checks.map(item => (item.passed ? '通过 · ' : '待核对 · ') + item.title)].join('\n');
  });
  panel.addEventListener('input', () => { output.textContent = '输入已修改，预演后更新日志。'; });
}
