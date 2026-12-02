const source = [
  'walking_param = gait_manager.get_gait_param()',
  'walking_param["step_height"] = 0.02',
  'gait_manager.set_step([600, 0.2, 0.04], 0.015, 0, 0, walking_param, arm_swap=0, step_num=4)',
  'gait_manager.disable()',
  'motion_manager.run_action("stand")'
].join('\n');
const fields = ['body_height', 'step_height', 'pelvis_offset', 'hip_pitch_offset', 'z_swap_amplitude'];
const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const number = value => numeric.test(value) && Number.isFinite(Number(value)) ? Number(value) : NaN;

function stepsFrom(statement, gaitParams) {
  const call = /^gait_manager\.set_step\(\s*\[([^\]]+)\]\s*,\s*([\s\S]+)\)$/.exec(statement);
  if (!call) throw Error('第一个参数应为 [周期毫秒, 双脚支撑比例, 横向摆动幅值]。');
  const [period, support, swing, ...extra] = call[1].replace(/,\s*$/, '').split(',').map(part => number(part.trim()));
  if (!(period > 0) || !(support >= 0 && support <= 1) || !(swing >= 0) || extra.length) {
    throw Error('检查步态向量：周期须为正数，双脚支撑比例须在 0 到 1，摆动幅值须为非负数。');
  }
  const [x, y, angle, params, ...options] = call[2].replace(/,\s*$/, '').split(',').map(part => part.trim());
  const [dx, dy, rotation] = [x, y, angle].map(number);
  if (![dx, dy, rotation].every(Number.isFinite)) throw Error('x、y 和转角应为数字，单位分别是 m、m 和 °。');
  if (params !== 'walking_param' || !gaitParams) throw Error('先用 walking_param = gait_manager.get_gait_param() 读取参数。');
  let arm, count;
  for (const [index, option] of options.entries()) {
    const named = /^(arm_swap|step_num)\s*=\s*(.+)$/.exec(option);
    const field = named?.[1] || ['arm_swap', 'step_num'][index];
    const value = number(named?.[2] || option);
    if (field === 'arm_swap' && arm === undefined) arm = value;
    else if (field === 'step_num' && count === undefined) count = value;
    else throw Error('检查 arm_swap 和 step_num，两个参数各填写一次。');
  }
  if (!Number.isFinite(arm) || arm < 0) throw Error('练习需填写非负的 arm_swap（°）。');
  if (!Number.isInteger(count) || count < 0 || count > 20) throw Error('练习需填写 0–20 的整数 step_num，0 为连续演练。');
  return {period, support, swing, dx, dy, rotation, arm, count};
}

