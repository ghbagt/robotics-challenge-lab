import { bindPracticeShell } from './practice-shell.js';

const host = 'lab.example.test';
const user = 'student';
const port = '2222';
const login = 'ssh -p ' + port + ' ' + user + '@' + host;
const trusted = 'SHA256:bbXpuKG6zhzdmnxq256TlqzFBzRl2f6OOg722cYNbU8';
const changed = 'SHA256:F34nin7tcaYH6WR5LSWSfj6weFBPfBpuyUUoPFP9YjA';
const localDir = 'C:\\Users\\student';
const home = '/home/student';
const work = home + '/lab-practice';

export function sshTerminal(inputId = 'ssh-sim-command') {
  return '<section data-ssh-terminal><h4>SSH 命令终端</h4>' +
    '<p>在模拟 PowerShell 输入 <code>' + login + '</code>。核对指纹后再确认。登录后，同一窗口会显示远端 Bash 的提示符。</p>' +
    '<p>课件给定的示例指纹 <code class="practice-wrapped-code">' + trusted + '</code></p>' +
    '<div class="linux-practice-shell"><div class="linux-practice-location" data-ssh-prompt></div>' +
    '<pre data-ssh-transcript role="log" aria-label="SSH 命令和输出" tabindex="0"></pre>' +
    '<form data-ssh-shell-form><label for="' + inputId + '">输入命令</label>' +
    '<input id="' + inputId + '" name="command" autocomplete="off" spellcheck="false" maxlength="200" placeholder="例如 ssh -p 2222 student@lab.example.test" required>' +
    '<button type="submit" class="btn btn-primary">运行</button></form></div>' +
    '<details><summary>逐条读懂命令和输出</summary><dl>' +
    '<dt><code>' + login + '</code></dt><dd><code>ssh</code> 请求建立远端会话。<code>-p 2222</code> 指定端口，省略时默认 22。<code>student@lab.example.test</code> 中，<code>@</code> 左边是远端账号，右边是模拟主机。首次连接先显示主机身份核对提示。端口错会超时，账号错会提示权限不足。</dd>' +
    '<dt>主机指纹提示</dt><dd>指纹是主机公钥的摘要。将终端显示值与课件提供的完整指纹核对，一致时可输入该指纹确认。输入 <code>no</code> 取消连接。看到远端提示符 <code>student@course-lab:~$</code> 表示已进入远端，<code>~</code> 是当前用户主目录。</dd>' +
    '<dt><code>whoami</code> 和 <code>hostname</code></dt><dd>分别显示当前账号和运行命令的机器名。成功登录后应分别看到 <code>student</code> 和 <code>course-lab</code>。</dd>' +
    '<dt><code>pwd</code> 和 <code>ls</code></dt><dd><code>pwd</code> 显示完整路径，<code>ls</code> 列出当前目录的内容。先找到 <code>lab-practice</code>，再进入它。</dd>' +
    '<dt><code>cd lab-practice</code> 和 <code>cd ..</code></dt><dd><code>cd</code> 改变当前目录。<code>lab-practice</code> 是当前目录下的子目录，<code>..</code> 代表上一级。本例切换成功后以提示符或 <code>pwd</code> 确认目录。</dd>' +
    '<dt><code>cat -- connection-check.txt</code></dt><dd><code>cat</code> 读取文件并打印内容，<code>--</code> 结束选项，文件名相对于当前目录。在练习目录运行后应看到 <code>COURSE-SSH-CHECK</code>。提示找不到文件时，先用 <code>pwd</code> 和 <code>ls</code> 核对位置。</dd>' +
    '<dt><code>echo EXAMPLE-ONLY &gt; lab-check.txt</code></dt><dd><code>echo</code> 输出标记，<code>&gt;</code> 把输出写入文件，同名文件会被覆盖。写入后通常无终端输出，用 <code>cat lab-check.txt</code> 核对实际存下的标记。</dd>' +
    '<dt><code>exit</code></dt><dd>结束远端会话。出现 <code>logout</code> 并恢复 <code>PS</code> 提示符，表示回到本机。</dd></dl></details>' +
    '<p class="muted">本终端操作内置虚拟主机。</p></section>';
}

