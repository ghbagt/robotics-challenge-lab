import { bindSshTerminal, sshTerminal } from './ssh-practice.js';
import { bindVpnTerminal, vpnTerminal } from './vpn-practice.js';
import { bindDockerTerminal, bindOciTerminal, dockerTerminal, ociTerminal } from './docker-practice.js';
import { bindReproductionTerminal, reproductionTerminal } from './reproduction-terminal.js';
import { aiDebugPractice, bindAiDebugPractice } from './ai-debug-practice.js';

const labs = {
  ssh: {
    title: '分辨本机与课程主机',
    local: 'PS C:\\Users\\student> ssh -p 2222 student@lab.example.test',
    choices: ['在远端终端核对身份和目录', '检查网络及分配的主机、端口', '检查账号及所用身份', '停止连接并联系助教核对完整指纹'],
    cases: [
      ['已连接', 'student@course-lab:~$ whoami\nstudent\nstudent@course-lab:~$ hostname\ncourse-lab\nstudent@course-lab:~$ pwd\n/home/student\nstudent@course-lab:~$ printf "%s\\n" EXAMPLE-ONLY > lab-check.txt\nstudent@course-lab:~$ cat lab-check.txt\nEXAMPLE-ONLY\nstudent@course-lab:~$ exit\nConnection closed.', 0, '远端提示符与输出说明命令在课程主机执行。真实验收须使用分配的个人目录和当次核验码。执行 exit 后回到本机 PowerShell。'],
      ['连接超时', 'ssh: connect to host lab.example.test port 2222: Connection timed out', 1, '还没有到身份核验阶段，先检查授权网络和分配的地址、端口。'],
      ['认证失败', 'student@lab.example.test: Permission denied (publickey).', 2, '服务已响应。核对课程分配的用户名和登录方式。'],
      ['指纹变化', 'WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!', 3, '主机身份出现变化。停止连接，通过教师提供的独立渠道比对完整指纹。']
    ]
  },
  vpn: {
    title: '用页面特征判断访问结果',
    local: '核验资源 · https://course.example.test/lesson-check',
    choices: ['课程目标内容可达', '目前只看到登录页，核对账号状态', '先查接入状态和资源地址', '已到服务，核对课程资源权限'],
    cases: [
      ['接入后看到目标内容', '隧道：已接入\nHTTP 200\n标题：机器人训练课程核验\n可见正文：ROBOT-LAB-CHECK', 0, '状态、标题和正文标记共同指向指定页面。记录接入前、接入后与退出后的结果。'],
      ['接入后只到登录页', '隧道：已接入\nHTTP 200\n标题：账号登录\n可见正文：请输入账号', 1, '两个页面都可能返回 HTTP 200。当前标题和正文说明尚未进入课程目标页。'],
      ['退出后不可达', '隧道：未接入\n请求超时\n没有 HTTP 响应', 2, '当前连 HTTP 响应也没收到，先核对接入状态及课程给出的地址。'],
      ['接入后权限不足', '隧道：已接入\nHTTP 403\n标题：无权访问此课程', 3, '课程服务器已响应。通过课程联系人核对账号是否有对应资源权限。'],
      ['接入前的基线', '隧道：未接入\n同一目标页面访问超时\n没有 HTTP 响应', 2, '记下接入前的时间、掌握的连接状态和这次访问结果。接入后及退出后继续使用同一 URL 对照。']
    ]
  },
  docker: {
    title: '从 tag 追到镜像内容',
    local: 'OCI 离线样例 · foundations 1.0.2 · … 表示摘要已缩写',
    choices: ['比较清单及其配置、层摘要', '比对索引中的平台', '先修复完整性校验', '查看退出码及容器状态'],
    cases: [
      ['相同标签', 'A: lesson-v1 / linux/amd64 / manifest sha256:f2228ea5…\nB: lesson-v1 / linux/amd64 / manifest sha256:1fbbf93b…', 0, '两个标签和架构完全相同。沿各自清单核对配置和压缩层摘要。解压后的层对应 DiffID。'],
      ['同一索引支持两种架构', '请求：linux/arm64\n索引条目 A：linux/amd64\n索引条目 B：linux/arm64', 1, '先按操作系统与架构定位索引条目，再进入它引用的清单核对内容。'],
      ['归档内容变化', '清单写入 blob digest：sha256:37b0de5a…\n重新计算 blob：sha256:01259030…', 2, '计算的是同一份压缩 blob 的摘要。失配说明该内容无法通过清单校验，应换回完整归档并重新校验。'],
      ['运行后列表不同', '示意输出：course sensor ready=1\n退出状态：0\ndocker ps：空\ndocker ps -a：Exited (0)', 3, '进程成功退出后，停止的容器仍可出现在 ps -a。使用 --rm 时会清理该容器。镜像另由 docker image ls 查询。']
    ]
  },
  'ai-tools': {
    title: '用基线和回归证据判断修改',
    local: '示意结果 · 照片和路径可用经授权的公开样例代替',
    choices: ['脱敏后复现，再确认最早偏差', '在相同输入上逐一改参数', '保留原设置，定位回归', '同输入与回归样例均通过，可记录本次修改'],
    cases: [
      ['最小排错记录', '环境：Python 3.12\n公开白线样图 line.png\n同一选区\n预期 >15 个白线点，实际 0 个\n现有日志含个人路径', 0, '用占位路径替换个人信息，保留命令、输入类别、阈值和输出。先检查最早出现 0 的阶段。'],
      ['同时改动两项', '原值 V 下限 0.55、S 下限 0.60\n改后 V 下限 0.35、S 下限 0.35\n暗球恢复，尚未测试白线', 1, '两项同时变化无法解释恢复原因。恢复基线，只改 V 或 S，再用相同输入运行。'],
      ['旧样例失败', '暗球：未检出 → 检出\n白线点数：19 → 4（验收 >15）\n仅改变一次共用预处理阈值', 2, '暗球样例改善，同时产生白线回归。记录两组结果并继续定位，再决定采用何种修正。'],
      ['两类输入通过', '暗球：未检出 → 检出\n白线点数：19 → 19\n只改暗球分支的 V 下限，输入和运行环境保持一致', 3, '这两组结果支持在本次测过的条件下接受改动。保存参数、输入和输出，供队友复跑。']
    ]
  },
  'project-repro': {
    title: '只改变运行时长',
    local: 'Mini Pi+ 第 02 章 · deployment 1.0.3',
    choices: ['先核对检出的完整提交号', '先核对 Python 和依赖清单', '前进位移和左转偏航各增加 25%', '恢复同一方向，再只改变时长'],
    cases: [
      ['当前在移动分支', 'git status: On branch main\nREADME 能打开\n目标版本：2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8', 0, 'git rev-parse HEAD 给出实际快照。核对版本后，再按该版本说明安装依赖。'],
      ['运行入口失败', 'git rev-parse HEAD 的值正确\n运行程序出现 ModuleNotFoundError', 1, '源码快照已经确认。核对当前解释器和 README 或依赖文件记录的版本。'],
      ['预测单变量变化', '速度与方向不变\n时长 0.8 s → 1.0 s\n基线前进位移 0.040 m，左转偏航 0.120 rad', 2, '时长乘以 1.25。参考变体为 0.050 m、0.150 rad。两次运行都要保存实际命令和输出。'],
      ['少了一组对照', '基线：左转 0.8 s\n变体：右转 1.0 s', 3, '方向和时长各自能改变偏航。复跑时只改变时长，保留其余输入。']
    ]
  },
  'rookie-reproduce': {
    title: '替队友检查复跑说明',
    local: '交接练习 · 每份记录缺一项',
    choices: ['补全提交号或课程 ZIP 摘要', '补上解释器和依赖版本', '补上原始输入与阈值', '补上从哪个目录运行及实际命令', '恢复原方向，只改时长', '可用来比较时长变化'],
    cases: [
      ['只写 main', '仓库：课程仓库\n版本：main\n环境、输入和命令已记录', 0, '分支会移动。记录 git rev-parse HEAD 的完整输出，才能重现该次检出。'],
      ['未写环境版本', '完整提交号已核对\n环境：Python，装了 OpenCV\n输入和命令已记录', 1, '解释器和 OpenCV 都有多个版本。记录实际版本和锁定依赖文件。'],
      ['只给最终输出', '版本、依赖与入口齐全\n输入：普通球图\n结果：检出', 2, '同类图片可能有不同亮度和位置。提供实际使用的可共享文件及参数。'],
      ['缺少运行入口', '版本、依赖和输入已提供\n说明：运行后即可得到结果', 3, '队友需要知道从哪一层目录执行哪条命令。把基线和变体命令分别写出。'],
      ['两项一起改变', '同一版本与入口\n基线：左转 0.8 s，偏航 0.120 rad\n变体：右转 1.0 s，偏航 −0.150 rad', 4, '方向和时长都变了。恢复左转，保持其余设置，再比较 0.8 s 和 1.0 s。'],
      ['只改变时长', '同一版本、入口、方向及速度\n基线：左转 0.8 s，偏航 0.120 rad\n变体：左转 1.0 s，偏航 0.150 rad', 5, '方向与速度相同，这组对照支持时长增加时偏航量增大。把两条命令与结果一起交给队友。']
    ]
  },
  'rookie-vision-record': {
    title: '三种输入要留下哪些证据',
    local: '实验记录样例 · 球和线分别判定',
    choices: ['保留基线输入和两类掩膜', '在同一暗光输入上复验亮度阈值', '球记空结果，继续保存白线证据'],
    cases: [
      ['正常样图', '球掩膜存在连续区域，白线有足够支撑行\n参考记录：两项均有效', 0, '基线留原图、两个掩膜、叠加图和结果。后续可逐项核对变化从哪里开始。'],
      ['同一暗光图', 'V 下限 70（0–255）时球未检出\nV 下限 45 时球重新检出\n其余阈值、输入和白线结果均一致', 1, '保留两份结果，标明只改了 V 下限，再查看背景有没有新增误检。'],
      ['无球仍有白线', '球掩膜选中 0 点，白线拟合有支撑\n同一段录屏展示了输入和输出', 2, '记录球质心为空值，另存线条拟合结果。线条有效不能代替球检测证据。']
    ]
  }
};

