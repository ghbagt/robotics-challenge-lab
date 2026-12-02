import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { initCommunity } from '../server/community.mjs';
import { initField } from '../server/field.mjs';
import { fail } from '../server/http.mjs';
import { atomic, openDatabase } from '../server/storage.mjs';
import { handleTeamPrep } from '../server/team-prep.mjs';

const alpha = '/api/team-prep/alpha';
const beta = '/api/team-prep/beta';
const time = '2026-11-06T01:00:00.000Z';
const plan = {
  action: 'task-create', stageId: 'plan', title: '记录起始位置',
  description: '在工位按手册采集初始条件，复查数据类型。',
  criteria: '队友能用相同输入复核位置和停止判据。',
  assigneeId: 'mate', dueOn: '2026-11-08'
};

async function fixture(t) {
  const runtime = resolve('.runtime');
  await mkdir(runtime, { recursive: true });
  const folder = await mkdtemp(join(runtime, 'team-tasks-'));
  assert.equal(dirname(folder), runtime);
  let db = openDatabase(folder);
  t.after(async () => { db.close(); await rm(folder, { recursive: true, force: true }); });
  initCommunity(db);
  initField(db);
  const users = {
    owner: { id: 'owner', role: 'student' }, mate: { id: 'mate', role: 'student' },
    member: { id: 'member', role: 'student' }, outsider: { id: 'outsider', role: 'student' },
    teacher: { id: 'teacher', role: 'teacher' }, admin: { id: 'admin', role: 'admin' }
  };
  for (const { id, role } of Object.values(users)) {
    db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?)')
      .run(id, id + '@example.invalid', '显示名 ' + id, id, '测试用户', role, time, time);
  }
  db.prepare('INSERT INTO community_teams VALUES(?,?,?,?,?,?,?,?)').run('alpha', 'track', 'owner', '甲组', '课程备赛', 4, 'closed', time);
  db.prepare('INSERT INTO community_teams VALUES(?,?,?,?,?,?,?,?)').run('beta', 'track', 'outsider', '乙组', '课程备赛', 4, 'open', time);
  for (const [team, member] of [['alpha','owner'], ['alpha','mate'], ['alpha','member'], ['beta','outsider']]) {
    db.prepare('INSERT INTO community_members VALUES(?,?,?)').run(team, member, time);
  }
  db.prepare("INSERT INTO submissions(id,user_id,lesson_id,kind,status,answer,created_at) VALUES('owner-proof','owner','build','auto','passed','测试凭证',?)")
    .run(time);
  const catalog = { lessons: [{ id: 'build', title: '工程构建' }], tracks: [{ id: 'track', title: '备赛路线', lessons: ['build'] }] };
  async function call(role, path = alpha, payload, options = {}) {
    const user = users[role];
    let reply;
    const result = await handleTeamPrep({
      db, path, catalog, method: payload === undefined ? 'GET' : 'POST', fail,
      needUser() { if (!user) fail(401, '请登录'); return user; },
      needTeacher() { if (!['teacher','admin'].includes(user?.role)) fail(403, '需要教师权限'); return user; },
      body: async () => {
        options.beforeBody?.(db);
        return payload;
      },
      transaction: fn => atomic(db, fn),
      videoAvailable: () => false,
      json(value, status = 200) { reply = { value, status }; }
    });
    assert.equal(result, true);
    return reply;
  }
  return {
    call,
    reopen() {
      db.close();
      db = openDatabase(folder);
      initCommunity(db);
      initField(db);
    }
  };
}

const record = (stageId = 'plan', more = {}) => ({
  action: 'submit', stageId, title: '对照复现', version: '2026 样例',
  conditions: '按步骤校对初始位置和环境。', result: '记录误差与补测时间。', ...more
});

function change(task, status, more = {}) {
  return { action: 'task-update', taskId: task.id, revision: task.revision, status, ...more };
}

