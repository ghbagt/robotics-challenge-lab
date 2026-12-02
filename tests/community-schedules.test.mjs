import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handleCommunity, initCommunity, mergeCatalog } from '../server/community.mjs';
import { fail } from '../server/http.mjs';

const catalog = { tracks: [{ id: 'robot-race', title: '测试赛道' }], lessons: [], notices: [], mentors: [], devices: [], awards: [] };
const administrator = { id: 'admin', name: '排班管理员', role: 'admin', email: 'admin@example.test' };
const mentorAccount = { id: 'mentor', name: '示例前辈', role: 'student', email: 'mentor@example.test' };

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, email TEXT UNIQUE, verified_at TEXT);`);
  const insertUser = db.prepare('INSERT INTO users VALUES(?,?,?,?,?)');
  for (const user of [administrator, mentorAccount]) insertUser.run(user.id, user.name, user.role, user.email, new Date().toISOString());
  const now = Date.now();
  const at = offset => new Date(now + offset * 60 * 60 * 1000).toISOString();
  db.exec(`CREATE TABLE community_schedules (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, track_id TEXT,
    duty TEXT NOT NULL, starts_at TEXT NOT NULL, ends_at TEXT NOT NULL, location TEXT NOT NULL, completed_at TEXT);`);
  db.prepare('INSERT INTO community_schedules VALUES(?,?,?,?,?,?,?,?,?)').run(
    'legacy', '旧排班人员', 'legacy@example.test', null, '已有答疑', at(48), at(49), '旧工位', null);
  initCommunity(db);
  initCommunity(db);

  async function request(path, body, user = administrator) {
    const url = new URL(path, 'http://localhost');
    let response;
    const ctx = {
      db, catalog: mergeCatalog(db, catalog), settings: {}, url, path: url.pathname, method: body ? 'POST' : 'GET', user,
      body: async () => body, fail,
      needAdmin: () => {
        if (user?.role !== 'admin') fail(403, '需要管理员权限');
        return user;
      },
      json: (data, status = 200) => { response = { data, status }; },
    };
    assert.equal(await handleCommunity(ctx), true);
    return response;
  }

  async function createMentor(published = true) {
    const result = await request('/api/admin/mentors', {
      name: mentorAccount.name, email: mentorAccount.email, trackId: 'robot-race', achievement: '测试竞赛一等奖', published,
    });
    return result.data.id;
  }

  const schedule = (mentorId, starts = 2, ends = 3) => ({
    mentorId, name: '请求中的其他姓名', email: 'wrong@example.test', duty: '小车调试答疑', location: '实训工位 A', startsAt: at(starts), endsAt: at(ends),
  });
  const adminView = async () => (await request('/api/admin?section=community')).data;
  const publicView = async () => (await request('/api/community', undefined, null)).data;
  return { db, request, createMentor, schedule, adminView, publicView };
}

test('mentor schedules can be rescheduled and cancelled with persistence and admin-only audit', async (t) => {
  const { request, createMentor, schedule, adminView, publicView } = fixture(t);
  const draft = await createMentor(false);
  await assert.rejects(request('/api/admin/schedules', schedule(draft)), { status: 400 });
  const mentorId = await createMentor();
  const payload = schedule(mentorId);
  await assert.rejects(request('/api/admin/schedules', payload, mentorAccount), { status: 403 });
  await assert.rejects(request('/api/admin/schedules', schedule(mentorId, 3, 2)), { status: 400 });
  const created = await request('/api/admin/schedules', payload);
  assert.equal(created.status, 201);
  const { id } = created.data;
  const publicRecord = (await publicView()).schedules.find(item => item.id === id);
  assert.equal(publicRecord.name, mentorAccount.name);
  assert.equal(publicRecord.trackId, 'robot-race');
  assert.equal('email' in publicRecord, false);
  assert.equal('email' in (await publicView()).mentors[0], false);
  const record = (await adminView()).schedules.find(item => item.id === id);
  assert.equal(record.mentor_id, mentorId);
  assert.equal(record.email, mentorAccount.email);
  await assert.rejects(request('/api/admin/schedules', schedule(mentorId, 2.5, 3.5)), { status: 409 });
  await request('/api/admin/mentors', {
    id: mentorId, name: mentorAccount.name, email: 'new@example.test', trackId: 'robot-race', achievement: '测试竞赛一等奖', published: true,
  });
  await assert.rejects(request('/api/admin/schedules', schedule(mentorId, 2.5, 3.5)), { status: 409 });
  const adjacent = await request('/api/admin/schedules', schedule(mentorId, 3, 4));
  assert.equal(adjacent.status, 201);
  await assert.rejects(request('/api/admin/schedules', { ...schedule(mentorId, 3.5, 4.5), id }), { status: 409 });
  const updated = await request('/api/admin/schedules', { ...schedule(mentorId, 4, 5), id, location: '实训工位 B' });
  assert.equal(updated.status, 200);
  assert.equal((await publicView()).schedules.find(item => item.id === id).location, '实训工位 B');
  const cancelUrl = '/api/admin/schedules/' + id + '/cancel';
  await assert.rejects(request(cancelUrl, { reason: '调课' }, { role: 'teacher' }), { status: 403 });
  await assert.rejects(request(cancelUrl, { reason: ' ' }), { status: 400 });
  await request(cancelUrl, { reason: '工位临时检修' });
  await request(cancelUrl, { reason: '重复请求的内容不能覆盖记录' });
  assert.equal((await publicView()).schedules.some(item => item.id === id), false);
  const cancelled = (await adminView()).schedules.find(item => item.id === id);
  assert.equal(cancelled.cancelled_name, administrator.name);
  assert.equal(cancelled.cancel_reason, '工位临时检修');
  assert.ok(cancelled.cancelled_at);
  assert.equal(cancelled.reward, null);
  await assert.rejects(request('/api/admin/schedules', { ...payload, id }), { status: 409 });
  await assert.rejects(request('/api/admin/schedules/' + id + '/complete', { reward: true }), { status: 409 });
  assert.equal((await request('/api/admin/schedules', schedule(mentorId, 4, 5))).status, 201);
});

test('completion awards the assigned verified mentor exactly once and preserves legacy schedules', async (t) => {
  const { db, request, createMentor, schedule, adminView, publicView } = fixture(t);
  const legacy = (await publicView()).schedules.find(item => item.id === 'legacy');
  assert.equal(legacy.name, '旧排班人员');
  const manualEdit = await request('/api/admin/schedules', {
    id: legacy.id, mentorId: '', name: legacy.name, email: 'legacy@example.test', duty: legacy.duty,
    startsAt: legacy.startsAt, endsAt: legacy.endsAt, location: '新工位',
  });
  assert.equal(manualEdit.status, 200);
  assert.equal((await publicView()).schedules.find(item => item.id === legacy.id).location, '新工位');

  const mentorId = await createMentor();
  const future = await request('/api/admin/schedules', schedule(mentorId));
  await assert.rejects(request('/api/admin/schedules/' + future.data.id + '/complete', { reward: true }), { status: 409 });
  const ended = await request('/api/admin/schedules', schedule(mentorId, -2, -1));
  const id = ended.data.id;
  const completeUrl = '/api/admin/schedules/' + id + '/complete';
  await assert.rejects(request(completeUrl, { reward: true }, { role: 'teacher' }), { status: 403 });
  db.prepare('UPDATE users SET verified_at=NULL WHERE id=?').run(mentorAccount.id);
  await assert.rejects(request(completeUrl, { reward: true }), { status: 409 });
  assert.equal((await adminView()).schedules.find(item => item.id === id).completed_at, null);
  db.prepare('UPDATE users SET verified_at=? WHERE id=?').run(new Date().toISOString(), mentorAccount.id);
  await request(completeUrl, { reward: true });
  await request(completeUrl, { reward: true });
  const completed = (await adminView()).schedules.find(item => item.id === id);
  assert.equal(completed.completed_name, administrator.name);
  assert.equal(completed.reward, 5);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM community_ledger WHERE reference=? AND user_id=?').get('schedule:' + id, mentorAccount.id).count, 1);
  await assert.rejects(request('/api/admin/schedules/' + id + '/cancel', { reason: '测试' }), { status: 409 });
  await assert.rejects(request('/api/admin/schedules', { ...schedule(mentorId, -2, -1), id }), { status: 409 });
});

test('a completed shift supports one separately audited reward when its mentor becomes eligible', async (t) => {
  const { db, request, createMentor, schedule, adminView, publicView } = fixture(t);
  const issuer = { id: 'issuer', name: '补发管理员', role: 'admin', email: 'issuer@example.test' };
  const verifiedAt = new Date().toISOString();
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?)').run(issuer.id, issuer.name, issuer.role, issuer.email, verifiedAt);
  const mentorId = await createMentor();
  const { data: { id } } = await request('/api/admin/schedules', schedule(mentorId, -3, -2));
  const url = '/api/admin/schedules/' + id;
  const lookup = async () => (await adminView()).schedules.find(item => item.id === id);
  await assert.rejects(request(url + '/reward', {}), { status: 409 });
  db.prepare('UPDATE users SET verified_at=NULL WHERE id=?').run(mentorAccount.id);
  await request(url + '/complete', {});
  const before = await lookup();
  assert.ok(before.completed_at);
  assert.equal(before.completed_name, administrator.name);
  assert.equal(before.reward_candidate, null);
  assert.equal(before.reward, null);
  await assert.rejects(request(url + '/reward', {}, { role: 'teacher' }), { status: 403 });
  await assert.rejects(request(url + '/reward', {}), { status: 409, message: /核验/ });

  db.prepare('UPDATE users SET verified_at=? WHERE id=?').run(verifiedAt, mentorAccount.id);
  assert.equal((await lookup()).reward_candidate, mentorAccount.name);
  await request('/api/admin/settings', { mentoring: 0 });
  await assert.rejects(request(url + '/reward', {}), { status: 409 });
  await request('/api/admin/settings', { mentoring: 7 });
  await assert.rejects(request(url + '/reward', { expectedReward: '5' }, issuer), { status: 409, message: /金额已更新/ });
  assert.equal((await lookup()).reward, null);
  assert.deepEqual((await request(url + '/reward', { expectedReward: '7' }, issuer)).data,
    { ok: true, reward: 7, rewardAdded: true });
  await request('/api/admin/settings', { mentoring: 9 });
  assert.deepEqual((await request(url + '/reward', { expectedReward: '7' })).data,
    { ok: true, reward: 7, rewardAdded: false });
  await request(url + '/complete', { reward: true });
  const after = await lookup();
  assert.equal(after.completed_at, before.completed_at);
  assert.equal(after.completed_name, before.completed_name);
  assert.equal(after.reward, 7);
  assert.equal(after.reward_recipient, mentorAccount.name);
  assert.equal(after.rewarded_name, issuer.name);
  assert.ok(after.rewarded_at);
  assert.deepEqual(db.prepare('SELECT user_id,delta FROM community_ledger WHERE reference=?').all('schedule:' + id)
    .map(({ user_id, delta }) => ({ user_id, delta })), [{ user_id: mentorAccount.id, delta: 7 }]);
  assert.equal((await publicView()).schedules.some(item => item.id === id), false);
});
