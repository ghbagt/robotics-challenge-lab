import { randomUUID } from 'node:crypto';
import { text } from './http.mjs';
import { bookingBlocked, cancelDirectBooking, closedBookingSlots, groupCancellationFor, linkedBooking, recordDirectBookingCreated } from './booking.mjs';
import { chinaDay, chinaMidnight, dateInBookingWindow, dayMs, labSlotWindows } from './booking-hours.mjs';
import { initLabLocation, recordLocationCheck } from './lab-location.mjs';
import { atomic } from './storage.mjs';
import { initRepairOperations, repairStudentRecords } from './repair-operations.mjs';

export function initLab(db) {
  initLabLocation(db);
  initRepairOperations(db);
  atomic(db, () => {
    const columns = new Set(db.prepare("PRAGMA table_info('loans')").all().map(({ name }) => name));
    if (!columns.has('returned_by')) db.exec('ALTER TABLE loans ADD COLUMN returned_by TEXT REFERENCES users(id)');
    if (!columns.has('return_reason')) db.exec('ALTER TABLE loans ADD COLUMN return_reason TEXT');
  });
}

function slotsFor(date, catalog, settings) {
  const devices = catalog.devices.filter(device => device.status === 'available');
  return labSlotWindows(date, settings).flatMap(slot => devices.map(device => ({ deviceId: device.id, ...slot })));
}

const interruptionJson = `CASE WHEN i.booking_id IS NOT NULL THEN
  json_object('recordedAt',i.recorded_at,'reason',i.reason,'openLoanCount',i.open_loan_count) END AS interruption`;
const interruptionJoin = 'LEFT JOIN booking_interruptions i ON i.booking_id=b.id';

function interruptionShape(row) {
  return row ? { recordedAt: row.recorded_at, reason: row.reason, openLoanCount: row.open_loan_count } : null;
}

export function adminLabBookings(db) {
  const bookings = db.prepare(`SELECT b.*,u.name,${interruptionJson},i.operator_name AS interruption_operator
    FROM bookings b JOIN users u ON u.id=b.user_id ${interruptionJoin} ORDER BY b.start DESC`).all();
  const closed = closedBookingSlots(db, bookings, Date.now());
  return bookings.map(({ interruption, interruption_operator: operatorName, ...row }) => ({
    ...row, slotBlocked: closed.has(row.id), interruption: interruption ? { ...JSON.parse(interruption), operatorName } : null
  }));
}

function bookingShape(db, row, now, slotBlocked) {
  const grouped = linkedBooking(db, row.id);
  const groupCancellation = grouped && row.status === 'booked' && Date.parse(row.start) > now
    ? groupCancellationFor(db, row.id, row.user_id, now) : null;
  return {
    id: row.id, deviceId: row.device_id, start: row.start, end: row.end, status: row.status, slotBlocked, grouped, groupCancellation,
    checkinAt: row.checkin_at, checkinModel: row.checkin_model, checkoutAt: row.checkout_at,
    createdAt: row.created_at, cancelledAt: row.cancelled_at,
    conditionIn: row.condition_in, conditionOut: row.condition_out, notes: row.notes,
    interruption: row.interruption ? JSON.parse(row.interruption) : null
  };
}
export function labFor(db, userId) {
  if (!userId) return { bookings: [], loans: [], repairs: [] };
  const now = Date.now();
  const bookings = db.prepare(`SELECT b.*,${interruptionJson} FROM bookings b ${interruptionJoin}
    WHERE b.user_id=? ORDER BY b.start DESC LIMIT 300`).all(userId);
  const closed = closedBookingSlots(db, bookings, now);
  return {
    bookings: bookings.map(row => bookingShape(db, row, now, closed.has(row.id))),
    loans: db.prepare('SELECT * FROM loans WHERE user_id=? ORDER BY borrowed_at DESC LIMIT 300').all(userId)
      .map((row) => ({ id: row.id, bookingId: row.booking_id, card: row.card, borrowedAt: row.borrowed_at, returnedAt: row.returned_at })),
    repairs: repairStudentRecords(db, userId)
  };
}

