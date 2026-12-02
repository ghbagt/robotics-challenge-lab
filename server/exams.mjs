import { randomUUID } from 'node:crypto';
import { text } from './http.mjs';
import { runPythonPractice } from './grade.mjs';
import { examQuestionBank } from './exam-bank.mjs';
import { simulateRosmanGait } from '../public/rosman-gait-practice.js';
import { simulateMiniPiMotion } from '../public/minipi-motion-practice.js';
import { inspectTonyPiRows, previewTonyPiRows } from '../public/tonypi-action-practice.js';
import { inspectSixlegSupport } from '../public/sixleg-support-practice.js';

const questionSimulations = new Map([
  ['rosman-gait-v1', simulateRosmanGait],
  ['minipi-plan-v1', source => simulateMiniPiMotion(source, 'normal')],
  ['sixleg-support-v1', inspectSixlegSupport],
  ['tonypi-frames-v1', source => {
    const result = previewTonyPiRows(inspectTonyPiRows(source));
    return {logs:result.lines, failed:!result.valid};
  }]
]);

const legacySimulations = new Map([
  ['rosman-actions:practice:two-steps', 'rosman-gait-v1'],
  ['rosman-actions:practice:continuous-stop', 'rosman-gait-v1'],
  ['minipi-motion:practice:two-segments', 'minipi-plan-v1']
]);

function simulationFor(question) {
  if (question.origin) {
    return question.origin.language === question.language ? questionSimulations.get(question.origin.runtime) : null;
  }
  return question.language === 'python' ? questionSimulations.get(legacySimulations.get(question.bankId)) : null;
}

function runQuestionSimulation(simulate, source) {
  try {
    const result = simulate(source);
    return {status: result.failed ? 'error' : 'completed', output: result.logs.join('\n')};
  } catch (error) {
    return {status:'error', error:error.message};
  }
}

export function initExams(db) {
  db.exec([
    'CREATE TABLE IF NOT EXISTS exams (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, duration INTEGER NOT NULL, questions TEXT NOT NULL, published_at INTEGER, released_at INTEGER, revision INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)',
    'CREATE TABLE IF NOT EXISTS exam_attempts (id TEXT PRIMARY KEY, exam_id TEXT NOT NULL REFERENCES exams(id), user_id TEXT NOT NULL REFERENCES users(id), deadline INTEGER NOT NULL, submitted_at INTEGER, submission_kind TEXT, answers TEXT NOT NULL DEFAULT \'{}\', revision INTEGER NOT NULL DEFAULT 0, scores TEXT, total INTEGER, feedback TEXT, grader_id TEXT REFERENCES users(id), graded_at INTEGER, UNIQUE(exam_id,user_id))',
    'CREATE INDEX IF NOT EXISTS exam_attempts_deadline ON exam_attempts(exam_id,submitted_at,deadline)'
  ].join(';'));
}

export function examAccountCounts(db) {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='exam_attempts'").get()) return new Map();
  const rows = db.prepare(`SELECT a.user_id, COUNT(*) AS submitted,
    COUNT(CASE WHEN e.released_at IS NOT NULL THEN 1 END) AS released
    FROM exam_attempts a JOIN exams e ON e.id=a.exam_id
    WHERE a.submitted_at IS NOT NULL GROUP BY a.user_id`).all();
  return new Map(rows.map(({ user_id, submitted, released }) => [user_id, { submitted, released }]));
}

const normalize = value => value.trim().normalize('NFC');
const teaching = user => ['teacher', 'admin'].includes(user.role);
const asQuestions = exam => JSON.parse(exam.questions);
const choice = question => question.type === 'choice';
const code = question => question.type === 'code';
const state = (exam, now) => exam.published_at === null ? 'draft' : now < exam.starts_at ? 'upcoming' : now >= exam.ends_at ? 'closed' : 'open';

function meta(exam, now) {
  const questions = asQuestions(exam);
  return {
    id: exam.id, title: exam.title, startsAt: exam.starts_at, endsAt: exam.ends_at, duration: exam.duration,
    state: state(exam, now), released: exam.released_at !== null, revision: exam.revision,
    points: questions.reduce((sum, q) => sum + q.points, 0), questionCount: questions.length
  };
}

