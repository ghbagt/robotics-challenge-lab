import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { gradeRobotRoute } from '../server/robot-route.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const rookie = JSON.parse(await readFile(join(root, 'content/field-guide.json'), 'utf8'));
const route = rookie.lessons.find((lesson) => lesson.id === 'rookie-route');
const move = (cells) => ({ op: 'move', cells });
const turn = (degrees) => ({ op: 'turn', degrees });
const stop = { op: 'stop' };
const solved = [move(1), turn(-90), move(2), turn(90), move(2), turn(-90), move(2), turn(90), move(3), stop];
const encodedPlan = JSON.stringify(solved);

test('route grader checks intermediate collisions, waypoint order and final stop', () => {
  const result = gradeRobotRoute(route.simulation, encodedPlan);
  assert.equal(result.passed, true);
  assert.equal(result.simulation.frames.at(-1).targetsReached, 3);
  assert.match(gradeRobotRoute(route.simulation, JSON.stringify([move(3), stop])).feedback, /不可走.*2, 4/);
  assert.equal(gradeRobotRoute(route.simulation, JSON.stringify(solved.slice(0, -1))).passed, false);
  assert.equal(gradeRobotRoute(route.simulation, JSON.stringify([turn(90), move(1), stop])).passed, false);
});

async function waitFor(check, readLogs) {
  for (let i = 0; i < 150; i++) {
    const match = check(readLogs());
    if (match) return match;
    await new Promise((resolve) => setTimeout(resolve, 35));
  }
  throw new Error('Server did not reach expected state: ' + readLogs().replace(/验证码 \d+/g, '验证码 [redacted]'));
}

