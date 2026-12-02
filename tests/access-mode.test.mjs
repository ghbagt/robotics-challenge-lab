import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { signOperationReceipt } from '../server/operation-receipts.mjs';
import { chinaDay } from '../server/booking-hours.mjs';
import { sixlegStarterObservation } from '../public/sixleg-support-practice.js';
import { competitionPracticeVersion, competitionStarter, competitionTask } from '../public/competition-assessment.js';
import { configuredPythonBackend } from '../server/grade.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

async function setup(t, overrides = {}) {
  const runtime = join(root, '.runtime');
  await mkdir(runtime, { recursive: true });
  const dataDir = await mkdtemp(join(runtime, 'access-test-'));
  let child;
  let closed;
  let origin;

  async function stop() {
    if (!child) return;
    child.kill();
    await closed;
    child = null;
  }

  async function start() {
    child = spawn(process.execPath, ['server/index.mjs'], {
      cwd: root, windowsHide: true, env: {
        ...process.env, HOST: '127.0.0.1', PORT: '0', APP_ORIGIN: '', DATA_DIR: dataDir,
        AUTH_MODE: '', DEV_EMAIL: 'false', ADMIN_EMAILS: '', SMTP_HOST: '', SMTP_PORT: '',
        SMTP_SECURE: '', SMTP_USER: '', SMTP_PASS: '', SMTP_FROM: '',
        DEVICES_FILE: '.runtime/no-fixtures.json',
        MATERIAL_ACCESS_FILE: '.runtime/no-download-fixtures.json', OPERATION_KEYS_FILE: '', ...overrides
      }
    });
    let logs = '';
    child.stdout.on('data', (chunk) => { logs += chunk.toString(); });
    child.stderr.on('data', (chunk) => { logs += chunk.toString(); });
    closed = new Promise((resolve) => child.once('close', resolve));
    for (let i = 0; i < 150; i++) {
      const port = /Local http:\/\/(?:127\.0\.0\.1|0\.0\.0\.0):(\d+)\//.exec(logs)?.[1];
      if (port) {
        origin = 'http://127.0.0.1:' + port;
        return (path, options) => send(origin + path, options);
      }
      if (child.exitCode !== null) break;
      await delay(30);
    }
    throw new Error('Server failed to start: ' + logs);
  }

  t.after(async () => {
    await stop();
    await rm(dataDir, { recursive: true, force: true });
  });

  const apiClient = await start();
  return { send: apiClient, dataDir, address: () => origin, restart: async () => { await stop(); return start(); } };
}

function send(url, { body, cookie, headers = {}, status = 200 } = {}) {
  const hasBody = body !== undefined;
  const data = hasBody ? JSON.stringify(body) : '';
  return new Promise((resolve, reject) => {
    const req = httpRequest(url, {
      method: hasBody ? 'POST' : 'GET',
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
        ...(hasBody ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
        ...headers
      }
    }, async (res) => {
      try {
        const chunks = [];
        for await (const chunk of res) chunks.push(chunk);
        const output = Buffer.concat(chunks).toString('utf8');
        assert.equal(res.statusCode, status, new URL(url).pathname + ': ' + output);
        resolve({
          value: JSON.parse(output),
          cookie: res.headers['set-cookie']?.[0]?.split(';')[0]
        });
      } catch (error) { reject(error); }
    });
    req.setTimeout(5000, () => req.destroy(new Error('Request timed out')));
    req.on('error', reject);
    req.end(data);
  });
}

function inFixtureDatabase(dataDir, callback, trial = false) {
  const db = new DatabaseSync(trial ? join(dataDir,'trial','lab.sqlite') : join(dataDir,'lab.sqlite'));
  try { return callback(db); } finally { db.close(); }
}

function provisionReportUser(db, { id, email, name, role }, at) {
  db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?)').run(id, email, name, 'REPORT-' + id, '测试学院', role, at, at);
}

function provisionReportSession(db, userId) {
  const token = randomBytes(32).toString('hex');
  const digest = createHash('sha256').update(token).digest('hex');
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest, userId, Date.now()+3_600_000);
  return 'lab_session=' + token;
}

function checkPublicLessonIndex(bootstrap) {
  const publicKeys = new Set(['id','title','description','kind','category','minutes','keywords','published','relatedLesson']);
  const restricted = new Set(bootstrap.catalog.lessons.flatMap(lesson => Object.keys(lesson).filter(key => !publicKeys.has(key))));
  assert.deepEqual([...restricted], []);
  const item = bootstrap.catalog.lessons.find(lesson => lesson.id === 'ssh');
  assert.ok(item?.title && item.description && item.kind && item.minutes);
}

test('formal deployment role changes are reflected consistently in authorization, people, reports and review queues', async t => {
  const manager = { id:'manager', email:'report-manager-fixture@whu.edu.cn', name:'测试管理员', role:'admin' };
  const former = { id:'former', email:'report-former-fixture@whu.edu.cn', name:'旧指导人回归样例', role:'teacher' };
  const current = { id:'current', email:'REPORT-CURRENT-FIXTURE@whu.edu.cn', name:'新指导人回归样例', role:'student' };
  const deployment = { AUTH_MODE:'email', ADMIN_EMAILS:manager.email, TEACHER_EMAILS:former.email };
  const rig = await setup(t, deployment);
  let api = rig.send;
  const credentials = inFixtureDatabase(rig.dataDir, db => {
    const at = new Date().toISOString();
    for (const member of [manager, former, current]) provisionReportUser(db, member, at);
    const add = db.prepare(`INSERT INTO submissions(id,user_id,lesson_id,kind,status,answer,created_at,grading_version)
      VALUES(?,?,'safety','auto','passed',?,?,'scenario-v2')`);
    for (const member of [former,current]) add.run('attempt-'+member.id, member.id, '隔离配置样例', at);
    return Object.fromEntries([manager,former,current].map(member => [member.id, provisionReportSession(db, member.id)]));
  });
  const account = member => api('/api/bootstrap', { cookie:credentials[member.id] }).then(reply => reply.value.user);
  const queue = (member, status=200) => api('/api/admin/auto-attempts?lessonId=safety', { cookie:credentials[member.id], status }).then(reply => reply.value);
  const csv = async () => {
    const response = await fetch(rig.address() + '/api/admin/progress-report?scope=students', { headers:{ Cookie:credentials.manager } });
    assert.equal(response.status, 200);
    return response.text();
  };
  assert.equal((await account(former)).role, 'teacher');
  assert((await csv()).includes(current.name));
  deployment.TEACHER_EMAILS = [manager.email,current.email].join(',');
  api = await rig.restart();
  assert.equal((await account(manager)).role, 'admin');
  assert.equal((await account(former)).role, 'student');
  assert.equal((await account(current)).role, 'teacher');
  assert.deepEqual((await queue(current)).items.map(row => row.id), ['attempt-former']);
  await queue(former,403);
  const people = (await api('/api/admin?section=people', { cookie:credentials.manager })).value.users;
  assert.equal(people.find(row => row.id === current.id).role, 'teacher');
  assert.equal(people.find(row => row.id === former.id).role, 'student');
  const exported = await csv();
  assert(exported.includes(former.name));
  assert(!exported.includes(current.name));
  assert(!exported.includes(manager.name));
  assert.equal(inFixtureDatabase(rig.dataDir, db => db.prepare('SELECT COUNT(*) AS total FROM submissions').get().total), 2);
});

test('test-only restart preserves historical official staff until saved formal access is activated', async t => {
  const manager = { id:'switch-admin', email:'report-switch-admin@whu.edu.cn', name:'配置管理员样例', role:'admin' };
  const former = { id:'switch-former', email:'report-switch-former@whu.edu.cn', name:'历史正式教师样例', role:'teacher' };
  const current = { id:'switch-current', email:'report-switch-current@whu.edu.cn', name:'正式新教师样例', role:'student' };
  const deployment = { AUTH_MODE:'test', TEACHER_EMAILS:'invalid-domain@example.invalid' };
  const rig = await setup(t, deployment);
  let api = rig.send;
  const at = new Date().toISOString();
  inFixtureDatabase(rig.dataDir, db => {
    for (const member of [manager,former,current]) provisionReportUser(db, member, at);
  });
  const role = (id, trial=false) => inFixtureDatabase(rig.dataDir, db => db.prepare('SELECT role FROM users WHERE id=?').get(id).role, trial);
  api = await rig.restart();
  assert.equal(role(former.id), 'teacher');
  const previewAdmin = await api('/api/auth/test', { body:{ role:'admin' } });
  const previewTeacher = await api('/api/auth/test', { body:{ role:'teacher' } });
  const settings = { smtpHost:'mail.fixture.invalid', smtpFrom:'fixtures@fixture.invalid', smtpPort:465, smtpSecure:true,
    adminEmails:[manager.email], teacherEmails:[current.email,manager.email] };
  const save = (body,status=200) => api('/api/admin/access', { cookie:previewAdmin.cookie, body, status }).then(reply => reply.value);
  await save({ ...settings, mode:'test' });
  await save({ mode:'email' },409);
  assert.equal(role(former.id), 'teacher');
  assert.equal(role(previewTeacher.value.user.id,true), 'teacher');
  // The local synthetic fixture represents an already confirmed configuration without sending mail.
  inFixtureDatabase(rig.dataDir, db => {
    const smtpValues = [settings.smtpHost,settings.smtpPort,settings.smtpSecure,'','',settings.smtpFrom];
    const digest = createHash('sha256').update(JSON.stringify(smtpValues)).digest('hex');
    db.prepare("INSERT INTO access_smtp_checks(kind,config_sha,verified_at,email) VALUES('delivery',?,?,?)").run(digest,at,manager.email);
  });
  assert.equal((await save({ mode:'email' })).reauthRequired, true);
  assert.equal(role(former.id), 'student');
  assert.equal(role(current.id), 'teacher');
  assert.equal(role(manager.id), 'admin');
  assert.equal(role(previewTeacher.value.user.id,true), 'teacher');
  await api('/api/admin/auto-attempts', { cookie:previewTeacher.cookie, status:401 });
  const [managerSession, teacherSession] = inFixtureDatabase(rig.dataDir, db =>
    [provisionReportSession(db, manager.id), provisionReportSession(db, current.id)]);
  deployment.TEACHER_EMAILS = former.email;
  api = await rig.restart();
  assert.equal((await api('/api/bootstrap', { cookie:teacherSession })).value.user.role, 'teacher');
  assert.deepEqual((await api('/api/admin/access', { cookie:managerSession })).value.teacherEmails, settings.teacherEmails);
  assert.equal(role(former.id), 'student');
  assert.equal(role(previewTeacher.value.user.id,true), 'teacher');
});

test('the admin can close an overdue attendance exception without clearing loans or certifying practice', async t => {
  const rig = await setup(t, { LAB_LATITUDE:'30.5', LAB_LONGITUDE:'114.3' });
  let api = rig.send;
  const signIn = role => api('/api/auth/test', { body:{ role } });
  const owner = await signIn('student');
  const successor = await signIn('student');
  const currentLearner = await signIn('student');
  const administrator = await signIn('admin');
  const teacher = await signIn('teacher');
  const bootstrap = account => api('/api/bootstrap', { cookie:account.cookie }).then(result => result.value);
  const post = (path, account, body, status=200) => api(path, { cookie:account?.cookie, body, status }).then(result => result.value);
  const devices = (await bootstrap(successor)).catalog.devices.filter(device => device.id.startsWith('booking-demo-'));
  assert(devices.length >= 2);
  const [robot, spare] = devices;
  const now = Date.now();
  const date = chinaDay(now - 86_400_000);
  const time = (offset) => new Date(now + offset).toISOString();
  const start = new Date(date + 'T09:00:00+08:00').toISOString();
  const end = new Date(date + 'T10:00:00+08:00').toISOString();
  const groupId = '8a6064d6-315e-49b5-9699-6d2dfc6df7fa';
  const oldId = 'overdue-fixture';
  const nextId = 'successor-fixture';
  const unexpiredId = 'on-time-fixture';
  const inspect = (subfolder, read) => {
    const db = new DatabaseSync(join(rig.dataDir, ...subfolder, 'lab.sqlite'));
    try { return read(db); } finally { db.close(); }
  };
  inspect(['trial'], db => {
    const add = db.prepare(`INSERT INTO bookings(id,user_id,device_id,start,end,status,checkin_at,checkin_model,checkin_lat,checkin_lon)
      VALUES(?,?,?,?,?,?,?,?,?,?)`);
    add.run(oldId, owner.value.user.id, robot.id, start, end, 'checked_in', start, robot.model, 30.5, 114.3);
    add.run(nextId, successor.value.user.id, robot.id, time(-60_000), time(1_800_000), 'booked', null, null, null, null);
    add.run(unexpiredId, currentLearner.value.user.id, spare.id, time(-60_000), time(1_800_000), 'checked_in', time(-60_000), spare.model, 30.5, 114.3);
    db.prepare("INSERT INTO progress(user_id,lesson_id,status,updated_at) VALUES(?,'safety','passed',?)").run(successor.value.user.id, time(-86_400_000));
    db.prepare(`INSERT INTO booking_groups(id,date,user_id,email,name,student_id,team,command,cancellation_digest,created_at)
      VALUES(?,?,?,?,?,?,?,'','fixture',?)`).run(groupId, date, owner.value.user.id, owner.value.user.email, owner.value.user.name,
      owner.value.user.studentId, '隔离复测队', start);
    const number = db.prepare('SELECT robot_no FROM booking_robots WHERE device_id=?').get(robot.id).robot_no;
    db.prepare('INSERT INTO booking_group_slots VALUES(?,?,?,9)').run(groupId, oldId, number);
    db.prepare('INSERT INTO loans(id,user_id,booking_id,card,borrowed_at) VALUES(?,?,?,?,?)')
      .run('loan-fixture', owner.value.user.id, oldId, '共享测试卡', start);
  });
  const appointment = '/api/lab/booking';
  const coords = { latitude:30.5, longitude:114.3, accuracy:10, condition:'normal' };
  const checkIn = { action:'checkin', id:nextId, ...coords };
  const close = { action:'interrupt', id:oldId, reason:'已确认人员离场并安全停机，内存卡等待归还。' };
  assert.match((await post(appointment, successor, checkIn, 409)).error, /已有待签退/);
  await post(appointment, undefined, close, 401);
  await post(appointment, owner, close, 403);
  await post(appointment, teacher, close, 403);
  await post(appointment, administrator, { ...close, reason:'  ' }, 400);
  await post(appointment, administrator, { ...close, id:unexpiredId }, 409);
  const closed = await post(appointment, administrator, close);
  assert.equal(closed.status, 'interrupted');
  assert.equal(closed.interruption.openLoanCount, 1);
  assert.deepEqual(await post(appointment, administrator, close), closed);
  await post(appointment, administrator, { ...close, reason:'尝试覆盖原记录' }, 409);
  await post(appointment, owner, { action:'checkout', id:oldId, ...coords }, 409);
  const preserved = (await bootstrap(owner)).lab;
  const previous = preserved.bookings.find(item => item.id === oldId);
  assert.deepEqual([previous.start, previous.end, previous.checkinAt, previous.checkoutAt], [start,end,start,null]);
  assert.deepEqual(previous.interruption, closed.interruption);
  assert.equal(preserved.loans.find(item => item.id === 'loan-fixture').returnedAt, null);
  assert.equal((await bootstrap(successor)).lab.bookings.some(row => row.id === oldId), false);
  const manager = (await post('/api/booking/rpc', administrator, { name:'super_get_data', args:{ p_date_from:date, p_date_to:date } })).data;
  const grouped = manager.bookings.find(item => item.id === groupId);
  assert.deepEqual([grouped.status,grouped.practice_status,grouped.can_admin_cancel,grouped.slots[0].active], ['active','interrupted',false,true]);
  await post('/api/booking/rpc', administrator, { name:'super_admin_cancel', args:{ p_booking_id:groupId } }, 409);
  const people = (await api('/api/admin?section=people', { cookie:administrator.cookie })).value;
  assert.deepEqual(people.users.find(user => user.id === owner.value.user.id).practice, { count:0, seconds:0 });
  assert.equal((await api('/api/field?lessonId=hardware-video', { cookie:owner.cookie })).value.eligibleBookings.length, 0);
  assert.equal((await post(appointment, successor, checkIn)).status, 'checked_in');
  await post('/api/lab/card', successor, { action:'borrow', bookingId:nextId, card:'共享测试卡' }, 409);

  api = await rig.restart();
  const dashboard = (await api('/api/admin?section=practice', { cookie:administrator.cookie })).value;
  const adminRow = dashboard.bookings.find(item => item.id === oldId);
  assert.deepEqual(adminRow.interruption, { ...closed.interruption, operatorName:administrator.value.user.name });
  assert.equal(adminRow.checkout_at, null);
  assert.equal(adminRow.checkout_lat, null);
  assert.equal(adminRow.checkout_lon, null);
  assert.equal(adminRow.checkin_lat, 30.5);
  assert.equal(dashboard.loans.find(item => item.id === 'loan-fixture').returned_at, null);
  assert.equal(inspect(['trial'], db => db.prepare('SELECT COUNT(*) AS total FROM booking_interruptions').get().total), 1);
  assert.equal(inspect([], db => db.prepare('SELECT COUNT(*) AS total FROM booking_interruptions').get().total), 0);
});

