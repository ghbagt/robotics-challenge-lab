import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { chinaDay } from '../server/booking-hours.mjs';
import { handleCommunity, initCommunity } from '../server/community.mjs';
import { initField, linkFieldSubmission } from '../server/field.mjs';
import { fail } from '../server/http.mjs';
import { openDatabase } from '../server/storage.mjs';

const endpoint = '/api/admin/progress-report';
const hardware = 'hardware-video';
const tracks = [
  { id: 'rosman', title: 'ROSMan 路线', teamEligible: true, models: ['ROSMan'],
    lessons: [hardware, 'theory'], requiredLessons: [hardware, 'theory'], prerequisites: ['safety'] },
  { id: 'spider', title: 'SpiderPi 路线', teamEligible: true, models: ['SpiderPi'],
    lessons: [hardware], requiredLessons: [hardware] }
];
const lessons = [hardware, 'safety', 'theory', 'practice', 'setup'].map(id => ({ id, title: id }));

async function fixture(t) {
  const runtime = resolve('.runtime');
  await mkdir(runtime, { recursive: true });
  const directory = await mkdtemp(runtime + sep + 'progress-report-');
  const db = openDatabase(directory);
  t.after(async () => {
    db.close();
    assert.ok(directory.startsWith(runtime + sep));
    await rm(directory, { recursive: true, force: true });
  });
  initField(db);
  initCommunity(db);
  const when = new Date(Date.now() - 180_000).toISOString();
  const secondsAt = value => new Date(Date.parse(when) + value * 1000).toISOString();
  const user = db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?)');
  user.run('admin', 'private-admin@example.test', '管理人员', 'admin-id', '工作人员', 'admin', when, when);
  user.run('teacher', 'private-teacher@example.test', '教师', 'staff-id', '工作人员', 'teacher', when, when);
  user.run('first', 'private-first@example.test', '=SUM(1,2)', '000501', '动力与机械学院', 'student', when, when);
  user.run('second', 'private-second@example.test', '学员乙', '000502', '机械学院', 'student', when, when);
  user.run('unverified', 'private-unverified@example.test', '待核验学员', '000503', '机械学院', 'student', '', when);

  const progress = db.prepare('INSERT INTO progress (user_id,lesson_id,status,seconds,updated_at) VALUES(?,?,?,?,?)');
  for (const row of [
    ['first', 'safety', 'passed', 40], ['first', hardware, 'passed', 60], ['first', 'theory', 'passed', 180],
    ['first', 'practice', 'pending', 5], ['first', 'setup', 'started', 15],
    ['second', 'safety', 'passed', 10], ['second', hardware, 'passed', 20], ['second', 'theory', 'passed', 70],
    ['unverified', 'setup', 'passed', 10], ['teacher', 'setup', 'passed', 20]
  ]) progress.run(...row, when);

  const booking = db.prepare(`
    INSERT INTO bookings (id,user_id,device_id,start,end,status,checkin_at,checkout_at,checkin_lat,checkin_lon)
    VALUES(?,?,?,?,?,?,?,?,?,?)
  `);
  for (const [id, member, start, end] of [
    ['first-a', 'first', 0, 40], ['first-b', 'first', 20, 60], ['first-open', 'first', 90, null], ['second-a', 'second', 5, 60]
  ]) {
    booking.run(id, member, 'asset-' + id, secondsAt(start), secondsAt(end ?? 100),
      end === null ? 'checked_in' : 'completed', secondsAt(start), end === null ? null : secondsAt(end), 12.34567, 98.76543);
  }

  const team = db.prepare('INSERT INTO community_teams VALUES(?,?,?,?,?,?,?,?)');
  team.run('main', 'rosman', 'first', '  @TEAM("x")', '内部参赛说明', 4, 'open', secondsAt(1));
  team.run('other', 'spider', 'first', '支线', '内部参赛说明', 4, 'closed', when);
  const member = db.prepare('INSERT INTO community_members VALUES(?,?,?)');
  member.run('main', 'first', when);
  member.run('main', 'second', when);
  member.run('other', 'first', when);

  const releases = db.prepare(`
    INSERT INTO field_releases (id,package_sha,lesson_id,asset_id,model,firmware,system_version,ros_version,
      station,conditions,criteria,occurred_on,created_by,created_at,status)
    VALUES(?,?,?,?,?,'固件','系统','ROS','工位','条件','判据',?,'admin',?,'approved')
  `);
  const submissions = db.prepare("INSERT INTO submissions (id,user_id,lesson_id,kind,status,created_at) VALUES(?,?,'hardware-video','video',?,?)");
  const sha = 'a'.repeat(64);
  for (const [id, bookingId, userId, model, status] of [
    ['alternative', 'first-a', 'first', 'SpiderPi', 'passed'], ['main-review', 'first-b', 'first', 'ROSMan', 'pending'],
    ['main-complete', 'second-a', 'second', 'ROSMan', 'passed']
  ]) {
    const assetId = 'asset-' + bookingId;
    releases.run(id, sha, hardware, assetId, model, when.slice(0, 10), when);
    submissions.run(id, userId, status, when);
    linkFieldSubmission(db, id, { bookingId, releaseId: id, packageSha256: sha, assetId, model, checkedInAt: when, checkedOutAt: when });
  }

  async function get(query, role = 'admin', method = 'GET') {
    const url = new URL(endpoint + query, 'http://localhost');
    const response = {};
    const handled = await handleCommunity({
      db, path: url.pathname, url, method, fail, settings: {}, catalog: { tracks, lessons },
      res: {
        writeHead(status, headers) { Object.assign(response, { status, headers }); },
        end(body) { response.body = body; }
      },
      needAdmin() {
        if (!role) fail(401, '请先登录');
        if (role !== 'admin') fail(403, '需要管理员权限');
        return { role, id: 'admin' };
      }
    });
    assert.equal(handled, true);
    return response;
  }
  return { db, get };
}