function validate(input, ctx, previous = []) {
  const {fail} = ctx;
  const title = text(input.title, 120, '考试名称');
  const { startsAt, endsAt, duration } = input;
  if (!Number.isSafeInteger(startsAt) || !Number.isSafeInteger(endsAt) || startsAt < 0 ||
    endsAt <= startsAt || endsAt > Date.UTC(2100, 0, 1)) fail(400, '请填写有效的考试起止时间。');
  if (!Number.isInteger(duration) || duration < 1 || duration > 240 || duration * 60_000 > endsAt - startsAt) {
    fail(400, '限时应为 1–240 分钟，且不超过开放时间。');
  }
  if (!Array.isArray(input.questions) || input.questions.length < 1 || input.questions.length > 24) {
    fail(400, '每场考试需设置 1–24 道题。');
  }
  let bank;
  const questions = input.questions.map((item, index) => {
    if (!item || typeof item !== 'object') fail(400, '题目格式无效。');
    const { type, points } = item;
    if (!Number.isInteger(points) || points < 1 || points > 100) fail(400, '每题分值应为 1–100 的整数。');
    const question = { id: 'q' + (index + 1), type, points, prompt: text(item.prompt, 12000, '题目') };
    let inheritedNote;
    if (item.bankId) {
      if (typeof item.bankId !== 'string' || !/^[a-z0-9_-]+:(practice|assessment):[a-z0-9_-]+$/i.test(item.bankId)) fail(400, '题库编号无效。');
      const requestedRevision = item.bankRevision ?? item.origin?.revision;
      const saved = previous.find(entry => entry.bankId === item.bankId &&
        (requestedRevision === undefined || entry.origin?.revision === requestedRevision));
      question.bankId = item.bankId;
      if (saved) {
        if (saved.origin) question.origin = saved.origin;
        if (saved.starter === item.starter) inheritedNote = saved.studyNote;
      } else {
        bank ??= new Map(examQuestionBank(ctx.catalog).flatMap(lesson => lesson.questions.map(entry => [entry.bankId, entry])));
        const entry = bank.get(item.bankId);
        if (!entry || requestedRevision !== undefined && requestedRevision !== entry.origin.revision) {
          fail(409, '题库来源已更新。请刷新题库并重新选题，已保存的草稿可继续编辑。');
        }
        question.origin = {...entry.origin, ...(entry.runtime ? {runtime:entry.runtime, language:entry.language} : {})};
        if (entry.starter === item.starter) inheritedNote = entry.studyNote;
      }
    }
    const reference = text(item.reference, 8000, '评分参考', false);
    if (reference) question.reference = reference;
    const studyNote = text(item.studyNote ?? inheritedNote, 8000, '考后讲解', false);
    if (studyNote) question.studyNote = studyNote;
    if (type === 'choice') {
      if (!Array.isArray(item.options) || item.options.length < 2 || item.options.length > 8) fail(400, '单选题需要 2–8 个选项。');
      question.options = item.options.map(option => text(option, 240, '选项'));
      if (new Set(question.options).size !== question.options.length || !question.options.includes(item.correct)) {
        fail(400, '单选选项须互不重复，并指定其中一个正确选项。');
      }
      question.correct = item.correct;
    } else if (type === 'blank') {
      if (!Array.isArray(item.accepted) || !item.accepted.length || item.accepted.length > 8) fail(400, '填空题须给出 1–8 个可接受答案。');
      question.accepted = [...new Set(item.accepted.map(value => normalize(text(value, 240, '填空答案'))))];
    } else if (type === 'code') {
      if (!['python', 'bash', 'json'].includes(item.language) || typeof item.starter !== 'string' ||
        item.starter.length > 2000) fail(400, '编程题须指定 Python、Bash 或 JSON，起步代码最多 2000 字。');
      question.language = item.language;
      question.starter = item.starter;
      if (item.allowRun === true && (item.language === 'python' || simulationFor(question))) question.allowRun = true;
    } else if (type !== 'text') fail(400, '请选择单选、填空、简答或编程题。');
    return question;
  });
  return [title, startsAt, endsAt, duration, JSON.stringify(questions)];
}

