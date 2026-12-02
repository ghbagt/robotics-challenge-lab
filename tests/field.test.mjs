import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Readable, Writable } from 'node:stream';
import { atomic, openDatabase } from '../server/storage.mjs';
import { fieldReviewAccounts } from '../server/auth.mjs';
import { chinaDay } from '../server/booking-hours.mjs';
import { fail } from '../server/http.mjs';
import { fieldAttempts, fieldReadiness, handleField, initField, linkFieldSubmission, validateFieldAttempt } from '../server/field.mjs';

const samplePng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1LkAAAAASUVORK5CYII=', 'base64');
const digest = data => createHash('sha256').update(data).digest('hex');
const hash = 'a'.repeat(64);
const otherHash = 'b'.repeat(64);
const pkg = { id: 'fixture-version', version: '1.0.0', mode: 'hardware', sha256: hash, lessonId: 'hardware-video', title: '实机包', models: ['ROSMan'] };
const candidate = { ...pkg, version: '1.1.0', sha256: 'c'.repeat(64), releaseSha256: 'd'.repeat(64), visibility: 'candidate', models: ['ROSMan', 'ROSpider'] };
const lesson = { id: pkg.lessonId, title: '实机验收', kind: 'video' };
const offline = { id: 'rookie-vision-record', title: '离线视觉', kind: 'video' };
const staff = { id: 'staff', name: '实训教师', role: 'teacher' };
const reviewer = { id: 'staff-other', name: '另一位教师', role: 'teacher' };
const admin = { id: 'admin', name: '管理人员', role: 'admin' };
const student = { id: 'student', name: '学生', role: 'student' };
const foreign = { id: 'other-student', name: '其他学生', role: 'student' };

async function fixture(t) {
  const root = resolve('.runtime', 'field-tests');
  await mkdir(root, { recursive: true });
  const dir = await mkdtemp(root + sep);
  assert.ok(dir.startsWith(root + sep));
  const db = openDatabase(dir);
  t.after(async () => { db.close(); await rm(dir, { recursive: true, force: true }); });
  initField(db);
  const verified = new Date().toISOString();
  for (const member of [staff, reviewer, admin, student, foreign]) {
    db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?)').run(member.id, member.id + '@example.test', member.name, member.id, '测试', member.role, verified, verified);
  }
  const fieldEvidenceDir = resolve(dir, 'field-evidence');
  const devices = [
    { id: 'lab-01', model: 'ROSMan', location: '实训台 A', status: 'available' },
    { id: 'lab-02', model: 'ROSMan', location: '实训台 B', status: 'available' },
    { id: 'wrong-model', model: 'Mini Pi+', location: '实训台 C', status: 'available' }
  ];
  const publishedSince = new Map();
  function ctx(member = staff, path = '/api/admin/field', options = {}) {
    const url = new URL(path, 'http://localhost');
    const req = options.media ? Readable.from([options.media]) : Readable.from([]);
    req.method = options.method || 'GET';
    req.headers = options.media ? { 'content-length': String(options.media.length) } : {};
    const access = {
      db, path: url.pathname, url, req, method: options.method || 'GET', user: member, catalog: { lessons: [lesson, offline], devices },
      settings: { maxVideoMB: 2 }, fieldEvidenceDir, fail,
      lookupPackage: (digest, id) => digest === pkg.sha256 && id === pkg.lessonId ? pkg : null,
      fieldPackages: () => [pkg],
      wasFieldPackagePublished: (item, at) => Date.parse(at) >= (publishedSince.get(item.sha256) ?? -Infinity),
      lookupFieldCandidate: (digest, id) => [pkg, candidate].find(item => item.sha256 === digest && item.lessonId === id),
      fieldCandidates: () => [{ ...pkg, visibility: 'published' }, candidate],
      needUser: () => { if (!member) fail(401, '请登录'); return member; },
      needTeacher: () => { if (!['teacher','admin'].includes(member?.role)) fail(403, '需要教师权限'); return member; },
      transaction: (operation) => atomic(db, operation),
      body: async () => options.body,
      json(body, status = 200) { access.response = { body, status }; }
    };
    const download = [];
    const res = new Writable({ write(chunk, _, next) { download.push(Buffer.from(chunk)); next(); } });
    res.writeHead = (status, headers) => {
      access.response = { status, headers, get body() { return Buffer.concat(download); } };
      return res;
    };
    access.res = res;
    return access;
  }
  async function call(member, path, method = 'GET', body = {}, media) {
    const access = ctx(member, path, { method, body, media });
    assert.equal(await handleField(access), true);
    return access.response;
  }
  return { db, fieldEvidenceDir, call, ctx, devices, publishedSince };
}

const makeRecord = () => ({
  packageSha256: hash, lessonId: pkg.lessonId, assetId: 'lab-01',
  firmware: '固件编号 A', systemVersion: '系统镜像 B', rosVersion: 'ROS 环境 C',
  station: '台架 1', conditions: '现场环境记录', criteria: '停止测试判据及结果',
  occurredOn: chinaDay()
});

async function addManifest(call, path, changes = {}) {
  const { body } = await call(staff, path + '/manifest-template');
  const report = { ...JSON.parse(body), outcome: 'passed', ...changes };
  return call(staff, path + '/evidence?name=manifest.json', 'POST', {}, Buffer.from(JSON.stringify(report)));
}

test('field reviewers follow current school email approvals and keep test accounts isolated', async (t) => {
  const { db } = await fixture(t);
  const add = db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?)');
  const at = new Date().toISOString();
  add.run('configured-teacher', 'teacher@whu.edu.cn', '第一位', 'configured-teacher', '测试', 'student', at, at);
  add.run('configured-admin', 'operator@whu.edu.cn', '第二位', 'configured-admin', '测试', 'student', at, at);
  add.run('removed-teacher', 'former@whu.edu.cn', '已移除', 'removed-teacher', '测试', 'teacher', at, at);
  add.run('unverified', 'unverified@whu.edu.cn', '未核验', 'unverified', '测试', 'teacher', '', at);
  add.run('test-teacher', 'tester@lab-preview.invalid', '测试教师', 'test-teacher', '测试', 'teacher', at, at);
  const settings = { mode: 'email', localTestAllowed: true, adminEmails: ['operator@whu.edu.cn'],
    teacherEmails: ['teacher@whu.edu.cn', 'unverified@whu.edu.cn'] };

  const roles = accounts => Object.fromEntries(accounts.map(account => [account.id, account.role]));
  const official = fieldReviewAccounts(db, settings, true);
  assert.deepEqual(roles(official), { 'configured-teacher': 'teacher', 'configured-admin': 'admin' });
  assert(official.every(account => !('email' in account)));
  assert.deepEqual(roles(fieldReviewAccounts(db, { ...settings, teacherEmails: [] }, true)), { 'configured-admin': 'admin' });
  assert.deepEqual(roles(fieldReviewAccounts(db, { ...settings, mode: 'test' }, true)), { 'test-teacher': 'teacher' });
  assert.deepEqual(roles(fieldReviewAccounts(db, { ...settings, mode: 'test' }, false)), roles(official));
});