const reproductionSteps = [
  '确认版本', '安装依赖', '运行基线', '只改一项', '记录两次结果'
];
const reproductionReasons = [
  '先用 git rev-parse HEAD 核对快照，后续步骤才有固定的源码和依赖清单。',
  '按固定版本的 README 准备解释器和依赖，再运行入口。',
  '先记录未改动的输入与输出，后续才有基线可比。',
  '保持方向与其余条件，只改变时长。',
  '保存版本、命令、两组输入输出，供队友从新目录复跑。'
];
const sshCommands = [
  { command: 'ssh -p 2222 student@lab.example.test', terminal: 'local', hint: '先在本机发起连接。-p 2222 指定服务端口，student 是远端用户，lab.example.test 是主机地址占位。' },
  { command: 'pwd', terminal: 'remote', hint: '在已连接的远端终端输入 pwd，查看远端工作目录。' },
  { command: 'exit', terminal: 'remote', hint: '从远端终端退出，随后看到本机 PowerShell 的 PS 提示符。' }
];

export function evidenceBankQuestions(id) {
  const lab = labs[id];
  if (!lab) return [];
  const items = lab.cases.map(([label, observation, answer], index) => ({
    key:'case-' + (index + 1), type:'choice', prompt:lab.title + '\n' + label + '\n' + observation + '\n下一步或判断是什么？',
    options:lab.choices, correct:lab.choices[answer]
  }));
  if (id === 'ssh') items.push(...sshCommands.map(({command, terminal}, index) => ({
    key:'window-' + (index + 1), type:'choice', prompt:'连接课程主机时，这条命令应在哪个窗口输入？\n' + command,
    options:['本机 PowerShell','远端 Bash'], correct:terminal === 'local' ? '本机 PowerShell' : '远端 Bash'
  })));
  if (id === 'project-repro') items.push({
    key:'run-order', type:'text', prompt:'按顺序写出固定项目版本到交接复跑的五个步骤。',
    reference:reproductionSteps.join(' → ')
  });
  return items;
}

