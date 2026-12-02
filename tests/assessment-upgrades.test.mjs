import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { assessmentVersion, grade, gradePythonOutput } from '../server/grade.mjs';
import { readAutoAttempts } from '../server/auto-attempts.mjs';
import { initField } from '../server/field.mjs';
import { fail } from '../server/http.mjs';
import { handleLearning } from '../server/learning.mjs';
import { captureAssessmentRules, initLessonAuthoring } from '../server/lesson-authoring.mjs';
import { initOperationStations } from '../server/operation-stations.mjs';
import { atomic, openDatabase } from '../server/storage.mjs';
import { renderTraining } from '../public/training.js';
import { inspectSixlegSupport } from '../public/sixleg-support-practice.js';

const read = (name) => JSON.parse(readFileSync(new URL('../content/' + name + '.json', import.meta.url), 'utf8'));
const original = [...read('catalog').lessons, ...read('field-guide').lessons];
const upgrades = read('assessment-upgrades');
const archivedPython = read('legacy-assessments').python['dataset-v2'].assessment;
const choices = original.filter((item) => item.assessment?.type === 'choice');
const scenarioLessons = choices.filter(item => item.id !== 'slalom-prepare');
const jsonLessons = original.filter((item) => item.assessment?.type === 'json');

test('sixleg browser geometry reproduces the released classroom records and retains unknown results', () => {
  const fixture = name => readFileSync(new URL(`../content/kit-releases/devices/1.0.7/fixtures/${name}.json`, import.meta.url), 'utf8');
  const baseline = JSON.parse(fixture('expected-support')).frames;
  const summarize = results => results.map(({region, margin, evidence}) => [region, margin, evidence]);
  assert.deepEqual(summarize(inspectSixlegSupport(fixture('support-baseline')).results),
    baseline.map(item => [item.region, item.signed_distance_mm, item.geometry_evidence]));
  assert.deepEqual(summarize(inspectSixlegSupport(fixture('support-edge')).results), [
    ['inside', 2, 'within_observation_band'], ['edge', 0, 'within_observation_band'], ['outside', -2, 'within_observation_band']]);
  assert.ok(inspectSixlegSupport(fixture('support-same-side')).results.some(item => item.margin === -45));
  const occluded = JSON.parse(fixture('support-occluded'));
  assert.ok(inspectSixlegSupport(JSON.stringify(occluded)).results.some(item => item.margin === null && item.evidence === 'contact_hidden'));
  occluded.frames[0].contacts.RF = 'swng';
  assert.throws(() => inspectSixlegSupport(JSON.stringify(occluded)), /第 1 帧/);
});

test('legacy single-choice lessons retain scenario or dataset assessment coverage', () => {
  assert.deepEqual(Object.keys(upgrades).sort(), ['rookie-first', ...[...choices, ...jsonLessons].map(({ id }) => id)].sort());
  for (const { id } of scenarioLessons) {
    const assignment = upgrades[id];
    assert.equal(assignment.type, 'multi_choice', id);
    const specialVersion = {safety:'hardware-basics-v3', 'ai-tools':'ai-tools-evidence-v3'};
    assert.equal(assignment.version, specialVersion[id] ?? 'scenario-v2', id);
    assert.ok(assignment.intro.length >= 10, id);
    const specialCount = {safety:11, 'ai-tools':7};
    assert.equal(assignment.questions.length, specialCount[id] ?? 3, id);
    assert.equal(new Set(assignment.questions.map((question) => question.id)).size, assignment.questions.length, id);
    for (const question of assignment.questions) {
      assert.ok(question.prompt.length > 15, id);
      assert.ok(question.feedback.length > 15, id);
      assert.equal(new Set(question.options).size, 3, id);
      assert.ok(question.options.includes(question.correct), id);
    }
  }
});

test('the first program preserves its two questions and archives the former rule', async () => {
  const prior = original.find(({ id }) => id === 'rookie-first');
  const assignment = upgrades[prior.id];
  const lesson = { ...prior, assessment: assignment };
  assert.deepEqual(read('legacy-assessments')[prior.id][assessmentVersion(prior)].assessment, prior.assessment);
  assert.notEqual(assessmentVersion(lesson), assessmentVersion(prior));
  assert.deepEqual(assignment.questions.map(({ id, correct }) => [id, correct]),
    prior.assessment.questions.map(({ id, correct }) => [id, correct]));
  const answers = Object.fromEntries(assignment.questions.map(({ id, correct }) => [id, correct]));
  assert.equal((await grade(lesson, JSON.stringify(answers))).passed, true);
  for (const question of assignment.questions) {
    const wrong = question.options.find(option => option !== question.correct);
    const result = await grade(lesson, JSON.stringify({ ...answers, [question.id]: wrong }));
    assert.equal(result.passed, false);
    assert.ok(result.feedback.includes(question.feedback));
  }
});

