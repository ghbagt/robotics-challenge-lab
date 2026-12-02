import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { reviewInbox } from '../server/review-inbox.mjs';

test('review progress keeps distinct device outcomes and avoids linking incompatible historical results', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE submissions(id,user_id,lesson_id,kind,status,feedback,created_at,reviewed_at,grading_version,file_key,deleted_at,answer,rubric_snapshot,rubric_checks);
    CREATE TABLE field_submissions(submission_id,model);
    CREATE TABLE learning_routes(user_id,track_id,lesson_id,updated_at);
  `);
  const insert = db.prepare('INSERT INTO submissions (id,user_id,lesson_id,kind,status,feedback,created_at,reviewed_at) VALUES(?,?,?,?,?,?,?,?)');
  const add = (id, lesson, status, day, model, user = 'student', kind = 'video') => {
    const time = '2026-10-' + String(day).padStart(2, '0') + 'T13:00:00Z';
    insert.run(id, user, lesson, kind, status, '反馈 ' + id, time, status === 'pending' ? null : time);
    if (model) db.prepare('INSERT INTO field_submissions VALUES(?,?)').run(id, model);
  };
  const catalog = {
    lessons: [
      { id: 'hardware-video', title: '上机', kind: 'video' },
      { id: 'slalom-video', title: '绕桩', kind: 'video' },
      { id: 'ssh', title: '连接验收', kind: 'operation' }
    ],
    tracks: [
      { id: 'mini', title: 'Mini Pi+ 路线', models: ['Mini Pi+'], lessons: ['hardware-video'] },
      { id: 'rosman', title: 'ROSMan 路线', models: ['ROSMan'], lessons: ['hardware-video'] },
      { id: 'slalom', title: '绕桩赛', models: ['Mini Pi+'], lessons: ['slalom-video'] },
      { id: 'foundation', title: '通用工具', lessons: ['ssh'] }
    ]
  };
  db.prepare('INSERT INTO learning_routes VALUES(?,?,?,?)').run('student', 'mini', 'hardware-video', '2026-10-10T10:00:00Z');
  add('mini-pass', 'hardware-video', 'passed', 4, 'Mini Pi+');
  add('mini-older-return', 'hardware-video', 'rejected', 2, ' MiniPi+ ');
  add('ros-old-return', 'hardware-video', 'rejected', 5, 'ROSMan');
  add('ros-current-return', 'hardware-video', 'rejected', 6, 'ros man');
  add('incompatible', 'slalom-video', 'passed', 7, 'ROSMan');
  add('legacy-without-model', 'hardware-video', 'passed', 1);
  add('other-student-proof', 'hardware-video', 'rejected', 8, 'ROSMan', 'other');
  add('ssh-pending', 'ssh', 'pending', 4, null, 'student', 'operation');
  add('auto-result', 'ssh', 'rejected', 8, null, 'student', 'auto');

  const result = reviewInbox(db, catalog, 'student');
  assert.deepEqual(result.map(({ id, trackId, historyOnly }) => [id, trackId, historyOnly]), [
    ['ros-current-return', 'rosman', false],
    ['ssh-pending', 'foundation', false],
    ['mini-pass', 'mini', false],
    ['incompatible', null, true],
    ['legacy-without-model', null, true]
  ]);
  assert.equal(result[0].feedback, '反馈 ros-current-return');
  assert.equal(result[0].lessonTitle, '上机');
  assert.deepEqual(reviewInbox(db, catalog, 'unknown'), []);
});

test('the next pending attempt retains only its immediate matched return, original rubric and own available evidence', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`CREATE TABLE submissions(id,user_id,lesson_id,kind,status,feedback,created_at,reviewed_at,grading_version,file_key,deleted_at,answer,rubric_snapshot,rubric_checks);
    CREATE TABLE field_submissions(submission_id,model); CREATE TABLE learning_routes(user_id,track_id,lesson_id,updated_at);`);
  const currentLesson = { id:'hardware-video', title:'真机验收', kind:'video', rubric:['新教案要求'] };
  const catalog = { lessons:[currentLesson], tracks:[{ id:'mini', title:'Mini Pi+ 路线', models:['Mini Pi+'], lessons:[currentLesson.id] }] };
  const put = db.prepare('INSERT INTO submissions VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const add = (id, day, status, options={}) => {
    const at = '2026-10-' + String(day).padStart(2,'0') + 'T00:00:00Z';
    put.run(id,options.user || 'owner',options.lesson || currentLesson.id,options.kind || 'video',status,
      '以原始要求核对 '+id,at,status==='pending'?null:at,options.version || 'manual-video-v1',options.file ?? null,
      options.deleted ? at : null,options.answer ?? null,options.rubric ?? null,options.checks ?? null);
    if (options.model) db.prepare('INSERT INTO field_submissions VALUES(?,?)').run(id,options.model);
  };
  add('return', 5, 'rejected', { model:' MiniPi+ ', file:'active.mp4', rubric: '["核对工位","补测安全停机"]', checks:'[0]' });
  add('retry', 7, 'pending', { model:'Mini Pi+', version:'author-new', file:'replacement.mp4' });
  add('unrelated-device', 6, 'rejected', { model:'ROSMan', file:'gone.mp4', deleted:true, rubric:'["保留测量日志"]', checks:'[]' });
  add('old-operation', 3, 'rejected', { kind:'operation', lesson:'old-connect', answer:'private original operation', rubric:'["未建立历史快照"]' });
  add('other-owner', 8, 'rejected', { model:'Mini Pi+', file:'other.mp4', user:'other' });
  const opts={videoAvailable: key => ['active.mp4','replacement.mp4','other.mp4','gone.mp4'].includes(key)};
  const result=reviewInbox(db,catalog,'owner',opts);
  const retry=result.find(row=>row.id==='retry');
  assert.equal(retry.trackId,'mini');
  assert.equal(retry.gradingVersion,'author-new');
  assert.equal(retry.hasFile,true);
  assert.equal(retry.priorReturn.id,'return');
  assert.equal(retry.priorReturn.gradingVersion,'manual-video-v1');
  assert.equal(retry.priorReturn.hasFile,true);
  assert.deepEqual(retry.priorReturn.unchecked,['补测安全停机']);
  const history=result.find(row=>row.id==='unrelated-device');
  assert.equal(history.historyOnly,true);
  assert.equal(history.hasFile,false);
  assert.deepEqual(history.unchecked,['保留测量日志']);
  const operation=result.find(row=>row.id==='old-operation');
  assert.equal(operation.historyOnly,true);
  assert.equal(operation.hasAnswer,true);
  assert.deepEqual(operation.unchecked,[]);
  assert.doesNotMatch(JSON.stringify(result),/private original|active\.mp4|other-owner|新教案要求/);
  add('intervening-pass', 6, 'passed', { model:'Mini Pi+' });
  assert.equal(reviewInbox(db,catalog,'owner',opts).find(row=>row.id==='retry').priorReturn,undefined);
});
