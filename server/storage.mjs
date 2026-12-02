import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export function openDatabase(dataDir) {
  mkdirSync(join(dataDir, 'videos', 'archive'), { recursive: true });
  const db = new DatabaseSync(join(dataDir, 'lab.sqlite'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT COLLATE NOCASE UNIQUE NOT NULL,
      name TEXT NOT NULL, student_id TEXT UNIQUE NOT NULL, college TEXT NOT NULL,
      role TEXT NOT NULL, verified_at TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS email_codes (
      email TEXT PRIMARY KEY, salt TEXT NOT NULL, digest TEXT NOT NULL,
      expires_at INTEGER NOT NULL, sent_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS sessions (
      digest TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS progress (
      user_id TEXT NOT NULL REFERENCES users(id), lesson_id TEXT NOT NULL,
      status TEXT NOT NULL, seconds INTEGER DEFAULT 0, updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, lesson_id)
    );
    CREATE TABLE IF NOT EXISTS learning_daily (
      user_id TEXT NOT NULL REFERENCES users(id), lesson_id TEXT NOT NULL, day TEXT NOT NULL,
      seconds INTEGER NOT NULL, PRIMARY KEY (user_id,lesson_id,day)
    );
    CREATE INDEX IF NOT EXISTS learning_daily_date ON learning_daily(day);
    CREATE TABLE IF NOT EXISTS learning_clocks (
      user_id TEXT PRIMARY KEY REFERENCES users(id), lesson_id TEXT NOT NULL, tick_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS learning_routes (
      user_id TEXT NOT NULL REFERENCES users(id), track_id TEXT NOT NULL, lesson_id TEXT NOT NULL, updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id,track_id)
    );
    CREATE INDEX IF NOT EXISTS learning_routes_track ON learning_routes(track_id,user_id);
    CREATE TABLE IF NOT EXISTS challenges (
      user_id TEXT REFERENCES users(id), lesson_id TEXT, code TEXT NOT NULL, expires_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, lesson_id)
    );
    CREATE TABLE IF NOT EXISTS assessment_rule_snapshots (
      sha256 TEXT PRIMARY KEY, snapshot TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS submissions (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), lesson_id TEXT NOT NULL,
      kind TEXT NOT NULL, status TEXT NOT NULL, answer TEXT, file_name TEXT, file_key TEXT,
      feedback TEXT, created_at TEXT NOT NULL, reviewed_at TEXT, archived INTEGER DEFAULT 0, deleted_at TEXT,
      rule_snapshot_sha TEXT REFERENCES assessment_rule_snapshots(sha256)
    );
    CREATE INDEX IF NOT EXISTS submissions_review ON submissions(status, kind, created_at);
    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), device_id TEXT NOT NULL,
      start TEXT NOT NULL, end TEXT NOT NULL, status TEXT NOT NULL, checkin_at TEXT, checkout_at TEXT,
      checkin_lat REAL, checkin_lon REAL, checkout_lat REAL, checkout_lon REAL,
      condition_in TEXT, condition_out TEXT, notes TEXT, checkin_model TEXT,
      created_at TEXT, cancelled_at TEXT, cancellation_kind TEXT, cancellation_reason TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS bookings_device_slot ON bookings(device_id, start) WHERE status != 'cancelled';
    CREATE INDEX IF NOT EXISTS bookings_user_slot ON bookings(user_id, start);
    CREATE TABLE IF NOT EXISTS booking_interruptions (
      booking_id TEXT PRIMARY KEY REFERENCES bookings(id),
      operator_id TEXT NOT NULL REFERENCES users(id), operator_name TEXT NOT NULL,
      recorded_at TEXT NOT NULL, reason TEXT NOT NULL,
      open_loan_count INTEGER NOT NULL CHECK(open_loan_count >= 0)
    );
    CREATE TABLE IF NOT EXISTS repairs (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), device_id TEXT NOT NULL,
      booking_id TEXT REFERENCES bookings(id), description TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS loans (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), booking_id TEXT NOT NULL REFERENCES bookings(id),
      card TEXT NOT NULL COLLATE NOCASE, borrowed_at TEXT NOT NULL, returned_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS loans_active_card ON loans(card) WHERE returned_at IS NULL;
  `);
  const submissionColumns = new Set(db.prepare("PRAGMA table_info('submissions')").all().map(({ name }) => name));
  for (const column of ['rubric_checks', 'rubric_snapshot', 'grading_version', 'result_checks', 'grade_execution']) {
    if (!submissionColumns.has(column)) db.exec('ALTER TABLE submissions ADD COLUMN ' + column + ' TEXT');
  }
  if (!submissionColumns.has('rule_snapshot_sha')) {
    db.exec('ALTER TABLE submissions ADD COLUMN rule_snapshot_sha TEXT REFERENCES assessment_rule_snapshots(sha256)');
  }
  const bookingColumns = new Set(db.prepare("PRAGMA table_info('bookings')").all().map(({ name }) => name));
  for (const column of ['created_at', 'cancelled_at', 'cancellation_kind', 'cancellation_reason', 'checkin_model']) {
    if (!bookingColumns.has(column)) db.exec('ALTER TABLE bookings ADD COLUMN ' + column + ' TEXT');
  }
  return db;
}

export function atomic(db, action) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const value = action();
    db.exec('COMMIT');
    return value;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