test('all current scenario assessments require every subanswer and give specific hints', async () => {
  const combined = {'rosman-actions':'scenario-v2+rosman-gait-v1','tonypi-actions':'scenario-v2+tonypi-frames-v1',
    'sixleg-walk':'scenario-v2+sixleg-support-v1','raicom-scene':'scenario-v2+contest-python-v1',
    'embodied-task':'scenario-v2+contest-python-v1'};
  for (const prior of scenarioLessons) {
    const assignment = upgrades[prior.id];
    const lesson = { ...prior, assessment: assignment };
    const answers = Object.fromEntries(assignment.questions.map((question) => [question.id, question.correct]));
    const correct = await grade(lesson, JSON.stringify(answers));
    assert.equal(assessmentVersion(lesson), combined[prior.id] ?? assignment.version, prior.id);
    assert.equal(correct.passed, true, prior.id);
    assert.deepEqual(correct.checks.map(({ status }) => status), assignment.questions.map(() => 'passed'), prior.id);
    const first = assignment.questions[0];
    const last = assignment.questions.at(-1);
    answers[first.id] = first.options.find((option) => option !== first.correct);
    delete answers[last.id];
    const wrong = await grade(lesson, JSON.stringify(answers));
    assert.equal(wrong.passed, false, prior.id);
    assert.deepEqual(wrong.checks.map(({ status }) => status), assignment.questions.map(question =>
      question === first ? 'rejected' : question === last ? 'missing' : 'passed'), prior.id);
    assert.ok(wrong.feedback.includes(first.feedback) && wrong.feedback.includes(last.feedback), prior.id);
    const useOldAnswer = await grade(lesson, prior.assessment.correct);
    assert.equal(useOldAnswer.passed, false, prior.id);
    assert.match(useOldAnswer.feedback, /本版本/);
  }
});

test('the first hardware lesson preserves its original safety questions and checks the Rufus click sequence', async () => {
  const prior = read('legacy-assessments').safety['scenario-v2'];
  assert.equal(prior.assessment.version, 'scenario-v2');
  assert.equal(prior.prompt, prior.assessment.intro);
  const lesson = { assessment: upgrades.safety };
  assert.deepEqual(lesson.assessment.questions.slice(0, 3), prior.assessment.questions);
  const answers = Object.fromEntries(lesson.assessment.questions.map(({id, correct}) => [id, correct]));
  assert.equal((await grade(lesson, JSON.stringify(answers))).passed, true);
  const order = lesson.assessment.questions.find(({id}) => id === 'rufus-order');
  answers[order.id] = order.options.find(option => option !== order.correct);
  const rejected = await grade(lesson, JSON.stringify(answers));
  assert.equal(rejected.passed, false);
  assert.equal(rejected.checks.find(({id}) => id === order.id).status, 'rejected');
  assert.ok(rejected.feedback.includes(order.feedback));
});

test('AI troubleshooting requires the four record fields and archives the former scenario', async () => {
  const lesson = { assessment: upgrades['ai-tools'] };
  const prior = read('legacy-assessments')['ai-tools']['scenario-v2'].assessment;
  assert.deepEqual(lesson.assessment.questions.slice(0, 3), prior.questions);
  const answers = Object.fromEntries(prior.questions.map(question => [question.id, question.correct]));
  const result = await grade(lesson, JSON.stringify(answers));
  assert.equal(result.passed, false);
  assert.deepEqual(result.checks.slice(3).map(({ id, status }) => [id, status]), [
    ['record-baseline', 'missing'], ['record-change', 'missing'], ['record-retest', 'missing'], ['record-regression', 'missing']
  ]);
});

test('slalom assessment uses the archived confirmation windows and two boundary cases', async () => {
  const archive = readFileSync(new URL('../content/kit-releases/competition/1.0.2/fixtures/archive/events.jsonl', import.meta.url), 'utf8');
  const windows = archive.trim().split('\n').map(line => JSON.parse(line)).filter(item => item.event === 'turn_threshold_confirm_done');
  const assignment = upgrades['slalom-prepare'];
  const lesson = { kind: 'auto', assessment: assignment };
  const { cases } = assignment;
  for (const [index, source] of windows.entries()) {
    const { id, input } = cases[index];
    assert.deepEqual(input.samples_cm, source.samples_cm);
    for (const field of ['threshold_cm', 'margin_cm', 'required_samples']) assert.equal(input[field], source[field]);
    assert.equal(assignment.expected[id].confirmed, source.confirmed);
  }
  const answer = Object.fromEntries(cases.map(({ id, input }) => {
    const maximum = Math.max(...input.samples_cm);
    const limit = input.threshold_cm + input.margin_cm;
    return [id, { confirmed: input.samples_cm.length >= input.required_samples && maximum <= limit, max_sample_cm: maximum, limit_cm: limit }];
  }));
  assert.equal(assessmentVersion(lesson), 'dataset-slalom-v3');
  assert.equal((await grade(lesson, JSON.stringify(answer))).passed, true);
  assert.equal(answer['sample-short'].confirmed, false);
  assert.equal(answer['at-limit'].confirmed, true);
  answer['sample-short'].confirmed = true;
  assert.deepEqual((await grade(lesson, JSON.stringify(answer))).checks[3], { id: 'sample-short', status: 'rejected' });
});

