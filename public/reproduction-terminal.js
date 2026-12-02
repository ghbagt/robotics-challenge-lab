import { bindPracticeShell } from './practice-shell.js';

const origin = 'https://github.com/ghbagt/minipi-guide.git';
const commit = '2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8';
const entry = 'examples/basics/motion_values.py';
const entryHash = 'e29cd491a2a3f9bd2e5cda140019b26650d68b1112029e24174706284f4d0dbc';
const sampleBranch = 'b'.repeat(40);
const directory = /^[a-zA-Z0-9][\w-]{0,38}$/;

function motion(seconds, turn) {
  const fixed = value => value.toFixed(3);
  return [
    'forward: travel=' + fixed(0.05 * seconds) + ' m, yaw=0.000 rad',
    turn + ': travel=0.000 m, yaw=' + fixed((turn === 'left' ? 0.15 : -0.15) * seconds) + ' rad',
    'stop: travel=0.000 m, yaw=0.000 rad'
  ].join('\n');
}

export function createReproductionSession() {
  const repos = new Map();
  const records = new Map();
  const verifications = [];
  let cwd = '';
  const path = () => '/home/student/repro-lab' + (cwd ? '/' + cwd : '');
  const versionIssue = name => {
    const repo = repos.get(name);
    if (!repo?.head) return '尚未检出。请先 fetch 固定提交，再 checkout --detach FETCH_HEAD。';
    if (repo.head !== commit) return '当前 HEAD 与课件的固定提交不一致。请运行 git rev-parse HEAD 核对。';
    return '';
  };
  function git(tokens) {
    const name = tokens[0] === '-C' ? tokens.splice(0, 2)[1] : cwd;
    const [action, ...args] = tokens;
    if (action === '--version' && !args.length) return 'git version 2.55.0.windows.4 (课包参考环境)';
    if (action === 'init' && args.length === 1 && directory.test(args[0]) && !cwd && !name) {
      const target = args[0];
      if (repos.has(target) || records.has(target)) return '该目录已存在。独立复跑请换一个新目录。';
      repos.set(target, {});
      return 'Initialized empty Git repository in ' + path() + '/' + target + '/.git/';
    }
    const repo = repos.get(name);
    if (!repo) return 'fatal: not a git repository。请进入检出目录或使用 git -C 目录。';
    const options = args.join(' ');
    if (action === 'config' && options === 'core.autocrlf false') return '';
    if (action === 'remote' && args[0] === 'add' && args[1] === 'origin' && args.length === 3) {
      if (repo.origin) return 'error: remote origin already exists.';
      repo.origin = args[2];
      return '';
    }
    if (action === 'fetch' && /^(?:--no-tags )?(?:--depth 1 )?origin \S+$/.test(options)) {
      if (repo.origin !== origin) return '无法找到课件仓库。核对 origin 与参考命令中的仓库地址。';
      const target = args.at(-1);
      if (target !== commit && target !== 'main') return 'fatal: couldn’t find remote ref ' + target;
      repo.fetched = target === commit ? commit : sampleBranch;
      return 'From ' + origin + '\n * ' + target + ' -> FETCH_HEAD' +
        (target === 'main' ? '\n模拟分支快照。请核对完整提交号。' : '');
    }
    if (action === 'checkout' && options === '--detach FETCH_HEAD') {
      if (!repo.fetched) return 'fatal: invalid reference: FETCH_HEAD';
      repo.head = repo.fetched;
      repo.checked = false;
      repo.runs = new Map();
      return 'HEAD is now at ' + repo.head.slice(0, 7);
    }
    if (action === 'rev-parse' && options === 'HEAD') {
      repo.checked = repo.head === commit;
      return repo.head || 'fatal: ambiguous argument HEAD';
    }
    if ((action === 'status' && options === '--short') || (action === 'diff' && options === 'HEAD --stat')) {
      return repo.head ? '' : '尚未检出文件。';
    }
    return '此练习支持 git init、config、remote add、fetch、checkout、rev-parse、status 和 diff 的课件写法。';
  }
  function python(tokens) {
    if (tokens.length === 1 && tokens[0] === '--version') return 'Python 3.12.10 (课包参考环境)';
    while (['-I', '-S', '-B'].includes(tokens[0])) tokens.shift();
    const [program, ...args] = tokens;
    if (program === 'lab.py' && args.shift() === 'project-repro' && !cwd) {
      const flags = args.join(' ');
      const capture = /^--checkout ([\w-]+) --output ([\w-]+)$/.exec(flags);
      if (capture) {
        const [, name, output] = capture;
        if (repos.has(output) || records.has(output)) return '输出目录已存在。请换一个目录名。';
        const issue = versionIssue(name);
        if (issue) return issue;
        const repo = repos.get(name);
        if (!repo.checked) return '请先用 git rev-parse HEAD 核对完整提交号。';
        if (repo.runs.size !== 2) return '尚未取得同一检出中的两份输出。请明确传入左转和 0.8、1.0 秒，再保存。';
        const runs = [repo.runs.get(0.8), repo.runs.get(1)];
        records.set(output, {name, runs});
        return '已生成模拟报告 ' + output + '/record.json\n提交号：' + commit + '\n入口 Git 对象 SHA-256：' +
          entryHash + '\nbaseline.txt · 左转 0.8 s\n' + runs[0].output + '\nvariant.txt · 左转 1.0 s\n' + runs[1].output;
      }
      const verify = /^--verify ([\w-]+)(?: --checkout ([\w-]+))?$/.exec(flags);
      if (verify) {
        const [, output, peer] = verify;
        if (!records.has(output)) return '找不到该模拟记录。请先生成基线和变体报告。';
        if (!peer) return '模拟归档核对通过\nsource_rechecked=false';
        const record = records.get(output);
        if (peer === record.name) return '队友复跑需使用另一个独立检出的目录。';
        const issue = versionIssue(peer);
        if (issue) return issue;
        if (!repos.get(peer).checked) return '请先在队友检出中用 git rev-parse HEAD 核对完整提交号。';
        if (!record.runs.every(run => motion(run.seconds, run.turn) === run.output)) return '队友复跑的输出与原记录不一致。';
        verifications.push({output, peer, record, peerChecked:true});
        return '模拟独立复跑通过\nmode=independent_replay\nsource_rechecked=true\n基线与变体的三行结果均一致。';
      }
      return '请用 --checkout 仓库 --output 记录目录，或 --verify 记录目录 --checkout 队友仓库。';
    }
    const firstPart = program?.split('/')[0];
    const target = cwd && program === entry ? cwd : !cwd && program === firstPart + '/' + entry ? firstPart : '';
    if (!target) return '找不到该入口。运行 pwd 核对目录，并检查 ' + entry;
    const issue = versionIssue(target);
    if (issue) return issue;
    let seconds = 0.8;
    let turn = 'left';
    for (let i = 0; i < args.length; i += 2) {
      if (args[i] === '--turn' && ['left', 'right'].includes(args[i + 1])) turn = args[i + 1];
      else if (args[i] === '--seconds' && Number.isFinite(Number(args[i + 1])) && Number(args[i + 1]) > 0) seconds = Number(args[i + 1]);
      else return '参数错误。--turn 选 left 或 right，--seconds 填大于零的有限数值。';
    }
    const defaults = ['--turn', '--seconds'].filter(option => !args.includes(option)).length;
    const output = motion(seconds, turn);
    if (!defaults && turn === 'left' && [0.8, 1].includes(seconds)) {
      const repo = repos.get(target);
      if (repo.checked) repo.runs.set(seconds, {seconds, turn, argv:args, output});
    }
    return output + (defaults ? '\n使用了默认参数。交接时把方向和时长都写明。' : '');
  }
  return {
    evidence() {
      const capture = verifications.at(-1) ?? [...records].map(([output, record]) => ({output, record})).at(-1);
      return {
        commit, repository:origin, entry, entryHash,
        checked: [...repos.values()].some(repo => repo.checked),
        ranBoth: [...repos.values()].some(repo => repo.runs?.size === 2),
        capture
      };
    },
    prompt: () => 'student@repro-lab:' + path() + '$',
    run(command) {
      const [tool, ...args] = command.split(/\s+/);
      if (command === 'pwd') return path();
      if (!cwd && tool === 'ls' && args.length === 1 && records.has(args[0])) return 'baseline.txt\nvariant.txt\nrecord.json';
      if (!cwd && tool === 'cat' && args.length === 1) {
        const [folder, file, extra] = args[0].split('/');
        const record = records.get(folder);
        if (!record || extra !== undefined) return '找不到此记录文件。请先保存，并用 ls 记录目录 核对可读文件。';
        if (file === 'baseline.txt') return record.runs[0].output;
        if (file === 'variant.txt') return record.runs[1].output;
        if (file === 'record.json') return JSON.stringify({
          scope:'course_simulation', source:{repository:origin, commit, entry, entry_sha256:entryHash},
          checkout:record.name, runs:{baseline:record.runs[0].argv, variant:record.runs[1].argv}
        }, null, 2);
        return '记录中没有这个文件。请用 ls 记录目录 查看。';
      }
      if ((tool === 'cd' || tool === 'Set-Location') && args.length === 1) {
        if (args[0] === '..' || args[0] === '~') { cwd = ''; return ''; }
        if (cwd || !repos.has(args[0])) return '目录不存在。可用 pwd 核对当前路径。';
        cwd = args[0];
        return '';
      }
      if (tool === 'git') return git(args);
      if (tool === 'python3') return python(args);
      if (tool === 'py' && ['-3', '-3.12'].includes(args[0])) return python(args.slice(1));
      return '练习终端支持 pwd、cd、ls、cat、课件 Git 命令和小派 motion_values 示例。';
    }
  };
}

