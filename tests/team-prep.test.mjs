import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { handleCommunity, initCommunity } from '../server/community.mjs';
import { initField } from '../server/field.mjs';
import { videoFiles } from '../server/files.mjs';
import { fail } from '../server/http.mjs';
import { atomic, openDatabase } from '../server/storage.mjs';
import { handleTeamPrep } from '../server/team-prep.mjs';

const base = '/api/team-prep';
const path = base + '/alpha';
const time = '2025-01-01T00:00:00.000Z';
const proofStamp = 'a'.repeat(64);
const videoBytes = Buffer.from('synthetic review fixture');
const newRecord = (more = {}) => ({
  action: 'submit', stageId: 'plan', title: '场景与测量基线', version: 'fixture revision',
  conditions: '课程样例及初始位置，模拟确认', result: '测试结果与遗留问题', ...more
});

async function fixture(t) {
  const runtime = resolve('.runtime');
  await mkdir(runtime, { recursive: true });
  const folder = await mkdtemp(join(runtime, 'team-prep-'));
  assert.equal(dirname(folder), runtime);
  const db = openDatabase(folder);
  t.after(async () => { db.close(); await rm(folder, { recursive: true, force: true }); });
  initCommunity(db);
  initField(db);
  const video = videoFiles(db, folder);
  for (const key of ['fixture.mp4', 'wrong-model.mp4']) await writeFile(join(folder, 'videos', key), videoBytes);
  const roles = {
    owner: {id:'owner', role:'student'}, mate: {id:'mate', role:'student'}, outsider: {id:'outsider', role:'student'},
    teacher: {id:'teacher', role:'teacher'}
  };
  for (const { id, role } of Object.values(roles)) {
    db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?)').run(id, id+'@example.test', id, id, 'fixture', role, time, time);
  }
  const catalog = {
    lessons: [{id:'build',title:'本队工程复现'}, {id:'other-course',title:'其他赛道'},
      {id:'hardware-video',title:'实机视频证据',rubric:['安全停机']}],
    tracks: [{id:'track-a',title:'课堂赛道',models:['ROSMan'],teamEligible:true,lessons:['build','hardware-video'],
      rulesStatus:'confirmed',ruleScope:'historical',rulesVersion:'课堂历史规则',rulesUrl:'https://example.test/2025'}]
  };
  db.prepare('INSERT INTO community_teams VALUES(?,?,?,?,?,?,?,?)').run('alpha','track-a','owner','甲组','练习',4,'closed',time);
  db.prepare('INSERT INTO community_teams VALUES(?,?,?,?,?,?,?,?)').run('beta','track-a','outsider','乙组','练习',4,'open',time);
  for (const [team, member] of [['alpha','owner'],['alpha','mate'],['beta','outsider']]) {
    db.prepare('INSERT INTO community_members VALUES(?,?,?)').run(team, member, time);
  }
  const effort = db.prepare('INSERT INTO submissions(id,user_id,lesson_id,kind,status,answer,created_at,grading_version) VALUES(?,?,?,?,?,?,?,?)');
  effort.run('own-proof','owner','build','operation','passed','测试原文',time,'manual-operation-v1');
  effort.run('mate-proof','mate','build','operation','passed','队友原文',time,'manual-operation-v1');
  effort.run('foreign-lesson','owner','other-course','auto','passed','外部关卡',time,'dataset-v2');
  effort.run('own-video','owner','hardware-video','video','passed',null,time,'manual-video-v1');
  effort.run('wrong-video','owner','hardware-video','video','passed',null,time,'manual-video-v1');
  db.prepare("UPDATE submissions SET file_key=? WHERE id=?").run('fixture.mp4', 'own-video');
  db.prepare("UPDATE submissions SET file_key=? WHERE id=?").run('wrong-model.mp4', 'wrong-video');
  for (const [submission, model] of [['own-video','ROSMan'],['wrong-video','Mini Pi+']]) {
    db.prepare("INSERT INTO bookings(id,user_id,device_id,start,end,status) VALUES(?,'owner',?,?,?,'completed')").run(submission, model, time, time);
    db.prepare(`INSERT INTO field_releases(id,package_sha,lesson_id,asset_id,model,firmware,system_version,ros_version,station,
      conditions,criteria,occurred_on,created_by,created_at,status) VALUES(?,?,'hardware-video',?,?,?,?,?,?,?,?,?,'teacher',?,'approved')`)
      .run(submission, proofStamp, model, model, 'fixture', 'fixture', 'fixture', 'fixture', 'fixture', 'fixture', time.slice(0,10), time);
    db.prepare('INSERT INTO field_submissions VALUES(?,?,?,?,?,?,?,?,?)').run(submission, submission, submission, proofStamp, model, model, time, time, time);
  }
  async function call(role, url, body) {
    const member = roles[role];
    let output;
    const handle = await handleTeamPrep({ db, catalog, path: url, method: body ? 'POST' : 'GET', fail, body: async () => body,
      needUser() { if (!member) fail(401, '请登录'); return member; },
      needTeacher() { if (member?.role !== 'teacher') fail(403, '需要教师身份'); return member; },
      videoAvailable: key => video.available(key),
      transaction: fn => atomic(db, fn), json: (value, status = 200) => { output = { value, status }; },
      res: { writeHead(status, headers) { output = { status, headers }; }, end(value) { output.value = value; } }
    });
    assert.equal(handle, true);
    return output;
  }
  return { db, catalog, call, folder, video };
}