test('structured judgement indicates malformed input, missing fields and numeric type mismatches', async () => {
  const lesson = { kind: 'auto', assessment: { type: 'json', expected: { stop: true, timeMs: 0 } } };
  assert.equal(assessmentVersion(lesson), 'auto-json-v1');
  assert.equal((await grade(lesson, '{"timeMs":0,"stop":true}')).passed, true);
  assert.match((await grade(lesson, '{"stop":true,}')).feedback, /无法解析 JSON/);
  const wrong = await grade(lesson, '{"timeMs":"0","extra":true}');
  assert.equal(wrong.passed, false);
  assert.match(wrong.feedback, /补齐字段 stop/);
  assert.match(wrong.feedback, /核对字段 timeMs/);
  assert.match(wrong.feedback, /移除题目未要求的字段/);
  assert.equal(assessmentVersion({ kind: 'video' }), 'manual-video-v1');
});

test('Python sandbox result checks compare the expected values and turn boundaries', () => {
  const fromSandbox = (output) => ({ code: 0, output: JSON.stringify(output) });
  const travel = gradePythonOutput('travel', fromSandbox([0.04, -0.6, 0, 1.1, 0]));
  assert.equal(travel.passed, true);
  assert.equal(gradePythonOutput('travel', fromSandbox([0.04, 0.6, 0, 1.1, 0])).passed, false);
  assert.equal(gradePythonOutput('travel', fromSandbox([0.04, -0.6, 1e-7, 1.1, 0])).passed, false);
  const decision = ['search', 'search', 'turn_left', 'turn_right', 'forward', 'forward', 'stop', 'stop'];
  assert.equal(gradePythonOutput('decision', fromSandbox(decision)).passed, true);
  decision[4] = 'turn_left';
  const wrongDecision = gradePythonOutput('decision', fromSandbox(decision));
  assert.equal(wrongDecision.passed, false);
  const [boundaryFailure, ...otherFailures] = wrongDecision.checks.filter(check => !check.passed);
  assert.equal(boundaryFailure.id, 'case-5');
  assert.match(boundaryFailure.feedback, /检查 < 和 <= 的区别/);
  assert.deepEqual(otherFailures, []);
  assert.match(gradePythonOutput('travel', { code: 0, output: 'empty' }).feedback, /return/);
});

test('beginner ROS code assessment checks signed angle conversion and stop override', () => {
  const expected = [0, Math.PI / 6, -Math.PI / 4, Math.PI, Math.PI / 720, 0, 0];
  const output = values => ({ code: 0, output: JSON.stringify(values) });
  assert.equal(gradePythonOutput('rookie-angular-z', output(expected)).passed, true);
  const wrong = [...expected];
  wrong[2] = Math.abs(wrong[2]);
  wrong[6] = -Math.PI / 2;
  const result = gradePythonOutput('rookie-angular-z', output(wrong));
  assert.equal(result.passed, false);
  assert.deepEqual(result.checks.filter(item => !item.passed).map(item => item.title), ['反向角速度', '停止覆盖反向指令']);
});

test('Python sandbox distinguishes timeout, output cap and service unavailability', () => {
  assert.match(gradePythonOutput('travel', { code: null, timedOut: true }).feedback, /超时/);
  assert.match(gradePythonOutput('travel', { code: null, overflow: true }).feedback, /输出超过限制/);
  assert.match(gradePythonOutput('travel', { code: 1 }).feedback, /执行失败/);
  const missing = gradePythonOutput('travel', { code: 125 });
  assert.equal(missing.available, false);
  assert.equal(missing.passed, undefined);
});


