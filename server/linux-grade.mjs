import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { containerLauncher } from './container-engine.mjs';

const engine = process.env.LINUX_GRADER_ENGINE || process.env.ROS1_GRADER_ENGINE;
const launcher = containerLauncher(engine);
const image = 'docker.io/library/python@sha256:1475c4f5b6bcb7d35e57661d6f5d7429ec4041275633c15f2b49350ac898276d';
const worker = readFileSync(new URL('./linux-grader.py', import.meta.url), 'utf8');
const execution = {
  backend: 'bash-container', engine, image,
  contextSha256: createHash('sha256').update(worker).digest('hex')
};
let running = false;
let lastState;

const stopPrefix = 'STOP ';
const makeCase = (id, title, inputDir, outputDir, lines, existingOutput = false) => {
  const stopped = lines.filter(line => line.startsWith(stopPrefix));
  return {
    id, title, inputDir, outputDir, existingOutput,
    input: lines.map(line => line + '\n').join(''),
    stops: stopped.map(line => line + '\n').join(''),
    summary: 'stop_count=' + stopped.length + '\n'
  };
};
export const linuxLogRule = {
  inputFile: 'actions.log', stopFile: 'stops.txt', summaryFile: 'summary.txt',
  stopPrefix, mode: 0o600,
  cases: [
    makeCase('quoted-paths', '含空格的目录与多条停车记录', 'session alpha', 'report alpha', [
      'FORWARD warm-up', 'STOP bumper pressed', 'TURN right', 'STOP end of trial'
    ]),
    makeCase('no-stops', '零停车记录', 'session beta', 'report beta', [
      'FORWARD steady', 'STATUS next action STOP', 'STOPPED diagnostic', 'RESTART approved'
    ]),
    makeCase('existing-report', '已有旧报告、大小写与重复记录', 'session gamma', 'report gamma', [
      'stop lowercase', 'STOP wheel stall', ' STOP leading space', 'STOP wheel stall',
      'STOP', '', 'STOP course complete'
    ], true)
  ]
};

const practiceRule = {
  ...linuxLogRule,
  cases: [
    makeCase('practice-report', '公开练习 · 两条停车行', 'bench notes', 'practice report', [
      'FORWARD course start', 'STOP bumper hit', 'TURN left', 'STOP end of run', 'STOPPED motor armed'
    ]),
    makeCase('practice-empty', '公开练习 · 零匹配', 'bench empty', 'practice empty report', [
      'FORWARD course start', 'STOPPED motor armed', 'NOTE STOP requested'
    ])
  ]
};

export function bashGraderStatus() {
  if (!launcher) return { state: 'disabled' };
  if (running) return { state: 'busy' };
  return lastState || { state: 'unconfirmed' };
}

function launch(args, input, milliseconds) {
  const [bin, prefix] = launcher;
  return new Promise(resolve => {
    const child = spawn(bin, [...prefix, ...args], {
      windowsHide: true, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'ignore']
    });
    let output = '';
    let interrupted = false;
    function stop() {
      interrupted = true;
      child.kill();
    }
    const timer = setTimeout(stop, milliseconds);
    child.stdout.setEncoding('utf8').on('data', chunk => {
      if (interrupted) return;
      output += chunk;
      if (output.length > 8192) stop();
    });
    if (child.stdin) {
      child.stdin.on('error', () => {});
      child.stdin.end(input);
    }
    child.on('error', () => { interrupted = true; });
    child.on('close', code => {
      clearTimeout(timer);
      resolve(code === 0 && !interrupted ? output : null);
    });
  });
}

function fromReport(report, sample) {
  const issues = [];
  if (report.exitCode === null) issues.push('脚本超过单组运行时限');
  else if (report.exitCode !== 0) issues.push('脚本以退出码 ' + report.exitCode + ' 结束');
  if (!report.source) issues.push('输入 actions.log 内容发生变化或无法读取');
  if (!report.directory) issues.push('没有找到指定的输出目录');
  else {
    if (!report.copy) issues.push('输出 actions.log 缺失或与原文件不同');
    else if (!report.mode) issues.push('输出 actions.log 的权限应为 600');
    if (!report.stops) issues.push('stops.txt 应逐行保留以 STOP 后接空格开头的原记录');
    if (!report.summary) issues.push('summary.txt 应是 ' + sample.summary.trim() + '，末尾换行');
  }
  const passed = issues.length === 0;
  return { id: sample.id, title: sample.title, passed, feedback: passed
    ? '已核对输入原件、报告文件、权限 600 与 ' + sample.summary.trim() + '。' : issues.join('；') + '。' };
}

export async function gradeBash(source, rule = linuxLogRule) {
  if (!launcher || running) return { available: false, feedback: 'Bash 隔离评测暂不可用，请稍后重试。' };
  running = true;
  const name = 'whu-bash-' + randomUUID();
  let output;
  try {
    output = await launch([
      'run', '--name', name, '--rm', '-i', '--pull=never', '--network=none', '--ipc=private',
      '--read-only', '--cap-drop=ALL', '--cap-add=SETUID', '--cap-add=SETGID', '--cap-add=CHOWN',
      '--cap-add=DAC_OVERRIDE', '--cap-add=KILL', '--security-opt=no-new-privileges',
      '--memory=96m', '--memory-swap=96m', '--cpus=1', '--pids-limit=48',
      '--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=12m,mode=1777',
      '--log-driver=none', '--user=0:0', '--entrypoint=/usr/bin/timeout', image,
      '--signal=KILL', '9s', '/usr/local/bin/python3', '-I', '-S', '-B', '-c', worker
    ], JSON.stringify({ source, rule }), 17000);
  } finally {
    if (output === null) await launch(['rm', '--force', name], undefined, 5000);
    running = false;
  }
  let reports;
  try { reports = JSON.parse(output); } catch { /* Failed to obtain a complete container report. */ }
  const cases = rule.cases;
  if (!Array.isArray(reports) || reports.length !== cases.length ||
      !cases.every((sample, index) => reports[index]?.id === sample.id)) {
    lastState = { state: 'unavailable', observedAt: new Date().toISOString() };
    return { available: false, feedback: 'Bash 隔离环境未返回文件检查结果，请稍后重试。' };
  }
  lastState = { state: 'responding', observedAt: new Date().toISOString() };
  const checks = cases.map((sample, index) => fromReport(reports[index], sample));
  const passed = checks.every(check => check.passed);
  return { passed, checks, execution, feedback: passed
    ? 'Bash 脚本生成的文件、权限和统计通过了全部' + (cases.length === 3 ? '三' : '两') + '组实测。'
    : '请按案例反馈核对路径、权限和报告内容。' };
}

export function runBashPractice(source) {
  return gradeBash(source, practiceRule);
}
