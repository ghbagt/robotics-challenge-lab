import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { chinaDay } from '../server/booking-hours.mjs';
import { handleCommunity, initCommunity } from '../server/community.mjs';
import { fail, json } from '../server/http.mjs';

const endpoint = '/api/admin/wallet/report';
const academy = '学院学生助管费';
const sponsor = '公牛基金赞助';
const november = '?from=2026-11-01&to=2026-11-30';

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users (id TEXT PRIMARY KEY,name TEXT,email TEXT,role TEXT)');
  const user = db.prepare('INSERT INTO users VALUES(?,?,?,?)');
  user.run('student', '=SUM(1,2)', 'private-student@example.test', 'student');
  user.run('other', '其他同学', 'private-other@example.test', 'student');
  user.run('admin', '对账管理员', 'private-admin@example.test', 'admin');
  user.run('teacher', '实训老师', 'private-teacher@example.test', 'teacher');
  initCommunity(db);

  const requests = db.prepare(`
    INSERT INTO community_awards_requests
      (id,user_id,kind,details,amount,cents_per_coin,state,amount_paid_cents,funding_source,created_at,
       resolved_at,admin_id,processing_admin_id,offline_paid_on,offline_reference)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `);
  const ledger = db.prepare('INSERT INTO community_ledger VALUES(?,?,?,?,?,?)');
  function seed(id, {
    state = 'approved', amount = 8, unit = 25, cents = null, funding = null, created = '2026-11-02T01:00:00.000Z',
    resolved = null, date = null, reference = null, delta = null, ledgerOwner = 'student', kind = 'redeem'
  } = {}) {
    requests.run(id, 'student', kind, '不得导出的申请说明', amount, unit, state, cents, funding, created, resolved,
      state === 'approved' ? 'admin' : null, state === 'processing' ? 'admin' : null, date, reference);
    if (delta !== null) ledger.run('ledger-' + id, ledgerOwner, delta, '回购扣币', 'request:' + id, created);
  }

  async function request(query = '', role = 'admin', method = 'GET') {
    const url = new URL(endpoint + query, 'http://localhost');
    const response = {};
    const res = {
      writeHead(status, headers) { Object.assign(response, { status, headers }); },
      end(body) { response.body = body; }
    };
    const handled = await handleCommunity({
      db, url, res, path: url.pathname, method, fail, json: payload => json(res, payload),
      needAdmin() {
        if (!role) fail(401, '请先登录');
        if (role !== 'admin') fail(403, '需要后台管理权限');
        return { id: 'admin', role };
      }
    });
    assert.equal(handled, true);
    return response;
  }

  async function report(query = november) {
    const response = await request(query);
    assert.equal(response.status, 200);
    assert.equal(response.headers['Cache-Control'], 'no-store');
    return JSON.parse(response.body);
  }

  return { db, seed, request, report };
}

