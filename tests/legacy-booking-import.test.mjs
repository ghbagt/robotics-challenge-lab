import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { initBooking } from '../server/booking.mjs';
import { openDatabase } from '../server/storage.mjs';

const project = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const date = '2025-10-18';
const created = '2025-10-17T21:11:12.123456+08:00';
const createdUtc = '2025-10-17T13:11:12.123456Z';
const cancelled = '2025-10-18T00:50:00.654321Z';
const groupOne = '4fb01d67-3353-4758-8575-f7114bba3cc1';
const groupTwo = '4fb01d67-3353-4758-8575-f7114bba3cc2';
const legacyOwner = '0155f6a0-f724-4b76-a877-ff0c14b5cb20';
const legacyOther = '0155f6a0-f724-4b76-a877-ff0c14b5cb21';
const legacySlotId = '9223372036854775807';

const snapshot = {
  version: 1,
  bookings: [
    { id: groupOne, date, user_id: legacyOwner, team: 'Fixture One', status: 'active', created_at: created, cancelled_at: null },
    {
      id: groupTwo, date, user_id: legacyOther, team: 'Fixture Two', status: 'admin_cancelled',
      created_at: created, cancelled_at: cancelled, cancellation_reason: 'Fixture cancellation'
    }
  ],
  slots: [
    { id: legacySlotId, booking_id: groupOne, date, robot_no: 3, hour: 9, active: true, created_at: created, cancelled_at: null },
    { id: '902', booking_id: groupOne, date, robot_no: 3, hour: 10, active: true, created_at: created, cancelled_at: null },
    { id: '903', booking_id: groupOne, date, robot_no: 4, hour: 23, active: true, created_at: created, cancelled_at: null },
    { id: '904', booking_id: groupTwo, date, robot_no: 3, hour: 9, active: false, created_at: created, cancelled_at: cancelled }
  ],
  events: [
    { id: '1201', booking_id: groupOne, event_type: 'created', created_at: created, actor_user_id: legacyOwner },
    { id: '1202', booking_id: groupTwo, event_type: 'admin_cancelled', created_at: cancelled }
  ]
};

const mapping = {
  version: 1,
  users: { [legacyOwner]: 'fixture-student-1', [legacyOther]: 'fixture-student-2' },
  robots: { 3: { robot_no: 12, device_id: 'fixture-robot-a' }, 4: { device_id: 'fixture-robot-b' } }
};
const planned = { bookings: { input: 2, pending: 2, previouslyImported: 0 }, periods: 3, slots: 4, events: 2 };

function fixture(t, configure = () => {}) {
  const runtimePath = join(project, '.runtime');
  mkdirSync(runtimePath, { recursive: true });
  const runtime = realpathSync(runtimePath);
  assert.equal(dirname(runtime), project);
  const directory = mkdtempSync(join(runtime, 'legacy-booking-import-test-'));
  t.after(() => {
    const exact = realpathSync(directory);
    assert.equal(dirname(exact), runtime);
    assert.match(basename(exact), /^legacy-booking-import-test-/);
    rmSync(exact, { recursive: true });
  });

  const db = openDatabase(directory);
  try {
    initBooking(db);
    const user = db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?)');
    for (const number of [1, 2]) {
      user.run('fixture-student-' + number, 'fixture-booking-' + number + '@whu.edu.cn',
        'Fixture Person ' + number, 'FIXTURE-' + number, 'Fixture College', 'student', createdUtc, createdUtc);
    }
    const robot = db.prepare('INSERT INTO booking_robots VALUES(?,?,?,?,?,?)');
    robot.run(12, 'fixture-robot-a', 'Fixture Robot A', 1, 1, createdUtc);
    robot.run(14, 'fixture-robot-b', 'Fixture Robot B', 1, 2, createdUtc);
    configure(db);
  } finally {
    db.close();
  }

  const database = join(directory, 'lab.sqlite');
  const snapshotFile = join(directory, 'snapshot.json');
  const mappingFile = join(directory, 'mapping.json');
  writeFileSync(mappingFile, JSON.stringify(mapping));
  function run({ apply = false, data = snapshot } = {}) {
    writeFileSync(snapshotFile, JSON.stringify(data));
    const result = spawnSync(process.execPath, [
      'scripts/import-legacy-bookings.mjs', '--snapshot', snapshotFile, '--mapping', mappingFile, '--database', database,
      ...(apply ? ['--apply'] : [])
    ], { cwd: project, encoding: 'utf8', timeout: 10_000, windowsHide: true });
    assert.ifError(result.error);
    return result;
  }
  function inspect(query, options = { readOnly: true }) {
    const connection = new DatabaseSync(database, options);
    try { return query(connection); } finally { connection.close(); }
  }
  return { database, run, inspect };
}

