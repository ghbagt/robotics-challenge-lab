import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { gradeRobotRoute } from './robot-route.mjs';
import { runPythonWasm, wasmRuntime } from './python-wasm.mjs';
import { gradeRos1, ros1GraderStatus, ros1Rule } from './ros1-grade.mjs';
import { gradeBash, linuxLogRule } from './linux-grade.mjs';
import { motionPlanExercise, motionPlanPublicExercise } from './python-motion-assessment.mjs';
import { competitionExercises, hasCompetitionPractice } from './competition-python.mjs';

const pythonBackend = process.env.GRADER_BACKEND || (process.env.GRADER_DOCKER === 'true' ? 'docker' : 'disabled');
const pythonEnabled = ['docker', 'wasm'].includes(pythonBackend);
export const configuredPythonBackend = pythonEnabled ? pythonBackend : 'disabled';
const image = process.env.GRADER_IMAGE || 'python:3.12-alpine';
const pythonSlots = 2;
const observationLifetime = 120_000;
const dockerHarness = [
  'import json, sys',
  'request = json.load(sys.stdin)',
  'scope = {}',
  'exec(compile(request["source"], "submission.py", "exec"), scope)',
  'result = [scope[request["name"]](*case) for case in request["cases"]]',
  'print(json.dumps(result, allow_nan=False))'
].join('\n');
const dockerExecution = { backend: 'docker', image, contextSha256: createHash('sha256').update(dockerHarness).digest('hex') };
let running = 0;
let practiceRunning = false;
let pythonObservation;
const exercises = {
  ...competitionExercises,
  'motion-plan': motionPlanExercise,
  'motion-plan-public': motionPlanPublicExercise,
  travel: {
    name: 'travel',
    cases: [[0.05, 0.8], [-0.15, 4], [0, 3.3], [2.75, 0.4], [1.1, 0]],
    titles: ['小数速度与时长', '负速度和方向', '零速度', '小数位移', '零时长'],
    expected: ([speed, time]) => speed * time,
    absoluteErrorBelow: 1e-8,
    pass: '速度、时长和零值用例全部通过',
    fail: '至少一个返回值有误，请检查单位、零值和速度符号'
  },
  'rookie-angular-z': {
    name: 'angular_z',
    cases: [[0, false], [30, false], [-45, false], [180, false], [0.25, false], [60, true], [-90, true]],
    titles: ['静止目标', '正向角速度', '反向角速度', '半圈每秒', '小数角速度', '停止覆盖正向指令', '停止覆盖反向指令'],
    expected: ([degrees, stopped]) => stopped ? 0 : degrees * Math.PI / 180,
    absoluteErrorBelow: 1e-8,
    pass: '角速度换算、正反方向及停止覆盖全部通过',
    fail: '核对弧度换算、角速度符号和停止时返回零的条件'
  },
  decision: {
    name: 'decide',
    cases: [
      [false, 1, 0.52], [false, -0.38, 0.14], [true, -0.24, 1.05], [true, 0.33, 0.17],
      [true, -0.10, 0.31], [true, 0.10, 0.31], [true, 0.04, 0.30], [true, 0, 0.22]
    ],
    titles: ['目标丢失', '目标丢失时的优先级', '向左修正', '向右修正优先级', '左偏移边界', '右偏移边界', '停车距离边界', '对齐后的近距离停车'],
    hints: [
      '先判断 visible，目标丢失时即返回 search。',
      '目标已经丢失。旧偏差或距离无法触发转向、前进和停车。',
      '偏差严格小于 -0.1 时，先返回 turn_left。',
      '即使已接近停车距离，右偏时也必须先返回 turn_right。',
      '偏差恰为 -0.1 时属于已对齐。检查 < 和 <= 的区别。',
      '偏差恰为 +0.1 时属于已对齐。检查 > 和 >= 的区别。',
      '已对齐且距离恰为 0.30 m 时应返回 stop。',
      '已对齐且距离小于 0.30 m，应返回 stop。'
    ],
    expected: ([visible, offset, distance]) =>
      !visible ? 'search' : offset < -0.1 ? 'turn_left' : offset > 0.1 ? 'turn_right' : distance > 0.3 ? 'forward' : 'stop',
    pass: '失去目标、方向修正、接近、停车和边界值用例全部通过',
    fail: '至少一个决策不符合验收规则，请复查判断优先级和阈值边界'
  }
};