test('admin report reconciles recorded pay dates, fallback dates, stored amounts and separate locked quotes', async t => {
  const { db, seed, report } = fixture(t);
  seed('paid-sponsor', {
    funding: sponsor, cents: 200, date: '2026-11-02', created: '2026-10-20T00:00:00.000Z',
    resolved: '2026-12-01T00:00:00.000Z', reference: '线下编号 201', delta: -8
  });
  seed('paid-legacy', {
    amount: 3, unit: 33, cents: 99, resolved: '2026-10-31T16:15:00.000Z', delta: -2, ledgerOwner: 'other',
    created: '2026-10-28T01:00:00.000Z'
  });
  seed('paid-academy', { funding: academy, amount: 2, unit: 40, cents: 75, date: '2026-11-15' });
  seed('actually-october', {
    funding: academy, cents: 200, date: '2026-10-31', created: '2026-10-20T23:00:00.000Z',
    resolved: '2026-10-31T16:45:00.000Z', delta: -8
  });
  seed('pending', { state: 'pending', amount: 4, unit: 11 });
  seed('processing', { state: 'processing', amount: 3, unit: 17 });
  seed('missing-date-payment', { delta: -8 });
  seed('open-invalid-quote', { state: 'pending', amount: 1, unit: 0 });
  seed('withdrawn-anomaly', { state: 'withdrawn', cents: 1, delta: -8 });
  seed('ordinary-rejection', { state: 'rejected' });
  seed('unrelated-service-coin', { kind: 'cleaning', delta: 8 });

  const changeCount = db.prepare('SELECT total_changes() AS changes').get().changes;
  const data = await report();
  assert.deepEqual(data.filters, { from: '2026-11-01', to: '2026-11-30', funding: 'all' });
  assert.deepEqual(data.summary, {
    paidCount: 3, paidCoins: 13, paidCents: 374, legacyDatedCount: 1, issueCount: 5,
    pending: { count: 2, coins: 5, quotedCents: 44 },
    processing: { count: 1, coins: 3, quotedCents: 51 }
  });
  assert.deepEqual(data.funding, [
    { fundingSource: academy, paidCount: 1, paidCoins: 2, paidCents: 75 },
    { fundingSource: sponsor, paidCount: 1, paidCoins: 8, paidCents: 200 },
    { fundingSource: null, paidCount: 1, paidCoins: 3, paidCents: 99 }
  ]);

  const rows = new Map(data.rows.map(row => [row.id, row]));
  assert.equal(rows.size, 8);
  assert.deepEqual(rows.get('paid-sponsor'), {
    id: 'paid-sponsor', state: 'approved', studentName: '=SUM(1,2)', processorName: '对账管理员', coinAmount: 8,
    centsPerCoin: 25, quotedCents: 200, paidCents: 200, fundingSource: sponsor,
    offlinePaidOn: '2026-11-02', offlineReference: '线下编号 201', reportOn: '2026-11-02', dateBasis: 'offline_paid',
    createdAt: '2026-10-20T00:00:00.000Z', resolvedAt: '2026-12-01T00:00:00.000Z', ledgerDelta: -8, issues: []
  });
  assert.equal(rows.get('paid-legacy').reportOn, '2026-11-01');
  assert.equal(rows.get('paid-legacy').dateBasis, 'recorded');
  assert.equal(rows.get('paid-legacy').offlinePaidOn, null);
  assert.deepEqual(rows.get('paid-legacy').issues, ['legacy_date', 'funding_missing', 'ledger_owner_mismatch', 'ledger_amount_mismatch']);
  assert.deepEqual(rows.get('paid-academy').issues, ['payment_quote_mismatch', 'ledger_missing']);
  assert.deepEqual(rows.get('missing-date-payment').issues, ['missing_date', 'missing_payment', 'funding_missing']);
  assert.deepEqual(rows.get('withdrawn-anomaly').issues, ['unexpected_ledger', 'unexpected_payment']);
  assert.deepEqual(rows.get('open-invalid-quote').issues, ['quote_missing']);
  assert.equal(rows.get('processing').dateBasis, 'requested');
  assert.equal(rows.get('processing').paidCents, null);
  assert.equal(rows.get('processing').processorName, '对账管理员');
  assert.equal(rows.get('pending').processorName, null);
  assert.equal(db.prepare('SELECT total_changes() AS changes').get().changes, changeCount);

  const funded = await report(november + '&funding=' + encodeURIComponent(sponsor));
  assert.deepEqual(funded.rows.map(row => row.id), ['paid-sponsor']);
  assert.deepEqual(funded.summary.pending, { count: 0, coins: 0, quotedCents: 0 });
  const unspecified = await report(november + '&funding=unspecified');
  assert.equal(unspecified.summary.paidCents, 99);
  assert.equal(unspecified.summary.processing.quotedCents, 51);
  assert.equal((await report('?from=2026-10-31&to=2026-10-31')).summary.paidCents, 200);
});

test('report is private, defaults to the current Beijing month and exports inert quoted CSV cells', async t => {
  const { seed, request, report } = fixture(t);
  seed('csv-evidence', {
    funding: academy, cents: 200, date: '2026-11-05', delta: -8, reference: '  @SUM("x")'
  });
  seed('unrecognized-source', { funding: '历史分类', cents: 200, date: '2026-11-05', delta: -8 });
  const unknown = await report(november + '&funding=unspecified');
  assert.equal(unknown.summary.paidCents, 200);
  assert.deepEqual(unknown.rows.map(row => [row.fundingSource, row.issues]), [[null, ['funding_unrecognized']]]);
  const today = chinaDay();
  assert.deepEqual((await report('')).filters, { from: today.slice(0, 7) + '-01', to: today, funding: 'all' });
  for (const role of [null, 'student', 'teacher']) {
    await assert.rejects(request(november, role), { status: role ? 403 : 401 });
    await assert.rejects(request(november + '&format=csv', role, 'HEAD'), { status: role ? 403 : 401 });
  }
  for (const query of ['?from=2026-02-29', '?from=2026-12-01&to=2026-11-30', '?funding=未知', '?format=txt']) {
    await assert.rejects(request(query), { status: 400 });
  }
  const query = november + '&format=csv';
  const csv = await request(query);
  assert.equal(csv.status, 200);
  assert.equal(csv.headers['Content-Type'], 'text/csv; charset=utf-8');
  assert.equal(csv.headers['Content-Disposition'], 'attachment; filename="buyback-2026-11-01-2026-11-30.csv"');
  assert.equal(csv.headers['Cache-Control'], 'private, no-store');
  assert.equal(csv.headers['Content-Length'], Buffer.byteLength(csv.body));
  assert.ok(csv.body.startsWith('\uFEFF'));
  assert.ok(csv.body.includes('"' + "'=SUM(1,2)" + '"'));
  assert.ok(csv.body.includes('"' + "'  @SUM(" + '""x"")"'));
  assert.ok(csv.body.includes('"线下实付日期"'));
  assert.ok(csv.body.includes('"锁定单价（分/币）"'));
  assert.ok(csv.body.includes('"200","200","-8"'));
  assert.doesNotMatch(csv.body, /private-(student|admin)|不得导出的申请说明/);

  const headCsv = await request(query, 'admin', 'HEAD');
  assert.equal(headCsv.body, undefined);
  assert.deepEqual(headCsv.headers, csv.headers);
  const headJson = await request(november, 'admin', 'HEAD');
  assert.equal(headJson.body, undefined);
  assert.match(headJson.headers['Content-Type'], /application\/json/);
});