test('Python submissions remain ungraded when the configured sandbox is disabled', () => {
  const module = new URL('../server/grade.mjs', import.meta.url).href;
  const script = `import { grade } from ${JSON.stringify(module)};
    const result = await grade({id:'python-function',kind:'auto',assessment:{type:'python'}}, 'def travel(speed,time): return speed * time');
    console.log(JSON.stringify(result));`;
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', script],
    { encoding: 'utf8', env: { ...process.env, GRADER_BACKEND: '', GRADER_DOCKER: 'false' } });
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.available, false);
  assert.equal(output.passed, undefined);
  assert.match(output.feedback, /隔离评测暂不可用/);
});

test('reading Python service status distinguishes disabled configuration from an unobserved runner', () => {
  const module = new URL('../server/grade.mjs', import.meta.url).href;
  const script = `import { pythonGraderStatus } from ${JSON.stringify(module)};
    const lesson = { id: 'python-function', assessment: { type: 'python' } };
    console.log(JSON.stringify([pythonGraderStatus(lesson), pythonGraderStatus({ id: 'unknown', assessment: { type: 'python' } })]));`;
  for (const [setting, expected] of [['false', 'disabled'], ['true', 'unconfirmed']]) {
    const result = spawnSync(process.execPath, ['--input-type=module', '--eval', script],
      { encoding: 'utf8', env: { ...process.env, GRADER_BACKEND: '', GRADER_DOCKER: setting } });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), [{ state: expected }, { state: 'not_configured' }]);
  }
});


function attemptsFixture(t, lesson) {
  const runtime = fileURLToPath(new URL('../.runtime/', import.meta.url));
  mkdirSync(runtime, { recursive: true });
  const dir = mkdtempSync(join(runtime, 'assessment-'));
  const db = openDatabase(dir);
  initField(db);
  initOperationStations(db);
  t.after(() => {
    db.close();
    const target = resolve(dir);
    if (dirname(target) !== resolve(runtime)) throw new Error('Unexpected assessment test directory');
    rmSync(target, { recursive: true, force: true });
  });
  const user = { id: 'assessment-student' };
  const at = '2025-09-01T05:00:00.000Z';
  db.prepare('INSERT INTO users (id,email,name,student_id,college,role,verified_at,created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(user.id, 'assessment@whu.edu.cn', '测试学生', 'TEST-01', '测试学院', 'student', at, at);
  const post = async (pathname, data, method = 'POST', options = {}) => {
    let output;
    const url = new URL(pathname, 'http://localhost');
    await handleLearning({
      path: url.pathname, url, method, db, catalog: { lessons: [lesson] },
      json: (value) => { output = value; }, fail, needUser: () => user,
      body: () => data, transaction: (callback) => atomic(db, callback), ...options
    });
    return output;
  };
  return { db, user, at, post };
}

test('Python status returns the signed-in learner latest result for the current rules', async (t) => {
  const lesson = { id: 'python-function', kind: 'auto', assessment: { type: 'python' } };
  const { at, db, user, post } = attemptsFixture(t, lesson);
  const url = '/api/learn/python-status?lessonId=python-function';
  assert.equal((await post(url, undefined, 'GET')).latest, null);
  db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?)').run('second', 'second@whu.edu.cn', '另一个学生', 'TEST-02', '测试学院', 'student', at, at);
  const result = db.prepare("INSERT INTO submissions(id,user_id,lesson_id,kind,status,answer,feedback,created_at,grading_version) VALUES(?,?,?,'auto',?,?,?,?,?)");
  result.run('own-current', user.id, lesson.id, 'rejected', 'private student source', '需核对符号', at, 'auto-python-v1');
  result.run('own-old', user.id, lesson.id, 'passed', 'old source', '以前规则', '2025-09-10T05:00:00.000Z', 'auto-python-old');
  result.run('someone-else', 'second', lesson.id, 'passed', 'other source', '其他学生', '2025-09-11T05:00:00.000Z', 'auto-python-v1');
  const payload = await post(url, undefined, 'GET');
  assert.deepEqual({ ...payload.latest }, { status: 'rejected', feedback: '需核对符号', createdAt: at, gradingVersion: 'auto-python-v1' });
  await assert.rejects(post('/api/learn/python-status?lessonId=safety', undefined, 'GET'), error => error.status === 404);
  await assert.rejects(handleLearning({ path: '/api/learn/python-status', method: 'GET', needUser: () => fail(401, '请登录') }),
    error => error.status === 401);
});