test('real field publication requires protected source evidence and a deliberate exact-version decision', async (t) => {
  const { db, call, fieldEvidenceDir } = await fixture(t);
  const dashboard = '/api/admin/field';
  await assert.rejects(call(student, dashboard), { status: 403 });
  assert.deepEqual(await fieldReadiness(db, pkg, fieldEvidenceDir), { approved: false, records: [] });
  await assert.rejects(call(staff, dashboard, 'POST', { ...makeRecord(), packageSha256: otherHash }), { status: 409 });
  await assert.rejects(call(staff, dashboard, 'POST', { ...makeRecord(), assetId: 'wrong-model' }), { status: 400 });
  const { body: { id } } = await call(staff, dashboard, 'POST', makeRecord());
  const row = dashboard + '/' + id;
  await assert.rejects(call(staff, row + '/approve', 'POST', { confirmed: true, decision: '现场结果符合条件' }), { status: 409 });
  await assert.rejects(call(staff, row + '/submit', 'POST'), { status: 409 });
  await assert.rejects(call(staff, row + '/manifest-template'), { status: 409 });
  await assert.rejects(call(staff, row + '/evidence?name=arbitrary.png', 'POST', {}, Buffer.from('Not an image despite its extension')), { status: 415 });
  const stored = await call(staff, row + '/evidence?name=fixture.png', 'POST', {}, samplePng);
  assert.equal(stored.body.sha256, createHash('sha256').update(samplePng).digest('hex'));
  assert.equal((await readdir(fieldEvidenceDir)).length, 1);
  const fileKey = db.prepare('SELECT file_key FROM field_evidence WHERE id=?').get(stored.body.id).file_key;
  assert.deepEqual(await readFile(resolve(fieldEvidenceDir, fileKey)), samplePng);
  await assert.rejects(call(student, row + '/manifest-template'), { status: 403 });
  const template = await call(staff, row + '/manifest-template');
  assert.match(template.headers['Content-Disposition'], /^attachment/u);
  assert.match(template.headers['Cache-Control'], /no-store/u);
  const report = JSON.parse(template.body);
  assert.equal(report.lesson_id, pkg.lessonId);
  assert.equal(report.package_sha256, hash);
  assert.equal(report.operator, staff.name);
  assert.equal(report.outcome, '');
  assert.deepEqual(report.evidence, [{ name: 'fixture.png', sha256: digest(samplePng) }]);
  assert.equal((await call(staff, row + '/manifest-template', 'HEAD')).body.length, 0);
  const manifest = (await addManifest(call, row)).body;
  assert.equal(manifest.descriptor.complete, true);
  await call(staff, row + '/submit', 'POST');
  await assert.rejects(call(staff, row + '/manifest-template'), { status: 409 });
  await assert.rejects(call(staff, row + '/evidence?name=again.png', 'POST', {}, samplePng), { status: 409 });
  await assert.rejects(call(staff, row + '/approve', 'POST', { confirmed: false, decision: '已检查' }), { status: 400 });
  await assert.rejects(call(student, row + '/approve', 'POST', { confirmed: true, decision: '学生改状态' }), { status: 403 });
  assert.equal((await fieldReadiness(db, pkg, fieldEvidenceDir)).approved, false);
  await call(staff, row + '/approve', 'POST', { confirmed: true, decision: '所列设备上的实测结果符合关卡判据' });
  assert.equal((await fieldReadiness(db, pkg, fieldEvidenceDir)).records[0].id, id);
  assert.equal((await fieldReadiness(db, { ...pkg, sha256: otherHash }, fieldEvidenceDir)).approved, false);
  assert.equal((await fieldReadiness(db, { ...pkg, lessonId: offline.id }, fieldEvidenceDir)).approved, false);
  assert.equal((await fieldReadiness(db, { ...pkg, models: ['Other'] }, fieldEvidenceDir)).approved, false);
  const previousDescriptor = JSON.stringify({ outcome: 'passed', evidence: report.evidence });
  db.prepare('UPDATE field_evidence SET descriptor=? WHERE id=?').run(previousDescriptor, manifest.id);
  assert.equal((await fieldReadiness(db, pkg, fieldEvidenceDir)).approved, true);
  assert.equal(db.prepare('SELECT descriptor FROM field_evidence WHERE id=?').get(manifest.id).descriptor, previousDescriptor);
  const admin = (await call(staff, dashboard)).body;
  assert.deepEqual(admin.records[0].events.map((item) => item.status), ['draft', 'pending', 'approved']);
  assert.equal(admin.records[0].reviewer, staff.name);
  assert.equal(admin.records[0].evidenceManifest.operator, staff.name);
  await call(staff, row + '/revoke', 'POST', { decision: '台架复测，暂停开放' });
  assert.equal((await fieldReadiness(db, pkg, fieldEvidenceDir)).approved, false);
  assert.equal((await readdir(fieldEvidenceDir)).length, 2);
});