test('team work and literal assessment evidence follow membership and review permissions', async t => {
  const { call } = await fixture(t);
  await assert.rejects(call(null, base), {status:401});
  await assert.rejects(call('outsider', path), {status:404});
  assert.deepEqual((await call('owner', base)).value.teams.map(team => team.id), ['alpha']);
  assert.equal((await call('teacher', base)).value.teams.length, 2);
  const state = (await call('owner', path)).value;
  assert.equal(state.team.status, 'closed');
  assert(state.canSubmit);
  assert.deepEqual(new Set(state.evidence.map(item => item.id)), new Set(['own-proof', 'own-video']));
  for (const evidenceId of ['foreign-lesson', 'mate-proof', 'wrong-video']) {
    await assert.rejects(call('owner', path, newRecord({stageId:'baseline', evidenceId})), {status:409});
  }
  await assert.rejects(call('owner', path, newRecord({stageId:'baseline'})), {status:400});
  await assert.rejects(call('teacher', path, newRecord()), {status:403});

  const add = await call('owner', path, newRecord({stageId:'baseline', evidenceId:'own-proof'}));
  assert.equal(add.status, 201);
  const rest = path + '/evidence/' + add.value.id;
  assert.equal((await call('teacher', rest)).value.answer, '测试原文');
  assert.equal((await call('owner', rest)).value.answer, '测试原文');
  await assert.rejects(call('mate', rest), {status:404});
  await assert.rejects(call('outsider', rest), {status:404});
  const visible = (await call('mate', path)).value.records[0];
  assert.equal(visible.evidence.own, false);
  assert.equal(Object.hasOwn(visible.evidence, 'answer'), false);
});

test('team review preserves each version, rejects missing artifacts and keeps archived history', async t => {
  const { call, catalog, db, folder } = await fixture(t);
  const { value: first } = await call('owner', path, newRecord({stageId:'baseline', evidenceId:'own-video'}));
  await assert.rejects(call('owner', path, newRecord({stageId:'baseline', evidenceId:'own-video'})), {status:409});
  const initial = (await call('teacher', path)).value;
  assert.equal(initial.team.pendingCount, 1);
  assert.equal(initial.records[0].evidence.level, 'physical');
  assert.equal(initial.records[0].evidence.packageSha256, proofStamp);
  const review = (role, recordId, status, checks, feedback) => call(role, path, {action:'review', recordId, status, checks, feedback});
  await assert.rejects(review('owner', first.id, 'approved', [0,1,2]), {status:403});
  await assert.rejects(review('teacher', first.id, 'approved', [0]), {status:400});
  await assert.rejects(review('teacher', first.id, 'returned', [0]), {status:400});
  await assert.rejects(review('teacher', first.id, 'returned', [0], '请重新提交'), {status:400});
  await rm(join(folder, 'videos', 'fixture.mp4'));
  await assert.rejects(review('teacher', first.id, 'approved', [0,1,2]), {status:409});
  db.prepare("UPDATE submissions SET file_key=NULL,deleted_at=? WHERE id='own-video'").run(time);
  await assert.rejects(review('teacher', first.id, 'approved', [0,1,2]), {status:409});
  await review('teacher', first.id, 'returned', [0], '补交可复核的工程凭证');
  await assert.rejects(review('teacher', first.id, 'approved', [0,1,2]), {status:409});

  catalog.tracks[0].rulesVersion = '后续课堂规则';
  const { value: second } = await call('owner', path, newRecord({stageId:'baseline', evidenceId:'own-proof', version:'fixture revision 2'}));
  await review('teacher', second.id, 'approved', [0,1,2], '第二版验收通过');
  assert.equal((await call('mate', path)).value.team.approvedCount, 1);
  const { value: third } = await call('owner', path, newRecord({stageId:'baseline', evidenceId:'own-proof', version:'fixture revision 3'}));
  const pending = (await call('mate', path)).value;
  assert.equal(pending.records[0].id, third.id);
  assert.equal(pending.team.approvedCount, 0);
  assert.equal(pending.team.pendingCount, 1);
  await review('teacher', third.id, 'returned', [0,1], '新版本需要补录边界条件和对应输出');
  db.prepare("UPDATE community_teams SET status='disbanded' WHERE id='alpha'").run();
  await assert.rejects(call('owner', path, newRecord()), {status:409});
  const saved = (await call('mate', path)).value;
  assert.deepEqual(saved.records.map(item => [item.id,item.status,item.rules.version]),
    [[third.id,'returned','后续课堂规则'], [second.id,'approved','后续课堂规则'], [first.id,'returned','课堂历史规则']]);
  assert.equal(saved.records[2].evidence.hasFile, false);
  assert.equal(saved.team.approvedCount, 0);
  assert.equal(saved.canSubmit, false);
});