test('a completed practice can submit against its exact previously published hardware ZIP without reopening downloads', async t => {
  const rig = await setup(t);
  const api = rig.send;
  const student = await api('/api/auth/test', { body:{ role:'student' } });
  const other = await api('/api/auth/test', { body:{ role:'student' } });
  const admin = await api('/api/auth/test', { body:{ role:'admin' } });
  const lessonId = 'slalom-video', trackId = 'slalom', assetId = 'historical-minipi-fixture';
  const get = (path, actor) => api(path, { cookie:actor.cookie }).then(reply => reply.value);
  const post = (path, actor, body, status=200) => api(path, { cookie:actor.cookie, body, status }).then(reply => reply.value);
  async function upload(path, actor, body, status=201) {
    const res = await fetch(rig.address()+path, { method:'POST', headers:{ Cookie:actor.cookie, 'Content-Type':'application/octet-stream' }, body });
    const result = await res.json();
    assert.equal(res.status, status, JSON.stringify(result));
    return result;
  }
  const versions = (await get('/api/admin/field', admin)).packages.filter(item => item.lessonId === lessonId);
  const prior = versions.find(item => item.visibility === 'published');
  const revised = versions.find(item => item.version === '1.0.2');
  assert(prior && revised && prior.sha256 !== revised.sha256);
  await post('/api/admin/devices', admin, { id:assetId, model:'Mini Pi+', category:'隔离测试', location:'测试工位', status:'available', track:'minipi' },201);
  const release = (await post('/api/admin/field', admin, { packageSha256:prior.sha256, lessonId, assetId,
    firmware:'fixture-fw', systemVersion:'fixture-os', rosVersion:'fixture-ros', station:'测试工位', conditions:'隔离版本测试条件',
    criteria:'隔离合成判据核对', occurredOn:chinaDay() },201)).id;
  const releasePath = '/api/admin/field/' + release;
  const originalTrace = 'synthetic verified evidence A';
  const original = (await upload(releasePath+'/evidence?name=trace.log', admin, originalTrace)).id;
  const manifest = await get(releasePath+'/manifest-template', admin);
  await upload(releasePath+'/evidence?name=manifest.json', admin, JSON.stringify({ ...manifest, outcome:'passed' }));
  await post(releasePath+'/submit', admin, {});
  await post(releasePath+'/approve', admin, { confirmed:true, decision:'隔离测试审批流程' });
  const at = (offset, reference=Date.now()) => new Date(reference+offset).toISOString();
  const booked = (id, checkin, checkout) => inFixtureDatabase(rig.dataDir, db => db.prepare(`INSERT INTO bookings
    (id,user_id,device_id,start,end,status,checkin_at,checkout_at,checkin_model) VALUES(?,?,?,?,?,'completed',?,?,?)`)
    .run(id,student.value.user.id,assetId,checkin,checkout,checkin,checkout,'Mini Pi+'), true);
  const originalTime = Date.now();
  inFixtureDatabase(rig.dataDir, db => db.prepare('UPDATE field_releases SET reviewed_at=? WHERE id=?')
    .run(at(-180_000,originalTime),release),true);
  const bookingId = 'pre-publish-fixture';
  booked(bookingId,at(-120_000,originalTime),at(-60_000,originalTime));
  booked('before-approval-fixture',at(-240_000,originalTime),at(-200_000,originalTime));
  for (const user of [student,other]) await post('/api/learn/start',user,{ lessonId,trackId });
  const view = actor => get('/api/field?'+new URLSearchParams({ lessonId,trackId }),actor);
  assert.deepEqual((await view(student)).eligibleBookings.map(item => [item.bookingId,item.historical]),[[bookingId,false]]);
  const publish = action => post('/api/admin/kits',admin,{ action,lessonId,sha256:revised.releaseSha256 });
  await publish('publish');
  const active = await view(student);
  assert.deepEqual(active.packages.map(item => [item.sha256,item.approved]),[[revised.sha256,false]]);
  assert.deepEqual(active.eligibleBookings.map(item => [item.bookingId,item.packageSha256,item.packageVersion,item.historical]),
    [[bookingId,prior.sha256,prior.version,true]]);
  assert.deepEqual((await view(other)).eligibleBookings,[]);
  const bytes = Buffer.from('000000186674797069736f6d0000020069736f6d','hex');
  const submit = (actor, hash, status, selected=bookingId) => upload('/api/learn/video?'+new URLSearchParams({ lessonId,trackId,
    bookingId:selected,packageSha256:hash,name:'fixture.mp4' }),actor,bytes,status);
  await submit(other,prior.sha256,409);
  await submit(student,revised.sha256,409);
  const protectedZip = rig.address()+'/api/learn/kits/'+lessonId+'/download?'+new URLSearchParams({ variant:'hardware',model:'Mini Pi+',release:prior.releaseSha256 });
  const zipStatus = async headers => {
    const response = await fetch(protectedZip,{ method:'HEAD',headers });
    return response.status;
  };
  assert.equal(await zipStatus({}),401);
  assert.equal(await zipStatus({ Cookie:student.cookie,'X-Forwarded-For':'203.0.113.20' }),401);
  assert.equal(await zipStatus({ Cookie:student.cookie }),403);
  assert.equal(await zipStatus({ Cookie:admin.cookie }),200);

  const staged = await publish('stage');
  const stagedAt = Date.parse(staged.history[0].createdAt);
  const duringStage = 'stage-only-fixture';
  booked(duringStage,at(1,stagedAt),at(2,stagedAt));
  assert.deepEqual((await view(student)).packages,[]);
  assert.deepEqual((await view(student)).eligibleBookings,[]);
  await submit(student,prior.sha256,409);
  await publish('publish');
  assert.deepEqual((await view(student)).eligibleBookings.map(item => item.bookingId),[bookingId]);
  await submit(student,prior.sha256,409,duringStage);
  const key = inFixtureDatabase(rig.dataDir, db => db.prepare('SELECT file_key FROM field_evidence WHERE id=?').get(original).file_key, true);
  const traceFile = join(rig.dataDir,'trial','field-evidence',key);
  await writeFile(traceFile,'synthetic verified evidence B');
  assert.deepEqual((await view(student)).eligibleBookings,[]);
  await submit(student,prior.sha256,409);
  await writeFile(traceFile,originalTrace);
  const accepted = await submit(student,prior.sha256,201);
  await post(releasePath+'/revoke',admin,{ decision:'隔离测试撤销历史版本放行' });
  assert.deepEqual((await view(student)).eligibleBookings,[]);
  await submit(student,prior.sha256,409);
  const history = await get('/api/learn/history?'+new URLSearchParams({ lessonId,trackId }),student);
  const saved = history.attempts.find(item => item.id === accepted.id);
  assert.equal(saved.field.packageSha256,prior.sha256);
  assert.equal(saved.field.releaseId,release);
  assert.equal(saved.field.bookingId,bookingId);
});

test('formal video review cannot pass an unavailable original and explicitly returns it for resubmission', async t => {
  const teacher = { id:'teacher',email:'video-review-teacher@whu.edu.cn',name:'隔离审核教师',role:'teacher' };
  const student = { id:'student',email:'video-review-learner@whu.edu.cn',name:'隔离审核学生',role:'student' };
  const rig = await setup(t,{ AUTH_MODE:'email',TEACHER_EMAILS:teacher.email });
  const api = rig.send;
  const [teacherSession,studentSession] = inFixtureDatabase(rig.dataDir,db => {
    for (const user of [teacher,student]) provisionReportUser(db,user,new Date().toISOString());
    return [provisionReportSession(db,teacher.id),provisionReportSession(db,student.id)];
  });
  const lessonId = 'rookie-vision-record', trackId = 'rookie-to-race';
  const overview = () => api('/api/bootstrap',{ cookie:studentSession }).then(reply => reply.value);
  const bootstrap = await overview();
  assert.equal(bootstrap.access.mode,'email');
  const lesson = bootstrap.catalog.lessons.find(item => item.id === lessonId);
  assert(lesson.rubric.length>0);
  await api('/api/learn/start',{ cookie:studentSession,body:{ lessonId,trackId } });
  async function upload() {
    const query = new URLSearchParams({ lessonId,trackId,name:'fixture.mp4',assessmentVersion:lesson.assessmentVersion });
    const response = await fetch(rig.address()+'/api/learn/video?'+query,{ method:'POST',
      headers:{ Cookie:studentSession,'Content-Type':'video/mp4' },body:Buffer.from('000000186674797069736f6d0000020069736f6d','hex') });
    assert.equal(response.status,201);
    return response.json();
  }
  const queue = id => api('/api/admin?section=reviews',{ cookie:teacherSession }).then(reply=>reply.value.reviews.find(row=>row.id===id));
  const history = () => api('/api/learn/history?'+new URLSearchParams({ lessonId,trackId }),{ cookie:studentSession })
    .then(reply=>reply.value.attempts);
  const review = (id,body,status=200) => api('/api/admin/reviews/'+id,{ cookie:teacherSession,body,status }).then(reply=>reply.value);
  const removeOriginal = id => unlink(join(rig.dataDir,'videos',inFixtureDatabase(rig.dataDir,db =>
    db.prepare('SELECT file_key FROM submissions WHERE id=?').get(id).file_key)));
  const first = await upload();
  assert.equal((await queue(first.id)).hasVideo,true);
  assert.equal((await history()).find(row=>row.id===first.id).hasFile,true);
  await removeOriginal(first.id);
  assert.equal((await queue(first.id)).hasVideo,false);
  assert.equal((await history()).find(row=>row.id===first.id).hasFile,false);
  await api('/api/admin/video/'+first.id,{ cookie:teacherSession,status:404 });
  const criteria = lesson.rubric.map((_,index)=>index);
  assert.match((await review(first.id,{ status:'passed',checks:criteria },409)).error,/原件不可用/);
  await review(first.id,{ status:'passed',checks:criteria,archived:true },409);
  assert.equal((await overview()).progress[lessonId].status,'pending');
  assert.deepEqual((await queue(first.id)).reviewHistory,[]);
  await review(first.id,{ status:'rejected' },400);
  const note = '请重新上传包含输入图像、参数设置与输出对照的完整录屏。';
  await review(first.id,{ status:'rejected',feedback:note,expectedReviewId:'' });
  assert.deepEqual((await history()).map(row=>[row.status,row.hasFile,row.feedback]),[['rejected',false,note]]);
  const second = await upload();
  await review(second.id,{ status:'passed',checks:criteria,archived:true });
  assert.equal((await queue(second.id)).hasVideo,true);
  await removeOriginal(second.id);
  await review(second.id,{ status:'rejected',feedback:note,archived:false },409);
  assert.equal((await overview()).progress[lessonId].status,'passed');
  assert.deepEqual((await history()).map(row=>[row.status,row.hasFile]),[['passed',false],['rejected',false]]);
  assert.deepEqual((await queue(second.id)).reviewHistory.map(row=>row.status),['passed']);
});

test('local preview grants isolated student and admin sessions without school email', async (t) => {
  const { send: api } = await setup(t);
  const anonymous = (await api('/api/bootstrap')).value;
  checkPublicLessonIndex(anonymous);
  const mode = anonymous.access;
  assert.equal(mode.mode, 'test');
  assert.equal(mode.testAvailable, true);

  const student = await api('/api/auth/test', { body: { role: 'student' } });
  const secondStudent = await api('/api/auth/test', { body: { role: 'student' } });
  const admin = await api('/api/auth/test', { body: { role: 'admin' } });
  const teacher = await api('/api/auth/test', { body: { role: 'teacher' } });
  assert.equal(teacher.value.user.role, 'teacher');
  await api('/api/admin?section=reviews', { cookie: teacher.cookie });
  await api('/api/admin/field', { cookie: teacher.cookie });
  await api('/api/admin?section=overview', { cookie: teacher.cookie, status: 403 });
  await api('/api/admin/kits', { cookie: teacher.cookie, status: 403 });
  await api('/api/admin/access', { cookie: teacher.cookie, status: 403 });
  await api('/api/admin/field', { cookie: student.cookie, status: 403 });
  assert.equal(student.value.user.isTest, true);
  assert.equal(student.value.user.role, 'student');
  assert.notEqual(student.value.user.id, secondStudent.value.user.id);
  assert.equal(admin.value.user.isTest, true);
  assert.equal(admin.value.user.role, 'admin');
  assert.ok(admin.cookie && student.cookie);
  const learning = (await api('/api/bootstrap', { cookie:student.cookie })).value.catalog.lessons.find(lesson => lesson.id === 'ssh');
  assert.equal(typeof learning.criteria,'string');
  assert.ok(learning.tutorial?.materials && learning.prompt);
  const { readiness } = (await api('/api/admin?section=overview', { cookie: admin.cookie })).value;
  assert.equal(readiness.mode, 'test');
  assert.deepEqual(readiness.mail, { configured: false, confirmedAt: null });
  assert.ok(readiness.hardware.publishedPackages > 0);
  assert.equal(readiness.hardware.recordedApprovals, 0);
  assert.equal(readiness.grading.passingRecords, 0);
  assert.deepEqual(readiness.connections.map(item => item.lessonId), ['ssh', 'vpn']);
  assert.doesNotMatch(JSON.stringify(readiness), /smtpPassword|latitude|longitude|@|credential/u);
  assert.equal(student.value.user.email, '');
  const sameIdentity = (await api('/api/auth/test', { cookie: student.cookie, body: { role: 'student' } })).value.user;
  assert.equal(sameIdentity.id, student.value.user.id);
  await api('/api/auth/code', { body: { email: 'preview-test@whu.edu.cn' }, status: 403 });
  await api('/api/resources', { cookie: student.cookie });
  await api('/api/learn/kits/rookie-first', { status: 401 });
  const software = (await api('/api/learn/kits/rookie-first', { cookie: student.cookie })).value;
  assert.match(software.sha256, /^[a-f0-9]{64}$/);
  const source = software.files.find(item => item.path === 'lab.py');
  assert.ok(source?.preview);
  assert.match((await api('/api/learn/kits/rookie-first/files/' + source.id + '?release=' + software.releaseSha256, { cookie: student.cookie })).value.content, /import/);
  await api('/api/learn/kits/safety?variant=hardware&model=ROSMan', { cookie: student.cookie, status: 403 });
  assert.equal((await api('/api/learn/kits/safety?variant=hardware&model=ROSMan', { cookie: teacher.cookie })).value.mode, 'hardware');
  await api('/api/admin/access', { status: 401 });
  await api('/api/admin/access', { cookie: student.cookie, status: 403 });
  await api('/api/admin/access', { cookie: student.cookie, body: { mode: 'email' }, status: 403 });
  assert.equal((await api('/api/admin/access', { cookie: admin.cookie })).value.mode, 'test');
  await api('/api/admin/access/check-smtp', { cookie: student.cookie, body: {}, status: 403 });
  await api('/api/admin/access/check-smtp', { cookie: admin.cookie, body: {}, status: 400 });

  for (const headers of [
    { 'X-Forwarded-For': '192.0.2.100' },
    { 'X-Forwarded-Host': 'platform.example.invalid' },
    { Forwarded: 'for=192.0.2.100;host=platform.example.invalid' },
    { Host: 'platform.example.invalid' }
  ]) {
    await api('/api/auth/test', { body: { role: 'admin' }, headers, status: 403 });
    const guest = (await api('/api/bootstrap', { cookie: admin.cookie, headers })).value;
    assert.equal(guest.access.testAvailable, false);
    assert.equal(guest.user, null);
    checkPublicLessonIndex(guest);
  }
});

