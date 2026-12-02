import { competitionFirstTasks } from './competition-first-task.js';

const contestPractices = new Map(Object.values(competitionFirstTasks).flatMap(({lesson, practice, followUps = []}) =>
  [[lesson, practice], ...followUps.map(item => [item.lesson, item.practice])]));

const defaultSteps = [
  {vx: 0.1, wz: 0, seconds: 1},
  {vx: -0.1, wz: 0, seconds: 1}
];

const firstProgram = 'name = "robot team"\nmessage = f"hello, {name}"\nprint(message)\nprint(len(name))';

const firstProgramNotes = [
  '等号把右边的文本保存到变量 name。双引号标出文本的起止。robot team 包含中间的一个空格，一共有 10 个字符。赋值后还没有终端输出。',
  'f 加在引号前创建格式化字符串。Python 把花括号内的 name 当前值填进去，生成 hello, robot team，再把新文本交给变量 message。',
  'print 是输出函数，括号里的 message 是传给它的值。终端第一行打印 hello, robot team，随后换行。',
  '先算内层 len(name)，得到整数 10。外层 print 接到这个数字并打印到第二行。把 name 改成 Ada 再运行，第一行变成 hello, Ada，第二行变成 3。'
];

function firstProgramGuide() {
  const lines = firstProgram.split('\n');
  return '<details><summary>逐行读懂 hello.py</summary>' +
    '<p>输入是第一行的姓名文本。程序从上到下运行，先保存姓名和问候语，再输出两行。每次点击「运行 Python」都会执行编辑框当时的完整代码。</p><dl>' +
    firstProgramNotes.map((note, index) => '<dt><code>' + lines[index] + '</code></dt><dd>' + note + '</dd>').join('') +
    '</dl><p>把第一行最后的双引号删掉再运行。<code>SyntaxError</code> 和报错行号说明 Python 读到一段没有正确结束的文本。补回引号再运行，看到两行输出和退出码 <code>0</code> 即可确认恢复。</p></details>';
}

function contestProgramGuide(lessonId, exercise) {
  const esc = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const annotate = (lines, notes) => lines.map((line, index) =>
    `<dt>第 ${index + 1} 行 <code>${esc(line)}</code></dt><dd>${notes[index]}</dd>`).join('');
  const filename = `${lessonId}-practice.py`;
  return '<details><summary>逐行读懂起步程序和公开调用</summary>' +
    '<p>「运行 Python」先读取函数编辑框中的完整定义，再按公开调用框从上到下执行。终端输出的是离线决策或计时数据。实际机器人动作需在相应机型关及工位核对。</p>' +
    '<h4>函数定义</h4><dl>' + annotate(exercise.source.split('\n'), exercise.notes) + '</dl>' +
    '<h4>公开调用</h4><dl>' + annotate(exercise.calls, exercise.callNotes) + '</dl>' +
    `<h4>复跑指令</h4><p>在浏览器跑完后，可下载已运行代码。在本机终端切换到下载目录，运行 <code>python3 ${filename}</code>。` +
    `<code>python3</code> 启动 Python 3，<code>${filename}</code> 是下载的脚本路径。Windows 可用 <code>py -3 ${filename}</code>，其中 <code>-3</code> 选用 Python 3。` +
    '终端打印公开调用的结果。若提示找不到文件，先核对当前目录和下载文件名。</p></details>';
}