function interruptBooking(ctx, administrator, data) {
  const { db, fail, transaction } = ctx;
  const id = text(data.id, 100, '预约编号');
  const reason = text(data.reason, 1200, '中止原因');
  return transaction(() => {
    const booking = db.prepare('SELECT status,end,checkout_at FROM bookings WHERE id=?').get(id);
    if (!booking) fail(404, '预约不存在');
    if (booking.status === 'interrupted') {
      const saved = db.prepare('SELECT * FROM booking_interruptions WHERE booking_id=?').get(id);
      if (saved?.operator_id === administrator.id && saved.reason === reason) {
        return { id, status: 'interrupted', interruption: interruptionShape(saved) };
      }
      fail(409, '此实训已登记中止，原处理记录保留');
    }
    const now = Date.now();
    const end = Date.parse(booking.end);
    if (booking.status !== 'checked_in' || booking.checkout_at || !Number.isFinite(end) || end > now) {
      fail(409, '只能登记已超过预约结束时间且未签退的实训');
    }
    const openLoanCount = db.prepare('SELECT COUNT(*) AS total FROM loans WHERE booking_id=? AND returned_at IS NULL').get(id).total;
    const recordedAt = new Date(now).toISOString();
    db.prepare("UPDATE bookings SET status='interrupted' WHERE id=?").run(id);
    db.prepare('INSERT INTO booking_interruptions (booking_id,operator_id,operator_name,recorded_at,reason,open_loan_count) VALUES(?,?,?,?,?,?)')
      .run(id, administrator.id, administrator.name || '管理员', recordedAt, reason, openLoanCount);
    return { id, status: 'interrupted', interruption: { recordedAt, reason, openLoanCount } };
  });
}
function withinLab(data, settings, fail) {
  if (!settings.locationReady) fail(503, '管理员尚未配置签到位置');
  const { latitude, longitude, accuracy } = data;
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) ||
      Math.abs(longitude) > 180 || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > settings.maxAccuracy) {
    fail(400, '定位精度不足，请在实验室附近重试');
  }
  const radians = Math.PI / 180;
  const angle = Math.sin((latitude - settings.latitude) * radians / 2) ** 2 +
    Math.cos(latitude * radians) * Math.cos(settings.latitude * radians) *
    Math.sin((longitude - settings.longitude) * radians / 2) ** 2;
  const distance = 12_742_000 * Math.asin(Math.sqrt(Math.min(1, angle)));
  if (distance > settings.radiusMeters) fail(403, '当前位置超出实验室签到范围');
  return { latitude, longitude };
}

