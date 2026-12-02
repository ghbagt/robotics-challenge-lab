import { bindPracticeShell } from './practice-shell.js';

const resource = 'https://course.example.test/lesson-check';
const curlExample = 'curl -i --max-time 5 ' + resource;
const responses = {
  course: ['200 OK', '机器人训练课程核验', 'ROBOT-LAB-CHECK'],
  login: ['200 OK', '账号登录', '请输入账号'],
  denied: ['403 Forbidden', '无权访问此课程', '当前账号没有此资源的访问权限'],
  missing: ['404 Not Found', '页面不存在', '请核对课程核验页的路径']
};

export function vpnTerminal(inputId = 'vpn-sim-command') {
  return '<section data-vpn-terminal><h4>VPN 命令终端</h4>' +
    '<p>先用 <code>vpn-demo status</code> 查看隧道，再对同一个课程页面做三次访问：接入前、接入后、退出后。</p>' +
    '<p><code>vpn-demo</code> 是本页的模拟客户端。在「动手实操」切换观察条件时，终端会从未接入状态重新开始。</p>' +
    '<div class="linux-practice-shell"><div class="linux-practice-location" data-vpn-prompt></div>' +
    '<pre data-vpn-transcript role="log" aria-label="VPN 核验命令和输出" tabindex="0"></pre>' +
    '<form data-vpn-shell-form><label for="' + inputId + '">输入命令</label>' +
    '<input id="' + inputId + '" name="command" autocomplete="off" spellcheck="false" maxlength="240" placeholder="例如 vpn-demo status" required>' +
    '<button type="submit" class="btn btn-primary">运行</button></form></div>' +
    '<details><summary>逐条读懂命令和输出</summary><dl>' +
    '<dt><code>vpn-demo status</code></dt><dd><code>vpn-demo</code> 是课内的模拟客户端。<code>status</code> 查询隧道是否接入，并保留当前状态。</dd>' +
    '<dt><code class="practice-wrapped-code">' + curlExample + '</code></dt><dd><code>curl</code> 发出 HTTP 请求。<code>-i</code> 让状态行和响应头与正文一起显示。<code>--max-time 5</code> 限定最多等待 5 秒。最后一项是完整的 HTTPS 核验页地址。三次都用同一地址，才能将访问变化与 VPN 状态对应。</dd>' +
    '<dt><code>vpn-demo connect</code> 和 <code>vpn-demo disconnect</code></dt><dd><code>connect</code> 接入虚拟网络，<code>disconnect</code> 断开。每次操作后重复访问命令，从响应检查变化。</dd>' +
    '<dt>读结果</dt><dd><code>curl: (28)</code> 是等待超时，未收到 HTTP 响应。<code>200</code> 仍需核对标题和正文中的课程标记 <code>ROBOT-LAB-CHECK</code>，登录页也可以返回 200。<code>403</code> 表示访问被拒绝，<code>404</code> 表示目标路径不存在。</dd></dl></details>' +
    '<p class="muted">请求由站内虚拟网络处理。</p></section>';
}

export function createVpnSession(scenario = 0) {
  let connected = false;
  const during = scenario === 1 ? responses.login : scenario === 3 ? responses.denied : responses.course;
  return {
    prompt: () => 'student@vpn-lab:~$',
    run(input) {
      const command = input.trim();
      if (command === 'vpn-demo status') return '课程 VPN：' + (connected ? '已接入' : '未接入');
      if (command === 'vpn-demo connect') {
        if (connected) return '课程 VPN：已接入。保持当前会话。';
        connected = true;
        return '课程 VPN：已接入。请重新访问同一课程页面。';
      }
      if (command === 'vpn-demo disconnect') {
        connected = false;
        return '课程 VPN：已断开。请再次访问同一课程页面。';
      }
      const request = /^curl\s+(?:(-i)\s+)?(?:--max-time\s+([1-9]\d?)\s+)?(["']?)(https:\/\/course\.example\.test\/[a-zA-Z0-9_/.-]+)\3$/.exec(command);
      if (!request) return command.startsWith('curl') ? '模拟终端中的请求示例：' + curlExample
        : 'bash: 练习终端不支持这条命令。可用 vpn-demo status、connect、disconnect 和 curl。';
      const [, headers, seconds = '5', , target] = request;
      if (!connected) return 'curl: (28) Connection timed out after ' + Number(seconds) * 1000 + ' milliseconds\n未收到 HTTP 响应。';
      const [status, title, marker] = target === resource ? during : responses.missing;
      return (headers ? 'HTTP/1.1 ' + status + '\nContent-Type: text/html; charset=utf-8\n\n' : '') +
        '<title>' + title + '</title>\n<p>' + marker + '</p>';
    }
  };
}

export function bindVpnTerminal(box, onCommand) {
  return bindPracticeShell({
    form: box.querySelector('[data-vpn-shell-form]'),
    prompt: box.querySelector('[data-vpn-prompt]'),
    transcript: box.querySelector('[data-vpn-transcript]'),
    createSession: createVpnSession, onCommand,
    readyText: 'VPN 离线演练已就绪。'
  });
}
