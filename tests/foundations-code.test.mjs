import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assessmentRuleInputs, assessmentVersion, configuredPythonBackend, grade, gradePythonOutput, runPythonPractice } from '../server/grade.mjs';
import { ruleSnapshotForAttempt } from '../server/lesson-authoring.mjs';
import { runBashPractice } from '../server/linux-grade.mjs';

const { lessons } = JSON.parse(readFileSync(new URL('../content/catalog.json', import.meta.url), 'utf8'));
const linux = lessons.find(lesson => lesson.id === 'linux');
const python = lessons.find(lesson => lesson.id === 'python');

test('Python practice preserves numeric terminal output, diagnoses errors and bounds execution', {
  skip: configuredPythonBackend === 'disabled', timeout: 25_000
}, async () => {
  const roundTrip = 'steps = [0.1, -0.1]\n' +
    'for step in steps:\n    print(f"{step:+.3f}")\n' +
    'print(f"{sum(steps):.3f}")\nprint(f"{sum(abs(x) for x in steps):.3f}")';
  assert.deepEqual(await runPythonPractice(roundTrip), { status: 'completed', output: '+0.100\n-0.100\n0.000\n0.200\n' });
  const error = await runPythonPractice('print("before")\nprint(steps)');
  assert.equal(error.status, 'error');
  assert.equal(error.output, 'before\n');
  assert.equal(error.line, 2);
  assert.match(error.error, /NameError/);
  const overflow = await runPythonPractice('print("x" * 1000)');
  assert.equal(overflow.status, 'overflow');
  assert.equal(overflow.output.length, 520);
  assert.equal((await runPythonPractice('while True: pass')).status, 'timeout');
});

test('Linux and beginner Python use versioned code rules with archived rules still readable', () => {
  assert.equal(assessmentVersion(linux), 'bash-stop-log-v1');
  assert.equal(assessmentVersion(python), 'python-motion-plan-v1');
  const { bash } = assessmentRuleInputs(linux);
  assert.equal(bash.mode, 0o600);
  assert.equal(bash.stopPrefix, 'STOP ');
  assert.deepEqual(bash.cases.map(item => item.summary.trim()), ['stop_count=2', 'stop_count=0', 'stop_count=3']);
  assert.equal(assessmentRuleInputs(python).python.functionName, 'summarize_plan');
  assert.equal(assessmentRuleInputs(python).python.cases.length, 7);
  const context = { db: { prepare: () => ({ get: () => undefined }) }, findLiveLesson: id => id === 'linux' ? linux : python };
  const oldLinux = ruleSnapshotForAttempt(context, { lessonId: 'linux', version: 'scenario-v2' });
  const oldPython = ruleSnapshotForAttempt(context, { lessonId: 'python', version: 'dataset-v2' });
  assert.equal(oldLinux.origin, 'archive');
  assert.equal(oldLinux.assessment.questions.length, 3);
  assert.equal(oldPython.origin, 'archive');
  assert.equal(oldPython.assessment.expected.reverse.travel_m, -0.105);
});

test('Python plan checks distinguish magnitude from signed movement and require actual booleans', () => {
  const recorded = assessmentRuleInputs(python).python.cases;
  const values = recorded.map(item => ({ ...item.expected }));
  assert.deepEqual(values[2], { displacement_m: 0, distance_m: 0.3, yaw_rad: 0, ends_stopped: false });
  assert.deepEqual(values[5], { displacement_m: 0, distance_m: 0, yaw_rad: 0, ends_stopped: false });
  const result = () => gradePythonOutput('motion-plan', { code: 0, output: JSON.stringify(values) });
  assert.equal(result().passed, true);
  values[2].distance_m = 0;
  values[4].ends_stopped = 0;
  values[5].distance_m = false;
  values[6].displacement_m = Math.round(values[6].displacement_m * 1000) / 1000;
  const wrong = result();
  assert.equal(wrong.passed, false);
  assert.deepEqual(wrong.checks.filter(item => !item.passed).map(item => item.id), ['case-3', 'case-5', 'case-6', 'case-7']);
  assert.match(wrong.checks[4].feedback, /ends_stopped/);
});

