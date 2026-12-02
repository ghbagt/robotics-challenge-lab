import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { handleCommunity, initCommunity, mergeCatalog } from '../server/community.mjs';
import { initField, linkFieldSubmission } from '../server/field.mjs';
import { fail } from '../server/http.mjs';
import { trainingComplete } from '../server/learning.mjs';
import { openDatabase } from '../server/storage.mjs';

const routes = [
  { id: 'race-a', title: '小派赛道', teamEligible: true, models: ['Mini Pi+'], lessons: ['safety', 'task-a', 'hardware-video'] },
  { id: 'race-b', title: '人形赛道', teamEligible: true, models: ['ROSMan'], lessons: ['safety', 'task-b', 'hardware-video'] },
];
const source = { tracks: routes, lessons: [], mentors: [], notices: [], awards: [], devices: [] };

async function fixture(t, { catalogSource = source, realGate = false } = {}) {
  const parent = resolve('.runtime');
  await mkdir(parent, { recursive: true });
  const root = await realpath(parent);
  const folder = await mkdtemp(join(root, 'community-journey-'));
  const db = openDatabase(folder);
  t.after(async () => {
    db.close();
    assert.equal(dirname(folder), root);
    assert.match(basename(folder), /^community-journey-/);
    await rm(folder, { recursive: true, force: true });
  });
  initCommunity(db);
  initField(db);
  const now = new Date().toISOString();
  const people = Object.fromEntries(['admin', 'captain', 'sailor', 'other', 'shared'].map(id => [id, {
    id, name: id, email: id + '@whu.edu.cn', role: id === 'admin' ? 'admin' : 'student', verifiedAt: now
  }]));
  for (const person of Object.values(people)) db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?,?,?)')
    .run(person.id, person.email, person.name, person.id, '测试学院', person.role, now, now);

  async function request(path, user, body) {
    const url = new URL(path, 'http://localhost');
    let response;
    const catalog = mergeCatalog(db, catalogSource);
    const ctx = {
      db, catalog, settings: {}, url, path: url.pathname, method: body ? 'POST' : 'GET', user,
      body: async () => body, fail, trainingComplete: (userId, trackId) => !realGate || trainingComplete(db, catalog, userId, trackId),
      needUser: () => user || fail(401, '请先登录'), needAdmin: () => user?.role === 'admin' ? user : fail(403, '需管理员权限'),
      json: (data, status = 200) => { response = { data, status }; }
    };
    assert.equal(await handleCommunity(ctx), true);
    return response;
  }

  const registerTeam = (user, title, trackId = 'race-a') => request('/api/community/teams', user, {
    trackId, title, description: '测试组队', capacity: 4
  });
  const teams = async user => (await request('/api/community', user)).data.teams;
  const state = (id, user, action) => request('/api/community/teams/' + id + '/' + action, user, {});
  const overview = async () => (await request('/api/admin?section=overview', people.admin)).data.analytics;
  const progress = (user, lessonId, status = 'passed') => db.prepare('INSERT INTO progress VALUES (?,?,?,?,?)').run(user.id, lessonId, status, 10, now);

  function verifiedHardware(student, model, lessonId = 'hardware-video', suffix = '') {
    const id = student.id + suffix;
    const sha = 'd'.repeat(64);
    const bookingId = 'booking-' + id;
    const releaseId = 'release-' + id;
    const assetId = 'asset-' + id;
    const receipt = 'attempt-' + id;
    db.prepare("INSERT INTO bookings (id,user_id,device_id,start,end,status,checkin_at,checkout_at) VALUES (?,?,?,?,?,'completed',?,?)")
      .run(bookingId, student.id, assetId, now, now, now, now);
    db.prepare(`INSERT INTO field_releases (id,package_sha,lesson_id,asset_id,model,firmware,system_version,ros_version,
      station,conditions,criteria,occurred_on,created_by,created_at,status)
      VALUES (?,?,?,?,?,'固件','系统','ROS','工位','条件','判据',?,?,?,'approved')`)
      .run(releaseId, sha, lessonId, assetId, model, now.slice(0, 10), people.admin.id, now);
    db.prepare("INSERT INTO submissions (id,user_id,lesson_id,kind,status,created_at) VALUES (?,?,?,'video','passed',?)").run(receipt, student.id, lessonId, now);
    linkFieldSubmission(db, receipt, { bookingId, releaseId, packageSha256: sha, assetId, model, checkedInAt: now, checkedOutAt: now });
    return receipt;
  }

  return { db, now, people, request, registerTeam, teams, state, overview, progress, verifiedHardware };
}