export function reproductionTerminal(inputId = 'repro-sim-command') {
  return '<section data-repro-terminal><h4>固定版本复跑终端</h4>' +
    '<p>逐条输入命令，检出固定提交，核对两次输出。再换一个目录给队友独立复跑。模拟沿用课包的小派入口和计算规则。</p>' +
    '<div class="linux-practice-shell"><div class="linux-practice-location" data-repro-prompt></div>' +
    '<pre data-repro-transcript role="log" aria-label="项目复跑命令和输出" tabindex="0"></pre>' +
    '<form data-repro-shell-form><label for="' + inputId + '">输入命令</label>' +
    '<input id="' + inputId + '" name="command" autocomplete="off" spellcheck="false" maxlength="270" placeholder="例如 git init minipi-guide" required>' +
    '<button type="submit" class="btn btn-primary">运行</button></form></div>' +
    '<details><summary>展开命令参考</summary><pre class="training-code">git --version\npython3 --version\n' +
    'git init minipi-guide\ngit -C minipi-guide config core.autocrlf false\ngit -C minipi-guide remote add origin ' + origin +
    '\ngit -C minipi-guide fetch --no-tags --depth 1 origin ' + commit +
    '\ngit -C minipi-guide checkout --detach FETCH_HEAD\ngit -C minipi-guide rev-parse HEAD\n' +
    'python3 -I -S -B minipi-guide/' + entry + ' --turn left --seconds 0.8\n' +
    'python3 -I -S -B minipi-guide/' + entry + ' --turn left --seconds 1.0\n' +
    'python3 -B lab.py project-repro --checkout minipi-guide --output my-run\n' +
    'ls my-run\ncat my-run/record.json\ncat my-run/baseline.txt\ncat my-run/variant.txt\n' +
    'python3 -B lab.py project-repro --verify my-run --checkout minipi-guide-peer</pre>' +
    '<p>复跑前把 Git 命令里的目录改为 <code>minipi-guide-peer</code>，在该目录完成同样的固定提交检出。</p>' +
    '<dl><dt><code>git --version</code> 和 <code>python3 --version</code></dt><dd>查当前 Git 与 Python 3 版本。<code>--version</code> 打印版本后退出。Windows 可将 <code>python3</code> 换成 <code>py -3</code>，其中 <code>-3</code> 选择 Python 3。</dd>' +
    '<dt><code>git init minipi-guide</code></dt><dd><code>init</code> 在课包目录下为新文件夹 <code>minipi-guide</code> 建立仓库管理目录 <code>.git</code>。成功时终端显示它的完整路径。</dd>' +
    '<dt><code>git -C minipi-guide config core.autocrlf false</code></dt><dd><code>-C</code> 让 Git 只在指定目录执行这一条。<code>config</code> 写该仓库的 <code>core.autocrlf</code> 设置，<code>false</code> 关闭自动换行转换。成功时通常无输出。</dd>' +
    '<dt><code>git -C minipi-guide remote add origin</code> 加上仓库地址</dt><dd><code>remote add</code> 给远端取名 <code>origin</code>，最后一项是仓库地址。加完之后可以在 <code>fetch</code> 里用这个名字。</dd>' +
    '<dt><code>git -C minipi-guide fetch --no-tags --depth 1 origin</code> 加上完整提交号</dt><dd><code>fetch</code> 获取远端记录，<code>--no-tags</code> 跳过标签，<code>--depth 1</code> 取这一层历史。最后的 40 位提交号指定课程固定版本。成功输出 <code>FETCH_HEAD</code>，表示本次取回的记录。</dd>' +
    '<dt><code>git -C minipi-guide checkout --detach FETCH_HEAD</code> 和 <code>git -C minipi-guide rev-parse HEAD</code></dt><dd>前者把固定提交的文件写入检出目录，<code>--detach</code> 直接指向提交。后者将当前 <code>HEAD</code> 解析为完整提交号。用这条输出和课件给定版本逐字符核对。如果检出的是 main，重新 fetch 完整提交号后检出。</dd>' +
    '<dt>两次 <code>python3 -I -S -B</code> 运行</dt><dd><code>-I</code> 隔离环境影响，<code>-S</code> 跳过启动时的 site 模块，<code>-B</code> 禁止写字节码缓存。随后是从课包目录到 <code>motion_values.py</code> 的相对路径。<code>--turn left</code> 固定左转，<code>--seconds</code> 只改 0.8 到 1.0 秒。核对 <code>travel</code>（m）、<code>yaw</code>（rad）和始终为零的 stop 行。</dd>' +
    '<dt><code>python3 -B lab.py project-repro --checkout minipi-guide --output my-run</code></dt><dd><code>lab.py</code> 用子命令 <code>project-repro</code> 启动本关核对。<code>--checkout</code> 指定刚才检出的仓库顶层，<code>--output</code> 给新记录目录取名。报告保留两次输出、提交号和入口摘要。</dd>' +
    '<dt><code>ls my-run</code> 和三条 <code>cat my-run/...</code></dt><dd><code>ls</code> 列出记录目录的文件名。<code>cat</code> 读取斜杠后的具体文件。打开 <code>record.json</code> 查输入、完整提交和入口摘要，再对照 <code>baseline.txt</code> 与 <code>variant.txt</code> 的三行动作和单位。更换目录名时同步修改四条命令。</dd>' +
    '<dt><code>python3 -B lab.py project-repro --verify my-run --checkout minipi-guide-peer</code></dt><dd><code>--verify</code> 读取前一次的记录目录，<code>--checkout</code> 指向独立检出的第二个仓库。看到 <code>mode=independent_replay</code> 和 <code>source_rechecked=true</code> 时，对照两次原始输出是否一致。</dd>' +
    '<dt><code>pwd</code> 和 <code>cd ..</code></dt><dd><code>pwd</code> 显示当前目录。<code>cd</code> 更改目录，<code>..</code> 指上一级。<code>lab.py project-repro</code> 要在课包顶层运行。</dd></dl></details>' +
    '<details><summary>沿源码理解两次输出为何不同</summary><p>以下行号以固定提交的 <a href="https://github.com/ghbagt/minipi-guide/blob/' + commit + '/' + entry + '" target="_blank" rel="noopener noreferrer">motion_values.py</a> 为准。</p>' +
    '<ol><li>第 1–3 行。文档字符串说明程序用途。<code>argparse</code> 负责解析命令行，<code>math</code> 提供检查数字是否有限的函数。</li>' +
    '<li>第 6–11 行。<code>VELOCITIES</code> 字典的四个键是动作名称。每对数字依次是前向速度（m/s）和偏航角速度（rad/s）。前进只设置正前向速度，左、右转设置相反的角速度，停止两个分量都为 0。</li>' +
    '<li>第 14–16 行。<code>ideal_change</code> 接受速度对和秒数，把速度对拆给 <code>vx</code> 与 <code>wz</code>。返回两个乘法结果，也就是米和弧度。0.8 秒基线的前进段得到 0.05 × 0.8 = 0.040 m。</li>' +
    '<li>第 18–24 行。<code>main</code> 组织命令行执行。解析器用文档字符串描述程序，限制 <code>--turn</code> 的两个选项，指定 <code>--seconds</code> 转成小数。默认左转、0.8 秒。解析后检查时长有限且大于零，失败时结束并报错。</li>' +
    '<li>第 25–29 行。列表依次放入直行、选中的转向、停止。循环逐个查速度对，调用计算函数，再把结果以三位小数打印。时长增大时左转的弧度随之增加，停止段仍为零。</li>' +
    '<li>第 32–33 行。直接执行这个文件时，<code>__name__</code> 的值为 <code>__main__</code>，于是调用 <code>main()</code>。其他程序导入这个文件时可以复用函数。</li></ol></details>' +
    '<p class="muted">终端模拟固定仓库和复跑过程。平台可保存模拟验收记录。有实际 Git 检出与运行材料时，可提交教师复核。</p></section>';
}

export function bindReproductionTerminal(box, onCommand) {
  return bindPracticeShell({
    form: box.querySelector('[data-repro-shell-form]'),
    prompt: box.querySelector('[data-repro-prompt]'),
    transcript: box.querySelector('[data-repro-transcript]'),
    createSession: createReproductionSession,
    readyText: '复跑演练已就绪。可以输入 git --version。',
    onCommand
  });
}
