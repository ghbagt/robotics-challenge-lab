import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import test from 'node:test';
import { handleBooking, initBooking } from '../server/booking.mjs';
import { chinaDay, chinaTime, hourMs } from '../server/booking-hours.mjs';
import { handleCommunity } from '../server/community.mjs';
import { fail } from '../server/http.mjs';
import { adminLabBookings, handleLab, initLab, labFor } from '../server/lab.mjs';
import { atomic, openDatabase } from '../server/storage.mjs';

async function fixture(t) {
  const root = resolve('.runtime');
  await mkdir(root, { recursive: true });
  const temporary = await mkdtemp(join(root, 'lab-lifecycle-'));
  assert.ok(temporary.startsWith(root + sep));

  const db = openDatabase(temporary);
  t.after(async () => {
    db.close();
    await rm(temporary, { recursive: true, force: true });
  });
  initBooking(db);
  initLab(db);

  const devices = ['station-01', 'station-02'].map((id) => ({ id, model: 'ROSMan', status: 'available' }));
  const student = { id: 'student', role: 'student' };
  const otherStudent = { id: 'other-student', role: 'student' };
  const teacher = { id: 'teacher', role: 'teacher' };
  const admin = { id: 'admin', role: 'admin' };
  const now = Date.now();
  const verified = new Date(now).toISOString();
  const insertUser = db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?)');
  const passSafety = db.prepare("INSERT INTO progress (user_id,lesson_id,status,updated_at) VALUES(?,'safety','passed',?)");
  for (const user of [student, otherStudent, teacher, admin]) {
    insertUser.run(user.id, user.id + '@example.test', user.id, user.id, '测试', user.role, verified, verified);
    if (user.role === 'student') passSafety.run(user.id, verified);
  }
  const addBooking = db.prepare("INSERT INTO bookings (id,user_id,device_id,start,end,status) VALUES(?,?,?,?,?,'booked')");
  const start = new Date(now + 60_000).toISOString();
  const end = new Date(now + 3_600_000).toISOString();
  addBooking.run('booking', student.id, devices[0].id, start, end);
  addBooking.run('other-booking', otherStudent.id, devices[1].id, start, end);
  const settings = { locationReady: true, latitude: 30.5, longitude: 114.3, radiusMeters: 100, maxAccuracy: 50 };
  let liveLocation = settings;
  const setLocation = fields => { liveLocation = { ...settings, ...fields }; };

  async function post(handler, path, payload, user = student, beforeTransaction) {
    let result;
    const handled = await handler({
      db, path, method: 'POST', fail,
      catalog: { devices: devices.map(device => ({ ...device })) },
      readBookingDevices: () => devices,
      settings,
      readLabLocation: () => liveLocation,
      needUser: () => user,
      needAdmin: () => {
        if (user.role !== 'admin') fail(403, '需要后台管理权限');
        return user;
      },
      transaction: (operation) => {
        beforeTransaction?.();
        return atomic(db, operation);
      },
      body: async () => payload,
      json: (body) => { result = body; }
    });
    assert.equal(handled, true);
    return result;
  }

  const attendance = (action, condition, notes = '', { bookingId = 'booking', user, beforeTransaction } = {}) =>
    post(handleLab, '/api/lab/booking', {
      id: bookingId, action, condition, notes, latitude: 30.5, longitude: 114.3, accuracy: 9
    }, user, beforeTransaction);
  const card = (action, payload, user, beforeTransaction) => post(handleLab, '/api/lab/card', {
    bookingId: 'booking', action, ...payload
  }, user, beforeTransaction);
  return { db, temporary, devices, student, otherStudent, teacher, admin, attendance, card, post, setLocation };
}

test('attendance checks the location that is active at write time and records only accepted events', async t => {
  const { db, attendance, post, setLocation } = await fixture(t);
  await assert.rejects(attendance('checkin', 'normal', '', { beforeTransaction: () => setLocation({ latitude: 30.6 }) }), { status: 403 });
  const count = () => db.prepare('SELECT COUNT(*) AS total FROM booking_location_checks').get().total;
  assert.equal(count(), 0);
  const checkin = await post(handleLab, '/api/lab/booking', {
    id: 'booking', action: 'checkin', condition: 'normal', latitude: 30.6, longitude: 114.3, accuracy: 9,
  });
  assert.equal(checkin.status, 'checked_in');
  assert.equal(count(), 1);
  await assert.rejects(attendance('checkout', 'normal', '', { beforeTransaction: () => setLocation({ latitude: 30.7 }) }), { status: 403 });
  assert.equal(count(), 1);
  assert.equal(db.prepare('SELECT status FROM bookings WHERE id=?').get('booking').status, 'checked_in');
});

