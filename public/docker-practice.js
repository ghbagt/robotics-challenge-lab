import { bindPracticeShell } from './practice-shell.js';

const images = new Map([
  ['course-sensor:ready', {imageId: '1'.repeat(64), output: 'course sensor ready=1', code: 0}],
  ['course-sensor:fault', {imageId: '2'.repeat(64), output: 'course sensor ready=0\nsensor check failed', code: 1}],
  ['course-sensor:watch', {imageId: '3'.repeat(64), output: 'sensor watcher started', code: 0, persistent: true}]
]);
const platform = 'linux/amd64';
const optional = new Map([['--pull', 'never'], ['--network', 'none']]);
const listHeader = 'CONTAINER ID   IMAGE                 STATUS        NAMES';
const demoImage = 'course-sensor:ready';

export function createDockerSession() {
  const containers = new Map();
  let next = 1;
  let exitCode = 0;
  const ok = output => { exitCode = 0; return output; };
  const fail = (output, code = 1) => { exitCode = code; return output; };
  const makeId = () => String(next++).padStart(12, '0');
  const imageId = image => 'sha256:' + image.imageId;
  const lookup = name => containers.get(name) || [...containers.values()].find(container => container.id === name);
  function start(container) {
    const image = images.get(container.reference);
    container.output = image.output;
    container.code = image.code;
    container.state = image.persistent ? 'running' : 'exited';
    if (container.remove && container.state === 'exited') containers.delete(container.name);
    return image;
  }

  function create(args, run) {
    let name;
    let requestedPlatform = platform;
    let remove = false;
    let detached = false;
    while (args[0]?.startsWith('-')) {
      const flag = args.shift();
      if (flag === '--name') name = args.shift();
      else if (flag === '--platform') requestedPlatform = args.shift();
      else if (flag === '--rm' && run) remove = true;
      else if (flag === '-d' && run) detached = true;
      else if (flag === '--read-only') continue;
      else if (optional.has(flag) && args[0] === optional.get(flag)) args.shift();
      else return fail('docker: 练习终端不支持此选项：' + flag, 125);
    }
    const [reference, ...extras] = args;
    if (extras.length) return fail('docker: 运行选项应放在 IMAGE 之前。此练习使用镜像自带命令。', 125);
    if (!name || !/^[\w][\w.-]{0,39}$/.test(name)) return fail('docker: 请用 --name 为本次容器指定名称。', 125);
    if (!images.has(reference)) return fail('Error: No such image: ' + (reference || '(missing image)'), 125);
    if (requestedPlatform !== platform) return fail('镜像平台为 ' + platform + '，请求的平台是 ' + requestedPlatform + '。', 125);
    if (containers.has(name)) return fail('Error response from daemon: Conflict. The container name "/' + name + '" is already in use.', 125);
    if (run && images.get(reference).persistent && !detached) return fail('观察持续运行时，请为此练习镜像加 -d。', 125);
    const container = {id: makeId(), name, reference, remove, state: 'created', code: 0, output: ''};
    containers.set(name, container);
    if (!run) return ok(container.id);
    const image = start(container);
    if (detached) return ok(container.id);
    exitCode = image.code;
    return image.output;
  }

  return {
    prompt: () => 'student@docker-lab:~$',
    run(command) {
      if (command === 'echo $?') return ok(String(exitCode));
      const [docker, group, ...items] = command.split(/\s+/);
      if (docker !== 'docker') return fail('练习终端支持 Docker 生命周期命令和 echo $?', 127);
      if (group === 'run' || group === 'create') return create(items, group === 'run');
      if ((group === 'ps' && items.length <= 1 && (!items[0] || items[0] === '-a')) ||
          (group === 'container' && items[0] === 'ls' && items.length <= 2 && (!items[1] || items[1] === '-a'))) {
        const all = items.includes('-a');
        return ok([listHeader, ...[...containers.values()].filter(c => all || c.state === 'running').map(c =>
          [c.id, c.reference, c.state === 'exited' ? 'Exited (' + c.code + ')' : c.state === 'running' ? 'Up' : 'Created', c.name].join('   ')
        )].join('\n'));
      }
      if ((group === 'images' && !items.length) || (group === 'image' && items.length === 1 && items[0] === 'ls')) {
        return ok(['REPOSITORY      TAG      IMAGE ID', ...[...images].map(([reference, image]) =>
          reference.replace(':', '   ') + '   ' + image.imageId.slice(0, 12))].join('\n'));
      }
      if (group === 'image' && items.length === 2 && items[0] === 'inspect') {
        const image = images.get(items[1]);
        if (!image) return fail('Error: No such image: ' + items[1]);
        return ok(JSON.stringify([{Id: imageId(image), RepoTags: [items[1]], Os: 'linux', Architecture: 'amd64'}], null, 2));
      }
      const operation = group === 'container' ? items.shift() : group;
      if (['start', 'stop', 'logs', 'inspect', 'rm'].includes(operation) && items.length === 1) {
        const container = lookup(items[0]);
        if (!container) return fail('Error response from daemon: No such container: ' + items[0]);
        if (operation === 'logs') return ok(container.output);
        if (operation === 'inspect') return ok(JSON.stringify([{
          Id: container.id, Image: imageId(images.get(container.reference)),
          State: {Status: container.state, ExitCode: container.code}
        }], null, 2));
        if (operation === 'start') {
          if (container.state !== 'running') start(container);
          return ok(container.name);
        }
        if (operation === 'stop') {
          if (container.state === 'running') {
            container.state = 'exited';
            container.output += '\nsensor watcher stopped';
            if (container.remove) containers.delete(container.name);
          }
          return ok(container.name);
        }
        if (container.state === 'running') return fail('容器还在运行。先执行 docker stop ' + container.name + '。');
        containers.delete(container.name);
        return ok(container.name);
      }
      return fail('练习终端不支持这条 Docker 命令。请打开命令参考核对写法。', 125);
    }
  };
}