test('learning attempts reject stale assessments and preserve earlier passes', async (t) => {
  const lesson = { id: 'safety', kind: 'auto', assessment: upgrades.safety };
  const { at, db, user, post } = attemptsFixture(t, lesson);
  db.prepare("INSERT INTO progress (user_id,lesson_id,status,seconds,updated_at) VALUES (?,?,'passed',0,?)")
    .run(user.id, lesson.id, at);
  db.prepare("INSERT INTO submissions (id,user_id,lesson_id,kind,status,created_at) VALUES ('legacy',?,?,'auto','passed',?)")
    .run(user.id, lesson.id, at);
  for (const assessmentVersion of ['auto-choice-v1', 'scenario-v2']) {
    await assert.rejects(post('/api/learn/submit', {
      lessonId: lesson.id, assessmentVersion, answer: 'prior answer'
    }), (error) => error.status === 409);
  }
  const rejected = await post('/api/learn/submit', {
    lessonId: lesson.id, assessmentVersion: 'hardware-basics-v3', answer: '{}'
  });
  assert.equal(rejected.gradingVersion, 'hardware-basics-v3');
  assert.equal(rejected.passed, false);
  assert.equal(db.prepare('SELECT status FROM progress WHERE user_id=? AND lesson_id=?').get(user.id, lesson.id).status, 'passed');
  const answer = JSON.stringify(Object.fromEntries(lesson.assessment.questions.map(({ id, correct }) => [id, correct])));
  const accepted = await post('/api/learn/submit', { lessonId: lesson.id, assessmentVersion: 'hardware-basics-v3', answer });
  assert.equal(accepted.passed, true);
  const history = await post('/api/learn/history?lessonId=safety', undefined, 'GET');
  assert.deepEqual(history.attempts.map(({ status, gradingVersion }) => [status, gradingVersion]),
    [['passed', 'hardware-basics-v3'], ['rejected', 'hardware-basics-v3'], ['passed', null]]);
  assert.ok(history.attempts.every((attempt) => attempt.field === null && !Object.hasOwn(attempt, 'answer')));
});

test('authorized operation submission retains the original rubric and consumes its code', async (t) => {
  const lesson = { id: 'ssh', kind: 'operation', rubric: ['主机身份核对', '相对路径与实际结果'] };
  const { db, post } = attemptsFixture(t, lesson);
  await post('/api/learn/start', { lessonId: lesson.id });
  const challenge = await post('/api/learn/challenge', { lessonId: lesson.id });
  assert.match(challenge.instructions, /主机指纹/);
  const data = { lessonId: lesson.id, assessmentVersion: 'manual-operation-v1',
    answer: challenge.code + ' 核对课程证据并记录本地练习结果。' };
  const submitted = await post('/api/learn/submit', data);
  assert.equal(submitted.status, 'pending');
  assert.deepEqual(JSON.parse(db.prepare('SELECT rubric_snapshot FROM submissions WHERE id=?').get(submitted.id).rubric_snapshot), lesson.rubric);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM challenges').get().count, 0);
  await assert.rejects(post('/api/learn/submit', data), (error) => error.status === 409);
});



test('authored assessment revisions require current versions without changing legacy version defaults', async (t) => {
  const lesson = { id: 'choice-demo', kind: 'auto', assessment: { type: 'choice', version: 'bundled-choice-v2', correct: '完成' } };
  const { db, post } = attemptsFixture(t, lesson);
  const answer = { lessonId: lesson.id, answer: '完成' };
  await post('/api/learn/start', { lessonId: lesson.id });
  const prior = await post('/api/learn/submit', answer);
  assert.equal(prior.gradingVersion, 'bundled-choice-v2');
  const revised = { ...lesson, assessmentRevision: 'author-choice-current' };
  const options = { findLiveLesson: () => revised };
  assert.equal(assessmentVersion(revised), 'author-choice-current');
  for (const stale of [answer, { ...answer, assessmentVersion: prior.gradingVersion }]) {
    await assert.rejects(post('/api/learn/submit', stale, 'POST', options), { status: 409 });
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM submissions').get().count, 1);
  const accepted = await post('/api/learn/submit', { ...answer, assessmentVersion: assessmentVersion(revised) }, 'POST', options);
  assert.equal(accepted.gradingVersion, 'author-choice-current');
  assert.equal(accepted.passed, true);
});

test('automatic results from a superseded revision are discarded before persistence', async (t) => {
  const lesson = { id: 'choice-demo', kind: 'auto', assessmentRevision: 'author-first',
    assessment: { type: 'choice', correct: '完成' } };
  const next = { ...lesson, assessmentRevision: 'author-next' };
  const { db, post } = attemptsFixture(t, lesson);
  await post('/api/learn/start', { lessonId: lesson.id });
  const data = { lessonId: lesson.id, answer: '完成', assessmentVersion: lesson.assessmentRevision };
  let live = lesson;
  const findLiveLesson = () => live;
  const grading = post('/api/learn/submit', data, 'POST', { findLiveLesson });
  queueMicrotask(() => { live = next; });
  await assert.rejects(grading, { status: 409 });

  live = lesson;
  await assert.rejects(post('/api/learn/submit', data, 'POST', {
    findLiveLesson,
    transaction: callback => atomic(db, () => {
      live = next;
      return callback();
    })
  }), { status: 409 });
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM submissions').get().count, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM assessment_rule_snapshots').get().count, 0);
  assert.equal(db.prepare('SELECT status FROM progress WHERE lesson_id=?').get(lesson.id).status, 'started');
});

