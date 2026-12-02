import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handleCommunity, grantRegistration, initCommunity } from '../server/community.mjs';
import { fail } from '../server/http.mjs';
import { chinaDay } from '../server/booking-hours.mjs';

const student = { id: 'student', name: '申请人', role: 'student', email: 'test@example.test', verifiedAt: '2026-01-01' };
const first = { id: 'first', name: '管理员甲', role: 'admin' };
const second = { id: 'second', name: '管理员乙', role: 'admin' };

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users (id TEXT PRIMARY KEY,name TEXT,email TEXT,role TEXT)');
  for (const actor of [student, first, second]) db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(actor.id, actor.name, actor.email || null, actor.role);
  initCommunity(db);
  grantRegistration(db, student.id);
  db.prepare("INSERT INTO community_ledger VALUES (?,?,?,?,?,?)").run("circulated", student.id, 10, "论坛回答获采纳", "bounty-pay:fixture", new Date().toISOString());

  async function request(path, body, user = student) {
    const url = new URL(path, 'http://localhost');
    let response;
    const ctx = {
      db, user, url, path: url.pathname, method: body ? 'POST' : 'GET', catalog: { tracks: [], mentors: [] }, settings: {},
      body: async () => body, needUser: () => user, fail, json: value => { response = value; },
      needAdmin: () => { if (user.role !== 'admin') fail(403, '需要后台管理权限'); return user; },
    };
    assert.equal(await handleCommunity(ctx), true);
    return response;
  }

  const configure = buybackCents => request('/api/admin/settings', { buybackCents }, first);
  const redeem = amount => request('/api/wallet/requests', { kind: 'redeem', amount });
  const wallet = () => request('/api/wallet');
  const points = () => request('/api/admin?section=points', undefined, first);
  return { db, request, configure, redeem, wallet, points };
}

test('only the assigned administrator can settle a claimed buyback at the locked amount', async t => {
  const { db, request, configure, redeem, wallet, points } = fixture(t);
  await configure(25);
  const { id } = await redeem(8);
  const endpoint = '/api/admin/wallet/' + id;
  const offlinePaidOn = chinaDay();
  const payment = { state: 'approved', paidOffline: true, fundingSource: '公牛基金赞助', paidAmount: '8.00',
    offlinePaidOn, offlineReference: ' TEST-0042 ' };
  await assert.rejects(request(endpoint, payment, first), { status: 409 });
  await assert.rejects(request(endpoint + '/claim', {}, student), { status: 403 });
  const claims = await Promise.allSettled([request(endpoint + '/claim', {}, first), request(endpoint + '/claim', {}, second)]);
  assert.equal(claims.filter(value => value.status === 'fulfilled').length, 1);
  assert.equal(claims.find(value => value.status === 'rejected').reason.status, 409);
  const claimed = (await points()).requests.find(item => item.id === id);
  const processor = claimed.processing_admin_id === first.id ? first : second;
  const other = processor === first ? second : first;
  assert.ok(claimed.processing_at);
  assert.equal(claimed.processing_name, processor.name);
  await request(endpoint + '/claim', {}, processor);
  await assert.rejects(request(endpoint, payment, other), { status: 403 });
  await assert.rejects(request(endpoint + '/release', { unpaid: true, reason: '付款前撤销' }, other), { status: 403 });
  await assert.rejects(request('/api/wallet/requests/' + id + '/withdraw', {}), { status: 409 });
  await assert.rejects(redeem(3), { status: 409 });
  await assert.rejects(request('/api/community/questions', { title: '实训问题', details: '尝试用已预留金额', bounty: 203 }), { status: 409 });
  await configure(50);
  for (const paidAmount of ['4', '8.01', '8.000']) {
    await assert.rejects(request(endpoint, { ...payment, paidAmount }, processor), { status: 400 });
  }
  await assert.rejects(request(endpoint, { ...payment, fundingSource: '无效来源' }, processor), { status: 400 });
  await assert.rejects(request(endpoint, { ...payment, paidOffline: false }, processor), { status: 400 });
  for (const invalidDate of ['2026-02-30', '9999-12-31', 20260201]) {
    await assert.rejects(request(endpoint, { ...payment, offlinePaidOn: invalidDate }, processor), { status: 400 });
  }
  await assert.rejects(request(endpoint, { ...payment, offlineReference: '0'.repeat(121) }, processor), { status: 400 });
  assert.equal((await wallet()).reserved, 8);
  await request(endpoint, { ...payment, decision: '线下已核验的测试记录' }, processor);
  await assert.rejects(request(endpoint, payment, processor), { status: 409 });
  const actual = await wallet();
  assert.equal(actual.balance, 202);
  assert.equal(actual.ledgerBalance, 202);
  assert.equal(actual.heldBounty, 0);
  assert.equal(actual.reserved, 0);
  assert.deepEqual(actual.ledger.map(({ kind, delta, balanceAfter }) => ({ kind, delta, balanceAfter })), [
    { kind: 'buyback', delta: -8, balanceAfter: 202 },
    { kind: 'forum', delta: 10, balanceAfter: 210 },
    { kind: 'registration', delta: 200, balanceAfter: 200 },
  ]);
  const receipt = actual.requests.find(item => item.id === id);
  assert.equal(receipt.amount_paid_cents, 800);
  assert.equal(receipt.cents_per_coin, 100);
  assert.equal(receipt.funding_source, '公牛基金赞助');
  assert.equal(receipt.offline_paid_on, offlinePaidOn);
  assert.equal(Object.hasOwn(receipt, 'offline_reference'), false);
  assert.equal(Object.hasOwn((await request('/api/wallet', undefined, other)).requestsHistory, id), false);
  assert.deepEqual(actual.requestsHistory[id].map(change => change.to_state), ['pending', 'processing', 'approved']);
  assert.equal(actual.requestsHistory[id][2].actor, processor.name);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM community_ledger WHERE reference=?').get('request:' + id).count, 1);
  const audit = (await points()).buybackHistory[id];
  assert.equal((await points()).requests.find(item => item.id === id).offline_reference, 'TEST-0042');
  assert.deepEqual(audit.map(change => change.to_state), ['approved', 'processing', 'pending']);
  assert.deepEqual(audit.map(change => change.actor), [processor.name, processor.name, student.name]);
  assert.equal(audit[0].note, '线下已核验的测试记录');
  assert.ok(audit.every(change => Number.isFinite(Date.parse(change.created_at))));
});

