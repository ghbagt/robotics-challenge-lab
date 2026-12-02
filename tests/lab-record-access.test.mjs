import assert from 'node:assert/strict';
import test from 'node:test';
import { renderLabBooking } from '../public/lab-booking.js';

const now = Date.now();
const at = offset => new Date(now + offset * 60_000).toISOString();
const reservation = (id, status, start, end) => ({ id, status, start: at(start), end: at(end), deviceId: 'robot-1' });
const future = reservation('future', 'booked', 60, 90);
const next = reservation('next', 'booked', 20, 40);
const session = reservation('current', 'checked_in', -10, 15);
const interrupted = reservation('interrupted', 'interrupted', -130, -100);
const inventory = { tracks: [], lessons: [], devices: [{ id: 'robot-1', model: 'ROSMan', status: 'available' }] };
const escape = text => String(text).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

function context(query = '', bookings = [], loans = [], user = { id: 'student' }) {
  return {
    user, params: new URLSearchParams(query), escape,
    data: { catalog: inventory, progress: { safety: { status: 'passed' } }, lab: { bookings, loans } },
  };
}

test('student lab navigation favors an active session, then outstanding card, then earliest next reservation', () => {
  const loan = { id: 'loan', bookingId: interrupted.id };
  const current = renderLabBooking(context('device=robot-1', [future, next, interrupted, session], [loan]));
  assert.match(current, /正在实训/);
  assert.match(current, /device=robot-1&amp;record=current/);
  assert.doesNotMatch(current, /record=interrupted|record=next|record=future/);
  const due = renderLabBooking(context('', [future, next, interrupted], [loan]));
  assert.match(due, /待归还 1 张内存卡/);
  assert.match(due, /record=interrupted/);
  const upcoming = renderLabBooking(context('', [future, next, interrupted], [{ ...loan, returnedAt: at(0) }]));
  assert.match(upcoming, /下一次预约/);
  assert.match(upcoming, /record=next/);
  const overdue = renderLabBooking(context('', [reservation('old', 'checked_in', -60, -20), next]));
  assert.match(overdue, /预约已结束，待签退/);
});

test('record mode preserves booking context and handles foreign/duplicate identifiers privately', () => {
  const exact = renderLabBooking(context('device=robot-1&record=current', [session]));
  assert.match(exact, /href="#\/lab\?device=robot-1"/);
  assert.doesNotMatch(exact, /data-lab-booking-form|没有这条实训记录/);
  const all = renderLabBooking(context('record=all'));
  assert.doesNotMatch(all, /data-lab-booking-form|没有这条实训记录/);
  for (const query of ['record=other-student', 'record=current&record=all']) {
    const markup = renderLabBooking(context(query, [session]));
    assert.match(markup, /当前账户没有这条实训记录/);
    assert.doesNotMatch(markup, /other-student|record=current|data-lab-booking-form/);
  }
  const guest = renderLabBooking(context('record=current', [session], [], null));
  assert.match(guest, /登录后即可选择时段并预约/);
  assert.doesNotMatch(guest, /正在实训|没有这条实训记录|data-lab-practice-current/);
});