test('a closed reservation slot blocks new attendance without losing bookings or an active checkout', async t => {
  const { db, devices, student, otherStudent, admin, attendance, post } = await fixture(t);
  const now = Date.now();
  const stamp = value => new Date(value).toISOString();
  const nextHour = Math.floor(now / hourMs) * hourMs + hourMs;
  db.prepare('UPDATE bookings SET start=?,end=?').run(stamp(now - 120_000), stamp(now + 1_800_000));
  db.prepare("INSERT INTO booking_robots VALUES(1,?,'实训一号',1,1,?)").run(devices[0].id, stamp(now));
  db.prepare("INSERT INTO bookings (id,user_id,device_id,start,end,status) VALUES(?,?,?,?,?,'booked')")
    .run('adjacent', student.id, devices[0].id, stamp(nextHour), stamp(nextHour + hourMs));
  const rpc = (name, args, user = admin) => post(handleBooking, '/api/booking/rpc', { name, args }, user);
  const close = () => rpc('super_set_block', {
    p_robot_no: 1, p_date: chinaDay(now), p_hour: Number(chinaTime(now).slice(11, 13)), p_reason: '工位临时检修'
  });
  const block = await close();
  await assert.rejects(attendance('checkin', 'normal'), { status: 409, message: '该预约时段已被管理员关闭，暂不能签到' });
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM booking_location_checks').get().count, 0);
  const learner = labFor(db, student.id).bookings;
  assert.equal(learner.find(item => item.id === 'booking').slotBlocked, true);
  assert.equal(learner.find(item => item.id === 'booking').status, 'booked');
  assert.equal(learner.find(item => item.id === 'adjacent').slotBlocked, false);
  assert.equal(labFor(db, otherStudent.id).bookings[0].slotBlocked, false);
  assert.equal(adminLabBookings(db).find(item => item.id === 'booking').slotBlocked, true);

  await rpc('super_remove_block', { p_block_id: block.data });
  assert.equal(labFor(db, student.id).bookings.find(item => item.id === 'booking').slotBlocked, false);
  assert.equal((await attendance('checkin', 'normal')).status, 'checked_in');
  await close();
  assert.equal((await attendance('checkout', 'normal')).status, 'completed');
  assert.equal((await attendance('checkin', 'normal', '', { user: otherStudent, bookingId: 'other-booking' })).status, 'checked_in');
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM booking_location_checks').get().count, 3);
});

test('an abnormal pre-check records one repair and defers attendance until resolution', async (t) => {
  const { db, student, admin, attendance, post } = await fixture(t);
  await assert.rejects(attendance('checkin', 'issue'), { status: 400 });

  const issue = '前轮松动';
  const reported = await attendance('checkin', 'issue', issue);
  assert.equal(reported.status, 'booked');
  assert.ok(reported.repairId);
  const duplicate = await attendance('checkin', 'issue', issue);
  assert.equal(duplicate.repairId, reported.repairId);

  const before = labFor(db, student.id);
  assert.equal(before.bookings[0].conditionIn, 'issue');
  assert.equal(before.bookings[0].notes, issue);
  assert.equal(before.bookings[0].checkinAt, null);
  assert.equal(before.bookings[0].checkinModel, null);
  assert.equal(before.bookings[0].checkoutAt, null);
  assert.deepEqual(before.repairs.map(({ id, description, status }) => ({ id, description, status })), [
    { id: reported.repairId, description: issue, status: 'open' }
  ]);
  await assert.rejects(attendance('checkin', 'normal'), { status: 409, message: /待处理的使用前报修/ });
  await assert.rejects(attendance('checkout', 'normal'), { status: 409 });

  const otherReported = await attendance('checkin', 'issue', '外壳有裂纹');
  assert.notEqual(otherReported.repairId, reported.repairId);
  const repairUrl = '/api/admin/repairs/' + reported.repairId;
  await assert.rejects(post(handleCommunity, repairUrl, { status: 'resolved' }), { status: 403 });
  assert.deepEqual(await post(handleCommunity, repairUrl, { status: 'resolved' }, admin), { ok: true });
  await assert.rejects(attendance('checkin', 'normal'), { status: 409 });
  await post(handleCommunity, '/api/admin/repairs/' + otherReported.repairId, { status: 'resolved' }, admin);

  assert.equal((await attendance('checkin', 'normal', '复查完成')).status, 'checked_in');
  const checkedIn = labFor(db, student.id);
  assert.ok(checkedIn.bookings[0].checkinAt);
  assert.equal(checkedIn.bookings[0].conditionIn, 'normal');
  assert.equal(checkedIn.repairs.length, 2);
  assert.ok(checkedIn.repairs.every((repair) => repair.status === 'resolved'));

  const checkedOut = await attendance('checkout', 'issue', '轮胎磨损');
  assert.equal(checkedOut.status, 'completed');
  assert.notEqual(checkedOut.repairId, reported.repairId);
  const after = labFor(db, student.id);
  assert.ok(after.bookings[0].checkoutAt);
  assert.equal(after.bookings[0].conditionOut, 'issue');
  assert.equal(after.bookings[0].notes, '复查完成\n轮胎磨损');
  assert.equal(after.repairs.find((repair) => repair.id === checkedOut.repairId).status, 'open');
});

