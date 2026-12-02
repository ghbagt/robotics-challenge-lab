import { randomUUID } from 'node:crypto';
import { atomic } from './storage.mjs';

const eligible = "q.status='answered' AND a.id IS NOT NULL";
const acceptedAnswer = 'LEFT JOIN community_answers a ON a.id=q.answer_id AND a.question_id=q.id';
const decisionFields = `id,answer_id AS answerId,prior_effective AS priorEffective,effective,note,
  actor_name AS actorName,created_at AS createdAt`;
const decision = entry => ({ ...entry, priorEffective: Boolean(entry.priorEffective), effective: Boolean(entry.effective) });

export function initForumExperiences(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS forum_experience_decisions (
    id TEXT PRIMARY KEY, question_id TEXT NOT NULL REFERENCES community_questions(id), answer_id TEXT,
    prior_effective INTEGER NOT NULL CHECK(prior_effective IN(0,1)), effective INTEGER NOT NULL CHECK(effective IN(0,1)),
    actor_id TEXT NOT NULL REFERENCES users(id), actor_name TEXT NOT NULL, note TEXT NOT NULL, created_at TEXT NOT NULL
  ); CREATE INDEX IF NOT EXISTS forum_experience_decisions_question ON forum_experience_decisions(question_id);`);
}

export function countForumExperiences(db) {
  return db.prepare(`SELECT COUNT(*) AS count FROM community_questions q ${acceptedAnswer} WHERE q.effective=1 AND ${eligible}`).get().count;
}

export function readForumExperiences(db) {
  const entries = db.prepare(`SELECT q.id,q.title,q.details,q.track_id,q.status,q.effective AS recordedEffective,q.created_at,u.name,
    (${eligible}) AS eligible, (q.effective=1 AND ${eligible}) AS effective,
    a.id AS acceptedAnswerId,a.details AS accepted_details,author.name AS accepted_author
    FROM community_questions q JOIN users u ON u.id=q.user_id
    ${acceptedAnswer} LEFT JOIN users author ON author.id=a.user_id ORDER BY q.created_at DESC,q.rowid DESC`).all();
  const events = new Map();
  const rows = db.prepare(`SELECT question_id,${decisionFields} FROM forum_experience_decisions ORDER BY rowid DESC`).all();
  for (const { question_id, ...entry } of rows) {
    if (!events.has(question_id)) events.set(question_id, []);
    events.get(question_id).push(decision(entry));
  }
  return entries.map(item => ({ ...item, decisionHistory: events.get(item.id) || [] }));
}

export function decideForumExperience(db, id, payload, operator, fail) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || typeof payload.effective !== 'boolean') {
    fail(400, '请选择认定或撤回有效经验');
  }
  const { expectedDecisionId, effective } = payload;
  if (expectedDecisionId != null && (typeof expectedDecisionId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(expectedDecisionId))) {
    fail(400, '论坛认定版本无效，请刷新后重试');
  }
  if (payload.note !== undefined && typeof payload.note !== 'string') fail(400, '认定说明应为文字');
  const note = (payload.note || '').trim();
  if (note.length > 400) fail(400, '认定说明最多 400 字');
  return atomic(db, () => {
    const question = db.prepare(`SELECT q.effective,(${eligible}) AS eligible,a.id AS acceptedAnswerId
      FROM community_questions q ${acceptedAnswer} WHERE q.id=?`).get(id);
    if (!question) fail(404, '找不到该论坛讨论');
    const latest = db.prepare(`SELECT ${decisionFields} FROM forum_experience_decisions WHERE question_id=? ORDER BY rowid DESC LIMIT 1`).get(id);
    const previous = Boolean(question.effective);
    const expected = typeof expectedDecisionId !== 'undefined';
    if ((expected && expectedDecisionId !== (latest?.id ?? null)) || (!expected && latest && previous !== effective)) {
      fail(409, '这条经验已有新的认定记录，请刷新后再处理');
    }
    if (effective && !question.eligible) fail(409, '采纳本问题的有效回答后可以认定为经验');
    if (previous === effective) return { ok: true, effective, changed: false, decision: latest ? decision(latest) : null };
    const entry = { id: randomUUID(), answerId: question.acceptedAnswerId, priorEffective: previous, effective,
      note, actorName: operator.name || '管理员', createdAt: new Date().toISOString() };
    db.prepare('UPDATE community_questions SET effective=? WHERE id=?').run(Number(effective), id);
    db.prepare(`INSERT INTO forum_experience_decisions (id,question_id,answer_id,prior_effective,effective,actor_id,actor_name,note,created_at)
      VALUES(?,?,?,?,?,?,?,?,?)`).run(entry.id, id, entry.answerId, Number(previous), Number(effective), operator.id, entry.actorName, note, entry.createdAt);
    return { ok: true, effective, changed: true, decision: entry };
  });
}