test('unverified formal activation leaves masked mail settings, test sessions and trial data intact across restarts', async (t) => {
  const fixture = await setup(t);
  const api = fixture.send;
  const admin = await api('/api/auth/test', { body: { role: 'admin' } });
  const student = await api('/api/auth/test', { body: { role: 'student' } });
  const settings = {
    adminEmails: ['real-admin-test@whu.edu.cn'],
    smtpHost: 'smtp.example.invalid', smtpPort: 465, smtpSecure: true,
    smtpUser: 'smtp@example.invalid', smtpPassword: 'placeholder-fixture-secret',
    smtpFrom: 'smtp@example.invalid'
  };
  await api('/api/admin/access', { cookie: admin.cookie, body: { mode: 'email' }, status: 400 });

  const saved = (await api('/api/admin/access', { cookie: admin.cookie, body: { ...settings, mode: 'test' } })).value;
  assert.equal(saved.mode, 'test');
  assert.equal(saved.smtpPasswordSet, true);
  assert.ok(!JSON.stringify(saved).includes(settings.smtpPassword));
  const view = (await api('/api/admin/access', { cookie: admin.cookie })).value;
  assert.equal(view.smtpHost, settings.smtpHost);
  assert.equal(view.smtpPasswordSet, true);
  assert.ok(!JSON.stringify(view).includes(settings.smtpPassword));
  const trialNotice = { id: 'trial-only', title: '测试公告', summary: '只在试用时出现', published: true };
  await api('/api/admin/notices', { cookie: admin.cookie, body: trialNotice, status: 201 });
  const trialCatalog = (await api('/api/bootstrap')).value.catalog;
  assert.equal(trialCatalog.notices.some((notice) => notice.id === trialNotice.id), true);

  const rejected = (await api('/api/admin/access', {
    cookie: admin.cookie, body: { ...settings, smtpPassword: '', mode: 'email' }, status: 409
  })).value;
  assert.match(rejected.error, /回执/u);

  async function assertTestSessions(client) {
    for (const session of [admin, student]) {
      const bootstrap = (await client('/api/bootstrap', { cookie: session.cookie })).value;
      assert.equal(bootstrap.access.mode, 'test');
      assert.equal(bootstrap.access.testAvailable, true);
      assert.equal(bootstrap.user.id, session.value.user.id);
      assert.equal(bootstrap.catalog.notices.some(notice => notice.id === trialNotice.id), true);
      assert.ok(!JSON.stringify(bootstrap).includes(settings.smtpPassword));
    }
  }
  await assertTestSessions(api);
  const restarted = await fixture.restart();
  await assertTestSessions(restarted);
  const persisted = (await restarted('/api/admin/access', { cookie: admin.cookie })).value;
  assert.equal(persisted.mode, 'test');
  assert.equal(persisted.smtpHost, settings.smtpHost);
  assert.equal(persisted.smtpPasswordSet, true);
  assert.equal(persisted.smtpReadiness.deliveryAt, null);
  assert.ok(!JSON.stringify(persisted).includes(settings.smtpPassword));
});

test('public application origin disables test authentication on a loopback listener', async (t) => {
  const { send: api, dataDir } = await setup(t, { APP_ORIGIN: 'https://platform.example.invalid' });
  const bootstrap = (await api('/api/bootstrap')).value;
  assert.equal(bootstrap.access.mode, 'email');
  assert.equal(bootstrap.access.testAvailable, false);
  checkPublicLessonIndex(bootstrap);
  await api('/api/auth/test', { body: { role: 'admin' }, status: 403 });
  const invalid = (await api('/api/bootstrap', { cookie:'lab_session=expired-course-fixture' })).value;
  assert.equal(invalid.user,null);
  checkPublicLessonIndex(invalid);
  const student = { id:'course-public-index-fixture', email:'course-lookup-test@whu.edu.cn', name:'课程目录测试学生', role:'student' };
  const cookie = inFixtureDatabase(dataDir, db => {
    provisionReportUser(db,student,new Date().toISOString());
    return provisionReportSession(db,student.id);
  });
  const signed = (await api('/api/bootstrap', { cookie })).value;
  assert.equal(signed.user.role,'student');
  const privateLesson = signed.catalog.lessons.find(lesson => lesson.id === 'ssh');
  assert.equal(typeof privateLesson.criteria,'string');
  assert.ok(privateLesson.tutorial?.materials && privateLesson.rubric.length);
});

test('wildcard listeners refuse test sessions even over the loopback interface', async (t) => {
  const { send: api } = await setup(t, { HOST: '0.0.0.0', AUTH_MODE: 'test' });
  const bootstrap = (await api('/api/bootstrap')).value;
  assert.equal(bootstrap.access.mode, 'email');
  assert.equal(bootstrap.access.testAvailable, false);
  await api('/api/auth/test', { body: { role: 'admin' }, status: 403 });
});

test('project booking grid, management roles and practice share the same reservations', async (t) => {
  const { send: api } = await setup(t);
  const rpc = (name, args = {}, cookie, status) => api('/api/booking/rpc', {
    body: { name, args }, cookie, status
  }).then(({ value }) => value.data);
  const original = await rpc('get_booking_context');
  assert.equal(original.robots.length, 8);
  const student = (await api('/api/auth/test', { body: { role: 'student' } })).cookie;
  const peer = (await api('/api/auth/test', { body: { role: 'student' } })).cookie;
  const admin = (await api('/api/auth/test', { body: { role: 'admin' } })).cookie;
  await rpc('super_update_settings', { p_switch_hour: 0, p_max_hours: 3 }, admin);
  const display = await rpc('get_booking_context');
  const date = display.target_date;
  const dates = { p_date_from: date, p_date_to: date };
  await rpc('manager_get_data', dates, undefined, 401);
  await rpc('manager_get_data', dates, student, 403);
  const viewer = 'fixture-viewer-key';
  const supervisor = 'fixture-super-key';
  await rpc('super_change_access_keys', { p_new_view_key: viewer, p_new_admin_key: supervisor }, admin);
  assert.deepEqual((await rpc('manager_get_data', { ...dates, p_key: viewer }, peer)).bookings, []);
  await rpc('manager_get_data', { ...dates, p_key: viewer }, undefined, 401);
  await rpc('super_get_data', { ...dates, p_key: viewer }, peer, 403);

  const slots = [{ robot_no: 1, hour: 9 }, { robot_no: 1, hour: 10 }, { robot_no: 2, hour: 11 }];
  const fields = {
    p_date: date, p_name: '预约集成学生', p_student_id: 'BOOK-TEST-001', p_team: '集成试验队',
    p_command: '测试机器人路径', p_cancel_secret: 'fixture-booking-cancel-code', p_slots: slots
  };
  const id = await rpc('create_booking_v2', fields, student);
  await rpc('create_booking_v2', { ...fields, p_name: '并发成员', p_student_id: 'BOOK-TEST-002' }, peer, 409);
  assert.deepEqual(await rpc('get_public_booking_slots', { p_date: date }), slots);
  const own = (await api('/api/bootstrap', { cookie: student })).value.lab.bookings;
  assert.equal(own.length, 2);
  assert.ok(own.every((record) => record.grouped && record.status === 'booked'));
  await api('/api/lab/booking', { cookie: student, status: 409, body: { id: own[0].id, action: 'cancel' } });
  let listing = await rpc('manager_get_data', dates, admin);
  assert.equal(listing.bookings[0].id, id);
  assert.equal(listing.bookings[0].slots.length, 3);
  assert.equal(listing.events[0].event_type, 'created');
  assert.equal(Object.hasOwn(listing.bookings[0], 'cancellation_digest'), false);
  assert.equal(await rpc('cancel_booking_v2', { p_date: date, p_cancel_secret: 'incorrect' }, student), 0);
  assert.equal(await rpc('cancel_booking_v2', { p_date: date, p_cancel_secret: fields.p_cancel_secret }, student), 1);
  assert.deepEqual(await rpc('get_public_booking_slots', { p_date: date }), []);
  listing = await rpc('manager_get_data', dates, admin);
  assert.equal(listing.bookings[0].status, 'cancelled');
  assert.equal(listing.events.length, 2);
  await rpc('super_set_block', { p_robot_no: 'all', p_date: date, p_hour: 15, p_reason: '课前检修' }, admin);
  const blocked = (await rpc('get_booking_context')).blocked_slots;
  assert.equal(blocked.length, 8);
  await rpc('create_booking_v2', { ...fields, p_slots: [{ robot_no: 1, hour: 15 }] }, student, 409);
  await rpc('super_remove_block', { p_block_id: blocked[0].id }, admin);
  const newBooking = await rpc('create_booking_v2', { ...fields, p_slots: [{ robot_no: 1, hour: 15 }] }, student);
  await rpc('super_admin_cancel', { p_booking_id: newBooking, p_reason: '测试退订' }, admin);
  assert.deepEqual(await rpc('get_public_booking_slots', { p_date: date }), []);
});

test('an owner can cancel a future grouped reservation by exact ID after the grid date changes', async t => {
  const { send: api, dataDir } = await setup(t, { LAB_OPEN_HOUR: '9', LAB_CLOSE_HOUR: '18', LAB_BOOKING_DAYS: '14' });
  const rpc = (name, args = {}, cookie, status) => api('/api/booking/rpc', { body: { name, args }, cookie, status }).then(reply => reply.value.data);
  const student = (await api('/api/auth/test', { body: { role: 'student' } })).cookie;
  const peer = (await api('/api/auth/test', { body: { role: 'student' } })).cookie;
  const admin = (await api('/api/auth/test', { body: { role: 'admin' } })).cookie;
  await rpc('super_update_settings', { p_switch_hour: 0, p_max_hours: 3 }, admin);
  const gridDate = (await rpc('get_booking_context')).target_date;
  const day = 86_400_000;
  const laterDate = new Date(Date.parse(gridDate) + day).toISOString().slice(0, 10);
  const secret = 'fixture-owner-cancel-secret';
  const fields = { p_date: gridDate, p_name: '预约者', p_student_id: 'GROUP-A', p_team: '夹爪训练组',
    p_cancel_secret: secret, p_slots: [{ robot_no: 1, hour: 9 }, { robot_no: 2, hour: 10 }] };
  const id = await rpc('create_booking_v2', fields, student);
  const records = async cookie => (await api('/api/bootstrap', { cookie })).value.lab.bookings;
  const db = new DatabaseSync(join(dataDir, 'trial', 'lab.sqlite'));
  db.exec('PRAGMA busy_timeout=2000');
  try {
    function moveBeyondGrid(id) {
      const parts = db.prepare('SELECT DISTINCT b.id,b.start,b.end FROM bookings b JOIN booking_group_slots s ON s.booking_id=b.id WHERE s.group_id=? ORDER BY b.start').all(id);
      db.prepare('UPDATE booking_groups SET date=? WHERE id=?').run(laterDate, id);
      const shift = db.prepare('UPDATE bookings SET start=?,end=? WHERE id=?');
      for (const part of parts) shift.run(new Date(Date.parse(part.start) + day).toISOString(), new Date(Date.parse(part.end) + day).toISOString(), part.id);
      return parts;
    }
    const parts = moveBeyondGrid(id);
    const body = { p_booking_id: id, p_date: laterDate, p_cancel_secret: secret };
    const info = { bookingId: id, date: laterDate, available: true, reason: null };
    assert.deepEqual((await records(student)).map(row => row.groupCancellation), [info, info]);
    assert.deepEqual(await records(peer), []);
    assert.equal(await rpc('cancel_booking_v2', body, peer), 0);
    assert.equal(await rpc('cancel_booking_v2', { ...body, p_date: gridDate }, student), 0);
    assert.equal(await rpc('cancel_booking_v2', { ...body, p_cancel_secret: 'incorrect' }, student), 0);

    const key = db.prepare('SELECT cancellation_digest FROM booking_groups WHERE id=?').get(id).cancellation_digest;
    const changeKey = db.prepare('UPDATE booking_groups SET cancellation_digest=? WHERE id=?');
    changeKey.run('legacy-import:unavailable', id);
    const imported = await records(student);
    assert.deepEqual(imported[0].groupCancellation, { ...info, available: false, reason: 'secret_unavailable' });
    assert.equal(JSON.stringify(imported).includes('legacy-import:unavailable'), false);
    assert.equal(await rpc('cancel_booking_v2', body, student), 0);
    changeKey.run(key, id);
    const changeStatus = db.prepare('UPDATE bookings SET status=? WHERE id=?');
    for (const status of ['checked_in', 'completed']) {
      changeStatus.run(status, parts[0].id);
      const items = await records(student);
      assert.deepEqual(items.find(row => row.id === parts[1].id).groupCancellation, { ...info, available: false, reason: 'in_practice' });
      await rpc('cancel_booking_v2', body, student, 409);
    }
    changeStatus.run('booked', parts[0].id);
    assert.equal(await rpc('cancel_booking_v2', body, student), 1);
    assert.ok((await records(student)).every(row => row.status === 'cancelled' && row.groupCancellation === null));

    const replacement = await rpc('create_booking_v2', fields, student);
    const current = moveBeyondGrid(replacement);
    assert.equal(await rpc('cancel_booking_v2', body, student), 0);
    const upcoming = await records(student);
    assert.ok(upcoming.filter(row => current.some(item => row.id === item.id)).every(row => row.status === 'booked'));

    db.prepare('UPDATE bookings SET start=? WHERE id=?').run(new Date(Date.now() - 60_000).toISOString(), current[0].id);
    assert.equal((await records(student)).find(row => row.id === current[1].id).groupCancellation.reason, 'started');
    await rpc('cancel_booking_v2', { ...body, p_booking_id: replacement }, student, 409);
    assert.equal(await rpc('cancel_booking_v2', { p_date: laterDate, p_cancel_secret: secret }, student), 1);
  } finally { db.close(); }
});

