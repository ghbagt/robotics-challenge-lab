import { lstatSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { atomic } from './storage.mjs';
import { teamPendingVideoReviewSql } from './team-prep.mjs';

const due = "s.kind='video' AND s.archived=0 AND s.deleted_at IS NULL AND s.file_key IS NOT NULL AND s.created_at < ?";
const removable = `${due} AND s.status!='pending' AND NOT ${teamPendingVideoReviewSql}`;
const ordinaryKey = /^[a-z0-9-]+\.(mp4|webm|mov)$/;
const cutoffAt = (days, now) => new Date(now.getTime() - days * 86_400_000).toISOString();

export function videoRetention(db, folder) {
  db.exec(`CREATE TABLE IF NOT EXISTS video_retention_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT NOT NULL CHECK(source IN ('manual','scheduled')), actor_name TEXT,
    retention_days INTEGER NOT NULL, cutoff TEXT NOT NULL, started_at TEXT NOT NULL, completed_at TEXT,
    removed INTEGER NOT NULL DEFAULT 0, already_missing INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0,
    held_course INTEGER NOT NULL DEFAULT 0, held_team INTEGER NOT NULL DEFAULT 0
  ); CREATE TABLE IF NOT EXISTS video_retention_outcomes (
    submission_id TEXT PRIMARY KEY REFERENCES submissions(id), run_id INTEGER NOT NULL,
    outcome TEXT NOT NULL CHECK(outcome IN ('removed','already_missing'))
  );`);
  const candidates = db.prepare(`SELECT s.id FROM submissions s WHERE ${removable} ORDER BY s.created_at,s.id`);
  const current = db.prepare(`SELECT s.file_key FROM submissions s WHERE s.id=? AND ${removable}`);
  const countsAt = db.prepare(`SELECT
    COUNT(*) FILTER (WHERE s.status!='pending' AND NOT ${teamPendingVideoReviewSql}) AS eligible,
    COUNT(*) FILTER (WHERE s.status='pending') AS heldForCourseReview,
    COUNT(*) FILTER (WHERE s.status!='pending' AND ${teamPendingVideoReviewSql}) AS heldForTeamReview
    FROM submissions s WHERE ${due}`);
  const archives = db.prepare("SELECT COUNT(*) AS count FROM submissions WHERE kind='video' AND archived=1 AND deleted_at IS NULL AND file_key IS NOT NULL");
  const begin = db.prepare('INSERT INTO video_retention_runs(source,actor_name,retention_days,cutoff,started_at) VALUES(?,?,?,?,?)');
  const idle = db.prepare(`INSERT INTO video_retention_runs(id,source,retention_days,cutoff,started_at,completed_at,held_course,held_team)
    VALUES(0,'scheduled',?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET retention_days=excluded.retention_days,
    cutoff=excluded.cutoff,started_at=excluded.started_at,completed_at=excluded.completed_at,
    held_course=excluded.held_course,held_team=excluded.held_team`);
  const finish = db.prepare('UPDATE video_retention_runs SET completed_at=?,held_course=?,held_team=? WHERE id=?');
  const deleted = db.prepare('UPDATE submissions SET file_key=NULL,deleted_at=? WHERE id=?');
  const retirement = db.prepare(`INSERT INTO video_retention_outcomes VALUES(?,?,?)
    ON CONFLICT(submission_id) DO UPDATE SET outcome=excluded.outcome`);
  const count = db.prepare('UPDATE video_retention_runs SET removed=removed+?,already_missing=already_missing+?,failed=failed+? WHERE id=?');
  const recent = db.prepare(`SELECT id,source,actor_name AS actorName,retention_days AS retentionDays,cutoff,
    started_at AS startedAt,completed_at AS completedAt,removed,already_missing AS alreadyMissing,failed,
    held_course AS heldForCourseReview,held_team AS heldForTeamReview
    FROM video_retention_runs ORDER BY started_at DESC,id DESC LIMIT 24`);
  const trim = db.prepare(`DELETE FROM video_retention_runs WHERE id>0 AND id NOT IN (
    SELECT id FROM video_retention_runs WHERE id>0 ORDER BY id DESC LIMIT 100)`);
  const outcome = db.prepare('SELECT outcome,run_id AS runId FROM video_retention_outcomes WHERE submission_id=?');

  function retire(id, cutoff, runId) {
    const item = current.get(id, cutoff);
    if (!item) return null;
    if (!ordinaryKey.test(item.file_key)) throw new Error('Unexpected ordinary video storage key');
    const file = join(folder, item.file_key);
    let exists = true;
    try {
      if (!lstatSync(file).isFile()) throw new Error('Unexpected ordinary video file type');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      exists = false;
    }
    const disposition = exists ? 'removed' : 'already_missing';
    deleted.run(new Date().toISOString(), id);
    retirement.run(id, runId, disposition);
    count.run(Number(exists), Number(!exists), 0, runId);
    if (!exists) return disposition;
    try {
      unlinkSync(file);
      return disposition;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      retirement.run(id, runId, 'already_missing');
      count.run(-1, 1, 0, runId);
      return 'already_missing';
    }
  }

  return {
    report(days) {
      const cutoff = cutoffAt(days, new Date());
      return { retentionDays: days, cutoff, counts: { ...countsAt.get(cutoff), archived: archives.get().count }, runs: recent.all() };
    },
    outcome(id) { return outcome.get(id) || null; },
    cleanup(days, { source = 'scheduled', actorName = null } = {}) {
      const started = new Date();
      const cutoff = cutoffAt(days, started);
      const eligible = candidates.all(cutoff);
      const runId = eligible.length || source === 'manual' ? begin.run(source, actorName, days, cutoff, started.toISOString()).lastInsertRowid : null;
      let removed = 0;
      let alreadyMissing = 0;
      let failed = 0;
      for (const { id } of eligible) {
        try {
          const disposition = atomic(db, () => retire(id, cutoff, runId));
          if (disposition === 'removed') removed++;
          if (disposition === 'already_missing') alreadyMissing++;
        } catch {
          failed++;
          count.run(0, 0, 1, runId);
        }
      }
      const { heldForCourseReview, heldForTeamReview } = countsAt.get(cutoff);
      const completed = new Date().toISOString();
      if (runId === null) idle.run(days, cutoff, started.toISOString(), completed, heldForCourseReview, heldForTeamReview);
      else {
        finish.run(completed, heldForCourseReview, heldForTeamReview, runId);
        trim.run();
      }
      return { removed, alreadyMissing, failed, heldForCourseReview, heldForTeamReview };
    }
  };
}
