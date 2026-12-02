import { bindCodePracticeCheck } from './code-practice-check.js';

const home = '/home/student';
const practice = home + '/lab-practice';
const spaceDir = practice + '/bench notes';
const exampleLog = 'FORWARD course start\nSTOP bumper hit\nTURN left\nSTOP end of run\nSTOPPED motor armed\nNOTE STOP requested\n';
const emptyLog = 'FORWARD course start\nSTOPPED motor armed\nNOTE STOP requested\n';
const scriptStarter = [
  '#!/usr/bin/env bash',
  'set -eu',
  '',
  'source_dir=$1',
  'report_dir=$2',
  '',
  '# 在这里创建输出目录、复制并设置权限、筛选停车行和写计数。'
].join('\n');

export function linuxScriptPractice() {
  return '<section class="learning-live" data-linux-script-practice><h3>运行完整的 Bash 脚本</h3>' +
    '<p>先改写上一练习的命令。用位置参数 $1 和 $2 代替固定路径，引用目录变量时保留双引号。准备好后在两个公开输入上运行。</p>' +
    '<details><summary>查看公开用例和预期</summary><ul>' +
    '<li><code>bash collect_stops.sh "bench notes" "practice report"</code> 应留下 <code>STOP bumper hit</code> 和 <code>STOP end of run</code>，计数为 2。</li>' +
    '<li><code>bash collect_stops.sh "bench empty" "practice empty report"</code> 应生成空的 stops.txt，计数为 0。</li>' +
    '</ul><p>两次均要保留原日志，并且输出副本的权限为 600。</p></details>' +
    '<form class="training-form" data-linux-script-form><label class="field">collect_stops.sh' +
    '<textarea class="training-code" name="source" data-code-language="bash" rows="9" maxlength="8000" spellcheck="false" required></textarea></label>' +
    '<div class="foundations-actions"><button type="submit" class="btn btn-primary">运行 Bash</button>' +
    '<button type="reset" class="btn">恢复脚本骨架</button>' +
    '<button type="button" class="btn" data-practice-use-source hidden>将通过自测的脚本带入验收</button></div></form>' +
    '<div class="linux-practice-shell"><div class="linux-practice-location">隔离 Bash 文件检查</div>' +
    '<pre data-linux-script-output role="log" aria-label="Bash 文件检查结果" tabindex="0"></pre></div>' +
    '<p>公开练习结果留在此处。正式成绩通过验收页提交脚本取得。</p></section>';
}

export function bindLinuxScriptPractice(root, api, starterCode, useSource) {
  const form = root.querySelector('[data-linux-script-form]');
  bindCodePracticeCheck(form, {
    output: root.querySelector('[data-linux-script-output]'), starter: starterCode ?? scriptStarter,
    readyText: '等待运行 collect_stops.sh', runningText: '正在隔离环境运行两个公开用例…', useSource,
    check: source => api('/api/learn/bash-practice', {method:'POST', body:{trackId:root.dataset.trackId, source}})
  });
}

const shortcuts = [
  'pwd', 'ls -l', 'cd lab-practice', 'cd ..', 'cat ./result.txt',
  'cat "bench notes/actions.log"', 'grep -n \'^STOP \' "bench notes/actions.log"',
  'cp "bench notes/actions.log" draft.log', 'chmod 600 draft.log'
];
const escape = text => text.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]));