test('grid and lab honor the same opening boundaries and staff see precise direct booking records', async (t) => {
  const { send: api, dataDir } = await setup(t, {
    LAB_OPEN_HOUR: '10', LAB_CLOSE_HOUR: '15', LAB_SLOT_MINUTES: '30', LAB_BOOKING_DAYS: '5'
  });
  const role = value => api('/api/auth/test', { body: { role: value } });
  const admin = (await role('admin')).cookie;
  const teacher = (await role('teacher')).cookie;
  const first = await role('student');
  const student = first.cookie;
  const peer = (await role('student')).cookie;
  const rpc = (name, args = {}, cookie, status = 200) => api('/api/booking/rpc', { body: { name, args }, cookie, status });
  const post = (path, body, cookie, status = 200) => api(path, { body, cookie, status });
  await rpc('super_update_settings', { p_switch_hour: 0, p_max_hours: 3 }, admin);
  const schedule = (await rpc('get_booking_context')).value.data;
  const date = schedule.target_date;
  const dates = { p_date_from: date, p_date_to: date };
  assert.deepEqual(schedule.open_hours, [10, 11, 12, 13, 14]);
  assert.equal(schedule.settings.open_hour, 10);
  assert.equal(schedule.settings.close_hour, 15);
  assert.equal(schedule.target_available, true);
  await rpc('super_get_data', dates, teacher, 403);

  const unlinked = 'fixture-unlinked-bench';
  await post('/api/admin/devices', { id: unlinked, model: '实训专用台架', status: 'available', category: '测试台架', location: '试验工位' }, admin, 201);
  for (const cookie of [student, peer]) await post('/api/learn/start', { lessonId: 'safety' }, cookie);
  const time = hour => new Date(date + 'T' + hour + ':00+08:00').toISOString();
  const available = (await api('/api/lab/availability?date=' + date)).value.items.filter(item => item.deviceId === unlinked);
  assert.equal(available.length, 10);
  assert.equal(available[0].start, time('10:00'));
  assert.equal(available.at(-1).end, time('15:00'));
  const invalid = await post('/api/lab/book', { deviceId: unlinked, start: time('09:30') }, student, 400);
  assert.match(invalid.value.error, /不可预约/);
  const group = { p_date: date, p_name: '并行设备演示员', p_student_id: 'TEST-BOUNDARY', p_team: '实验队', p_cancel_secret: 'fixture-cancel-secret',
    p_slots: [{ robot_no: 1, hour: 9 }] };
  assert.equal((await rpc('create_booking_v2', group, student, 409)).value.error, 'SLOT_CLOSED');
  assert.equal((await rpc('create_booking_v2', { ...group, p_slots: [{ robot_no: 1, hour: 15 }] }, student, 409)).value.error, 'SLOT_CLOSED');

  const half = { deviceId: unlinked, start: time('11:30') };
  const direct = (await post('/api/lab/book', half, student, 201)).value.id;
  let managed = (await rpc('manager_get_data', dates, teacher)).value.data;
  const booked = managed.bookings.find(item => item.id === direct);
  assert.equal(booked.source, 'lab');
  assert.equal(booked.slots[0].robot_no, null);
  assert.equal(booked.slots[0].robot_name, '实训专用台架');
  assert.equal(booked.slots[0].start, time('11:30'));
  assert.equal(booked.slots[0].end, time('12:00'));
  assert.ok(Date.parse(booked.created_at) < Date.parse(booked.slots[0].start));
  assert.equal(managed.events.find(item => item.booking_id === direct).snapshot.slots[0].start, time('11:30'));
  await post('/api/lab/booking', { id: direct, action: 'cancel' }, student);
  const peerDirect = (await post('/api/lab/book', half, peer, 201)).value.id;
  await rpc('super_admin_cancel', { p_booking_id: peerDirect, p_reason: '测试设备调整' }, admin);
  managed = (await rpc('manager_get_data', dates, teacher)).value.data;
  const userCancelled = managed.bookings.find(item => item.id === direct);
  const staffCancelled = managed.bookings.find(item => item.id === peerDirect);
  assert.equal(userCancelled.status, 'cancelled');
  assert.equal(staffCancelled.status, 'admin_cancelled');
  assert.equal(staffCancelled.cancellation_reason, '测试设备调整');
  assert.ok(Date.parse(userCancelled.cancelled_at) >= Date.parse(userCancelled.created_at));
  assert.equal(managed.events.find(item => item.booking_id === peerDirect && item.event_type === 'admin_cancelled').created_at, staffCancelled.cancelled_at);

  const linkedHalf = (await post('/api/lab/book', { deviceId: 'booking-demo-1', start: time('10:30') }, peer, 201)).value.id;
  assert.equal((await rpc('create_booking_v2', { ...group, p_slots: [{ robot_no: 1, hour: 10 }] }, student, 409)).value.error, 'BOOKING_CONFLICT');
  await post('/api/lab/booking', { id: linkedHalf, action: 'cancel' }, peer);
  const parallel = (await rpc('create_booking_v2', { ...group, p_slots: [{ robot_no: 1, hour: 10 }, { robot_no: 2, hour: 10 }] }, student)).value.data;
  assert.equal((await rpc('manager_get_data', dates, teacher)).value.data.bookings.find(item => item.id === parallel).slots.length, 2);

  const disk = new DatabaseSync(join(dataDir, 'trial', 'lab.sqlite'));
  try {
    disk.prepare("INSERT INTO bookings (id,user_id,device_id,start,end,status) VALUES(?,?,?,?,?,'booked')")
      .run('fixture-historical', first.value.user.id, unlinked, time('08:00'), time('08:30'));
  } finally { disk.close(); }
  const historical = (await rpc('manager_get_data', dates, teacher)).value.data.bookings.find(item => item.id === 'fixture-historical');
  assert.equal(historical.created_at, null);
  assert.equal(historical.slots[0].start, time('08:00'));
});