export function dockerTerminal() {
  return '<section data-docker-terminal><h4>Docker 生命周期终端</h4>' +
    '<p>用镜像创建一个容器，先看 Created，再启动并核对应用输出及退出码。最后用 --rm 重跑，检查容器列表和镜像列表。</p>' +
    '<div class="linux-practice-shell"><div class="linux-practice-location" data-docker-prompt></div>' +
    '<pre data-docker-transcript role="log" aria-label="Docker 命令和输出" tabindex="0"></pre>' +
    '<form data-docker-shell-form><label for="docker-sim-command">输入命令</label>' +
    '<input id="docker-sim-command" name="command" autocomplete="off" spellcheck="false" maxlength="260" placeholder="例如 docker image ls" required>' +
    '<button type="submit" class="btn btn-primary">运行</button></form></div>' +
    '<details><summary>命令参考</summary><pre class="training-code">docker image ls\n' +
    'docker create --name sensor-a ' + demoImage + '\ndocker ps -a\ndocker start sensor-a\ndocker logs sensor-a\n' +
    'docker inspect sensor-a\ndocker rm sensor-a\ndocker run --rm --name sensor-b ' + demoImage +
    '\necho $?\ndocker ps -a\ndocker image inspect ' + demoImage + '</pre>' +
    '<p>持续运行可用 <code>docker run -d --name watch course-sensor:watch</code>，随后 <code>docker stop watch</code>。用 <code>course-sensor:fault</code> 对照非零退出。</p></details>' +
    '<p class="muted">本页使用预置模拟镜像。OCI 对照中的归档另用于核对内容摘要。正式容器记录在课程分配的环境中取得。</p></section>';
}

export function bindDockerTerminal(box) {
  return bindPracticeShell({
    form: box.querySelector('[data-docker-shell-form]'),
    prompt: box.querySelector('[data-docker-prompt]'),
    transcript: box.querySelector('[data-docker-transcript]'),
    createSession: createDockerSession,
    readyText: 'Docker 离线演练已就绪。可以输入 docker image ls。'
  });
}

export function ociTerminal() {
  return '<section data-oci-terminal><h4>输入 OCI 核对命令</h4>' +
    '<p>先比较两份归档，再分别检查平台、压缩层摘要和 DiffID。用样例文本重建一份，核对归档摘要是否一致。</p>' +
    '<div class="linux-practice-shell"><div class="linux-practice-location" data-oci-prompt></div>' +
    '<pre data-oci-transcript role="log" aria-label="OCI 核对命令和输出" tabindex="0"></pre>' +
    '<form data-oci-shell-form><label for="oci-command">输入命令</label>' +
    '<input id="oci-command" name="command" autocomplete="off" spellcheck="false" maxlength="220" placeholder="例如 python3 oci_lab.py compare" required>' +
    '<button type="submit" class="btn btn-primary">运行</button></form></div>' +
    '<details><summary>OCI 命令参考</summary><pre class="training-code">python3 oci_lab.py compare\n' +
    'python3 oci_lab.py inspect fixtures/baseline.oci.tar --platform linux/amd64\n' +
    'python3 oci_lab.py inspect fixtures/baseline.oci.tar --platform linux/arm64\n' +
    'python3 oci_lab.py build fixtures/observation-a.txt own-a.oci.tar\n' +
    'sha256sum fixtures/baseline.oci.tar own-a.oci.tar</pre></details>' +
    '<p>终端回放在用课包的计算结果。重建支持课包中两份固定文本。</p></section>';
}