export function linuxTerminal() {
  return `<section class="learning-live foundations-experiment" data-learning-demo="linux">
    <div class="foundations-experiment-title">
      <div><h3>网页 Bash 练习台</h3>
        <p>先读当前目录的 result.txt，再进 lab-practice 读一次。找到带空格目录里的日志，提取停车行并检查副本权限。</p></div>
      <button type="button" class="btn" data-linux-reset>重置练习</button>
    </div>
    <div class="linux-practice-shell">
      <div class="linux-practice-location"><span>student@linux-lab</span><code data-linux-location></code></div>
      <pre data-linux-output role="log" aria-label="命令与输出" tabindex="0"></pre>
      <form data-linux-form>
        <label for="linux-command">输入命令</label>
        <input id="linux-command" name="command" spellcheck="false" autocomplete="off" maxlength="200" placeholder="例如 pwd">
        <button class="btn btn-primary" type="submit">运行命令</button>
      </form>
    </div>
    <p class="muted" data-linux-status role="status"></p>
    <div class="foundations-actions" aria-label="可直接运行的练习命令">
      ${shortcuts.map(command => `<button class="btn" type="button" data-linux-command="${escape(command)}"><code>${escape(command)}</code></button>`).join('')}
    </div>
    <details><summary>用管道和重定向完成停车报告</summary>
      <p>进入 lab-practice。先预测匹配条数，再执行 <code>grep '^STOP ' "bench notes/actions.log" | wc -l</code>。运行 <code>mkdir report</code> 后，用 <code>grep '^STOP ' "bench notes/actions.log" &gt; report/stops.txt</code> 保存匹配行。</p>
      <p>用 <code>wc -l &lt; report/stops.txt</code> 读出行数，再用 <code>printf 'stop_count=%s\\n' 2 &gt; report/summary.txt</code> 保存计数。把日志复制为 <code>report/actions.log</code>，用 <code>chmod 600 report/actions.log</code> 设置副本权限。</p>
      <p>再对照 <code>no-stops.log</code>。grep 没有匹配时退出 1，重定向仍会生成空文件。用 <code>&gt;</code> 覆盖，比较误用 <code>&gt;&gt;</code> 后的内容。完整脚本仍可在验收页提交执行。</p>
      <label class="field">核对报告的输入<select data-linux-report-source><option value="actions.log">包含停车的 actions.log</option><option value="no-stops.log">零匹配的 no-stops.log</option></select></label>
      <button type="button" class="btn" data-linux-report>核对 report 目录</button>
      <p role="status" data-linux-report-result></p>
    </details>
  </section>`;
}

function argumentsOf(line) {
  const values = [];
  let end = 0, priorOperator = false;
  for (const match of line.matchAll(/"([^"]*)"|'([^']*)'|(?:>>|[<>|])|[^\s"'<>|;&]+/g)) {
    const gap = line.slice(end, match.index);
    const value = match[1] ?? match[2] ?? match[0];
    const operator = match[0] === value && ['|', '<', '>', '>>'].includes(value);
    if (gap.trim() || (values.length && !gap && !operator && !priorOperator)) return null;
    values.push({value, operator});
    priorOperator = operator;
    end = match.index + match[0].length;
  }
  return line.slice(end).trim() ? null : values;
}

function resolvedPath(cwd, value) {
  const expanded = value === '~' || value.startsWith('~/') ? home + value.slice(1) : value;
  const parts = [];
  for (const part of (expanded.startsWith('/') ? expanded : cwd + '/' + expanded).split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.' && part) parts.push(part);
  }
  const path = '/' + parts.join('/');
  return path === home || path.startsWith(home + '/') ? path : null;
}

const success = (text = '', raw = false) => ({stdout: text && !raw ? text + '\n' : text, stderr: '', status: 0});
const failure = (text, status = 1) => ({stdout: '', stderr: text ? text + '\n' : '', status});
const parent = path => path.slice(0, path.lastIndexOf('/'));