const exerciseFor = lesson => lesson.id === 'python-function' ? 'travel' : lesson.assessment?.exercise;
const runtimeUnavailable = outcome => outcome.unavailable || [125, 126, 127].includes(outcome.code);

const pythonCaseId = (exercise, index) => (exercise.replayCount ? 'program-case-' : 'case-') + (index + 1);

function pythonRule(exerciseId) {
  const exercise = exercises[exerciseId];
  return {
    exercise: exerciseId, functionName: exercise.name,
    comparison: exercise.recordResult ? { type: 'record', numericThreshold: exercise.absoluteErrorBelow, keys: 'exact' }
      : exercise.absoluteErrorBelow === undefined ? { type: 'exact' }
        : { type: 'absoluteErrorBelow', threshold: exercise.absoluteErrorBelow },
    cases: exercise.cases.map((input, index) => ({ id: pythonCaseId(exercise, index), title: exercise.titles[index],
      arguments: input, expected: exercise.expected(input, index) }))
  };
}

export function assessmentRuleInputs(lesson) {
  if (lesson.assessment?.type === 'robot_route') return { simulation: lesson.simulation };
  if (lesson.assessment?.type === 'bash' && lesson.assessment.exercise === 'linux-log') return { bash: linuxLogRule };
  if (hasCompetitionPractice(lesson)) return { competitionPython: pythonRule(lesson.id) };
  if (lesson.assessment?.type !== 'python') return {};
  const id = exerciseFor(lesson);
  if (id === 'ros1-publish') return { ros1: ros1Rule };
  if (!Object.hasOwn(exercises, id)) return {};
  return { python: pythonRule(id) };
}

export function pythonGraderStatus(lesson) {
  if (exerciseFor(lesson) === 'ros1-publish') return ros1GraderStatus();
  if (!Object.hasOwn(exercises, exerciseFor(lesson))) return { state: 'not_configured' };
  if (!pythonEnabled) return { state: 'disabled' };
  const runtime = pythonBackend === 'wasm' ? wasmRuntime() : null;
  if (pythonBackend === 'wasm' && !runtime) return { state: 'unavailable' };
  if (running >= pythonSlots) return { state: 'busy' };
  const age = Date.now() - (pythonObservation?.at ?? 0);
  if (!pythonObservation || pythonObservation.execution !== (runtime?.execution || dockerExecution) || age < 0 || age > observationLifetime) {
    return { state: 'unconfirmed' };
  }
  return { state: pythonObservation.state, observedAt: new Date(pythonObservation.at).toISOString() };
}

