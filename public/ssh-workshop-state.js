export const sshWorkshopVersion = 'ssh-lan-workshop-v2';
export const practiceHost = '192.168.1.106';
export const practiceLogin = 'ssh nvidia@' + practiceHost;
export const practiceHome = '/home/nvidia';
const trainingPassword = 'nvidia';
const modelFolders = ['sim2real_master-feature-master_and_slave', 'mihomo'];
const validName = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,39}$/;

export const shellEvent = (input, passwordMode) => passwordMode
  ? 'shell:' + (input === trainingPassword ? 'password-ok' : 'password-wrong')
  : 'shell:command:' + input.trim();
export const explorerPasswordEvent = input => 'view:' + (input === trainingPassword ? 'password-ok' : 'password-wrong');

export function createSshWorkshop() {
  let shell = 'local';
  let directory = practiceHome;
  let personalFolder = '';
  const files = new Map();
  let explorer = 'closed';
  const completed = new Set();

  function prompt() {
    if (shell === 'password') return 'nvidia@' + practiceHost + "'s password:";
    if (shell === 'local') return 'PS C:\\Users\\student>';
    const relative = directory.slice(practiceHome.length);
    return 'nvidia@minipi:~' + relative + '$';
  }

  function path(value) {
    if (value === '~' || value === '~/') return practiceHome;
    if (value === '..') return directory === practiceHome ? '' : practiceHome;
    if (value === '.') return directory;
    if (value.startsWith('~/')) return practiceHome + '/' + value.slice(2).replace(/\/$/, '');
    if (value.startsWith('/')) return value.replace(/\/$/, '');
    const relative = value.replace(/^\.\//, '').replace(/\/$/, '');
    return validName.test(relative) ? directory + '/' + relative : '';
  }

  function list(long) {
    if (directory === practiceHome) {
      completed.add('home-list');
      return [...modelFolders, personalFolder.split('/').at(-1)].filter(Boolean).map(name => (long ? 'drwxr-xr-x  ' : '') + name).join('\n');
    }
    if (directory === personalFolder) {
      if (long && [...files.values()].some(file => file.copied && file.renamed && file.executable)) completed.add('verify-mode');
      return [...files].map(([name, file]) => (long ? (file.executable ? '-rwxr-xr-x  ' : '-rw-r--r--  ') : '') + name).join('\n');
    }
    return directory.endsWith('/mihomo') ? 'config.yaml' : 'README.md\nlaunch\nsrc';
  }

  function remote(command) {
    if (command === 'exit') {
      shell = 'local';
      return 'logout\nConnection to ' + practiceHost + ' closed.';
    }
    if (command === 'pwd') {
      if (directory === personalFolder) completed.add('pwd');
      return directory;
    }
    if (command === 'whoami') return 'nvidia';
    if (/^ls(?:\s+-[al]{1,2})?$/.test(command)) return list(command.includes('l', 2));
    const navigation = /^(cd|mkdir)\s+([^\s]+)$/.exec(command);
    if (navigation) {
      const [, verb, location] = navigation;
      const target = path(location);
      const standardFolders = modelFolders.map(name => practiceHome + '/' + name);
      if (verb === 'cd') {
        if ([practiceHome, personalFolder, ...standardFolders].includes(target) && target) {
          directory = target;
          return '';
        }
        return 'cd: 找不到这个目录。用 ls 查看已有目录。';
      }
      const name = target.slice(practiceHome.length + 1);
      if (!target.startsWith(practiceHome + '/') || !validName.test(name) || standardFolders.includes(target)) {
        return 'mkdir: 请在 /home/nvidia 下新建一个以自己命名的目录。';
      }
      if (personalFolder) return target === personalFolder ? 'mkdir: 目录已存在。' : '本次练习只使用一个个人目录。';
      personalFolder = target;
      completed.add('mkdir');
      return '';
    }

    const write = /^(?:echo\s+(?:'([^']*)'|"([^"]*)"|([^>]+?))|printf\s+'%s\\n'\s+'([^']*)')\s*>\s*(\S+)$/.exec(command);
    const edit = /^(cp|mv|chmod|rm)\s+(\S+)(?:\s+(\S+))?$/.exec(command);
    const read = /^cat\s+(?:--\s+)?(\S+)$/.exec(command);
    if (!write && !edit && !read) return '练习命令：ls、pwd、mkdir、cd、echo、printf、cat、cp、mv、chmod +x、rm、exit。';
    if (directory !== personalFolder) return '请先进入自己的练习目录，再操作文件。系统目录保持只读。';
    const fileName = value => value?.replace(/^\.\//, '');
    if (write) {
      const name = fileName(write[5]);
      if (!validName.test(name)) return '请使用个人目录里的简单文件名。';
      files.set(name, {contents: (write[1] ?? write[2] ?? write[3] ?? write[4]).trim()});
      completed.add('write');
      return '';
    }
    if (read) {
      const file = files.get(fileName(read[1]));
      if (file) completed.add('read');
      return file ? file.contents : 'cat: 文件不存在。';
    }
    const [, operation, first, second] = edit;
    const source = fileName(operation === 'chmod' ? second : first);
    const file = files.get(source);
    if (!file) return operation + ': 找不到这个练习文件。';
    if (operation === 'rm' && !second) {
      files.delete(source);
      completed.add('rm');
      return '';
    }
    if (operation === 'chmod' && first === '+x') {
      file.executable = true;
      if (file.renamed) completed.add('chmod');
      return '';
    }
    const destination = fileName(second);
    if ((operation !== 'cp' && operation !== 'mv') || !destination || !validName.test(destination) || files.has(destination)) {
      return '请指定个人目录里一个新的简单文件名。';
    }
    if (operation === 'cp') {
      files.set(destination, {...file, copied:true});
      completed.add('cp');
    } else {
      files.delete(source);
      files.set(destination, {...file, renamed:true});
      if (file.copied) completed.add('mv');
    }
    return '';
  }

  function runShell(command) {
    if (shell === 'password') return '请在密码提示处输入课堂模拟口令。';
    if (shell === 'remote') return remote(command);
    if (command === practiceLogin) {
      shell = 'password';
      return '已找到模拟小派，请输入密码。';
    }
    return '在本机输入 ' + practiceLogin + ' 连接课堂模拟主机。';
  }

  function password(accepted) {
    if (shell !== 'password') return '请先连接模拟小派。';
    if (!accepted) return 'Permission denied, please try again.';
    shell = 'remote';
    directory = practiceHome;
    completed.add('ssh');
    return '已登录模拟小派。';
  }

  function runExplorer(action) {
    if (action === 'explorer' && explorer === 'closed') { explorer = 'explorer'; return '已打开远程资源管理器。'; }
    if (action === 'add' && explorer === 'explorer') { explorer = 'adding'; return '请输入 SSH 连接命令。'; }
    if (action.startsWith('host:') && explorer === 'adding') {
      if (action.slice(5).trim() !== practiceLogin) return '主机命令不匹配，请核对账号和机器人 IP。';
      explorer = 'host';
      return '已添加模拟主机。';
    }
    if (action === 'connect' && explorer === 'host') { explorer = 'password'; return '请输入模拟主机密码。'; }
    if (action === 'password-wrong' && explorer === 'password') return '密码错误。';
    if (action === 'password-ok' && explorer === 'password') { explorer = 'connected'; return '已建立模拟 VS Code 远程会话。'; }
    if (action === 'choose' && explorer === 'connected') { explorer = 'folder'; return '输入要打开的远程目录。'; }
    if (action.startsWith('folder:') && explorer === 'folder') {
      if (action.slice(7).trim().replace(/\/$/, '') !== practiceHome) return '请按题意先打开小派主目录。';
      explorer = 'home';
      completed.add('explorer-home');
      return '已打开 ' + practiceHome;
    }
    if (action === 'personal' && (explorer === 'home' || explorer === 'personal') && personalFolder) {
      explorer = 'personal';
      completed.add('explorer-personal');
      return '已查看个人目录 ' + personalFolder;
    }
    return '先完成上一步再继续。';
  }

  function apply(event) {
    if (event.startsWith('view:')) {
      const action = event.slice(5);
      const message = runExplorer(action);
      const label = action.startsWith('password-') ? '[密码已隐藏]' : action.replace(/^(?:folder:|host:)/, '');
      return {message, line:'[VS Code 模拟] ' + label + ' · ' + message};
    }
    const before = prompt();
    const raw = event.startsWith('shell:command:') ? event.slice(14).trim() : '';
    const message = raw ? runShell(raw) : password(event === 'shell:password-ok');
    const command = before.endsWith('password:') ? '[密码已隐藏]' : raw || '[登录提示]';
    return {message, line:before + ' ' + command + (message ? '\n' + message : '')};
  }

  return {
    apply, prompt,
    view: () => ({explorer, personalFolder, folderName:personalFolder.split('/').at(-1), files:[...files.keys()],
      homeFolders:modelFolders}),
    checks: () => [
      {title:'登录指定小派并用 ls 查看主目录', passed:completed.has('ssh') && completed.has('home-list')},
      {title:'建立个人目录并用 pwd 核对路径', passed:completed.has('mkdir') && completed.has('pwd')},
      {title:'在个人目录写入、读回、复制并重命名文件', passed:['write','read','cp','mv'].every(step => completed.has(step))},
      {title:'添加执行权限、列出结果并删除练习文件', passed:['chmod','verify-mode','rm'].every(step => completed.has(step)) &&
        [...files.values()].some(file => file.copied && file.renamed && file.executable)},
      {title:'在模拟 VS Code 中添加并连接主机，打开主目录并查看自己的文件', passed:completed.has('explorer-home') && completed.has('explorer-personal')}
    ]
  };
}

export function evaluateSshWorkshop(commands) {
  const workshop = createSshWorkshop();
  const answer = commands.map(command => workshop.apply(command).line).join('\n\n');
  const checks = workshop.checks();
  const passed = checks.every(check => check.passed);
  return {passed, checks, answer, feedback: passed ? 'SSH 通关通过。现在可以查看通关讲解。' :
    '下一项待完成：' + checks.find(check => !check.passed).title + '。'};
}

