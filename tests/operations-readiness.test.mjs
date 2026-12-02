import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { initSmtpReadiness } from '../server/access-mailbox.mjs';
import { initGraderChecks } from '../server/grader-self-check.mjs';
import { initLabLocation, recordLocationCheck } from '../server/lab-location.mjs';
import { inspectPublishedFieldEvidence, readOperationsReadiness } from '../server/operations-readiness.mjs';

const hardwareHash = 'a'.repeat(64);
const secondHash = 'b'.repeat(64);
const previousHash = 'c'.repeat(64);
const reviewedAt = '2026-11-10T01:00:00.000Z';
const receiptAt = '2026-11-11T01:00:00.000Z';
const mailAt = '2026-11-12T01:00:00.000Z';

function database(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY);
    INSERT INTO users(id) VALUES('private-reviewer');
    CREATE TABLE submissions (id TEXT PRIMARY KEY, lesson_id TEXT, kind TEXT, status TEXT, grade_execution TEXT);
    CREATE TABLE operation_stations (id TEXT PRIMARY KEY, lesson_id TEXT, revision TEXT, active INTEGER, receipt_required INTEGER, details TEXT);
    CREATE TABLE operation_station_policies (lesson_id TEXT PRIMARY KEY, required INTEGER);
    CREATE TABLE operation_station_attempts (submission_id TEXT PRIMARY KEY, station_id TEXT, station_revision TEXT,
      lesson_id TEXT, receipt_verified INTEGER, receipt_evidence TEXT);
    CREATE TABLE field_releases (id INTEGER PRIMARY KEY, lesson_id TEXT, package_sha TEXT, asset_id TEXT, model TEXT,
      status TEXT, reviewer_id TEXT, reviewed_at TEXT);
    CREATE TABLE bookings (id TEXT PRIMARY KEY,status TEXT,checkin_at TEXT,checkout_at TEXT);
  `);
  initLabLocation(db);
  initGraderChecks(db);
  return db;
}

function context(t) {
  const formal = database(t);
  const trial = database(t);
  initSmtpReadiness(formal);
  const access = { mode: 'test', localTestAllowed: true, adminEmails: ['private-admin@example.test'],
    smtpHost: 'private-host.example.test', smtpPort: 475, smtpSecure: true, smtpUser: 'private-account',
    smtpPassword: 'private-password', smtpFrom: 'private-sender@example.test' };
  const smtpFields = [access.smtpHost, access.smtpPort, access.smtpSecure, access.smtpUser, access.smtpPassword, access.smtpFrom];
  const fingerprint = createHash('sha256').update(JSON.stringify(smtpFields)).digest('hex');
  formal.prepare("INSERT INTO access_smtp_checks(kind,config_sha,verified_at,email) VALUES('delivery',?,?,?)")
    .run(fingerprint, mailAt, access.adminEmails[0]);
  const fieldPackages = () => [
    { lessonId: 'hardware-video', sha256: hardwareHash, mode: 'hardware', models: ['ROSMan', 'ROSpider'] },
    { lessonId: 'minipi-motion', sha256: secondHash, mode: 'hardware', models: ['Mini Pi+'] },
    { lessonId: 'irrelevant', sha256: previousHash, mode: 'simulation', models: ['ROSMan'] }
  ];
  const devices = [
    { id: 'asset-1', model: 'ROS Man', status: 'available' },
    { id: 'asset-2', model: 'ROSMan', status: 'maintenance' },
    { id: 'asset-3', model: 'Mini Pi+', status: 'available' },
    { id: 'asset-4', model: 'ROSMan', status: 'pending' },
    { id: 'asset-5', model: 'Other', status: 'available' },
    { id: 'asset-6', model: 'Mini Pi+', status: 'available' }
  ];
  const ctx = { db: formal, accessDb: formal, access, localRequest: false,
    settings: { locationReady: true, locationSource: 'override', latitude: 12.345678, longitude: 98.765432,
      radiusMeters: 100, maxAccuracy: 25 },
    // Use live registry rather than the request's initial catalog.
    catalog: { devices: [] }, readBookingDevices: () => devices, fieldPackages,
    operationReceiptKey: id => ['ssh-ready', 'ssh-disabled'].includes(id) ? 'private-key-value' : undefined };
  return { ctx, formal, trial };
}

function seedFormal(db) {
  const insert = db.prepare('INSERT INTO submissions VALUES(?,?,?,?,?)');
  insert.run('first-grade', 'python-function', 'auto', 'passed', '{"backend":"wasm"}');
  insert.run('second-grade', 'rookie-decision', 'auto', 'passed', '{"backend":"docker"}');
  insert.run('manual', 'ssh', 'operation', 'passed', null);
  insert.run('wrong-kind', 'choose-only', 'video', 'passed', '{"backend":"wasm"}');
  insert.run('invalid-json', 'python-function', 'auto', 'passed', '{oops');
  insert.run('failed-python', 'python-function', 'auto', 'rejected', '{"backend":"wasm"}');
  insert.run('unrelated-backend', 'python-function', 'auto', 'passed', '{"backend":"unknown"}');

  const station = db.prepare('INSERT INTO operation_stations VALUES(?,?,?,?,?,?)');
  for (const values of [
    ['ssh-ready', 'ssh', 'new', 1, 1],
    ['ssh-disabled', 'ssh', 'new', 0, 1],
    ['ssh-manual', 'ssh', 'new', 1, 0],
    ['vpn-missing-key', 'vpn', 'new', 1, 1]
  ]) station.run(...values, 'private-target');
  db.prepare("INSERT INTO operation_station_policies VALUES('ssh',1),('vpn',0)").run();
  const receipt = db.prepare('INSERT INTO operation_station_attempts VALUES(?,?,?,?,?,?)');
  const digest = 'd'.repeat(64);
  const proof = (issuedAt = receiptAt, observedSha256 = digest) => JSON.stringify({ observedSha256, issuedAt });
  for (const [id, stationId, revision, lessonId, verified, data, kind] of [
    ['machine-valid', 'ssh-ready', 'new', 'ssh', 1, proof(), 'operation'],
    ['older-machine-valid', 'ssh-ready', 'new', 'ssh', 1, proof(reviewedAt), 'operation'],
    ['stale-revision', 'ssh-ready', 'old', 'ssh', 1, proof(mailAt), 'operation'],
    ['disabled-station', 'ssh-disabled', 'new', 'ssh', 1, proof(mailAt), 'operation'],
    ['manual-only-station', 'ssh-manual', 'new', 'ssh', 1, proof(mailAt), 'operation'],
    ['no-current-key', 'vpn-missing-key', 'new', 'vpn', 1, proof(mailAt), 'operation'],
    ['legacy-no-proof', 'ssh-ready', 'new', 'ssh', 1, null, 'operation'],
    ['invalid-receipt', 'ssh-ready', 'new', 'ssh', 1, '{bad-json', 'operation'],
    ['missing-digest', 'ssh-ready', 'new', 'ssh', 1, proof(mailAt, 'missing'), 'operation'],
    ['invalid-date', 'ssh-ready', 'new', 'ssh', 1, proof('unknown'), 'operation'],
    ['wrong-lesson', 'ssh-ready', 'new', 'vpn', 1, proof(mailAt), 'operation'],
    ['wrong-evidence-kind', 'ssh-ready', 'new', 'ssh', 1, proof(mailAt), 'auto'],
    ['unverified', 'ssh-ready', 'new', 'ssh', 0, proof(mailAt), 'operation']
  ]) {
    insert.run(id, lessonId, kind, 'pending', null);
    receipt.run(id, stationId, revision, lessonId, verified, data);
  }

  const approved = db.prepare('INSERT INTO field_releases (lesson_id,package_sha,asset_id,model,status,reviewer_id,reviewed_at) VALUES(?,?,?,?,?,?,?)');
  for (const values of [
    ['hardware-video', hardwareHash, 'asset-1', 'ROSMan', 'approved', 'private-reviewer', reviewedAt],
    ['hardware-video', hardwareHash, 'asset-2', 'ROSMan', 'approved', 'private-reviewer', reviewedAt],
    ['hardware-video', previousHash, 'asset-1', 'ROSMan', 'approved', 'private-reviewer', reviewedAt],
    ['another-lesson', hardwareHash, 'asset-1', 'ROSMan', 'approved', 'private-reviewer', reviewedAt],
    ['hardware-video', hardwareHash, 'asset-4', 'ROSMan', 'approved', 'private-reviewer', reviewedAt],
    ['hardware-video', hardwareHash, 'asset-6', 'ROSMan', 'approved', 'private-reviewer', reviewedAt],
    ['hardware-video', hardwareHash, 'asset-1', 'ROSpider', 'approved', 'private-reviewer', reviewedAt],
    ['hardware-video', hardwareHash, 'asset-1', 'ROSMan', 'revoked', 'private-reviewer', reviewedAt],
    ['minipi-motion', secondHash, 'asset-3', 'Mini Pi+', 'approved', null, reviewedAt],
    ['minipi-motion', secondHash, 'asset-3', 'Mini Pi+', 'approved', 'private-reviewer', 'not-a-date']
  ]) approved.run(...values);
}

test('admin readiness reports recorded evidence for current exact environments without personal fields or file reads', t => {
  const { ctx, formal } = context(t);
  seedFormal(formal);
  formal.prepare('INSERT INTO grader_self_checks(process_id,actor_id,checked_at,result) VALUES(?,?,?,?)').run(
    'historical-process', 'private-reviewer', reviewedAt,
    JSON.stringify({ backend: 'wasm', status: 'passed', checks: [], artifactSha256: hardwareHash, runnerSha256: secondHash }));
  const changes = formal.prepare('SELECT total_changes() AS total').get().total;
  const result = readOperationsReadiness(ctx);
  assert.equal(result.mode, 'email');
  assert.deepEqual(result.mail, { configured: true, confirmedAt: mailAt });
  assert.deepEqual(result.location, { configured: true, source: 'override', checkins: 0, completedSessions: 0, lastCompletedAt: null });
  assert.equal(result.grading.passingRecords, 2);
  assert.equal(result.grading.configured, ['wasm', 'docker'].includes(result.grading.backend));
  assert.equal(result.grading.selfCheck.currentProcess, false);
  assert.equal(result.grading.selfCheck.checkedAt, reviewedAt);
  assert.deepEqual(result.connections, [
    { lessonId: 'ssh', assignmentRequired: true, activeStations: 2, receiptStations: 1, signingConfiguredStations: 1,
      verifiedReceipts: 2, lastVerifiedAt: receiptAt },
    { lessonId: 'vpn', assignmentRequired: false, activeStations: 1, receiptStations: 1, signingConfiguredStations: 0,
      verifiedReceipts: 0, lastVerifiedAt: null }
  ]);
  assert.deepEqual(result.hardware, { publishedPackages: 2, availableAssets: 3, recordedApprovalPackages: 1, recordedApprovalAssets: 2,
    recordedApprovals: 2, routeMismatches: [] });
  assert.doesNotMatch(JSON.stringify(result), /private-|12\.345678|98\.765432|asset-/);
  assert.equal(formal.prepare('SELECT total_changes() AS total').get().total, changes);
});

test('trial reads its operations database and location while exposing only shared SMTP confirmation', t => {
  const { ctx, formal, trial } = context(t);
  seedFormal(formal);
  const local = { ...ctx, db: trial, localRequest: true, settings: { locationReady: false, locationSource: 'environment' },
    fieldPackages: () => [], readBookingDevices: () => [] };
  const result = readOperationsReadiness(local);
  assert.equal(result.mode, 'test');
  assert.deepEqual(result.mail, { configured: true, confirmedAt: mailAt });
  assert.deepEqual(result.location, { configured: false, source: 'environment', checkins: 0, completedSessions: 0, lastCompletedAt: null });
  assert.equal(result.grading.passingRecords, 0);
  assert.equal(result.grading.selfCheck, null);
  assert.ok(result.connections.every(item => item.activeStations === 0 && item.assignmentRequired === false && item.lastVerifiedAt === null));
  assert.deepEqual(result.hardware, { publishedPackages: 0, availableAssets: 0, recordedApprovalPackages: 0, recordedApprovalAssets: 0,
    recordedApprovals: 0, routeMismatches: [] });
  const changed = { ...local, access: { ...ctx.access, smtpHost: 'other-transport.example.test' } };
  assert.deepEqual(readOperationsReadiness(changed).mail, { configured: true, confirmedAt: null });
  const revoked = { ...local, access: { ...ctx.access, adminEmails: ['another-admin@example.test'] } };
  assert.deepEqual(readOperationsReadiness(revoked).mail, { configured: true, confirmedAt: null });
});

test('location readiness counts only a consistent current check-in and checkout pair, and flags partial model coverage', t => {
  const { ctx, formal } = context(t);
  const booking = formal.prepare('INSERT INTO bookings VALUES(?,?,?,?)');
  for (const id of ['current', 'different-settings', 'old-history', 'record-edited']) {
    booking.run(id, 'completed', reviewedAt, mailAt);
  }
  booking.run('unfinished', 'interrupted', reviewedAt, null);
  for (const id of ['current', 'different-settings', 'record-edited', 'unfinished']) {
    recordLocationCheck(formal, id, 'checkin', ctx.settings, reviewedAt);
  }
  recordLocationCheck(formal, 'current', 'checkout', ctx.settings, mailAt);
  recordLocationCheck(formal, 'different-settings', 'checkout', { ...ctx.settings, radiusMeters: 50 }, mailAt);
  recordLocationCheck(formal, 'record-edited', 'checkout', ctx.settings, receiptAt);
  ctx.catalog = { ...ctx.catalog, lessons: [{ id: 'hardware-video', title: '实机操作', kind: 'video' }], tracks: [
    { id: 'mixed', title: '混合机型', lessons: ['hardware-video'], models: ['ROSMan', 'ROSpider', 'SpiderPi'] },
    { id: 'covered', title: '覆盖机型', lessons: ['hardware-video'], models: ['ROS Man'] },
  ] };
  const current = readOperationsReadiness(ctx);
  assert.deepEqual(current.location, { configured: true, source: 'override', checkins: 4, completedSessions: 1, lastCompletedAt: mailAt });
  assert.deepEqual(current.hardware.routeMismatches.map(item => [item.trackId, item.missingModels]), [['mixed', ['SpiderPi']]]);
  const changed = readOperationsReadiness({ ...ctx, settings: { ...ctx.settings, maxAccuracy: 45 } });
  assert.equal(changed.location.checkins, 0);
  assert.equal(changed.location.completedSessions, 0);
  assert.equal(changed.location.lastCompletedAt, null);
  assert.doesNotMatch(JSON.stringify(current.location), /12\.345678|98\.765432|current|record-edited|[a-f0-9]{64}/);
});

test('on-demand field readiness checks the exact published ZIPs and requires a matching available device', async t => {
  const { ctx, formal } = context(t);
  seedFormal(formal);
  ctx.catalog = { lessons: [{ id: 'hardware-video', title: '实机操作', kind: 'video' }], tracks: [
    { id: 'mixed', title: '混合机型', lessons: ['hardware-video'], models: ['ROSMan', 'ROSpider', 'Unpackaged'] },
  ] };
  const checked = [];
  const matched = formal.prepare('SELECT id,asset_id AS assetId,model FROM field_releases WHERE id IN (1,2) ORDER BY id').all();
  let usable = false;
  ctx.readFieldReadiness = async pkg => {
    checked.push(pkg.sha256);
    return { records: usable ? matched : matched.slice(1) };
  };
  const before = await inspectPublishedFieldEvidence(ctx);
  assert.deepEqual(checked, [hardwareHash]);
  assert.equal(before.readyPackages, 0);
  assert.equal(before.readyAssets, 0);
  assert.equal(before.maintenanceAssets, 1);
  assert.equal(before.needsEvidence, 1);
  assert.deepEqual(before.routeGaps, [{ trackId: 'mixed', trackTitle: '混合机型', lessonId: 'hardware-video', lessonTitle: '实机操作',
    packageSha256: hardwareHash, missingModels: ['ROSMan', 'ROSpider'] }]);
  assert.ok(Number.isFinite(Date.parse(before.checkedAt)));
  assert.doesNotMatch(JSON.stringify(before), /asset-|private-/);

  usable = true;
  const after = await inspectPublishedFieldEvidence(ctx);
  assert.equal(after.readyPackages, 1);
  assert.equal(after.readyAssets, 1);
  assert.equal(after.maintenanceAssets, 1);
  assert.equal(after.needsEvidence, 0);
  assert.deepEqual(after.routeGaps[0].missingModels, ['ROSpider']);
});

test('admin overview does not start self-checks, while the explicit fixed check records an unavailable environment', async t => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const runtime = resolve(root, '.runtime');
  await mkdir(runtime, { recursive: true });
  const directory = await mkdtemp(join(runtime, 'operations-readiness-test-'));
  assert.equal(dirname(directory), runtime);
  const child = spawn(process.execPath, ['server/index.mjs'], { cwd: root, windowsHide: true, env: {
    ...process.env, HOST: '127.0.0.1', PORT: '0', APP_ORIGIN: '', DATA_DIR: directory, AUTH_MODE: 'test',
    DEV_EMAIL: 'false', ADMIN_EMAILS: '', TEACHER_EMAILS: '', GRADER_BACKEND: 'docker',
    GRADER_IMAGE: 'sha256:' + '0'.repeat(64), OPERATION_KEYS_FILE: '',
    LAB_LATITUDE: '', LAB_LONGITUDE: '', SMTP_HOST: '', SMTP_USER: '', SMTP_FROM: '', SMTP_PASS: '',
    DEVICES_FILE: join(directory, 'unused-devices.json'), MATERIAL_ACCESS_FILE: join(directory, 'unused-materials.json')
  } });
  const closed = new Promise(resolve => child.once('close', resolve));
  t.after(async () => {
    child.kill();
    await closed;
    await rm(directory, { recursive: true, force: true });
  });
  let output = '';
  child.stdout.on('data', text => { output += text.toString(); });
  child.stderr.on('data', text => { output += text.toString(); });
  let origin;
  for (let attempt = 0; attempt < 150; attempt++) {
    origin = /Local (http:\/\/127\.0\.0\.1:\d+)\//.exec(output)?.[1];
    if (origin || child.exitCode !== null) break;
    await pause(30);
  }
  assert.ok(origin, output);
  async function request(path, { cookie, body, status = 200 } = {}) {
    const response = await fetch(origin + path, {
      method: body ? 'POST' : 'GET',
      headers: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    assert.equal(response.status, status, path);
    return { data: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }
  const overview = '/api/admin?section=overview';
  const probe = '/api/admin/grader/self-check';
  const fieldCheck = '/api/admin/field-readiness';
  await request(overview, { status: 401 });
  await request(probe, { body: {}, status: 401 });
  await request(fieldCheck, { body: {}, status: 401 });
  for (const role of ['student', 'teacher']) {
    const { cookie } = await request('/api/auth/test', { body: { role } });
    assert.ok(cookie);
    await request(overview, { cookie, status: 403 });
    await request(probe, { body: {}, cookie, status: 403 });
    await request(fieldCheck, { body: {}, cookie, status: 403 });
  }
  const { cookie } = await request('/api/auth/test', { body: { role: 'admin' } });
  const { data: initial } = await request(overview, { cookie });
  assert.equal(initial.readiness.mode, 'test');
  assert.deepEqual(initial.readiness.grading, { backend: 'docker', configured: true, passingRecords: 0, selfCheck: null });
  assert.deepEqual(initial.readiness.location, { configured: false, source: 'environment', checkins: 0, completedSessions: 0, lastCompletedAt: null });
  const embodied = initial.readiness.hardware.routeMismatches.find(item => item.trackId === 'embodied' && item.lessonId === 'embodied-video');
  assert.ok(embodied);
  assert.deepEqual(embodied.expectedModels, ['ROSpider', 'SpiderPi']);
  assert.deepEqual(embodied.missingModels, ['ROSpider', 'SpiderPi']);
  assert.equal(embodied.currentVersion, '1.0.0');
  await request(fieldCheck, { body: { device: 'unrequested' }, cookie, status: 400 });
  const { data: fieldReport } = await request(fieldCheck, { body: {}, cookie });
  assert.equal(fieldReport.readyPackages, 0);
  assert.equal(fieldReport.readyAssets, 0);
  assert.equal(fieldReport.needsEvidence, 0);
  assert.ok(fieldReport.routeGaps.length > 0);
  assert.ok(fieldReport.routeGaps.every(item => /^[a-f0-9]{64}$/.test(item.packageSha256)));
  await request('/api/admin/lab-location', { cookie, body: {
    revision: 0, latitude: 12.345678, longitude: 98.765432, radiusMeters: 100, maxAccuracy: 25
  } });
  const { data: updated } = await request(overview, { cookie });
  assert.deepEqual(updated.readiness.location, { configured: true, source: 'override', checkins: 0, completedSessions: 0, lastCompletedAt: null });
  assert.doesNotMatch(JSON.stringify(updated.readiness), /12\.345678|98\.765432/);
  await request(probe, { body: { source: 'def unexpected(): return 3' }, cookie, status: 400 });
  const result = (await request(probe, { body: {}, cookie })).data;
  assert.deepEqual({ ...result, checkedAt: null }, {
    status: 'unavailable', backend: 'docker', checks: [], artifactSha256: null, runtimeSha256: null, runnerSha256: null,
    checkedAt: null, currentProcess: true,
  });
  assert.ok(Number.isFinite(Date.parse(result.checkedAt)));
  const afterCheck = (await request(overview, { cookie })).data.readiness.grading;
  assert.equal(afterCheck.passingRecords, 0);
  assert.deepEqual(afterCheck.selfCheck, result);
});