test('team tasks preserve exact material links, planning history and the submission-time snapshot', async t => {
  const { call, reopen } = await fixture(t);

  await assert.rejects(call('outsider'), { status: 404 });
  await assert.rejects(call('mate', alpha, plan), { status: 403 });
  for (const staff of ['teacher','admin']) await assert.rejects(call(staff, alpha, plan), { status: 403 });
  await assert.rejects(call('owner', alpha, { ...plan, assigneeId: 'outsider' }), { status: 409 });
  await assert.rejects(call('owner', alpha, { ...plan, dueOn: '2026-02-29' }), { status: 400 });
  await assert.rejects(call('owner', alpha, { ...plan, stageId: 'bad-stage' }), { status: 400 });
  const creation = await call('owner', alpha, plan);
  assert.equal(creation.status, 201);
  let task = creation.value.task;
  assert.equal(task.assigneeName, '显示名 mate');
  assert.equal(task.assigneeActive, true);
  assert.equal(task.status, 'todo');
  assert.equal(task.revision, 1);
  assert.equal(task.history[0].action, 'created');

  const member = (await call('mate')).value;
  assert.deepEqual(member.roster.map(row => row.id).sort(), ['mate','member','owner']);
  assert.equal(JSON.stringify(member.roster).includes('@example.invalid'), false);
  assert.equal(member.canManageTasks, false);
  assert.equal(member.tasks[0].canUpdate, true);
  assert.equal((await call('member')).value.tasks[0].canUpdate, false);
  assert.equal((await call('teacher')).value.tasks[0].canUpdate, false);
  assert.equal((await call('owner')).value.canManageTasks, true);
  await assert.rejects(call('member', alpha, change(task, 'doing')), { status: 403 });
  await assert.rejects(call('mate', alpha, { ...plan, action:'task-edit', taskId: task.id, revision: task.revision }), { status: 403 });
  await assert.rejects(call('mate', alpha, change(task, 'archived')), { status: 403 });
  await assert.rejects(call('mate', alpha, change(task, 'done', { note:'完成' })), { status: 400 });

  const attempts = await Promise.allSettled([
    call('mate', alpha, change(task, 'doing', { note:'开始记录原始条件' })),
    call('mate', alpha, change(task, 'blocked', { note:'等待材料校对' }))
  ]);
  assert.equal(attempts.filter(item => item.status === 'fulfilled').length, 1);
  assert.equal(attempts.find(item => item.status === 'rejected').reason.status, 409);
  task = attempts.find(item => item.status === 'fulfilled').value.value.task;
  assert.equal(task.revision, 2);
  assert.equal(task.history.length, 2);

  const hidden = (await call('owner', alpha, { ...plan, title:'历史任务', assigneeId:null })).value.task;
  await call('owner', alpha, change(hidden, 'archived', { note:'此项已迁移' }));
  await call('owner', alpha, { ...plan, title:'另一个阶段', stageId:'debug', assigneeId:null });
  const otherTeam = (await call('outsider', beta, record())).value.id;
  const otherStage = (await call('owner', alpha, record('baseline', { evidenceId:'owner-proof' }))).value.id;
  await assert.rejects(call('mate', alpha, change(task, 'done', { recordId: otherTeam })), { status: 409 });
  await assert.rejects(call('mate', alpha, change(task, 'done', { recordId: otherStage })), { status: 409 });
  const evidence = (await call('owner', alpha, record())).value.id;
  const beforeLink = task;
  task = (await call('mate', alpha, change(task, 'done', { recordId: evidence, note:'' }))).value.task;
  assert.equal(task.record.status, 'pending');
  assert.equal((await call('owner')).value.team.approvedCount, 0);
  assert.equal(task.history[0].snapshot.record.status, 'pending');
  await assert.rejects(call('owner', alpha, { ...plan, action:'task-edit', taskId:task.id, revision:task.revision, stageId:'debug' }), { status: 409 });

  await call('teacher', alpha, { action:'review', recordId:evidence, status:'approved', checks:[0,1,2] });
  const afterReview = (await call('owner')).value;
  assert.equal(afterReview.team.approvedCount, 1);
  assert.equal(afterReview.tasks.find(row => row.id === task.id).record.status, 'approved');
  assert.equal(afterReview.tasks.find(row => row.id === task.id).history[0].snapshot.record.status, 'pending');
  const first = afterReview.records.find(row => row.id === evidence);
  assert.deepEqual(first.taskSnapshot, [{
    id: task.id, title: plan.title, assigneeName: '显示名 mate', status: beforeLink.status, note: beforeLink.note,
    recordId: null, revision: beforeLink.revision, dueOn: plan.dueOn, criteria: plan.criteria
  }]);

  task = (await call('owner', alpha, change(task, 'done', { recordId:null, note:'已测量初始位置并经队友复核' }))).value.task;
  task = (await call('owner', alpha, { ...plan, action:'task-edit', taskId:task.id, revision:task.revision, title:'复核中间位置', stageId:'debug' })).value.task;
  assert.equal(task.stageId, 'debug');
  const revision = task.revision;
  reopen();
  const restarted = (await call('teacher')).value;
  assert.deepEqual(restarted.records.find(row => row.id === evidence).taskSnapshot, first.taskSnapshot);
  assert.equal(restarted.tasks.find(row => row.id === task.id).revision, revision);
  assert.equal(restarted.tasks.find(row => row.id === task.id).history.at(-1).snapshot.title, plan.title);
});

test('team task updates check live membership and preserve archived work', async t => {
  const { call } = await fixture(t);
  let task = (await call('owner', alpha, plan)).value.task;
  task = (await call('owner', alpha, change(task, 'archived', { note:'等待分工调整' }))).value.task;
  await assert.rejects(call('mate', alpha, change(task, 'todo')), { status: 403 });
  task = (await call('owner', alpha, change(task, 'todo', { note:'恢复原计划' }))).value.task;
  await assert.rejects(call('mate', alpha, change(task, 'doing'), {
    beforeBody: db => db.prepare("DELETE FROM community_members WHERE team_id='alpha' AND user_id='mate'").run()
  }), { status: 409 });
  await assert.rejects(call('mate'), { status: 404 });
  const owner = (await call('owner')).value.tasks[0];
  assert.equal(owner.assigneeName, '显示名 mate');
  assert.equal(owner.assigneeActive, false);
  assert.equal(owner.revision, task.revision);
  task = (await call('owner', alpha, { ...plan, action:'task-edit', taskId:task.id, revision:task.revision, assigneeId:null })).value.task;
  assert.equal(task.assigneeId, null);
  await assert.rejects(call('owner', alpha, change(task, 'doing'), {
    beforeBody: db => db.prepare("UPDATE community_teams SET status='disbanded' WHERE id='alpha'").run()
  }), { status: 409 });
  const closed = (await call('owner')).value;
  assert.equal(closed.team.status, 'disbanded');
  assert.equal(closed.canManageTasks, false);
  assert.equal(closed.tasks[0].canUpdate, false);
  assert.deepEqual(closed.tasks[0].history.map(event => event.action), ['edited', 'updated', 'updated', 'created']);
});