const travel = {
  signature: 'travel(speed, time)',
  source: 'def travel(speed, time):\n    # 在这里返回带符号的位移\n    pass',
  calls: [
    'print("正向:", repr(travel(0.05, 0.8)))',
    'print("反向:", repr(travel(-0.12, 0.5)))',
    'print("零时长:", repr(travel(-0.12, 0.0)))'
  ],
  description: '先预测三个结果，再运行。函数只打印时，调用者收到 None。带单位的返回值在 repr 输出中会带引号。',
  expected: '正向约 0.04，反向约 -0.06，零时长为 0。返回值都是数字。'
};
const functions = {
  'python-function': travel,
  'rookie-python-travel': travel,
  'rookie-message': {
    signature: 'angular_z(yaw_deg_s, stopped)',
    source: 'import math\n\ndef angular_z(yaw_deg_s, stopped):\n    # 先处理停止，再换算成弧度每秒\n    pass',
    calls: [
      'print("左转:", repr(angular_z(30, False)))',
      'print("右转:", repr(angular_z(-30, False)))',
      'print("停车覆盖:", repr(angular_z(-30, True)))'
    ],
    description: '先预测正转、反转和停车覆盖的返回值。再修改角速度或切换 stopped，观察同样的请求值怎样影响发布结果。',
    expected: '左转约 0.523599，右转约 -0.523599，停车返回数字 0。'
  },
  'rookie-decision': {
    signature: 'decide(visible, offset, distance)',
    source: 'def decide(visible, offset, distance):\n    # 依照决策表从上往下判断\n    pass',
    calls: [
      'print("丢失目标:", repr(decide(False, 0.2, 0.15)))',
      'print("近处右偏:", repr(decide(True, 0.2, 0.15)))',
      'print("停车边界:", repr(decide(True, 0.1, 0.30)))',
      'print("对齐且较远:", repr(decide(True, 0.1, 0.31)))'
    ],
    description: '先按实操决策表预测，再运行自己的函数。只改一次可见性、偏差或距离，查看优先级和边界是否符合预期。',
    expected: '依次为 search、turn_right、stop 和 forward。'
  },
  'rookie-physical': {
    source: [
      'def confirm_rest(samples, stop_ms, cleanup_ms, gap_ms=120, window_ms=200, tolerance_cm=0.2):',
      '    visible = [(at, value) for at, value in samples if at >= stop_ms]',
      '    if not visible or visible[-1][1] is None or cleanup_ms - visible[-1][0] > gap_ms:',
      '        return None',
      '    latest, last_value = visible[-1]',
      '    earliest, low, high = latest, last_value, last_value',
      '    for at, value in reversed(visible[:-1]):',
      '        if value is None or earliest - at > gap_ms:',
      '            break',
      '        lower, upper = min(low, value), max(high, value)',
      '        if upper - lower > tolerance_cm + 1e-9:',
      '            break',
      '        earliest, low, high = at, lower, upper',
      '    return next((at for at, _ in visible if at >= earliest + window_ms), None)'
    ].join('\n'),
    calls: [
      'observed = list(enumerate([9, 10, 11.2, 11.4, 11.5, 11.4, 11.5], 4))',
      'samples = [(i * 100, value) for i, value in observed]',
      'occluded = [(at, None if at in (800, 900) else value) for at, value in samples]',
      'for label, source in [("无遮挡", samples), ("遮挡", occluded)]:',
      '    print(label, "停车请求=400 ms，回执=450 ms，确认停稳=", confirm_rest(source, 400, 1000))',
      'print("仅有动作日志，确认停稳=", confirm_rest([], 400, 1000))'
    ],
    description: '用课包的停车后样例复算外部停稳时刻。试着恢复一个遮挡点或把外部观测全删掉，预测还能否确认停稳。不要把控制回执当作画面证据。',
    expected: '未遮挡样例在 900 ms 时确认累计足够的停稳时间，遮挡和没有独立观测时返回 None。',
    guidance: '这些输入来自首次实机课包的课堂标注。正式验收仍使用现场两轮实操和原始视频。'
  }
};
const functionExercise = lessonId => Object.hasOwn(functions, lessonId) ? functions[lessonId] : contestPractices.get(lessonId);

function programFor(steps) {
  return [
    'steps = ' + JSON.stringify(steps, null, 2),
    '',
    'displacement = 0.0',
    'distance = 0.0',
    'for step in steps:',
    '    dx = step["vx"] * step["seconds"]',
    '    print(f"本段位移 {dx:+.3f} m")',
    '    displacement += dx',
    '    distance += abs(dx)',
    '',
    'print(f"净位移 {displacement:.3f} m")',
    'print(f"总路程 {distance:.3f} m")'
  ].join('\n');
}

export function pythonTerminalPractice(lessonId) {
  const exercise = functionExercise(lessonId);
  const contest = contestPractices.has(lessonId);
  const first = lessonId === 'rookie-first';
  if (!exercise && !first && lessonId !== 'python') return '';
  const guidance = exercise?.guidance || (contest ? '记录输入、输出和一次异常结果。再到验收页提交本关要求的答案。'
    : first ? '完成练习后，到验收页回答本关情境题。'
    : '正式验收请在验收页提交 <code>' + (exercise?.signature || 'summarize_plan(steps)') + '</code> 的函数定义。');
  return '<section class="learning-live foundations-experiment" data-python-terminal>' +
    '<h3>' + (contest ? '比赛任务 · Python 起步终端' : 'Python 代码终端') + '</h3>' +
    '<p>' + (first ? '先运行完整的 hello.py。把名字换成自己的示例，再比较两行输出。试着删掉名字后的引号，读取错误行，然后修正并重跑。'
      : exercise?.description || '预测两段等距离往返的结果，再运行。只改第二段的速度或时长，观察逐段位移、净位移和总路程。也可以清空编辑器，写自己的程序。') + '</p>' +
    (first ? firstProgramGuide() : contest ? contestProgramGuide(lessonId, exercise) : '') +
    '<form class="training-form" data-python-practice-form>' +
    '<label class="field">' + (first ? 'hello.py' : exercise ? '我的函数' : 'practice.py') +
    '<textarea class="training-code" name="source" data-code-language="python" rows="' + (first || exercise ? '7' : '13') +
    '" maxlength="' + (exercise ? '7000' : '8000') + '" spellcheck="false" required></textarea></label>' +
    (exercise ? '<label class="field">公开调用，可编辑<textarea class="training-code" name="calls" data-code-language="python" rows="5" maxlength="900" spellcheck="false"></textarea></label>' +
      '<details><summary>查看公开用例的预期</summary><p>' + exercise.expected + '</p></details>' : '') +
    '<div class="foundations-actions"><button class="btn btn-primary" type="submit">运行 Python</button>' +
    (exercise || first ? '' : '<button class="btn" type="button" data-python-load-plan>用当前动作计划生成代码</button>') +
    '<button class="btn" type="reset">' + (first ? '恢复 hello.py' : exercise ? '恢复函数骨架和公开调用' : '恢复往返示例') + '</button></div></form>' +
    '<div class="linux-practice-shell"><div class="linux-practice-location">Python 终端输出</div>' +
    '<pre tabindex="0" role="log" aria-label="Python 终端输出" data-python-practice-output></pre></div>' +
    (contest || first || lessonId === 'python' ? '<div class="foundations-actions" data-python-replay hidden>' +
      '<button type="button" class="btn" data-download-python>下载已运行代码</button>' +
      '<button type="button" class="btn" data-download-run>下载终端记录</button></div>' : '') +
    '<p class="muted">每次运行启动一个新的隔离会话。' + guidance + '</p></section>';
}

