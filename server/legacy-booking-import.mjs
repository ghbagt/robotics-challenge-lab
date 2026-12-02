import { createHash } from 'node:crypto';
import { schoolEmailPattern } from './access-config.mjs';

const HOUR = 3_600_000;
const SHANGHAI_OFFSET = 8 * HOUR;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEGACY_STATES = new Set(['active', 'cancelled', 'admin_cancelled']);
const LEGACY_EVENTS = new Set(['created', 'cancelled', 'admin_cancelled']);
// booking.mjs accepts only valid salt:digest as a cancellation secret digest.
const UNAVAILABLE_CANCEL_SECRET = 'legacy-import:unavailable';
const SOURCE = 'robot-booking-v1-edgeone';
const sha256 = value => createHash('sha256').update(value).digest('hex');

export class LegacyBookingImportError extends Error {}

function invalid(message) {
  throw new LegacyBookingImportError(message);
}

function pickObject(value, required, optional, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      required.some(key => !Object.hasOwn(value, key)) ||
      Object.keys(value).some(key => !required.includes(key) && !optional.includes(key))) {
    invalid(label + '字段缺失或包含未授权字段');
  }
  return value;
}

function list(value, label) {
  if (!Array.isArray(value)) invalid(label + '必须是数组');
  return value;
}

function sourceUuid(value, label) {
  if (typeof value !== 'string' || !UUID.test(value)) invalid(label + '必须是 UUID');
  return value.toLowerCase();
}

function sourceIntegerId(value, label) {
  if (typeof value === 'number' && Number.isSafeInteger(value)) value = String(value);
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value) || BigInt(value) > 9223372036854775807n) {
    invalid(label + '必须是 PostgreSQL 正整数标识，建议使用字符串');
  }
  return value;
}

function boundedInteger(value, low, high, label) {
  if (!Number.isInteger(value) || value < low || value > high) invalid(label + '超出范围');
  return value;
}

function cleanText(value, limit, label, optional = false) {
  if (typeof value !== 'string' || value.length > limit || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) {
    invalid(label + '不是可用文本或超出长度');
  }
  const normalized = value.trim();
  if (!normalized && !optional) invalid(label + '不能为空');
  return normalized;
}

function localDay(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid(label + '需要上海日期 YYYY-MM-DD');
  const date = Date.parse(value + 'T00:00:00Z');
  if (!Number.isFinite(date) || new Date(date).toISOString().slice(0, 10) !== value || value.startsWith('0000-')) {
    invalid(label + '不是有效的上海日期');
  }
  return value;
}

function timestamp(value, label) {
  const parts = typeof value === 'string' &&
    /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|\+00:00|\+08:00)$/.exec(value);
  if (!parts) invalid(label + '需要带 Z、+00:00 或 +08:00 的 ISO 时间');
  const [, date, hour, minute, second, fraction = '', zone] = parts;
  localDay(date, label);
  if (Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) invalid(label + '时间无效');
  const micros = fraction.padEnd(6, '0');
  const raw = Date.parse(date + 'T' + hour + ':' + minute + ':' + second + '.' + micros.slice(0, 3) + zone);
  if (!Number.isFinite(raw)) invalid(label + '时间无效');
  const iso = new Date(raw).toISOString();
  if (iso.length !== 24 || iso.startsWith('0000-')) invalid(label + '换算后的 UTC 时间超出范围');
  return { iso, micros: iso.slice(0, -1) + micros.slice(3) + 'Z' };
}

function maybeTimestamp(value, label) {
  return value === null ? null : timestamp(value, label);
}

function slotTime(date, hour) {
  return new Date(Date.parse(date + 'T00:00:00Z') - SHANGHAI_OFFSET + hour * HOUR).toISOString();
}

function duplicate(seen, key, label) {
  if (seen.has(key)) invalid(label + '重复');
  seen.add(key);
}

function compareEvents(a, b) {
  return a.stamp.micros.localeCompare(b.stamp.micros) || (BigInt(a.id) < BigInt(b.id) ? -1 : 1);
}