function submit(db, attempt, questions, at, kind) {
  const answers = JSON.parse(attempt.answers);
  const scores = Object.fromEntries(questions.map(question => {
    const answer = answers[question.id] ?? '';
    const correct = choice(question) ? answer === question.correct : question.accepted?.includes(normalize(answer));
    return [question.id, code(question) || question.type === 'text' ? null : correct ? question.points : 0];
  }));
  const values = Object.values(scores);
  const total = values.includes(null) ? null : values.reduce((sum, score) => sum + score, 0);
  db.prepare('UPDATE exam_attempts SET submitted_at=?, submission_kind=?, scores=?, total=?, revision=revision+1 WHERE id=? AND submitted_at IS NULL')
    .run(at, kind, JSON.stringify(scores), total, attempt.id);
}

function ranks(db, examId) {
  const rows = db.prepare('SELECT a.id, u.name, u.student_id AS studentId, a.total FROM exam_attempts a JOIN users u ON u.id=a.user_id WHERE a.exam_id=? AND a.total IS NOT NULL ORDER BY a.total DESC, a.submitted_at, a.id').all(examId);
  let rank = 0;
  return rows.map((row, index) => {
    if (index === 0 || row.total !== rows[index - 1].total) rank = index + 1;
    return { ...row, rank };
  });
}

function questionStatistics(db, examId, questions) {
  const aggregates = db.prepare([
    'WITH responses AS (',
    " SELECT json_extract(q.value,'$.id') AS questionId, json_extract(q.value,'$.points') AS points,",
    " json_extract(a.answers,'$.' || json_extract(q.value,'$.id')) AS answer,",
    " json_extract(a.scores,'$.' || json_extract(q.value,'$.id')) AS score",
    ' FROM exam_attempts a CROSS JOIN json_each(?) q',
    ' WHERE a.exam_id=? AND a.submitted_at IS NOT NULL',
    ') SELECT questionId,',
    " sum(CASE WHEN trim(coalesce(answer,''),char(9,10,11,12,13,32,160,12288)) <> '' THEN 1 ELSE 0 END) AS answered,",
    ' count(score) AS graded, round(avg(score),2) AS mean,',
    ' sum(CASE WHEN score=points THEN 1 ELSE 0 END) AS fullMarks',
    ' FROM responses GROUP BY questionId'
  ].join('\n')).all(JSON.stringify(questions.map(({id, points}) => ({id,points}))), examId);
  const byId = new Map(aggregates.map(({questionId, ...result}) => [questionId, result]));
  return questions.map(({id, type, points}) => ({
    id, type, points, ...(byId.get(id) ?? {answered:0, graded:0, mean:null, fullMarks:0})
  }));
}

function statistics(db, examId, questions) {
  const rows = ranks(db, examId);
  const counts = db.prepare('SELECT count(*) AS started, count(submitted_at) AS submitted FROM exam_attempts WHERE exam_id=?').get(examId);
  return { ...counts, graded: rows.length, ranks: rows, questions:questionStatistics(db, examId, questions),
    highest: rows[0]?.total ?? null, lowest: rows.at(-1)?.total ?? null,
    mean: rows.length ? Math.round(rows.reduce((sum, row) => sum + row.total, 0) * 100 / rows.length) / 100 : null };
}

function answerSheet(db, exam, row) {
  if (!row) return null;
  const attempt = { id: row.id, deadline: row.deadline, submittedAt: row.submitted_at, submissionKind: row.submission_kind,
    answers: JSON.parse(row.answers), revision: row.revision };
  if (exam.released_at !== null && row.submitted_at !== null) {
    attempt.grade = { scores: JSON.parse(row.scores), total: row.total, feedback: row.feedback,
      rank: ranks(db, exam.id).find(item => item.id === row.id)?.rank ?? null };
  }
  return attempt;
}

