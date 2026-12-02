import { randomUUID } from 'node:crypto';
import { text } from './http.mjs';
import { atomic } from './storage.mjs';

export function initPlatformFeedback(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS community_feedback_replies (
      feedback_id TEXT NOT NULL REFERENCES community_feedback(id),
      revision INTEGER NOT NULL CHECK(revision>=0),
      response TEXT NOT NULL,
      recorded_at TEXT,
      operator_id TEXT REFERENCES users(id),
      operator_name TEXT,
      PRIMARY KEY(feedback_id,revision)
    );
    CREATE INDEX IF NOT EXISTS community_feedback_owner ON community_feedback(user_id,created_at DESC);
  `);
}

export function readPlatformFeedback(db, userId) {
  const staff = userId === undefined;
  const scope = staff ? '' : ' WHERE f.user_id=?';
  const args = staff ? [] : [userId];
  const rows = db.prepare(`SELECT f.*${staff ? ',u.name,r.operator_name' : ''},
      r.revision AS reply_revision,r.response AS reply_text,r.recorded_at FROM community_feedback f
    LEFT JOIN community_feedback_replies r ON r.feedback_id=f.id
    ${staff ? 'JOIN users u ON u.id=f.user_id' : ''}${scope}
    ORDER BY ${staff ? "f.state='open' DESC," : ''}f.created_at DESC,f.rowid DESC,r.revision DESC`).all(...args);
  return [...Map.groupBy(rows, item => item.id).values()].map(entries => {
    const item = entries[0];
    const history = entries.filter(reply => reply.reply_revision !== null).map(reply => ({
      revision: reply.reply_revision, response: reply.reply_text, recordedAt: reply.recorded_at,
      legacy: reply.reply_revision === 0, ...(staff ? { operatorName: reply.operator_name } : {}),
    }));
    if (!history.length && item.response) history.push({ revision: 0, response: item.response, recordedAt: item.resolved_at, legacy: true });
    return { id: item.id, category: item.category, details: item.details, state: item.state, response: item.response,
      createdAt: item.created_at, resolvedAt: item.resolved_at, revision: item.reply_revision || 0, history,
      ...(staff ? { name: item.name, user_id: item.user_id, created_at: item.created_at, resolved_at: item.resolved_at } : {}) };
  });
}

export function openPlatformFeedback(db, user, payload) {
  const category = text(payload?.category, 30, '反馈类型');
  const details = text(payload?.details, 4000, '反馈内容');
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  db.prepare('INSERT INTO community_feedback (id,user_id,category,details,created_at) VALUES (?,?,?,?,?)')
    .run(id, user.id, category, details, createdAt);
  return { ok: true, id, category, createdAt };
}

export function replyToPlatformFeedback(ctx, id, payload, operator) {
  const { db, fail } = ctx;
  const response = text(payload?.response, 2000, '处理回复');
  const given = payload.revision;
  const expected = typeof given === 'string' && /^\d+$/.test(given) ? Number(given) : given;
  if (expected !== undefined && (!Number.isSafeInteger(expected) || expected < 0)) fail(400, '反馈回复版本不正确');
  return atomic(db, () => {
    const item = db.prepare('SELECT id,state,response,resolved_at FROM community_feedback WHERE id=?').get(id);
    if (!item) fail(404, '未找到该反馈');
    const latest = db.prepare('SELECT * FROM community_feedback_replies WHERE feedback_id=? ORDER BY revision DESC LIMIT 1').get(id);
    const revision = latest?.revision || 0;
    if ((expected ?? 0) !== revision || (expected === undefined && item.state !== 'open')) {
      if (expected === revision - 1 && latest?.operator_id === operator.id && latest.response === response) {
        return { ok: true, id, revision, resolvedAt: latest.recorded_at };
      }
      fail(409, '已有新的回复。请查看最新记录后再保存。');
    }
    if (item.state === 'closed' && item.response === response) {
      return { ok: true, id, revision, resolvedAt: item.resolved_at };
    }
    const add = db.prepare(`INSERT INTO community_feedback_replies
      (feedback_id,revision,response,recorded_at,operator_id,operator_name) VALUES(?,?,?,?,?,?)`);
    if (item.response && !latest) add.run(id, 0, item.response, item.resolved_at, null, null);
    const at = new Date().toISOString();
    add.run(id, revision + 1, response, at, operator.id, operator.name || '管理员');
    db.prepare("UPDATE community_feedback SET state='closed',response=?,resolved_at=? WHERE id=?").run(response, at, id);
    return { ok: true, id, revision: revision + 1, resolvedAt: at };
  });
}
