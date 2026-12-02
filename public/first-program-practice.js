const cards = [
  { text: 'py -3 hello.py', target: 'terminal', hint: '这是请 Python 运行文件的命令。' },
  { text: 'name = "Ada"', target: 'editor', hint: '这是 Python 赋值语句，写入 hello.py 后保存。' },
  { text: 'Get-ChildItem hello.py', target: 'terminal', hint: '这是 PowerShell 查看当前目录中文件的命令。' }
];
const locations = { terminal: '在终端里运行', editor: '在文件里编辑' };
const diagnosisCases = {
  python: ['解释器版本', '终端提示找不到 Python 3。', '先运行 py -3 --version，确认 Python 3 能否启动。'],
  path: ['目录与文件名', "终端提示 python: can't open file 'hello.py'。", 'Python 已启动。用 Get-Location 和 Get-ChildItem 核对目录与文件名。'],
  save: ['编辑器保存状态', '编辑器已改名，运行刚才的文件后仍显示旧名字。', '终端运行的是硬盘上的文件。回到编辑器保存，再用同一条命令重跑。']
};

export function firstProgramBankQuestions() {
  const diagnosisOptions = Object.values(diagnosisCases).map(([label]) => label);
  return [
    ...cards.map(({text,target}, index) => ({key:'card-' + (index+1), type:'choice',
      prompt:'这张代码卡应放在哪个区域？\n' + text, options:Object.values(locations), correct:locations[target]})),
    ...Object.entries(diagnosisCases).map(([key,[label,observation,reference]]) => ({key:'diagnosis-' + key, type:'choice',
      prompt:observation + '根据这个现象先检查哪一项？', options:diagnosisOptions, correct:label, reference}))
  ];
}