test('cleanup preserves course and team review videos until the last linked review finishes', async t => {
  const { call, catalog, db, folder, video } = await fixture(t);
  const file = key => join(folder, 'videos', key);
  const courseId = 'course-review';
  await writeFile(file('course-review.mp4'), videoBytes);
  db.prepare(`INSERT INTO submissions (id,user_id,lesson_id,kind,status,file_key,created_at)
    VALUES(?,'mate','hardware-video','video','pending','course-review.mp4',?)`).run(courseId, time);
  db.prepare("INSERT INTO progress(user_id,lesson_id,status,seconds,updated_at) VALUES('mate','hardware-video','pending',0,?)").run(time);
  const submit = async stageId => (await call('owner', path, newRecord({stageId, evidenceId:'own-video'}))).value.id;
  const first = await submit('baseline');
  const second = await submit('debug');

  assert.deepEqual(video.cleanup(30), { removed:1, alreadyMissing:0, failed:0, heldForCourseReview:1, heldForTeamReview:1 });
  assert.deepEqual(await readFile(file('course-review.mp4')), videoBytes);
  assert.deepEqual(await readFile(file('fixture.mp4')), videoBytes);
  await assert.rejects(readFile(file('wrong-model.mp4')), {code:'ENOENT'});
  assert.equal(db.prepare("SELECT status FROM progress WHERE user_id='mate'").get().status, 'pending');
  assert.equal((await call('teacher', path)).value.records.every(record => record.evidence.hasFile), true);
  const stored = (id) => ({ ...db.prepare('SELECT status,file_key,archived,deleted_at FROM submissions WHERE id=?').get(id) });
  assert.deepEqual(stored(courseId), { status:'pending', file_key:'course-review.mp4', archived:0, deleted_at:null });
  assert.deepEqual(stored('own-video'), { status:'passed', file_key:'fixture.mp4', archived:0, deleted_at:null });

  const review = { action:'review', recordId:first, status:'approved', checks:[0,1,2] };
  await call('teacher', path, review);
  const coursePath = '/api/admin/reviews/' + courseId;
  assert.equal(await handleCommunity({ db, catalog, path:coursePath, method:'POST', fail,
    body: async () => ({ status:'passed', checks:[0] }),
    needTeacher: () => ({ id:'teacher', role:'teacher', name:'指导教师' }), videoAvailable: video.available, json() {} }), true);
  assert.deepEqual(video.cleanup(30), { removed:1, alreadyMissing:0, failed:0, heldForCourseReview:0, heldForTeamReview:1 });
  await assert.rejects(readFile(file('course-review.mp4')), {code:'ENOENT'});
  assert.equal(stored(courseId).status, 'passed');
  assert.deepEqual(await readFile(file('fixture.mp4')), videoBytes);
  assert.equal(stored('own-video').archived, 0);

  await call('teacher', path, { ...review, recordId:second, status:'returned', checks:[0], feedback:'补交同一条件下的错误输出及复测对照' });
  assert.deepEqual(video.cleanup(30), { removed:1, alreadyMissing:0, failed:0, heldForCourseReview:0, heldForTeamReview:0 });
  await assert.rejects(readFile(file('fixture.mp4')), {code:'ENOENT'});
  assert.equal(stored('own-video').status, 'passed');
  assert(stored('own-video').deleted_at);
  const history = (await call('owner', path)).value;
  assert.equal(history.team.approvedCount, 1);
  assert.equal(history.team.pendingCount, 0);
  assert.deepEqual(history.records.map(row => [row.status, row.evidence.packageSha256, row.evidence.hasFile]),
    [['returned', proofStamp, false], ['approved', proofStamp, false]]);
  video.cleanup(30);
  video.cleanup(30);
  const audited = video.retention.report(30);
  assert.equal(audited.runs.filter(run => run.source === 'scheduled' && run.removed === 0).length,1);
  assert.equal(audited.runs.filter(run => run.removed === 1).length,3);
  assert.equal(video.retention.outcome('own-video').outcome,'removed');
});