test('HTTP journey enforces identity, training, booking, video retention and reward approval', async (t) => {
  const runtime = join(root, '.runtime');
  await mkdir(runtime, { recursive: true });
  const temporary = await mkdtemp(join(runtime, 'test-'));
  let disk;
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: root, windowsHide: true, env: {
      ...process.env, HOST: '127.0.0.1', PORT: '0', APP_ORIGIN: '',
      AUTH_MODE: 'email', DEV_EMAIL: 'true', ADMIN_EMAILS: 'operator-test@whu.edu.cn', DATA_DIR: temporary,
      LAB_LATITUDE: '30.5', LAB_LONGITUDE: '114.3', LAB_RADIUS_METERS: '100',
      LAB_OPEN_HOUR: '9', LAB_CLOSE_HOUR: '18', LAB_SLOT_MINUTES: '60', LAB_BOOKING_DAYS: '14',
      VIDEO_RETENTION_DAYS: '90', GRADER_DOCKER: 'false', DEVICES_FILE: '.runtime/no-fixtures.json',
      MATERIAL_ACCESS_FILE: '.runtime/no-download-fixtures.json'
    }
  });
  let logs = '';
  child.stdout.on('data', (chunk) => { logs += chunk.toString(); });
  child.stderr.on('data', (chunk) => { logs += chunk.toString(); });
  const stopped = new Promise((resolve) => child.on('close', resolve));
  t.after(async () => {
    child.kill();
    await stopped;
    disk?.close();
    await rm(temporary, { recursive: true, force: true });
  });
  const [ , endpoint] = await waitFor((value) => /Local (http:\/\/127\.0\.0\.1:\d+)\//.exec(value), () => logs);
  async function request(path, { body, cookie, raw, headers: supplied = {}, expected = 200 } = {}) {
    const headers = new Headers(supplied);
    if (cookie) headers.set('Cookie', cookie);
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    const response = await fetch(endpoint + path, {
      method: raw !== undefined || body !== undefined ? 'POST' : 'GET', headers,
      body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined
    });
    if (response.status !== expected) throw new Error(`${path}: expected ${expected}, received ${response.status} ${await response.text()}`);
    const isJson = response.headers.get('content-type')?.includes('application/json');
    return { value: isJson ? await response.json() : await response.arrayBuffer(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }
  async function login(email, studentId, name) {
    await request('/api/auth/code', { body: { email } });
    const code = await waitFor((output) => {
      const line = output.split(/\r?\n/).findLast((entry) => entry.includes(email));
      return /验证码 (\d{6})/.exec(line || '')?.[1];
    }, () => logs);
    return (await request('/api/auth/verify', { body: { email, code, ...(studentId ? { studentId, name, college: '测试学院' } : {}) } })).cookie;
  }
  const get = (path, cookie, expected) => request(path, { cookie, expected }).then((x) => x.value);
  const post = (path, cookie, body, expected) => request(path, { cookie, body, expected }).then((x) => x.value);
  const begin = (cookie, lessonId) => post('/api/learn/start', cookie, { lessonId });
  const submit = (cookie, lessonId, answer) => post('/api/learn/submit', cookie, { lessonId, answer });

  const guest = await get('/api/bootstrap');
  assert.equal(guest.user, null);
  assert.equal(guest.catalog.lessons.find((item) => item.id === 'rookie-first').body, undefined);
  assert.ok(guest.catalog.lessons.every((item) => item.diagram === undefined));
  assert.ok(guest.catalog.lessons.every((item) => item.tutorial === undefined));
  await get('/assets/lessons/rookie-first.png', undefined, 401);
  await get('/api/learn/history?lessonId=rookie-first', undefined, 401);
  await get('/api/resources', undefined, 401);
  await post('/api/auth/code', undefined, { email: 'outsider@example.edu' }, 400);
  await request('/api/auth/code', { body: { email: 'blocked@whu.edu.cn' }, headers: { Origin: 'https://different.invalid' }, expected: 403 });
  const student = await login('student-test@whu.edu.cn', 'TEST0001', '测试学生');
  const admin = await login('operator-test@whu.edu.cn');
  assert.equal((await get('/api/bootstrap', student)).user.role, 'student');
  await get('/api/admin', student, 403);
  await get('/api/admin/materials', student, 403);
  const index = await get('/api/admin/materials?visibility=review', admin);
  assert.ok(index.total > 0 && index.items.every((item) => item.path === undefined));
  assert.ok((await get('/api/resources?q=小派', student)).total >= 1);
  const wallet = await get('/api/wallet', student);
  assert.equal(wallet.balance, 200);

  const catalog = JSON.parse(await readFile(join(root, 'content/catalog.json'), 'utf8'));
  const safety = catalog.lessons.find((lesson) => lesson.id === 'safety');
  const learnerCatalog = (await get('/api/bootstrap', student)).catalog;
  const course = learnerCatalog.lessons.find((item) => item.id === 'rookie-first');
  const practiceSlots = {
    linux: ['practice-console', 'practice-script'],
    python: ['practice-console', 'practice-plan', 'practice-self-check'],
    ros: ['practice-console', 'practice-publisher']
  };
  for (const id of ['rookie-first', 'ssh', ...Object.keys(practiceSlots)]) {
    const { tutorial } = learnerCatalog.lessons.find(item => item.id === id);
    const guide = ['materials', 'practice', 'review'].map(section => {
      assert.ok(tutorial?.[section], id + ' ' + section);
      return tutorial[section];
    }).join('\n');
    assert.deepEqual([...guide.matchAll(/^## 第 ([1-6]) 步/gm)].map(match => Number(match[1])), [1, 2, 3, 4, 5, 6], id);
    if (id === 'ssh') {
      assert.match(tutorial.materials, /IPv4[\s\S]+Remote - SSH/);
      assert.match(tutorial.practice, /chmod \+x/);
    } else assert.equal([...guide.matchAll(/\*\*本步 AI 提示词\*\*/g)].length, 6, id);
    if (Object.hasOwn(practiceSlots, id)) {
      assert.deepEqual([...tutorial.practice.matchAll(/^<!-- (practice-[a-z-]+) -->$/gm)].map(match => match[1]), practiceSlots[id], id);
    }
  }
  for (const lesson of learnerCatalog.lessons) {
    assert.ok(lesson.diagram?.nodes?.length >= 3, lesson.id);
    assert.ok(lesson.steps?.length >= 1, lesson.id);
    const png = Buffer.from(await get(lesson.diagram.src, student));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', lesson.id);
  }
  const knownModelResources = await get('/api/resources?model=Mini%20Pi%2B', student);
  assert.ok(knownModelResources.facets.model.includes('Mini Pi+'));
  assert.ok(knownModelResources.items.length && knownModelResources.items.every((item) => item.model === 'Mini Pi+'));
  assert.ok(course.questions.length > 1);
  assert.equal(course.questions[0].correct, undefined);
  await post('/api/learn/start', student, { lessonId: 'rookie-first', trackId: 'foundations' }, 404);
  await post('/api/learn/start', student, { lessonId: 'rookie-first', trackId: 'rookie-to-race' });
  assert.equal((await get('/api/bootstrap', student)).learningRoutes[0].trackId, 'rookie-to-race');
  assert.equal((await submit(student, 'rookie-first', '{}')).passed, false);
  const questions = rookie.lessons.find((item) => item.id === 'rookie-first').assessment.questions;
  assert.equal((await submit(student, 'rookie-first', JSON.stringify(Object.fromEntries(questions.map((q) => [q.id, q.correct]))))).passed, true);
  await begin(student, 'rookie-route');
  assert.equal((await submit(student, 'rookie-route', encodedPlan)).simulation.targetsReached, 3);
  const history = (await get('/api/learn/history?lessonId=rookie-first', student)).attempts;
  assert.deepEqual(history.map((item) => item.status), ['passed','rejected']);
  assert.equal(Object.hasOwn(history[0], 'answer'), false);
  assert.ok(history[0].checks.every(item => item.status === 'passed'));
  assert.match((await get('/api/learn/attempts/' + history[0].id, student)).answer, /"file"/);
  await get('/api/learn/attempts/' + history[0].id, admin, 404);
  const operation = learnerCatalog.lessons.find((lesson) => lesson.kind === 'operation');
  await begin(student, operation.id);
  await post('/api/learn/submit', student, { lessonId: operation.id, answer: '没有验证码的记录' }, 400);
  const challenge = await post('/api/learn/challenge', student, { lessonId: operation.id });
  const evidence = await submit(student, operation.id, challenge.code + ' 我在受控课程环境下完成了练习，并核对了自己的学习目录。');
  assert.equal(evidence.status, 'pending');
  const criteria = Array.isArray(operation.rubric) ? operation.rubric.map((_, index) => index) : [];
  await post('/api/admin/reviews/' + evidence.id, admin, { status: 'passed', checks: criteria });
  assert.equal((await get('/api/bootstrap', student)).progress[operation.id].status, 'passed');

  const device = await post('/api/admin/devices', admin, {
    id: 'test-robot-01', model: '仅测试机器人', category: '测试', location: '测试台',
    status: 'available', hardware: '电机型', software: '自主'
  }, 201);
  assert.equal(device.id, 'test-robot-01');
  const date = new Date(Date.now() + (24 + 8) * 3600_000).toISOString().slice(0, 10);
  const availability = await get('/api/lab/availability?date=' + date);
  const slot = availability.items.find((item) => item.deviceId === device.id && item.available);
  assert.ok(slot);
  await post('/api/lab/book', student, slot, 403);
  await begin(student, 'safety');
  const booking = await post('/api/lab/book', student, slot, 201);
  await post('/api/lab/book', student, slot, 409);
  const safetyAssessment = JSON.parse(await readFile(join(root, 'content', 'assessment-upgrades.json'), 'utf8')).safety;
  const safetyEvidence = Object.fromEntries(safetyAssessment.questions.map((item) => [item.id, item.correct]));
  assert.equal((await submit(student, 'safety', JSON.stringify(safetyEvidence))).passed, true);
  disk = new DatabaseSync(join(temporary, 'lab.sqlite'));
  disk.prepare("UPDATE learning_clocks SET tick_at=? WHERE lesson_id='safety'").run(Date.now() - 6000);
  assert.equal((await post('/api/learn/time', student, { lessonId: 'safety', seconds: 5 })).seconds, 5);
  const credited = disk.prepare("SELECT seconds FROM learning_daily WHERE lesson_id='safety'").get();
  assert.equal(credited.seconds, 5);

  // The same lesson reuses course content across models, while field outcomes are bound to actual equipment.
  const fieldPath = '/api/admin/field';
  const fieldLesson = learnerCatalog.lessons.find(lesson => lesson.id === 'hardware-video');
  const packageInfo = (await get(fieldPath, admin)).packages.find(item => item.lessonId === fieldLesson.id && item.visibility === 'published');
  assert.ok(packageInfo?.sha256);
  const learner = (await get('/api/bootstrap', student)).user;
  const stamp = new Date().toISOString();
  disk.prepare("INSERT INTO progress(user_id,lesson_id,status,updated_at) VALUES(?,?,'passed',?)").run(learner.id, fieldLesson.id, stamp);
  disk.prepare("INSERT INTO submissions(id,user_id,lesson_id,kind,status,created_at) VALUES('pre-correlation',?,?,'video','passed',?)")
    .run(learner.id, fieldLesson.id, stamp);
  const historical = (await get('/api/bootstrap', student));
  assert.equal(historical.progress[fieldLesson.id].status, 'passed');
  assert.equal(historical.routeProgress.rosman[fieldLesson.id].status, 'started');
  const modelTracks = [['field-test-mini', 'Mini Pi+', 'minipi'], ['field-test-rosman', 'ROSMan', 'rosman']];
  const simultaneousStart = Date.now() - 120_000;
  const checkedIn = new Date(simultaneousStart).toISOString();
  const checkedOut = new Date(simultaneousStart + 60_000).toISOString();
  for (const [assetId, model, trackId] of modelTracks) {
    await post('/api/admin/devices', admin, { id: assetId, model, category: '测试', location: '测试工位', status: 'available', track: trackId }, 201);
    const created = await post(fieldPath, admin, {
      packageSha256: packageInfo.sha256, lessonId: fieldLesson.id, assetId, firmware: 'fixture', systemVersion: 'fixture',
      rosVersion: 'fixture', station: '测试工位', conditions: '仅用于 HTTP 集成测试', criteria: '测试假资料', occurredOn: stamp.slice(0, 10)
    }, 201);
    const path = fieldPath + '/' + created.id;
    await request(path + '/evidence?name=trace.log', {cookie: admin, raw: 'isolated test fixture\n', expected: 201});
    const manifest = await get(path + '/manifest-template', admin);
    await request(path + '/evidence?name=manifest.json', {
      cookie: admin, raw: JSON.stringify({ ...manifest, outcome: 'passed' }), expected: 201
    });
    await post(path + '/submit', admin, {});
    await post(path + '/approve', admin, { confirmed: true, decision: '测试证据流程' });
    disk.prepare('UPDATE field_releases SET reviewed_at=? WHERE id=?')
      .run(new Date(simultaneousStart - 1000).toISOString(), created.id);
    disk.prepare(`INSERT INTO bookings(id,user_id,device_id,start,end,status,checkin_at,checkout_at,checkin_model)
      VALUES(?,?,?,?,?,'completed',?,?,?)`)
      .run(assetId, learner.id, assetId, checkedIn, checkedOut, checkedIn, checkedOut, model);
    await post('/api/learn/start', student, { lessonId: fieldLesson.id, trackId });
  }
  const eligible = await get('/api/field?lessonId=hardware-video&trackId=rosman', student);
  assert.deepEqual(eligible.eligibleBookings.map(item => item.assetId), ['field-test-rosman']);
  const video = (trackId, assetId, expected) => request('/api/learn/video?' + new URLSearchParams({
    trackId, lessonId: fieldLesson.id, bookingId: assetId, packageSha256: packageInfo.sha256, name: '模型路线上机.mp4'
  }), {cookie: student, raw: Buffer.from('000000186674797069736f6d0000020069736f6d', 'hex'), expected}).then(item => item.value);
  await video('rosman', 'field-test-mini', 409);
  const miniAttempt = await video('minipi', 'field-test-mini', 201);
  await video('minipi', 'field-test-mini', 409);
  const rosmanAttempt = await video('rosman', 'field-test-rosman', 201);
  const pending = await get('/api/bootstrap', student);
  assert.equal(pending.pendingAssessments, 2);
  assert.deepEqual([pending.routeProgress.minipi[fieldLesson.id].status, pending.routeProgress.rosman[fieldLesson.id].status], ['pending', 'pending']);
  await post('/api/admin/reviews/' + miniAttempt.id, admin, { status: 'passed', checks: fieldLesson.rubric.map((_, i) => i) });
  await post('/api/admin/reviews/' + rosmanAttempt.id, admin, { status: 'rejected', checks: [0], feedback: '补测按规范停机和复位的步骤' });
  const revised = await get('/api/bootstrap', student);
  assert.deepEqual([revised.routeProgress.minipi[fieldLesson.id].status, revised.routeProgress.rosman[fieldLesson.id].status], ['passed', 'rejected']);
  const rosmanHistory = (await get('/api/learn/history?lessonId=hardware-video&trackId=rosman', student)).attempts;
  assert.equal(rosmanHistory.find(item => item.id === miniAttempt.id).countsForRoute, false);
  assert.equal(rosmanHistory.find(item => item.id === rosmanAttempt.id).countsForRoute, true);
  assert.ok(rosmanHistory.find(item => item.id === rosmanAttempt.id).rubric.some(item => !item.passed));
  const people = await get('/api/admin?section=people', admin);
  const measured = people.users.find(item => item.id === learner.id);
  assert.equal(measured.practice.count, 2);
  assert.equal(measured.practice.seconds, 60);
  assert.deepEqual([measured.routeProofs.minipi.status, measured.routeProofs.rosman.status], ['passed', 'rejected']);

  disk.prepare('UPDATE bookings SET start=?,end=? WHERE id=?').run(
    new Date(Date.now() - 60_000).toISOString(), new Date(Date.now() + 3600_000).toISOString(), booking.id);
  const condition = { id: booking.id, latitude: 30.5, longitude: 114.3, accuracy: 20, condition: 'normal' };
  await post('/api/lab/booking', student, { ...condition, action: 'checkin', latitude: 31 }, 403);
  assert.equal((await post('/api/lab/booking', student, { ...condition, action: 'checkin' })).status, 'checked_in');
  await post('/api/lab/card', student, { bookingId: booking.id, card: 'test-card', action: 'borrow' });
  await post('/api/lab/booking', student, { ...condition, action: 'checkout' }, 409);
  await post('/api/lab/card', student, { bookingId: booking.id, card: 'test-card', action: 'return' });
  assert.equal((await post('/api/lab/booking', student, { ...condition, action: 'checkout' })).status, 'completed');

  const started = rookie.lessons.filter((item) => item.kind === 'video').slice(0, 2);
  const uploaded = [];
  const prefixFixture = Buffer.from('000000186674797069736f6d0000020069736f6d', 'hex');
  for (const lesson of started) {
    await begin(student, lesson.id);
    const headers = lesson.id === 'rookie-reproduce'
      ? { 'X-Lab-Replay-Notes': encodeURIComponent('测试固定版本与输入，附基线和变体复跑命令。') }
      : {};
    const { value } = await request('/api/learn/video?lessonId=' + lesson.id + '&name=fixture.mp4', {
      cookie: student, raw: prefixFixture, headers, expected: 201
    });
    uploaded.push(value.id);
    await post('/api/admin/reviews/' + value.id, admin, { status: 'passed' }, 400);
    await post('/api/admin/reviews/' + value.id, admin, {
      status: 'passed', feedback: '测试评分', archived: uploaded.length === 1, checks: lesson.rubric.map((_, index) => index)
    });
  }
  const reviewId = uploaded[0];
  assert.match(disk.prepare('SELECT file_key FROM submissions WHERE id=?').get(reviewId).file_key, /^archive\//);
  await get('/api/admin/video/' + reviewId, student, 403);
  const clip = await request('/api/admin/video/' + reviewId + '?play=1', { cookie: admin, headers: { Range: 'bytes=0-7' }, expected: 206 });
  assert.equal(clip.value.byteLength, 8);
  disk.prepare('UPDATE submissions SET created_at=? WHERE id IN (?,?)').run('2001-01-01T00:00:00Z', ...uploaded);
  const absent = 'missing-before-purge';
  disk.prepare(`INSERT INTO submissions (id,user_id,lesson_id,kind,status,file_name,file_key,created_at,feedback)
    SELECT ?,user_id,lesson_id,kind,status,?, ?,created_at,feedback FROM submissions WHERE id=?`)
    .run(absent, 'missing.mp4', 'missing.mp4', uploaded[1]);
  const retention = '/api/admin/videos/retention';
  await get(retention, student, 403);
  const preview = await get(retention, admin);
  assert.equal(preview.retentionDays,90);
  assert.equal(preview.counts.eligible,2);
  assert.equal(preview.counts.archived,1);
  assert.deepEqual(preview.runs,[]);
  const cleanup = await post('/api/admin/videos/purge', admin, {});
  assert.deepEqual(cleanup.result, { removed:1, alreadyMissing:1, failed:0, heldForCourseReview:0, heldForTeamReview:0 });
  const report = await get(retention, admin);
  assert.equal(report.counts.eligible,0);
  assert.equal(report.runs[0].source,'manual');
  assert.ok(report.runs[0].actorName);
  assert.equal(report.runs[0].removed,1);
  assert.equal(report.runs[0].alreadyMissing,1);
  assert.ok(report.runs[0].completedAt);
  const statuses = (await get('/api/admin?section=reviews',admin)).reviews;
  assert.equal(statuses.find(item => item.id === uploaded[1]).retentionOutcome,'removed');
  assert.equal(statuses.find(item => item.id === absent).retentionOutcome,'already_missing');
  assert.equal(statuses.find(item => item.id === uploaded[1]).reviewHistory[0].checks.length,started[1].rubric.length);
  await get('/api/admin/video/' + uploaded[0], admin);
  await get('/api/admin/video/' + uploaded[1], admin, 404);
  assert.equal((await get('/api/bootstrap', student)).progress[started[1].id].status, 'passed');

  const reward = await post('/api/wallet/requests', student, { kind: 'assisting', details: '测试助管申请' }, 201);
  await post('/api/admin/wallet/' + reward.id, admin, { state: 'approved' });
  assert.equal((await get('/api/wallet', student)).balance, 205);
  assert.ok((await get('/api/admin', admin)).stats);

});
