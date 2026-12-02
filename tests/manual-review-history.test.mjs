import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { Worker } from 'node:worker_threads';
import { handleCommunity, initCommunity } from '../server/community.mjs';
import { initField } from '../server/field.mjs';
import { videoFiles } from '../server/files.mjs';
import { fail } from '../server/http.mjs';
import { reviewHistory } from '../server/manual-reviews.mjs';
import { openDatabase } from '../server/storage.mjs';

const submittedAt = '2025-01-01T10:00:00.000Z';
const originalRubric = ['核对主机指纹', '记录读取结果', '确认退出会话'];
const first = { id: 'teacher-a', role: 'teacher', name: '现场教师甲' };
const second = { id: 'teacher-b', role: 'teacher', name: '现场教师乙' };
const student = { id: 'student', role: 'student', name: '课程学生' };

function fixture(t) {
  const runtime = resolve('.runtime');
  mkdirSync(runtime, { recursive: true });
  const dir = mkdtempSync(join(runtime, 'manual-review-test-'));
  assert.ok(dir.startsWith(runtime + sep));
  const db = openDatabase(dir);
  t.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });
  initField(db);
  initCommunity(db);
  for (const user of [first, second, student]) {
    db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?)').run(user.id, user.id + '@example.test',
      user.name, user.id, '测试学院', user.role, submittedAt, submittedAt);
  }
  const catalog = {
    lessons: [{ id: 'ssh', title: 'SSH 验收', rubric: originalRubric },
      { id: 'video-lesson', title: '实机验收', rubric: ['动作完成', '安全停车'] }]
  };
  const video = videoFiles(db, dir);
  function addSubmission(id, options = {}) {
    const { kind = 'operation', rubric = originalRubric, checks = [], status = 'pending',
      feedback = '等待教师或助教审核', reviewedAt = null } = options;
    const fileKey = kind === 'video' ? id + '.mp4' : null;
    if (fileKey) writeFileSync(join(dir, 'videos', fileKey), 'Synthetic video bytes for storage transitions.');
    db.prepare(`INSERT INTO submissions
      (id,user_id,lesson_id,kind,status,answer,file_name,file_key,feedback,created_at,reviewed_at,grading_version,rubric_snapshot,rubric_checks)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, student.id, kind === 'video' ? 'video-lesson' : 'ssh',
      kind, status, kind === 'operation' ? '提交摘要' : null, fileKey, fileKey, feedback, submittedAt, reviewedAt,
      'rubric-2025', rubric === null ? null : JSON.stringify(rubric), JSON.stringify(checks));
  }
  async function request(path, body, user = first, videoAvailable = video.available) {
    const page = new URL(path, 'http://local');
    let result;
    const used = await handleCommunity({
      db, catalog, settings: {}, method: body === undefined ? 'GET' : 'POST', path: page.pathname, url: page,
      body: async () => body, fail,
      needTeacher() { if (user.role !== 'teacher') fail(403, '需要教师权限'); return user; },
      videoAvailable, changeVideoArchive: (key, archived) => video.changeArchive(key, archived),
      json(value) { result = value; }
    });
    assert.equal(used, true);
    return result;
  }
  return { db, dir, catalog, addSubmission, request, video };
}

test('the handoff video requires a valid replay note before storing media', async (t) => {
  const { db, dir, video } = fixture(t);
  const lesson = { id: 'rookie-reproduce', kind: 'video', rubric: ['同一输入可以复跑'] };
  const fixtureMedia = Buffer.concat([Buffer.from('1a45dfa3', 'hex'), Buffer.alloc(24)]);
  let result;
  function upload(note) {
    const req = Readable.from([fixtureMedia]);
    req.headers = note === undefined ? {} : { 'x-lab-replay-notes': note };
    return video.upload({ req, settings: { maxVideoMB: 1 }, fail,
      json(data, status) { result = { ...data, httpStatus: status }; } }, student, lesson, 'handoff.webm');
  }

  for (const note of [undefined, encodeURIComponent('  '), '%', encodeURIComponent('字'.repeat(601))]) {
    await assert.rejects(upload(note), { status: 400 });
  }
  assert.equal(db.prepare('SELECT count(*) AS n FROM submissions').get().n, 0);
  assert.deepEqual(readdirSync(join(dir, 'videos')), ['archive']);

  const note = '固定版本及环境\n基线与变体的实际命令\n队友在新目录复跑';
  await upload(encodeURIComponent(note));
  assert.equal(result.httpStatus, 201);
  assert.equal(result.status, 'pending');
  const stored = db.prepare('SELECT answer,file_key FROM submissions WHERE id=?').get(result.id);
  assert.equal(stored.answer, note);
  assert.equal(video.available(stored.file_key), true);
});

test('return notes, unchecked rubric points and earlier teacher identity survive later review', async (t) => {
  const { db, catalog, addSubmission, request } = fixture(t);
  const id = 'operation-first';
  const path = '/api/admin/reviews/' + id;
  addSubmission(id);
  await assert.rejects(request(path, { status: 'rejected', checks: [0] }), { status: 400 });
  await assert.rejects(request(path, { status: 'rejected', checks: [0], feedback: '请重新提交。' }), { status: 400 });
  await assert.rejects(request(path, { status: 'passed', checks: [0] }), { status: 400 });
  await assert.rejects(request(path, { status: 'passed', checks: [0, 1, 2] }, student), { status: 403 });
  assert.deepEqual(reviewHistory(db, id), []);

  const note = '补录读取练习文件的输出，并展示退出到本机终端。';
  await request(path, { status: 'rejected', feedback: note, checks: [0], expectedReviewId: '' });
  const firstReview = reviewHistory(db, id)[0];
  assert.equal(firstReview.previousStatus, 'pending');
  assert.equal(firstReview.feedback, note);
  assert.deepEqual(firstReview.unchecked, originalRubric.slice(1));
  assert.equal(firstReview.gradingVersion, 'rubric-2025');

  db.prepare("UPDATE users SET name=? WHERE id=?").run('姓名更新后的教师', first.id);
  catalog.lessons[0].rubric = ['新版量表'];
  await request(path, { status: 'passed', feedback: '补测项目齐全', checks: [2, 0, 1, 1], expectedReviewId: firstReview.id }, second);
  await assert.rejects(request(path, { status: 'rejected', checks: [], feedback: '旧页面发起的一次补测说明', expectedReviewId: firstReview.id }),
    { status: 409 });

  const pane = await request('/api/admin?section=reviews');
  const item = pane.reviews.find(review => review.id === id);
  assert.equal(item.status, 'passed');
  assert.equal(item.reviewer_name, second.name);
  assert.deepEqual(item.reviewHistory.map(event => [event.previousStatus, event.status]),
    [['rejected', 'passed'], ['pending', 'rejected']]);
  assert.equal(item.reviewHistory[1].reviewerName, first.name);
  assert.deepEqual(item.reviewHistory[0].rubric, originalRubric);
  assert.deepEqual(item.reviewHistory[0].checks, [0, 1, 2]);
  assert.deepEqual(item.reviewHistory[1].unchecked, originalRubric.slice(1));
  assert.equal(db.prepare("SELECT status FROM progress WHERE user_id=? AND lesson_id='ssh'").get(student.id).status, 'passed');
});

test('legacy latest reviews are recorded once and earlier observations remain intact', async (t) => {
  const { db, addSubmission, request } = fixture(t);
  const id = 'legacy-review';
  const oldFeedback = '等待补充日志中的读取结果。';
  addSubmission(id, { status: 'rejected', feedback: oldFeedback, rubric: null, checks: [0], reviewedAt: submittedAt });
  db.prepare('INSERT INTO community_review_operators VALUES(?,?,?)').run(id, first.id, submittedAt);
  initCommunity(db);
  initCommunity(db);
  const [legacy] = reviewHistory(db, id);
  assert.equal(reviewHistory(db, id).length, 1);
  assert.equal(legacy.legacy, true);
  assert.equal(legacy.previousStatus, null);
  assert.equal(legacy.feedback, oldFeedback);
  assert.deepEqual(legacy.rubric, []);

  await request('/api/admin/reviews/' + id, { status: 'passed', checks: [0, 1, 2], expectedReviewId: legacy.id }, second);
  initCommunity(db);
  const history = reviewHistory(db, id);
  assert.equal(history.length, 2);
  assert.equal(history[0].legacy, false);
  assert.deepEqual(history[0].rubric, originalRubric);
  assert.deepEqual(history[1], legacy);
});

test('an archive storage failure rolls back both the decision and physical file move', async (t) => {
  const { db, dir, addSubmission, request } = fixture(t);
  const id = 'video-review';
  const path = '/api/admin/reviews/' + id;
  addSubmission(id, { kind: 'video', rubric: ['动作完成', '安全停车'] });
  const original = join(dir, 'videos', id + '.mp4');
  const archived = join(dir, 'videos', 'archive', id + '.mp4');
  db.exec(`CREATE TRIGGER temporary_archive_failure BEFORE UPDATE OF file_key ON submissions
    WHEN NEW.file_key LIKE 'archive/%' BEGIN SELECT RAISE(ABORT, 'test archive storage failure'); END`);
  await assert.rejects(request(path, { status: 'passed', checks: [0, 1], archived: true }), /test archive storage failure/);
  assert.equal(existsSync(original), true);
  assert.equal(existsSync(archived), false);
  assert.equal(db.prepare('SELECT status FROM submissions WHERE id=?').get(id).status, 'pending');
  assert.deepEqual(reviewHistory(db, id), []);
  assert.equal(db.prepare('SELECT 1 FROM community_review_operators WHERE submission_id=?').get(id), undefined);

  db.exec('DROP TRIGGER temporary_archive_failure');
  await request(path, { status: 'passed', checks: [0, 1], archived: true });
  assert.equal(existsSync(archived), true);
  await request(path, { status: 'rejected', checks: [0], archived: false, feedback: '重新录制能辨认停车位置的视频。' });
  assert.equal(existsSync(original), true);
  assert.deepEqual(reviewHistory(db, id).map(row => [row.previousArchived,row.archived]), [[true,false],[false,true]]);
});

test('a concurrent media clearance is visible to the writer before review can change the verdict', async (t) => {
  const { db, dir, addSubmission, request } = fixture(t);
  const id = 'video-expired';
  addSubmission(id, { kind: 'video', rubric: ['动作完成', '安全停车'] });
  const worker = new Worker(`
    const { parentPort, workerData } = require('node:worker_threads');
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(workerData.file);
    db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE;');
    db.prepare("UPDATE submissions SET file_key=NULL,deleted_at=?,status='expired' WHERE id=?").run(workerData.at,workerData.id);
    parentPort.postMessage('holding');
    parentPort.once('message', () => {
      setTimeout(() => { db.exec('COMMIT'); db.close(); parentPort.postMessage('committed'); }, 50);
    });
  `, { eval: true, workerData: { file: join(dir, 'lab.sqlite'), at: submittedAt, id } });
  try {
    assert.deepEqual(await once(worker, 'message'), ['holding']);
    assert.equal(db.prepare('SELECT status FROM submissions WHERE id=?').get(id).status, 'pending');
    const committed = once(worker, 'message');
    worker.postMessage('release');
    await assert.rejects(request('/api/admin/reviews/' + id, { status: 'passed', checks: [0, 1] }), { status: 409 });
    assert.deepEqual(await committed, ['committed']);
    assert.deepEqual(reviewHistory(db, id), []);
    assert.equal(db.prepare('SELECT status FROM submissions WHERE id=?').get(id).status, 'expired');
  } finally {
    await worker.terminate();
  }
});

test('empty and linked video paths cannot qualify for an instructor pass', async t => {
  const { db, dir, addSubmission, request, video } = fixture(t);
  const id = 'non-regular-review';
  addSubmission(id, { kind:'video', rubric:['核对拍摄证据'] });
  const path = join(dir,'videos',id+'.mp4');
  const review = () => request('/api/admin/reviews/'+id, { status:'passed', checks:[0] });
  writeFileSync(path, Buffer.alloc(0));
  assert.equal(video.available(id+'.mp4'), false);
  await assert.rejects(review(), { status:409 });
  rmSync(path);
  const original = join(dir,'videos','isolated-reference.mp4');
  writeFileSync(original,'Synthetic local reference bytes.');
  try { symlinkSync(original,path,'file'); }
  catch (error) {
    if (process.platform !== 'win32' || !['EPERM','EACCES'].includes(error.code)) throw error;
    const junctionTarget = join(dir,'linked-directory');
    mkdirSync(junctionTarget);
    symlinkSync(junctionTarget,path,'junction');
  }
  assert.equal(video.available(id+'.mp4'), false);
  await assert.rejects(review(), { status:409 });
  assert.equal(db.prepare('SELECT status FROM submissions WHERE id=?').get(id).status, 'pending');
  assert.deepEqual(reviewHistory(db,id), []);
});

test('original availability is checked again on the archived path before approval commits', async t => {
  const { db, dir, addSubmission, request, video } = fixture(t);
  const id = 'original-unreadable-during-review';
  addSubmission(id, { kind:'video', rubric:['核对原始拍摄条件'] });
  const original = id+'.mp4';
  const archive = 'archive/'+original;
  const probes = [];
  const temporarilyUnavailable = key => {
    probes.push(key);
    assert.equal(video.available(key), true);
    return key !== archive;
  };
  await assert.rejects(request('/api/admin/reviews/'+id, { status:'passed', checks:[0], archived:true }, first, temporarilyUnavailable),
    { status:409 });
  assert.deepEqual(probes,[original,archive]);
  assert.equal(existsSync(join(dir,'videos',original)),true);
  assert.equal(existsSync(join(dir,'videos',archive)),false);
  assert.deepEqual({ ...db.prepare('SELECT status,archived,file_key FROM submissions WHERE id=?').get(id) },
    { status:'pending',archived:0,file_key:original });
  assert.deepEqual(reviewHistory(db,id),[]);
  await request('/api/admin/reviews/'+id,{ status:'passed',checks:[0],archived:true });
  assert.equal(existsSync(join(dir,'videos',archive)),true);
  assert.equal(reviewHistory(db,id)[0].status,'passed');
});