test('teacher receives each automatic attempt’s original simulation even if the version name is reused', async (t) => {
  const lesson = { id:'fixture-route', kind:'auto', prompt:'按顺序到达目标并停车', assessment:{ type:'robot_route' },
    simulation: { width:3, height:2, start:[0,0], heading:'E', walls:[], targets:[[2,0]], maxCommands:2 } };
  const { db, user, at, post } = attemptsFixture(t, lesson);
  initLessonAuthoring(db);
  const current = { ...lesson, simulation: { ...lesson.simulation, walls:[[1,0]] } };
  let live = lesson;
  const findLiveLesson = () => live;
  const teacherDetail = (id) => readAutoAttempts({ db, findLiveLesson, fail, json:value => value }, id);
  const answer = JSON.stringify([{ op:'move', cells:2 }, { op:'stop' }]);
  const version = assessmentVersion(lesson);
  const submit = () => post('/api/learn/submit', { lessonId:lesson.id, assessmentVersion:version, answer }, 'POST', { findLiveLesson });
  await post('/api/learn/start', { lessonId:lesson.id });
  const initial = await submit();
  const repeat = await submit();
  live = current;
  const updated = await submit();
  assert.deepEqual([initial.status, repeat.status, updated.status], ['passed', 'passed', 'rejected']);
  assert.equal(initial.gradingVersion, updated.gradingVersion);
  assert.equal(db.prepare('SELECT status FROM progress WHERE user_id=? AND lesson_id=?').get(user.id, lesson.id).status, 'passed');
  const earlierRules = teacherDetail(initial.id).ruleSnapshot;
  const laterRules = teacherDetail(updated.id).ruleSnapshot;
  assert.equal(earlierRules.origin, 'attempt');
  assert.equal(laterRules.origin, 'attempt');
  assert.deepEqual(earlierRules.simulation, lesson.simulation);
  assert.deepEqual(laterRules.simulation, current.simulation);
  assert.equal(earlierRules.sha256, teacherDetail(repeat.id).ruleSnapshot.sha256);
  assert.notEqual(earlierRules.sha256, laterRules.sha256);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM assessment_rule_snapshots').get().count, 2);
  const learnerDetail = await post('/api/learn/attempts/' + initial.id, undefined, 'GET');
  assert.equal(learnerDetail.ruleSnapshot, undefined);

  db.prepare(`INSERT INTO submissions (id,user_id,lesson_id,kind,status,created_at,grading_version)
    VALUES('legacy-route',?,?,'auto','passed',?,?)`).run(user.id, lesson.id, at, version);
  assert.equal(teacherDetail('legacy-route').ruleSnapshot.origin, 'current');
  assert.equal(teacherDetail('legacy-route').ruleSnapshot.sha256, undefined);
});

test('the review panel only offers an opt-in reassessment for completed automatic lessons', () => {
  const lessons = ['auto', 'read', 'video', 'operation'].map(kind => ({
    id: kind, kind, title: kind, assessmentVersion: 'current-' + kind, body: '复习验收要求'
  }));
  const track = { id: 'fixture', title: 'Fixture', lessons: lessons.map(lesson => lesson.id) };
  const user = { id: 'render-fixture', role: 'student' };
  const draw = (kind, status) => renderTraining('training', {
    user, escape: value => String(value ?? ''), params: new URLSearchParams({ track: track.id, lesson: kind, section: 'review' }),
    data: { catalog: { tracks: [track], lessons }, progress: { [kind]: { status } } }
  });
  const passed = draw('auto', 'passed');
  assert.match(passed, /data-learning-reassess[^>]*aria-expanded="false"/);
  assert.match(passed, /id="learning-reassessment" hidden>\s*<p[^>]*>本次使用验收版本 current-auto<\/p>/);
  assert.match(passed, /<form id="training-answer-form"/);
  assert.doesNotMatch(draw('auto', 'rejected'), /data-learning-reassess/);
  for (const kind of ['read', 'video', 'operation']) {
    const completed = draw(kind, 'passed');
    assert.match(completed, /这个关卡已经通过/);
    assert.doesNotMatch(completed, /data-learning-reassess|id="training-(answer|video)-form"/);
  }
});