export function bindLinuxTerminal(box) {
  const form = box.querySelector('[data-linux-form]');
  const input = form.elements.namedItem('command');
  const console = box.querySelector('[data-linux-output]');
  const location = box.querySelector('[data-linux-location]');
  const status = box.querySelector('[data-linux-status]');
  const reportInput = box.querySelector('[data-linux-report-source]');
  const reportResult = box.querySelector('[data-linux-report-result]');
  let cwd, directories, files, currentExit;

  function reset() {
    cwd = home;
    directories = new Set([home, practice, spaceDir]);
    files = new Map([
      [home + '/result.txt', { content: 'parent archive\n', mode: '644' }],
      [practice + '/result.txt', { content: 'robot ready\n', mode: '644' }],
      [spaceDir + '/actions.log', { content: exampleLog, mode: '644' }],
      [spaceDir + '/no-stops.log', { content: emptyLog, mode: '644' }]
    ]);
    currentExit = 0;
    console.textContent = '在虚拟练习目录开始。可用 pwd 检查当前位置。\n';
    location.textContent = cwd;
    status.textContent = '试运行 pwd 和 cat ./result.txt，再切换到 lab-practice。';
    reportInput.selectedIndex = 0;
    reportResult.textContent = '';
    input.value = '';
  }

  function executeStage(args, stdin) {
    const command = args.shift();
    const resolve = value => value ? resolvedPath(cwd, value) : null;
    const syntax = text => failure('用法 ' + text, 2);
    const missing = label => failure(command + ': ' + label + ': No such file or directory', command === 'grep' ? 2 : 1);
    if (command === 'pwd' && (args.length === 0 || args.join(' ') === '-P')) return success(cwd);
    if (command === 'echo' && args.join(' ') === '$?') return success(String(currentExit));
    if (command === 'echo') return success(args.join(' ') + '\n', true);
    if (command === 'printf' && args.length === 2 && args[0] === 'stop_count=%s\\n' && /^\d+$/.test(args[1])) {
      return success('stop_count=' + args[1]);
    }
    if (command === 'cd') {
      if (args.length > 1) return syntax('cd 路径');
      const target = resolve(args[0] ?? '~');
      if (!directories.has(target)) return missing(args[0]);
      cwd = target;
      return success();
    }
    if (command === 'ls') {
      const flag = /^-l[ad]?$/.test(args[0] || '') ? args.shift() : '';
      if (args.length > 1) return syntax('ls -l [路径]');
      const target = resolve(args[0] ?? '.');
      if (!directories.has(target) && !files.has(target)) return missing(args[0]);
      const paths = directories.has(target) && flag !== '-ld'
        ? [...directories, ...files.keys()].filter(path => path.slice(0, path.lastIndexOf('/')) === target).sort()
        : [target];
      return success(paths.map(path => {
        const name = path.split('/').at(-1);
        const file = files.get(path);
        const mode = file ? (file.mode === '600' ? '-rw-------' : '-rw-r--r--') : 'drwxr-xr-x';
        return flag ? mode + '  student  student  ' + name : name;
      }).join('\n'));
    }
    if (command === 'mkdir') {
      if (args.length !== 1) return syntax('mkdir 路径');
      const target = resolve(args[0]);
      if (!target || !directories.has(target.slice(0, target.lastIndexOf('/')))) return missing(args[0]);
      if (files.has(target) || directories.has(target)) return failure('mkdir: File exists');
      directories.add(target);
      return success();
    }
    if (command === 'chmod') {
      if (args.length !== 2 || args[0] !== '600') return syntax('chmod 600 文件');
      const target = files.get(resolve(args[1]));
      if (!target) return missing(args[1]);
      target.mode = args[0];
      return success();
    }
    if (command === 'cp' || command === 'mv') {
      if (args.length !== 2) return syntax(command + ' 来源文件 目标文件');
      const source = resolve(args[0]);
      const target = resolve(args[1]);
      if (!files.has(source)) return missing(args[0]);
      if (!target || directories.has(target) || !directories.has(target.slice(0, target.lastIndexOf('/')))) return missing(args[1]);
      if (source === target) return failure(command + ': 来源和目标是同一个文件');
      files.set(target, { ...files.get(source) });
      if (command === 'mv') files.delete(source);
      return success();
    }
    if (['cat', 'grep', 'wc', 'awk'].includes(command)) {
      const numbered = (command === 'cat' || command === 'grep') && args[0] === '-n';
      if (numbered || (command === 'wc' && args[0] === '-l')) args.shift();
      else if (command === 'wc') return syntax('wc -l [文件]');
      const pattern = command === 'grep' ? args.shift() : null;
      if (command === 'awk' && args.shift() !== '/^STOP / {print}') return syntax("awk '/^STOP / {print}' [文件]");
      if (args.length > 1 || (command === 'grep' && !pattern)) return syntax(command === 'grep' ? 'grep [-n] 模式 [文件]' : command + ' [文件]（含空格时加引号）');
      const content = args.length ? files.get(resolve(args[0]))?.content : stdin;
      if (content === undefined) return args.length ? missing(args[0]) : failure('请指定文件，或从管道及输入重定向读取。', 2);
      const lines = content ? content.replace(/\n$/, '').split('\n') : [];
      if (command === 'wc') return success(String((content.match(/\n/g) || []).length) + (args.length ? ' ' + args[0] : ''));
      if (command === 'cat') return success(numbered ? lines.map((text, index) => (index + 1) + '\t' + text).join('\n') : content, !numbered);
      if (command === 'awk') return success(lines.filter(line => line.startsWith('STOP ')).join('\n'));
      const matched = lines.map((text, index) => ({ text, index })).filter(({ text }) =>
        pattern.startsWith('^') ? text.startsWith(pattern.slice(1)) : text.includes(pattern));
      return matched.length ? success(matched.map(({ text, index }) => (numbered ? (index + 1) + ':' : '') + text).join('\n'))
        : failure('');
    }
    return failure('此命令可在真实 Bash 中练习。网页支持的命令见下方。', 2);
  }

  function execute(line) {
    const tokens = argumentsOf(line);
    const malformed = () => failure('请检查引号、管道和重定向的位置。', 2);
    if (!tokens?.length) return malformed();
    const stages = [{ args: [] }];
    for (let i = 0; i < tokens.length; i++) {
      const {value, operator} = tokens[i];
      const stage = stages.at(-1);
      if (!operator) stage.args.push(value);
      else if (value === '|') stages.push({args: []});
      else {
        const target = tokens[++i];
        const stream = value === '<' ? 'input' : 'output';
        if (!target || target.operator || stage[stream]) return malformed();
        stage[stream] = {path: target.value, append: value === '>>'};
      }
    }
    if (stages.some(stage => !stage.args.length)) return malformed();
    let result = success();
    let stderr = '';
    for (const [index, stage] of stages.entries()) {
      let stdin = index ? result.stdout : undefined;
      const outputPath = stage.output && resolvedPath(cwd, stage.output.path);
      if (stage.input) {
        stdin = files.get(resolvedPath(cwd, stage.input.path))?.content;
        if (stdin === undefined) {
          result = failure('bash: ' + stage.input.path + ': No such file or directory');
          stderr += result.stderr;
          continue;
        }
      }
      if (stage.output && (!outputPath || directories.has(outputPath) || !directories.has(parent(outputPath)))) {
        result = failure('bash: ' + stage.output.path + ': 无法写入，请检查目标目录。');
        stderr += result.stderr;
        continue;
      }
      if (stage.output) {
        const prior = files.get(outputPath);
        files.set(outputPath, {content: stage.output.append ? prior?.content || '' : '', mode: prior?.mode || '644'});
      }
      result = executeStage(stage.args, stdin);
      stderr += result.stderr;
      if (stage.output) {
        const prior = files.get(outputPath);
        files.set(outputPath, {content: (prior?.content || '') + result.stdout, mode: prior?.mode || '644'});
        result.stdout = '';
      }
    }
    return {...result, stderr};
  }

  function run(value) {
    const line = value.trim();
    if (!line) return;
    reportResult.textContent = '';
    const before = cwd;
    const result = execute(line);
    currentExit = result.status;
    location.textContent = cwd;
    status.textContent = '退出状态 ' + currentExit + ' · 当前目录 ' + cwd;
    console.append(document.createTextNode('\n' + before + ' $ ' + line + '\n' + result.stdout + result.stderr));
    if (console.childNodes.length > 22) console.firstChild.remove();
    console.scrollTop = console.scrollHeight;
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    run(input.value);
    input.value = '';
  });
  reportInput.addEventListener('change', () => { reportResult.textContent = ''; });
  box.addEventListener('click', event => {
    const shortcut = event.target.closest('[data-linux-command]');
    if (shortcut) run(shortcut.dataset.linuxCommand);
    if (event.target.closest('[data-linux-reset]')) reset();
    if (event.target.closest('[data-linux-report]')) {
      const original = reportInput.value === 'actions.log' ? exampleLog : emptyLog;
      const matches = original.split('\n').filter(line => line.startsWith('STOP '));
      const file = name => files.get(practice + '/report/' + name);
      const copy = file('actions.log');
      const issue = files.get(spaceDir + '/' + reportInput.value)?.content !== original ? '原日志已改变。请恢复练习样例。'
        : copy?.content !== original ? 'report/actions.log 与选中的日志不一致。'
        : copy.mode !== '600' ? '副本权限应为 600。'
        : file('stops.txt')?.content !== matches.map(line => line + '\n').join('') ? '核对 stops.txt 的匹配内容与换行。'
        : file('summary.txt')?.content !== 'stop_count=' + matches.length + '\n' ? 'summary.txt 应只有一行 stop_count=' + matches.length + '，并以换行结束。'
        : '';
      reportResult.textContent = issue || '练习通过：报告三份文件都符合预期。';
    }
  });
  reset();
}

