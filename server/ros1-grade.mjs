import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { containerLauncher } from './container-engine.mjs';

const engine = process.env.ROS1_GRADER_ENGINE;
const launcher = containerLauncher(engine);
const image = 'docker.io/library/ros@sha256:4c1435fd85be3edde3820f0d132ab30a6b030209dce4fa3ac428a2aa5a763caf';
const observer = readFileSync(new URL('./ros1-observer.py', import.meta.url), 'utf8');
const studentEntry = 'import sys; source = sys.stdin.read(); exec(compile(source, "submission.py", "exec"), {"__name__": "__main__", "__file__": "submission.py"})';
const sha = (data) => createHash('sha256').update(data).digest('hex');
const execution = {
  backend: 'ros1-container', engine, image,
  contextSha256: sha(observer + '\n' + studentEntry)
};
const isolation = [
  '--pull=never', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges',
  '--user=65534:65534', '--ipc=private', '--memory=256m', '--memory-swap=256m', '--cpus=1', '--pids-limit=64',
  '--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=16m,mode=1777',
  '--env=ROS_HOME=/tmp', '--env=ROS_LOG_DIR=/tmp/ros-log', '--env=HOME=/tmp',
  '--env=ROS_MASTER_URI=http://127.0.0.1:11371', '--env=ROS_HOSTNAME=127.0.0.1',
  '--env=HTTP_PROXY=', '--env=HTTPS_PROXY=', '--env=ALL_PROXY=', '--env=http_proxy=', '--env=https_proxy=', '--env=all_proxy=',
  '--entrypoint=/ros_entrypoint.sh'
];
let running = false;
let lastState;

export const ros1Rule = {
  topic: '/minipi_lab/assessment_twist',
  messageType: 'geometry_msgs/Twist',
  fields: [['linear', 'x', 0.05], ['linear', 'y', -0.02], ['linear', 'z', 0.03],
    ['angular', 'x', 0.10], ['angular', 'y', -0.08], ['angular', 'z', 0.12]],
  targetHz: 30, minHz: 27, maxHz: 33, sampleSeconds: 3, minSpan: 2.7, maxGap: 0.2, absoluteTolerance: 1e-6
};

const practiceRule = {
  ...ros1Rule,
  topic: '/minipi_lab/practice_twist',
  fields: [['linear', 'x', 0.04], ['linear', 'y', 0], ['linear', 'z', 0],
    ['angular', 'x', 0], ['angular', 'y', 0], ['angular', 'z', -0.2]],
  targetHz: 10, minHz: 9, maxHz: 11
};

export function ros1GraderStatus() {
  if (!launcher) return { state: 'disabled' };
  if (running) return { state: 'busy' };
  return lastState || { state: 'unconfirmed' };
}

function launch(args, input, seconds, onLine) {
  const [command, prefix] = launcher;
  const child = spawn(command, [...prefix, ...args], {
    windowsHide: true, stdio: [input === undefined ? 'ignore' : 'pipe', onLine ? 'pipe' : 'ignore', 'ignore']
  });
  return new Promise(resolve => {
    let output = '';
    let settled = false;
    const finish = code => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(code);
    };
    const timer = setTimeout(() => { child.kill(); finish(null); }, seconds * 1000);
    child.on('error', () => finish(null));
    child.on('close', code => finish(code));
    if (child.stdin) {
      child.stdin.on('error', () => {});
      child.stdin.end(input);
    }
    if (child.stdout) {
      child.stdout.setEncoding('utf8').on('data', chunk => {
        output += chunk;
        if (output.length > 16384) { child.kill(); finish(null); return; }
        let newline;
        while ((newline = output.indexOf('\n')) !== -1) {
          onLine(output.slice(0, newline).trim());
          output = output.slice(newline + 1);
        }
      });
    }
  });
}