test('feedback preserves successive replies, rejects stale changes and scopes the result to the author', async t => {
  const { db, people, request, overview } = await fixture(t);
  const { captain: student, sailor: peer, admin } = people;
  const secondAdmin = { ...people.other, role: 'admin' };
  db.prepare("UPDATE users SET role='admin' WHERE id=?").run(secondAdmin.id);
  const original = { category: '功能问题', details: '课程工作台的图示需要能放大。' };
  const created = await request('/api/community/feedback', student, original);
  assert.equal(created.status, 201);
  const id = created.data.id;
  assert.match(id, /^[0-9a-f-]+$/);
  const ticket = async () => (await request('/api/community', student)).data.feedback.find(item => item.id === id);
  assert.equal((await ticket()).state, 'open');
  assert.equal((await overview()).pending.find(item => item.id === 'feedback').count, 1);
  assert.deepEqual((await request('/api/community', peer)).data.feedback, []);
  assert.deepEqual((await request('/api/community', null)).data.feedback, []);
  const endpoint = '/api/admin/feedback/' + id;
  await assert.rejects(request(endpoint, student, { response: '学生不能代回复', revision: 0 }), { status: 403 });

  const first = { response: '图示放大入口已添加。', revision: '0' };
  const result = (await request(endpoint, admin, first)).data;
  assert.equal(result.revision, 1);
  assert.deepEqual((await request(endpoint, admin, first)).data, result);
  await assert.rejects(request(endpoint, secondAdmin, { response: '尚未添加。', revision: 0 }), { status: 409 });
  assert.equal((await ticket()).response, first.response);
  const correction = { response: '补充说明，图示放大同时支持键盘。', revision: 1 };
  assert.equal((await request(endpoint, secondAdmin, correction)).data.revision, 2);
  const visible = await ticket();
  assert.equal(visible.state, 'closed');
  assert.ok(visible.resolvedAt);
  assert.deepEqual(visible.history.map(row => row.response), [correction.response, first.response]);
  assert.equal(visible.history.some(row => 'operatorName' in row), false);
  const staff = (await request('/api/admin?section=points', admin)).data.feedback.find(item => item.id === id);
  assert.deepEqual(staff.history.map(row => row.operatorName), [secondAdmin.name, admin.name]);
  assert.equal((await overview()).pending.find(item => item.id === 'feedback').count, 0);
});

