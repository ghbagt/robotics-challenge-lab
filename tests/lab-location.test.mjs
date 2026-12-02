import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const settingsPath = '/api/admin/lab-location';
const adminEmail = 'location-fixture@whu.edu.cn';

test('only administrators configure attendance location, with isolated test and formal settings', async (t) => {
  const runtime = resolve(root, '.runtime');
  await mkdir(runtime, { recursive: true });
  const dataDir = await mkdtemp(join(runtime, 'lab-location-test-'));
  let child;
  let closed;

  async function stop() {
    if (!child) return;
    child.kill();
    await closed;
    child = null;
  }

  t.after(async () => {
    await stop();
    if (dirname(resolve(dataDir)) === runtime && basename(dataDir).startsWith('lab-location-test-')) {
      await rm(dataDir, { recursive: true, force: true });
    }
  });

  async function start(overrides = {}) {
    await stop();
    child = spawn(process.execPath, ['server/index.mjs'], {
      cwd: root, windowsHide: true, env: {
        ...process.env, HOST: '127.0.0.1', PORT: '0', APP_ORIGIN: '', DATA_DIR: dataDir,
        AUTH_MODE: 'test', DEV_EMAIL: 'false', ADMIN_EMAILS: adminEmail,
        LAB_LATITUDE: '', LAB_LONGITUDE: '', LAB_RADIUS_METERS: '150', LAB_MAX_ACCURACY_METERS: '200',
        DEVICES_FILE: join(dataDir, 'no-devices.json'), MATERIAL_ACCESS_FILE: join(dataDir, 'no-material-access.json'),
        ...overrides
      }
    });
    let logs = '';
    child.stdout.on('data', (chunk) => { logs += chunk; });
    child.stderr.on('data', (chunk) => { logs += chunk; });
    closed = new Promise((resolve) => child.once('close', resolve));

    async function waitFor(pattern) {
      for (let attempt = 0; attempt < 150; attempt++) {
        const value = pattern.exec(logs)?.[1];
        if (value) return value;
        if (child.exitCode !== null) break;
        await delay(30);
      }
      assert.fail('Missing server output for ' + pattern + ': ' + logs.replace(/验证码 \d+/g, '验证码 [redacted]'));
    }

    const origin = await waitFor(/Local (http:\/\/127\.0\.0\.1:\d+)\//);
    async function request(path, { body, cookie, forwarded, status = 200 } = {}) {
      const headers = new Headers();
      if (cookie) headers.set('Cookie', cookie);
      if (body !== undefined) headers.set('Content-Type', 'application/json');
      if (forwarded) headers.set('X-Forwarded-For', '192.0.2.51');
      const response = await fetch(origin + path, {
        method: body === undefined ? 'GET' : 'POST', headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      const value = await response.json();
      assert.equal(response.status, status, path + ' ' + (value.error || '') + ' ' + logs.replace(/验证码 \d+/g, '验证码 [redacted]'));
      return { value, cookie: response.headers.get('set-cookie')?.split(';')[0] };
    }
    return { request, waitFor };
  }

  async function locationReady(request, options, expected) {
    const { settings } = (await request('/api/bootstrap', options)).value;
    assert.equal(settings.locationReady, expected);
    for (const key of ['latitude', 'longitude', 'radiusMeters', 'maxAccuracy', 'revision', 'changedBy', 'changedAt']) {
      assert.equal(Object.hasOwn(settings, key), false, key);
    }
  }

  const { request: trial } = await start();
  const trialLogin = (role) => trial('/api/auth/test', { body: { role } });
  const admin = await trialLogin('admin');
  const teacher = await trialLogin('teacher');
  const student = await trialLogin('student');
  const readiness = async () => (await trial('/api/admin?section=overview', { cookie: admin.cookie })).value.readiness.location;
  const initial = { source: 'environment', latitude: null, longitude: null, locationReady: false, radiusMeters: 150,
    maxAccuracy: 200, revision: 0, changedAt: null, changedBy: null };
  assert.deepEqual((await trial(settingsPath, { cookie: admin.cookie })).value, initial);
  for (const body of [undefined, { action: 'reset' }]) {
    await trial(settingsPath, { body, status: 401 });
    await trial(settingsPath, { body, cookie: student.cookie, status: 403 });
    await trial(settingsPath, { body, cookie: teacher.cookie, status: 403 });
    await trial(settingsPath, { body, cookie: admin.cookie, forwarded: true, status: 401 });
  }
  await locationReady(trial, { cookie: student.cookie }, false);

  const bookingId = 'lab-location-fixture';
  const { devices } = (await trial('/api/bootstrap', { cookie: student.cookie })).value.catalog;
  const device = devices.find((item) => item.status === 'available');
  assert.ok(device);
  using db = new DatabaseSync(join(dataDir, 'trial', 'lab.sqlite'));
  const now = Date.now();
  const stamp = (delta) => new Date(now + delta).toISOString();
  db.prepare("INSERT INTO progress (user_id,lesson_id,status,updated_at) VALUES (?,'safety','passed',?)").run(student.value.user.id, stamp(0));
  db.prepare("INSERT INTO bookings (id,user_id,device_id,start,end,status) VALUES (?,?,?,?,?,'booked')")
    .run(bookingId, student.value.user.id, device.id, stamp(-60_000), stamp(3_600_000));

  const center = { latitude: 21.38, longitude: 24.62 };
  const visit = (action, position, status = 200) => trial('/api/lab/booking', {
    body: { action, id: bookingId, condition: 'normal', accuracy: 20, ...position }, cookie: student.cookie, status
  });
  await visit('checkin', center, 503);
  const config = { ...center, radiusMeters: 100, maxAccuracy: 45, revision: 0 };
  const saveTrial = (body, status) => trial(settingsPath, { cookie: admin.cookie, body, status });
  for (const fields of [
    { action: 'remove' }, { longitude: 181 }, { latitude: -91 }, { latitude: '21.38' }, { latitude: null },
    { radiusMeters: 100.25 }, { radiusMeters: 4 }, { maxAccuracy: 5001 }, { maxAccuracy: null }, { revision: -1 }
  ]) await saveTrial({ ...config, ...fields }, 400);

  const saved = (await saveTrial(config)).value;
  assert.equal(saved.source, 'override');
  assert.equal(saved.changedBy, admin.value.user.name);
  assert.ok(Date.parse(saved.changedAt) >= now);
  assert.equal(saved.revision, 1);
  await saveTrial(config, 409);
  await locationReady(trial, { cookie: student.cookie }, true);
  await locationReady(trial, {}, true);
  await locationReady(trial, { forwarded: true }, false);
  await visit('checkin', { ...center, radiusMeters: 5000, latitude: center.latitude + 0.002 }, 403);
  assert.equal((await visit('checkin', center)).value.status, 'checked_in');
  assert.deepEqual(await readiness(), { configured: true, source: 'override', checkins: 1, completedSessions: 0, lastCompletedAt: null });
  const updated = { latitude: center.latitude + 0.02, longitude: center.longitude };
  await saveTrial({ ...config, ...updated, maxAccuracy: 25, revision: 1 });
  await visit('checkout', center, 403);
  await visit('checkout', { ...updated, accuracy: 26 }, 400);
  assert.equal((await visit('checkout', updated)).value.status, 'completed');
  assert.deepEqual(await readiness(), { configured: true, source: 'override', checkins: 0, completedSessions: 0, lastCompletedAt: null });

  const nextStudent = await trialLogin('student');
  const nextDevice = devices.find(item => item.status === 'available' && item.id !== device.id);
  assert.ok(nextDevice);
  const nextBooking = 'lab-location-consistent-fixture';
  db.prepare("INSERT INTO progress (user_id,lesson_id,status,updated_at) VALUES (?,'safety','passed',?)").run(nextStudent.value.user.id, stamp(0));
  db.prepare("INSERT INTO bookings (id,user_id,device_id,start,end,status) VALUES (?,?,?,?,?,'booked')")
    .run(nextBooking, nextStudent.value.user.id, nextDevice.id, stamp(-30_000), stamp(3_600_000));
  for (const action of ['checkin', 'checkout']) await trial('/api/lab/booking', { cookie: nextStudent.cookie,
    body: { action, id: nextBooking, condition: 'normal', accuracy: 20, ...updated } });
  const { checkout_at: checkoutAt } = db.prepare('SELECT checkout_at FROM bookings WHERE id=?').get(nextBooking);
  assert.deepEqual(await readiness(), { configured: true, source: 'override', checkins: 1, completedSessions: 1, lastCompletedAt: checkoutAt });

  const { request: formal, waitFor } = await start({ AUTH_MODE: 'email', DEV_EMAIL: 'true', LAB_LATITUDE: '0', LAB_LONGITUDE: '0' });
  await formal(settingsPath, { cookie: admin.cookie, status: 401 });
  await formal('/api/auth/code', { body: { email: adminEmail } });
  const code = await waitFor(/location-fixture@whu\.edu\.cn 验证码 (\d{6})/);
  const { cookie: staff } = await formal('/api/auth/verify', { body: { email: adminEmail, code } });
  assert.deepEqual((await formal('/api/admin?section=overview', { cookie: staff })).value.readiness.location,
    { configured: true, source: 'environment', checkins: 0, completedSessions: 0, lastCompletedAt: null });
  const formalInitial = { ...initial, latitude: 0, longitude: 0, locationReady: true };
  assert.deepEqual((await formal(settingsPath, { cookie: staff })).value, formalInitial);
  const formalSaved = (await formal(settingsPath, { cookie: staff, body: { ...config, latitude: 0, longitude: -9.5 } })).value;
  assert.equal(formalSaved.longitude, -9.5);
  const reset = (await formal(settingsPath, { cookie: staff, body: { action: 'reset', revision: formalSaved.revision } })).value;
  assert.deepEqual(reset, { ...formalInitial, changedBy: '平台管理员', changedAt: reset.changedAt, revision: 2 });
  assert.ok(Date.parse(reset.changedAt) >= Date.parse(formalSaved.changedAt));
  await locationReady(formal, {}, true);

  const { request: restoredTrial } = await start();
  const persisted = (await restoredTrial(settingsPath, { cookie: admin.cookie })).value;
  assert.equal(persisted.latitude, updated.latitude);
  assert.equal(persisted.revision, 2);
  const restored = (await restoredTrial(settingsPath, { cookie: admin.cookie, body: { action: 'reset', revision: 2 } })).value;
  assert.deepEqual(restored, { ...initial, changedBy: admin.value.user.name, changedAt: restored.changedAt, revision: 3 });
  await locationReady(restoredTrial, { cookie: student.cookie }, false);
});
