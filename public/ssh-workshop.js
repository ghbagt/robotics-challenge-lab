import {createSshWorkshop, shellEvent, explorerPasswordEvent} from './ssh-workshop-state.js';

export function sshWorkshop() {
  return `<div class="ssh-workshop" data-ssh-workshop>
    <section aria-label="模拟终端">
      <h4>模拟终端 · 小派</h4>
      <div class="linux-practice-shell">
        <div class="linux-practice-location" data-ssh-prompt></div>
        <pre tabindex="0" role="log" aria-label="SSH 终端输出" data-ssh-transcript></pre>
        <form data-ssh-shell-form><label for="ssh-workshop-command">输入命令</label>
          <input id="ssh-workshop-command" name="command" required maxlength="200" autocomplete="off" spellcheck="false">
          <button type="submit" class="btn">运行</button>
        </form>
      </div>
    </section>
    <section aria-label="模拟 VS Code 远程连接">
      <h4>模拟 VS Code · Remote - SSH</h4>
      <div class="ssh-explorer">
        <div class="ssh-explorer-sidebar">
          <button type="button" class="btn" data-ssh-view="explorer" aria-label="打开远程资源管理器">
            <span aria-hidden="true">▣</span> 远程资源管理器</button>
          <button type="button" class="btn" data-ssh-view="add" hidden>＋ 添加 SSH 主机</button>
          <button type="button" class="btn" data-ssh-view="connect" hidden>连接 192.168.1.106</button>
          <button type="button" class="btn" data-ssh-view="choose" hidden>打开文件夹</button>
          <button type="button" class="btn" data-ssh-view="personal" hidden></button>
        </div>
        <div class="ssh-explorer-body">
          <form class="training-form" data-ssh-explorer-form="host" hidden>
            <label class="field">SSH 连接命令<input name="value" type="text" maxlength="100" autocomplete="off" spellcheck="false" required></label>
            <button type="submit" class="btn">添加主机</button>
          </form>
          <form class="training-form" data-ssh-explorer-form="password" hidden>
            <label class="field">模拟主机密码<input name="value" type="password" maxlength="100" autocomplete="off" required></label>
            <button type="submit" class="btn">登录</button>
          </form>
          <form class="training-form" data-ssh-explorer-form="folder" hidden>
            <label class="field">远程目录<input name="value" type="text" maxlength="100" autocomplete="off" spellcheck="false" required></label>
            <button type="submit" class="btn">打开目录</button>
          </form>
          <p data-ssh-explorer-status role="status">先在左侧打开远程资源管理器。</p>
          <p data-ssh-explorer-path hidden></p>
          <ul data-ssh-explorer-files hidden aria-label="远程目录内容"></ul>
        </div>
      </div>
    </section>
  </div>`;
}