test('administrator progress CSV reports verified students, and route-scoped teams with de-overlapped member time', async t => {
  const { db, get } = await fixture(t);
  const changes = db.prepare('SELECT total_changes() AS total').get().total;
  const students = await get('?scope=students');
  const day = chinaDay();
  assert.equal(students.headers['Content-Disposition'], 'attachment; filename="student-progress-' + day + '.csv"');
  assert.equal(students.headers['Content-Length'], Buffer.byteLength(students.body));
  const [studentHeader, ...studentLines] = students.body.trimEnd().split('\r\n');
  assert.equal(studentHeader, '\uFEFF"学生姓名","学号","学院","已开始关卡数","已通过关卡数","待审核关卡数","累计线上学习秒数","已签退次数","累计线下实训秒数（重叠合并）"');
  assert.deepEqual(new Set(studentLines), new Set([
    '"\'=SUM(1,2)","000501","动力与机械学院","5","3","1","300","2","60"',
    '"学员乙","000502","机械学院","3","3","0","100","1","55"'
  ]));

  const teams = await get('?scope=teams');
  assert.equal(teams.headers['Content-Disposition'], 'attachment; filename="team-progress-' + day + '.csv"');
  const [teamHeader, main, secondary] = teams.body.trimEnd().split('\r\n');
  assert.match(teamHeader, /"当前成员全平台累计线上学习秒数","当前成员全平台累计签退次数","当前成员全平台累计线下实训秒数（成员内重叠合并）"/);
  assert.equal(main, '"\'  @TEAM(""x"")","ROSMan 路线","招募中","2","\'=SUM(1,2)、学员乙","3","6","5","1","1","400","3","115"');
  assert.equal(secondary, '"支线","SpiderPi 路线","已关闭招募","1","\'=SUM(1,2)","2","2","2","0","1","300","2","60"');
  const scoped = (await get('?scope=teams&track=spider')).body.trimEnd().split('\r\n');
  assert.deepEqual(scoped, [teamHeader, secondary]);

  for (const report of [students, teams]) {
    assert.equal(report.status, 200);
    assert.equal(report.headers['Content-Type'], 'text/csv; charset=utf-8');
    assert.equal(report.headers['Cache-Control'], 'private, no-store');
    assert.doesNotMatch(report.body, /private-|12\.34567|98\.76543|待核验学员|内部参赛说明/);
  }
  assert.equal(db.prepare('SELECT total_changes() AS total').get().total, changes);
});

test('progress CSV restricts GET and HEAD to administrators and validates scope and exact team track filters', async t => {
  const { get } = await fixture(t);
  for (const role of ['student', 'teacher', null]) {
    await assert.rejects(get('?scope=students', role), { status: role ? 403 : 401 });
    await assert.rejects(get('?scope=teams', role, 'HEAD'), { status: role ? 403 : 401 });
  }
  for (const query of ['', '?scope=official', '?scope=teams&scope=students', '?scope=students&track=rosman',
    '?scope=teams&track=', '?scope=teams&track=unknown', '?scope=teams&track=rosman&track=spider']) {
    await assert.rejects(get(query), { status: 400 });
  }
  const getResponse = await get('?scope=teams');
  const head = await get('?scope=teams', 'admin', 'HEAD');
  assert.deepEqual(head.headers, getResponse.headers);
  assert.equal(head.body, undefined);
});