import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import test from 'node:test';
import { fail } from '../server/http.mjs';
import { handleLearning } from '../server/learning.mjs';
import { atomic, openDatabase } from '../server/storage.mjs';

test('lesson clock credits elapsed seconds once and allocates them across Beijing midnight', async t => {
  const runtime = resolve('.runtime');
  await mkdir(runtime, { recursive: true });
  const directory = await mkdtemp(join(runtime, 'learning-clock-'));
  const db = openDatabase(directory);
  t.after(async () => {
    db.close();
    assert.ok(directory.startsWith(runtime + sep));
    await rm(directory, { recursive: true, force: true });
  });
  const time = Date.parse('2026-12-01T15:59:56.000Z');
  const when = new Date(time).toISOString();
  t.mock.timers.enable({ apis: ['Date'], now: time });
  const user = { id: 'learner', role: 'student' };
  db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?)')
    .run(user.id, 'clock@example.test', '学员', '1234', '工学院', user.role, when, when);
  const lessons = ['first', 'second'].map(id => ({ id }));
  async function ask(action, lessonId, seconds, learnerId = user.id) {
    let response;
    const path = '/api/learn/' + action;
    assert.equal(await handleLearning({
      path, method: 'POST', db, catalog: { lessons, tracks: [] }, needUser: () => user,
      url: new URL(path, 'http://localhost'), body: async () => ({ lessonId, seconds, learnerId }),
      fail, json: item => { response = item; }, transaction: fn => atomic(db, fn),
    }), true);
    return response;
  }

  await ask('start', 'first');
  t.mock.timers.setTime(time + 8000);
  assert.deepEqual(await ask('time', 'first', 8), { seconds: 8, totalSeconds: 8, clockActive: true });
  assert.deepEqual(await ask('time', 'first', 8), { seconds: 0, totalSeconds: 8, clockActive: true });
  assert.deepEqual(db.prepare('SELECT day,seconds FROM learning_daily ORDER BY day').all().map(row => [row.day, row.seconds]),
    [['2026-12-01', 4], ['2026-12-02', 4]]);

  await ask('start', 'second');
  t.mock.timers.setTime(time + 38_000);
  assert.deepEqual(await ask('time', 'first', 10), { seconds: 0, totalSeconds: 8, clockActive: false });
  await assert.rejects(ask('start', 'first', undefined, 'previous-learner'), { status: 409 });
  await assert.rejects(ask('time', 'second', 10, 'previous-learner'), { status: 409 });
  assert.equal(db.prepare('SELECT seconds FROM progress WHERE user_id=? AND lesson_id=?').get(user.id, 'second').seconds, 0);
  await ask('start', 'first');
  assert.deepEqual(await ask('time', 'first', 10), { seconds: 0, totalSeconds: 8, clockActive: true });
  t.mock.timers.setTime(time + 42_000);
  assert.deepEqual(await ask('time', 'first', 4), { seconds: 4, totalSeconds: 12, clockActive: true });
  assert.equal(db.prepare('SELECT SUM(seconds) AS total FROM learning_daily WHERE lesson_id=?').get('first').total, 12);
});