export function evidencePractice(id) {
  if (!Object.hasOwn(labs, id)) return '';
  const lab = labs[id];
  return `<section class="learning-live" data-learning-demo="connection" data-connection-lesson="${id}">
    <h3>${lab.title}</h3>
    ${id === 'docker' ? `<section aria-label="核对两份 OCI 归档">
      <p>两份归档都叫 <code>lesson-v1</code>，平台均标为 <code>linux/amd64</code>。先预测文件内容是否相同。</p>
      <label>我的预测 <select data-oci-prediction>
        <option value="">先选一个结果</option><option value="same">内容相同</option><option value="different">内容不同</option>
      </select></label>
      <details data-oci-details><summary>展开课包的索引、清单、配置与层摘要</summary>
        <p data-oci-feedback role="status"></p>
        <div class="learning-live-inputs" data-oci-report></div>
        ${ociTerminal()}
        <p>压缩层描述符核对存入归档的 gzip 字节，DiffID 核对解压后的 tar 字节。两处摘要覆盖的字节范围不同。</p>
      </details>
    </section>` : ''}
    ${id === 'project-repro' ? `<section aria-label="排列复跑步骤">
      <h4>排列复跑步骤</h4>
      <p>从刚拿到仓库的状态开始，按你会执行的顺序点选。点错后可重排。</p>
      <div class="learning-live-inputs">${[2, 4, 1, 3, 0].map(index =>
        `<button type="button" class="btn btn-secondary" data-reproduction-step="${index}">${reproductionSteps[index]}</button>`).join('')}</div>
      <p data-reproduction-output role="status">尚未选择步骤。</p>
      <button type="button" class="btn btn-secondary" data-reproduction-reset>清空步骤</button>
    </section>` : ''}
    <p>以下为离线样例。选一份观察记录，判断下一步。切换条件后重新判断。</p>
    <label>观察条件 <select data-connection-case>${lab.cases.map(([label], i) => `<option value="${i}">${label}</option>`).join('')}</select></label>
    ${id === 'ssh' ? sshTerminal() : ''}
    ${id === 'vpn' ? vpnTerminal() : ''}
    ${id === 'docker' ? dockerTerminal() : ''}
    ${['project-repro', 'rookie-reproduce'].includes(id) ? reproductionTerminal() : ''}
    ${id === 'rookie-vision-record' ? `<label data-record-adjustment hidden><input type="checkbox" data-record-adjusted> 将 V 下限从 70 调到 40</label>
    <div class="learning-record-figures" data-record-figures>${[
      ['input', '原图'], ['red-mask', '红球掩膜'], ['white-mask', '白线掩膜'], ['overlay', '检测叠加']
    ].map(([part, label]) => `<figure><img data-record-image="${part}" alt="${label}" width="320" height="180"><figcaption>${label}</figcaption></figure>`).join('')}</div>` : ''}
    ${id === 'ssh' ? `<div class="learning-live-inputs">
      <div class="linux-practice-shell"><div class="linux-practice-location">左 · 本机 PowerShell</div><pre data-ssh-local></pre></div>
      <div class="linux-practice-shell"><div class="linux-practice-location">右 · 远端 Bash</div><pre data-connection-output></pre></div>
    </div>` : `<div class="linux-practice-shell"><div class="linux-practice-location">${lab.local}</div><pre data-connection-output></pre></div>`}
    <div class="learning-live-inputs">${lab.choices.map((text, i) => `<button type="button" class="btn btn-secondary" data-connection-choice="${i}">${text}</button>`).join('')}</div>
    <p data-connection-feedback role="status"></p>
    ${id === 'ai-tools' ? aiDebugPractice() : ''}
    ${id === 'rookie-vision-record' ? `<form data-vision-comparison>
      <fieldset class="training-choices"><legend>记录暗光图的单变量对照</legend>
        <p>切换到「同一暗光图」。分别在 V 下限为 70 和 45 时读出红球掩膜像素数，再对照两份白线掩膜。</p>
        <div class="learning-live-inputs">
          <label>红球像素数（V 下限 70） <input type="number" name="baseline" min="0" step="1" required></label>
          <label>红球像素数（V 下限 40） <input type="number" name="adjusted" min="0" step="1" required></label>
          <label>白线掩膜 <select name="line" required><option value="">选择两次的区别</option>
            <option value="same">两次相同</option><option value="changed">发生变化</option>
          </select></label>
        </div>
        <button type="submit" class="btn btn-secondary">核对实验记录</button>
        <p data-vision-comparison-feedback role="status"></p>
      </fieldset>
    </form>` : ''}
    ${id === 'ssh' ? `<fieldset class="training-choices"><legend>命令应该在哪个终端输入？</legend>
      <label>选择命令 <select data-ssh-command>${sshCommands.map(({ command }, index) =>
        `<option value="${index}">${command}</option>`).join('')}</select></label>
      <div class="learning-live-inputs">
        <button type="button" class="btn btn-secondary" data-ssh-target="local">左 · 本机</button>
        <button type="button" class="btn btn-secondary" data-ssh-target="remote">右 · 远端</button>
      </div>
      <p role="status" data-ssh-feedback></p>
    </fieldset>` : ''}
    <button type="button" class="btn btn-secondary" data-connection-reset>恢复初始样例</button>
  </section>`;
}

