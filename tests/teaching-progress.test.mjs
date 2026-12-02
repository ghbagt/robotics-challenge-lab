import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { handleCommunity, initCommunity } from '../server/community.mjs';
import { initField, linkFieldSubmission } from '../server/field.mjs';
import { fail } from '../server/http.mjs';
import { openDatabase } from '../server/storage.mjs';

const endpoint = '/api/admin/teaching-progress';
const field = 'hardware-video';
const catalog = {
  tracks: [
    { id: 'basics', title: '通用', requiredLessons: ['safety', 'linux'] },
    { id: 'humanoid', title: '人形', models: ['ROSMan'], teamEligible: true,
      requiredLessons: ['linux', 'motions', field], lessons: ['optional', 'unpublished', 'motions', field] },
    { id: 'sixleg', title: '六足', models: ['SpiderPi'], requiredLessons: ['safety', field] },
  ],
  lessons: ['safety', 'linux', 'motions', 'optional', 'unpublished', field].map(id => ({
    id, title: id, kind: id === field ? 'video' : 'auto', published: id !== 'unpublished',
  })),
};

async function fixture(t) {
  const root = resolve('.runtime');
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(join(root, 'teaching-progress-'));
  const db = openDatabase(directory);
  t.after(async () => {
    db.close();
    await rm(directory, { recursive: true, force: true });
  });
  initField(db);
  initCommunity(db);
  const now = new Date().toISOString();
  const user = db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?)');
  for (const [id, name, sid, role, verified] of [
    ['admin', '管理员', 'worker-1', 'admin', true], ['teacher', '教师', 'worker-2', 'teacher', true],
    ['pass', '学员甲', '00011', 'student', true], ['pending', '学员乙', '00012', 'student', true],
    ['new', '学员丙', '00013', 'student', true], ['wrong', '学员丁', '00014', 'student', true],
    ['returned', '学员戊', '00015', 'student', true], ['shared', '共有关卡学生', '00016', 'student', true],
    ['unverified', '未核验学生', '00017', 'student', false],
  ]) user.run(id, id + '@private.example.test', name, sid, '隐藏学院', role, verified ? now : '', now);
  const team = db.prepare('INSERT INTO community_teams VALUES(?,?,?,?,?,?,?,?)');
  team.run('primary', 'humanoid', 'pass', '人形训练队', '隐藏团队说明', 4, 'open', now);
  team.run('other', 'sixleg', 'new', '六足训练队', '隐藏团队说明', 4, 'closed', now);
  const member = db.prepare('INSERT INTO community_members VALUES(?,?,?)');
  for (const id of ['pass', 'pending', 'new', 'unverified', 'teacher']) member.run('primary', id, now);
  member.run('other', 'new', now);
  db.prepare('INSERT INTO learning_routes VALUES(?,?,?,?)').run('wrong', 'humanoid', 'linux', now);
  const progress = db.prepare('INSERT INTO progress VALUES(?,?,?,?,?)');
  for (const [id, lesson, status] of [
    ['pass', 'safety', 'passed'], ['pass', 'linux', 'passed'], ['pass', 'motions', 'started'],
    ['pass', field, 'passed'], ['pending', field, 'pending'], ['wrong', field, 'passed'], ['returned', 'optional', 'passed'],
    ['returned', field, 'rejected'], ['shared', 'safety', 'passed'], ['unverified', 'safety', 'passed'],
  ]) progress.run(id, lesson, status, 0, now);

  const sha = 'b'.repeat(64);
  const booking = db.prepare('INSERT INTO bookings (id,user_id,device_id,start,end,status) VALUES(?,?,?,?,?,?)');
  const release = db.prepare(`INSERT INTO field_releases
    (id,package_sha,lesson_id,asset_id,model,firmware,system_version,ros_version,station,conditions,criteria,occurred_on,created_by,created_at,status)
    VALUES(?,?,?,?,?,'固件','系统','ROS','工位','条件','判据',?,'admin',?,'approved')`);
  const submission = db.prepare("INSERT INTO submissions (id,user_id,lesson_id,kind,status,feedback,created_at) VALUES(?,?,?,'video',?,?,?)");
  for (const [id, model, status] of [
    ['pass', 'ROS Man', 'passed'], ['pending', 'ROSMan', 'pending'], ['wrong', 'SpiderPi', 'passed'], ['returned', 'ROSMan', 'rejected'],
  ]) {
    const assetId = 'hidden-asset-' + id;
    booking.run(id, id, assetId, now, now, 'completed');
    release.run(id, sha, field, assetId, model, now.slice(0, 10), now);
    submission.run(id, id, field, status, '隐藏审核反馈', now);
    linkFieldSubmission(db, id, { bookingId: id, releaseId: id, packageSha256: sha, assetId, model, checkedInAt: now, checkedOutAt: now });
  }

  async function read(query = '', role = 'teacher', path = endpoint) {
    const url = new URL(path + query, 'http://localhost');
    let result;
    const account = () => {
      if (!role) fail(401, '请先登录');
      return { id: role, role };
    };
    const handled = await handleCommunity({
      db, catalog, url, path: url.pathname, method: 'GET', fail, settings: {},
      needTeacher() {
        const user = account();
        if (!['teacher', 'admin'].includes(user.role)) fail(403, '需要教师或管理员权限');
        return user;
      },
      needAdmin() {
        const user = account();
        if (user.role !== 'admin') fail(403, '需要管理员权限');
        return user;
      },
      json(value) { result = value; },
    });
    assert.equal(handled, true);
    return result;
  }
  return { db, now, read };
}