test('an unpaid claim can return to pending and still reserves the coins until withdrawal', async t => {
  const { request, configure, redeem, wallet, points } = fixture(t);
  await configure(30);
  const { id } = await redeem(7);
  const endpoint = '/api/admin/wallet/' + id;
  await request(endpoint + '/claim', {}, first);
  await assert.rejects(request(endpoint + '/release', { reason: '未付款' }, first), { status: 400 });
  await assert.rejects(request(endpoint + '/release', { unpaid: true, reason: ' ' }, first), { status: 400 });
  await request(endpoint + '/release', { unpaid: true, reason: '确认未付款，改由另一位老师处理' }, first);
  assert.equal((await wallet()).reserved, 7);
  await request(endpoint + '/claim', {}, second);
  await request(endpoint + '/release', { unpaid: true, reason: '学生要求撤回' }, second);
  await request('/api/wallet/requests/' + id + '/withdraw', {});
  assert.equal((await wallet()).balance, 210);
  assert.equal((await wallet()).reserved, 0);
  const audit = (await points()).buybackHistory[id];
  assert.deepEqual(audit.map(change => change.to_state), ['withdrawn', 'pending', 'processing', 'pending', 'processing', 'pending']);
  assert.equal(audit[1].actor, second.name);
  assert.equal(audit[1].note, '学生要求撤回');
});

test('a bounty refund restores circulation only for eligible coins spent on that hold', async t => {
  const { db, wallet } = fixture(t);
  const record = db.prepare('INSERT INTO community_ledger VALUES (?,?,?,?,?,?)');
  const add = (id, delta, reference) => record.run(id, student.id, delta, '测试账目', reference, new Date().toISOString());
  grantRegistration(db, student.id);
  assert.equal((await wallet()).balance, 210);
  assert.equal((await wallet()).redeemable, 10);
  add('hold-one', -205, 'bounty-hold:one');
  assert.equal((await wallet()).redeemable, 5);
  add('refund-one', 205, 'bounty-refund:one');
  assert.equal((await wallet()).redeemable, 10);
  add('hold-two', -50, 'bounty-hold:two');
  assert.equal((await wallet()).redeemable, 10);
  add('refund-two', 50, 'bounty-refund:two');
  assert.equal((await wallet()).redeemable, 10);
});