test('Python review definitions record the exact compared values and boundaries without evaluating source', () => {
  const travel = JSON.parse(captureAssessmentRules({ id:'python-function', kind:'auto', assessment:{ type:'python' } })).python;
  const decision = JSON.parse(captureAssessmentRules({ id:'rookie-python', kind:'auto',
    assessment:{ type:'python', exercise:'decision' } })).python;
  assert.equal(travel.functionName, 'travel');
  assert.deepEqual(travel.comparison, { type:'absoluteErrorBelow', threshold:1e-8 });
  assert.equal(travel.cases.find(row => row.title === '负速度和方向').expected, -0.6);
  assert.deepEqual(decision.comparison, { type:'exact' });
  assert.deepEqual(decision.cases.find(row => row.title === '停车距离边界'), {
    id:'case-7', title:'停车距离边界', arguments:[true, 0.04, 0.30], expected:'stop'
  });
  for (const definition of [travel, decision]) {
    const output = JSON.stringify(definition.cases.map(row => row.expected));
    assert.equal(gradePythonOutput(definition.exercise, { code:0, output }).passed, true);
  }
});

test('revised operation challenges and video uploads require the current assessment version', async (t) => {
  const operation = { id: 'ssh', kind: 'operation', assessmentRevision: 'author-operations' };
  const video = { id: 'video-demo', kind: 'video', assessmentRevision: 'author-video' };
  const { db, post } = attemptsFixture(t, operation);
  await post('/api/learn/start', { lessonId: operation.id });
  await assert.rejects(post('/api/learn/challenge', { lessonId: operation.id }), { status: 409 });
  const challenge = await post('/api/learn/challenge', {
    lessonId: operation.id, assessmentVersion: operation.assessmentRevision
  });
  const evidence = { lessonId: operation.id, answer: challenge.code + ' 我的练习结果和核对方法' };
  await assert.rejects(post('/api/learn/submit', evidence), { status: 409 });
  assert.equal(db.prepare('SELECT code FROM challenges WHERE lesson_id=?').get(operation.id).code, challenge.code);
  const attempt = await post('/api/learn/submit', { ...evidence, assessmentVersion: operation.assessmentRevision });
  assert.equal(attempt.status, 'pending');

  let uploads = 0;
  const options = { findLiveLesson: () => video, uploadVideo: () => { uploads += 1; } };
  await post('/api/learn/start', { lessonId: video.id }, 'POST', options);
  const path = '/api/learn/video?lessonId=' + video.id + '&name=fixture.mp4';
  await assert.rejects(post(path, undefined, 'POST', options), { status: 409 });
  await assert.rejects(post(path + '&assessmentVersion=manual-video-v1', undefined, 'POST', options), { status: 409 });
  assert.equal(uploads, 0);
  await post(path + '&assessmentVersion=' + video.assessmentRevision, undefined, 'POST', options);
  assert.equal(uploads, 1);
});

test('each active JSON exercise grades a distinct fixed dataset using case IDs', async () => {
  assert.equal(jsonLessons.length, 5);
  for (const prior of jsonLessons) {
    const assignment = upgrades[prior.id];
    const lesson = { ...prior, assessment: assignment };
    assert.equal(assignment.version, 'dataset-v2', prior.id);
    assert.equal(assignment.type, 'json', prior.id);
    assert.ok(assignment.cases.length >= 3, prior.id);
    assert.equal(new Set(assignment.cases.map(({ id }) => id)).size, assignment.cases.length, prior.id);
    assert.deepEqual(assignment.cases.map(({ id }) => id).sort(), Object.keys(assignment.expected).sort(), prior.id);
    for (const item of assignment.cases) {
      assert.deepEqual(Object.keys(item).sort(), ['id', 'input', 'title']);
      assert.ok(Object.keys(item.input).length >= 2);
    }
    const exact = await grade(lesson, JSON.stringify(assignment.expected));
    assert.equal(exact.passed, true, prior.id);
    assert.ok(exact.checks.every(({ status }) => status === 'passed'), prior.id);
    const old = await grade(lesson, JSON.stringify(prior.assessment.expected));
    assert.equal(old.passed, false, prior.id);
    assert.ok(old.checks.every(({ status }) => status === 'missing'), prior.id);

    const modified = structuredClone(assignment.expected);
    const [first, , ...rest] = assignment.cases;
    const last = rest.at(-1);
    const field = Object.keys(modified[first.id])[0];
    modified[first.id][field] = { shape: 'invalid' };
    delete modified[last.id];
    modified.unlisted = { exists: true };
    const result = await grade(lesson, JSON.stringify(modified));
    assert.equal(result.passed, false, prior.id);
    assert.deepEqual(result.checks[0], { id: first.id, status: 'rejected' }, prior.id);
    assert.deepEqual(result.checks.at(-1), { id: last.id, status: 'missing' }, prior.id);
    assert.match(result.feedback, /移除题目未列出的案例 ID/);
    assert.ok(result.feedback.includes(first.title) && result.feedback.includes(field));
    assert.ok(result.feedback.includes(last.title));
    assert.equal((await grade(lesson, JSON.stringify({ ...assignment.expected, unrelated: {} }))).passed, false);
    assert.match((await grade(lesson, '[]')).feedback, /以案例 ID 为键/);
  }
});

