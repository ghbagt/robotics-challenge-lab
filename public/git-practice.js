import { bindPracticeShell } from './practice-shell.js';

export function gitPractice() {
  return `<section class="learning-live" data-learning-demo="git">
    <h3>同一个文件的三份内容</h3>
    <p>先修改到 10 Hz 并暂存，再修改到 5 Hz。每一步都可以先写下执行后的三个值，然后点对应命令核对。</p>
    <label>预测下一步之后的 HEAD / 暂存区 / 工作区（Hz）
      <input type="text" data-git-prediction placeholder="20 / 10 / 5" maxlength="30">
    </label>
    <div class="learning-live-inputs">
      <label>在编辑器修改频率 <input type="number" min="1" max="1000" step="1" data-git-rate value="10"> Hz</label>
      <button class="btn btn-secondary" type="button" data-git-action="edit">保存工作区</button>
      <button class="btn btn-secondary" type="button" data-git-action="add">git add</button>
      <button class="btn btn-primary" type="button" data-git-action="commit">git commit</button>
      <button class="btn btn-secondary" type="button" data-git-action="restore">恢复初始仓库</button>
    </div>
    <p data-git-prediction-result role="status"></p>
    <div class="linux-practice-shell"><div class="linux-practice-location">原仓库模拟 · README.md</div>
      <pre data-git-state role="status"></pre></div>
    <h4>输入 Git 命令</h4>
    <p>终端与上面的按钮使用同一个练习仓库。先把 README.md 改到 10 Hz 并暂存，再改到 5 Hz。提交后用 <code>git show HEAD:README.md</code> 核对提交里的值。</p>
    <div class="linux-practice-shell"><div class="linux-practice-location" data-git-prompt></div>
      <pre data-git-transcript role="log" aria-label="Git 命令和输出" tabindex="0"></pre>
      <form data-git-shell-form><label for="git-sim-command">输入命令</label>
        <input id="git-sim-command" name="command" spellcheck="false" autocomplete="off" maxlength="220" placeholder="例如 git status --short" required>
        <button class="btn btn-primary" type="submit">运行</button>
      </form>
    </div>
    <details><summary>可输入的练习命令</summary>
      <p>编辑工作区用 <code>echo "sensor_rate_hz=10" &gt; README.md</code>，再输入 <code>git add README.md</code>。将命令中的 10 改为 5，再看两种差异。</p>
      <p><code>git status --short</code>、<code>git diff -- README.md</code>、<code>git diff --cached -- README.md</code>、<code>git commit -m "调低频率"</code>、<code>git log --oneline</code>。</p>
      <p><code>cat README.md</code> 读工作区，<code>git show :README.md</code> 读暂存区，<code>git show HEAD:README.md</code> 读提交。也可用日志里的模拟提交号取代 HEAD。</p>
      <p>提交后输入 <code>git clone . ../peer-lab</code>，再输入 <code>cd ../peer-lab</code>。用 <code>git checkout --detach 提交号</code> 检出日志里的模拟提交，再用 <code>git rev-parse --short HEAD</code> 和 <code>cat README.md</code> 核对队友读到的版本。用 <code>cd ../sensor-lab</code> 回原仓库继续编辑。</p>
    </details>
    <p>独立练习：恢复初始仓库，改为 8 Hz 并暂存，再把工作区改为 5 Hz 后提交。预测队友会读到哪个值，再到队友目录检出刚才的提交。记录提交号、该次的文件差异和队友读取 README.md 的命令。</p>
    <h4>队友在新目录检出指定提交</h4>
    <p>下面两段来自同一次课包运行。队友检出的是较早的提交 <code>79eac25</code>。</p>
    <div class="linux-practice-shell"><div class="linux-practice-location">原仓库的编辑器与同一提交的差异</div>
      <pre>工作区 README.md
sensor_rate_hz=5

$ git show 79eac25 -- README.md
-sensor_rate_hz=20
+sensor_rate_hz=10</pre></div>
    <div class="learning-live-inputs">${[5, 10, 20].map(value =>
      `<button type="button" class="btn btn-secondary" data-git-peer="${value}">${value} Hz</button>`).join('')}</div>
    <p data-git-peer-result role="status">先选队友会读到的值。</p>
  </section>`;
}