function snapshotData(snapshot) {
  pickObject(snapshot, ['version', 'bookings', 'slots'], ['events'], '预约快照');
  if (snapshot.version !== 1) invalid('预约快照版本必须为 1');
  const groups = new Map();
  list(snapshot.bookings, '预约').forEach((value, index) => {
    const label = '预约第 ' + (index + 1) + ' 行';
    pickObject(value, ['id', 'date', 'user_id', 'team', 'status', 'created_at', 'cancelled_at'], ['cancellation_reason'], label);
    const id = sourceUuid(value.id, label + '编号');
    if (groups.has(id)) invalid(label + '编号重复');
    if (!LEGACY_STATES.has(value.status)) invalid(label + '状态无效');
    const created = timestamp(value.created_at, label + '创建时间');
    const cancelled = maybeTimestamp(value.cancelled_at, label + '取消时间');
    if ((value.status === 'active') !== (cancelled === null) || (cancelled && cancelled.micros < created.micros)) {
      invalid(label + '取消时间与状态不符');
    }
    const reason = cleanText(value.cancellation_reason ?? '', 1200, label + '取消原因', true);
    if (value.status === 'active' && reason) invalid(label + '活动预约不应带取消原因');
    groups.set(id, { id, date: localDay(value.date, label), oldUser: sourceUuid(value.user_id, label + '旧用户编号'),
      team: cleanText(value.team, 120, label + '队名'), status: value.status, created, cancelled, reason, slots: [], events: [] });
  });

  const slotIds = new Set();
  list(snapshot.slots, '预约时段').forEach((value, index) => {
    const label = '时段第 ' + (index + 1) + ' 行';
    pickObject(value, ['id', 'booking_id', 'date', 'robot_no', 'hour', 'active', 'created_at', 'cancelled_at'], [], label);
    const id = sourceIntegerId(value.id, label + '编号');
    duplicate(slotIds, id, label + '编号');
    const group = groups.get(sourceUuid(value.booking_id, label + '预约编号'));
    if (!group || localDay(value.date, label) !== group.date) invalid(label + '对应预约缺失或日期不一致');
    if (typeof value.active !== 'boolean' || value.active !== (group.status === 'active')) invalid(label + '启用状态与预约不一致');
    const created = timestamp(value.created_at, label + '创建时间');
    const cancelled = maybeTimestamp(value.cancelled_at, label + '取消时间');
    if ((cancelled === null) !== value.active || created.micros < group.created.micros ||
        (cancelled && (cancelled.micros < created.micros || cancelled.micros > group.cancelled.micros))) {
      invalid(label + '创建、取消时间与对应预约不一致');
    }
    group.slots.push({ id, oldRobot: boundedInteger(value.robot_no, 1, 999, label + '旧机器人号'),
      hour: boundedInteger(value.hour, 0, 23, label + '时段小时'), created, cancelled });
  });

  const eventIds = new Set();
  list(snapshot.events === undefined ? [] : snapshot.events, '预约事件').forEach((value, index) => {
    const label = '事件第 ' + (index + 1) + ' 行';
    pickObject(value, ['id', 'booking_id', 'event_type', 'created_at'], ['actor_user_id'], label);
    const id = sourceIntegerId(value.id, label + '编号');
    duplicate(eventIds, id, label + '编号');
    const group = groups.get(sourceUuid(value.booking_id, label + '预约编号'));
    if (!group || !LEGACY_EVENTS.has(value.event_type)) invalid(label + '对应预约缺失或事件类型无效');
    const stamp = timestamp(value.created_at, label + '记录时间');
    const cancelled = value.event_type !== 'created';
    if (stamp.micros < group.created.micros || (cancelled && (value.event_type !== group.status ||
      stamp.micros < group.cancelled.micros)) || (!cancelled && group.cancelled && stamp.micros > group.cancelled.micros)) {
      invalid(label + '记录时间或类型与预约状态不符');
    }
    const actor = value.actor_user_id === undefined || value.actor_user_id === null ? null :
      sourceUuid(value.actor_user_id, label + '旧记录人编号');
    if (group.events.some(event => event.type === value.event_type)) invalid(label + '同类事件重复');
    group.events.push({ id, type: value.event_type, stamp, actor });
  });

  for (const group of groups.values()) {
    if (group.slots.length === 0) invalid('每笔预约必须带至少一个实际旧时段');
    group.slots.sort((a, b) => a.oldRobot - b.oldRobot || a.hour - b.hour);
    const keys = new Set();
    for (const slot of group.slots) duplicate(keys, slot.oldRobot + ':' + slot.hour, '同一预约中的旧时段');
    group.events.sort(compareEvents);
  }
  return [...groups.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function mappingObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(label + '必须是映射对象');
  return Object.entries(value);
}

function mappingData(db, mapping) {
  pickObject(mapping, ['version', 'users', 'robots'], [], '映射');
  if (mapping.version !== 1) invalid('映射版本必须为 1');
  const users = new Map();
  const userRow = db.prepare('SELECT id,email,name,student_id,verified_at FROM users WHERE id=?');
  for (const [index, [oldKey, value]] of mappingObject(mapping.users, '用户映射').entries()) {
    const label = '用户映射第 ' + (index + 1) + ' 行';
    const key = sourceUuid(oldKey, label + '旧编号');
    if (users.has(key)) invalid(label + '旧编号重复');
    const account = userRow.get(cleanText(value, 100, label + '现有账号编号'));
    if (!account || !schoolEmailPattern.test(account.email) || !account.verified_at || !account.name.trim() || !account.student_id.trim()) {
      invalid(label + '没有对应的已核验武大账号');
    }
    timestamp(account.verified_at, label + '现有邮箱核验时间');
    users.set(key, account);
  }
  const robots = new Map();
  const byNumber = db.prepare('SELECT robot_no,device_id,is_enabled FROM booking_robots WHERE robot_no=?');
  const byDevice = db.prepare('SELECT robot_no,device_id,is_enabled FROM booking_robots WHERE device_id=? COLLATE BINARY');
  for (const [index, [oldKey, value]] of mappingObject(mapping.robots, '机器人映射').entries()) {
    const label = '机器人映射第 ' + (index + 1) + ' 行';
    if (!/^[1-9]\d{0,2}$/.test(oldKey)) invalid(label + '旧机器人号无效');
    pickObject(value, [], ['robot_no', 'device_id'], label);
    const number = value.robot_no === undefined ? null : boundedInteger(value.robot_no, 1, 999, label + '当前网格号');
    const device = value.device_id === undefined ? null : cleanText(value.device_id, 100, label + '当前设备编号');
    if (number === null && device === null) invalid(label + '至少提供当前网格号或设备编号');
    const target = number === null ? byDevice.get(device) : byNumber.get(number);
    if (!target || ![0, 1].includes(target.is_enabled) || (device !== null && target.device_id !== device)) {
      invalid(label + '与系统当前登记的网格设备不符');
    }
    robots.set(Number(oldKey), target);
  }
  return { users, robots };
}

function periodId(groupId, robotNo, firstHour) {
  const bytes = createHash('sha256').update(JSON.stringify([SOURCE, groupId, robotNo, firstHour])).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const value = bytes.toString('hex');
  return value.slice(0, 8) + '-' + value.slice(8, 12) + '-' + value.slice(12, 16) + '-' + value.slice(16, 20) + '-' + value.slice(20);
}

function bind(group, mappings) {
  const user = mappings.users.get(group.oldUser);
  if (!user) invalid('存在未映射的旧预约用户');
  const targets = new Set();
  const slots = group.slots.map(slot => {
    const target = mappings.robots.get(slot.oldRobot);
    if (!target) invalid('存在未映射的旧预约机器人');
    duplicate(targets, target.robot_no + ':' + slot.hour, '同一预约映射后的时段');
    return { ...slot, robot: target.robot_no, device: target.device_id, enabled: target.is_enabled === 1 };
  }).sort((a, b) => a.robot - b.robot || a.hour - b.hour);
  const events = group.events.map(event => {
    const actor = event.actor && mappings.users.get(event.actor);
    if (event.actor && !actor) invalid('存在未映射的旧事件记录人');
    return { ...event, currentActor: actor?.id || null, actorEmail: actor?.email || '' };
  });
  const periods = [];
  for (const slot of slots) {
    const last = periods.at(-1);
    if (last?.robot === slot.robot && last.lastHour + 1 === slot.hour) {
      last.lastHour = slot.hour;
      last.slots.push(slot);
    } else {
      periods.push({ robot: slot.robot, device: slot.device, enabled: slot.enabled,
        firstHour: slot.hour, lastHour: slot.hour, slots: [slot] });
    }
  }
  for (const period of periods) {
    period.id = periodId(group.id, period.robot, period.firstHour);
    period.start = slotTime(group.date, period.firstHour);
    period.end = slotTime(group.date, period.lastHour + 1);
  }
  const digest = sha256(JSON.stringify([SOURCE, group, user.id,
    slots.map(({ id, robot, device }) => [id, robot, device]), events.map(event => event.currentActor)]));
  return { ...group, user, periods, events, digest };
}

function preflight(db, groups) {
  const table = db.prepare('SELECT 1 FROM sqlite_master WHERE type=\'table\' AND name=?');
  for (const name of ['users', 'bookings', 'booking_robots', 'booking_groups', 'booking_group_slots', 'booking_blocks', 'booking_events']) {
    if (!table.get(name)) invalid('目标库缺少平台预约表，请使用已初始化的项目数据库副本');
  }
  const ledger = table.get('legacy_booking_imports') ?
    db.prepare('SELECT payload_sha256 FROM legacy_booking_imports WHERE source_group_id=?') : null;
  const existingSlot = ledger && db.prepare('SELECT 1 FROM legacy_booking_import_slots WHERE source_slot_id=?');
  const existingEvent = ledger && db.prepare('SELECT 1 FROM legacy_booking_import_events WHERE source_event_id=?');
  const savedGroup = db.prepare('SELECT 1 FROM booking_groups WHERE id=?');
  const savedBooking = db.prepare('SELECT 1 FROM bookings WHERE id=?');
  const blocked = db.prepare('SELECT 1 FROM booking_blocks WHERE date=? AND robot_no=? AND hour=?');
  const overlap = db.prepare(`SELECT 1 FROM bookings WHERE status!='cancelled' AND start<? AND end>? AND (device_id=? OR user_id=?)`);
  const duplicateDay = db.prepare(`SELECT 1 FROM booking_groups WHERE date=? AND status='active' AND
    (user_id=? OR name=? COLLATE NOCASE OR student_id=? COLLATE NOCASE OR team=? COLLATE NOCASE)`);
  const sourceIds = new Set(groups.map(group => group.id));
  const seenDay = new Set(), seenSlot = new Set(), seenPeriods = new Set();
  const pending = [];
  const now = new Date().toISOString();
  for (const group of groups) {
    const imported = ledger?.get(group.id);
    if (imported) {
      if (imported.payload_sha256 !== group.digest || !savedGroup.get(group.id)) invalid('已导入预约的来源内容或映射发生变化');
      continue;
    }
    if (savedGroup.get(group.id) || savedBooking.get(group.id)) invalid('旧预约编号与现有预约冲突');
    if (group.events.some(event => existingEvent?.get(event.id))) invalid('旧事件编号已出现在另一个导入批次');
    if (group.slots.some(slot => existingSlot?.get(slot.id))) invalid('旧时段编号已出现在另一个导入批次');
    const { user } = group;
    if (group.status === 'active') {
      if (duplicateDay.get(group.date, user.id, user.name, user.student_id, group.team)) {
        invalid('活动预约与当前系统同日账号、姓名、学号或队名冲突');
      }
      const keys = [user.id, user.name, user.student_id, group.team];
      for (const [index, key] of keys.entries()) {
        const noCase = index === 0 ? key : key.replace(/[A-Z]/g, letter => letter.toLowerCase());
        duplicate(seenDay, JSON.stringify([group.date, index, noCase]), '同批活动预约的同日身份或队名');
      }
    }
    for (const period of group.periods) {
      duplicate(seenPeriods, period.id, '导入后的子预约编号');
      if (sourceIds.has(period.id) || savedBooking.get(period.id) || savedGroup.get(period.id)) {
        invalid('计算出的子预约编号与当前或待导入记录冲突');
      }
      if (group.status !== 'active') continue;
      if (period.end > now && !period.enabled) invalid('尚未结束的活动预约映射到已停用设备');
      if (overlap.get(period.end, period.start, period.device, user.id)) invalid('活动预约与当前设备或账号时段冲突');
      for (const slot of period.slots) {
        if (blocked.get(group.date, slot.robot, slot.hour)) invalid('活动预约遇到已停用的当前网格时段');
        duplicate(seenSlot, JSON.stringify([group.date, period.device, slot.hour]), '同批活动预约的设备时段');
      }
    }
    pending.push(group);
  }
  return pending;
}

function writePending(db, groups) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS legacy_booking_imports (
      source_group_id TEXT PRIMARY KEY REFERENCES booking_groups(id),
      source_user_id TEXT NOT NULL, payload_sha256 TEXT NOT NULL,
      source_created_at TEXT NOT NULL, source_cancelled_at TEXT, imported_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS legacy_booking_import_slots (
      source_slot_id TEXT PRIMARY KEY,
      source_group_id TEXT NOT NULL REFERENCES legacy_booking_imports(source_group_id),
      booking_id TEXT NOT NULL REFERENCES bookings(id), source_robot_no INTEGER NOT NULL,
      hour INTEGER NOT NULL, source_created_at TEXT NOT NULL, source_cancelled_at TEXT
    );
    CREATE TABLE IF NOT EXISTS legacy_booking_import_events (
      source_event_id TEXT PRIMARY KEY, source_group_id TEXT NOT NULL REFERENCES legacy_booking_imports(source_group_id),
      event_id INTEGER NOT NULL UNIQUE REFERENCES booking_events(id), source_actor_user_id TEXT, source_created_at TEXT NOT NULL
    );
  `);
  const groupRow = db.prepare(`INSERT INTO booking_groups(id,date,user_id,email,name,student_id,team,command,cancellation_digest,
    status,created_at,cancelled_at,cancellation_reason) VALUES(?,?,?,?,?,?,?,'',?,?,?,?,?)`);
  const activity = db.prepare('INSERT INTO bookings(id,user_id,device_id,start,end,status) VALUES(?,?,?,?,?,?)');
  const hourSlot = db.prepare('INSERT INTO booking_group_slots(group_id,booking_id,robot_no,hour) VALUES(?,?,?,?)');
  const recordGroup = db.prepare('INSERT INTO legacy_booking_imports VALUES(?,?,?,?,?,?)');
  const recordSlot = db.prepare('INSERT INTO legacy_booking_import_slots VALUES(?,?,?,?,?,?,?)');
  const recordEvent = db.prepare('INSERT INTO legacy_booking_import_events VALUES(?,?,?,?,?)');
  const eventRow = db.prepare('INSERT INTO booking_events(booking_id,date,event_type,actor_email,snapshot,created_at) VALUES(?,?,?,?,?,?)');
  const importedAt = new Date().toISOString();
  for (const group of groups) {
    const { user } = group;
    groupRow.run(group.id, group.date, user.id, user.email, user.name, user.student_id, group.team,
      UNAVAILABLE_CANCEL_SECRET, group.status, group.created.iso, group.cancelled?.iso ?? null, group.reason);
    recordGroup.run(group.id, group.oldUser, group.digest, group.created.micros, group.cancelled?.micros ?? null, importedAt);
    for (const period of group.periods) {
      activity.run(period.id, user.id, period.device, period.start, period.end, group.status === 'active' ? 'booked' : 'cancelled');
      for (const slot of period.slots) {
        hourSlot.run(group.id, period.id, period.robot, slot.hour);
        recordSlot.run(slot.id, group.id, period.id, slot.oldRobot, slot.hour, slot.created.micros, slot.cancelled?.micros ?? null);
      }
    }
  }
  const events = groups.flatMap(group => group.events.map(event => ({ group, event })));
  events.sort((left, right) => compareEvents(left.event, right.event));
  for (const { group, event } of events) {
    const { user } = group;
    const snapshot = {
      date: group.date, name: user.name, student_id: user.student_id, team: group.team, email: user.email, command: '',
      slots: group.periods.flatMap(period => period.slots.map(({ hour }) => ({ robot_no: period.robot, hour }))),
      ...(event.type !== 'created' && group.reason ? { reason: group.reason } : {}),
      legacy: { source: SOURCE, event_id: event.id, captured_at: event.stamp.micros, reconstructed: true }
    };
    const saved = eventRow.run(group.id, group.date, event.type, event.actorEmail, JSON.stringify(snapshot), event.stamp.iso);
    recordEvent.run(event.id, group.id, saved.lastInsertRowid, event.actor, event.stamp.micros);
  }
}

export function importLegacyBookings(db, snapshot, mapping, { apply = false } = {}) {
  if (typeof apply !== 'boolean') invalid('写入选项必须是布尔值');
  const source = snapshotData(snapshot);
  db.exec(apply ? 'BEGIN IMMEDIATE' : 'BEGIN');
  try {
    const found = db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('users','booking_robots')").get().n;
    if (found !== 2) invalid('目标库缺少平台预约表，请使用已初始化的项目数据库副本');
    const mapped = mappingData(db, mapping);
    const pending = preflight(db, source.map(group => bind(group, mapped)));
    const report = {
      mode: apply ? 'apply' : 'dry-run',
      bookings: { input: source.length, pending: pending.length, previouslyImported: source.length - pending.length },
      periods: pending.reduce((sum, group) => sum + group.periods.length, 0),
      slots: pending.reduce((sum, group) => sum + group.slots.length, 0),
      events: pending.reduce((sum, group) => sum + group.events.length, 0)
    };
    if (apply && pending.length) writePending(db, pending);
    db.exec(apply ? 'COMMIT' : 'ROLLBACK');
    return report;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