test('teachers see five states for verified route participants with exact model evidence', async t => {
  const { db, read } = await fixture(t);
  const changes = db.prepare('SELECT total_changes() AS count').get().count;
  const where = '?track=humanoid&lesson=' + field;
  const result = await read(where);
  assert.equal(result.cohort, 5);
  assert.equal(result.required, 4);
  assert.deepEqual(result.lesson.models, ['ROSMan']);
  assert.deepEqual(result.counts, { 'not-started': 1, started: 1, pending: 1, rejected: 1, passed: 1 });
  assert.deepEqual(result.rows.find(row => row.name === '学员甲'), {
    name: '学员甲', studentId: '00011', teams: [{ title: '人形训练队', status: 'open' }], status: 'passed', passed: 3,
  });
  assert.equal(result.rows.find(row => row.name === '学员丁').passed, 0);
  assert.deepEqual(result, await read(where, 'admin'));
  assert.doesNotMatch(JSON.stringify(result), /@private|隐藏|共有关卡学生|未核验学生|学员教师|六足训练队|hidden-asset|packageSha|balance/);
  const team = await read(where + '&team=primary');
  assert.equal(team.cohort, 3);
  assert.deepEqual(team.counts, { 'not-started': 1, started: 0, pending: 1, rejected: 0, passed: 1 });
  const notStarted = await read(where + '&team=primary&status=not-started');
  assert.deepEqual(notStarted.rows.map(({ name }) => name), ['学员丙']);
  const student = await read(where + '&q=00012');
  assert.equal(student.cohort, 1);
  assert.deepEqual(student.rows.map(({ name, status }) => [name, status]), [['学员乙', 'pending']]);
  const optional = await read('?track=humanoid&lesson=optional&status=passed');
  assert.equal(optional.lesson.required, false);
  assert.equal(optional.required, 4);
  assert.deepEqual(optional.rows.map(({ name, passed }) => [name, passed]), [['学员戊', 0]]);
  assert.equal(optional.lessons.some(lesson => lesson.id === 'unpublished'), false);
  assert.equal(db.prepare('SELECT total_changes() AS count').get().count, changes);
});

test('teaching progress rejects invalid scope and never widens the private admin reports', async t => {
  const { db, now, read } = await fixture(t);
  await assert.rejects(read('', 'student'), { status: 403 });
  await assert.rejects(read('', null), { status: 401 });
  await assert.rejects(read('?section=people', 'teacher', '/api/admin'), { status: 403 });
  await assert.rejects(read('?scope=students', 'teacher', '/api/admin/progress-report'), { status: 403 });
  for (const query of [
    '?track=unknown', '?track=humanoid&lesson=unpublished', '?track=sixleg&lesson=optional', '?track=humanoid&team=other',
    '?track=humanoid&team=unknown', '?status=fake', '?page=0', '?page=2.3',
    '?track=humanoid&track=sixleg', '?q=' + 'a'.repeat(121), '?user=pass',
  ]) await assert.rejects(read(query), { status: 400 });
  const user = db.prepare("INSERT INTO users VALUES(?,?,?,?,?,'student',?,?)");
  const route = db.prepare("INSERT INTO learning_routes VALUES(?,'humanoid','linux',?)");
  for (let index = 1; index <= 20; index++) {
    const id = 'page-' + index;
    user.run(id, id + '@private.example.test', '分页学员 ' + index, 'page-id-' + index, '隐藏学院', now, now);
    route.run(id, now);
  }
  const last = await read('?track=humanoid&status=not-started&page=99');
  assert.equal(last.total, 24);
  assert.equal(last.page, 2);
  assert.equal(last.pages, 2);
  assert.equal(last.rows.length, 4);
});