export function bindPythonTerminal(root, api) {
  const terminal = root.querySelector('[data-python-terminal]');
  if (!terminal) return;
  const form = terminal.querySelector('form');
  const editor = form.elements.source;
  const calls = form.elements.namedItem('calls');
  const run = form.querySelector('[type="submit"]');
  const output = terminal.querySelector('[data-python-practice-output]');
  const replay = terminal.querySelector('[data-python-replay]');
  const {lessonId, trackId} = root.dataset;
  const first = lessonId === 'rookie-first';
  const fileName = first ? 'hello.py' : contestPractices.has(lessonId) ? lessonId + '-practice.py' : 'practice.py';
  let lastRun;
  const command = '$ python ' + fileName + '\n';
  const messages = {
    completed: '[进程退出，退出码 0]',
    error: '[进程退出，退出码 1]',
    timeout: '[运行超时。检查循环是否能结束。]',
    overflow: '[输出已达上限。请减少打印。]'
  };
  if (calls) {
    const exercise = functionExercise(lessonId);
    editor.defaultValue = exercise.source;
    calls.defaultValue = exercise.calls.join('\n');
  } else {
    editor.defaultValue = first ? firstProgram : programFor(defaultSteps);
  }
  output.textContent = '等待运行 ' + fileName;
  const reset = form.querySelector('[type="reset"]');
  form.addEventListener('reset', () => {
    output.textContent = '等待运行 ' + fileName;
    lastRun = undefined;
    if (replay) replay.hidden = true;
  });
  if (replay) {
    replay.addEventListener('click', event => {
      const button = event.target.closest('[data-download-python], [data-download-run]');
      if (!button || !lastRun) return;
      const code = button.hasAttribute('data-download-python');
      const name = code ? fileName : lessonId + '-run.txt';
      const content = code ? lastRun.source : '赛道 ' + trackId + ' · 关卡 ' + lessonId + '\n' + lastRun.transcript + '\n';
      const url = URL.createObjectURL(new Blob([content], {type:'text/plain;charset=utf-8'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }
  terminal.querySelector('[data-python-load-plan]')?.addEventListener('click', () => {
    const steps = JSON.parse(root.querySelector('[data-plan-data]').textContent);
    editor.value = programFor(steps);
    editor.focus();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (run.disabled || !editor.value.trim()) return;
    run.disabled = true;
    reset.disabled = true;
    lastRun = undefined;
    if (replay) replay.hidden = true;
    output.textContent = command + '运行中…';
    const source = calls?.value.trim() ? editor.value + '\n\n' + calls.value : editor.value;
    try {
      const result = await api('/api/learn/python-practice', {method: 'POST', body: {
        lessonId, trackId, source
      }});
      const detail = first && result.line ? result.error?.replace(/ \(practice\.py, line \d+\)$/, '') : result.error;
      const error = detail ? (result.line ? fileName + ' 第 ' + result.line + ' 行：' : '') + detail : '';
      const lines = [result.output?.trimEnd(), error, messages[result.status]].filter(Boolean);
      output.textContent = command + lines.join('\n');
      if (replay) {
        lastRun = {source, transcript:output.textContent};
        replay.hidden = false;
      }
    } catch (error) {
      output.textContent = command + error.message;
    } finally {
      run.disabled = false;
      reset.disabled = false;
    }
  });
}
