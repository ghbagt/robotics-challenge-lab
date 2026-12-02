import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { handleExams, initExams } from '../server/exams.mjs';
import { fail } from '../server/http.mjs';
import { atomic } from '../server/storage.mjs';

test('exam ownership, saved answers, deadlines and release are enforced separately from lesson grades', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY, name TEXT, student_id TEXT)');
  initExams(db);
  initExams(db);
  const teacher = {id:'teacher', role:'teacher'};
  const otherTeacher = {id:'other', role:'teacher'};
  const one = {id:'one', role:'student'};
  const two = {id:'two', role:'student'};
  const three = {id:'three', role:'student'};
  for (const user of [teacher, otherTeacher, one, two, three]) {
    db.prepare('INSERT INTO users VALUES(?,?,?)').run(user.id, 'Fixture', user.id);
  }
  async function request(user, path, input) {
    let response;
    await handleExams({
      user, path, method: input === undefined ? 'GET' : 'POST', db, fail,
      body: async () => input, transaction: action => atomic(db, action),
      needUser: () => user ?? fail(401, 'Login'),
      needTeacher: () => user?.role === 'teacher' ? user : fail(403, 'Teacher'),
      json: value => { response = value; }
    });
    return response;
  }
  const base = '/api/exams';
  const now = Date.now();
  const configuration = {
    title:'Robot basics', startsAt:now + 10_000, endsAt:now + 121_000, duration:1,
    questions:[
      {type:'choice',prompt:'Choose a type',points:10,options:['Twist','Image'],correct:'Twist'},
      {type:'blank',prompt:'File listing',points:5,accepted:['ls']},
      {type:'code',prompt:'Write a function',points:15,language:'python',starter:'def run():'}
    ]
  };
  await assert.rejects(request(null,base), {status:401});
  await assert.rejects(request(one,base,configuration), {status:403});
  const {id} = await request(teacher,base,configuration);
  const path = base + '/' + id;
  await assert.rejects(request(one,path), {status:404});
  await assert.rejects(request(otherTeacher,path), {status:404});
  await request(teacher,path+'/publish',{revision:0});
  await assert.rejects(request(one,path+'/start',{}), {status:409});
  assert.deepEqual((await request(one,path)).questions,[]);
  db.prepare('UPDATE exams SET starts_at=? WHERE id=?').run(now - 1000,id);
  const started = await request(one,path+'/start',{});
  assert.equal((await request(one,path+'/start',{})).attempt.id,started.attempt.id);
  assert.equal((await request(one,path)).questions[0].correct,undefined);
  assert.equal((await request(one,path)).questions[1].accepted,undefined);
  const save = (user, answer, questionId, revision) =>
    request(user,path+'/answer',{questionId,value:answer,revision});
  const first = await save(one,'Twist','q1',0);
  await assert.rejects(save(one,'ls','q2',0), {status:409});
  const second = await save(one,' ls ','q2',first.attempt.revision);
  const third = await save(one,'def run():\n    return 8','q3',second.attempt.revision);
  const done = await request(one,path+'/submit',{revision:third.attempt.revision});
  assert.equal(done.attempt.grade,undefined);
  const reviewPath = path+'/attempts/';
  await assert.rejects(request(two,reviewPath+done.attempt.id), {status:404});
  const review = await request(teacher,reviewPath+done.attempt.id);
  assert.deepEqual(review.scores,{q1:10,q2:5,q3:null});
  const partial = (await request(teacher,path)).statistics.questions;
  assert.deepEqual(partial.map(q=>[q.answered,q.graded,q.mean,q.fullMarks]), [[1,1,10,1],[1,1,5,1],[1,0,null,0]]);
  await assert.rejects(request(teacher,reviewPath+done.attempt.id,{revision:review.revision,scores:{q1:10,q2:5,q3:16}}), {status:400});
  await request(teacher,reviewPath+done.attempt.id,{revision:review.revision,scores:{q1:10,q2:5,q3:13}});
  const tied = (await request(two,path+'/start',{})).attempt;
  const timed = (await request(three,path+'/start',{})).attempt;
  await request(two,path+'/submit',{revision:tied.revision});
  const tieReview = await request(teacher,reviewPath+tied.id);
  await request(teacher,reviewPath+tied.id,{revision:tieReview.revision,scores:{q1:10,q2:5,q3:13}});
  const cutoff = Date.now()-500;
  db.prepare('UPDATE exam_attempts SET deadline=? WHERE id=?').run(cutoff,timed.id);
  db.prepare('UPDATE exams SET ends_at=? WHERE id=?').run(cutoff,id);
  const expired = await save(three,'Twist','q1',0);
  assert.equal(expired.attempt.submissionKind,'deadline');
  assert.deepEqual(expired.attempt.answers,{});
  await assert.rejects(request(teacher,path+'/release',{}), {status:409});
  const expiredReview = await request(teacher,reviewPath+timed.id);
  await request(teacher,reviewPath+timed.id,{revision:expiredReview.revision,scores:{q1:0,q2:0,q3:0}});
  await request(teacher,path+'/release',{});
  const results = await request(teacher,path);
  assert.deepEqual(results.statistics.ranks.map(row => [row.rank,row.total]), [[1,28],[1,28],[3,0]]);
  assert.equal(results.statistics.mean,18.67);
  assert.deepEqual(results.statistics.questions.map(q=>[q.answered,q.graded,q.mean,q.fullMarks]),
    [[1,3,6.67,2],[1,3,3.33,2],[1,3,8.67,0]]);
  const student = await request(one,path);
  assert.equal(student.attempt.grade.rank,1);
  assert.equal(student.statistics,undefined);
  await assert.rejects(request(teacher,reviewPath+done.attempt.id,{revision:review.revision,scores:{q1:0,q2:0,q3:0}}), {status:409});
});