export function firstProgramPractice() {
  return `<section class="learning-live" data-learning-demo="first-program">
    <h3>在编辑器保存，在终端运行</h3>
    <p>机器人项目通常先用一个简单程序确认运行环境。这里用浏览器模拟编辑、保存和执行。先用原始名字运行一次，再改成 Ada。比较未保存和保存后的两次输出。</p>
    <div data-first-sort>
      <p>将代码卡拖到对应区域，也可先点代码卡，再点区域。</p>
      <div class="learning-live-inputs">${cards.map(({ text }, index) => `<button type="button" class="btn"
        data-first-card="${index}" draggable="true" aria-pressed="false"><code>${text}</code></button>`).join('')}</div>
      <div class="learning-live-inputs">${Object.entries(locations).map(([id, label]) => `<button type="button"
        class="btn btn-secondary" data-first-target="${id}">${label}</button>`).join('')}</div>
      <p data-first-sort-result role="status">先选择一张代码卡。</p>
    </div>
    <div class="learning-live-inputs">
      <label>编辑器 · <code>robot-lab/hello.py</code><br>name = <input data-first-name value="robot team" maxlength="40"></label>
      <label>终端当前目录 <select data-first-folder><option value="lab">robot-lab</option><option value="parent">Documents</option></select></label>
    </div>
    <label class="training-checkbox"><input type="checkbox" data-first-python checked> Python 3 可以启动</label>
    <label>运行前预测 <select data-first-prediction>
      <option value="">先选一个结果</option><option value="found">能找到 hello.py</option>
      <option value="path">找不到 hello.py</option><option value="python">Python 无法启动</option>
    </select></label>
    <div class="learning-live-inputs">
      <button type="button" class="btn btn-secondary" data-first-action="save">保存到文件</button>
      <button type="button" class="btn btn-primary" data-first-action="run">运行 hello.py</button>
      <button type="button" class="btn btn-secondary" data-first-action="reset">恢复初始状态</button>
    </div>
    <div class="linux-practice-shell">
      <div class="linux-practice-location">PowerShell 模拟终端</div>
      <pre data-first-output role="log" aria-label="命令与输出" tabindex="0">PS …/robot-lab&gt; 等待运行</pre>
      <form data-first-shell><label for="first-shell-command">输入命令</label>
        <input id="first-shell-command" name="command" maxlength="140" autocomplete="off" spellcheck="false" placeholder="例如 Get-Location" required>
        <button type="submit" class="btn btn-primary">运行</button>
      </form>
    </div>
    <p data-first-prediction-result role="status"></p>
    <div data-first-diagnosis hidden>
      <p>根据刚才的现象，先检查哪一项？</p>
      <div class="learning-live-inputs">
        ${Object.entries(diagnosisCases).map(([key,[label]]) =>
          `<button type="button" class="btn btn-secondary" data-first-check="${key}">${label}</button>`).join('')}
      </div>
      <p data-first-diagnosis-result role="status"></p>
    </div>
    <details><summary>练习后核对三种现象</summary>
      <p>用 <code>Get-Location</code> 和 <code>Get-ChildItem</code> 查看目录。用 <code>cd ..</code> 和 <code>cd robot-lab</code> 切换目录，再输入 <code>py -3 hello.py</code>。</p>
      <ul><li>解释器无法启动时，先在终端运行 <code>py -3 --version</code>。</li>
      <li><code>can't open file</code> 表示 Python 已启动，先查看当前目录和扩展名。</li>
      <li>结果还显示旧名字时，检查文件是否保存，再重新运行。</li></ul>
    </details>
    <details><summary>逐条读懂本关的终端命令</summary>
      <p>在模拟 PowerShell 输入提示符右侧的命令。<code>PS</code> 表示 PowerShell，后面的路径是当前目录，<code>&gt;</code> 后等待输入。</p>
      <dl>
        <dt><code>Get-Location</code></dt><dd>显示当前目录。看输出 <code>Path</code> 下的路径，末尾应是预期的 <code>robot-lab</code>。在 PowerShell 中可用 <code>pwd</code> 执行同样的检查。</dd>
        <dt><code>Get-ChildItem</code> 与 <code>Get-ChildItem hello.py</code></dt><dd>前者列出当前目录里的文件和子目录。加上 <code>hello.py</code> 后只检查这个相对文件名。<code>dir</code> 和 <code>ls</code> 在本模拟终端也可列出目录内容。找不到文件时，先检查目录，再看名称和扩展名。</dd>
        <dt><code>cd ..</code> 与 <code>cd robot-lab</code></dt><dd><code>cd</code> 切换当前工作目录，<code>..</code> 指上一级，<code>robot-lab</code> 指当前目录下的同名子目录。<code>.\\robot-lab</code> 中的点代表当前目录，反斜杠分隔路径。执行后看新提示符，再用 <code>Get-Location</code> 确认。</dd>
        <dt><code>py -3 --version</code></dt><dd><code>py</code> 是 Windows 的 Python 启动器，<code>-3</code> 选择 Python 3，<code>--version</code> 查询版本后退出。模拟环境正常时显示 <code>Python 3.12.0</code>。</dd>
        <dt><code>py -3 hello.py</code></dt><dd>启动 Python 3，读取当前目录保存的 <code>hello.py</code> 并从头执行。指定 <code>.\\hello.py</code> 也表示当前目录的该文件。成功后看到问候语和长度两行。出现 <code>can't open file</code> 时先核对目录和文件名。</dd>
      </dl>
      <p>电脑使用 macOS 或 Linux 时，可在本机终端用 <code>python3 --version</code> 查询版本、用 <code>python3 hello.py</code> 运行。Windows 若使用 <code>python --version</code> 查到了 Python 3，可用 <code>python hello.py</code> 运行。课包命令中的 <code>-B</code> 禁止写入导入模块的字节码缓存，<code>lab.py</code> 是课包的程序入口，后面的 <code>rookie-first</code> 传给程序选择第一课。先在本机解压目录中确认能看到 <code>lab.py</code> 再运行。</p>
    </details>
  </section>`;
}