test('the first edit of a prior feedback reply retains its original text and recorded time', async t => {
  const { db, now, people, request } = await fixture(t);
  const id = 'legacy-feedback-001';
  db.prepare('INSERT INTO community_feedback (id,user_id,category,details,state,response,created_at,resolved_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(id, people.captain.id, '维护建议', '说明补充', 'closed', '早期答复', now, now);
  const student = async () => (await request('/api/community', people.captain)).data.feedback[0];
  assert.deepEqual((await student()).history, [{ revision: 0, response: '早期答复', recordedAt: now, legacy: true }]);
  const endpoint = '/api/admin/feedback/' + id;
  await assert.rejects(request(endpoint, people.admin, { response: '补充后的答复' }), { status: 409 });
  const saved = (await request(endpoint, people.admin, { response: '补充后的答复', revision: 0 })).data;
  assert.equal(saved.revision, 1);
  assert.deepEqual((await student()).history.map(row => [row.revision, row.response, row.legacy]),
    [[1, '补充后的答复', false], [0, '早期答复', true]]);
  assert.equal((await student()).history.at(-1).recordedAt, now);
});

test('recruitment closure preserves the roster and track exclusivity until leave or disband', async (t) => {
  const { db, people, registerTeam, teams, state } = await fixture(t);
  const { captain, sailor, other } = people;
  const first = await registerTeam(captain, '第一队');
  const second = await registerTeam(other, '第二队');
  assert.equal(first.status, 201);
  const id = first.data.id;
  await state(id, sailor, 'join');
  await assert.rejects(state(id, sailor, 'close'), { status: 403 });
  await state(id, captain, 'close');
  assert.deepEqual((await teams(sailor)).find(team => team.id === id)?.members, ['captain', 'sailor']);
  assert.equal((await teams(sailor)).find(team => team.id === id).status, 'closed');
  assert.equal((await teams(other)).some(team => team.id === id), false);
  assert.equal((await teams(null)).some(team => team.id === id), false);
  await assert.rejects(state(id, other, 'join'), { status: 409 });
  await assert.rejects(registerTeam(captain, '重复招募'), { status: 409 });
  await assert.rejects(state(second.data.id, sailor, 'join'), { status: 409 });
  assert.equal((await registerTeam(sailor, '另一赛道训练组', 'race-b')).status, 201);

  await state(id, captain, 'reopen');
  assert.equal((await teams(other)).find(team => team.id === id).status, 'open');
  await state(id, captain, 'close');
  await assert.rejects(state(id, captain, 'leave'), { status: 409 });
  await state(id, sailor, 'leave');
  await state(second.data.id, sailor, 'join');
  assert.equal((await teams(sailor)).some(team => team.id === id), false);

  await state(id, captain, 'disband');
  assert.equal((await teams(captain)).find(team => team.id === id).status, 'disbanded');
  assert.equal(db.prepare('SELECT COUNT(*) AS members FROM community_members WHERE team_id=?').get(id).members, 1);
  await assert.rejects(state(id, captain, 'reopen'), { status: 409 });
  assert.equal((await registerTeam(captain, '合法新队伍')).status, 201);
});

test('route analytics attribute shared lessons only through a route record, exclusive lesson or team', async (t) => {
  const { db, now, people, registerTeam, overview, progress, verifiedHardware } = await fixture(t);
  const { captain, sailor, shared, other } = people;
  progress(shared, 'safety');
  let analytics = await overview();
  assert.equal(analytics.learnersWithoutRoute, 1);
  assert(analytics.tracks.every(track => track.active === 0));

  progress(captain, 'safety');
  progress(captain, 'task-a');
  progress(captain, 'hardware-video');
  verifiedHardware(captain, 'Mini Pi+');
  db.prepare('INSERT INTO learning_routes VALUES (?,?,?,?)').run(captain.id, 'race-b', 'safety', now);
  progress(sailor, 'safety');
  await registerTeam(sailor, '赛道记录组');
  progress(other, 'safety');
  db.prepare('INSERT INTO learning_routes VALUES (?,?,?,?)').run(other.id, 'race-b', 'safety', now);
  analytics = await overview();

  assert.equal(analytics.learnersWithoutRoute, 1);
  assert.deepEqual(analytics.tracks.map(track => [track.id, track.active, track.complete, track.progress]), [
    ['race-a', 2, 1, 67],
    ['race-b', 2, 0, 33],
  ]);
});


test('specialized physical proof permits overlapping compatible routes and blocks wrong-model recruitment', async t => {
  const lessonId = 'sprint-video';
  const shared = { teamEligible: true, lessons: ['safety', lessonId] };
  const catalogSource = { ...source, lessons: [{ id: 'safety', kind: 'auto' }, { id: lessonId, kind: 'video' }], tracks: [
    { ...shared, id: 'mini', title: '小派赛道', models: ['Mini Pi+'] },
    { ...shared, id: 'rosman', title: 'ROSMan 赛道', models: ['ROSMan'] },
    { ...shared, id: 'overlap', title: '两机型赛道', models: ['Mini Pi+', 'ROSMan'] }
  ] };
  const { db, people, request, registerTeam, state, overview, progress, verifiedHardware } = await fixture(t, { catalogSource, realGate: true });
  const { captain, sailor, admin } = people;
  for (const person of [captain, sailor]) {
    progress(person, 'safety');
    progress(person, lessonId);
  }
  const historic = verifiedHardware(captain, 'Mini Pi+', lessonId);
  verifiedHardware(sailor, 'ROSMan', lessonId);
  const allowed = async person => (await request('/api/community', person)).data.eligible;
  assert.deepEqual(await allowed(captain), ['mini', 'overlap']);
  assert.deepEqual(await allowed(sailor), ['rosman', 'overlap']);
  await assert.rejects(registerTeam(captain, '不符合机型', 'rosman'), { status: 403 });
  const { data: { id: rosmanTeam } } = await registerTeam(sailor, '符合机型', 'rosman');
  await assert.rejects(state(rosmanTeam, captain, 'join'), { status: 403 });
  assert.equal((await registerTeam(captain, '双机型成绩认可', 'overlap')).status, 201);
  const analytics = await overview();
  assert.equal(analytics.tracks.find(row => row.id === 'overlap').complete, 1);
  const { users } = (await request('/api/admin?section=people', admin)).data;
  const record = users.find(row => row.id === captain.id);
  assert.equal(record.routeLessonProofs.mini[lessonId].status, 'passed');
  assert.equal(record.routeLessonProofs.overlap[lessonId].status, 'passed');
  assert.equal(record.routeLessonProofs.rosman[lessonId].status, 'started');
  assert.equal(record.progress.find(item => item.lesson_id === lessonId).status, 'passed');

  verifiedHardware(captain, 'ROSMan', lessonId, '-new');
  assert.deepEqual(await allowed(captain), ['mini', 'rosman', 'overlap']);
  await state(rosmanTeam, captain, 'join');
  assert.equal(db.prepare('SELECT status FROM submissions WHERE id=?').get(historic).status, 'passed');
});

test('student practice time merges concurrent devices and follows Beijing midnight', async (t) => {
  const { db, now, people, request } = await fixture(t);
  const today = new Date(Date.parse(now) + 8 * 3_600_000).toISOString().slice(0, 10);
  const midnight = Date.parse(`${today}T00:00:00+08:00`);
  const yesterday = new Date(midnight - 16 * 3_600_000).toISOString().slice(0, 10);
  const time = minutes => new Date(midnight + minutes * 60_000).toISOString();
  const insert = db.prepare('INSERT INTO bookings (id,user_id,device_id,start,end,status,checkin_at,checkout_at) VALUES (?,?,?,?,?,?,?,?)');
  function practice(id, user, checkin, checkout) {
    insert.run(id, user.id, id, time(checkin - 5), time((checkout ?? checkin) + 5),
      checkout === null ? 'checked_in' : 'completed', time(checkin), checkout === null ? null : time(checkout));
  }
  practice('captain-crossing', people.captain, -30, 30);
  practice('captain-overlapping', people.captain, -10, 45);
  practice('captain-later', people.captain, 90, 120);
  practice('sailor-independent', people.sailor, 10, 30);
  practice('sailor-no-checkout', people.sailor, 30, null);
  practice('instructor', people.admin, 5, 20);

  const view = (await request('/api/admin?section=overview&days=7', people.admin)).data;
  assert.equal(view.stats.sessions, 4);
  assert.equal(view.stats.practiceSeconds, 125 * 60);
  const previousDay = view.analytics.chart.find(row => row.day === yesterday);
  const currentDay = view.analytics.chart.find(row => row.day === today);
  assert.deepEqual([previousDay.practice, previousDay.practiceSeconds], [0, 30 * 60]);
  assert.deepEqual([currentDay.practice, currentDay.practiceSeconds], [4, 95 * 60]);
  const { users } = (await request('/api/admin?section=people', people.admin)).data;
  assert.deepEqual(users.find(user => user.id === people.captain.id).practice, { count: 3, seconds: 105 * 60 });
  assert.deepEqual(users.find(user => user.id === people.sailor.id).practice, { count: 1, seconds: 20 * 60 });
});