function runCommand(args, input, timeout, limit = 8192) {
  return new Promise((resolve) => {
    let output = '';
    let settled = false;
    const child = spawn('docker', args, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    const settle = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => { child.kill(); settle({ code: null, timedOut: true }); }, timeout);
    child.on('error', () => settle({ code: null, unavailable: true }));
    child.on('close', (code) => settle({ code, output }));
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      output += chunk;
      if (output.length > limit) { child.kill(); settle({ code: null, overflow: true }); }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

function pythonValueMatches(actual, expected, threshold) {
  if (typeof expected !== 'number' || threshold === undefined) return actual === expected;
  return typeof actual === 'number' && Math.abs(actual - expected) < threshold;
}

function pythonRecordIssue(actual, expected, threshold) {
  if (!actual || typeof actual !== 'object' || Array.isArray(actual)) return '请返回题目指定的字典。';
  const keys = Object.keys(expected);
  const missing = keys.filter(key => !Object.hasOwn(actual, key));
  if (missing.length) return '缺少字段 ' + missing.join('、') + '。';
  if (Object.keys(actual).length !== keys.length) return '返回中有题目未要求的字段。';
  const wrong = keys.filter(key => !pythonValueMatches(actual[key], expected[key], threshold));
  return wrong.length ? '核对 ' + wrong.join('、') + ' 的数值和类型。' : '';
}

export function gradePythonOutput(exerciseId, outcome) {
  if (!Object.hasOwn(exercises, exerciseId)) return { available: false, feedback: '该实作的评测尚未配置' };
  if (runtimeUnavailable(outcome)) return { available: false, feedback: '隔离评测服务未就绪，请联系管理员' };
  if (outcome.timedOut) return { passed: false, feedback: '执行超时。请检查循环结束条件，并移除等待输入的操作。' };
  if (outcome.overflow) return { passed: false, feedback: '运行输出超过限制。请减少调试打印并通过 return 返回结果。' };
  if (outcome.code !== 0) return { passed: false, feedback: '程序执行失败。请检查函数的名称、参数、语法与返回值。' };
  const exercise = exercises[exerciseId];
  const result = decodeJson(outcome.output?.trim().split('\n').at(-1));
  if (!Array.isArray(result) || result.length !== exercise.cases.length) {
    return { passed: false, feedback: '评测未取得有效结果，请检查函数的 return 语句' };
  }
  const checks = exercise.cases.map((input, index) => {
    const expected = exercise.expected(input, index);
    const actual = result[index];
    const check = { id: pythonCaseId(exercise, index), title: exercise.titles[index] };
    const hint = exercise.hints?.[index];
    if (exercise.recordResult) {
      const issue = pythonRecordIssue(actual, expected, exercise.absoluteErrorBelow);
      return { ...check, passed: !issue, feedback: issue ? issue + (hint || '') : '返回字段均匹配。' };
    }
    const passed = pythonValueMatches(actual, expected, exercise.absoluteErrorBelow);
    return { ...check, passed, ...(!passed && hint ? {
      feedback: (exercise.returnHint ?? (typeof actual === 'string' ? '' : '请用 return 返回题目指定的动作字符串。')) + hint
    } : {}) };
  });
  const passed = checks.every(check => check.passed);
  const replay = exercise.replayCount ? exercise.cases.slice(0, exercise.replayCount).map((args, index) => ({
    title: exercise.titles[index], arguments: args, expected: exercise.expected(args, index), actual: result[index], passed: checks[index].passed
  })) : undefined;
  return { passed, feedback: passed ? exercise.pass : exercise.fail, checks, ...(replay ? { replay } : {}) };
}

async function runDockerPython(request, imageReference = image) {
  const id = 'whu-grade-' + randomUUID();
  const args = [
    'run', '--pull=never', '--rm', '--name', id, '-i', '--network=none',
    '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges=true', '--user=65534:65534',
    '--pids-limit=24', '--memory=96m', '--memory-swap=96m', '--cpus=0.5',
    '--ulimit=nofile=64:64', '--log-driver=none', imageReference,
    'python', '-I', '-S', '-B', '-c', dockerHarness
  ];
  try {
    return await runCommand(args, JSON.stringify(request), 6000);
  } finally {
    await runCommand(['rm', '-f', id], '', 3000);
  }
}

export async function checkPythonGrader() {
  const backend = configuredPythonBackend;
  const empty = { backend, checks: [], artifactSha256: null, runtimeSha256: null, runnerSha256: null };
  if (!pythonEnabled) return { ...empty, status: 'disabled' };
  if (running >= pythonSlots) return { ...empty, status: 'busy' };
  running += 1;
  try {
    const runtime = backend === 'wasm' ? wasmRuntime() : null;
    if (backend === 'wasm' && !runtime) return { ...empty, status: 'unavailable' };
    let imageReference;
    if (backend === 'docker') {
      const inspected = await runCommand(['image', 'inspect', '--format', '{{.Id}}', '--', image], '', 3000);
      imageReference = inspected.output?.trim();
      if (inspected.code !== 0 || !/^sha256:[a-f0-9]{64}$/.test(imageReference || '')) return { ...empty, status: 'unavailable' };
    }
    const checks = [];
    const evidence = { backend, checks, artifactSha256: runtime?.execution.artifactSha256 || imageReference?.slice(7),
      runtimeSha256: runtime?.execution.nativeSha256 || null,
      runnerSha256: runtime?.execution.workerSha256 || dockerExecution.contextSha256 };
    const { name, cases } = exercises.travel;
    for (const [id, source, expectedPass] of [
      ['correct', 'def travel(speed, time):\n    return speed * time\n', true],
      ['incorrect', 'def travel(speed, time):\n    return 0\n', false],
    ]) {
      const request = { name, cases, source };
      const outcome = runtime ? await runPythonWasm(runtime, request) : await runDockerPython(request, imageReference);
      if (runtimeUnavailable(outcome)) return { ...evidence, status: 'unavailable' };
      const graded = gradePythonOutput('travel', outcome);
      const answered = graded.checks?.length === cases.length;
      checks.push({ id, passed: answered && graded.passed === expectedPass, cases: answered ? cases.length : 0 });
    }
    return { ...evidence, status: checks.every(check => check.passed) ? 'passed' : 'failed' };
  } finally {
    running -= 1;
  }
}

async function gradePython(exerciseId, source) {
  if (!pythonEnabled || running >= pythonSlots) return { available: false, feedback: '隔离评测暂不可用，请联系管理员或稍后重试' };
  const runtime = pythonBackend === 'wasm' ? wasmRuntime() : null;
  if (pythonBackend === 'wasm' && !runtime) return gradePythonOutput(exerciseId, { unavailable: true });
  const { name, cases } = exercises[exerciseId];
  const request = { name, source, cases };
  const execution = runtime?.execution || dockerExecution;
  running += 1;
  try {
    const outcome = runtime ? await runPythonWasm(runtime, request) : await runDockerPython(request);
    if (runtimeUnavailable(outcome)) pythonObservation = { state: 'unavailable', execution, at: Date.now() };
    else if (runtime || outcome.code === 0) pythonObservation = { state: 'responding', execution, at: Date.now() };
    return { ...gradePythonOutput(exerciseId, outcome), execution };
  } finally {
    running -= 1;
  }
}

export const gradeCompetitionPython = (lesson, source) => gradePython(lesson.id, source);
export const runMotionPlanPractice = source => gradePython('motion-plan-public', source);

// The source to run travels as a case argument. The sandbox still launches with
// its existing restricted imports, resource limits and no host access.
const practiceBridge = String.raw`from contextlib import redirect_stdout, redirect_stderr

def run_practice(program):
    chunks = []
    remaining = 520

    class OutputLimit(BaseException):
        pass

    class Terminal:
        def write(self, value):
            nonlocal remaining
            chunks.append(value[:remaining])
            if len(value) > remaining:
                remaining = 0
                raise OutputLimit()
            remaining -= len(value)
            return len(value)

        def flush(self):
            pass

    terminal = Terminal()
    try:
        with redirect_stdout(terminal), redirect_stderr(terminal):
            exec(compile(program, "practice.py", "exec"), {"__name__": "__main__", "__file__": "practice.py"})
        return {"status": "completed", "output": "".join(chunks)}
    except OutputLimit:
        return {"status": "overflow", "output": "".join(chunks)}
    except BaseException as error:
        line = getattr(error, "lineno", None)
        frame = error.__traceback__
        if line is None:
            while frame:
                if frame.tb_frame.f_code.co_filename == "practice.py":
                    line = frame.tb_lineno
                frame = frame.tb_next
        return {"status": "error", "output": "".join(chunks), "line": line,
                "error": type(error).__name__[:40] + ": " + str(error)[:90]}
`;

export async function runPythonPractice(source) {
  if (!pythonEnabled) return { status: 'unavailable' };
  if (practiceRunning || running >= pythonSlots) return { status: 'busy' };
  const runtime = pythonBackend === 'wasm' ? wasmRuntime() : null;
  if (pythonBackend === 'wasm' && !runtime) return { status: 'unavailable' };
  const request = {name: 'run_practice', source: practiceBridge, cases: [[source]]};
  practiceRunning = true;
  running += 1;
  try {
    const outcome = runtime ? await runPythonWasm(runtime, request, { practice: true }) : await runDockerPython(request);
    if (runtimeUnavailable(outcome)) return { status: 'unavailable' };
    if (outcome.timedOut) return { status: 'timeout', output: '' };
    if (outcome.overflow) return { status: 'overflow', output: '' };
    if (outcome.code !== 0) return { status: 'error', output: '', error: 'Python 运行中断。请先检查语法、缩进和运行资源。' };
    try {
      const [result] = JSON.parse(outcome.output);
      if (['completed', 'error', 'overflow'].includes(result?.status) && typeof result.output === 'string') return result;
    } catch { /* The runner may return a partial response. */ }
    return { status: 'unavailable' };
  } finally {
    practiceRunning = false;
    running -= 1;
  }
}

export function baseAssessmentVersion(lesson) {
  const current = lesson.assessment;
  return lesson.assessmentRevision || current?.version || (current ? 'auto-' + current.type + '-v1' : 'manual-' + lesson.kind + '-v1');
}

export function assessmentVersion(lesson) {
  const base = baseAssessmentVersion(lesson);
  const practice = lesson.devicePracticeVersion || lesson.competitionPracticeVersion;
  return practice ? `${base}+${practice}` : base;
}

export function requireAssessmentVersion(lesson, supplied, fail) {
  const version = assessmentVersion(lesson);
  if (supplied !== version && (supplied !== undefined || lesson.assessmentRevision || lesson.devicePracticeVersion || lesson.competitionPracticeVersion)) {
    fail(409, '验收规则已更新。请刷新关卡并按最新要求提交。');
  }
  return version;
}

function decodeJson(source) {
  try { return JSON.parse(source); } catch { return undefined; }
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function structuredHint(answer, expected) {
  if (isDeepStrictEqual(answer, expected)) return '';
  if (!isObject(expected) || !isObject(answer)) {
    const shape = Array.isArray(expected) ? '数组' : isObject(expected) ? '对象' : '值';
    return '请核对提交的 JSON ' + shape + '、元素类型和样例运行结果。';
  }
  const targetFields = Object.keys(expected);
  const missing = targetFields.filter((field) => !Object.hasOwn(answer, field));
  const changed = targetFields.filter((field) => Object.hasOwn(answer, field) && !isDeepStrictEqual(answer[field], expected[field]));
  const extra = Object.keys(answer).filter((field) => !Object.hasOwn(expected, field));
  const hints = [];
  if (missing.length) hints.push('补齐字段 ' + missing.join('、') + '。');
  if (changed.length) hints.push('核对字段 ' + changed.join('、') + ' 的类型、单位和运行结果。');
  if (extra.length) hints.push('移除题目未要求的字段。');
  return hints.join('');
}

function checkDataset({ cases, expected }, answer) {
  const ids = new Set(cases.map(({ id }) => id));
  if (!cases.length || cases.length !== ids.size || !isObject(expected) || Object.keys(expected).length !== ids.size ||
      [...ids].some((id) => !Object.hasOwn(expected, id))) {
    return { available: false, feedback: '该关卡的案例评测尚未配置完整。' };
  }
  if (!isObject(answer)) return { passed: false, feedback: '请提交以案例 ID 为键的 JSON 对象。' };
  const notes = [];
  const checks = cases.map(({ id, title }) => {
    if (!Object.hasOwn(answer, id)) {
      notes.push('「' + title + '」 请补充本案例的输出。');
      return { id, status: 'missing' };
    }
    const hint = structuredHint(answer[id], expected[id]);
    if (hint) notes.push('「' + title + '」 ' + hint);
    return { id, status: hint ? 'rejected' : 'passed' };
  });
  const count = checks.length - notes.length;
  const extra = Object.keys(answer).some((id) => !ids.has(id));
  if (extra) notes.push('请移除题目未列出的案例 ID。');
  return {
    passed: !notes.length,
    feedback: notes.length ? '已通过 ' + count + ' / ' + checks.length + ' 个案例。' + notes.join(' ') : '全部 ' + checks.length + ' 个案例通过。',
    checks
  };
}

function checkStructuredAnswer(assignment, source) {
  const answer = decodeJson(source);
  if (answer === undefined) return { passed: false, feedback: '无法解析 JSON。检查双引号、字段分隔和末尾逗号。' };
  if (Array.isArray(assignment.cases)) return checkDataset(assignment, answer);
  const hint = structuredHint(answer, assignment.expected);
  return { passed: !hint, feedback: hint || '字段、类型和样例结果均通过验收。' };
}

function checkScenarios(assignment, source) {
  const answers = decodeJson(source);
  if (!isObject(answers)) {
    return { passed: false, feedback: '请完成本版本的全部情境题，再提交验收。' };
  }
  if (!Array.isArray(assignment.questions) || !assignment.questions.length) {
    return { available: false, feedback: '该关卡的情境题尚未配置。' };
  }
  const misses = [];
  const checks = assignment.questions.map((question, index) => {
    const answer = Object.hasOwn(answers, question.id) ? answers[question.id] : undefined;
    const passed = answer === question.correct;
    if (!passed) {
      const hint = question.feedback || '复查该题的输入条件和验收依据。';
      misses.push('第 ' + (index + 1) + ' 题。' + hint);
    }
    return { id: question.id, status: passed ? 'passed' : answer === undefined ? 'missing' : 'rejected' };
  });
  const count = checks.length - misses.length;
  return {
    passed: !misses.length,
    feedback: misses.length ? '已通过 ' + count + ' / ' + checks.length + ' 题。' + misses.join(' ') : '全部 ' + checks.length + ' 道题通过。',
    checks
  };
}

export async function grade(lesson, source) {
  const assignment = lesson.assessment;
  let passed = false;
  switch (assignment?.type) {
    case 'choice': passed = source.trim() === assignment.correct; break;
    case 'json': return checkStructuredAnswer(assignment, source);
    case 'tokens': {
      const supplied = new Set(source.trim().split(/[\s,，;；]+/));
      passed = assignment.required.every((token) => supplied.has(token));
      break;
    }
    case 'multi_choice': return checkScenarios(assignment, source);
    case 'robot_route': return gradeRobotRoute(lesson.simulation, source);
    case 'bash': return assignment.exercise === 'linux-log' ? gradeBash(source)
      : { available: false, feedback: '该 Bash 实作的评测尚未配置' };
    case 'python': {
      const exercise = exerciseFor(lesson);
      if (exercise === 'ros1-publish') return gradeRos1(source);
      return Object.hasOwn(exercises, exercise) ? gradePython(exercise, source)
        : { available: false, feedback: '该实作的评测尚未配置' };
    }
    default: return { available: false, feedback: '该关卡还未配置验收规则' };
  }
  return { passed, feedback: passed ? '验收通过' : '验收未通过，请根据题目要求检查后重试' };
}