function teacherExam(ctx, exam, questions, now, action, attemptId, input) {
  const {method, db, fail, user} = ctx;
  const information = meta(exam, now);
  if (!action && method === 'GET') return {
    ...information, questions, now, statistics: statistics(db, exam.id, questions),
    attempts: db.prepare('SELECT a.id,u.name,u.student_id AS studentId,a.submitted_at AS submittedAt,a.submission_kind AS submissionKind,a.total FROM exam_attempts a JOIN users u ON u.id=a.user_id WHERE a.exam_id=? ORDER BY a.submitted_at,a.id').all(exam.id)
  };
  if (action === 'edit' && method === 'POST') {
    if (information.state !== 'draft' || input.revision !== exam.revision) fail(409, '考卷已更新或已发布，请刷新后检查。');
    db.prepare('UPDATE exams SET title=?,starts_at=?,ends_at=?,duration=?,questions=?,revision=revision+1 WHERE id=?')
      .run(...validate(input, ctx, questions), exam.id);
    return {id: exam.id};
  }
  if (action === 'publish' && method === 'POST') {
    if (information.state !== 'draft' || now >= exam.ends_at || input.revision !== exam.revision) fail(409, '考试已更新、已发布或已截止。');
    db.prepare('UPDATE exams SET published_at=?,revision=revision+1 WHERE id=?').run(now, exam.id);
    return {id: exam.id};
  }
  if (action === 'release' && method === 'POST') {
    if (information.state !== 'closed' || information.released) fail(409, '成绩须在考试截止后发布。');
    const pending = db.prepare('SELECT 1 FROM exam_attempts WHERE exam_id=? AND submitted_at IS NOT NULL AND total IS NULL LIMIT 1').get(exam.id);
    if (pending) fail(409, '请先给全部已提交的试卷评分。');
    db.prepare('UPDATE exams SET released_at=? WHERE id=?').run(now, exam.id);
    return {id: exam.id};
  }
  if (action !== 'attempts' || !attemptId) fail(404, '找不到考试入口。');
  const row = db.prepare('SELECT a.*,u.name,u.student_id AS studentId FROM exam_attempts a JOIN users u ON u.id=a.user_id WHERE a.exam_id=? AND a.id=? AND a.submitted_at IS NOT NULL').get(exam.id, attemptId);
  if (!row) fail(404, '找不到已提交的答卷。');
  if (method === 'GET') return {id: row.id, name: row.name, studentId: row.studentId, questions, answers: JSON.parse(row.answers),
    scores: JSON.parse(row.scores), total: row.total, feedback: row.feedback, revision: row.revision, released: information.released};
  if (method !== 'POST') fail(405, '请求方法无效。');
  if (information.released || input.revision !== row.revision) fail(409, '成绩已发布或答卷已更新。');
  const scores = Object.fromEntries(questions.map(question => {
    const score = input.scores?.[question.id];
    if (!Number.isInteger(score) || score < 0 || score > question.points) fail(400, '每题得分须为 0 至该题满分的整数。');
    return [question.id, score];
  }));
  const total = Object.values(scores).reduce((sum, score) => sum + score, 0);
  const feedback = text(input.feedback, 2000, '评语', false);
  db.prepare('UPDATE exam_attempts SET scores=?,total=?,feedback=?,grader_id=?,graded_at=?,revision=revision+1 WHERE id=?')
    .run(JSON.stringify(scores), total, feedback, user.id, now, attemptId);
  return {id: row.id, total};
}

function studentExam(ctx, exam, questions, now, action, input) {
  const {db, user, method, fail} = ctx;
  const lookup = () => db.prepare('SELECT * FROM exam_attempts WHERE exam_id=? AND user_id=?').get(exam.id, user.id);
  const view = () => ({attempt: answerSheet(db, exam, lookup()), now});
  const row = lookup();
  if (!action && method === 'GET') return {...meta(exam, now), ...view(),
    questions: row ? questions.map(({correct, accepted, reference, bankId, origin, studyNote, ...question}) => {
      if (question.allowRun && simulationFor({bankId, origin, ...question})) question.simulated = true;
      if (exam.released_at !== null && row.submitted_at !== null) {
        if (origin) {
          const {runtime, language, ...course} = origin;
          question.origin = course;
        }
        if (studyNote) question.studyNote = studyNote;
      }
      return question;
    }) : []};
  if (method !== 'POST') fail(404, '找不到考试入口。');
  if (action === 'start') {
    if (!row) {
      if (state(exam, now) !== 'open') fail(409, '考试当前不在开放时间内。');
      db.prepare('INSERT INTO exam_attempts (id,exam_id,user_id,deadline) VALUES (?,?,?,?)')
        .run(randomUUID(), exam.id, user.id, Math.min(now + exam.duration * 60_000, exam.ends_at));
    }
    return view();
  }
  if (action === 'run') {
    if (!row || row.submitted_at !== null || now >= row.deadline) fail(409, '只能在作答期间试运行。');
    const question = questions.find(q => q.id === input.questionId);
    const simulate = question && simulationFor(question);
    if (!question || !code(question) || !question.allowRun || question.language !== 'python' && !simulate) {
      fail(403, '教师未开放本题的试运行。');
    }
    if (typeof input.source !== 'string' || !input.source.trim() || input.source.length > 8000) {
      fail(400, '请输入 1–8000 字的程序或配置。');
    }
    return {id:row.id, simulate};
  }
  if (!['answer', 'submit'].includes(action)) fail(404, '找不到考试入口。');
  if (!row) fail(409, '请先开始考试。');
  if (row.submitted_at !== null) return view();
  if (input.revision !== row.revision) fail(409, '答卷已在另一页面更新，请刷新核对。');
  if (action === 'submit') submit(db, row, questions, now, 'manual');
  else {
    const question = questions.find(q => q.id === input.questionId);
    const {value} = input;
    if (!question || typeof value !== 'string' || value.length > (code(question) || question.type === 'text' ? 8000 : 240) ||
      choice(question) && value && !question.options.includes(value)) fail(400, '答案格式或长度不符合题目要求。');
    const answers = {...JSON.parse(row.answers), [question.id]: value};
    db.prepare('UPDATE exam_attempts SET answers=?,revision=revision+1 WHERE id=?').run(JSON.stringify(answers), row.id);
  }
  return view();
}