export function bindFirstProgramPractice(box) {
  const name = box.querySelector('[data-first-name]');
  const folder = box.querySelector('[data-first-folder]');
  const python = box.querySelector('[data-first-python]');
  const output = box.querySelector('[data-first-output]');
  const shell = box.querySelector('[data-first-shell]');
  const sorting = box.querySelector('[data-first-sort]');
  const cardButtons = [...sorting.querySelectorAll('[data-first-card]')];
  const sortResult = box.querySelector('[data-first-sort-result]');
  const prediction = box.querySelector('[data-first-prediction]');
  const predictionResult = box.querySelector('[data-first-prediction-result]');
  const diagnosis = box.querySelector('[data-first-diagnosis]');
  const diagnosisResult = box.querySelector('[data-first-diagnosis-result]');
  const initialName = name.defaultValue;
  const initialOutput = output.textContent;
  let saved = initialName;
  let selectedCard = null;
  let issue = '';
  function runProgram(command) {
    const directory = folder.value === 'lab' ? 'robot-lab' : 'Documents';
    const prompt = `PS …/${directory}> ${command}\n`;
    if (!python.checked) output.textContent = prompt + '找不到 Python 3。';
    else if (folder.value === 'parent') output.textContent = prompt + "python: can't open file 'hello.py' ([Errno 2] No such file or directory)";
    else output.textContent = prompt + `hello, ${saved}\n${[...saved].length}`;
    const outcome = !python.checked ? 'python' : folder.value === 'parent' ? 'path' : 'found';
    predictionResult.textContent = !prediction.value ? '' : prediction.value === outcome ? '预测与实际结果一致。'
      : '预测与实际结果不同。对照输入的目录、解释器状态和终端结果。';
    issue = outcome === 'found' ? (name.value !== saved ? 'save' : '') : outcome;
    diagnosis.hidden = !issue;
    diagnosisResult.textContent = '';
  }
  shell.addEventListener('submit', event => {
    event.preventDefault();
    const input = shell.elements.command;
    const command = input.value.trim().replace(/\s+/g, ' ');
    if (!command) return;
    input.value = '';
    const lab = folder.value === 'lab';
    const directory = 'C:\\Users\\student\\Documents' + (lab ? '\\robot-lab' : '');
    if (/^py -3 (?:\.\\)?hello\.py$/i.test(command)) {
      runProgram(command);
      return;
    }
    let result;
    switch (command.toLowerCase()) {
      case 'get-location':
      case 'pwd':
        result = 'Path\n----\n' + directory;
        break;
      case 'get-childitem':
      case 'ls':
      case 'dir':
        result = 'Directory: ' + directory + '\n\n' + (lab ? 'hello.py' : 'robot-lab');
        break;
      case 'get-childitem hello.py':
        result = lab ? 'hello.py' : 'Get-ChildItem: Cannot find path because it does not exist.';
        break;
      case 'cd ..':
        if (lab) folder.value = 'parent';
        else result = '此练习目录从 Documents 开始。';
        break;
      case 'cd robot-lab':
      case 'cd .\\robot-lab':
        if (lab) result = 'Set-Location: Cannot find path because it does not exist.';
        else folder.value = 'lab';
        break;
      case 'py -3 --version':
        result = python.checked ? 'Python 3.12.0' : '找不到 Python 3。';
        break;
      default:
        result = '此练习支持 Get-Location、Get-ChildItem、cd 和 py -3。';
    }
    output.textContent = 'PS ' + directory + '> ' + command + '\n' +
      (result ?? 'PS …/' + (folder.value === 'lab' ? 'robot-lab' : 'Documents') + '>');
  });
  function selectCard(button) {
    selectedCard = button ? Number(button.dataset.firstCard) : null;
    for (const card of cardButtons) card.setAttribute('aria-pressed', String(card === button));
  }
  function placeCard(target) {
    if (selectedCard === null) {
      sortResult.textContent = '先选择一张代码卡。';
      return;
    }
    const card = cards[selectedCard];
    sortResult.textContent = (card.target === target ? '位置正确。' : '请重试。') + card.hint;
    if (card.target === target) selectCard(null);
  }
  sorting.addEventListener('dragstart', event => {
    const card = event.target.closest('[data-first-card]');
    if (!card) return;
    selectCard(card);
    event.dataTransfer.setData('application/x-first-program-card', card.dataset.firstCard);
  });
  sorting.addEventListener('dragover', event => {
    if (event.target.closest('[data-first-target]') && event.dataTransfer.types.includes('application/x-first-program-card')) {
      event.preventDefault();
    }
  });
  sorting.addEventListener('drop', event => {
    const target = event.target.closest('[data-first-target]');
    if (!target || !event.dataTransfer.types.includes('application/x-first-program-card')) return;
    event.preventDefault();
    placeCard(target.dataset.firstTarget);
  });
  box.addEventListener('click', event => {
    const card = event.target.closest('[data-first-card]');
    if (card) {
      selectCard(card);
      sortResult.textContent = '请选择这张代码卡的使用位置。';
      return;
    }
    const target = event.target.closest('[data-first-target]');
    if (target) return placeCard(target.dataset.firstTarget);
    const check = event.target.closest('[data-first-check]');
    if (check && issue) {
      diagnosisResult.textContent = (check.dataset.firstCheck === issue ? '判断正确。' : '请重新判断。') + diagnosisCases[issue][2];
      return;
    }
    switch (event.target.closest('[data-first-action]')?.dataset.firstAction) {
      case 'save':
        saved = name.value;
        output.textContent = '已保存 robot-lab/hello.py。回终端重新运行可查看结果。';
        break;
      case 'run':
        runProgram('py -3 hello.py');
        break;
      case 'reset':
        shell.reset();
        name.value = saved = initialName;
        folder.selectedIndex = 0;
        python.checked = true;
        selectCard(null);
        sortResult.textContent = '先选择一张代码卡。';
        prediction.selectedIndex = 0;
        predictionResult.textContent = '';
        issue = '';
        diagnosis.hidden = true;
        diagnosisResult.textContent = '';
        output.textContent = initialOutput;
        break;
    }
  });
}
