import { randomUUID } from 'node:crypto';

export const noticeRevisionPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function initNoticeHistory(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS notice_history (
    id TEXT PRIMARY KEY, notice_id TEXT NOT NULL, action TEXT NOT NULL,
    actor_id TEXT, actor_name TEXT, recorded_at TEXT NOT NULL, snapshot TEXT NOT NULL
  ); CREATE INDEX IF NOT EXISTS notice_history_by_notice ON notice_history(notice_id);`);
}

export function addNoticeVersion(db, item, action, operator, recordedAt) {
  const { id, title, summary, description, body, type, url, published, date, publishedAt,
    correctedAt, revision, sourceName, sourceVersion, sourceDate } = item;
  const snapshot = { title, summary: summary || description || body || '', type, url, published: published !== false,
    date, publishedAt, correctedAt, revision, sourceName, sourceVersion, sourceDate };
  db.prepare(`INSERT INTO notice_history (id,notice_id,action,actor_id,actor_name,recorded_at,snapshot) VALUES(?,?,?,?,?,?,?)`)
    .run(revision || randomUUID(), id, action, operator?.id ?? null, operator ? (operator.name || '管理员') : null, recordedAt, JSON.stringify(snapshot));
}

export function readNoticeHistory(db) {
  const history = Object.create(null);
  const entries = db.prepare(`SELECT id,notice_id,action,actor_name AS actorName,recorded_at AS recordedAt,snapshot
    FROM notice_history ORDER BY rowid DESC`).all();
  for (const { notice_id, snapshot, ...entry } of entries) {
    (history[notice_id] ??= []).push({ ...entry, snapshot: JSON.parse(snapshot) });
  }
  return history;
}