test('booking hours update both live entry points without rewriting booked periods', async (t) => {
  const fixture = await setup(t, { LAB_OPEN_HOUR: '09', LAB_CLOSE_HOUR: '18', LAB_SLOT_MINUTES: '60', LAB_BOOKING_DAYS: '14' });
  let api = fixture.send;
  const admin = (await api('/api/auth/test', { body: { role: 'admin' } })).cookie;
  const student = (await api('/api/auth/test', { body: { role: 'student' } })).cookie;
  const rpc = (name, args = {}, cookie, status = 200) => api('/api/booking/rpc', { body: { name, args }, cookie, status });
  await rpc('super_update_settings', { p_switch_hour: 0, p_max_hours: 3 }, admin);
  await api('/api/learn/start', { body: { lessonId: 'safety' }, cookie: student });
  const before = (await rpc('get_booking_context')).value.data;
  const date = before.target_date;
  const range = { p_date_from: date, p_date_to: date };
  const original = (await rpc('super_get_data', range, admin)).value.data.lab_schedule;
  assert.equal(original.revision, 0);
  assert.equal(original.source, 'deployment');
  const startAt = time => new Date(`${date}T${time}:00+08:00`).toISOString();
  const deviceId = 'booking-demo-1';
  const old = (await api('/api/lab/book', { cookie: student, status: 201,
    body: { deviceId, start: startAt('10:00'), scheduleRevision: original.revision } })).value;

  const change = { p_action: 'save', p_expected_revision: 0, p_open_hour: 11, p_close_hour: 24,
    p_slot_minutes: 30, p_booking_days: 3 };
  await rpc('super_update_lab_hours', change, student, 403);
  await rpc('super_update_lab_hours', { ...change, p_close_hour: 9 }, admin, 400);
  const saved = (await rpc('super_update_lab_hours', change, admin)).value.data;
  assert.equal(saved.revision, 1);
  assert.equal(saved.source, 'override');
  assert.equal((await rpc('super_update_lab_hours', change, admin, 409)).value.error, 'LAB_HOURS_CHANGED');

  const grid = (await rpc('get_booking_context')).value.data;
  assert.deepEqual(grid.open_hours, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
  assert.equal(grid.settings.lab_schedule_revision, 1);
  const availability = (await api('/api/lab/availability?date=' + date, { cookie: student })).value;
  const slots = availability.items.filter(item => item.deviceId === deviceId);
  assert.equal(slots.length, 26);
  assert.equal(slots[0].start, startAt('11:00'));
  assert.equal(slots[0].end, startAt('11:30'));
  assert.equal(availability.scheduleRevision, 1);
  assert.equal((await api('/api/bootstrap', { cookie: student })).value.settings.bookingDays, 3);
  const staleDirect = await api('/api/lab/book', { cookie: student, status: 409,
    body: { deviceId, start: slots[0].start, scheduleRevision: original.revision } });
  assert.match(staleDirect.value.error, /开放时段已更新/);
  const staleGrid = { p_date: date, p_name: '并发开放设置测试', p_student_id: 'LAB-REVISION', p_team: '开放设置测试队',
    p_cancel_secret: 'fixture-schedule-cancel', p_slots: [{ robot_no: 1, hour: 12 }], p_schedule_revision: original.revision };
  assert.equal((await rpc('create_booking_v2', staleGrid, student, 409)).value.error, 'SLOT_POLICY_CHANGED');

  api = await fixture.restart();
  const persisted = (await rpc('super_get_data', range, admin)).value.data;
  assert.deepEqual(persisted.lab_schedule, saved);
  assert.equal(persisted.bookings.length, 1);
  assert.equal(persisted.bookings[0].id, old.id);
  assert.equal(persisted.bookings[0].slots[0].start, startAt('10:00'));
  assert.equal(persisted.bookings[0].slots[0].end, startAt('11:00'));
  const formal = new DatabaseSync(join(fixture.dataDir, 'lab.sqlite'), { readOnly: true });
  try { assert.equal(formal.prepare('SELECT count(*) AS total FROM booking_hours_setting').get().total, 0); }
  finally { formal.close(); }
  const reset = (await rpc('super_update_lab_hours', { p_action: 'reset', p_expected_revision: 1 }, admin)).value.data;
  assert.equal(reset.revision, 2);
  assert.equal(reset.source, 'deployment');
  assert.equal(reset.slotMinutes, 60);
  assert.equal(reset.bookingDays, 14);
  assert.equal((await rpc('super_get_data', range, admin)).value.data.bookings[0].id, old.id);
});

test('repair administrators audit handling and preserve existing reservations and separate grid switches', async t => {
  const { send: api, dataDir } = await setup(t, {
    LAB_LATITUDE: '30.5', LAB_LONGITUDE: '114.3', LAB_OPEN_HOUR: '9', LAB_CLOSE_HOUR: '18', LAB_SLOT_MINUTES: '60', LAB_BOOKING_DAYS: '14'
  });
  const identity = async role => (await api('/api/auth/test', { body: { role } }));
  const { cookie: student } = await identity('student');
  const { cookie: other } = await identity('student');
  const { cookie: teacher } = await identity('teacher');
  const { cookie: admin, value: { user: administrator } } = await identity('admin');
  const post = (path, cookie, body, status = 200) => api(path, { cookie, body, status }).then(reply => reply.value);
  const get = (path, cookie, status = 200) => api(path, { cookie, status }).then(reply => reply.value);
  const rpc = (name, args = {}, cookie, status) => post('/api/booking/rpc', cookie, { name, args }, status).then(reply => reply.data);
  const deviceId = 'repair-fixture';
  const title = '报修集成测试设备';
  await post('/api/admin/devices', admin, { id: deviceId, status: 'available', model: title, category: '训练设备', location: '实训台' }, 201);
  const robot = { p_robot_no: 20, p_robot_name: title, p_is_enabled: true };
  await rpc('super_save_robot', { ...robot, p_device_id: deviceId }, admin);
  await rpc('super_update_settings', { p_switch_hour: 0, p_max_hours: 3 }, admin);
  const date = (await rpc('get_booking_context')).target_date;
  const dates = { p_date_from: date, p_date_to: date };
  await post('/api/learn/start', student, { lessonId: 'safety' });
  const safety = JSON.parse(await readFile(join(root, 'content/assessment-upgrades.json'), 'utf8')).safety;
  const safetyAnswers = JSON.stringify(Object.fromEntries(safety.questions.map(question => [question.id, question.correct])));
  await post('/api/learn/submit', student, { lessonId: 'safety', assessmentVersion: safety.version, answer: safetyAnswers });
  const availability = '/api/lab/availability?date=' + date;
  const slots = (await get(availability)).items.filter(row => row.deviceId === deviceId);
  const direct = await post('/api/lab/book', student, slots[0], 201);
  await rpc('create_booking_v2', { p_date: date, p_name: '预约学员', p_student_id: 'REPAIR-QA', p_team: '集成测试队',
    p_cancel_secret: 'fixture-repair-booking', p_slots: [{ robot_no: robot.p_robot_no, hour: 13 }] }, student);

  const report = await post('/api/lab/repair', student, { deviceId, description: '测试用报修说明' }, 201);
  const endpoint = '/api/admin/repairs/' + report.id;
  const practice = () => get('/api/admin?section=practice', admin);
  const tracking = async () => (await get('/api/bootstrap', student)).lab;
  const open = await practice();
  assert.equal(open.devices.find(row => row.id === deviceId).status, 'available');
  assert.deepEqual(open.repairs.find(row => row.id === report.id).history, []);
  assert.equal(open.repairs.find(row => row.id === report.id).affectedFutureBookings, 2);
  assert.equal((await tracking()).repairs[0].management, null);
  assert.deepEqual((await get('/api/bootstrap', other)).lab.repairs, []);
  const servicing = { status: 'open', note: '已现场确认异常，保留原预约并停用设备。', deviceAction: 'maintenance' };
  await post(endpoint, undefined, servicing, 401);
  await post(endpoint, student, servicing, 403);
  await post(endpoint, teacher, servicing, 403);
  await get('/api/admin?section=practice', teacher, 403);
  await post(endpoint, admin, { ...servicing, note: '  ' }, 400);
  await post(endpoint, admin, { ...servicing, deviceAction: 'available' }, 400);
  const saved = await Promise.all([post(endpoint, admin, servicing), post(endpoint, admin, servicing)]);
  assert.deepEqual(saved, [{ ok: true }, { ok: true }]);
  const during = await practice();
  const [logged] = during.repairs.find(item => item.id === report.id).history;
  assert.deepEqual(logged, { status: 'open', note: servicing.note, actorName: administrator.name, createdAt: logged.createdAt,
    deviceAction: 'maintenance', deviceStatus: 'maintenance' });
  assert.equal(during.repairs.find(item => item.id === report.id).history.length, 1);
  assert.deepEqual((await tracking()).repairs[0].management, { status: logged.status, note: logged.note, createdAt: logged.createdAt });
  assert.ok((await tracking()).bookings.every(row => row.status === 'booked'));
  assert.equal((await rpc('get_booking_context')).robots.some(row => row.robot_no === robot.p_robot_no), false);
  assert.equal((await get(availability)).items.some(row => row.deviceId === deviceId), false);
  await post('/api/lab/book', student, slots[1], 400);

  const fixtureDb = new DatabaseSync(join(dataDir, 'trial', 'lab.sqlite'));
  try {
    fixtureDb.prepare('UPDATE bookings SET start=?,end=? WHERE id=?').run(new Date(Date.now() + 60_000).toISOString(),
      new Date(Date.now() + 3_600_000).toISOString(), direct.id);
  } finally { fixtureDb.close(); }
  const checkin = { id: direct.id, action: 'checkin', condition: 'normal', latitude: 30.5, longitude: 114.3, accuracy: 5 };
  await post('/api/lab/booking', student, checkin, 409);
  await rpc('super_save_robot', { ...robot, p_original_no: robot.p_robot_no, p_is_enabled: false }, admin);
  const resolved = { status: 'resolved', note: '更换部件并复核，设备台账恢复可预约。', deviceAction: 'available' };
  await post(endpoint, admin, resolved);
  const after = await practice();
  const audit = after.repairs.find(row => row.id === report.id);
  assert.deepEqual(audit.history.map(row => [row.status,row.deviceAction,row.deviceStatus]),
    [['resolved','available','maintenance'],['open','maintenance','maintenance']]);
  assert.equal((await rpc('super_get_data', dates, admin)).robots.find(row => row.robot_no === robot.p_robot_no).is_enabled, false);
  assert.equal(after.devices.find(item => item.id === deviceId).status, 'maintenance');
  assert.equal((await tracking()).repairs[0].management.note, resolved.note);
  await post('/api/lab/booking', student, checkin, 409);
  await rpc('super_save_robot', { ...robot, p_original_no: robot.p_robot_no }, admin);
  assert.equal((await post('/api/lab/booking', student, checkin)).status, 'checked_in');
  assert.equal((await practice()).devices.find(item => item.id === deviceId).location, '实训台');
});

test('team eligibility, forum escrow and documented buyback work end to end', async (t) => {
  const { send: api, address } = await setup(t);
  async function enter(role) { return (await api('/api/auth/test', { body: { role } })).cookie; }
  const leader = await enter('student');
  const peer = await enter('student');
  const admin = await enter('admin');
  const teacher = await enter('teacher');
  const post = (path, cookie, body, status) => api(path, { cookie, body, status }).then(result => result.value);
  const get = (path, cookie) => api(path, { cookie }).then(result => result.value);
  const wallet = (cookie) => get('/api/wallet', cookie);
  const safety = JSON.parse(await readFile(join(root, 'content/assessment-upgrades.json'), 'utf8')).safety;
  const answer = JSON.stringify(Object.fromEntries(safety.questions.map(q => [q.id, q.correct])));
  const track = await post('/api/admin/tracks', admin, {
    id: 'test-showcase', title: '试用赛项', category: '赛道', hardware: '合成机型',
    software: '协作', description: '用于自动测试', requirement: '需完成安全关',
    lessons: ['safety'], requiredLessons: ['safety'], published: true, teamEligible: true
  }, 201);
  const team = { trackId: track.id, title: '试用队伍', capacity: 2, description: '复现组队门槛' };
  await post('/api/community/teams', leader, team, 403);
  async function passSafety(cookie) {
    await post('/api/learn/start', cookie, { lessonId: 'safety' });
    assert.equal((await post('/api/learn/submit', cookie, { lessonId: 'safety', assessmentVersion: safety.version, answer })).passed, true);
  }
  await passSafety(leader);
  const created = await post('/api/community/teams', leader, team, 201);
  await post('/api/community/teams/' + created.id + '/join', peer, {}, 403);
  await passSafety(peer);
  await post('/api/community/teams/' + created.id + '/join', peer, {});
  await post('/api/community/teams/' + created.id + '/join', peer, {});
  const state = await get('/api/community', peer);
  assert.equal(state.teams.find(item => item.id === created.id).memberCount, 2);
  const peopleReport = '/api/admin/progress-report';
  await api(peopleReport + '?scope=students', { cookie: leader, status: 403 });
  await api(peopleReport + '?scope=teams', { cookie: teacher, status: 403 });
  const studentsCsv = await fetch(address() + peopleReport + '?scope=students', { headers: { Cookie: admin } });
  assert.equal(studentsCsv.status, 200);
  assert.match(studentsCsv.headers.get('content-disposition'), /^attachment; filename="student-progress-/);
  const studentsText = await studentsCsv.text();
  assert.match(studentsText, /测试学生/u);
  assert.doesNotMatch(studentsText, /@|纬度|经度/u);
  const teamsCsv = await fetch(address() + peopleReport + '?scope=teams&track=' + track.id, { headers: { Cookie: admin } });
  assert.equal(teamsCsv.status, 200);
  assert.match(await teamsCsv.text(), /试用队伍.*试用赛项/u);
  const peopleHeaders = await fetch(address() + peopleReport + '?scope=teams', { method: 'HEAD', headers: { Cookie: admin } });
  assert.equal(peopleHeaders.status, 200);
  assert.equal(await peopleHeaders.text(), '');

  const prep = '/api/team-prep/' + created.id;
  const memberId = (await get('/api/bootstrap', peer)).user.id;
  const { task } = await post(prep, leader, { action: 'task-create', stageId: 'plan', title: '核对模拟赛入场条件',
    description: '记录本组模拟场地和环境', criteria: '交付双方可独立重现的参数', assigneeId: memberId }, 201);
  await post(prep, peer, { action: 'task-update', taskId: task.id, revision: task.revision, status: 'doing', note: '已完成输入格式检查' });
  const record = await post(prep, leader, { action: 'submit', stageId: 'plan', title: '模拟赛条件', version: '课堂-v1',
    conditions: '已比较两台电脑的相同输入', result: '两名队员均可重新读取样例' }, 201);
  await post(prep, teacher, { action: 'review', recordId: record.id, status: 'approved', checks: [0, 1, 2] });
  const download = await fetch(address() + prep + '/export', { headers: { Cookie: peer } });
  assert.equal(download.status, 200);
  assert.match(download.headers.get('content-disposition'), /^attachment; filename="team-prep-/);
  const csv = Buffer.from(await download.arrayBuffer());
  assert.deepEqual([...csv.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.match(csv.toString('utf8'), /演练提交时的任务[\s\S]*核对模拟赛入场条件[\s\S]*已完成输入格式检查/);

  const initial = (await wallet(leader)).balance;
  const asked = await post('/api/community/questions', leader, { title: '如何校验停车', details: '请说明观察结果和验证条件', bounty: 2 }, 201);
  assert.equal((await wallet(leader)).balance, initial - 2);
  assert.equal((await wallet(leader)).heldBounty, 2);
  await post('/api/community/questions/' + asked.id + '/answers', admin, { details: '停车命令与运动日志应一起核对' }, 201);
  const discussion = (await get('/api/community', leader)).questions.find(item => item.id === asked.id);
  await post('/api/community/questions/' + asked.id + '/accept', leader, { answerId: discussion.answers[0].id });
  assert.equal((await wallet(leader)).balance, initial);
  assert.equal((await get('/api/community', leader)).questions.find(item => item.id === asked.id).settlement.reason, 'free_admin');
  await post('/api/admin/forum/' + asked.id, teacher, { effective: true }, 403);
  await post('/api/admin/forum/' + asked.id, admin, { effective: true });
  assert.equal((await get('/api/admin?section=overview', admin)).stats.effectiveQuestions, 1);

  await post('/api/wallet/requests', leader, { kind: 'redeem', amount: 4 }, 409);
  await post('/api/admin/settings', admin, { buybackCents: 25 });
  const rewardQuestion = await post('/api/community/questions', peer, { title: '如何复核停机', details: '请提供实测依据', bounty: 4 }, 201);
  await post('/api/community/questions/' + rewardQuestion.id + '/answers', leader, { details: '对照接收端的零速帧' }, 201);
  const rewardAnswer = (await get('/api/community', peer)).questions.find(item => item.id === rewardQuestion.id).answers[0];
  await post('/api/community/questions/' + rewardQuestion.id + '/accept', peer, {answerId:rewardAnswer.id});
  assert.equal((await wallet(leader)).redeemable, 4);
  const waiting = await post('/api/wallet/requests', leader, { kind: 'redeem', amount: 4 }, 201);
  assert.equal((await wallet(leader)).reserved, 4);
  await post('/api/wallet/requests/' + waiting.id + '/withdraw', peer, {}, 404);
  await post('/api/wallet/requests/' + waiting.id + '/withdraw', leader, {});
  assert.equal((await wallet(leader)).reserved, 0);
  assert.equal((await wallet(leader)).requests.find(item => item.id === waiting.id).state, 'withdrawn');

  const payable = await post('/api/wallet/requests', leader, { kind: 'redeem', amount: 4 }, 201);
  const review = '/api/learning-coins/review';
  const reviewItem = review + '/' + payable.id;
  await api(review, { cookie: peer, status: 403 });
  assert.equal((await get(review, teacher)).requests.find(item => item.id === payable.id).centsPerCoin, 100);
  await post('/api/wallet/requests', leader, { kind: 'redeem', amount: 1 }, 409);
  await post('/api/admin/wallet/' + payable.id, admin, { state: 'approved', fundingSource: '学院学生助管费' }, 409);
  await post(reviewItem + '/claim', teacher, {});
  const processing = await wallet(leader);
  assert.equal(processing.reserved, 4);
  assert.equal(processing.requests.find(item => item.id === payable.id).state, 'processing');
  await post('/api/wallet/requests/' + payable.id + '/withdraw', leader, {}, 409);
  await post(reviewItem, teacher, { state: 'approved', fundingSource: '学院学生助管费' }, 400);
  await post('/api/admin/settings', admin, { buybackCents: 50 });
  const offlinePaidOn = chinaDay();
  const settlement = { state: 'approved', fundingSource: '学院学生助管费', paidOffline: true, offlinePaidOn, offlineReference: '样例凭证 RECEIPT-1' };
  await post(reviewItem, teacher, { ...settlement, paidAmount: '2.00' }, 400);
  await post(reviewItem, teacher, { ...settlement, paidAmount: '4.00' });
  const paid = await wallet(leader);
  assert.equal(paid.balance, initial);
  assert.equal(paid.redeemable, 0);
  assert.equal((await get(review, teacher)).requests.some(item => item.id === payable.id), false);
  const row = paid.requests.find(item => item.id === payable.id);
  assert.equal(row.amount_paid_cents, 400);
  assert.equal(row.funding_source, '学院学生助管费');
  assert.equal(row.offline_paid_on, offlinePaidOn);
  assert.equal(Object.hasOwn(row, 'offline_reference'), false);
  assert.equal(paid.requestsHistory[payable.id][2].to_state, 'approved');
  const points = await get('/api/admin?section=points', admin);
  assert.deepEqual(points.buybackHistory[payable.id].map(change => change.to_state), ['approved', 'processing', 'pending']);
  const reportPath = '/api/admin/wallet/report?from=' + offlinePaidOn + '&to=' + offlinePaidOn;
  await api(reportPath, { cookie: leader, status: 403 });
  await api(reportPath, { cookie: teacher, status: 403 });
  const report = await get(reportPath, admin);
  assert.equal(report.summary.paidCents, 400);
  assert.equal(report.summary.paidCount, 1);
  assert.equal(report.rows[0].offlineReference, settlement.offlineReference);
  const reconciliation = await fetch(address() + reportPath + '&format=csv', { headers: { Cookie: admin } });
  assert.equal(reconciliation.status, 200);
  assert.match(reconciliation.headers.get('cache-control'), /no-store/);
  assert.match(reconciliation.headers.get('content-disposition'), /^attachment; filename="buyback-/);
  assert.match(await reconciliation.text(), /样例凭证 RECEIPT-1/);
  const reportHeaders = await fetch(address() + reportPath + '&format=csv', { method: 'HEAD', headers: { Cookie: admin } });
  assert.equal(reportHeaders.status, 200);
  assert.equal(await reportHeaders.text(), '');
});

test('teachers and administrators can inspect automatic results and read originals; student access stays private', async (t) => {
  const { send: api } = await setup(t);
  const endpoint = '/api/admin/auto-attempts';
  await api(endpoint, { status: 401 });
  const student = await api('/api/auth/test', { body: { role: 'student' } });
  const teacher = await api('/api/auth/test', { body: { role: 'teacher' } });
  const admin = await api('/api/auth/test', { body: { role: 'admin' } });
  const lessonId = 'safety';
  const safety = JSON.parse(await readFile(join(root, 'content/assessment-upgrades.json'), 'utf8'))[lessonId];
  const answer = JSON.stringify(Object.fromEntries(safety.questions.map(q => [q.id, q.correct])));
  const submit = attempt => api('/api/learn/submit', { cookie: student.cookie, body: { lessonId, assessmentVersion: safety.version, answer: attempt } });
  await api('/api/learn/start', { cookie: student.cookie, body: { lessonId } });
  const wrong = (await submit('{}')).value;
  const good = (await submit(answer)).value;
  await api(endpoint, { cookie: student.cookie, status: 403 });
  await api(endpoint + '/' + good.id, { cookie: student.cookie, status: 403 });
  const { value: list } = await api(endpoint + '?lessonId=safety&status=passed&page=12', { cookie: teacher.cookie });
  assert.deepEqual([list.total, list.page, list.pages], [1, 1, 1]);
  assert.equal(list.items[0].id, good.id);
  assert.equal(list.items[0].gradingVersion, safety.version);
  assert.equal(list.items[0].execution, null);
  assert.equal(list.items[0].checks.length, safety.questions.length);
  assert.equal(Object.hasOwn(list.items[0], 'answer'), false);
  assert.equal((await api(endpoint + '/' + good.id, { cookie: teacher.cookie })).value.answer, answer);
  const filter = new URLSearchParams({ q: list.items[0].studentId, status: 'rejected' });
  const { value: adminList } = await api(endpoint + '?' + filter, { cookie: admin.cookie });
  assert.deepEqual(adminList.items.map(item => item.id), [wrong.id]);
});

test('personal review progress tracks teacher returns and opens the exact owned attempt', async t => {
  const { send: api } = await setup(t);
  const inbox = '/api/learn/review-inbox';
  const lessonId = 'ssh';
  const trackId = 'foundations';
  const open = role => api('/api/auth/test', { body: { role } }).then(reply => reply.cookie);
  const student = await open('student');
  const peer = await open('student');
  const teacher = await open('teacher');
  const post = (path, cookie, body) => api(path, { cookie, body }).then(reply => reply.value);
  const get = (path, cookie) => api(path, { cookie }).then(reply => reply.value);
  await api(inbox, { status: 401 });
  await post('/api/learn/start', student, { lessonId, trackId });
  const catalog = (await get('/api/bootstrap', student)).catalog;
  const lesson = catalog.lessons.find(item => item.id === lessonId);
  const params = { lessonId, trackId, assessmentVersion: lesson.assessmentVersion };
  async function submit() {
    const { code } = await post('/api/learn/challenge', student, params);
    return post('/api/learn/submit', student, { ...params, answer: code + ' 已在授权练习目录读取示例文件并保留记录' });
  }
  const original = await submit();
  const note = '补录退出前的练习文件读取结果，并拍摄核对后的主机指纹。';
  assert.deepEqual((await get(inbox, student)).items.map(item => [item.id, item.status]), [[original.id, 'pending']]);
  await post('/api/admin/reviews/' + original.id, teacher, { status: 'rejected', feedback: note, checks: [] });
  const [returned] = (await get(inbox, student)).items;
  assert.equal(returned.id, original.id);
  assert.equal(returned.trackId, trackId);
  assert.equal(returned.status, 'rejected');
  assert.equal(returned.feedback, note);
  assert.deepEqual(returned.unchecked,lesson.rubric);
  assert.equal(returned.gradingVersion,lesson.assessmentVersion);
  assert.equal(Object.hasOwn(returned, 'answer'), false);
  assert.deepEqual((await get(inbox + '?userId=' + encodeURIComponent(original.id), peer)).items, []);
  const owner = (await get('/api/bootstrap', student)).user.id;
  await api(inbox + '?learnerId=' + encodeURIComponent(owner), { cookie:peer, status:409 });
  const resubmitted = await submit();
  const [pending] = (await get(inbox, student)).items;
  assert.deepEqual([pending.id,pending.status], [resubmitted.id,'pending']);
  assert.deepEqual([pending.priorReturn.id,pending.priorReturn.feedback,pending.priorReturn.unchecked], [original.id,note,lesson.rubric]);
  const history = '/api/learn/history?' + new URLSearchParams({ lessonId, trackId, attempt: original.id });
  assert.deepEqual((await get(history, student)).attempts.map(item => item.id), [original.id, resubmitted.id]);
  assert.deepEqual((await get(history, peer)).attempts, []);
  await post('/api/admin/reviews/' + resubmitted.id, teacher, { status: 'passed', checks: lesson.rubric.map((_, index) => index) });
  const [passed] = (await get(inbox, student)).items;
  assert.deepEqual([passed.id,passed.status,passed.priorReturn], [resubmitted.id,'passed',undefined]);
});

test('course drafts survive restart and publication preserves the old assessment and pass', async (t) => {
  const rig = await setup(t);
  let api = rig.send;
  const admin = (await api('/api/auth/test', { body: { role: 'admin' } })).cookie;
  const teacher = (await api('/api/auth/test', { body: { role: 'teacher' } })).cookie;
  const student = (await api('/api/auth/test', { body: { role: 'student' } })).cookie;
  const lessonId = 'safety';
  const editor = `/api/admin?section=lessons&lessonId=${lessonId}`;
  const publish = (body, status = 201) => api('/api/admin/lessons', { cookie: admin, body: { id: lessonId, ...body }, status });
  const lesson = async () => (await api('/api/bootstrap', { cookie: student })).value.catalog.lessons.find(item => item.id === lessonId);
  const readEditor = () => api(editor, { cookie: admin }).then(result => result.value);
  const initial = (await readEditor()).lessons.find(item => item.id === lessonId);
  const answer = Object.fromEntries(initial.assessment.questions.map(item => [item.id, item.correct]));
  const submit = (assessmentVersion, answers, status = 200) => api('/api/learn/submit', { cookie: student,
    body: { lessonId, assessmentVersion, answer: JSON.stringify(answers) }, status });
  await api(editor, { status: 401 });
  await api(editor, { cookie: student, status: 403 });
  await api(editor, { cookie: teacher, status: 403 });
  await api('/api/learn/start', { cookie: student, body: { lessonId } });
  const prior = (await submit(initial.assessmentVersion, answer)).value;
  assert.equal(prior.passed, true);
  assert.equal((await lesson()).questions.some(item => Object.hasOwn(item, 'correct')), false);

  const title = '实训前检查与交接教学测试';
  const saved = (await publish({ action: 'draft', expectedRevision: initial.authoringRevision, title, body: '' })).value;
  assert.equal((await lesson()).title, initial.title);
  api = await rig.restart();
  const reopened = await readEditor();
  assert.equal(reopened.drafts[0].payload.title, title);
  assert.equal(reopened.drafts[0].revision, saved.revision);
  await publish({ action: 'publish', expectedRevision: initial.authoringRevision, title }, 409);
  const expected = { action: 'publish', expectedRevision: initial.authoringRevision, expectedDraftRevision: saved.revision };
  await publish({ ...expected, title, body: '' }, 400);
  await publish({ ...expected, title, figures: [{ src: 'https://example.test/image.png', alt: '外部图片', source: '临时示例' }] }, 400);
  assert.equal((await lesson()).title, initial.title);

  const image = reopened.figureAssets.find(item => item.src === initial.diagram.src);
  assert.ok(image);
  const extra = { id: 'fixture-handover', prompt: '哪份记录便于查询设备？', options: ['设备号与状态记录', '没有设备号的记录'],
    correct: '设备号与状态记录', feedback: '核对设备号后登记状态。' };
  const fresh = (await publish({ ...expected, title, diagram: { ...initial.diagram, caption: '保留原图，说明测试更换图注' },
    figures: [{ src: image.src, alt: '现有的课程示意图', caption: '用于发布测试', source: '学校课程配套示意图' }],
    assessment: { type: 'multi_choice', questions: [...initial.assessment.questions, extra] } })).value;
  assert.match(fresh.assessmentVersion, /^author-/);
  const live = await lesson();
  assert.equal(live.title, title);
  assert.equal(live.diagram.src, initial.diagram.src);
  assert.equal(live.diagram.layout, initial.diagram.layout);
  assert.equal(live.figures[0].source, '学校课程配套示意图');
  assert.equal(live.questions.length, initial.assessment.questions.length + 1);
  assert.equal(live.questions.at(-1).correct, undefined);
  await submit(initial.assessmentVersion, answer, 409);
  await submit(undefined, answer, 409);
  const current = (await submit(fresh.assessmentVersion, { ...answer, [extra.id]: extra.correct })).value;
  assert.equal(current.passed, true);
  const attempts = (await api(`/api/learn/history?lessonId=${lessonId}`, { cookie: student })).value.attempts;
  assert.deepEqual(attempts.map(item => item.gradingVersion), [fresh.assessmentVersion, initial.assessmentVersion]);
  const stored = await readEditor();
  assert.equal(stored.drafts.length, 0);
  assert.deepEqual(stored.history.map(item => item.assessmentVersion), [fresh.assessmentVersion, initial.assessmentVersion]);
  const archive = `/api/admin/lessons/${lessonId}/versions/${initial.authoringRevision}`;
  await api(archive, { cookie: student, status: 403 });
  assert.deepEqual((await api(archive, { cookie: admin })).value.snapshot.assessment, initial.assessment);
  const teacherAttempt = (await api('/api/admin/auto-attempts/' + prior.id, { cookie: teacher })).value;
  assert.equal(teacherAttempt.ruleSnapshot.version, initial.assessmentVersion);
  assert.equal(teacherAttempt.ruleSnapshot.origin, 'attempt');
  assert.match(teacherAttempt.ruleSnapshot.sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(teacherAttempt.ruleSnapshot.assessment, initial.assessment);
  assert.equal((await api('/api/learn/attempts/' + prior.id, { cookie: student })).value.ruleSnapshot, undefined);
});

test('editing an operation rubric keeps the pending snapshot and invalidates its old unused challenge', async (t) => {
  const { send: api } = await setup(t);
  const cookie = async role => (await api('/api/auth/test', { body: { role } })).cookie;
  const admin = await cookie('admin');
  const teacher = await cookie('teacher');
  const student = await cookie('student');
  const next = await cookie('student');
  const lessonId = 'ssh';
  const operator = (await api('/api/admin?section=lessons', { cookie: admin })).value.lessons.find(item => item.id === lessonId);
  const post = (path, account, body, status = 200) => api(path, { cookie: account, body, status });
  await post('/api/learn/start', student, { lessonId });
  await post('/api/learn/start', next, { lessonId });
  const qualify = async account => (await post('/api/learn/challenge', account, { lessonId, assessmentVersion: operator.assessmentVersion })).value.code;
  const pending = (await post('/api/learn/submit', student, { lessonId, assessmentVersion: operator.assessmentVersion,
    answer: `${await qualify(student)} 已核对课程分配环境和测试文件结果。` })).value;
  const unused = await qualify(next);
  const edited = (await post('/api/admin/lessons', admin, { action: 'publish', id: lessonId,
    expectedRevision: operator.authoringRevision, rubric: ['新版工位身份、路径与读取凭证'] }, 201)).value;
  assert.notEqual(edited.assessmentVersion, operator.assessmentVersion);
  await post('/api/learn/submit', next, { lessonId, assessmentVersion: edited.assessmentVersion,
    answer: `${unused} 这里是旧验收码和测试文件。` }, 400);
  const reviews = (await api('/api/admin?section=reviews', { cookie: teacher })).value.reviews;
  const receipt = reviews.find(item => item.id === pending.id);
  assert.deepEqual(JSON.parse(receipt.rubric_snapshot), operator.rubric);
  assert.equal(receipt.grading_version, operator.assessmentVersion);
  await post(`/api/admin/reviews/${pending.id}`, teacher, { status: 'passed', feedback: '按原量表复核了课程凭证',
    checks: operator.rubric.map((_, index) => index) });
  const accepted = (await api(`/api/learn/history?lessonId=${lessonId}`, { cookie: student })).value.attempts[0];
  assert.equal(accepted.status, 'passed');
  assert.deepEqual(accepted.rubric.map(item => item.title), operator.rubric);
});

test('a video upload crossing a rule publication cannot create an attempt or retain a file', async (t) => {
  const rig = await setup(t);
  const api = rig.send;
  const admin = (await api('/api/auth/test', { body: { role: 'admin' } })).cookie;
  const student = (await api('/api/auth/test', { body: { role: 'student' } })).cookie;
  const lessonId = 'rookie-vision-record';
  const lesson = (await api('/api/admin?section=lessons', { cookie: admin })).value.lessons.find(item => item.id === lessonId);
  await api('/api/learn/start', { cookie: student, body: { lessonId } });
  const bytes = Buffer.alloc(96);
  bytes.writeUInt32BE(24, 0);
  bytes.write('ftypmp42', 4);
  const query = new URLSearchParams({ lessonId, name: 'fixture.mp4', assessmentVersion: lesson.assessmentVersion });
  const request = httpRequest(`${rig.address()}/api/learn/video?${query}`, { method: 'POST', headers: {
    Cookie: student, 'Content-Length': bytes.length, 'Content-Type': 'video/mp4'
  } });
  const response = new Promise((resolve, reject) => {
    request.on('error', reject);
    request.on('response', async result => {
      try { for await (const _ of result) {} resolve(result.statusCode); }
      catch (error) { reject(error); }
    });
  });
  request.setTimeout(5000, () => request.destroy(new Error('Video test upload timed out')));
  const folder = join(rig.dataDir, 'trial', 'videos');
  try {
    request.write(bytes.subarray(0, 40));
    let started = false;
    for (let attempt = 0; attempt < 80 && !started; attempt++) {
      started = (await readdir(folder)).some(name => name.endsWith('.uploading'));
      if (!started) await delay(25);
    }
    assert.ok(started, 'the original upload must be in progress before updating the public rubric');
    const revised = await api('/api/admin/lessons', { cookie: admin, status: 201, body: {
      id: lessonId, action: 'publish', expectedRevision: lesson.authoringRevision, rubric: ['核对输入图像及其对应输出']
    } });
    assert.notEqual(revised.value.assessmentVersion, lesson.assessmentVersion);
    request.end(bytes.subarray(40));
    assert.equal(await response, 409);
    assert.deepEqual((await readdir(folder)).sort(), ['archive']);
    assert.deepEqual((await api(`/api/learn/history?lessonId=${lessonId}`, { cookie: student })).value.attempts, []);
  } finally {
    request.destroy();
    await response.catch(() => {});
  }
});

test('a student completes both connection simulations in an empty environment and keeps the graded transcript', async (t) => {
  const { send: api } = await setup(t);
  const student = (await api('/api/auth/test', { body: { role: 'student' } })).cookie;
  const peer = (await api('/api/auth/test', { body: { role: 'student' } })).cookie;
  const post = (path, body, status = 200) => api(path, { cookie: student, body, status }).then(result => result.value);
  const curl = 'curl -i --max-time 5 https://course.example.test/lesson-check';
  const exercises = {
    ssh: [
      'shell:command:ssh nvidia@192.168.1.106', 'shell:password-wrong', 'shell:password-ok',
      ...['ls', 'mkdir ~/lab-test', 'cd ~/lab-test', 'pwd', "echo 'echo hello' > hello.sh", 'cat hello.sh',
        'cp hello.sh copy.sh', 'mv copy.sh run.sh', 'chmod +x run.sh', 'ls -l', 'rm hello.sh'].map(command => 'shell:command:' + command),
      'view:explorer', 'view:add', 'view:host:ssh nvidia@192.168.1.106', 'view:connect',
      'view:password-ok', 'view:choose', 'view:folder:/home/nvidia/', 'view:personal'
    ],
    vpn: [curl, 'vpn-demo connect', curl, 'vpn-demo disconnect', curl]
  };
  for (const [lessonId, commands] of Object.entries(exercises)) {
    const lesson = { lessonId, trackId: 'foundations' };
    const endpoint = '/api/learn/connection-simulation';
    await post(endpoint, { ...lesson, commands }, 409);
    await post('/api/learn/start', lesson);
    await post(endpoint, { ...lesson, commands: ['a\nb'] }, 400);
    await post(endpoint, { ...lesson, commands, assessmentVersion:'outdated' }, 409);
    const incomplete = await post(endpoint, { ...lesson, commands:commands.slice(0, -1), passed:true });
    assert.equal(incomplete.status, 'rejected');
    assert.ok(incomplete.checks.some(check => !check.passed));
    const complete = await post(endpoint, { ...lesson, commands });
    assert.equal(complete.status, 'passed');
    assert.ok(complete.checks.every(check => check.passed));
    const history = await api('/api/learn/history?' + new URLSearchParams(lesson), { cookie:student });
    assert.deepEqual(history.value.attempts.map(attempt => attempt.id), [complete.id, incomplete.id]);
    const transcript = await api('/api/learn/attempts/' + complete.id, {cookie:student});
    assert.match(transcript.value.answer, lessonId === 'ssh' ? /run\.sh[\s\S]+已查看个人目录/ : /HTTP\/1\.1 200 OK/);
    if (lessonId === 'ssh') {
      assert.equal(complete.gradingVersion, 'ssh-lan-workshop-v2');
      assert.doesNotMatch(transcript.value.answer, /password:\s+nvidia\b/i);
    }
    await api('/api/learn/attempts/' + complete.id, {cookie:peer,status:404});
  }
});

test('device lessons require both the existing assessment and replayed independent work', async (t) => {
  const {send:api} = await setup(t);
  const student = (await api('/api/auth/test', {body:{role:'student'}})).cookie;
  const access = (path, body, status = 200) => api(path, {cookie:student, body, status}).then(result => result.value);
  const {catalog} = await access('/api/bootstrap');
  const baselines = JSON.parse(await readFile(join(root, 'content/assessment-upgrades.json'), 'utf8'));
  const pose = Array(18).fill(500);
  const sixleg = JSON.parse(sixlegStarterObservation);
  sixleg.frames[0].projection_mm[0] = -51;
  sixleg.frames[2].contacts.LM = 'unknown';
  const devices = [
    {id:'rosman-actions', trackId:'rosman', source:[
      'walking_param = gait_manager.get_gait_param()',
      'gait_manager.set_step([600, .2, .04], .012, 0, 0, walking_param, arm_swap=0, step_num=0)',
      'gait_manager.stop()',
      'gait_manager.set_step([600, .2, .04], 0, 0, -6, walking_param, arm_swap=0, step_num=3,)',
      'gait_manager.disable()', 'motion_manager.run_action("stand")'
    ].join('\n'), breakSource:source => source.replace('gait_manager.stop()\n','')},
    {id:'tonypi-actions', trackId:'tonypi', source:JSON.stringify({rows:[[1,300,...pose], [2,240,510,507,...pose.slice(2)], [3,400,...pose]]}),
      breakSource:source => source.replace('507','511')},
    {id:'sixleg-walk', trackId:'sixleg', source:JSON.stringify(sixleg), breakSource:source => source.replace('-51','-43')},
    {id:'minipi-motion', trackId:'minipi', source:'run_plan([(0.04, 0, 0.5), (0, 0.12, 0.6)], mode="lesson")',
      breakSource:source => source.replace('"lesson"','"preview"'), practicalConclusion:'not-confirmed'}
  ];
  for (const {id, trackId, source, breakSource, practicalConclusion} of devices) {
    const base = baselines[id];
    const lesson = catalog.lessons.find(item => item.id === id);
    const answers = base.questions ? Object.fromEntries(base.questions.map(q => [q.id,q.correct])) : base.expected;
    const input = {lessonId:id, trackId, assessmentVersion:lesson.assessmentVersion, answer:JSON.stringify(answers), practicalConclusion};
    await access('/api/learn/start', {lessonId:id, trackId});
    await access('/api/learn/submit', {...input, assessmentVersion:base.version, practicalSource:source}, 409);
    await access('/api/learn/submit', input, 400);
    const unsafe = await access('/api/learn/submit', {...input, practicalSource:breakSource(source)});
    assert.equal(unsafe.passed, false, id);
    assert.ok(unsafe.checks.some(item => item.passed === false), id);
    const concepts = await access('/api/learn/submit', {...input, answer:'{}', practicalSource:source});
    assert.equal(concepts.passed, false, id);
    const accepted = await access('/api/learn/submit', {...input, practicalSource:source});
    assert.ok(accepted.passed, JSON.stringify(accepted));
    assert.ok(accepted.checks.every(item => item.passed ?? item.correct ?? (item.status === 'passed')), id);
    const attempt = await access('/api/learn/attempts/' + accepted.id);
    assert.equal(JSON.parse(attempt.answer).practical.source, source);
    assert.ok(JSON.parse(attempt.answer).practical.logs.length);
  }
});

test('competition lessons grade independent functions and existing answers and preserve replay evidence', async (t) => {
  const {send:api} = await setup(t);
  const student = (await api('/api/auth/test', {body:{role:'student'}})).cookie;
  const teacher = (await api('/api/auth/test', {body:{role:'teacher'}})).cookie;
  const access = (path, body, status = 200) => api(path, {cookie:student, body, status}).then(result => result.value);
  const {catalog} = await access('/api/bootstrap');
  const bank = (await api('/api/exams/bank', {cookie:teacher})).value;
  const baselines = JSON.parse(await readFile(join(root, 'content/assessment-upgrades.json'), 'utf8'));
  const programs = [
    ['raicom','raicom-scene', ['if elapsed_s >= limit_s: return "stop_timeout"', 'if not visible: return "stop_no_target"',
      'if elapsed_s + motion_s > limit_s: return "stop_insufficient_window"', 'return "one_short_motion"']],
    ['penalty','penalty-prepare', ['if ball_x is None or confidence < minimum: return {"offset_px":None,"state":"wait"}',
      'offset = ball_x - width / 2', 'state = "aligned" if abs(offset) <= tolerance else "left" if offset < 0 else "right"',
      'return {"offset_px":offset, "state":state}']],
    ['slalom','slalom-prepare', ['if blocked: return "stop_blocked"', 'if not visible: return "stop_no_detection"',
      'delay = request_ms - detected_ms', 'if delay < 0: return "invalid_timestamps"', 'return "turn" if delay <= limit_ms else "stop_late"']],
    ['sprint','sprint-prepare',['delta = finish_ms - start_ms', 'if delta < 0 or delta > max_gap_ms: return None', 'return delta / 1000']],
    ['embodied','embodied-task',['if elapsed_s >= limit_s: return "reset"','if motion_done: return "finish"',
      'return "request_action" if detected else "stop"']]
  ];
  for (const [trackId, lessonId, body] of programs) {
    const task = competitionTask(lessonId);
    const starter = competitionStarter(task);
    const source = [starter.split('\n')[0], ...body.map(line => '    ' + line)].join('\n');
    const lesson = catalog.lessons.find(item => item.id === lessonId);
    const previous = baselines[lessonId];
    assert.equal(lesson.assessmentVersion, previous.version + '+' + competitionPracticeVersion);
    const bankItem = bank.lessons.find(group => group.id === lessonId).questions.find(question => question.bankId.endsWith(':independent-programming'));
    assert.equal(bankItem.starter, starter);
    assert.equal(bankItem.origin.lessonVersion, lesson.assessmentVersion);
    assert.equal(bankItem.origin.section, 'review');
    const answers = previous.questions ? Object.fromEntries(previous.questions.map(q => [q.id,q.correct])) : previous.expected;
    const input = {lessonId, trackId, assessmentVersion:lesson.assessmentVersion, answer:JSON.stringify(answers)};
    await access('/api/learn/start', {lessonId, trackId});
    await access('/api/learn/submit', {...input, practicalSource:source, assessmentVersion:previous.version}, 409);
    await access('/api/learn/submit', input, 400);
    if (configuredPythonBackend === 'disabled') {
      await access('/api/learn/submit', {...input, practicalSource:source}, 503);
      assert.equal((await access('/api/learn/history?lessonId='+lessonId+'&trackId='+trackId)).attempts.length, 0);
      continue;
    }
    const broken = lessonId === 'slalom-prepare' ? source.replace('if delay < 0: return "invalid_timestamps"','pass') : starter;
    const rejected = await access('/api/learn/submit', {...input, practicalSource:broken});
    assert.equal(rejected.passed, false);
    const checks = rejected.checks.filter(check => check.id.startsWith('program-case-'));
    assert.ok(checks.some(check => !check.passed));
    if (lessonId === 'slalom-prepare') assert.ok(checks.slice(0,3).every(check => check.passed));
    assert.equal((await access('/api/learn/submit', {...input, answer:'{}', practicalSource:source})).passed, false);
    const accepted = await access('/api/learn/submit', {...input, practicalSource:source});
    assert.ok(accepted.passed, JSON.stringify(accepted));
    assert.ok(accepted.checks.filter(check => check.id.startsWith('program-case-')).every(check => check.passed));
    const attempt = await access('/api/learn/attempts/' + accepted.id);
    const record = JSON.parse(attempt.answer).practical;
    assert.equal(record.source, source);
    assert.equal(record.publicCases.length, 3);
    assert.ok(record.publicCases.every(item => item.passed));
    assert.deepEqual(record.publicCases.map(item => item.actual), task.cases.map(([, , expected]) => expected));
    assert.match(record.replayScript, /if __name__ == "__main__":/);
  }
});

test('Python motion practice checks the released inputs without creating a formal attempt', async t => {
  const {send:api} = await setup(t);
  const student = (await api('/api/auth/test', {body:{role:'student'}})).cookie;
  const fixture = JSON.parse(await readFile(join(root,'content/kit-releases/foundations/1.0.6/fixtures/plan-public.json'),'utf8'));
  const state = () => api('/api/bootstrap', {cookie:student}).then(result => result.value);
  const entered = await state();
  assert.deepEqual(entered.catalog.lessons.find(lesson => lesson.id === 'python').motionPlanPublicCases, fixture);
  const source = [
    'def summarize_plan(steps):',
    '    distances = [step["vx"] * step["seconds"] for step in steps]',
    '    return {"displacement_m": sum(distances), "distance_m": sum(map(abs, distances)),',
    '            "yaw_rad": sum(step["wz"] * step["seconds"] for step in steps),',
    '            "ends_stopped": bool(steps) and steps[-1]["vx"] == 0 and steps[-1]["wz"] == 0}'
  ].join('\n');
  const body = {lessonId:'python', trackId:'foundations', mode:'plan-public', source};
  const endpoint = '/api/learn/python-practice';
  await api(endpoint,{body,status:401});
  await api(endpoint,{cookie:student,body:{...body,lessonId:'python-function'},status:404});
  await api(endpoint,{cookie:student,body:{...body,trackId:'rookie-to-race'},status:404});
  if (configuredPythonBackend === 'disabled') {
    await api(endpoint,{cookie:student,body,status:503});
  } else {
    const incorrect = await api(endpoint,{cookie:student,body:{...body,source:source.replace('sum(map(abs, distances))','sum(distances)')}});
    assert.equal(incorrect.value.passed,false);
    assert.deepEqual(incorrect.value.checks.map(item=>item.passed),[true,false,true]);
    assert.match(incorrect.value.checks[1].feedback,/distance_m/);
    const correct = await api(endpoint,{cookie:student,body});
    assert.equal(correct.value.passed,true);
    assert.deepEqual(correct.value.checks.map(item=>item.title),fixture.map(item=>item.label));
  }
  assert.deepEqual((await state()).progress, entered.progress);
  const history = await api('/api/learn/history?lessonId=python&trackId=foundations',{cookie:student});
  assert.equal(history.value.attempts.length,0);
});

test('a browser vision evidence assessment requires saved reports, masks and a supported conclusion', async (t) => {
  const {send:api} = await setup(t);
  const student = (await api('/api/auth/test', {body:{role:'student'}})).cookie;
  const lessonId = 'rookie-vision-record';
  const trackId = 'rookie-to-race';
  const bootstrap = (await api('/api/bootstrap', {cookie:student})).value;
  const assessmentVersion = bootstrap.catalog.lessons.find(lesson => lesson.id === lessonId).assessmentVersion;
  const post = (path, body) => api(path, {cookie:student, body}).then(result => result.value);
  const endpoint = '/api/learn/vision-replay-assessment';
  await post('/api/learn/start', {lessonId, trackId});
  const pipeline = 'python3 pipeline.py fixtures/vision/frames/';
  const inputs = [pipeline + 'reference.png --out-dir normal', pipeline + 'dark-ball.png --out-dir dark',
    pipeline + 'no-ball.png --out-dir no-ball', pipeline + 'dark-ball.png --value-min 45 --out-dir adjusted'];
  const inspect = ['open adjusted/red-mask.png dark/red-mask.png', 'open dark/white-mask.png adjusted/white-mask.png'];
  const submit = (commands, conclusion = 'ball-only-missing') => post(endpoint, {lessonId, trackId, assessmentVersion, commands, conclusion});
  const noComparison = await submit(inputs);
  assert.equal(noComparison.checks[3].passed, false);
  const wrongThreshold = await submit([...inputs.map(command => command.replace('--value-min 45', '--value-min 40')), ...inspect]);
  assert.equal(wrongThreshold.checks[1].passed, false);
  const misread = await submit([...inputs, ...inspect], 'missing-is-zero');
  assert.equal(misread.passed, false);
  assert.equal(misread.checks[4].passed, false);
  const accepted = await submit([...inputs, ...inspect]);
  assert.equal(accepted.passed, true);
  const record = (await api('/api/learn/attempts/' + accepted.id, {cookie:student})).value;
  assert.match(record.answer, /"scope": "recorded_opencv_replay"/);
  assert.match(record.answer, /"center_px": null/);
  assert.match(record.answer, /"active_pixels": 1789/);
});

test('a project reproduction assessment requires two runs and a verified second checkout', async (t) => {
  const {send:api} = await setup(t);
  const student = (await api('/api/auth/test', {body:{role:'student'}})).cookie;
  const lessonId = 'project-repro';
  const trackId = 'embodied';
  const bootstrap = (await api('/api/bootstrap', {cookie:student})).value;
  const assessmentVersion = bootstrap.catalog.lessons.find(lesson => lesson.id === lessonId).assessmentVersion;
  const post = (path, body, status = 200) => api(path, {cookie:student, body, status}).then(result => result.value);
  const endpoint = '/api/learn/reproduction-simulation';
  await post('/api/learn/start', {lessonId, trackId});
  const commit = '2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8';
  const checkout = (dir, revision = commit) => [
    `git init ${dir}`,
    `git -C ${dir} remote add origin https://github.com/ghbagt/minipi-guide.git`,
    `git -C ${dir} fetch --no-tags --depth 1 origin ${revision}`,
    `git -C ${dir} checkout --detach FETCH_HEAD`,
    `git -C ${dir} rev-parse HEAD`
  ];
  const source = 'python3 -I -S -B start/examples/basics/motion_values.py --turn left --seconds ';
  const record = 'python3 -B lab.py project-repro --checkout start --output recorded';
  const verify = 'python3 -B lab.py project-repro --verify recorded --checkout ';
  const commands = [...checkout('start'), source + '0.8', source + '1.0', record];
  const submit = commands => post(endpoint, {lessonId, trackId, assessmentVersion, commands});
  const earlyCapture = await submit([...checkout('start'), record, source + '0.8', source + '1.0', ...checkout('peer'), verify + 'peer']);
  assert.equal(earlyCapture.checks[2].passed, false);
  const earlyRecord = (await api('/api/learn/attempts/' + earlyCapture.id, {cookie:student})).value;
  assert.match(earlyRecord.answer, /尚未取得同一检出中的两份输出/);
  assert.doesNotMatch(earlyRecord.answer, /已生成模拟报告/);
  const repeated = await submit([...commands, verify + 'start']);
  assert.equal(repeated.status, 'rejected');
  assert.equal(repeated.checks.at(-1).passed, false);
  const wrongCommit = await submit([...commands, ...checkout('peer', 'main'), verify + 'peer']);
  assert.equal(wrongCommit.status, 'rejected');
  const uncheckedPeer = await submit([...commands, ...checkout('peer').slice(0,-1), verify + 'peer']);
  assert.equal(uncheckedPeer.checks.at(-1).passed, false);
  const checked = await submit([...commands, 'ls recorded', 'cat recorded/record.json', 'cat recorded/variant.txt', ...checkout('peer'), verify + 'peer']);
  assert.equal(checked.status, 'passed');
  const {value} = await api('/api/learn/attempts/' + checked.id, {cookie:student});
  assert.match(value.answer, /"peer_checkout": "peer"/);
  assert.match(value.answer, /yaw=0\.150 rad/);
  assert.match(value.answer, /"scope": "course_simulation"/);
  assert.match(value.answer, /baseline.txt\nvariant.txt\nrecord.json/);
  assert.match(value.answer, /入口 Git 对象 SHA-256/);
  const rookieTrack = 'rookie-to-race';
  const rookie = bootstrap.catalog.lessons.find(lesson => lesson.id === 'rookie-reproduce');
  await post('/api/learn/start', {lessonId:rookie.id, trackId:rookieTrack});
  const rookieChecked = await post(endpoint, {lessonId:rookie.id, trackId:rookieTrack, assessmentVersion:rookie.assessmentVersion,
    commands:[...commands, ...checkout('peer'), verify + 'peer']});
  assert.equal(rookieChecked.status, 'passed');
  await post('/api/learn/start', {lessonId:'rookie-physical', trackId:rookieTrack});
  await post(endpoint, {lessonId:'rookie-physical', trackId:rookieTrack, commands}, 404);
});

test('Mini Pi+ archive analysis matches the course fixture and grades a fresh window from server data', async (t) => {
  const {send:api} = await setup(t);
  const student = (await api('/api/auth/test', {body:{role:'student'}})).cookie;
  const peer = (await api('/api/auth/test', {body:{role:'student'}})).cookie;
  const lesson = {lessonId:'minipi-rl', trackId:'minipi'};
  const bootstrap = (await api('/api/bootstrap', {cookie:student})).value;
  const assessmentVersion = bootstrap.catalog.lessons.find(item => item.id === lesson.lessonId).assessmentVersion;
  const post = (path, body, status = 200) => api(path, {cookie:student, body, status}).then(result => result.value);
  const endpoint = '/api/learn/amp-analysis';
  const baseline = 'python3 -B analyze_amp.py';
  const example = baseline + ' --start-s 1 --end-s 4';
  await post(endpoint, {...lesson, command:example}, 409);
  await post('/api/learn/start', lesson);
  const exercise = {...lesson, assessmentVersion};
  await post(endpoint, {...exercise, trackId:'foundations', command:example}, 404);
  await post(endpoint, {...exercise, command:example, assessmentVersion:'outdated'}, 409);
  await post(endpoint, {...exercise, command:baseline + ' --start-s 1.01'}, 400);
  const classroom = await post(endpoint, {...exercise, command:example});
  const fixture = join(root, 'content/kit-releases/deployment/1.0.4/fixtures/expected-analysis.json');
  assert.deepEqual(classroom.report, JSON.parse(await readFile(fixture, 'utf8')));
  const command = baseline + ' --start-s .40 --end-s 2.20';
  const answers = {distance:0.429091, tilt:8.727001, comparison:-1};
  const notPassed = await post(endpoint, {...exercise, command, submit:true, answers:{...answers, comparison:1}});
  assert.equal(notPassed.status, 'rejected');
  assert.equal(notPassed.checks.at(-1).passed, false);
  const accepted = await post(endpoint, {...exercise, command, submit:true, answers});
  assert.equal(accepted.status, 'passed');
  assert.equal(accepted.report.window.control_cycles, 90);
  const history = await api('/api/learn/history?' + new URLSearchParams(lesson), {cookie:student});
  assert.deepEqual(history.value.attempts.map(attempt => attempt.id), [accepted.id, notPassed.id]);
  const attemptPath = '/api/learn/attempts/' + accepted.id;
  const detail = (await api(attemptPath, {cookie:student})).value;
  assert.match(detail.answer, /"official_commit": "6a71f08177e0488122264250dbd1bfd4af70097f"/);
  await api(attemptPath, {cookie:peer, status:404});
});

test('a provisioned VPN exercise verifies the issued receipt and retains only authorized training evidence', async (t) => {
  const deployment = {};
  const rig = await setup(t, deployment);
  let api = rig.send;
  const enter = role => api('/api/auth/test', { body: { role } });
  const admin = (await enter('admin')).cookie;
  const teacher = (await enter('teacher')).cookie;
  const member = await enter('student');
  const student = member.cookie;
  const peer = (await enter('student')).cookie;
  const endpoint = '/api/admin/operation-stations';
  const lessonId = 'vpn';
  const learnerPath = '/api/learn/operation-station?lessonId=' + lessonId;
  const marker = '课程核验页 · 教学样例已连接';
  const stationInput = { lessonId, label: '课内 VPN 验收演示', active: true, receiptRequired: true,
    details: { profileName: '课堂隔离网络', targetUrl: 'https://course-vpn.example.test/ready', expectedVisible: marker } };
  const get = (path, cookie, status) => api(path, { cookie, status }).then(result => result.value);
  const post = (path, cookie, body, status) => api(path, { cookie, body, status }).then(result => result.value);
  await get(endpoint, student, 403);
  await get(endpoint, teacher, 403);
  const { station } = await post(endpoint, admin, stationInput, 201);
  assert.equal((await get(endpoint, admin)).stations[0].signingConfigured, false);
  await post(endpoint + '/policies', admin, { lessonId, required: true });
  assert.equal((await get(learnerPath, peer)).state, 'assignment_required');
  await post('/api/learn/start', student, { lessonId });
  await post('/api/learn/start', peer, { lessonId });
  await post('/api/learn/challenge', peer, { lessonId }, 409);
  const { assignment } = await post(endpoint + '/assignments', admin,
    { stationId: station.id, userId: member.value.user.id, minutes: 8 }, 201);
  const allocated = await get(learnerPath, student);
  assert.equal(allocated.state, 'assigned');
  assert.equal(allocated.receiptReady, false);
  assert.equal(allocated.station.details.expectedVisible, undefined);
  assert.equal(allocated.station.details.targetUrl, stationInput.details.targetUrl);
  assert.equal(allocated.expiresAt, assignment.expiresAt);
  await post('/api/learn/challenge', student, { lessonId }, 503);

  const key = randomBytes(32);
  deployment.OPERATION_KEYS_FILE = join(rig.dataDir, 'operation-keys-test.json');
  await writeFile(deployment.OPERATION_KEYS_FILE, JSON.stringify({ [station.id]: key.toString('hex') }), { flag: 'wx' });
  api = await rig.restart();
  assert.equal((await get(endpoint, admin)).stations[0].signingConfigured, true);
  assert.equal((await get(learnerPath, student)).receiptReady, true);
  const challenge = await post('/api/learn/challenge', student, { lessonId });
  assert.equal(challenge.expiresAt, assignment.expiresAt);
  assert.equal(challenge.station.label, stationInput.label);
  assert.equal(challenge.proofContext, undefined);
  const answer = `${challenge.code} 接入前课程页不可达，接入后记录了平台给定的公开提示。`;
  const submit = (receipt, status = 200, account = student) => post('/api/learn/submit', account,
    { lessonId, answer, receipt }, status);
  await submit(undefined, 400);
  await submit(signOperationReceipt(key, challenge.proofTask, '其他测试页面'), 400);
  await submit(signOperationReceipt(randomBytes(32), challenge.proofTask, marker), 400);
  const markerFile = join(rig.dataDir, 'observation-fixture.txt');
  await writeFile(markerFile, marker + '\r\n');
  const issued = spawnSync(process.execPath, ['scripts/operation-station-receipt.mjs', '--task', challenge.proofTask,
    '--observation-file', markerFile], { cwd: root, encoding: 'utf8', env: { ...process.env, OPERATION_STATION_RECEIPT_KEY: key.toString('hex') } });
  assert.equal(issued.status, 0, issued.stderr);
  const attempt = await submit(issued.stdout.trim());
  assert.equal(attempt.status, 'pending');
  assert.match(attempt.feedback, /回执已核验/);
  const peerHistory = await get(`/api/learn/history?lessonId=${lessonId}`, peer);
  assert.deepEqual(peerHistory.attempts, []);
  const ownHistory = await get(`/api/learn/history?lessonId=${lessonId}`, student);
  assert.equal(ownHistory.attempts[0].operation.receiptVerified, true);
  assert.equal(ownHistory.attempts[0].operation.station, undefined);
  const archived = (await get('/api/admin?section=reviews', teacher)).reviews.find(item => item.id === attempt.id).operation;
  assert.equal(archived.stationRevision, station.revision);
  assert.equal(archived.assignmentId, assignment.id);
  assert.equal(archived.station.details.expectedVisible, marker);
  assert.match(archived.receiptEvidence.observedSha256, /^[a-f0-9]{64}$/);
  assert.equal(JSON.stringify(archived).includes(issued.stdout.trim()), false);
  await post(endpoint + `/assignments/${assignment.id}/revoke`, admin, {});
  assert.equal((await get(learnerPath, student)).inactiveReason, 'revoked');
  await post('/api/learn/challenge', student, { lessonId }, 409);
});

test('published protected materials can be deliberately linked to a lesson and are withdrawn separately', async t => {
  const runtime = join(root, '.runtime');
  await mkdir(runtime, { recursive: true });
  const fixture = await mkdtemp(join(runtime, 'lesson-material-source-'));
  const source = join(fixture, 'source');
  // A catalog review entry. All bytes are synthetic and the original directory is unused.
  const id = 'd4b4845bd89f7538c2aa85b6';
  const file = join(source, 'ROSMan人形机器人', '3 源码资料', 'ros_ws-main', 'ros_ws', 'src', 'rosman_app', 'CMakeLists.txt');
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, 'course fixture revision 1');
  const configuration = join(fixture, 'materials.json');
  await writeFile(configuration, JSON.stringify({ roots: { 'lab-teaching': source } }));
  const rig = await setup(t, { AUTH_MODE: 'test', MATERIAL_ACCESS_FILE: configuration });
  t.after(async () => {
    const absolute = await realpath(fixture);
    assert.ok(absolute.startsWith(await realpath(runtime) + sep + 'lesson-material-source-'));
    await rm(absolute, { recursive: true, force: true });
  });
  const { send: api } = rig;
  const login = async role => (await api('/api/auth/test', { body: { role } })).cookie;
  const [admin, teacher, student] = await Promise.all(['admin', 'teacher', 'student'].map(login));
  const lessonId = 'safety';
  const authoring = '/api/admin?section=lessons&lessonId=' + lessonId;
  const optionSearch = '/api/admin/materials/lesson-options';
  const resource = '/api/resources/' + id;
  const listing = '/api/resources?ids=' + id;
  const material = '/api/admin/materials/' + id;
  const lesson = async (cookie = student) => (await api('/api/bootstrap', { cookie })).value.catalog.lessons.find(item => item.id === lessonId);
  const readEditor = async () => (await api(authoring, { cookie: admin })).value;
  const readOptions = async (query = '?id=' + id) => (await api(optionSearch + query, { cookie: admin })).value;
  const save = (body, status = 201) => api('/api/admin/lessons', { cookie: admin, body: { id: lessonId, ...body }, status });
  const metadata = { title: '实训资料关联测试', category: '操作手册与课程', model: 'ROSMan', version: '2026.1', description: 'Synthetic course fixture' };
  const publishMaterial = async () => {
    const { value } = await api(material + '/prepare', { cookie: admin });
    return (await api(material, { cookie: admin, body: { action: 'publish', metadata,
      expectedSha256: value.sha256, expectedIdentity: value.identity, expectedReleaseId: value.releaseId } })).value;
  };
  const initial = (await readEditor()).lessons.find(item => item.id === lessonId);
  assert.ok(initial.resourceIds?.length);
  assert.ok(!initial.resourceIds.includes(id));
  const edits = { action: 'draft', expectedRevision: initial.authoringRevision, localMaterialIds: [id] };
  await api(optionSearch, { status: 401 });
  for (const cookie of [teacher, student]) await api(optionSearch, { cookie, status: 403 });
  assert.deepEqual((await readOptions()).items, []);
  await api(optionSearch + '?id=bad', { cookie: admin, status: 400 });
  await save({ ...edits, localMaterialIds: [id, id] }, 400);
  await save({ ...edits, localMaterialIds: ['../file'] }, 400);
  await save(edits, 409);
  assert.deepEqual((await readEditor()).drafts, []);

  await publishMaterial();
  const options = await readOptions('?q=ROSMan&page=100');
  assert.deepEqual([options.total, options.page, options.pages], [1, 1, 1]);
  assert.deepEqual(options.items.map(({ publishedAt, ...item }) => {
    assert.ok(publishedAt);
    return item;
  }), [{ id, ...metadata, downloadReady: true }]);
  assert.deepEqual((await lesson()).resourceIds, initial.resourceIds);
  const draft = (await save(edits)).value;
  const savedDraft = await readEditor();
  assert.deepEqual(savedDraft.drafts.find(item => item.id === lessonId).payload.localMaterialIds, [id]);
  assert.equal(savedDraft.localMaterialLinks[0].downloadReady, true);
  assert.deepEqual((await lesson()).resourceIds, initial.resourceIds);

  const revisionTwo = 'course fixture revision 2 with different bytes';
  await writeFile(file, revisionTwo);
  assert.deepEqual((await readOptions()).items, []);
  assert.equal((await readEditor()).localMaterialLinks[0].downloadReady, false);
  const publish = { ...edits, action: 'publish', expectedDraftRevision: draft.revision };
  await save(publish, 409);
  assert.equal((await readEditor()).drafts.find(item => item.id === lessonId).revision, draft.revision);
  const approval = await publishMaterial();
  const live = (await save(publish)).value;
  assert.equal(live.assessmentVersion, initial.assessmentVersion);
  assert.deepEqual(live.localMaterialIds, [id]);
  assert.deepEqual((await lesson()).resourceIds, [...initial.resourceIds, id]);
  assert.equal((await lesson()).localMaterialIds, undefined);
  assert.equal((await lesson('')).resourceIds, undefined);
  assert.equal((await lesson('')).localMaterialIds, undefined);
  const unrelated = (await api('/api/bootstrap', { cookie: student })).value.catalog.lessons
    .filter(lesson => lesson.id !== lessonId && lesson.resourceIds?.includes(id));
  assert.deepEqual(unrelated, []);
  const { value: scoped } = await api(listing + '&availability=ready', { cookie: student });
  const linkedDownload = `${resource}?release=${approval.releaseId}&sha256=${approval.sha256}`;
  assert.deepEqual(scoped.items.map(({ id, title, download }) => ({ id, title, download })), [{ id, title: metadata.title, download: linkedDownload }]);
  assert.equal(JSON.stringify(scoped).includes('CMakeLists.txt'), false);
  await api(listing, { status: 401 });
  await api(resource, { status: 401 });
  const downloaded = await fetch(rig.address() + linkedDownload, { headers: { Cookie: student } });
  assert.equal(downloaded.status, 200);
  assert.equal(await downloaded.text(), revisionTwo);

  await writeFile(file, 'third fixture version, no release');
  const { value: changed } = await api(listing, { cookie: student });
  assert.equal(changed.items[0].download, undefined);
  const { value: unavailable } = await api(listing + '&availability=ready', { cookie: student });
  assert.deepEqual(unavailable.items, []);
  await api(resource, { cookie: student, status: 409 });
  await api(material, { cookie: admin, body: { action: 'withdraw', expectedReleaseId: approval.releaseId, note: '教学资料需更换' } });
  assert.deepEqual((await lesson()).resourceIds, initial.resourceIds);
  assert.deepEqual((await api(listing, { cookie: student })).value.items, []);
  await api(resource, { cookie: student, status: 404 });
  const retained = (await readEditor()).localMaterialLinks[0];
  assert.equal(retained.id, id);
  assert.equal(retained.title, metadata.title);
  assert.equal(retained.downloadReady, false);
  assert.ok(retained.publishedAt);
  const edited = (await save({ action: 'publish', expectedRevision: live.revision, title: '实训安全基础', localMaterialIds: [id] })).value;
  assert.deepEqual(edited.localMaterialIds, [id]);
  const removed = (await save({ action: 'publish', expectedRevision: edited.revision, localMaterialIds: [] })).value;
  assert.deepEqual(removed.localMaterialIds, []);
  assert.deepEqual((await readEditor()).localMaterialLinks, []);
  assert.deepEqual((await lesson()).resourceIds, initial.resourceIds);
});