test('exam drafts pin bank provenance and show saved study notes only after results release', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY, name TEXT, student_id TEXT)');
  initExams(db);
  const teacher = {id:'teacher',role:'teacher'};
  const student = {id:'student',role:'student'};
  for (const user of [teacher,student]) db.prepare('INSERT INTO users VALUES(?,?,?)').run(user.id, user.id, user.id);
  const lessonId = 'tonypi-actions';
  const catalog = {tracks:[{id:'tonypi',title:'TonyPi Pro',lessons:[lessonId]}], lessons:[{
    id:lessonId, title:'原动作表课程', kind:'auto', assessmentRevision:'lesson-1',
    assessment:{type:'choice',options:['第一项','第二项'],expected:'第一项'}
  },{id:'sixleg-walk',title:'六足步态',kind:'auto',devicePracticeVersion:'sixleg-support-v1'}]};
  async function request(user, path, input) {
    let response;
    await handleExams({user,path,method:input === undefined ? 'GET' : 'POST',db,catalog,fail,
      body:async () => input, transaction:action => atomic(db, action), needUser:() => user,
      needTeacher:() => user.role === 'teacher' ? user : fail(403,'Teacher'), json:value => { response = value; }});
    return response;
  }
  const base = '/api/exams';
  const bank = async () => (await request(teacher,base+'/bank')).lessons[0].questions;
  await assert.rejects(request(student,base+'/bank'), {status:403});
  const firstVersion = await bank();
  const fromBank = firstVersion.find(q => q.bankId.endsWith(':second-servo'));
  const other = firstVersion.find(q => q.type === 'choice');
  const sixleg = (await request(teacher,base+'/bank')).lessons.find(lesson => lesson.id === 'sixleg-walk').questions
    .find(q => q.bankId.endsWith(':support-observation'));
  assert.equal(fromBank.origin.trackId,'tonypi');
  assert.match(fromBank.origin.revision,/^[a-f0-9]{64}$/);
  const now = Date.now();
  const configuration = {title:'Versioned robot exam', startsAt:now-1000, endsAt:now+120000, duration:1,
    questions:[{...fromBank,allowRun:true},other,{...sixleg,allowRun:true}]};
  const {id} = await request(teacher,base,configuration);
  const path = base+'/'+id;
  const snapshot = (await request(teacher,path)).questions[0];
  assert.equal(snapshot.origin.runtime,'tonypi-frames-v1');
  const [changedLesson] = catalog.lessons;
  changedLesson.title = '新动作表课程';
  changedLesson.assessmentRevision = 'lesson-2';
  assert.notEqual((await bank())[fromBank.origin.order-1].origin.revision,fromBank.origin.revision);
  await assert.rejects(request(teacher,base,configuration), {status:409});
  const intro = '这份试卷的补充讲解';
  await request(teacher,path+'/edit',{...configuration,revision:0,questions:[other,{...snapshot, points:15, studyNote:intro},{...sixleg,allowRun:true}]});
  const draft = await request(teacher,path);
  assert.equal(draft.questions[1].origin.title,'原动作表课程');
  assert.equal(draft.questions[1].origin.revision,snapshot.origin.revision);
  await request(teacher,path+'/publish',{revision:1});
  await assert.rejects(request(teacher,path+'/edit',{...configuration,revision:2}), {status:409});
  const attempt = (await request(student,path+'/start',{})).attempt;
  const [choice,local,support] = (await request(student,path)).questions;
  assert.equal(choice.correct,undefined);
  assert.equal(local.simulated,true);
  assert.equal(local.origin,undefined);
  assert.equal(local.studyNote,undefined);
  assert.equal(local.reference,undefined);
  const trial = await request(student,path+'/run',{questionId:local.id,source:local.starter});
  assert.match(trial.output,/总时长 1000 ms/);
  assert.doesNotMatch(trial.output,/独立练习通过/);
  const malformed = await request(student,path+'/run',{questionId:local.id,source:'{oops'});
  assert.equal(malformed.status,'error');
  assert.equal(support.simulated,true);
  assert.equal(support.reference,undefined);
  const observation = JSON.parse(support.starter);
  observation.frames[0].projection_mm[0] = -51;
  const fit = await request(student,path+'/run',{questionId:support.id,source:JSON.stringify(observation)});
  assert.equal(fit.status,'completed');
  assert.match(fit.output,/-6 mm · clear_outside/);
  assert.doesNotMatch(fit.output,/只改指定/);
  await request(student,path+'/submit',{revision:attempt.revision});
  assert.equal((await request(student,path)).questions[1].studyNote,undefined);
  await assert.rejects(request(student,path+'/run',{questionId:local.id,source:local.starter}), {status:409});
  const review = path+'/attempts/'+attempt.id;
  const teacherView = await request(teacher,review);
  assert.equal(teacherView.questions[1].reference,snapshot.reference);
  assert.equal(teacherView.questions[1].origin.lessonVersion,'lesson-1');
  await request(teacher,review,{revision:teacherView.revision,scores:{q1:8,q2:14,q3:7}});
  db.prepare('UPDATE exams SET ends_at=? WHERE id=?').run(Date.now()-1,id);
  await request(teacher,path+'/release',{});
  const released = await request(student,path);
  assert.equal(released.attempt.grade.total,29);
  assert.equal(released.questions[1].studyNote,intro);
  assert.equal(released.questions[1].origin.revision,snapshot.origin.revision);
  assert.equal(released.questions[1].origin.runtime,undefined);
  assert.equal(released.questions[1].reference,undefined);
  assert.equal(released.questions[0].correct,undefined);
  assert.match(released.questions[2].studyNote,/observation_error_mm/);
});
