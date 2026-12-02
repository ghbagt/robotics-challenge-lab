import { randomBytes, randomUUID, scrypt as hashKey, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { chinaDay as day, chinaMidnight, chinaTime as localTime, dateInBookingWindow, dayMs, hourMs, openingStarts } from './booking-hours.mjs';
import { text } from './http.mjs';
import { saveBookingHours } from './booking-hours-settings.mjs';

const scrypt = promisify(hashKey);
const after = (date, hour = 0) => new Date(chinaMidnight(date) + hour * hourMs).toISOString();
const nowISO = () => new Date().toISOString();
const all = (db, sql, ...values) => db.prepare(sql).all(...values);
const get = (db, sql, ...values) => db.prepare(sql).get(...values);
const run = (db, sql, ...values) => db.prepare(sql).run(...values);

export function initBooking(db, { demo = false } = {}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS booking_preferences (
      id INTEGER PRIMARY KEY CHECK(id=1), switch_hour INTEGER NOT NULL DEFAULT 20,
      max_hours_per_booking INTEGER NOT NULL DEFAULT 3, updated_at TEXT, demo_registered INTEGER NOT NULL DEFAULT 0,
      view_digest TEXT, super_digest TEXT
    );
    INSERT OR IGNORE INTO booking_preferences(id) VALUES(1);
    CREATE TABLE IF NOT EXISTS booking_robots (
      robot_no INTEGER PRIMARY KEY, device_id TEXT NOT NULL UNIQUE, robot_name TEXT NOT NULL,
      is_enabled INTEGER NOT NULL, sort_order INTEGER NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS booking_blocks (
      id TEXT PRIMARY KEY, date TEXT NOT NULL, robot_no INTEGER NOT NULL REFERENCES booking_robots(robot_no) ON UPDATE CASCADE ON DELETE CASCADE,
      hour INTEGER NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(date,robot_no,hour)
    );
    CREATE TABLE IF NOT EXISTS booking_groups (
      id TEXT PRIMARY KEY, date TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id), email TEXT NOT NULL,
      name TEXT NOT NULL, student_id TEXT NOT NULL, team TEXT NOT NULL, command TEXT NOT NULL, cancellation_digest TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL, cancelled_at TEXT, cancellation_reason TEXT NOT NULL DEFAULT ''
    );
    CREATE UNIQUE INDEX IF NOT EXISTS booking_group_account_day ON booking_groups(date,user_id) WHERE status='active';
    CREATE UNIQUE INDEX IF NOT EXISTS booking_group_student_day ON booking_groups(date,student_id COLLATE NOCASE) WHERE status='active';
    CREATE UNIQUE INDEX IF NOT EXISTS booking_group_person_day ON booking_groups(date,name COLLATE NOCASE) WHERE status='active';
    CREATE UNIQUE INDEX IF NOT EXISTS booking_group_team_day ON booking_groups(date,team COLLATE NOCASE) WHERE status='active';
    CREATE TABLE IF NOT EXISTS booking_group_slots (
      group_id TEXT NOT NULL REFERENCES booking_groups(id),
      booking_id TEXT NOT NULL REFERENCES bookings(id),
      robot_no INTEGER NOT NULL REFERENCES booking_robots(robot_no) ON UPDATE CASCADE,
      hour INTEGER NOT NULL,
      PRIMARY KEY(group_id,robot_no,hour)
    );
    CREATE INDEX IF NOT EXISTS booking_group_slot_lookup ON booking_group_slots(booking_id);
    CREATE TABLE IF NOT EXISTS booking_events (
      id INTEGER PRIMARY KEY, booking_id TEXT NOT NULL, date TEXT NOT NULL,
      event_type TEXT NOT NULL, actor_email TEXT NOT NULL, snapshot TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS booking_events_day ON booking_events(date, created_at);
    CREATE INDEX IF NOT EXISTS booking_events_record ON booking_events(booking_id,event_type,created_at);
  `);
  if (!demo || get(db, 'SELECT demo_registered FROM booking_preferences WHERE id=1').demo_registered) return;
  db.exec('BEGIN IMMEDIATE');
  try {
    if (!get(db, 'SELECT demo_registered FROM booking_preferences WHERE id=1').demo_registered) {
      const changed = nowISO();
      for (let number = 1; number <= 8; number++) {
        run(db, 'INSERT OR IGNORE INTO booking_robots VALUES(?,?,?,?,?,?)',
          number, 'booking-demo-' + number, number + '号机器人', 1, number, changed);
      }
      run(db, 'UPDATE booking_preferences SET demo_registered=1 WHERE id=1');
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
function preferences(db) {
  const p = get(db, 'SELECT * FROM booking_preferences WHERE id=1');
  return { timezone: 'Asia/Shanghai', switch_hour: p.switch_hour, max_hours_per_booking: p.max_hours_per_booking, updated_at: p.updated_at };
}
function robotRows(db) { return all(db, 'SELECT * FROM booking_robots ORDER BY sort_order, robot_no'); }
export function withBookingDevices(db, catalog, settings) {
  const devices = new Map(catalog.devices.map((item) => [item.id, item]));
  for (const robot of robotRows(db)) {
    const prior = devices.get(robot.device_id);
    const device = {
      ...prior, id: robot.device_id, model: prior?.model || robot.robot_name,
      category: prior?.category || '实验室机器人', location: prior?.location || settings.labLabel,
      status: robot.is_enabled ? prior?.status || 'available' : 'maintenance'
    };
    devices.set(robot.device_id, device);
  }
  return { ...catalog, devices: [...devices.values()] };
}
export function linkedBooking(db, id) {
  return Boolean(get(db, 'SELECT 1 FROM booking_group_slots WHERE booking_id=?', id));
}

function blockStart({ date, hour }) {
  return chinaMidnight(date) + hour * hourMs;
}

function overlapsBlock(start, from, to) {
  return start < to && start + hourMs > from;
}

export function bookingBlocked(db, deviceId, start, end) {
  const from = Date.parse(start);
  const to = Date.parse(end);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) return false;
  return all(db, `SELECT b.date,b.hour FROM booking_blocks b JOIN booking_robots r ON r.robot_no=b.robot_no
              WHERE r.device_id=? AND b.date BETWEEN ? AND ?`, deviceId, day(from), day(to))
    .some(block => overlapsBlock(blockStart(block), from, to));
}

export function closedBookingSlots(db, bookings, now) {
  const upcoming = [];
  let first = Infinity;
  let last = -Infinity;
  for (const { id, device_id: deviceId, status, start, end } of bookings) {
    if (status !== 'booked') continue;
    const from = Date.parse(start);
    const to = Date.parse(end);
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= Math.max(from, now)) continue;
    first = Math.min(first, from);
    last = Math.max(last, to);
    upcoming.push({ id, deviceId, from, to });
  }
  const closed = new Set();
  if (!upcoming.length) return closed;

  const blocksByDevice = new Map();
  for (const block of all(db, `SELECT r.device_id,b.date,b.hour FROM booking_blocks b
    JOIN booking_robots r ON r.robot_no=b.robot_no WHERE b.date BETWEEN ? AND ?`, day(first), day(last))) {
    if (!blocksByDevice.has(block.device_id)) blocksByDevice.set(block.device_id, []);
    blocksByDevice.get(block.device_id).push(blockStart(block));
  }
  for (const { id, deviceId, from, to } of upcoming) {
    if (blocksByDevice.get(deviceId)?.some(start => overlapsBlock(start, from, to))) closed.add(id);
  }
  return closed;
}
function integer(ctx, value, min, max, code) {
  if (typeof value === 'string' && /^-?\d+$/.test(value)) value = Number(value);
  if (!Number.isInteger(value) || value < min || value > max) ctx.fail(400, code);
  return value;
}
function validDay(ctx, value, error = 'INVALID_DATE_RANGE') {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) ctx.fail(400, error);
  const parsed = chinaMidnight(value);
  if (!Number.isFinite(parsed) || day(parsed) !== value) ctx.fail(400, error);
  return value;
}
function dateWindow(ctx, args) {
  const from = validDay(ctx, args.p_date_from);
  const to = validDay(ctx, args.p_date_to);
  if (from > to) ctx.fail(400, 'INVALID_DATE_RANGE');
  if (Date.parse(to) - Date.parse(from) > 366 * dayMs) ctx.fail(400, 'DATE_RANGE_TOO_LARGE');
  return { from, to };
}
function targetDate(config, now) {
  const currentHour = Number(localTime(now).slice(11, 13));
  return day(now + (currentHour >= config.switch_hour ? dayMs : 0));
}
function enabledRobots(ctx, devices = ctx.catalog.devices) {
  const statusByDevice = new Map(devices.map(({ id, status }) => [id, status]));
  return robotRows(ctx.db).filter((robot) => robot.is_enabled && statusByDevice.get(robot.device_id) !== 'maintenance'
    && statusByDevice.get(robot.device_id) !== 'pending');
}
async function encodeKey(value) {
  const salt = randomBytes(16).toString('hex');
  const digest = await scrypt(value, salt, 32);
  return salt + ':' + digest.toString('hex');
}
function keyParts(encoded) {
  if (typeof encoded !== 'string') return null;
  const [salt, digest] = encoded.split(':');
  return /^[0-9a-f]{32}$/.test(salt) && /^[0-9a-f]{64}$/.test(digest) ? [salt, digest] : null;
}
async function matchesKey(value, encoded) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 120) return false;
  const parts = keyParts(encoded);
  if (!parts) return false;
  const [salt, digest] = parts;
  return timingSafeEqual(await scrypt(value, salt, 32), Buffer.from(digest, 'hex'));
}
const accessAttempts = new Map();
function trackAttempt(ctx, bucket) {
  const time = Date.now();
  for (const [key, record] of accessAttempts) if (record.until <= time) accessAttempts.delete(key);
  const key = (ctx.req?.socket?.remoteAddress || 'local') + ':' + bucket;
  const current = accessAttempts.get(key) || { until: time + 60_000, attempts: 0 };
  if (current.attempts >= 15 || accessAttempts.size >= 30_000) ctx.fail(429, '操作过于频繁，请稍后重试');
  current.attempts++;
  accessAttempts.set(key, current);
}
async function staff(ctx, key, level) {
  const user = ctx.needUser();
  if (user.role === 'admin' || (level === 'view' && user.role === 'teacher')) return user;
  const error = level === 'view' ? 'INVALID_VIEW_KEY' : 'INVALID_ADMIN_KEY';
  if (typeof key !== 'string' || !key || key.length > 120) ctx.fail(403, error);
  trackAttempt(ctx, level);
  const { view_digest, super_digest } = get(ctx.db, 'SELECT view_digest,super_digest FROM booking_preferences WHERE id=1');
  if (!(await matchesKey(key, super_digest)) && !(level === 'view' && await matchesKey(key, view_digest))) ctx.fail(403, error);
  return user;
}

function bookedHours(row, date, robotNo) {
  const first = Date.parse(after(date));
  const begin = Math.max(0, Math.floor((Date.parse(row.start) - first) / hourMs));
  const finish = Math.min(24, Math.ceil((Date.parse(row.end) - first) / hourMs));
  return Array.from({ length: Math.max(0, finish - begin) }, (_, index) => ({ robot_no: robotNo, hour: begin + index }));
}
function getContext(ctx) {
  const settings = preferences(ctx.db);
  const now = Date.now();
  const target = targetDate(settings, now);
  const hours = ctx.readBookingHours?.() ?? ctx.settings;
  const { openHour, closeHour, bookingDays } = hours;
  const targetAvailable = dateInBookingWindow(target, bookingDays, now);
  return {
    target_date: target, server_now: localTime(now), target_available: targetAvailable,
    open_hours: targetAvailable ? openingStarts(hours, 60).map(minutes => minutes / 60) : [],
    settings: { ...settings, open_hour: openHour, close_hour: closeHour, booking_days: bookingDays,
      lab_schedule_revision: hours.revision },
    robots: enabledRobots(ctx).map(({ robot_no, robot_name, sort_order }) => ({ robot_no, robot_name, sort_order })),
    blocked_slots: all(ctx.db, 'SELECT id,date,robot_no,hour,reason FROM booking_blocks WHERE date=? ORDER BY robot_no,hour', target)
  };
}
function publicSlots(ctx, args) {
  const date = validDay(ctx, args.p_date, 'DATE_WINDOW_CHANGED');
  const rows = all(ctx.db, `SELECT b.start,b.end,r.robot_no FROM bookings b JOIN booking_robots r ON r.device_id=b.device_id
              WHERE b.status!='cancelled' AND b.start<? AND b.end>?`, after(date, 24), after(date));
  const result = new Map();
  for (const row of rows) for (const slot of bookedHours(row, date, row.robot_no)) result.set(slot.robot_no + ':' + slot.hour, slot);
  return [...result.values()].sort((left, right) => left.robot_no - right.robot_no || left.hour - right.hour);
}
function parseSlots(ctx, values, max) {
  if (!Array.isArray(values)) ctx.fail(400, 'INVALID_SLOTS');
  if (values.length < 1 || values.length > max) ctx.fail(400, 'SLOT_COUNT_LIMIT');
  const slots = [];
  const ids = new Set();
  for (const value of values) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) ctx.fail(400, 'INVALID_SLOT_FORMAT');
    const robot_no = integer(ctx, value.robot_no, 1, 999, 'INVALID_SLOT_FORMAT');
    const hour = integer(ctx, value.hour, 0, 23, 'INVALID_HOUR');
    const id = robot_no + ':' + hour;
    if (ids.has(id)) ctx.fail(400, 'DUPLICATE_SLOT_IN_REQUEST');
    ids.add(id);
    slots.push({ robot_no, hour });
  }
  return slots.sort((left, right) => left.robot_no - right.robot_no || left.hour - right.hour);
}
function adjacentRuns(slots) {
  const periods = [];
  for (const slot of slots) {
    const previous = periods.at(-1);
    if (previous?.robot_no === slot.robot_no && previous.end === slot.hour) previous.end++;
    else periods.push({ robot_no: slot.robot_no, start: slot.hour, end: slot.hour + 1 });
  }
  return periods;
}
function addEvent(db, bookingId, type, snapshot, user, time) {
  run(db, `INSERT INTO booking_events (booking_id,date,event_type,actor_email,snapshot,created_at)
      VALUES(?,?,?,?,?,?)`, bookingId, snapshot.date, type, user.email || (user.isTest ? user.name : 'administrator'), JSON.stringify(snapshot), time);
}
function bookingSnapshot(row, slots, reason) {
  const { date, name, student_id, team, email, command } = row;
  return { date, name, student_id, team, email, command, slots: slots.map(({ robot_no, hour, robot_name, device_id, start, end }) =>
    start && end ? { robot_no, hour, robot_name, device_id, start, end } : { robot_no, hour }), ...(reason ? { reason } : {}) };
}
function linkedSlots(db, id) {
  return all(db, `SELECT s.robot_no,r.robot_name,s.hour,b.id AS booking_id,b.status AS booking_status,b.start AS booking_start,
    CASE WHEN b.status='cancelled' THEN 0 ELSE 1 END AS active FROM booking_group_slots s
    JOIN booking_robots r ON r.robot_no=s.robot_no JOIN bookings b ON b.id=s.booking_id
    WHERE s.group_id=? ORDER BY r.sort_order,r.robot_no,s.hour`, id);
}

function requireGridWindow(ctx, config, date, slots, now, expectedRevision) {
  const hours = ctx.readBookingHours?.() ?? ctx.settings;
  if (expectedRevision !== undefined && hours.revision !== expectedRevision) ctx.fail(409, 'SLOT_POLICY_CHANGED');
  if (date !== targetDate(config, now) || !dateInBookingWindow(date, hours.bookingDays, now)) {
    ctx.fail(409, 'DATE_WINDOW_CHANGED');
  }
  const starts = openingStarts(hours, 60);
  if (slots.some(slot => !starts.includes(slot.hour * 60))) ctx.fail(409, 'SLOT_CLOSED');
  const midnight = chinaMidnight(date);
  if (slots.some(slot => midnight + slot.hour * hourMs <= now)) ctx.fail(409, 'PAST_HOUR');
}

async function createBooking(ctx, args) {
  const user = ctx.needUser();
  const { db, fail, transaction } = ctx;
  if (!user.isTest && !get(db, "SELECT 1 FROM progress WHERE user_id=? AND lesson_id='safety'", user.id)) fail(403, 'SAFETY_REQUIRED');
  const config = preferences(db);
  const date = validDay(ctx, args.p_date, 'DATE_WINDOW_CHANGED');
  const name = text(args.p_name, 80, '姓名', false);
  const student_id = text(args.p_student_id, 80, '学号', false);
  const team = text(args.p_team, 120, '队名', false);
  if (!name || !student_id || !team) fail(400, 'PROFILE_FIELDS_REQUIRED');
  if (typeof args.p_command === 'string' && args.p_command.trim().length > 2000) fail(400, 'COMMAND_TOO_LONG');
  const command = text(args.p_command, 2000, '命令', false);
  const secret = args.p_cancel_secret;
  if (typeof secret !== 'string' || secret.length < 4 || secret.length > 120) fail(400, 'CANCEL_SECRET_LENGTH');
  const slots = parseSlots(ctx, args.p_slots, config.max_hours_per_booking);
  requireGridWindow(ctx, config, date, slots, Date.now(), args.p_schedule_revision);
  const digest = await encodeKey(secret);
  const id = randomUUID();
  const email = user.email || '';
  try {
    transaction(() => {
      const now = Date.now();
      const stamp = new Date(now).toISOString();
      const latest = preferences(db);
      requireGridWindow(ctx, latest, date, slots, now, args.p_schedule_revision);
      if (slots.length > latest.max_hours_per_booking) fail(400, 'SLOT_COUNT_LIMIT');
      const enabled = new Map(enabledRobots(ctx, ctx.readBookingDevices?.()).map((item) => [item.robot_no, item.device_id]));
      for (const slot of slots) {
        if (!enabled.has(slot.robot_no)) fail(404, 'ROBOT_DISABLED_OR_NOT_FOUND');
        if (get(db, 'SELECT 1 FROM booking_blocks WHERE date=? AND robot_no=? AND hour=?', date, slot.robot_no, slot.hour)) fail(409, 'SLOT_BLOCKED');
      }
      const ranges = adjacentRuns(slots).map((item) => ({
        ...item,
        from: after(date, item.start), to: after(date, item.end), device: enabled.get(item.robot_no)
      }));
      for (const range of ranges) {
        if (get(db, "SELECT 1 FROM bookings WHERE status!='cancelled' AND start<? AND end>? AND (device_id=? OR user_id=?)",
          range.to, range.from, range.device, user.id)) fail(409, 'BOOKING_CONFLICT');
      }
      run(db, `INSERT INTO booking_groups(id,date,user_id,email,name,student_id,team,command,cancellation_digest,created_at)
           VALUES(?,?,?,?,?,?,?,?,?,?)`, id, date, user.id, email, name, student_id, team, command, digest, stamp);
      for (const range of ranges) {
        const bookingId = randomUUID();
        run(db, "INSERT INTO bookings(id,user_id,device_id,start,end,status,created_at) VALUES(?,?,?,?,?,'booked',?)",
          bookingId, user.id, range.device, range.from, range.to, stamp);
        for (let hour = range.start; hour < range.end; hour++) {
          run(db, 'INSERT INTO booking_group_slots VALUES(?,?,?,?)', id, bookingId, range.robot_no, hour);
        }
      }
      addEvent(db, id, 'created', bookingSnapshot({ date, name, student_id, team, email, command }, slots), user, stamp);
    });
  } catch (error) {
    if (/UNIQUE constraint failed/.test(error.message)) fail(409, 'BOOKING_CONFLICT');
    throw error;
  }
  return id;
}
function groupHasPractice(slots) {
  return slots.some(({ booking_status }) => ['checked_in', 'completed', 'interrupted'].includes(booking_status));
}

function groupedCancellationReason(slots, now) {
  if (groupHasPractice(slots)) return 'in_practice';
  const booked = slots.filter(({ booking_status }) => booking_status === 'booked');
  if (!booked.length) return 'inactive';
  return booked.every(slot => Date.parse(slot.booking_start) > now) ? null : 'started';
}

export function groupCancellationFor(db, bookingId, userId, now) {
  const row = get(db, 'SELECT g.id,g.date,g.status,g.cancellation_digest FROM booking_groups g' +
    ' JOIN booking_group_slots s ON s.group_id=g.id WHERE s.booking_id=? AND g.user_id=?', bookingId, userId);
  if (!row) return null;
  let reason = 'inactive';
  if (row.status === 'active') {
    reason = keyParts(row.cancellation_digest) ? groupedCancellationReason(linkedSlots(db, row.id), now) : 'secret_unavailable';
  }
  return { bookingId: row.id, date: row.date, available: reason === null, reason };
}

function releaseGroup(ctx, row, reason, user, kind, futureOnly = false) {
  const { db, fail } = ctx;
  const slots = linkedSlots(db, row.id);
  const unavailable = groupedCancellationReason(slots, Date.now());
  if (unavailable === 'in_practice') fail(409, 'BOOKING_IN_PRACTICE');
  if (futureOnly && unavailable) {
    fail(409, unavailable === 'started' ? 'BOOKING_ALREADY_STARTED' : 'BOOKING_NOT_CANCELLABLE');
  }
  const time = nowISO();
  for (const bookingId of new Set(slots.map((slot) => slot.booking_id))) {
    run(db, "UPDATE bookings SET status='cancelled',cancelled_at=?,cancellation_kind=?,cancellation_reason=? WHERE id=? AND status='booked'", time, kind, reason, bookingId);
  }
  run(db, 'UPDATE booking_groups SET status=?,cancelled_at=?,cancellation_reason=? WHERE id=?', kind, time, reason, row.id);
  addEvent(db, row.id, kind, bookingSnapshot(row, slots, reason), user, time);
}
async function cancelBooking(ctx, args) {
  const user = ctx.needUser();
  const date = validDay(ctx, args.p_date);
  const exact = args.p_booking_id !== undefined;
  const id = args.p_booking_id;
  if (exact && (typeof id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))) {
    ctx.fail(400, 'INVALID_BOOKING_ID');
  }
  const owned = "SELECT * FROM booking_groups WHERE user_id=? AND date=? AND status='active'";
  const row = exact ? get(ctx.db, owned + ' AND id=?', user.id, date, id.toLowerCase()) : get(ctx.db, owned, user.id, date);
  if (!row) return 0;
  trackAttempt(ctx, 'cancellation:' + user.id);
  if (!(await matchesKey(args.p_cancel_secret, row.cancellation_digest))) return 0;
  return ctx.transaction(() => {
    const active = get(ctx.db, owned + ' AND id=? AND cancellation_digest=?', user.id, date, row.id, row.cancellation_digest);
    if (!active) return 0;
    releaseGroup(ctx, active, '用户使用取消密钥取消', user, 'cancelled', exact);
    return 1;
  });
}
const directBookingQuery = `SELECT b.*,r.robot_no,r.robot_name,u.name,u.student_id,u.email,
  (SELECT e.created_at FROM booking_events e WHERE e.booking_id=b.id AND e.event_type='created'
    ORDER BY e.created_at,e.id LIMIT 1) AS logged_creation,
  (SELECT e.created_at FROM booking_events e WHERE e.booking_id=b.id AND e.event_type IN ('cancelled','admin_cancelled')
    ORDER BY e.created_at DESC,e.id DESC LIMIT 1) AS logged_cancel_time,
  (SELECT e.event_type FROM booking_events e WHERE e.booking_id=b.id AND e.event_type IN ('cancelled','admin_cancelled')
    ORDER BY e.created_at DESC,e.id DESC LIMIT 1) AS logged_cancel_kind
  FROM bookings b LEFT JOIN booking_robots r ON r.device_id=b.device_id JOIN users u ON u.id=b.user_id
  WHERE NOT EXISTS(SELECT 1 FROM booking_group_slots s WHERE s.booking_id=b.id)`;

function ordinaryBookings(ctx, from, to) {
  const deviceLabels = new Map(ctx.catalog.devices.map(({ id, model }) => [id, model]));
  return all(ctx.db, directBookingQuery + ' AND b.start>=? AND b.start<?', after(from), after(to, 24))
    .map(row => normalizeOrdinary(row, deviceLabels.get(row.device_id)));
}

function normalizeOrdinary(row, model) {
  const date = day(Date.parse(row.start));
  const cancelled = row.status === 'cancelled';
  const status = cancelled ? (row.cancellation_kind || row.logged_cancel_kind || 'cancelled') : 'active';
  return {
    id: row.id, date, status, name: row.name, student_id: row.student_id, team: '', email: row.email.endsWith('.invalid') ? '' : row.email,
    command: '', source: 'lab', practice_status: row.status, can_admin_cancel: row.status === 'booked',
    created_at: row.created_at || row.logged_creation || null, cancelled_at: cancelled ? row.cancelled_at || row.logged_cancel_time || null : null,
    cancellation_reason: cancelled ? row.cancellation_reason || row.notes || '' : '',
    slots: [{ robot_no: row.robot_no, robot_name: row.robot_name || model || row.device_id, device_id: row.device_id,
      hour: Number(localTime(Date.parse(row.start)).slice(11, 13)), start: row.start, end: row.end, active: !cancelled }]
  };
}

export function recordDirectBookingCreated(ctx, id, actor) {
  const row = get(ctx.db, directBookingQuery + ' AND b.id=?', id);
  const record = normalizeOrdinary(row, ctx.catalog.devices.find(item => item.id === row.device_id)?.model);
  addEvent(ctx.db, id, 'created', bookingSnapshot(record, record.slots), actor, row.created_at);
}

export function cancelDirectBooking(ctx, id, actor, kind, reason, time = nowISO()) {
  const row = get(ctx.db, directBookingQuery + ' AND b.id=?', id);
  if (!row || row.status === 'cancelled') return false;
  if (row.status !== 'booked') ctx.fail(409, 'BOOKING_IN_PRACTICE');
  const change = run(ctx.db, `UPDATE bookings SET status='cancelled',cancelled_at=?,cancellation_kind=?,cancellation_reason=?
    WHERE id=? AND status='booked'`, time, kind, reason, id);
  if (!change.changes) return false;
  const record = normalizeOrdinary(row, ctx.catalog.devices.find(item => item.id === row.device_id)?.model);
  addEvent(ctx.db, id, kind, bookingSnapshot(record, record.slots, reason), actor, time);
  return true;
}
function managerData(ctx, args) {
  const { from, to } = dateWindow(ctx, args);
  const grouped = all(ctx.db, `SELECT id,date,status,name,student_id,team,email,command,created_at,cancelled_at,cancellation_reason
                 FROM booking_groups WHERE date BETWEEN ? AND ?`, from, to).map((row) => {
    const slots = linkedSlots(ctx.db, row.id);
    const status = slots.length && slots.every(slot => slot.booking_status === 'completed') ? 'completed'
      : slots.some(slot => slot.booking_status === 'checked_in') ? 'checked_in'
        : slots.some(slot => slot.booking_status === 'interrupted') ? 'interrupted' : undefined;
    return { ...row, source: 'grid', practice_status: status, can_admin_cancel: row.status === 'active' && !groupHasPractice(slots),
      slots: slots.map(({ robot_no, robot_name, hour, active }) => ({ robot_no, robot_name, hour, active: Boolean(active) })) };
  });
  const bookings = [...grouped, ...ordinaryBookings(ctx, from, to)]
    .sort((first, second) => second.date.localeCompare(first.date) || (second.created_at || '').localeCompare(first.created_at || '') || first.id.localeCompare(second.id));
  const events = all(ctx.db, `SELECT id,booking_id,event_type,actor_email,snapshot,created_at FROM booking_events
          WHERE date BETWEEN ? AND ? ORDER BY created_at DESC,id DESC`, from, to).map((row) => ({ ...row, snapshot: JSON.parse(row.snapshot) }));
  return { bookings, events };
}
function unlinkedDevices(ctx) {
  const linked = new Set(robotRows(ctx.db).map(({ device_id }) => device_id));
  return ctx.catalog.devices.filter(({ id, status }) => ['available', 'maintenance'].includes(status) && !linked.has(id))
    .map(({ id, model, status }) => ({ id, model, status }));
}
function superData(ctx, args) {
  const { from, to } = dateWindow(ctx, args);
  return {
    ...managerData(ctx, args),
    settings: preferences(ctx.db),
    lab_schedule: ctx.readBookingHours?.(),
    available_devices: unlinkedDevices(ctx),
    robots: robotRows(ctx.db).map(({ robot_no, robot_name, is_enabled, sort_order, updated_at }) =>
      ({ robot_no, robot_name, is_enabled: Boolean(is_enabled), sort_order, updated_at })),
    blocked_slots: all(ctx.db, `SELECT b.id,b.date,b.robot_no,r.robot_name,b.hour,b.reason,b.created_at FROM booking_blocks b
          JOIN booking_robots r ON r.robot_no=b.robot_no WHERE b.date BETWEEN ? AND ?
          ORDER BY b.date DESC,r.sort_order,b.robot_no,b.hour`, from, to)
  };
}
function saveRobot(ctx, args) {
  const number = integer(ctx, args.p_robot_no, 1, 999, 'INVALID_ROBOT_NO');
  const old = args.p_original_no == null ? null : integer(ctx, args.p_original_no, 1, 999, 'INVALID_ROBOT_NO');
  const name = typeof args.p_robot_name === 'string' ? args.p_robot_name.trim() : '';
  if (name.length < 1 || name.length > 80) ctx.fail(400, 'INVALID_ROBOT_NAME');
  const enabled = args.p_is_enabled !== false;
  const order = args.p_sort_order == null ? number : integer(ctx, args.p_sort_order, -100_000, 100_000, 'INVALID_SORT_ORDER');
  const updated = nowISO();
  return ctx.transaction(() => {
    if ((old === null || old !== number) && get(ctx.db, 'SELECT 1 FROM booking_robots WHERE robot_no=?', number)) ctx.fail(409, 'ROBOT_NO_ALREADY_EXISTS');
    if (old === null) {
      const existingDevice = text(args.p_device_id, 80, '已有设备编号', false);
      const deviceId = existingDevice || 'booking-robot-' + randomUUID();
      if (existingDevice && !unlinkedDevices(ctx).some((device) => device.id === deviceId)) ctx.fail(404, 'BOOKING_DEVICE_UNAVAILABLE');
      if (get(ctx.db, 'SELECT 1 FROM booking_robots WHERE device_id=?', deviceId)) ctx.fail(409, 'ROBOT_NO_ALREADY_EXISTS');
      run(ctx.db, 'INSERT INTO booking_robots VALUES(?,?,?,?,?,?)', number, deviceId, name, Number(enabled), order, updated);
    } else if (!run(ctx.db, 'UPDATE booking_robots SET robot_no=?,robot_name=?,is_enabled=?,sort_order=?,updated_at=? WHERE robot_no=?',
      number, name, Number(enabled), order, updated, old).changes) ctx.fail(404, 'ROBOT_NOT_FOUND');
    return true;
  });
}
function setBlock(ctx, args) {
  const date = validDay(ctx, args.p_date);
  const hour = integer(ctx, args.p_hour, 0, 23, 'INVALID_HOUR');
  const reason = text(args.p_reason, 1200, '停用原因', false);
  const number = args.p_robot_no === 'all' ? null : integer(ctx, args.p_robot_no, 1, 999, 'INVALID_ROBOT_NO');
  return ctx.transaction(() => {
    const robots = number === null ? robotRows(ctx.db) : all(ctx.db, 'SELECT robot_no FROM booking_robots WHERE robot_no=?', number);
    if (!robots.length) ctx.fail(404, 'ROBOT_NOT_FOUND');
    const save = ctx.db.prepare(`INSERT INTO booking_blocks(id,date,robot_no,hour,reason,created_at) VALUES(?,?,?,?,?,?)
         ON CONFLICT(date,robot_no,hour) DO UPDATE SET reason=excluded.reason RETURNING id`);
    const ids = robots.map(({ robot_no }) => save.get(randomUUID(), date, robot_no, hour, reason, nowISO()).id);
    return number === null ? ids : ids[0];
  });
}
function removeRobot(ctx, args) {
  const number = integer(ctx, args.p_robot_no, 1, 999, 'INVALID_ROBOT_NO');
  return ctx.transaction(() => {
    const robot = get(ctx.db, 'SELECT device_id FROM booking_robots WHERE robot_no=?', number);
    if (!robot) ctx.fail(404, 'ROBOT_NOT_FOUND');
    if (get(ctx.db, 'SELECT 1 FROM bookings WHERE device_id=?', robot.device_id) ||
       get(ctx.db, 'SELECT 1 FROM booking_group_slots WHERE robot_no=?', number)) ctx.fail(409, 'ROBOT_HAS_BOOKING_HISTORY');
    run(ctx.db, 'DELETE FROM booking_robots WHERE robot_no=?', number);
    return true;
  });
}
function superCancel(ctx, args, user) {
  const id = text(args.p_booking_id, 100, '预约编号');
  const reason = text(args.p_reason, 1200, '取消原因', false) || '管理员取消';
  return ctx.transaction(() => {
    const row = get(ctx.db, 'SELECT * FROM booking_groups WHERE id=?', id);
    if (row) {
      if (row.status !== 'active') return false;
      releaseGroup(ctx, row, reason, user, 'admin_cancelled');
      return true;
    }
    return cancelDirectBooking(ctx, id, user, 'admin_cancelled', reason);
  });
}
const operations = {
  get_booking_context: { action: (ctx) => getContext(ctx) },
  get_public_booking_slots: { action: publicSlots },
  create_booking_v2: { action: createBooking },
  cancel_booking_v2: { action: cancelBooking },
  manager_get_data: { staff: 'view', action: managerData },
  super_get_data: { staff: 'super', action: superData },
  super_save_robot: { staff: 'super', action: saveRobot },
  super_delete_robot: { staff: 'super', action: removeRobot },
  super_set_block: { staff: 'super', action: setBlock },
  super_remove_block: {
    staff: 'super',
    action: (ctx, args) => !!run(ctx.db, 'DELETE FROM booking_blocks WHERE id=?', text(args.p_block_id, 80, '停用编号')).changes
  },
  super_admin_cancel: { staff: 'super', action: superCancel },
  super_update_lab_hours: { staff: 'super', action: saveBookingHours },
  super_update_settings: {
    staff: 'super',
    action(ctx, args) {
      const hour = integer(ctx, args.p_switch_hour, 0, 23, 'INVALID_SWITCH_HOUR');
      const max = integer(ctx, args.p_max_hours, 1, 24, 'INVALID_MAX_HOURS');
      run(ctx.db, 'UPDATE booking_preferences SET switch_hour=?,max_hours_per_booking=?,updated_at=? WHERE id=1', hour, max, nowISO());
      return true;
    }
  },
  super_change_access_keys: {
    staff: 'super',
    async action(ctx, args, user) {
      if (user.role !== 'admin') ctx.fail(403, 'INVALID_ADMIN_KEY');
      const view = args.p_new_view_key;
      const superKey = args.p_new_admin_key;
      if (typeof view !== 'string' || view.length < 8 || view.length > 120) ctx.fail(400, 'VIEW_KEY_LENGTH');
      if (typeof superKey !== 'string' || superKey.length < 10 || superKey.length > 120) ctx.fail(400, 'ADMIN_KEY_LENGTH');
      if (view === superKey) ctx.fail(400, 'ACCESS_KEYS_MUST_DIFFER');
      const [viewDigest, superDigest] = await Promise.all([encodeKey(view), encodeKey(superKey)]);
      run(ctx.db, 'UPDATE booking_preferences SET view_digest=?,super_digest=?,updated_at=? WHERE id=1', viewDigest, superDigest, nowISO());
      return true;
    }
  }
};
export async function handleBooking(ctx) {
  if (ctx.path !== '/api/booking/rpc' || ctx.method !== 'POST') return false;
  const { name, args = {} } = await ctx.body();
  if (typeof name !== 'string' || !Object.hasOwn(operations, name)) ctx.fail(404, 'UNKNOWN_BOOKING_OPERATION');
  if (!args || typeof args !== 'object' || Array.isArray(args)) ctx.fail(400, 'INVALID_BOOKING_ARGUMENTS');
  const operation = operations[name];
  const user = operation.staff ? await staff(ctx, name === 'super_change_access_keys' ? args.p_admin_key : args.p_key, operation.staff) : null;
  ctx.json({ data: await operation.action(ctx, args, user) });
  return true;
}