export function createSshSession(scenario = 0) {
  let phase = 'local';
  let accepted = false;
  let cwd = home;
  let marker = '';
  const connect = () => {
    phase = 'remote';
    cwd = home;
    return 'Connected to course-lab.\nLast login: course practice session';
  };
  return {
    prompt() {
      if (phase === 'confirm') return '(yes/no/[fingerprint])?';
      return phase === 'remote'
        ? 'student@course-lab:' + (cwd === home ? '~' : '~/lab-practice') + '$'
        : 'PS ' + localDir + '>';
    },
    run(line) {
      const command = line.trim();
      if (phase === 'confirm') {
        if (command === 'yes' || command === trusted) {
          accepted = true;
          return 'Warning: Permanently added \'[' + host + ']:' + port + '\' (ED25519) to the list of known hosts.\n' + connect();
        }
        if (command === 'no') phase = 'local';
        return command === 'no' ? 'Host key verification failed.' : 'Please type \'yes\', \'no\' or the fingerprint.';
      }
      if (phase === 'local') {
        if (/^(pwd|get-location)$/i.test(command)) return localDir;
        if (command === 'whoami') return 'student-pc\\student';
        if (command === 'hostname') return 'STUDENT-PC';
        const request = /^ssh\s+(?:-p\s+(\d+)\s+)?([a-z0-9_-]+)@([a-z0-9.-]+)$/i.exec(command);
        if (!request) return command.startsWith('ssh') ? '用法：' + login : 'PowerShell: 当前仍在本机。先运行 ' + login;
        const [, suppliedPort = '22', account, target] = request;
        if (target !== host) return 'ssh: Could not resolve hostname ' + target + ': Name or service not known';
        if (scenario === 1 || suppliedPort !== port) return 'ssh: connect to host ' + host + ' port ' + suppliedPort + ': Connection timed out';
        if (scenario === 3) return 'WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!\nED25519 key fingerprint is ' + changed +
          '.\nHost key verification failed.\n请保留原信任记录，联系教师核对完整指纹。';
        if (scenario === 2 || account !== user) return account + '@' + host + ': Permission denied (publickey).';
        if (accepted) return connect();
        phase = 'confirm';
        return 'The authenticity of host \'[' + host + ']:' + port + '\' can\'t be established.\n' +
          'ED25519 key fingerprint is ' + trusted + '.\nAre you sure you want to continue connecting?';
      }
      if (command === 'exit') {
        phase = 'local';
        return 'logout\nConnection to ' + host + ' closed.';
      }
      if (command === 'whoami') return user;
      if (command === 'hostname') return 'course-lab';
      if (command === 'pwd') return cwd;
      if (command === 'ls' || command === 'ls -l') {
        return cwd === home ? 'lab-practice' : ['connection-check.txt', marker && 'lab-check.txt'].filter(Boolean).join('  ');
      }
      if (command === 'cd' || command === 'cd ~' || command === 'cd ..' || command === 'cd ' + home) {
        cwd = home;
        return '';
      }
      if (command === 'cd ' + work || (cwd === home && command === 'cd lab-practice')) {
        cwd = work;
        return '';
      }
      const read = /^cat\s+(?:--\s+)?([a-z0-9_./-]+)$/.exec(command);
      if (read) {
        const relative = read[1].replace(/^\.\//, '');
        const path = relative.startsWith('/') ? relative : cwd + '/' + relative;
        if (path === work + '/connection-check.txt') return 'COURSE-SSH-CHECK';
        if (path === work + '/lab-check.txt' && marker) return marker;
        return 'cat: ' + read[1] + ': No such file or directory';
      }
      const write = /^(?:echo\s+|printf\s+(?:"%s\\n"|'%s\\n')\s+)([a-z0-9_-]{1,64})\s*>\s*(?:\.\/)?lab-check\.txt$/i.exec(command);
      if (write && cwd === work) {
        marker = write[1];
        return '';
      }
      if (write) return 'bash: 请先 cd lab-practice，再写入你的练习文件。';
      return 'bash: 练习终端无法执行 "' + command + '"。运行 pwd 或查看可用命令。';
    }
  };
}

export function bindSshTerminal(box, onCommand) {
  return bindPracticeShell({
    form: box.querySelector('[data-ssh-shell-form]'),
    prompt: box.querySelector('[data-ssh-prompt]'),
    transcript: box.querySelector('[data-ssh-transcript]'),
    createSession: createSshSession, onCommand,
    readyText: 'SSH 离线演练已就绪。'
  });
}