test('device maintenance changed during check-in prevents entry while signed-in users can leave', async (t) => {
  const { db, devices, attendance } = await fixture(t);
  await assert.rejects(attendance('checkin', 'normal', '', {
    beforeTransaction: () => { devices[0].status = 'maintenance'; }
  }), { status: 409, message: /设备当前停用/ });
  assert.equal(db.prepare('SELECT status FROM bookings WHERE id=?').get('booking').status, 'booked');
  devices[0].status = 'available';
  await attendance('checkin', 'normal');
  devices[0].status = 'maintenance';
  assert.equal((await attendance('checkout', 'normal')).status, 'completed');
});


test('successful check-in freezes the model from the live device registry', async (t) => {
  const { db, temporary, devices, student, otherStudent, attendance, post } = await fixture(t);
  assert.equal(labFor(db, student.id).bookings[0].checkinModel, null);
  assert.equal(labFor(db, otherStudent.id).bookings[0].checkinModel, null);

  const result = await post(handleLab, '/api/lab/booking', {
    id: 'booking', action: 'checkin', condition: 'normal', latitude: 30.5, longitude: 114.3, accuracy: 9,
    checkinModel: '请求正文声明的机型'
  }, student, () => { devices[0].model = 'Mini Pi+'; });
  assert.equal(result.checkinModel, 'Mini Pi+');
  assert.equal(labFor(db, student.id).bookings[0].checkinModel, 'Mini Pi+');
  assert.deepEqual(labFor(db, otherStudent.id).bookings.map(item => [item.id, item.checkinModel]), [['other-booking', null]]);

  devices.splice(0, 1);
  assert.equal((await attendance('checkout', 'normal')).status, 'completed');
  const restored = openDatabase(temporary);
  try {
    assert.equal(labFor(restored, student.id).bookings[0].checkinModel, 'Mini Pi+');
  } finally {
    restored.close();
  }
});

test('legacy signed-in bookings leave the model unknown and can still check out', async (t) => {
  const { db, devices, student, attendance } = await fixture(t);
  db.prepare("UPDATE bookings SET status='checked_in',checkin_at=? WHERE id='booking'").run(new Date().toISOString());
  devices[0].status = 'maintenance';
  assert.equal((await attendance('checkout', 'normal')).status, 'completed');
  const booking = labFor(db, student.id).bookings[0];
  assert.equal(booking.status, 'completed');
  assert.equal(booking.checkinModel, null);
});

test('card checkout and borrowing use the attendance state inside the write transaction', async (t) => {
  const { db, temporary, attendance, card, student, otherStudent } = await fixture(t);
  await assert.rejects(card('borrow', { card: 'SD-01' }), { status: 409 });
  await attendance('checkin', 'normal');
  await attendance('checkin', 'normal', '', { bookingId: 'other-booking', user: otherStudent });

  const otherConnection = openDatabase(temporary);
  try {
    await assert.rejects(card('borrow', { card: 'SD-01' }, student, () => {
      atomic(otherConnection, () => {
        otherConnection.prepare("UPDATE bookings SET status='completed',checkout_at=? WHERE id='booking'").run(new Date().toISOString());
      });
    }), { status: 409 });
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM loans WHERE booking_id='booking'").get().count, 0);

    await assert.rejects(attendance('checkout', 'normal', '', {
      bookingId: 'other-booking', user: otherStudent,
      beforeTransaction: () => atomic(otherConnection, () => {
        otherConnection.prepare("INSERT INTO loans (id,user_id,booking_id,card,borrowed_at) VALUES('competing-loan',?,'other-booking','SD-01',?)")
          .run(otherStudent.id, new Date().toISOString());
      })
    }), { status: 409 });
    assert.equal(db.prepare("SELECT status FROM bookings WHERE id='other-booking'").get().status, 'checked_in');

    t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
    let committedReturnAt;
    await attendance('checkout', 'normal', '', {
      bookingId: 'other-booking', user: otherStudent,
      beforeTransaction: () => atomic(otherConnection, () => {
        t.mock.timers.tick(1000);
        committedReturnAt = new Date().toISOString();
        otherConnection.prepare("UPDATE loans SET returned_at=? WHERE id='competing-loan'").run(committedReturnAt);
      })
    });
    assert.ok(db.prepare("SELECT checkout_at FROM bookings WHERE id='other-booking'").get().checkout_at >= committedReturnAt);
  } finally {
    otherConnection.close();
  }
});