export function bindOciTerminal(box, getReport) {
  const terminal = box.querySelector('[data-oci-terminal]');
  const fixtures = ['fixtures/baseline.oci.tar', 'fixtures/variant.oci.tar'];
  const inputs = ['fixtures/observation-a.txt', 'fixtures/observation-b.txt'];
  const changedKeys = ['manifest_digest', 'config_digest', 'layer_blob_digest', 'layer_diff_id', 'observation_sha256'];
  const json = record => JSON.stringify(record, null, 2);
  const error = message => 'OCI exercise failed: ' + message;
  return bindPracticeShell({
    form: terminal.querySelector('[data-oci-shell-form]'),
    prompt: terminal.querySelector('[data-oci-prompt]'),
    transcript: terminal.querySelector('[data-oci-transcript]'),
    readyText: '输入 python3 oci_lab.py compare 核对两份归档。',
    createSession: () => {
      const rebuilt = new Map();
      return {
        prompt: () => 'student@docker-lab:~/foundations$',
        run(command) {
          const report = getReport();
          if (!report) return '课包数据尚未就绪。可收起并重新展开对照。';
          const find = path => rebuilt.get(path) ?? report.samples[fixtures.indexOf(path)];
          const words = command.split(/\s+/);
          if (words[0] === 'ls' && words.length === 1) return ['fixtures', 'oci_lab.py', ...rebuilt.keys()].join('  ');
          if (words[0] === 'ls' && words.length === 2 && words[1] === 'fixtures') {
            return [...fixtures, ...inputs].map(path => path.slice('fixtures/'.length)).join('  ');
          }
          if (words[0] === 'sha256sum' && words.length > 1) return words.slice(1).map(path => {
            const digest = find(path)?.archive_sha256;
            return digest ? digest.replace('sha256:', '') + '  ' + path : 'sha256sum: ' + path + ': No such file or directory';
          }).join('\n');
          const python = words.shift();
          if (!['python3', 'py'].includes(python) || (python === 'py' && !['-3', '-3.12'].includes(words.shift()))) {
            return '可输入 ls、sha256sum 或 python3 oci_lab.py。';
          }
          if (words[0] === '-B') words.shift();
          const [script, action, ...args] = words;
          if (script !== 'oci_lab.py') return '请运行课包中的 oci_lab.py。';
          if (action === 'compare' && args.length <= 2) {
            if (!args.length) return json(report);
            const samples = fixtures.map((path, index) => find(args[index] ?? path));
            if (samples.some(item => !item)) return error('Archive not found');
            return json({
              scope: report.scope,
              same_reference: samples[0].reference === samples[1].reference,
              same_platform: samples[0].platform === samples[1].platform,
              changed: changedKeys.filter(key => samples[0][key] !== samples[1][key]),
              samples
            });
          }
          if (action === 'inspect' && (args.length === 1 || (args.length === 3 && args[1] === '--platform'))) {
            const sample = find(args[0]);
            if (!sample) return error('Archive not found: ' + args[0]);
            const target = args[2] ?? 'linux/amd64';
            if (target !== sample.platform) return error('Archive platform is ' + sample.platform + ', expected ' + target);
            return json(sample);
          }
          if (action === 'build' && args.length === 2) {
            const sample = report.samples[inputs.indexOf(args[0])];
            if (!sample) return error('Sample text not found: ' + args[0]);
            if (find(args[1])) return error('Output already exists: ' + args[1]);
            if (!/^[\w-]{1,48}\.oci\.tar$/.test(args[1])) return error('Choose a new .oci.tar file name in this directory');
            rebuilt.set(args[1], sample);
            return json(sample);
          }
          return '用法：oci_lab.py compare、inspect 归档 [--platform 平台] 或 build 样例文本 新归档';
        }
      };
    }
  });
}