test('physical evidence uses a finished student reservation after device approval and ZIP publication', async (t) => {
  const { db, call, ctx, devices, publishedSince } = await fixture(t);
  const { body: { id } } = await call(staff, '/api/admin/field', 'POST', makeRecord());
  const row = '/api/admin/field/' + id;
  await call(staff, row + '/evidence?name=fixture.png', 'POST', {}, samplePng);
  await addManifest(call, row);
  await call(staff, row + '/submit', 'POST');
  await call(staff, row + '/approve', 'POST', { confirmed: true, decision: '按关卡判据完成实测' });
  const { reviewed_at: reviewedAt } = db.prepare('SELECT reviewed_at FROM field_releases WHERE id=?').get(id);
  const approvalTime = Date.parse(reviewedAt);
  const booking = (id, owner, device, status, minute, checkinModel = 'ROSMan') => {
    const clock = new Date(approvalTime + minute * 60000).toISOString();
    const off = new Date(approvalTime + (minute + 1) * 60000).toISOString();
    db.prepare('INSERT INTO bookings (id,user_id,device_id,start,end,status,checkin_at,checkout_at,checkin_model) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(id, owner.id, device, clock, off, status, clock, status === 'completed' ? off : null, checkinModel);
  };
  booking('mine', student, 'lab-01', 'completed', 1);
  booking('too-early', student, 'lab-01', 'completed', -5);
  booking('overlapping-approval', student, 'lab-01', 'completed', -0.5);
  booking('not-finished', student, 'lab-01', 'checked_in', 4);
  booking('foreign-booking', foreign, 'lab-01', 'completed', 3);
  booking('different-asset', student, 'lab-02', 'completed', 2);
  booking('legacy-without-model', student, 'lab-01', 'completed', 6, null);
  devices[0].model = 'Mini Pi+';
  booking('after-asset-model-change', student, 'lab-01', 'completed', 7, 'Mini Pi+');
  const access = ctx(student);
  assert.equal(validateFieldAttempt(access, student, offline, null, null), null);
  assert.throws(() => validateFieldAttempt(access, student, lesson, 'foreign-booking', hash), { status: 409 });
  assert.throws(() => validateFieldAttempt(access, student, lesson, 'not-finished', hash), { status: 409 });
  assert.throws(() => validateFieldAttempt(access, student, lesson, 'different-asset', hash), { status: 409 });
  assert.throws(() => validateFieldAttempt(access, student, lesson, 'legacy-without-model', hash), /缺少签到时的机型/u);
  assert.throws(() => validateFieldAttempt(access, student, lesson, 'after-asset-model-change', hash), /签到的机型/u);
  assert.throws(() => validateFieldAttempt(access, student, lesson, 'too-early', hash), { status: 409 });
  assert.throws(() => validateFieldAttempt(access, student, lesson, 'overlapping-approval', hash), { status: 409 });
  publishedSince.set(hash, approvalTime + 60_000);
  booking('too-early-for-release', student, 'lab-01', 'completed', 0.5);
  assert.throws(() => validateFieldAttempt(access, student, lesson, 'too-early-for-release', hash), { status: 409 });
  assert.throws(() => validateFieldAttempt(access, student, lesson, 'mine', otherHash), { status: 409 });
  const snapshot = validateFieldAttempt(access, student, lesson, 'mine', hash);
  assert.equal(snapshot.releaseId, id);
  assert.equal(snapshot.assetId, 'lab-01');
  db.prepare("INSERT INTO submissions (id,user_id,lesson_id,kind,status,created_at) VALUES(?,?,?,'video','pending',?)")
    .run('mock-attempt', student.id, lesson.id, new Date().toISOString());
  linkFieldSubmission(db, 'mock-attempt', snapshot);
  assert.equal(fieldAttempts(db, ['mock-attempt'])['mock-attempt'].bookingId, 'mine');
  const visible = (await call(student, '/api/field?lessonId=hardware-video')).body;
  assert.deepEqual(visible.eligibleBookings.map((item) => item.bookingId), ['mine']);
  assert.equal(visible.packages[0].records.some((item) => 'evidence' in item), false);
  assert.equal(visible.packages[0].records.some((item) => 'evidenceManifest' in item), false);
});


test('specialized physical lessons list and accept only route-compatible checked-out devices', async t => {
  const { db, ctx } = await fixture(t);
  const specialized = { id: 'sprint-video', title: '专项实机', kind: 'video' };
  const compiled = { ...pkg, lessonId: specialized.id, models: ['ROSMan', 'Mini Pi+'] };
  const routes = [
    { id: 'only-rosman', lessons: [specialized.id], models: ['ROSMan'] },
    { id: 'both-machines', lessons: [specialized.id], models: ['ROSMan', 'Mini Pi+'] },
    { id: 'no-compiled-match', lessons: [specialized.id], models: ['ROSpider'] }
  ];
  function context(member, path, options) {
    const original = ctx(member, path, options);
    return Object.assign(original, {
      catalog: { ...original.catalog, lessons: [specialized], tracks: routes },
      lookupPackage: (digest, id) => digest === compiled.sha256 && id === compiled.lessonId ? compiled : null,
      lookupFieldCandidate: (digest, id) => digest === compiled.sha256 && id === compiled.lessonId ? compiled : null,
      fieldPackages: () => [compiled], fieldCandidates: () => [compiled]
    });
  }
  async function request(member, path, method = 'GET', body = {}, media) {
    const access = context(member, path, { method, body, media });
    assert.equal(await handleField(access), true);
    return access.response;
  }
  for (const [assetId, model] of [['lab-01', 'ROSMan'], ['wrong-model', 'Mini Pi+']]) {
    const { body: { id } } = await request(staff, '/api/admin/field', 'POST', { ...makeRecord(), lessonId: specialized.id, assetId });
    const record = '/api/admin/field/' + id;
    await request(staff, record + '/evidence?name=fixture.png', 'POST', {}, samplePng);
    await addManifest(request, record);
    await request(staff, record + '/submit', 'POST');
    await request(staff, record + '/approve', 'POST', { confirmed: true, decision: '按专项关卡判据完成登记' });
    const { reviewed_at } = db.prepare('SELECT reviewed_at FROM field_releases WHERE id=?').get(id);
    const checkin = new Date(Date.parse(reviewed_at) + 60_000).toISOString();
    const checkout = new Date(Date.parse(checkin) + 60_000).toISOString();
    db.prepare("INSERT INTO bookings (id,user_id,device_id,start,end,status,checkin_at,checkout_at,checkin_model) VALUES(?,?,?,?,?,'completed',?,?,?)")
      .run('slot-' + assetId, student.id, assetId, checkin, checkout, checkin, checkout, model);
  }
  const path = '/api/field?lessonId=' + specialized.id;
  const only = (await request(student, path + '&trackId=only-rosman')).body;
  assert.deepEqual(only.packages[0].models, ['ROSMan']);
  assert.deepEqual(only.eligibleBookings.map(item => item.model), ['ROSMan']);
  const both = (await request(student, path + '&trackId=both-machines')).body;
  assert.deepEqual(new Set(both.eligibleBookings.map(item => item.model)), new Set(['ROSMan', 'Mini Pi+']));
  const unavailable = (await request(student, path + '&trackId=no-compiled-match')).body;
  assert.deepEqual(unavailable.packages[0].models, []);
  assert.deepEqual(unavailable.packages[0].records, []);
  assert.deepEqual(unavailable.eligibleBookings, []);
  const access = context(student, path);
  assert.throws(() => validateFieldAttempt(access, student, specialized, 'slot-wrong-model', hash, routes[0]),
    { status: 409, message: /机型与所选学习路线不符/ });
  assert.equal(validateFieldAttempt(access, student, specialized, 'slot-wrong-model', hash, routes[1]).model, 'Mini Pi+');
});

test('the booking-level lookup finds exact historic uploads across compatible routes for the booking owner', async t => {
  const { db, call, ctx, fieldEvidenceDir } = await fixture(t);
  const { body: { id } } = await call(staff, '/api/admin/field', 'POST', makeRecord());
  const release = '/api/admin/field/' + id;
  await call(staff, release + '/evidence?name=fixture.png', 'POST', {}, samplePng);
  await addManifest(call, release);
  await call(staff, release + '/submit', 'POST');
  await call(staff, release + '/approve', 'POST', { confirmed: true, decision: '通过工位验收' });
  const approvedAt = Date.parse(db.prepare('SELECT reviewed_at FROM field_releases WHERE id=?').get(id).reviewed_at);
  const switchedAt = approvedAt + 180_000;
  const insert = db.prepare('INSERT INTO bookings (id,user_id,device_id,start,end,status,checkin_at,checkout_at,checkin_model) VALUES(?,?,?,?,?,?,?,?,?)');
  function booking(id, owner, status, checkinClock, model = 'ROSMan') {
    const checkin = new Date(checkinClock).toISOString();
    const checkout = new Date(checkinClock + 60_000).toISOString();
    insert.run(id, owner.id, 'lab-01', checkin, checkout, status, checkin, status === 'completed' ? checkout : null, model);
  }
  booking('owned', student, 'completed', approvedAt + 60_000);
  booking('early', student, 'completed', approvedAt - 10_000);
  booking('new-version', student, 'completed', switchedAt + 60_000);
  booking('active', student, 'checked_in', approvedAt + 61_000);
  booking('no-model', student, 'completed', approvedAt + 62_000, null);
  booking('foreign', foreign, 'completed', approvedAt + 63_000);
  const routes = [
    { id: 'exact', title: 'ROSMan 路线', lessons: [lesson.id], models: ['ROSMan'] },
    { id: 'multi', title: '双机路线', requiredLessons: [lesson.id], models: ['ROSpider', 'ROSMan'] },
    { id: 'wrong', title: '另一机型', lessons: [lesson.id], models: ['ROSpider'] },
    { id: 'offline', title: '只做录屏', lessons: [offline.id], models: ['ROSMan'] }
  ];
  const endpoint = '/api/field/booking-options?bookingId=';
  async function lookup(member, bookingId) {
    const access = ctx(member, endpoint + bookingId);
    access.catalog.tracks = routes;
    access.fieldPackageForBooking = (lessonId, time) => lessonId !== lesson.id ? null : Date.parse(time) < switchedAt
      ? { ...pkg, historical: true } : candidate;
    access.wasFieldPackagePublished = (item, time) => item.sha256 === (Date.parse(time) < switchedAt ? pkg.sha256 : candidate.sha256);
    assert.equal(await handleField(access), true);
    return access.response.body;
  }
  await assert.rejects(lookup(null, 'owned'), { status: 401 });
  await assert.rejects(lookup(student, 'owned&bookingId=foreign'), { status: 400 });
  for (const unavailable of ['foreign', 'active', 'unknown']) await assert.rejects(lookup(student, unavailable), { status: 404 });
  assert.deepEqual(await lookup(student, 'no-model'), { options: [], missingModel: true });
  for (const unrelated of ['early', 'new-version']) assert.deepEqual(await lookup(student, unrelated), { options: [], missingModel: false });
  const eligible = await lookup(student, 'owned');
  assert.deepEqual(eligible.options.map(option => ({
    track: option.trackId, lesson: option.lessonId, booking: option.bookingId, release: option.releaseId,
    digest: option.packageSha256, historical: option.historical, version: option.packageVersion
  })), ['exact', 'multi'].map(track => ({ track, lesson: lesson.id, booking: 'owned', release: id, digest: pkg.sha256,
    historical: true, version: pkg.version })));
  const { file_key: fileKey } = db.prepare('SELECT file_key FROM field_evidence WHERE release_id=? AND descriptor IS NULL').get(id);
  await rm(resolve(fieldEvidenceDir, fileKey));
  assert.deepEqual(await lookup(student, 'owned'), { options: [], missingModel: false });
});


test('teachers can verify an exact candidate without changing the student package', async (t) => {
  const { call } = await fixture(t);
  const path = '/api/admin/field';
  const { body: { id } } = await call(staff, path, 'POST', { ...makeRecord(), packageSha256: candidate.sha256 });
  const record = path + '/' + id;
  await call(staff, record + '/evidence?name=result.png', 'POST', {}, samplePng);
  await addManifest(call, record);
  await call(staff, record + '/submit', 'POST');
  await call(staff, record + '/approve', 'POST', { confirmed: true, decision: '候选版台架记录符合判据' });
  const teacherView = (await call(staff, path)).body;
  assert.equal(teacherView.records[0].packageVisibility, 'candidate');
  assert.equal(teacherView.packages.find(item => item.sha256 === candidate.sha256).readiness.approved, true);
  const studentView = (await call(student, '/api/field')).body;
  assert.deepEqual(studentView.packages.map(item => [item.sha256, item.approved]), [[pkg.sha256, false]]);
});

test('retest coverage keeps the other equipment and ZIP pending and reflects failed, damaged and revoked evidence', async (t) => {
  const { call, db, fieldEvidenceDir } = await fixture(t);
  const endpoint = '/api/admin/field';
  async function coverage() {
    const { body } = await call(staff, endpoint);
    return body.coverage;
  }
  const pick = (rows, sha, id) => rows.find(item => item.packageSha256 === sha && item.assetId === id);
  const initial = await coverage();
  assert.equal(pick(initial, candidate.sha256, null).state, 'missing_asset');
  assert.equal(pick(initial, candidate.sha256, null).model, 'ROSpider');
  assert.equal(pick(initial, hash, 'lab-01').state, 'untested');
  assert.equal(pick(initial, hash, 'lab-02').station, '实训台 B');

  async function submitted(assetId, fileName) {
    const { body: { id } } = await call(staff, endpoint, 'POST', { ...makeRecord(), assetId });
    const recordURL = `${endpoint}/${id}`;
    const { body: source } = await call(staff, recordURL + '/evidence?name=' + fileName, 'POST', {}, samplePng);
    await addManifest(call, recordURL);
    await call(staff, recordURL + '/submit', 'POST');
    return { id, recordURL, source };
  }
  const first = await submitted('lab-01', 'first.png');
  assert.equal(pick(await coverage(), hash, 'lab-01').state, 'pending');
  await call(staff, first.recordURL + '/approve', 'POST', { confirmed: true, decision: '本台设备达到复测判据' });
  const firstApproval = await coverage();
  assert.equal(pick(firstApproval, hash, 'lab-01').recordId, first.id);
  assert.equal(pick(firstApproval, hash, 'lab-01').state, 'approved');
  assert.equal(pick(firstApproval, hash, 'lab-02').state, 'untested');
  assert.equal(pick(firstApproval, candidate.sha256, 'lab-01').state, 'untested');

  const failed = await submitted('lab-02', 'second.png');
  await call(staff, failed.recordURL + '/reject', 'POST', { decision: '停车后位置超出判据，需复测' });
  const rejected = pick(await coverage(), hash, 'lab-02');
  assert.equal(rejected.state, 'rejected');
  assert.equal(rejected.reason, '停车后位置超出判据，需复测');
  const retry = (await call(staff, endpoint, 'POST', { ...makeRecord(), assetId: 'lab-02' })).body;
  const next = pick(await coverage(), hash, 'lab-02');
  assert.equal(next.state, 'draft');
  assert.equal(next.recordId, retry.id);

  const { file_key } = db.prepare('SELECT file_key FROM field_evidence WHERE id=?').get(first.source.id);
  await writeFile(resolve(fieldEvidenceDir, file_key), 'fixture file overwritten');
  assert.equal(pick(await coverage(), hash, 'lab-01').state, 'evidence_issue');
  assert.equal((await fieldReadiness(db, pkg, fieldEvidenceDir)).approved, false);
  await call(staff, first.recordURL + '/revoke', 'POST', { decision: '原件摘要变化，撤销放行' });
  const revoked = pick(await coverage(), hash, 'lab-01');
  assert.equal(revoked.state, 'revoked');
  assert.equal(revoked.reason, '原件摘要变化，撤销放行');
});

test('retest triage shows reviewed same-asset scope and real changes without transferring approval', async t => {
  const { call, db, fieldEvidenceDir } = await fixture(t);
  const dashboard = '/api/admin/field';
  const baseline = makeRecord();
  const { body: { id: previousId } } = await call(staff, dashboard, 'POST', baseline);
  const previousPath = dashboard + '/' + previousId;
  await call(staff, previousPath + '/evidence?name=baseline.log', 'POST', {}, Buffer.from('isolated baseline fixture\n'));
  await addManifest(call, previousPath);
  await call(staff, previousPath + '/submit', 'POST');
  await call(reviewer, previousPath + '/approve', 'POST', { confirmed: true, decision: '前一版模拟通过' });
  const getCoverage = async assetId => (await call(staff, dashboard)).body.coverage.find(item =>
    item.assetId === assetId && item.packageSha256 === candidate.sha256);
  const planned = await getCoverage('lab-01');
  assert.equal(planned.state, 'untested');
  assert.equal(planned.comparison.previous.id, previousId);
  assert.equal(planned.comparison.previous.packageSha256, hash);
  assert.equal(planned.comparison.previous.version, pkg.version);
  assert.equal(planned.comparison.previous.currentlyUsable, true);
  assert.ok(planned.comparison.changes.every(change => change.current === null && change.changed === null));
  assert.equal((await getCoverage('lab-02')).comparison ?? null, null);

  await call(staff, dashboard, 'POST', { ...baseline, packageSha256: candidate.sha256, firmware: '固件编号 D' });
  const drafted = await getCoverage('lab-01');
  const firmware = drafted.comparison.changes.find(change => change.previous === baseline.firmware);
  assert.equal(firmware.current, '固件编号 D');
  assert.equal(firmware.changed, true);
  assert.ok(drafted.comparison.changes.some(change => change.previous === baseline.station && change.changed === false));
  assert.equal((await fieldReadiness(db, candidate, fieldEvidenceDir)).approved, false);
  const publicState = (await call(student, '/api/field')).body;
  assert.doesNotMatch(JSON.stringify(publicState), /"comparison"|固件编号 D/u);
});

test('a UTF-8 report binds its exact package and every referenced original to review', async (t) => {
  const { db, call, fieldEvidenceDir } = await fixture(t);
  const dashboard = '/api/admin/field';
  const { body: { id } } = await call(staff, dashboard, 'POST', makeRecord());
  const record = dashboard + '/' + id;
  const name = '现场试验.log';
  const original = Buffer.from('实测输出\n[0.25 s] stop_ok\n<test>\n');
  const wrong = Buffer.from(original.toString().replace('stop_ok', 'stop_no'));
  const details = makeRecord();
  const descriptor = (overrides = {}) => Buffer.from(JSON.stringify({
    package_sha256: hash, asset_id: 'lab-01', model: 'ROSMan', outcome: 'passed',
    firmware: details.firmware, os: details.systemVersion, ros: details.rosVersion, station: details.station,
    operator: staff.name, recorded_at: details.occurredOn, conditions: details.conditions, criteria: details.criteria,
    evidence: [{ name, sha256: digest(original) }], ...overrides
  }));
  const upload = (file, buffer) => call(staff, record + '/evidence?name=' + encodeURIComponent(file), 'POST', {}, buffer);
  await assert.rejects(upload('runtime.json', Buffer.from('{broken json')), { status: 415 });
  await assert.rejects(upload('binary.log', Buffer.from([0xff, 0, 0x41])), { status: 415 });
  await assert.rejects(upload('large.log', Buffer.alloc(2 * 1024 * 1024 + 1, 0x20)), { status: 413 });
  await assert.rejects(upload('record.json', descriptor({ package_sha256: otherHash })), { status: 409 });
  await assert.rejects(upload('record.json', descriptor({ asset_id: 'other' })), { status: 409 });
  await assert.rejects(upload('record.json', descriptor({ firmware: '异于登记的固件' })), { status: 409 });
  await upload('record.json', descriptor());
  await assert.rejects(upload('second.json', descriptor()), { status: 409 });
  await assert.rejects(call(staff, record + '/submit', 'POST'), { status: 409 });

  const incorrect = (await upload(name, wrong)).body;
  await assert.rejects(call(staff, record + '/submit', 'POST'), { status: 409 });
  assert.deepEqual((await call(staff, dashboard)).body.records[0].unmatchedEvidence, [{ name, sha256: digest(original) }]);
  await call(staff, record + '/evidence/' + incorrect.id, 'DELETE');
  const uploadResult = (await upload(name, original)).body;
  const fileUrl = record + '/evidence/' + uploadResult.id;
  const options = { confirmed: true, decision: '实际记录和清单均已对照' };
  const preview = await call(staff, fileUrl + '?preview=1');
  assert.equal(preview.body.content, original.toString());
  assert.equal(preview.body.sha256, digest(original));
  assert.equal(preview.body.truncated, false);
  const download = await call(staff, fileUrl);
  assert.match(download.headers['Content-Disposition'], /^attachment/u);
  assert.deepEqual(download.body, original);
  await assert.rejects(call(student, fileUrl + '?preview=1'), { status: 403 });
  await call(staff, record + '/submit', 'POST');
  await assert.rejects(call(staff, fileUrl, 'DELETE'), { status: 409 });
  await call(staff, record + '/approve', 'POST', options);
  assert.equal((await fieldReadiness(db, pkg, fieldEvidenceDir)).approved, true);

  const fileKey = db.prepare('SELECT file_key FROM field_evidence WHERE id=?').get(uploadResult.id).file_key;
  assert.equal(original.length, wrong.length);
  await writeFile(resolve(fieldEvidenceDir, fileKey), wrong);
  assert.equal((await fieldReadiness(db, pkg, fieldEvidenceDir)).approved, false);
  await assert.rejects(call(staff, fileUrl), { status: 409 });
  const reviewed = (await call(staff, dashboard)).body.records[0];
  assert.equal(reviewed.evidence.find(item => item.id === uploadResult.id).integrity, 'mismatch');
  assert.equal(reviewed.evidenceCanApprove, false);
  assert.ok(reviewed.events.some(item => item.note?.includes(incorrect.sha256)));
});

test('failed or interrupted runs can be reviewed and returned without permitting hardware release', async (t) => {
  const { call, db, fieldEvidenceDir } = await fixture(t);
  const dashboard = '/api/admin/field';
  for (const outcome of ['failed', 'aborted']) {
    const { body: { id } } = await call(staff, dashboard, 'POST', makeRecord());
    const record = dashboard + '/' + id;
    const report = Buffer.from('{"stage":"stop","reason":"overshot"}\n');
    await call(staff, record + '/evidence?name=run.jsonl', 'POST', {}, report);
    await call(staff, record + '/evidence?name=manifest.json', 'POST', {}, Buffer.from(JSON.stringify({
      package_sha256: hash, asset_id: 'lab-01', model: 'ROSMan', outcome, evidence: [{ name: 'run.jsonl', sha256: digest(report) }]
    })));
    await call(staff, record + '/submit', 'POST');
    await assert.rejects(call(staff, record + '/approve', 'POST', { confirmed: true, decision: '实测结果不符合判据' }), { status: 409 });
    await call(staff, record + '/reject', 'POST', { decision: '按现场记录重新复测' });
    assert.equal((await fieldReadiness(db, pkg, fieldEvidenceDir)).approved, false);
  }
});

test('raw or incomplete evidence remains reviewable without releasing a device to students', async t => {
  const { call, db, fieldEvidenceDir } = await fixture(t);
  const dashboard = '/api/admin/field';
  const { body: { id } } = await call(staff, dashboard, 'POST', makeRecord());
  const record = dashboard + '/' + id;
  await call(staff, record + '/evidence?name=observation.png', 'POST', {}, samplePng);
  await call(staff, record + '/submit', 'POST');
  const confirmation = { confirmed: true, decision: '已检查上传的原件' };
  await assert.rejects(call(staff, record + '/approve', 'POST', confirmation), { status: 409 });
  let review = (await call(staff, dashboard)).body.records[0];
  assert.equal(review.evidenceReady, true);
  assert.equal(review.evidenceCanApprove, false);
  assert.match(review.evidenceApprovalIssue, /实测清单/u);
  db.prepare("UPDATE field_releases SET status='approved',reviewer_id=?,reviewed_at=? WHERE id=?")
    .run(staff.id, new Date().toISOString(), id);
  assert.equal((await fieldReadiness(db, pkg, fieldEvidenceDir)).approved, false);
  review = (await call(staff, dashboard)).body.records[0];
  assert.equal(review.status, 'approved');
  assert.equal(review.evidence[0].name, 'observation.png');
  assert.equal(review.evidenceManifestComplete, false);
  const coverage = (await call(staff, dashboard)).body.coverage.find(item => item.recordId === id);
  assert.equal(coverage.state, 'evidence_issue');
  await call(staff, record + '/revoke', 'POST', { decision: '保留原件，使用完整清单复测' });

  const retryId = (await call(staff, dashboard, 'POST', makeRecord())).body.id;
  const retry = dashboard + '/' + retryId;
  await call(staff, retry + '/evidence?name=first.png', 'POST', {}, samplePng);
  await addManifest(call, retry);
  await call(staff, retry + '/evidence?name=unlisted.log', 'POST', {}, Buffer.from('额外的现场记录待核对'));
  const draft = (await call(staff, dashboard)).body.records[0];
  assert.equal(draft.evidenceReady, true);
  assert.equal(draft.evidenceCanApprove, false);
  assert.deepEqual(draft.unlistedEvidence, ['unlisted.log']);
  await call(staff, retry + '/submit', 'POST');
  await assert.rejects(call(staff, retry + '/approve', 'POST', confirmation), { status: 409 });
  assert.equal((await call(student, '/api/field')).body.packages[0].approved, false);
});

test('retest batch preserves planned versions and links reviewed failures and approvals to exact assets', async t => {
  const { db, fieldEvidenceDir, call, devices } = await fixture(t);
  const field = '/api/admin/field';
  const batches = field + '/batches';
  const post = (member, path, body) => call(member, path, 'POST', body);
  const getBatch = async (member, id) => (await call(member, batches)).body.batches.find(item => item.id === id);
  const items = ['lab-01','lab-02'].map(assetId => ({ lessonId: lesson.id, packageSha256: hash, assetId }));
  const plan = { title: '两台设备分批复测', scheduledOn: makeRecord().occurredOn, station: '台架 1', notes: '先核对环境',
    assigneeId: staff.id, items };
  await assert.rejects(call(student, batches), { status: 403 });
  await assert.rejects(post(staff, batches, null), { status: 400 });
  await assert.rejects(post(staff, batches, { ...plan, assigneeId: reviewer.id }), { status: 403 });
  await assert.rejects(post(admin, batches, { ...plan, assigneeId: student.id }), { status: 409 });
  await assert.rejects(post(admin, batches, { ...plan, items: [items[0], items[0]] }), { status: 400 });
  await assert.rejects(post(admin, batches, { ...plan, items: [{ ...items[0], packageSha256: otherHash }] }), { status: 409 });
  await assert.rejects(post(admin, batches, { ...plan, items: [{ ...items[0], assetId: 'wrong-model' }] }), { status: 409 });

  devices[0].status = 'maintenance';
  const created = await post(admin, batches, plan);
  assert.equal(created.status, 201);
  let batch = created.body.batch;
  const route = batches + '/' + batch.id;
  assert.equal(batch.assigneeName, staff.name);
  assert.equal(batch.revision, 1);
  assert.equal((await getBatch(reviewer, batch.id)).canManage, false);
  assert.deepEqual((await call(admin, batches)).body.assignees.map(x => x.id).sort(), [admin.id, staff.id, reviewer.id].sort());
  await assert.rejects(post(reviewer, route + '/start', { revision: 1 }), { status: 403 });
  await assert.rejects(post(staff, route + '/edit', { ...plan, revision: 1, assigneeId: reviewer.id }), { status: 403 });
  const revised = { ...plan, title: '修订现场复测批次', notes: '改期核对' };
  batch = (await post(staff, route + '/edit', { ...revised, revision: 1 })).body.batch;
  assert.equal(batch.revision, 2);
  assert.deepEqual(batch.events.map(event => [event.action, event.snapshot?.title]), [['edited',revised.title],['created',plan.title]]);
  await assert.rejects(post(staff, route + '/start', { revision: 1 }), { status: 409 });
  await assert.rejects(post(staff, route + '/start', { revision: 2 }), { status: 409 });
  await assert.rejects(post(staff, field, { ...makeRecord(), batchItemId: batch.items[0].id }), { status: 409 });
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM field_releases').get().count, 0);
  devices[0].status = 'available';
  batch = (await post(staff, route + '/start', { revision: 2, reason: '到场确认' })).body.batch;
  assert.equal(batch.status, 'active');
  await assert.rejects(post(staff, route + '/complete', { revision: batch.revision }), { status: 409 });
  await assert.rejects(post(staff, field, { ...makeRecord(), assetId: 'lab-02', batchItemId: batch.items[0].id }), { status: 409 });
  await assert.rejects(post(reviewer, field, { ...makeRecord(), batchItemId: batch.items[0].id }), { status: 403 });

  const item = batch.items[0];
  devices[0].status = 'maintenance';
  const attachments = await Promise.allSettled(Array.from({ length: 2 }, () => post(staff, field, { ...makeRecord(), batchItemId: item.id })));
  assert.equal(attachments.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(attachments.find(result => result.status === 'rejected').reason.status, 409);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM field_releases').get().count, 1);
  const failed = attachments.find(result => result.status === 'fulfilled').value.body.id;
  const failedPath = field + '/' + failed;
  const report = Buffer.from('Failed stop check from an isolated fixture.');
  await call(staff, failedPath + '/evidence?name=failed.log', 'POST', {}, report);
  await call(staff, failedPath + '/evidence?name=manifest.json', 'POST', {}, Buffer.from(JSON.stringify({
    package_sha256: hash, asset_id: 'lab-01', model: 'ROSMan', outcome: 'failed', evidence: [{ name: 'failed.log', sha256: digest(report) }]
  })));
  await post(staff, failedPath + '/submit', {});
  batch = await getBatch(staff, batch.id);
  assert.equal(batch.items[0].status, 'pending');
  await assert.rejects(post(staff, route + '/complete', { revision: batch.revision }), { status: 409 });
  await assert.rejects(post(reviewer, failedPath + '/approve', { confirmed: true, decision: '不应批准失败' }), { status: 409 });
  await post(reviewer, failedPath + '/reject', { decision: '保留失败原件并记录新的复测条件' });
  assert.equal((await fieldReadiness(db, pkg, fieldEvidenceDir)).approved, false);

  const passed = (await post(staff, field, { ...makeRecord(), assetId: 'lab-02', batchItemId: batch.items[1].id })).body.id;
  const passedPath = field + '/' + passed;
  await call(staff, passedPath + '/evidence?name=passed.png', 'POST', {}, samplePng);
  await addManifest(call, passedPath);
  await post(staff, passedPath + '/submit', {});
  await post(reviewer, passedPath + '/approve', { confirmed: true, decision: '同设备和版本验证通过' });
  const dashboard = (await call(staff, field)).body;
  batch = dashboard.batches.find(entry => entry.id === batch.id);
  const linked = dashboard.records.find(row => row.id === failed);
  assert.deepEqual(linked.batch, { batchId: batch.id, itemId: item.id, title: revised.title });
  assert.equal(linked.evidenceOutcome, 'failed');
  assert.deepEqual(batch.items.map(row => [row.status,row.latestAttempt.id,row.attemptCount]), [['rejected',failed,1],['approved',passed,1]]);
  const retry = (await post(staff, field, { ...makeRecord(), batchItemId: item.id })).body.id;
  batch = await getBatch(staff, batch.id);
  assert.deepEqual([batch.items[0].latestAttempt.id, batch.items[0].status, batch.items[0].attemptCount], [retry,'draft',2]);
  await assert.rejects(post(staff, route + '/complete', { revision: batch.revision }), { status: 409 });
  const retryPath = field + '/' + retry;
  await call(staff, retryPath + '/evidence?name=retry.log', 'POST', {}, Buffer.from('Second fixture observation.'));
  await post(staff, retryPath + '/submit', {});
  await post(reviewer, retryPath + '/reject', { decision: '保留复测原件，待更换设备后重新安排' });
  batch = await getBatch(staff, batch.id);
  assert.equal(batch.items[0].latestAttempt.id, retry);
  assert.equal(batch.items[0].status, 'rejected');
  const done = (await post(staff, route + '/complete', { revision: batch.revision, reason: '完成逐台审核' })).body.batch;
  assert.equal(done.status, 'completed');
  assert.equal(done.events[0].reason, '完成逐台审核');
  assert.deepEqual((await fieldReadiness(db, pkg, fieldEvidenceDir)).records.map(row => row.id), [passed]);
  await assert.rejects(post(staff, field, { ...makeRecord(), batchItemId: item.id }), { status: 409 });
});

test('batch completion rechecks each approved original and rejects a concurrent review change', async t => {
  const { db, fieldEvidenceDir, call, ctx } = await fixture(t);
  const field = '/api/admin/field';
  const batches = field + '/batches';
  const post = (member, path, body) => call(member, path, 'POST', body);
  const record = makeRecord();
  const assets = ['lab-01', 'lab-02'];
  const items = assets.map(assetId => ({ lessonId: lesson.id, packageSha256: pkg.sha256, assetId }));
  const { batch } = (await post(staff, batches, { title:'双工位复核', scheduledOn:record.occurredOn, station:record.station, items })).body;
  const route = batches + '/' + batch.id;
  const active = (await post(staff, route + '/start', { revision:batch.revision })).body.batch;
  const source = Buffer.from('Fixture passed observation A.');
  const changed = Buffer.from('Fixture passed observation B.');
  const releases = [];
  for (const item of active.items) {
    const { id } = (await post(staff, field, { ...record, assetId:item.assetId, batchItemId:item.id })).body;
    const path = field + '/' + id;
    const original = await call(staff, path + '/evidence?name=run.log', 'POST', {}, source);
    await addManifest(call, path);
    await post(staff, path + '/submit', {});
    await post(reviewer, path + '/approve', { confirmed:true, decision:'准确材料对应同 ZIP 和设备的测试判据' });
    const stored = db.prepare('SELECT file_key FROM field_evidence WHERE id=?').get(original.body.id);
    releases.push({ id, file:resolve(fieldEvidenceDir, stored.file_key) });
  }
  const current = () => call(staff, batches).then(result => result.body.batches[0]);
  const before = await current();
  const close = { revision:before.revision, reason:'现场审核均已登记' };
  const complete = route + '/complete';
  assert.deepEqual(new Set((await fieldReadiness(db, pkg, fieldEvidenceDir)).records.map(row => row.assetId)), new Set(assets));

  const duringWrite = ctx(staff, complete, { method:'POST', body:close });
  duringWrite.transaction = (write) => {
    for (const release of releases) writeFileSync(release.file, changed);
    return atomic(db, write);
  };
  const mentionsBothAssets = error => error.status === 409 && /lab-01.*lab-02.*摘要核验/.test(error.message);
  await assert.rejects(handleField(duringWrite), mentionsBothAssets);
  await assert.rejects(post(staff, complete, close), mentionsBothAssets);
  assert.equal((await fieldReadiness(db, pkg, fieldEvidenceDir)).approved, false);
  assert.deepEqual((await current()).items.map(item => item.status), ['approved', 'approved']);
  assert.equal((await current()).revision, close.revision);

  await writeFile(releases[0].file, source);
  const competingReview = ctx(staff, complete, { method:'POST', body:close });
  competingReview.transaction = (write) => {
    const otherDb = new DatabaseSync(resolve(fieldEvidenceDir, '..', 'lab.sqlite'));
    try {
      atomic(otherDb, () => {
        const at = new Date().toISOString();
        const id = releases[1].id;
        const decision = '保留原审核记录并撤销损坏实测材料的放行';
        otherDb.prepare("UPDATE field_releases SET status='revoked',reviewer_id=?,reviewed_at=?,decision=? WHERE id=?")
          .run(reviewer.id, at, decision, id);
        otherDb.prepare("INSERT INTO field_release_events VALUES(?,?,?,'revoked',?,?)")
          .run('fixture-competing-review', id, reviewer.id, decision, at);
      });
    } finally {
      otherDb.close();
    }
    return atomic(db, write);
  };
  await assert.rejects(handleField(competingReview), error => error.status === 409 && /复测审核状态已更新/.test(error.message));
  assert.equal((await current()).status, 'active');
  const completed = (await post(staff, complete, close)).body.batch;
  assert.equal(completed.status, 'completed');
  assert.deepEqual(completed.items.map(item => item.status), ['approved','revoked']);
  assert.deepEqual((await fieldReadiness(db, pkg, fieldEvidenceDir)).records.map(row => row.id), [releases[0].id]);
});

test('an active retest handoff keeps exact items and freezes the reviewed results recorded at closure', async t => {
  const { db, call } = await fixture(t);
  const field = '/api/admin/field';
  const batches = field + '/batches';
  const post = (member, path, body) => call(member, path, 'POST', body);
  const { batch } = (await post(admin, batches, { title: '复测交接班', scheduledOn: makeRecord().occurredOn, station: '原工位',
    assigneeId: staff.id, items: [{ lessonId: lesson.id, packageSha256: hash, assetId: 'lab-01' }] })).body;
  const route = batches + '/' + batch.id;
  const handoff = route + '/handoff';
  const list = member => call(member, batches).then(result => result.body.batches[0]);
  await assert.rejects(post(admin, handoff, { revision: batch.revision, station: '另一个工位', reason: '更换工位' }), { status: 409 });
  const active = (await post(staff, route + '/start', { revision: batch.revision })).body.batch;
  const { id } = (await post(staff, field, { ...makeRecord(), station: '原工位', batchItemId: active.items[0].id })).body;
  const release = field + '/' + id;
  const current = await list(admin);
  const revision = current.revision;
  await assert.rejects(post(staff, handoff, { revision, station: '原工位', reason: '没有变化' }), { status: 400 });
  await assert.rejects(post(admin, handoff, { revision, station: '新工位' }), { status: 400 });
  await assert.rejects(post(staff, handoff, { revision, assigneeId: reviewer.id, reason: '老师轮换' }), { status: 403 });
  await assert.rejects(post(reviewer, handoff, { revision, station: '尚未获权', reason: '老师轮换' }), { status: 403 });
  await assert.rejects(post(admin, handoff, { revision, assigneeId: student.id, reason: '学生不可接班' }), { status: 409 });

  const payload = { revision, station: '新工位', assigneeId: reviewer.id, reason: '跨工位交接原件和剩余任务', items: [] };
  const concurrent = await Promise.allSettled([post(admin, handoff, payload), post(admin, handoff, payload)]);
  const saved = concurrent.find(result => result.status === 'fulfilled');
  const duplicate = concurrent.find(result => result.status === 'rejected');
  assert.ok(saved && duplicate);
  assert.equal(duplicate.reason.status, 409);
  const after = saved.value.body.batch;
  assert.equal(after.status, 'active');
  assert.equal(after.revision, revision + 1);
  assert.equal(after.assigneeName, reviewer.name);
  assert.equal(after.station, '新工位');
  assert.deepEqual(after.items, current.items);
  assert.equal(after.events[0].reason, payload.reason);
  assert.deepEqual(after.events[0].snapshot, { kind: 'handoff', from: { station: '原工位', assigneeId: staff.id, assigneeName: staff.name },
    to: { station: '新工位', assigneeId: reviewer.id, assigneeName: reviewer.name } });
  assert.equal((await list(staff)).canManage, false);
  assert.equal((await list(reviewer)).canManage, true);
  const moved = (await post(reviewer, handoff, { revision: after.revision, station: '预检工位', reason: '场地安排调整' })).body.batch;
  assert.equal(moved.assigneeName, reviewer.name);
  assert.equal(moved.station, '预检工位');
  assert.deepEqual(moved.items, current.items);

  assert.equal(db.prepare('SELECT station FROM field_releases WHERE id=?').get(id).station, '原工位');
  await call(reviewer, release + '/evidence?name=sample.png', 'POST', {}, samplePng);
  await addManifest(call, release);
  await post(reviewer, release + '/submit', {});
  await post(admin, release + '/approve', { confirmed: true, decision: '关闭前的已通过复核' });
  const complete = (await post(reviewer, route + '/complete', { revision: moved.revision })).body.batch;
  const frozen = complete.events[0].snapshot;
  assert.equal(frozen.station, '预检工位');
  assert.deepEqual(frozen.items.map(item => [item.itemId, item.releaseId, item.status, item.packageSha256, item.reviewerName, item.decision]),
    [[active.items[0].id, id, 'approved', hash, admin.name, '关闭前的已通过复核']]);
  await post(admin, release + '/revoke', { decision: '结批之后单独撤销放行' });
  db.prepare('UPDATE users SET name=? WHERE id=?').run('教师新显示名', reviewer.id);
  const historical = await list(admin);
  assert.equal(historical.items[0].status, 'revoked');
  assert.equal(historical.assigneeName, '教师新显示名');
  assert.deepEqual(historical.events[0].snapshot, frozen);
  assert.equal(historical.events[1].snapshot.to.assigneeName, reviewer.name);
  await assert.rejects(post(admin, handoff, { revision: historical.revision, station: '另工位', reason: '已结批' }), { status: 409 });
});

test('a follow-up batch links a terminal plan while keeping original releases and exact replacement scope separate', async t => {
  const { call } = await fixture(t);
  const field = '/api/admin/field';
  const batches = field + '/batches';
  const post = (member, path, body) => call(member, path, 'POST', body);
  const item = { lessonId: lesson.id, packageSha256: hash, assetId: 'lab-01' };
  const plan = { title: '首次验证', scheduledOn: makeRecord().occurredOn, station: '旧工位', items: [item] };
  const { batch } = (await post(staff, batches, plan)).body;
  const previous = batches + '/' + batch.id;
  const successor = { title: '调整版本再复测', scheduledOn: plan.scheduledOn, station: '新工位', items: [
    { ...item, packageSha256: candidate.sha256, assetId: 'lab-02' }
  ], sourceBatchId: batch.id };
  await assert.rejects(post(student, batches, { ...successor, sourceRevision: 1 }), { status: 403 });
  await assert.rejects(post(reviewer, batches, { ...successor, sourceRevision: 1 }), { status: 409 });
  const active = (await post(staff, previous + '/start', { revision: batch.revision })).body.batch;
  const { id } = (await post(staff, field, { ...makeRecord(), batchItemId: active.items[0].id })).body;
  const original = field + '/' + id;
  await call(staff, original + '/evidence?name=run.png', 'POST', {}, samplePng);
  await post(staff, original + '/submit', {});
  await post(reviewer, original + '/reject', { decision: '需要更换工位与候选包重新测量' });
  const beforeCancel = (await call(staff, batches)).body.batches[0];
  const cancelled = (await post(staff, previous + '/cancel', { revision: beforeCancel.revision, reason: '设备需更换' })).body.batch;
  assert.deepEqual(cancelled.followups, []);
  await assert.rejects(post(reviewer, batches, { ...successor, sourceRevision: beforeCancel.revision }), { status: 409 });
  const result = await post(reviewer, batches, { ...successor, sourceRevision: cancelled.revision });
  assert.equal(result.status, 201);
  const next = result.body.batch;
  assert.equal(next.assigneeId, reviewer.id);
  assert.equal(next.status, 'planned');
  assert.notEqual(next.items[0].id, cancelled.items[0].id);
  assert.equal(next.items[0].latestAttempt, null);
  assert.equal(next.items[0].packageSha256, candidate.sha256);
  assert.equal(next.items[0].assetId, 'lab-02');
  assert.deepEqual(next.origin, { id: cancelled.id, title: cancelled.title, revision: cancelled.revision });
  assert.deepEqual(next.events[0].snapshot.origin.items, [{ ...item, model: 'ROSMan', status: 'rejected', releaseId: id }]);
  const { batches: entries } = (await call(staff, batches)).body;
  const preserved = entries.find(entry => entry.id === batch.id);
  assert.deepEqual(preserved.items, cancelled.items);
  assert.deepEqual(preserved.events, cancelled.events);
  assert.deepEqual(preserved.followups, [{ id: next.id, title: next.title, scheduledOn: next.scheduledOn, status: 'planned' }]);
  const nextPath = batches + '/' + next.id;
  await assert.rejects(post(reviewer, nextPath + '/edit', { ...successor, revision: next.revision, sourceRevision: cancelled.revision }), { status: 409 });
  const edited = (await post(reviewer, nextPath + '/edit', { ...plan, revision: next.revision })).body.batch;
  assert.deepEqual(edited.origin, next.origin);
  assert.deepEqual(edited.events.find(event => event.action === 'created').snapshot.origin, next.events[0].snapshot.origin);
});

test('locked field evidence can be restored by exact digest with an independent audit and filesystem rollback', async t => {
  const { db, call, fieldEvidenceDir } = await fixture(t);
  const base = '/api/admin/field';
  const { body: { id } } = await call(staff, base, 'POST', makeRecord());
  const path = base + '/' + id;
  const source = Buffer.from('Evidence backup test.');
  const changed = Buffer.from('Evidence backup lost.');
  assert.equal(changed.length, source.length);
  const { body: file } = await call(staff, path + '/evidence?name=run.log', 'POST', {}, source);
  const resource = path + '/evidence/' + file.id;
  const restore = resource + '/restore';
  await assert.rejects(call(staff, restore, 'POST', {}, source), { status: 409 });
  await addManifest(call, path);
  await call(staff, path + '/submit', 'POST');
  await call(reviewer, path + '/approve', 'POST', { confirmed: true, decision: '原始审核结论' });
  const history = () => db.prepare('SELECT status,reviewed_at,reviewer_id,decision FROM field_releases WHERE id=?').get(id);
  const originalReview = history();
  const stored = db.prepare('SELECT * FROM field_evidence WHERE id=?').get(file.id);
  const fileLocation = resolve(fieldEvidenceDir, stored.file_key);
  await writeFile(fileLocation, changed);
  assert.equal((await fieldReadiness(db, pkg, fieldEvidenceDir)).approved, false);
  await assert.rejects(call(student, restore, 'POST', {}, source), { status: 403 });
  await assert.rejects(call(staff, restore, 'POST', {}, changed), { status: 409 });
  await assert.rejects(call(staff, restore, 'POST', {}, Buffer.concat([source, source])), { status: 413 });
  assert.deepEqual(await readFile(fileLocation), changed);
  db.exec(`CREATE TRIGGER reject_restore BEFORE INSERT ON field_evidence_restorations BEGIN SELECT RAISE(ABORT,'fixture audit write rejected'); END;`);
  await assert.rejects(call(staff, restore, 'POST', {}, source), /fixture audit write rejected/);
  assert.deepEqual(await readFile(fileLocation), changed);
  assert.deepEqual((await readdir(fieldEvidenceDir)).filter(name => /\.(restoring|displaced)$/.test(name)), []);
  db.exec('DROP TRIGGER reject_restore');

  const accepted = (await call(staff, restore, 'POST', {}, source)).body;
  assert.deepEqual(accepted, { id: file.id, releaseId: id, integrity: 'verified', restored: true });
  assert.deepEqual((await call(reviewer, resource)).body, source);
  assert.equal((await fieldReadiness(db, pkg, fieldEvidenceDir)).approved, true);
  assert.equal((await call(staff, restore, 'POST', {}, source)).body.restored, false);
  await rm(fileLocation);
  assert.equal((await fieldReadiness(db, pkg, fieldEvidenceDir)).approved, false);
  assert.equal((await call(reviewer, restore, 'POST', {}, source)).body.restored, true);
  const record = (await call(staff, base)).body.records.find(item => item.id === id);
  assert.deepEqual(record.evidence.find(item => item.id === file.id).restorations.map(item => [item.actorName, item.previousState]),
    [[reviewer.name, 'missing'], [staff.name, 'mismatch']]);
  assert.deepEqual(history(), originalReview);
  assert.deepEqual(db.prepare('SELECT * FROM field_evidence WHERE id=?').get(file.id), stored);
  assert.equal((await fieldReadiness(db, pkg, fieldEvidenceDir)).approved, true);
  await call(reviewer, path + '/revoke', 'POST', { decision: '此版本后续撤销' });
  await rm(fileLocation);
  assert.equal((await call(reviewer, restore, 'POST', {}, source)).body.restored, true);
  assert.equal((await fieldReadiness(db, pkg, fieldEvidenceDir)).approved, false);
});

test('cancelling a batch retains its evidence and requires a written reason', async t => {
  const { call } = await fixture(t);
  const field = '/api/admin/field';
  const batches = field + '/batches';
  const create = await call(staff, batches, 'POST', { title: '临时调试复测', scheduledOn: makeRecord().occurredOn, station: '台架 1',
    items: [{ lessonId: lesson.id, packageSha256: hash, assetId: 'lab-01' }] });
  const { id, revision } = create.body.batch;
  const start = await call(staff, batches + '/' + id + '/start', 'POST', { revision });
  const item = start.body.batch.items[0];
  const release = (await call(staff, field, 'POST', { ...makeRecord(), batchItemId: item.id })).body.id;
  await call(staff, field + '/' + release + '/evidence?name=evidence.png', 'POST', {}, samplePng);
  const batch = (await call(staff, batches)).body.batches[0];
  await assert.rejects(call(staff, batches + '/' + id + '/cancel', 'POST', { revision: batch.revision }), { status: 400 });
  const closed = await call(staff, batches + '/' + id + '/cancel', 'POST', { revision: batch.revision, reason: '场地临时关闭' });
  assert.equal(closed.body.batch.status, 'cancelled');
  assert.equal(closed.body.batch.events[0].reason, '场地临时关闭');
  assert.equal(closed.body.batch.items[0].latestAttempt.id, release);
  assert.equal((await call(staff, field)).body.records.find(row => row.id === release).evidence.length, 1);
  await assert.rejects(call(staff, field, 'POST', { ...makeRecord(), batchItemId: item.id }), { status: 409 });
});