test('fixed datasets encode signed arithmetic, threshold edges and empty observations', () => {
  assert.equal(archivedPython.expected.reverse.travel_m, -0.105);
  assert.equal(archivedPython.expected['zero-time'].travel_m, 0);
  assert.deepEqual(upgrades['vision-hsv'].expected['value-floor'], { selected: 2, cx: 1, cy: 0.5 });
  assert.deepEqual(upgrades['vision-hsv'].expected['red-bands'], { selected: 3, cx: 1.3333, cy: 0.6667 });
  assert.deepEqual(upgrades['vision-hsv'].expected['empty-mask'], { selected: 0, cx: null, cy: null });
  assert.deepEqual(upgrades['vision-yolo'].expected['overlap-edge'].ids, ['west', 'east']);
  assert.deepEqual(upgrades['vision-yolo'].expected['class-aware'].ids, ['high', 'different']);
  assert.deepEqual(upgrades['vision-yolo'].expected['score-edge'].ids, ['first', 'second']);
  assert.deepEqual(upgrades['vision-yolo'].expected['no-box'].ids, []);
  assert.deepEqual(upgrades['minipi-motion'].expected['at-deadline'], { linear_x: 0, angular_z: 0, stale: true });
  assert.deepEqual(upgrades['minipi-motion'].expected['requested-stop'], { linear_x: 0, angular_z: 0, stale: false });
  assert.deepEqual(upgrades['penalty-prepare'].expected['tolerance-edge'], { offset_px: -12, relative_error: -0.075, direction: 'on_axis' });
  assert.deepEqual(upgrades['penalty-prepare'].expected['fractional-center'], { offset_px: 0.5, relative_error: 0.0031, direction: 'on_axis' });
  assert.deepEqual(upgrades['sprint-prepare'].expected['same-frame'], { elapsed_s: 0, frames: 0 });
  assert.deepEqual(upgrades['sprint-prepare'].expected['fractional-fps'], { elapsed_s: 2.969636, frames: 89 });
});

test('the downloadable Python kit code reproduces every dataset output', (t) => {
  const folders = {
    python: 'foundations', 'vision-hsv': 'perception', 'vision-yolo': 'perception',
    'minipi-motion': 'devices', 'penalty-prepare': 'competition', 'sprint-prepare': 'competition'
  };
  const candidates = process.platform === 'win32' ? [['py', '-3'], ['python']] : [['python3'], ['python']];
  const runtime = candidates.find(([bin, ...flags]) =>
    spawnSync(bin, [...flags, '-V'], { encoding: 'utf8', windowsHide: true, timeout: 10000 }).status === 0);
  if (!runtime) return t.skip('Python 3 is unavailable for kit reproduction');
  const [bin, ...flags] = runtime;
  const script = [
    'import importlib.util, json, sys',
    'from pathlib import Path',
    'outputs = {}',
    'for lesson, data in json.load(sys.stdin).items():',
    '    path = Path("content/kits") / data["folder"] / "lab.py"',
    '    spec = importlib.util.spec_from_file_location(lesson, path)',
    '    package = importlib.util.module_from_spec(spec)',
    '    spec.loader.exec_module(package)',
    '    outputs[lesson] = {case["id"]: package.run(lesson, case["input"]) for case in data["cases"]}',
    'print(json.dumps(outputs))'
  ].join('\n');
  const datasets = { ...upgrades, python: archivedPython };
  const input = Object.fromEntries(Object.entries(folders).map(([id, folder]) => [
    id, { folder, cases: datasets[id].cases.map(({ id, input }) => ({ id, input })) }
  ]));
  const output = spawnSync(bin, [...flags, '-B', '-c', script], {
    input: JSON.stringify(input), encoding: 'utf8', windowsHide: true, timeout: 10000,
    cwd: fileURLToPath(new URL('../', import.meta.url))
  });
  assert.equal(output.status, 0, output.stderr || output.error?.message);
  const expected = Object.fromEntries(Object.keys(folders).map((id) => [id, datasets[id].expected]));
  assert.deepEqual(JSON.parse(output.stdout), expected);
});