function report(result) {
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

function bookingCounts(db) {
  return Object.fromEntries(['booking_groups', 'bookings', 'booking_group_slots', 'booking_events'].map(name =>
    [name, db.prepare('SELECT count(*) AS n FROM ' + name).get().n]));
}

function ledgerTableCount(db) {
  return db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name LIKE 'legacy_booking_import%'").get().n;
}

const noBookings = { booking_groups: 0, bookings: 0, booking_group_slots: 0, booking_events: 0 };
const dbDigest = path => createHash('sha256').update(readFileSync(path)).digest('hex');

test('legacy booking CLI defaults to a dry run and leaves the database intact', t => {
  const instance = fixture(t);
  const before = dbDigest(instance.database);
  assert.deepEqual(report(instance.run()), { mode: 'dry-run', ...planned });
  assert.equal(dbDigest(instance.database), before);
  instance.inspect(db => {
    assert.deepEqual(bookingCounts(db), noBookings);
    assert.equal(ledgerTableCount(db), 0);
  });
});

test('legacy booking CLI imports grouped hours and retries the same logical snapshot once', t => {
  const instance = fixture(t);
  assert.deepEqual(report(instance.run({ apply: true })), { mode: 'apply', ...planned });
  const reorder = rows => rows.toReversed().map(row =>
    row.created_at === created ? { ...row, created_at: createdUtc } : row);
  assert.deepEqual(report(instance.run({ apply: true, data: {
    version: 1, bookings: reorder(snapshot.bookings), slots: reorder(snapshot.slots), events: reorder(snapshot.events)
  } })), {
    mode: 'apply', bookings: { input: 2, pending: 0, previouslyImported: 2 }, periods: 0, slots: 0, events: 0
  });
  instance.inspect(db => {
    assert.deepEqual(bookingCounts(db), { booking_groups: 2, bookings: 3, booking_group_slots: 4, booking_events: 2 });
    const statuses = db.prepare('SELECT id,status FROM booking_groups ORDER BY id').all();
    assert.deepEqual(statuses.map(({ id, status }) => [id, status]), [[groupOne, 'active'], [groupTwo, 'admin_cancelled']]);
    const periods = db.prepare(`SELECT DISTINCT b.start,b.end,b.device_id,b.checkin_at,b.checkout_at
      FROM bookings b JOIN booking_group_slots s ON b.id=s.booking_id WHERE s.group_id=? ORDER BY b.start`).all(groupOne);
    assert.deepEqual(periods.map(({ start, end, device_id }) => [start, end, device_id]), [
      ['2025-10-18T01:00:00.000Z', '2025-10-18T03:00:00.000Z', 'fixture-robot-a'],
      ['2025-10-18T15:00:00.000Z', '2025-10-18T16:00:00.000Z', 'fixture-robot-b']
    ]);
    assert.ok(periods.every(period => period.checkin_at === null && period.checkout_at === null));
    assert.equal(db.prepare('SELECT source_created_at FROM legacy_booking_import_slots WHERE source_slot_id=?')
      .get(legacySlotId).source_created_at, createdUtc);
    assert.deepEqual(db.prepare('SELECT source_event_id FROM legacy_booking_import_events ORDER BY source_event_id')
      .all().map(row => row.source_event_id), ['1201', '1202']);
  });
});

test('legacy booking CLI rolls back earlier writes and ledger creation when a later insert fails', t => {
  const instance = fixture(t, db => db.exec(`
    CREATE TRIGGER fixture_import_stops_after_first_period BEFORE INSERT ON bookings
    WHEN NEW.device_id='fixture-robot-b' AND (SELECT count(*) FROM bookings)>0
    BEGIN SELECT RAISE(ABORT,'synthetic late insert failure'); END
  `));
  assert.deepEqual(report(instance.run()), { mode: 'dry-run', ...planned });
  const failed = instance.run({ apply: true });
  assert.equal(failed.status, 1);
  assert.equal(failed.stdout, '');
  assert.match(failed.stderr, /预约导入未完成/);
  instance.inspect(db => {
    assert.deepEqual(bookingCounts(db), noBookings);
    assert.equal(ledgerTableCount(db), 0);
  });

  instance.inspect(db => db.exec('DROP TRIGGER fixture_import_stops_after_first_period'), {});
  assert.deepEqual(report(instance.run({ apply: true })), { mode: 'apply', ...planned });
});
