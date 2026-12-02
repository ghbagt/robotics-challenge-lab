import { randomUUID } from 'node:crypto';

export function videoEvidenceAvailable(ctx, fileKey, deletedAt) {
  return Boolean(fileKey && !deletedAt && ctx.videoAvailable?.(fileKey));
}

export function initReviewHistory(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS community_review_events (
      id TEXT PRIMARY KEY,
      submission_id TEXT NOT NULL REFERENCES submissions(id),
      reviewer_id TEXT REFERENCES users(id),
      reviewer_name TEXT,
      previous_status TEXT,
      status TEXT NOT NULL,
      previous_archived INTEGER,
      archived INTEGER NOT NULL,
      feedback TEXT,
      reviewed_at TEXT NOT NULL,
      grading_version TEXT,
      rubric_snapshot TEXT,
      rubric_checks TEXT NOT NULL,
      legacy INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS community_review_event_submission ON community_review_events(submission_id);
  `);
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='submissions'").get()) return;
  db.exec(`
    INSERT INTO community_review_events
      (id,submission_id,reviewer_id,reviewer_name,previous_status,status,previous_archived,archived,
       feedback,reviewed_at,grading_version,rubric_snapshot,rubric_checks,legacy)
    SELECT 'legacy:' || s.id,s.id,r.user_id,u.name,NULL,s.status,NULL,COALESCE(s.archived,0),
      s.feedback,s.reviewed_at,s.grading_version,s.rubric_snapshot,COALESCE(s.rubric_checks,'[]'),1
    FROM submissions s
    LEFT JOIN community_review_operators r ON r.submission_id=s.id
    LEFT JOIN users u ON u.id=r.user_id
    WHERE s.kind IN ('operation','video') AND s.status IN ('passed','rejected') AND s.reviewed_at IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM community_review_events e WHERE e.submission_id=s.id);
  `);
}

export function latestReviewId(db, submissionId) {
  return db.prepare('SELECT id FROM community_review_events WHERE submission_id=? ORDER BY rowid DESC LIMIT 1')
    .get(submissionId)?.id || '';
}

export function recordReviewDecision(db, previous, reviewer, decision) {
  db.prepare(`INSERT INTO community_review_events
    (id,submission_id,reviewer_id,reviewer_name,previous_status,status,previous_archived,archived,
     feedback,reviewed_at,grading_version,rubric_snapshot,rubric_checks)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    randomUUID(), previous.id, reviewer.id, reviewer.name ?? null, previous.status, decision.status,
    Number(Boolean(previous.archived)), decision.archived, decision.feedback, decision.reviewedAt, previous.grading_version,
    JSON.stringify(decision.rubric), JSON.stringify(decision.checks)
  );
}

function savedList(raw) {
  if (typeof raw !== 'string') return null;
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value : null;
  } catch { return null; }
}

function readList(raw) {
  return savedList(raw) || [];
}

export function uncheckedReviewItems(rubricSnapshot, rubricChecks) {
  const rubric = savedList(rubricSnapshot);
  const checked = savedList(rubricChecks);
  if (!rubric || !checked || !rubric.every(item => typeof item === 'string') ||
      checked.some(index => !Number.isInteger(index) || index < 0 || index >= rubric.length)) return [];
  const confirmed = new Set(checked);
  return rubric.filter((item, index) => item.trim() && !confirmed.has(index));
}

function shapeReview(row) {
  const rubric = readList(row.rubric_snapshot);
  const checks = readList(row.rubric_checks);
  const confirmed = new Set(checks);
  return {
    id: row.id, previousStatus: row.previous_status, status: row.status, feedback: row.feedback,
    previousArchived: row.previous_archived === null ? null : Boolean(row.previous_archived), archived: Boolean(row.archived),
    reviewerId: row.reviewer_id, reviewerName: row.reviewer_name, reviewedAt: row.reviewed_at,
    gradingVersion: row.grading_version, rubric, checks,
    unchecked: rubric.filter((_, index) => !confirmed.has(index)), legacy: Boolean(row.legacy)
  };
}

export function reviewHistory(db, submissionId) {
  return db.prepare('SELECT * FROM community_review_events WHERE submission_id=? ORDER BY rowid DESC')
    .all(submissionId).map(shapeReview);
}

export function reviewHistories(db) {
  const histories = new Map();
  for (const row of db.prepare('SELECT * FROM community_review_events ORDER BY rowid DESC').all()) {
    if (!histories.has(row.submission_id)) histories.set(row.submission_id, []);
    histories.get(row.submission_id).push(shapeReview(row));
  }
  return histories;
}

export function meaningfulReviewNote(note) {
  const normalized = (note || '').replace(/[^\p{L}\p{N}]/gu, '');
  return normalized.length >= 5 && !/^(?:未通过|审核未通过|请重新提交|需重新提交|需要重新提交|请重新测试|请重新验收|请按照要求重新提交|需要重新验收)$/u.test(normalized);
}