test('cleanup rechecks a video after a team submission commits following candidate selection', async t => {
  const { call, db, folder } = await fixture(t);
  const { value: original } = await call('owner', path, newRecord({stageId:'baseline', evidenceId:'own-video'}));
  await call('teacher', path, { action:'review', recordId:original.id, status:'approved', checks:[0,1,2] });
  db.prepare("UPDATE submissions SET created_at=? WHERE id='wrong-video'").run(new Date().toISOString());
  let submittedDuringCleanup = false;
  const cleaning = videoFiles({
    prepare: sql => db.prepare(sql),
    exec(sql) {
      if (sql === 'BEGIN IMMEDIATE' && !submittedDuringCleanup) {
        const submitterDb = new DatabaseSync(join(folder, 'lab.sqlite'));
        try {
          atomic(submitterDb, () => submitterDb.prepare(`INSERT INTO team_prep_records
            (id,team_id,stage_id,author_id,title,version,conditions,result,evidence_id,evidence_snapshot,rubric,rules,created_at,status)
            SELECT 'concurrent-review',team_id,stage_id,author_id,title,version,conditions,result,evidence_id,evidence_snapshot,rubric,rules,created_at,'pending'
            FROM team_prep_records WHERE id=?`).run(original.id));
        } finally {
          submitterDb.close();
        }
        submittedDuringCleanup = true;
      }
      db.exec(sql);
    }
  }, folder);
  assert.deepEqual(cleaning.cleanup(30), { removed:0, alreadyMissing:0, failed:0, heldForCourseReview:0, heldForTeamReview:1 });
  assert.equal(submittedDuringCleanup, true);
  assert.deepEqual(await readFile(join(folder, 'videos', 'fixture.mp4')), videoBytes);
  assert.equal((await call('teacher', path)).value.records.find(row => row.id === 'concurrent-review').evidence.hasFile, true);
});

test('a cleanup write failure preserves the original and is counted separately before retry', async t => {
  const { db, folder, video } = await fixture(t);
  db.prepare("UPDATE submissions SET created_at=? WHERE id='own-video'").run(new Date().toISOString());
  db.exec(`CREATE TRIGGER fixture_reject_video_retirement BEFORE UPDATE OF deleted_at ON submissions
    WHEN OLD.id='wrong-video' BEGIN SELECT RAISE(ABORT,'fixture only'); END`);
  const file = join(folder, 'videos', 'wrong-model.mp4');
  const original = db.prepare("SELECT deleted_at FROM submissions WHERE id='wrong-video'");
  assert.deepEqual(video.cleanup(30), { removed:0, alreadyMissing:0, failed:1, heldForCourseReview:0, heldForTeamReview:0 });
  assert.equal(original.get().deleted_at,null);
  assert.equal(video.retention.outcome('wrong-video'),null);
  assert.deepEqual(await readFile(file),videoBytes);
  assert.equal(video.retention.report(30).runs[0].failed,1);
  db.exec('DROP TRIGGER fixture_reject_video_retirement');
  assert.equal(video.cleanup(30).removed,1);
  await assert.rejects(readFile(file),{ code:'ENOENT' });
  assert.ok(original.get().deleted_at);
  assert.equal(video.retention.outcome('wrong-video').outcome,'removed');
});

test('team export keeps its original task context, escapes spreadsheet cells and applies team access', async t => {
  const { call } = await fixture(t);
  const definition = { stageId: 'plan', title: '初版分工', description: '联调条件', criteria: '两人核对同一输出', assigneeId: 'mate' };
  const { value: { task } } = await call('owner', path, { action: 'task-create', ...definition });
  await call('owner', path, newRecord({ title: '=SUM(2,2)', version: 'v1 "课堂"', evidenceId: 'own-proof' }));
  await call('owner', path, { action: 'task-edit', taskId: task.id, revision: task.revision, ...definition, title: '更新后的任务' });

  const exportPath = path + '/export';
  await assert.rejects(call(null, exportPath), { status: 401 });
  await assert.rejects(call('outsider', exportPath), { status: 404 });
  await assert.rejects(call('owner', exportPath, { action: 'submit' }), { status: 405 });
  const { status, headers, value } = await call('mate', exportPath);
  assert.equal(status, 200);
  assert.equal(headers['Cache-Control'], 'private, no-store');
  assert.equal(headers['Content-Disposition'], 'attachment; filename="team-prep-alpha.csv"');
  assert.equal(headers['Content-Length'], Buffer.byteLength(value));
  assert(value.startsWith('\uFEFF'));
  assert(value.includes('"更新后的任务"'));
  assert(value.includes('"初版分工","\'=SUM(2,2)","v1 ""课堂"""'));
  assert(!value.includes('测试原文'));
  assert.equal((await call('teacher', exportPath)).value, value);
});