export function bindSshWorkshop(root, record) {
  const workshop = root.querySelector('[data-ssh-workshop]');
  const shell = workshop.querySelector('[data-ssh-shell-form]');
  const command = shell.elements.command;
  const transcript = workshop.querySelector('[data-ssh-transcript]');
  const prompt = workshop.querySelector('[data-ssh-prompt]');
  const status = workshop.querySelector('[data-ssh-explorer-status]');
  const path = workshop.querySelector('[data-ssh-explorer-path]');
  const list = workshop.querySelector('[data-ssh-explorer-files]');
  const views = Object.fromEntries([...workshop.querySelectorAll('[data-ssh-view]')].map(node => [node.dataset.sshView, node]));
  const forms = Object.fromEntries([...workshop.querySelectorAll('[data-ssh-explorer-form]')]
    .map(node => [node.dataset.sshExplorerForm, node]));
  let environment;

  function show() {
    prompt.textContent = environment.prompt();
    command.type = prompt.textContent.endsWith('password:') ? 'password' : 'text';
    shell.querySelector('label').textContent = command.type === 'password' ? '输入模拟密码' : '输入命令';
    const {explorer, personalFolder, folderName, files, homeFolders} = environment.view();
    views.add.hidden = explorer !== 'explorer';
    views.connect.hidden = explorer !== 'host';
    views.choose.hidden = explorer !== 'connected';
    views.personal.hidden = !personalFolder || !['home', 'personal'].includes(explorer);
    views.personal.textContent = personalFolder ? '打开 ' + folderName : '';
    forms.host.hidden = explorer !== 'adding';
    forms.password.hidden = explorer !== 'password';
    forms.folder.hidden = explorer !== 'folder';
    const contents = explorer === 'home' ? homeFolders : files;
    list.hidden = path.hidden = !['home', 'personal'].includes(explorer);
    path.textContent = explorer === 'personal' ? personalFolder : '/home/nvidia';
    list.replaceChildren(...contents.map(name => {
      const item = document.createElement('li');
      item.textContent = name;
      return item;
    }));
  }

  function apply(event) {
    if (!record(event)) return false;
    const result = environment.apply(event);
    if (event.startsWith('shell:')) {
      transcript.textContent += '\n\n' + result.line;
      transcript.scrollTop = transcript.scrollHeight;
    } else {
      status.textContent = result.message;
    }
    show();
    return true;
  }

  shell.addEventListener('submit', event => {
    event.preventDefault();
    const value = command.value.trim();
    if (!value) return;
    if (apply(shellEvent(value, command.type === 'password'))) command.value = '';
    command.focus();
  });
  for (const button of Object.values(views)) {
    button.addEventListener('click', () => {
      if (!apply('view:' + button.dataset.sshView)) return;
      Object.values(forms).find(form => !form.hidden)?.elements.value.focus();
    });
  }
  for (const [kind, form] of Object.entries(forms)) {
    form.addEventListener('submit', event => {
      event.preventDefault();
      const input = form.elements.value;
      const value = input.value.trim();
      if (!value) return;
      const action = kind === 'password' ? explorerPasswordEvent(value) : 'view:' + kind + ':' + value;
      if (apply(action)) input.value = '';
    });
  }
  return () => {
    environment = createSshWorkshop();
    shell.reset();
    for (const form of Object.values(forms)) form.reset();
    transcript.textContent = 'SSH 模拟终端已就绪。';
    status.textContent = '先在左侧打开远程资源管理器。';
    show();
  };
}

export function sshExplanation() {
  return `<details class="learning-deliverable" data-ssh-explanation hidden>
    <summary>查看通关内容讲解</summary>
    <ol>
      <li><code>ssh nvidia@192.168.1.106</code> 中的 <code>nvidia</code> 是远端账号，<code>@</code> 后面是目标主机。出现 <code>nvidia@minipi:~$</code> 表示到了远端主目录。</li>
      <li><code>ls</code> 列出目录内容，<code>pwd</code> 显示绝对路径。<code>~</code> 代表当前远端用户的家目录，这里是 <code>/home/nvidia</code>。在它下面新建自己的文件夹，再进入该文件夹操作。</li>
      <li><code>cp</code> 复制出另一份文件，<code>mv</code> 把那份副本改名，<code>chmod +x</code> 为脚本添加执行权限。用 <code>ls -l</code> 看权限里的 <code>x</code>，用 <code>rm</code> 删指定的练习文件。</li>
      <li>在模拟 VS Code 打开 <code>/home/nvidia</code>，再进入终端里创建的个人目录。资源管理器显示的文件和终端里 <code>ls</code> 看到的一致。进入自己的目录后才编辑课程代码。</li>
    </ol>
    <p>示例目录名可换成自己的。以下命令在登录后的远端终端逐条运行。</p>
    <div class="linux-practice-shell"><pre><code>ls
mkdir ~/lab-ada
cd ~/lab-ada
pwd
echo 'echo hello-ssh' &gt; hello.sh
cat hello.sh
cp hello.sh copy.sh
mv copy.sh run.sh
chmod +x run.sh
ls -l
rm hello.sh
ls</code></pre></div>
  </details>`;
}