export async function handleLab(ctx) {
  const { db, catalog, settings, path, method, json, body, fail, needUser, needAdmin, url, transaction } = ctx;
  if (!path.startsWith('/api/lab/')) return false;
  if (method === 'GET' && path === '/api/lab/availability') {
    const now = Date.now();
    const firstDate = chinaDay(now);
    const date = url.searchParams.get('date') || firstDate;
    const hours = ctx.readBookingHours?.() ?? settings;
    if (!dateInBookingWindow(date, hours.bookingDays, now)) fail(400, '日期超出可预约范围');
    const lastDate = chinaDay(chinaMidnight(firstDate) + (hours.bookingDays - 1) * dayMs);
    const midnight = chinaMidnight(date);
    const occupied = db.prepare("SELECT device_id,user_id,start,end FROM bookings WHERE start<? AND end>? AND status!='cancelled'")
      .all(new Date(midnight + dayMs).toISOString(), new Date(midnight).toISOString());
    const items = slotsFor(date, catalog, hours).map(slot => {
      const within = row => row.start < slot.end && row.end > slot.start;
      let reason;
      if (Date.parse(slot.start) <= now) reason = 'past';
      else if (bookingBlocked(db, slot.deviceId, slot.start, slot.end)) reason = 'blocked';
      else if (occupied.some(row => row.device_id === slot.deviceId && within(row))) reason = 'occupied';
      else if (ctx.user && occupied.some(row => row.user_id === ctx.user.id && within(row))) reason = 'own_conflict';
      return { ...slot, available: !reason, ...(reason ? { reason } : {}) };
    });
    json({
      date, bookingWindow: { firstDate, lastDate }, serverNow: new Date(now).toISOString(),
      scheduleRevision: hours.revision, items
    });
    return true;
  }
  if (method !== 'POST') return false;
  const user = needUser();
  const data = await body();
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, '请提交有效的实训操作');
  const getBooking = (id) => {
    const row = db.prepare('SELECT * FROM bookings WHERE id=? AND user_id=?').get(text(id, 100, '预约编号'), user.id);
    if (!row) fail(404, '预约不存在');
    return row;
  };

  if (path === '/api/lab/book') {
    const id = randomUUID();
    transaction(() => {
      if (!db.prepare("SELECT 1 FROM progress WHERE user_id=? AND lesson_id='safety'").get(user.id)) {
        fail(403, '请先开始设备与电池安全培训');
      }
      const deviceId = text(data.deviceId, 80, '设备编号');
      const start = text(data.start, 40, '开始时间');
      const requested = start.length === 24 && /^[0-9]{4}-/.test(start) ? Date.parse(start) : NaN;
      const date = Number.isFinite(requested) ? chinaDay(requested) : '';
      const now = Date.now();
      const hours = ctx.readBookingHours?.() ?? settings;
      if (data.scheduleRevision !== undefined && data.scheduleRevision !== hours.revision) fail(409, '开放时段已更新，请刷新可预约时段');
      if (!dateInBookingWindow(date, hours.bookingDays, now) || requested <= now) fail(400, '请选择可预约的未来时段');
      const slot = labSlotWindows(date, hours).find(item => item.start === start);
      const devices = ctx.readBookingDevices?.() ?? catalog.devices;
      if (!slot || !devices.some(device => device.id === deviceId && device.status === 'available') ||
          bookingBlocked(db, deviceId, slot.start, slot.end)) fail(400, '所选设备或时段不可预约');
      if (db.prepare("SELECT 1 FROM bookings WHERE status!='cancelled' AND start < ? AND end > ? AND (device_id=? OR user_id=?)")
        .get(slot.end, slot.start, deviceId, user.id)) fail(409, '设备已被预约，或你已有重叠预约');
      db.prepare("INSERT INTO bookings (id,user_id,device_id,start,end,status,created_at) VALUES(?,?,?,?,?,'booked',?)")
        .run(id, user.id, deviceId, slot.start, slot.end, new Date(now).toISOString());
      recordDirectBookingCreated(ctx, id, user);
    });
    json({ id, status: 'booked' }, 201);
    return true;
  }
  if (path === '/api/lab/booking') {
    if (data.action === 'interrupt') {
      json(interruptBooking(ctx, needAdmin(), data));
      return true;
    }
    const response = transaction(() => {
      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      const booking = getBooking(data.id);
      if (data.action === 'cancel') {
        if (linkedBooking(db, booking.id)) fail(409, '请在机器人预约前台取消整笔预约');
        if (booking.status !== 'booked' || now >= Date.parse(booking.start)) fail(409, '只可在预约开始前取消');
        cancelDirectBooking(ctx, booking.id, user, 'cancelled', '学生在实训记录中取消', nowIso);
        return { status: 'cancelled' };
      }
      const checkingIn = data.action === 'checkin';
      if (!checkingIn && data.action !== 'checkout') fail(400, '未知操作');
      if (checkingIn && !db.prepare("SELECT 1 FROM progress WHERE user_id=? AND lesson_id='safety' AND status='passed'").get(user.id)) {
        fail(403, '实训前请通过设备与电池安全验收');
      }
      if (checkingIn && (booking.status !== 'booked' || now < Date.parse(booking.start) - 15 * 60_000 || now >= Date.parse(booking.end))) {
        fail(409, '仅在预约开始前 15 分钟至结束前可以签到');
      }
      if (checkingIn && bookingBlocked(db, booking.device_id, booking.start, booking.end)) {
        fail(409, '该预约时段已被管理员关闭，暂不能签到');
      }
      if (!checkingIn && booking.status !== 'checked_in') fail(409, '请先签到');
      const location = ctx.readLabLocation?.() ?? settings;
      const position = withinLab(data, location, fail);
      const condition = text(data.condition, 40, '设备状态');
      const notes = text(data.notes, 1200, '说明', false);
      if (!['normal', 'issue', '正常', '异常'].includes(condition)) fail(400, '请选择设备状态');
      const damaged = ['issue', '异常'].includes(condition);
      if (damaged && !notes) fail(400, '有设备异常时请填写说明');
      const createRepair = () => {
        const id = randomUUID();
        db.prepare("INSERT INTO repairs VALUES(?,?,?,?,?,'open',?)").run(id, user.id, booking.device_id, booking.id, notes, nowIso);
        return id;
      };
      if (checkingIn) {
        if (db.prepare("SELECT 1 FROM bookings WHERE status='checked_in' AND (user_id=? OR device_id=?)").get(user.id, booking.device_id)) {
          fail(409, '已有待签退的实训记录。若已超过预约结束时间，请联系管理员核对。');
        }
        const devices = ctx.readBookingDevices?.() ?? catalog.devices;
        const device = devices.find(item => item.id === booking.device_id);
        if (device?.status !== 'available') fail(409, '该设备当前停用');
        if (damaged) {
          const priorReport = db.prepare("SELECT id FROM repairs WHERE booking_id=? AND device_id=? AND status='open' AND description=? ORDER BY created_at,id LIMIT 1")
            .get(booking.id, booking.device_id, notes);
          db.prepare('UPDATE bookings SET condition_in=?,notes=? WHERE id=?').run(condition, notes, booking.id);
          return { status: 'booked', feedback: '已登记使用前异常并提交报修，设备状态确认后可签到', repairId: priorReport?.id || createRepair() };
        }
        if (db.prepare("SELECT 1 FROM repairs WHERE booking_id=? AND device_id=? AND status='open'").get(booking.id, booking.device_id)) {
          fail(409, '该预约已有待处理的使用前报修，请联系管理员确认设备状态');
        }
        const checkinModel = typeof device.model === 'string' ? device.model.trim() || null : null;
        db.prepare("UPDATE bookings SET status='checked_in',checkin_at=?,checkin_model=?,checkin_lat=?,checkin_lon=?,condition_in=?,notes=? WHERE id=?")
          .run(nowIso, checkinModel, position.latitude, position.longitude, condition, notes, booking.id);
        recordLocationCheck(db, booking.id, 'checkin', location, nowIso);
        return { status: 'checked_in', checkinModel, feedback: '签到成功' };
      }
      if (db.prepare('SELECT 1 FROM loans WHERE booking_id=? AND returned_at IS NULL').get(booking.id)) fail(409, '请先归还所借内存卡');
      db.prepare("UPDATE bookings SET status='completed',checkout_at=?,checkout_lat=?,checkout_lon=?,condition_out=?,notes=? WHERE id=?")
        .run(nowIso, position.latitude, position.longitude, condition, [booking.notes, notes].filter(Boolean).join('\n'), booking.id);
      recordLocationCheck(db, booking.id, 'checkout', location, nowIso);
      if (damaged) return { status: 'completed', feedback: '已签退并提交报修', repairId: createRepair() };
      return { status: 'completed', feedback: '签退成功' };
    });
    json(response);
    return true;
  }
  if (path === '/api/lab/repair') {
    const deviceId = text(data.deviceId, 80, '设备编号');
    if (!catalog.devices.some((item) => item.id === deviceId)) fail(404, '设备不存在');
    const booking = data.bookingId ? getBooking(data.bookingId) : null;
    if (booking && booking.device_id !== deviceId) fail(400, '预约与设备不匹配');
    const id = randomUUID();
    db.prepare("INSERT INTO repairs VALUES(?,?,?,?,?,'open',?)")
      .run(id, user.id, deviceId, booking?.id || null, text(data.description, 1200, '报修说明'), new Date().toISOString());
    json({ id }, 201);
    return true;
  }
  if (path === '/api/lab/card') {
    if (data.action === 'reconcile') {
      const administrator = needAdmin();
      const loanId = text(data.loanId, 100, '借用记录编号');
      const reason = text(data.reason, 1200, '归还核销说明');
      const response = transaction(() => {
        const loan = db.prepare('SELECT returned_at FROM loans WHERE id=?').get(loanId);
        if (!loan) fail(404, '借用记录不存在');
        if (loan.returned_at) fail(409, '该借用记录已经归还');
        const returnedAt = new Date().toISOString();
        db.prepare('UPDATE loans SET returned_at=?,returned_by=?,return_reason=? WHERE id=?')
          .run(returnedAt, administrator.id, reason, loanId);
        return { ok: true, loanId, returnedAt };
      });
      json(response);
      return true;
    }
    const response = transaction(() => {
      const booking = getBooking(data.bookingId);
      if (data.action === 'borrow') {
        if (booking.status !== 'checked_in') fail(409, '内存卡仅可在签到后、签退前借用');
        const card = text(data.card, 64, '内存卡编号');
        const active = db.prepare('SELECT id,booking_id FROM loans WHERE card=? AND returned_at IS NULL').get(card);
        if (active?.booking_id === booking.id) return { ok: true, loanId: active.id };
        if (active) fail(409, '该内存卡当前已借出');
        const loanId = randomUUID();
        db.prepare('INSERT INTO loans (id,user_id,booking_id,card,borrowed_at) VALUES(?,?,?,?,?)')
          .run(loanId, user.id, booking.id, card, new Date().toISOString());
        return { ok: true, loanId };
      }
      if (data.action !== 'return') fail(400, '未知内存卡操作');
      let loan;
      if (data.loanId !== undefined) {
        const loanId = text(data.loanId, 100, '借用记录编号');
        loan = db.prepare('SELECT id,returned_at FROM loans WHERE id=? AND booking_id=? AND user_id=?').get(loanId, booking.id, user.id);
      } else {
        const card = text(data.card, 64, '内存卡编号');
        const matches = db.prepare('SELECT id,returned_at FROM loans WHERE booking_id=? AND user_id=? AND card=? LIMIT 2')
          .all(booking.id, user.id, card);
        if (matches.length > 1) fail(409, '该内存卡在本次实训有多笔借用，请选择对应的借用记录归还');
        [loan] = matches;
      }
      if (!loan) fail(404, '未找到对应的借用记录');
      if (loan.returned_at) return { ok: true, loanId: loan.id, returnedAt: loan.returned_at };
      const returnedAt = new Date().toISOString();
      db.prepare('UPDATE loans SET returned_at=? WHERE id=?').run(returnedAt, loan.id);
      return { ok: true, loanId: loan.id, returnedAt };
    });
    json(response);
    return true;
  }
  return false;
}