export function bindEvidencePractice(box, userId, api) {
  const id = box.dataset.connectionLesson;
  const { cases } = labs[id];
  const select = box.querySelector('[data-connection-case]');
  const output = box.querySelector('[data-connection-output]');
  const feedback = box.querySelector('[data-connection-feedback]');
  const adjustment = box.querySelector('[data-record-adjustment]');
  const adjusted = box.querySelector('[data-record-adjusted]');
  const recordImages = box.querySelectorAll('[data-record-image]');
  const comparison = box.querySelector('[data-vision-comparison]');
  const comparisonFeedback = comparison?.querySelector('[data-vision-comparison-feedback]');
  const orderOutput = box.querySelector('[data-reproduction-output]');
  const orderButtons = [...box.querySelectorAll('[data-reproduction-step]')];
  const order = [];
  const sshLocal = box.querySelector('[data-ssh-local]');
  const resetTerminal = id === 'ssh' ? bindSshTerminal(box) : id === 'vpn' ? bindVpnTerminal(box) : null;
  const resetDockerTerminal = id === 'docker' ? bindDockerTerminal(box) : null;
  const resetReproductionTerminal = ['project-repro', 'rookie-reproduce'].includes(id) ? bindReproductionTerminal(box) : null;
  const resetAiDebugPractice = id === 'ai-tools' ? bindAiDebugPractice(box) : null;
  const sshCommand = box.querySelector('[data-ssh-command]');
  const sshFeedback = box.querySelector('[data-ssh-feedback]');
  function resetOrder() {
    if (!orderOutput) return;
    order.length = 0;
    for (const button of orderButtons) button.disabled = false;
    orderOutput.textContent = '尚未选择步骤。';
  }
  const key = 'lab:offline-practice:' + userId + ':' + id;
  const commandKey = key + ':commands';
  const completed = new Set();
  const placed = new Set();
  const ociDetails = box.querySelector('[data-oci-details]');
  const ociPrediction = box.querySelector('[data-oci-prediction]');
  const resetOciTerminal = ociDetails ? bindOciComparison(ociDetails, ociPrediction, api) : null;
  try {
    for (const value of JSON.parse(sessionStorage.getItem(key) || '[]')) {
      if (Number.isInteger(value) && cases[value]) completed.add(value);
    }
    if (sshCommand) {
      for (const value of JSON.parse(sessionStorage.getItem(commandKey) || '[]')) {
        if (Number.isInteger(value) && sshCommands[value]) placed.add(value);
      }
    }
  } catch {}
  function showCase() {
    output.textContent = cases[select.value][1];
    resetTerminal?.(Number(select.value));
    if (sshLocal) {
      const connected = Number(select.value) === 0;
      sshLocal.textContent = labs.ssh.local + '\n' + (connected ? '会话退出后返回：\nPS C:\\Users\\student>' : cases[select.value][1]);
      if (!connected) output.textContent = '尚未进入远端 Bash。';
    }
    if (adjusted) {
      const scene = ['reference', 'dark-ball', 'no-ball'][Number(select.value)];
      const useLowerThreshold = scene === 'dark-ball' && adjusted.checked;
      adjustment.hidden = scene !== 'dark-ball';
      for (const img of recordImages) {
        const part = img.dataset.recordImage;
        const selected = useLowerThreshold && part !== 'input' ? 'dark-adjusted' : scene;
        img.src = `/assets/lessons/source-record-${selected}-${part}.png`;
      }
      const ball = scene === 'reference' || useLowerThreshold ? '检测到红球，掩膜保留 1789 像素' : '掩膜保留 0 像素，未检出红球';
      output.textContent = `V 下限 ${useLowerThreshold ? 40 : 70}（0–255）\n${ball}\n白线拟合有效。`;
    }
    feedback.textContent = `已判断 ${completed.size} / ${cases.length} 份记录。`;
  }
  select.addEventListener('change', showCase);
  adjusted?.addEventListener('change', showCase);
  comparison?.addEventListener('input', () => { comparisonFeedback.textContent = ''; });
  comparison?.addEventListener('submit', event => {
    event.preventDefault();
    const { baseline, adjusted, line } = comparison.elements;
    if (baseline.valueAsNumber !== 0) {
      comparisonFeedback.textContent = '请复查基线。选择「同一暗光图」，关掉阈值调整，再读红球像素数。';
    } else if (adjusted.valueAsNumber !== 1789) {
      comparisonFeedback.textContent = '请复查调整后的结果。保持同一暗光图，开启阈值调整，再读红球像素数。';
    } else if (line.value !== 'same') {
      comparisonFeedback.textContent = '请对照两次白线掩膜。V 下限这次只应用于红球分支。';
    } else {
      comparisonFeedback.textContent = '记录正确。暗光图和白线掩膜保持相同，红球掩膜像素数由 0 增至 1789。';
    }
  });
  const commandProgress = () => `已判断 ${placed.size} / ${sshCommands.length} 条命令。`;
  if (sshCommand) {
    sshFeedback.textContent = commandProgress();
    sshCommand.addEventListener('change', () => { sshFeedback.textContent = commandProgress(); });
  }
  box.addEventListener('click', event => {
    const terminal = event.target.closest('[data-ssh-target]')?.dataset.sshTarget;
    if (terminal) {
      const index = Number(sshCommand.value);
      const { terminal: expected, hint } = sshCommands[index];
      const correct = terminal === expected;
      if (correct) {
        placed.add(index);
        try { sessionStorage.setItem(commandKey, JSON.stringify([...placed])); } catch {}
      }
      sshFeedback.textContent = (correct ? '判断正确。' : '请复查。') + hint + ' ' + commandProgress();
      return;
    }
    const step = event.target.closest('[data-reproduction-step]');
    if (step) {
      order.push(Number(step.dataset.reproductionStep));
      step.disabled = true;
      const firstMismatch = order.findIndex((value, index) => value !== index);
      const sequence = order.map(index => reproductionSteps[index]).join(' → ');
      const hint = firstMismatch >= 0 ? `第 ${firstMismatch + 1} 步需要重排。${reproductionReasons[firstMismatch]}`
        : order.length === reproductionSteps.length ? '顺序正确。' : `已选 ${order.length} 步，请继续。`;
      orderOutput.textContent = `${sequence}。 ${hint}`;
      return;
    }
    if (event.target.closest('[data-reproduction-reset]')) {
      resetOrder();
      return;
    }
    if (event.target.closest('[data-connection-reset]')) {
      resetDockerTerminal?.();
      resetReproductionTerminal?.();
      resetAiDebugPractice?.();
      resetOrder();
      select.selectedIndex = 0;
      if (adjusted) adjusted.checked = false;
      if (comparison) {
        comparison.reset();
        comparisonFeedback.textContent = '';
      }
      if (ociDetails) {
        resetOciTerminal();
        ociPrediction.selectedIndex = 0;
        ociDetails.open = false;
      }
      completed.clear();
      try { sessionStorage.removeItem(key); } catch {}
      if (sshCommand) {
        sshCommand.selectedIndex = 0;
        placed.clear();
        try { sessionStorage.removeItem(commandKey); } catch {}
        sshFeedback.textContent = commandProgress();
      }
      showCase();
      return;
    }
    const button = event.target.closest('[data-connection-choice]');
    if (!button) return;
    const index = Number(select.value);
    const [, , answer, reason] = cases[index];
    const correct = Number(button.dataset.connectionChoice) === answer;
    if (correct) {
      completed.add(index);
      try { sessionStorage.setItem(key, JSON.stringify([...completed])); } catch {}
    }
    feedback.textContent = (correct ? '判断正确。' : '请复查。') + reason + ` 已判断 ${completed.size} / ${cases.length} 份记录。`;
  });
  resetDockerTerminal?.();
  resetReproductionTerminal?.();
  resetAiDebugPractice?.();
  showCase();
}