function gradeReport(report, rule) {
  const count = report.count;
  const registered = report.types.length > 0 || count > 0;
  const checks = [
    { id: 'topic', title: rule.topic, passed: registered,
      feedback: registered ? '检测到此话题的发布端。' : '没有观察到指定话题的发布端。请检查节点启动及话题名。' },
    { id: 'type', title: rule.messageType, passed: count > 0 && report.types.every(type => type === rule.messageType),
      feedback: count > 0 ? '独立订阅端收到并解析了 Twist。' :
        report.types.length ? '发现发布类型 ' + report.types.join('、') + '，尚未收到可解码的 Twist。' : '尚未收到可解码的 Twist。' },
    ...rule.fields.map(([group, axis, value], index) => {
      const wrong = report.mismatches[index];
      return { id: group + '-' + axis, title: group + '.' + axis,
        passed: count > 0 && wrong === null,
        feedback: count === 0 ? '等待有效消息。' : wrong === null
          ? '采样值均匹配 ' + value + '。' : '期望 ' + value + '，收到 ' + wrong + '。' };
    }),
    { id: 'frequency', title: '持续接收约 ' + rule.targetHz + ' Hz',
      passed: !report.overflow && report.hz >= rule.minHz && report.hz <= rule.maxHz &&
        report.span >= rule.minSpan && report.longestGap <= rule.maxGap,
      feedback: report.hz === null ? '有效消息不足，无法估计频率。' :
        '收到 ' + count + ' 帧，实测 ' + report.hz.toFixed(2) + ' Hz，覆盖 ' + report.span.toFixed(2) +
        ' s，最大帧间隔 ' + (report.longestGap * 1000).toFixed(0) + ' ms。' }
  ];
  const passed = checks.every(check => check.passed);
  return { passed, checks, execution, feedback: passed
    ? 'ROS 1 独立订阅端已核对话题、Twist 六个分量和 ' + rule.targetHz + ' Hz 持续收包。'
    : '请根据接收证据核对话题、类型、字段值和发布循环。' };
}

export async function gradeRos1(source, rule = ros1Rule) {
  if (!launcher || running) return { available: false, feedback: 'ROS 1 隔离评测暂不可用，请稍后重试。' };
  running = true;
  const name = 'whu-ros1-' + randomUUID();
  const sender = name + '-publisher';
  let ready = false;
  let report;
  let studentJob;
  let studentExit;
  const observed = Promise.withResolvers();
  try {
    const prefix = ['run', '--rm', '-i', ...isolation];
    const rules = 'import json\nRULE = json.loads(' + JSON.stringify(JSON.stringify(rule)) + ')\n';
    const receiver = launch([...prefix, '--name', name, '--network=none', image,
      'timeout', '--signal=KILL', '17s', 'python3', '-u', '-B', '-'], rules + observer, 23, line => {
      let value;
      try { value = JSON.parse(line); } catch { return; }
      if (value?.ready === true && !ready) {
        ready = true;
        studentJob = launch([...prefix, '--name', sender, '--network=container:' + name,
          '--log-driver=none', image, 'timeout', '--signal=KILL', '13s', 'python3', '-u', '-s', '-B', '-c', studentEntry], source, 18)
          .then(code => { studentExit = code; });
      } else if (value && Number.isInteger(value.count) && Array.isArray(value.mismatches) && Array.isArray(value.types)) {
        report = value;
        observed.resolve();
      }
    });
    await Promise.race([receiver, observed.promise]);
    if (!report) {
      lastState = { state: 'unavailable', observedAt: new Date().toISOString() };
      return { available: false, feedback: 'ROS 1 隔离评测环境未返回接收证据，请稍后重试。' };
    }
    lastState = { state: 'responding', observedAt: new Date().toISOString() };
    const result = gradeReport(report, rule);
    if (!result.passed && !report.count && typeof studentExit === 'number' && studentExit !== 0) {
      result.feedback = '提交的 Python 节点提前退出。请在 Noetic 中检查导入、启动入口和发布循环，再按逐项反馈重试。';
    }
    return result;
  } finally {
    if (studentJob) await launch(['rm', '--force', sender], undefined, 6);
    await launch(['rm', '--force', name], undefined, 6);
    running = false;
  }
}

export function runRos1Practice(source) {
  return gradeRos1(source, practiceRule);
}