const bashSolution = [
  'set -eu',
  'mkdir -p -- "$2"',
  'cp -- "$1/actions.log" "$2/actions.log"',
  'chmod 600 -- "$2/actions.log"',
  'awk \'/^STOP / {print}\' "$2/actions.log" > "$2/stops.txt"',
  'count=$(wc -l < "$2/stops.txt")',
  'printf "stop_count=%s\\n" "$count" > "$2/summary.txt"'
].join('\n');

test('real Bash checks output files, permissions, exact filtering and zero matches', {
  skip: !(process.env.LINUX_GRADER_ENGINE || process.env.ROS1_GRADER_ENGINE), timeout: 70_000
}, async () => {
  const correct = await grade(linux, bashSolution.replaceAll('\n', '\r\n'));
  assert.equal(correct.passed, true, JSON.stringify(correct));
  assert.equal(correct.execution.backend, 'bash-container');
  assert.equal(correct.checks.length, 3);
  const practice = await runBashPractice(bashSolution);
  assert.equal(practice.passed, true, JSON.stringify(practice));
  assert.deepEqual(practice.checks.map(check => check.id), ['practice-report', 'practice-empty']);
  assert.match(practice.checks[0].feedback, /stop_count=2/);
  assert.match(practice.checks[1].feedback, /stop_count=0/);

  const weakPermissions = await grade(linux, bashSolution.replace('chmod 600', 'chmod 644'));
  assert.equal(weakPermissions.passed, false);
  assert.ok(weakPermissions.checks.every(item => item.feedback.includes('权限应为 600')));

  const overmatches = await grade(linux, bashSolution.replace('/^STOP /', '/STOP/'));
  assert.equal(overmatches.passed, false);
  assert.deepEqual(overmatches.checks.map(item => item.passed), [true, false, false]);
  assert.match(overmatches.checks[1].feedback, /stops\.txt/);

  const fake = await grade(linux, 'printf "stop_count=2\\n"');
  assert.equal(fake.passed, false);
  assert.ok(fake.checks.every(item => !item.passed));
  assert.match(fake.checks[0].feedback, /输出目录/);
  assert.match(fake.checks[2].feedback, /原文件不同/);
});

const pythonSolution = [
  'def summarize_plan(steps):',
  '    movements = [item["vx"] * item["seconds"] for item in steps]',
  '    return {"displacement_m": sum(movements), "distance_m": sum(abs(v) for v in movements),',
  '            "yaw_rad": sum(item["wz"] * item["seconds"] for item in steps),',
  '            "ends_stopped": bool(steps and steps[-1]["vx"] == steps[-1]["wz"] == 0)}'
].join('\n');

test('Python sandbox calls the plan function and checks actual return values', {
  skip: configuredPythonBackend === 'disabled', timeout: 25_000
}, async () => {
  const correct = await grade(python, pythonSolution);
  assert.equal(correct.passed, true, JSON.stringify(correct));
  assert.equal(correct.checks.length, 7);
  const wrong = await grade(python, pythonSolution.replace('sum(abs(v) for v in movements)', 'abs(sum(movements))'));
  assert.equal(wrong.passed, false);
  assert.match(wrong.checks[2].feedback, /distance_m/);
  const numericFalse = await grade(python, pythonSolution.replace('bool(steps and steps[-1]["vx"] == steps[-1]["wz"] == 0)', 'bool(steps and steps[-1]["vx"] == steps[-1]["wz"] == 0) or 0'));
  assert.equal(numericFalse.passed, false);
  assert.match(numericFalse.checks[5].feedback, /ends_stopped/);
  const rounded = await grade(python, pythonSolution.replace('sum(movements)', 'round(sum(movements), 3)'));
  assert.equal(rounded.passed, false);
  assert.match(rounded.checks[6].feedback, /displacement_m/);
  const printed = await grade(python, 'def summarize_plan(steps):\n    print(0)');
  assert.equal(printed.passed, false);
  assert.match(printed.checks[0].feedback, /字典/);
});