function bindOciComparison(details, prediction, api) {
  const feedback = details.querySelector('[data-oci-feedback]');
  const report = details.querySelector('[data-oci-report]');
  let comparison;
  let loading = false;
  const resetTerminal = bindOciTerminal(details, () => comparison);
  resetTerminal();
  function checkPrediction() {
    if (!comparison) return;
    const samples = comparison.samples;
    const same = samples[0].manifest_digest === samples[1].manifest_digest;
    const chosen = prediction.value;
    const reason = same ? '两份清单摘要一致。' : '两份标签和平台相同，清单摘要不同。沿配置和层追到不同的正文。';
    feedback.textContent = (chosen ? ((chosen === 'same') === same ? '预测正确。' : '请核对内容摘要。') : '') + reason;
  }
  prediction.addEventListener('change', checkPrediction);
  details.addEventListener('toggle', async () => {
    if (!details.open || loading) return;
    if (comparison) return checkPrediction();
    loading = true;
    feedback.textContent = '正在读取在用课包的核对结果。';
    try {
      const url = '/api/learn/kits/docker';
      const kit = await api(url);
      const fixture = kit.files.find(item => item.path === 'fixtures/expected.json');
      if (!fixture) throw new Error('缺少课包对照文件');
      const file = await api(url + '/files/' + encodeURIComponent(fixture.id) + '?release=' + encodeURIComponent(kit.releaseSha256));
      const { docker } = JSON.parse(file.content);
      if (docker?.scope !== 'offline_oci_layout' || docker.samples?.length !== 2) throw new Error('缺少 OCI 比较样例');
      comparison = docker;
      for (const [index, sample] of comparison.samples.entries()) {
        const panel = document.createElement('div');
        panel.className = 'linux-practice-shell';
        const title = document.createElement('div');
        title.className = 'linux-practice-location';
        title.textContent = `归档 ${index === 0 ? 'A' : 'B'} · ${kit.version}`;
        const output = document.createElement('pre');
        output.textContent = [
          'index.json → ' + sample.reference + ' · ' + sample.platform,
          '清单：' + sample.manifest_digest,
          '配置：' + sample.config_digest,
          '压缩层：' + sample.layer_blob_digest,
          '解压层 DiffID：' + sample.layer_diff_id,
          '层内正文：' + sample.observation.trim()
        ].join('\n');
        panel.append(title, output);
        report.append(panel);
      }
      checkPrediction();
    } catch {
      comparison = undefined;
      report.replaceChildren();
      feedback.textContent = '当前课包未提供两份 OCI 对照结果。可在完整源码页核对版本，或收起后重新展开。';
    } finally {
      loading = false;
    }
  });
  return resetTerminal;
}