export async function handleExams(ctx) {
  const {path, method, db, json, fail, needUser, needTeacher, body, transaction} = ctx;
  if (path !== '/api/exams' && !path.startsWith('/api/exams/')) return false;
  const user = needUser();
  const staff = teaching(user);
  if (path === '/api/exams/bank' && method === 'GET') {
    needTeacher();
    json({lessons:examQuestionBank(ctx.catalog)});
    return true;
  }
  if (path === '/api/exams' && method === 'GET') {
    const rows = user.role === 'admin' ? db.prepare('SELECT * FROM exams ORDER BY created_at DESC,id').all() :
      staff ? db.prepare('SELECT * FROM exams WHERE owner_id=? ORDER BY created_at DESC,id').all(user.id) :
      db.prepare('SELECT * FROM exams WHERE published_at IS NOT NULL ORDER BY starts_at DESC,id').all();
    const now = Date.now();
    json({exams: rows.map(row => meta(row, now)), now});
    return true;
  }
  if (path === '/api/exams' && method === 'POST') {
    needTeacher();
    const id = randomUUID();
    db.prepare('INSERT INTO exams (id,owner_id,title,starts_at,ends_at,duration,questions,created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(id, user.id, ...validate(await body(), ctx), Date.now());
    json({id}, 201);
    return true;
  }
  const match = /^\/api\/exams\/([a-f0-9-]{36})(?:\/(edit|publish|start|answer|run|submit|release|attempts)(?:\/([a-f0-9-]{36}))?)?$/.exec(path);
  if (!match) fail(404, '找不到考试入口。');
  const [, id, action, attemptId] = match;
  if (attemptId && action !== 'attempts') fail(404, '找不到考试入口。');
  const input = method === 'POST' ? await body() : {};
  const result = transaction(() => {
    const exam = db.prepare('SELECT * FROM exams WHERE id=?').get(id);
    if (!exam || (staff ? user.role !== 'admin' && exam.owner_id !== user.id : exam.published_at === null)) fail(404, '找不到考试。');
    const questions = asQuestions(exam);
    const now = Date.now();
    for (const row of db.prepare('SELECT * FROM exam_attempts WHERE exam_id=? AND submitted_at IS NULL AND deadline<=?').all(id, now)) {
      submit(db, row, questions, row.deadline, 'deadline');
    }
    return staff ? teacherExam(ctx, exam, questions, now, action, attemptId, input) : studentExam(ctx, exam, questions, now, action, input);
  });
  if (action === 'run') {
    const outcome = result.simulate ? runQuestionSimulation(result.simulate, input.source) : await runPythonPractice(input.source);
    const current = db.prepare('SELECT deadline,submitted_at FROM exam_attempts WHERE id=?').get(result.id);
    if (!current || current.submitted_at !== null || Date.now() >= current.deadline) fail(409, '试运行已结束，考试时间已到或答卷已提交。');
    if (outcome.status === 'busy') fail(429, '试运行终端正在运行另一份程序，请稍后再试。');
    if (outcome.status === 'unavailable') fail(503, '隔离 Python 暂不可用。');
    json(outcome);
  } else json(result);
  return true;
}