export function simulateRosmanGait(program) {
  const logs = [];
  const movements = [];
  let gaitParams, pending, stance;
  let enabled = false;
  let continuous = false;
  let interrupted = false;
  let statement = '';
  let nesting = 0;
  let start = 0;
  const process = command => {
    if (/^walking_param\s*=\s*gait_manager\.get_gait_param\(\)$/.test(command)) {
      gaitParams = {};
      logs.push('已读取本次步态参数，后续修改记入请求。');
      return;
    }
    const parameter = /^walking_param\[(["'])(\w+)\1\]\s*=\s*(.+)$/.exec(command);
    if (parameter) {
      if (!gaitParams || !fields.includes(parameter[2]) || !Number.isFinite(number(parameter[3]))) {
        throw Error('请先读取 walking_param，再修改该课支持的数字字段。');
      }
      gaitParams[parameter[2]] = number(parameter[3]);
      logs.push(parameter[2] + ' = ' + gaitParams[parameter[2]]);
      return;
    }
    if (command.startsWith('gait_manager.set_step(')) {
      if (continuous) throw Error('连续步态仍在运行。先用 stop() 结束这一段。');
      const step = stepsFrom(command, gaitParams);
      pending = step;
      movements.push({...step, stoppedBy:null});
      enabled = true;
      continuous = step.count === 0;
      interrupted = false;
      stance = null;
      logs.push('步态请求：周期 ' + step.period + ' ms，双脚支撑比例 ' + step.support + '，横摆 ' + step.swing + ' m。',
        'x=' + step.dx + ' m，y=' + step.dy + ' m，转角=' + step.rotation + '°，摆臂=' + step.arm + '°。');
      const overrides = Object.entries(gaitParams).map(([field, value]) => field + '=' + value);
      if (overrides.length) logs.push('此请求带入的步态参数：' + overrides.join('，') + '。');
      logs.push(continuous ? '连续演练已开始，等待 stop()。' : '模拟完成 ' + step.count + '/' + step.count + ' 步。');
      return;
    }
    if (command === 'gait_manager.stop()' || command === 'gait_manager.disable()') {
      if (continuous) {
        interrupted = command === 'gait_manager.stop()';
        movements.at(-1).stoppedBy = interrupted ? 'stop' : 'disable';
      }
      continuous = false;
      if (command.endsWith('.disable()')) enabled = false;
      logs.push(enabled ? '步态已停止。切换动作组前调用 disable()。' : '步态控制已关闭。');
      return;
    }
    const action = /^motion_manager\.run_action\((["'])(walk_ready|stand)\1\)$/.exec(command);
    if (action) {
      if (enabled) throw Error('请先执行 gait_manager.disable()，再播放动作组。');
      stance = action[2];
      logs.push('模拟播放动作组 ' + stance + '。');
      return;
    }
    if (/\.setstep\(/i.test(command)) throw Error('这份 ROSMan Python 示例使用 set_step，注意下划线与大小写。');
    throw Error('练习台支持下方列出的步态和动作组调用。');
  };
  for (const [index, row] of program.split(/\r?\n/).entries()) {
    const line = row.split('#')[0].trim();
    if (!line) continue;
    if (!statement) start = index + 1;
    statement += (statement ? ' ' : '') + line;
    nesting += (line.match(/\(/g)?.length || 0) - (line.match(/\)/g)?.length || 0);
    if (nesting > 0) continue;
    logs.push('>>> ' + statement);
    try {
      process(statement);
    } catch (error) {
      return {logs: [...logs, '第 ' + start + ' 行：' + error.message], failed: true};
    }
    statement = '';
  }
  if (statement) return {logs: [...logs, '第 ' + start + ' 行：检查未闭合的括号。'], failed: true};
  return {logs, movements, pending, enabled, continuous, interrupted, stance};
}

export function rosmanGaitPractice() {
  return '<section class="learning-live" data-learning-demo="rosman-gait"><h3>ROSMan 步态参数终端</h3>' +
    '<p>先预测示例会走几步，再运行。改变一个参数，对照请求与结束状态。周期用 ms，支撑比例写成 0 到 1 的小数，位移幅值用 m，转角与摆臂用 °。</p>' +
    '<p>厂商示例使用 <code>GaitManager.set_step</code>。本台识别课内调用并生成模拟日志。步数、参数和结束状态是练习记录。' +
    ' <a href="https://wiki.hiwonder.com/projects/ROSMan/en/latest/docs/8.AI_Autonomous_Patrolling.html" target="_blank" rel="noopener noreferrer">厂商的 ROSMan 示例</a></p>' +
    '<form class="training-form" data-rosman-gait-form>' +
    '<label class="field">Python 调用<textarea class="training-code" name="source" data-code-language="python" rows="9" maxlength="3400" spellcheck="false" required></textarea></label>' +
    '<label class="field">独立练习<select name="task"><option value="count">原地转向：转角 8°，2 步，关闭步态后回到 stand</option>' +
    '<option value="stop">连续步态：开始后先 stop，再关闭步态并回到 stand</option></select></label>' +
    '<div class="foundations-actions"><button type="submit" class="btn btn-primary">运行模拟</button><button type="reset" class="btn">恢复示例</button></div></form>' +
    '<details><summary>逐行理解步态请求及结束顺序</summary><ol>' +
    '<li><code>walking_param = gait_manager.get_gait_param()</code> 从预先就绪的步态管理器读取参数字典。等号把返回的字典保存到 <code>walking_param</code>，便于只调整某个字段。</li>' +
    '<li><code>walking_param["step_height"] = 0.02</code> 按字典键修改抬脚高度（m）。<code>0.02</code> m 是 2 cm。读取得到的其他字段仍保留。</li>' +
    '<li><code>gait_manager.set_step(...)</code> 把步态周期、支撑时间、步幅、转角、其他参数、摆臂与步数交给管理器。调用后看终端的参数复读和步数。有限步数模拟走完再返回，连续模式要主动停止。</li>' +
    '<li><code>gait_manager.disable()</code> 关闭步态控制，以便切换到预先录好的动作组。在连续演练中先用 <code>gait_manager.stop()</code> 请求停止，再关闭步态控制。</li>' +
    '<li><code>motion_manager.run_action("stand")</code> 用动作管理器播放名为 <code>stand</code> 的站姿动作组。<code>walk_ready</code> 是本台可识别的准备姿态调用。日志只记录模拟状态。</li></ol>' +
    '<dl><dt><code>[600, 0.2, 0.04]</code></dt><dd>依次是完整周期 600 ms、双脚支撑比例 0.2、横摆幅度 0.04 m。600 × 0.2 = 120 ms 是示例的双脚支撑时间。周期是一双腿各完成一步的时间。</dd>' +
    '<dt><code>0.015, 0, 0</code></dt><dd>依次是 x 步幅、y 步幅与旋转幅度。示例请求前后轴上正向 0.015 m，横向 0 m，转角 0°。将 x、y 都设为 0 并填转角可演练原地转动。转角的符号随课内轴约定填写。</dd>' +
    '<dt><code>walking_param, arm_swap=0, step_num=4</code></dt><dd>传入修改后的字典。摆臂幅度单位为度，0 表示不发手臂摆动请求。参数名前的写法可明确标记参数用途。步数 4 是四步，0 启动连续模式。本台接受 0–20 步。</dd></dl>' +
    '<p>跟做时先跑四步，再只把步数改成 2，核对终端的完成计数。随后删去关闭步态的一行，观察动作组切换报错，将该行加回再重跑。其他字典键支持记录机身高度、骨盆偏置、髋俯仰和竖向摆幅，课内示范只改抬脚高度。上机数值以工位安装版本为准。</p></details>' +
    '<div class="linux-practice-shell"><div class="linux-practice-location">ROSMan 模拟输出</div>' +
    '<pre data-rosman-gait-output role="log" tabindex="0" aria-label="步态命令输出"></pre></div></section>';
}

export function bindRosmanGaitPractice(box) {
  const form = box.querySelector('[data-rosman-gait-form]');
  const output = box.querySelector('[data-rosman-gait-output]');
  form.elements.source.defaultValue = source;
  const reset = () => { output.textContent = '等待运行步态练习。'; };
  reset();
  form.addEventListener('reset', reset);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const result = simulateRosmanGait(form.elements.source.value);
    const last = result.pending;
    const task = form.elements.task.value;
    const requestMatches = task === 'count'
      ? last?.count === 2 && last.rotation === 8 && last.dx === 0 && last.dy === 0
      : last?.count === 0 && result.interrupted;
    if (!result.failed) {
      if (!requestMatches) result.logs.push(task === 'count'
        ? '请把 x、y 都设为 0，转角设为 8°，步数设为 2。'
        : '将 step_num 设为 0，开始连续演练后显式调用 stop()。');
      else if (result.enabled || result.stance !== 'stand') result.logs.push('请关闭步态控制，再用 stand 动作组结束。');
      else result.logs.push('独立练习通过。');
    }
    output.textContent = result.logs.join('\n');
  });
}