export function bindGitPractice(box) {
  const rate = box.querySelector('[data-git-rate]');
  const state = box.querySelector('[data-git-state]');
  const prediction = box.querySelector('[data-git-prediction]');
  const predictionResult = box.querySelector('[data-git-prediction-result]');
  const peerResult = box.querySelector('[data-git-peer-result]');
  let committed = 20;
  let staged = 20;
  let working = 20;
  let priorCommit = null;
  const initial = {id: 'a110000', rate: 20, title: '初始化传感器频率'};
  let history = [initial];
  let peer;
  let inPeer = false;
  const diff = (before, after) => before === after ? '（无差异）' : `-sensor_rate_hz=${before}\n+sensor_rate_hz=${after}`;
  const flags = () => (committed !== staged ? 'M' : ' ') + (staged !== working ? 'M' : ' ');
  function show(note = '', check = false) {
    state.textContent = [
      `HEAD：${committed} Hz · 暂存区：${staged} Hz · 工作区：${working} Hz`,
      'git status --short\n' + (flags().trim() ? flags() + ' README.md' : '（无输出）'),
      'git diff -- README.md\n' + diff(staged, working),
      'git diff --cached -- README.md\n' + diff(committed, staged),
      priorCommit === null ? '' : 'git show HEAD -- README.md\n' + diff(priorCommit, committed),
      note
    ].filter(Boolean).join('\n\n');
    if (!check) return;
    const expected = prediction.value.trim();
    const actual = [committed, staged, working];
    const parsed = expected.match(/^(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)$/);
    predictionResult.textContent = !expected ? '' : !parsed ? '预测请写成 20 / 10 / 5 的格式。'
      : actual.every((value, index) => value === Number(parsed[index + 1])) ? '预测正确。'
        : `预测与结果不同。三个值实际为 ${actual.join(' / ')} Hz。对照下方状态与差异。`;
    prediction.value = '';
  }
  function save(value) {
    working = value;
    rate.value = String(value);
    show('已保存文件。暂存区仍保留上次 git add 时的快照。', true);
  }
  function stage() {
    staged = working;
    show('已把当前工作区复制到暂存区。', true);
  }
  function commit(title) {
    if (committed === staged) {
      show('没有已暂存的改动。先看 git diff，再决定是否 git add。', true);
      return 'nothing added to commit';
    }
    priorCommit = committed;
    committed = staged;
    const id = 'a11' + history.length.toString(16).padStart(4, '0');
    history.push({id, rate: committed, title, parent: priorCommit});
    show('队友检出这次提交会看到 ' + committed + ' Hz。工作区的未暂存内容仍留在本机。', true);
    return '[main ' + id + '] ' + title + '\n 1 file changed, 1 insertion(+), 1 deletion(-)';
  }

  function runCommand(command) {
    if (command === 'pwd') return inPeer ? '/home/student/peer-lab' : '/home/student/sensor-lab';
    if (command === 'git clone . ../peer-lab' && !inPeer) {
      if (peer) return "fatal: destination path '../peer-lab' already exists and is not an empty directory.";
      peer = {history: [...history], head: history.at(-1), detached: false};
      return "Cloning into '../peer-lab'...\ndone.";
    }
    if (command === 'cd ../peer-lab') {
      if (!peer) return 'bash: cd: ../peer-lab: No such file or directory';
      inPeer = true;
      return '';
    }
    if (command === 'cd ../sensor-lab') { inPeer = false; return ''; }
    const checkout = /^git checkout --detach ([0-9a-f]{7})$/.exec(command);
    if (checkout && inPeer) {
      const item = peer.history.find(change => change.id === checkout[1]);
      if (!item) return 'fatal: invalid reference: ' + checkout[1];
      peer.head = item;
      peer.detached = true;
      return 'HEAD is now at ' + item.id + ' ' + item.title;
    }
    const head = inPeer ? peer.head : history.at(-1);
    const commits = inPeer ? peer.history : history;
    const comparison = /^git diff(?: (--cached|--staged))?(?: -- README\.md)?$/.exec(command);
    if (command === 'git rev-parse --short HEAD') return head.id;
    if (inPeer) {
      if (command === 'git status --short' || command === 'git status -s') return '';
      if (command === 'git status') return (peer.detached ? 'HEAD detached at ' + head.id : 'On branch main') +
        '\nnothing to commit, working tree clean';
      if (comparison) return '';
      if (command === 'git log --oneline') return commits.slice(0, commits.indexOf(head) + 1)
        .reverse().map(item => item.id + ' ' + item.title).join('\n');
      if (command === 'cat README.md' || command === 'git show :README.md') return 'sensor_rate_hz=' + head.rate;
    }
    const reference = /^git show (HEAD|[0-9a-f]{7})(:README\.md| -- README\.md)$/.exec(command);
    if (reference) {
      const item = reference[1] === 'HEAD' ? head : commits.find(change => change.id === reference[1]);
      if (!item) return 'fatal: bad revision ' + reference[1];
      return reference[2].startsWith(':') ? 'sensor_rate_hz=' + item.rate
        : 'commit ' + item.id + '\n' + item.title + '\n\n' +
          (item.parent === undefined ? '+sensor_rate_hz=' + item.rate : diff(item.parent, item.rate));
    }
    if (inPeer) return '队友目录用于核对提交。用 cd ../sensor-lab 回原仓库编辑。';
    const edit = /^echo\s+(["']?)sensor_rate_hz=(\d{1,4})\1\s*>\s*README\.md$/.exec(command);
    if (edit) {
      const value = Number(edit[2]);
      if (value < 1 || value > 1000) return '频率须为 1–1000 Hz 的整数。';
      save(value);
      return '';
    }
    if (command === 'git add README.md') { stage(); return ''; }
    const message = /^git commit -m (["'])(.+)\1$/.exec(command);
    if (message) return commit(message[2]);
    if (command === 'git status --short' || command === 'git status -s') return flags().trim() ? flags() + ' README.md' : '';
    if (command === 'git status') return [
      'On branch main',
      committed !== staged ? 'Changes to be committed:\n  modified: README.md' : '',
      staged !== working ? 'Changes not staged for commit:\n  modified: README.md' : '',
      !flags().trim() ? 'nothing to commit, working tree clean' : ''
    ].filter(Boolean).join('\n\n');
    if (comparison) {
      const before = comparison[1] ? committed : staged;
      const after = comparison[1] ? staged : working;
      return before === after ? '' : diff(before, after);
    }
    if (command === 'cat README.md') return 'sensor_rate_hz=' + working;
    if (command === 'git show :README.md') return 'sensor_rate_hz=' + staged;
    if (command === 'git log --oneline') return history.slice().reverse().map(item => item.id + ' ' + item.title).join('\n');
    return '练习终端没有执行这条命令。可打开「可输入的练习命令」核对写法。';
  }
  const resetTerminal = bindPracticeShell({
    form: box.querySelector('[data-git-shell-form]'),
    prompt: box.querySelector('[data-git-prompt]'),
    transcript: box.querySelector('[data-git-transcript]'),
    createSession: () => ({prompt: () => 'student@git-lab:~/' + (inPeer ? 'peer-lab' : 'sensor-lab') + '$', run: runCommand}),
    readyText: '练习仓库已就绪。可以输入 git status --short。'
  });
  box.addEventListener('click', event => {
    const peerChoice = event.target.closest('[data-git-peer]');
    if (peerChoice) {
      peerResult.textContent = (peerChoice.dataset.gitPeer === '10' ? '判断正确。' : '请对照指定提交。') +
        '较早的提交 79eac25 保存的是 10 Hz。编辑器中的 5 Hz 属于原仓库的工作区。';
      return;
    }
    switch (event.target.closest('[data-git-action]')?.dataset.gitAction) {
      case 'edit':
        if (!rate.value || !rate.reportValidity()) return;
        save(rate.valueAsNumber);
        break;
      case 'add':
        stage();
        break;
      case 'commit':
        commit('保存传感器频率');
        break;
      case 'restore':
        committed = staged = working = 20;
        priorCommit = null;
        history = [initial];
        peer = undefined;
        inPeer = false;
        resetTerminal();
        rate.value = '10';
        prediction.value = '';
        predictionResult.textContent = '';
        peerResult.textContent = '先选队友会读到的值。';
        show();
        break;
    }
  });
  resetTerminal();
  show();
}