test('card retries are idempotent by loan record and never release a later loan', async (t) => {
  const { db, student, otherStudent, attendance, card } = await fixture(t);
  await attendance('checkin', 'normal');
  await attendance('checkin', 'normal', '', { bookingId: 'other-booking', user: otherStudent });

  const first = await card('borrow', { card: 'SD-1' });
  assert.deepEqual(await card('borrow', { card: ' sd-1 ' }), first);
  await assert.rejects(card('borrow', { bookingId: 'other-booking', card: 'sd-1' }, otherStudent), { status: 409 });
  await assert.rejects(card('return', { bookingId: 'other-booking', loanId: first.loanId }, otherStudent), { status: 404 });
  await assert.rejects(card('return', { loanId: first.loanId }, otherStudent), { status: 404 });
  const returned = await card('return', { card: 'sd-1' });
  assert.equal(returned.loanId, first.loanId);

  const second = await card('borrow', { card: 'SD-1' });
  assert.notEqual(second.loanId, first.loanId);
  assert.deepEqual(await card('return', { loanId: first.loanId }), returned);
  await assert.rejects(card('return', { card: 'SD-1' }), { status: 409 });
  const secondRow = db.prepare('SELECT returned_at FROM loans WHERE id=?').get(second.loanId);
  assert.equal(secondRow.returned_at, null);
  await assert.rejects(attendance('checkout', 'normal'), { status: 409 });
  assert.equal((await card('return', { loanId: second.loanId }, student)).loanId, second.loanId);
  assert.equal((await attendance('checkout', 'normal')).status, 'completed');
});

test('legacy open loans are recoverable, and staff reconciliations keep their first audit record', async (t) => {
  const { db, student, otherStudent, teacher, admin, attendance, card } = await fixture(t);
  await attendance('checkin', 'normal');
  await attendance('checkout', 'normal');
  const addLegacyLoan = db.prepare("INSERT INTO loans (id,user_id,booking_id,card,borrowed_at) VALUES(?,?,'booking',?,?)");
  const bookedAt = db.prepare("SELECT checkin_at FROM bookings WHERE id='booking'").get().checkin_at;
  addLegacyLoan.run('old-owner-loan', student.id, 'SD-OWNER', bookedAt);
  addLegacyLoan.run('old-staff-loan', student.id, 'SD-STAFF', bookedAt);
  initLab(db);

  await assert.rejects(card('return', { loanId: 'old-owner-loan' }, otherStudent), { status: 404 });
  await assert.rejects(card('borrow', { card: 'SD-OWNER' }), { status: 409 });
  assert.equal((await card('return', { loanId: 'old-owner-loan' })).loanId, 'old-owner-loan');

  const reconcile = { loanId: 'old-staff-loan', reason: '已清点并确认归还' };
  await assert.rejects(card('reconcile', reconcile), { status: 403 });
  await assert.rejects(card('reconcile', reconcile, teacher), { status: 403 });
  await assert.rejects(card('reconcile', { ...reconcile, reason: '  ' }, admin), { status: 400 });
  assert.equal(db.prepare('SELECT returned_at FROM loans WHERE id=?').get(reconcile.loanId).returned_at, null);
  const returned = await card('reconcile', reconcile, admin);
  await assert.rejects(card('reconcile', { ...reconcile, reason: '重试不应覆盖原记录' }, admin), { status: 409 });
  assert.deepEqual(await card('return', { loanId: reconcile.loanId }), returned);
  initLab(db);
  const evidence = db.prepare('SELECT returned_by, return_reason, returned_at FROM loans WHERE id=?').get(reconcile.loanId);
  assert.equal(evidence.returned_by, admin.id);
  assert.equal(evidence.return_reason, reconcile.reason);
  assert.equal(evidence.returned_at, returned.returnedAt);

  await attendance('checkin', 'normal', '', { bookingId: 'other-booking', user: otherStudent });
  const next = await card('borrow', { bookingId: 'other-booking', card: 'SD-STAFF' }, otherStudent);
  assert.notEqual(next.loanId, reconcile.loanId);
});
