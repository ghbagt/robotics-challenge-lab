import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import { dirname, join } from 'node:path';
import { createSecureContext, createServer as createTlsServer, TLSSocket } from 'node:tls';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
const localhost = '127.0.0.1';
const smtpUser = 'classroom-smtp@example.invalid';
const smtpPass = 'loopback-smtp-fixture-password';
const smtpFrom = 'classroom-sender@example.invalid';

function findOpenSSL() {
  if (spawnSync('openssl', ['version'], { windowsHide: true }).status === 0) return 'openssl';
  if (process.platform !== 'win32') return null;
  const git = spawnSync('where.exe', ['git.exe'], { encoding: 'utf8', windowsHide: true });
  return (git.stdout || '').trim().split(/\r?\n/).filter(Boolean)
    .map(path => join(dirname(dirname(path)), 'usr', 'bin', 'openssl.exe')).find(existsSync) || null;
}

function certificate(openssl, folder) {
  const key = join(folder, 'localhost.key');
  const crt = join(folder, 'localhost.crt');
  const issued = spawnSync(openssl, [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
    '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1',
    '-addext', 'basicConstraints=critical,CA:TRUE',
    '-keyout', 'localhost.key', '-out', 'localhost.crt'
  ], { cwd: folder, encoding: 'utf8', windowsHide: true, timeout: 8000 });
  assert.equal(issued.status, 0, issued.error?.message || issued.stderr);
  return { key, crt };
}

async function smtpSink(files, allowedRecipients, mode = 'implicit') {
  const delivery = { messages: [], authentications: 0, rejectedAuthentications: 0, starttlsAttempts: 0, clearAuthAttempts: 0 };
  const sockets = new Set();
  const tls = { key: await readFile(files.key), cert: await readFile(files.crt), minVersion: 'TLSv1.2', handshakeTimeout: 5000 };
  const secureContext = mode === 'starttls' ? createSecureContext(tls) : null;
  function session(socket, secure, greet = true) {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    socket.setEncoding('utf8');
    socket.setTimeout(8000, () => socket.destroy());
    if (greet) socket.write('220 localhost SMTP classroom test\r\n');

    let pending = '';
    let authenticated = false;
    let from;
    let recipient;
    let data;
    function processLine(line) {
      if (data) {
        if (line !== '.') {
          data.push(line.startsWith('..') ? line.slice(1) : line);
          return;
        }
        delivery.messages.push({ from, recipient, data: data.join('\r\n'), tls: socket.getProtocol() });
        data = undefined;
        socket.write('250 2.0.0 stored in fixture memory\r\n');
        return;
      }
      if (line.startsWith('EHLO ')) {
        socket.write(!secure && secureContext ? '250-localhost\r\n250 STARTTLS\r\n' : '250-localhost\r\n250 AUTH PLAIN\r\n');
      } else if (line === 'STARTTLS' && !secure) {
        delivery.starttlsAttempts += 1;
        if (!secureContext) { socket.write('454 4.7.0 TLS unavailable\r\n'); return; }
        socket.pause();
        socket.off('data', onData);
        socket.write('220 2.0.0 start TLS\r\n', () => {
          session(new TLSSocket(socket, { isServer: true, secureContext }), true, false);
        });
        return true;
      } else if (line.startsWith('AUTH ')) {
        if (!secure) {
          delivery.clearAuthAttempts += 1;
          socket.write('538 5.7.11 TLS required\r\n');
          return;
        }
        const fields = Buffer.from(line.slice('AUTH PLAIN '.length), 'base64').toString('utf8').split('\u0000');
        authenticated = fields.length === 3 && fields[0] === '' && fields[1] === smtpUser && fields[2] === smtpPass;
        if (authenticated) delivery.authentications += 1;
        else delivery.rejectedAuthentications += 1;
        socket.write(authenticated ? '235 2.7.0 authenticated\r\n' : '535 5.7.8 invalid authentication\r\n');
      } else if (line === 'QUIT') {
        socket.end('221 2.0.0 goodbye\r\n');
      } else if (!authenticated) {
        socket.write('530 5.7.0 authentication required\r\n');
      } else if (line.startsWith('MAIL FROM:')) {
        from = /^MAIL FROM:<([^>]+)>$/i.exec(line)?.[1];
        recipient = undefined;
        socket.write(from === smtpFrom ? '250 2.1.0 sender ok\r\n' : '550 5.1.0 sender unknown\r\n');
      } else if (line.startsWith('RCPT TO:')) {
        recipient = /^RCPT TO:<([^>]+)>$/i.exec(line)?.[1];
        socket.write(allowedRecipients.has(recipient) ? '250 2.1.5 recipient ok\r\n' : '550 5.1.1 recipient unavailable\r\n');
      } else if (line === 'DATA' && from === smtpFrom && allowedRecipients.has(recipient)) {
        data = [];
        socket.write('354 terminate data with dot\r\n');
      } else {
        socket.write('500 5.5.1 unsupported fixture request\r\n');
      }
    }
    function onData(chunk) {
      pending += chunk;
      if (pending.length > 64 * 1024) { socket.destroy(); return; }
      let boundary;
      while ((boundary = pending.indexOf('\r\n')) !== -1) {
        const line = pending.slice(0, boundary);
        pending = pending.slice(boundary + 2);
        if (processLine(line)) return;
      }
    }
    socket.on('data', onData);
  }
  const smtp = mode === 'implicit' ? createTlsServer(tls, socket => session(socket, true)) : createTcpServer(socket => session(socket, false));
  smtp.listen(0, localhost);
  await once(smtp, 'listening');
  return {
    delivery, port: smtp.address().port,
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve, reject) => smtp.close(error => error ? reject(error) : resolve()));
    }
  };
}

function mailCode(message) {
  const divider = message.data.indexOf('\r\n\r\n');
  assert.ok(divider >= 0, 'SMTP DATA included MIME headers and body');
  const headers = message.data.slice(0, divider);
  const rawBody = message.data.slice(divider + 4);
  const encoding = /^Content-Transfer-Encoding: ([^\r\n]+)/im.exec(headers)?.[1];
  let decoded = rawBody;
  if (encoding === 'base64') {
    decoded = Buffer.from(rawBody, 'base64').toString('utf8');
  } else if (encoding === 'quoted-printable') {
    const bytes = rawBody.replace(/=\r\n/g, '').replace(/=([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
    decoded = Buffer.from(bytes, 'latin1').toString('utf8');
  }
  const code = /(?:^|\D)(\d{6})(?=\D|$)/u.exec(decoded)?.[1];
  assert.ok(code, 'SMTP message contains a six-digit code');
  return code;
}

async function startPlatform(folder, extraCa, overrides) {
  const env = {
    ...process.env, HOST: localhost, PORT: '0', APP_ORIGIN: '', DATA_DIR: join(folder, 'app-data'),
    AUTH_MODE: '', DEV_EMAIL: 'false', ADMIN_EMAILS: '', TEACHER_EMAILS: '', SMTP_HOST: '', SMTP_PORT: '',
    SMTP_SECURE: '', SMTP_USER: '', SMTP_PASS: '', SMTP_FROM: '', NODE_EXTRA_CA_CERTS: extraCa,
    DEVICES_FILE: join(folder, 'no-device-fixture.json'), MATERIAL_ACCESS_FILE: join(folder, 'no-material-fixture.json'), OPERATION_KEYS_FILE: '',
    ...overrides
  };
  delete env.NODE_TLS_REJECT_UNAUTHORIZED;
  delete env.NODE_OPTIONS;
  const child = spawn(process.execPath, ['server/index.mjs'], { cwd: project, env, windowsHide: true });
  const closed = new Promise(resolve => child.once('close', resolve));
  let output = '';
  let processError;
  child.on('error', error => { processError = error; });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk.toString(); });
  const stop = async () => { child.kill(); await closed; };
  for (let attempt = 0; attempt < 150; attempt += 1) {
    const port = /Local http:\/\/127\.0\.0\.1:(\d+)\//.exec(output)?.[1];
    if (port) return { origin: 'http://' + localhost + ':' + port, stop };
    if (processError || child.exitCode !== null || child.signalCode !== null) break;
    await delay(30);
  }
  await stop();
  throw new Error('Local platform failed to start: ' + (processError?.message || output));
}

async function api(app, path, { body, cookie, status = 200 } = {}) {
  const response = await fetch(app.origin + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000)
  });
  const data = await response.json();
  assert.equal(response.status, status, path + ' returned ' + response.status + (data.error ? ' ' + data.error : ''));
  return { data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

async function testEnvironment(t) {
  const openssl = findOpenSSL();
  if (!openssl) {
    t.skip('OpenSSL required to generate an isolated TLS fixture certificate');
    return null;
  }
  const runtimeDir = join(project, '.runtime');
  await mkdir(runtimeDir, { recursive: true });
  const runtime = await realpath(runtimeDir);
  assert.equal(runtime, join(await realpath(project), '.runtime'));
  const folder = await mkdtemp(join(runtime, 'smtp-delivery-'));
  const sinks = [];
  let app;
  t.after(async () => {
    try {
      await app?.stop();
      await Promise.all(sinks.map(sink => sink.close()));
    } finally {
      const actual = await realpath(folder);
      assert.equal(dirname(actual), runtime);
      await rm(actual, { recursive: true, force: true });
    }
  });
  const files = certificate(openssl, folder);
  return {
    async mail(allowed, mode) {
      const sink = await smtpSink(files, new Set(allowed), mode);
      sinks.push(sink);
      return sink;
    },
    async start(trust = true, overrides) {
      await app?.stop();
      app = await startPlatform(folder, trust ? files.crt : undefined, overrides);
      return app;
    }
  };
}

test('formal email login delivers over authenticated localhost TLS, consumes codes, and preserves scoped roles', { timeout: 25_000 }, async t => {
  const environment = await testEnvironment(t);
  if (!environment) return;
  const nonce = randomBytes(6).toString('hex');
  const emailFor = role => 'smtp-fixture-' + nonce + '-' + role + '@whu.edu.cn';
  const addresses = { admin: emailFor('admin'), teacher: emailFor('teacher'), student: emailFor('student'),
    backup: emailFor('backup'), later: emailFor('later') };
  const sink = await environment.mail(Object.values(addresses));
  let app = await environment.start(false);

  const previewAdmin = await api(app, '/api/auth/test', { body: { role: 'admin' } });
  const trialOnly = 'smtp-trial-' + nonce;
  await api(app, '/api/admin/notices', { cookie: previewAdmin.cookie, status: 201,
    body: { id: trialOnly, title: 'SMTP 测试模式', summary: '限本机试用的公告', published: true } });
  assert.ok((await api(app, '/api/bootstrap')).data.catalog.notices.some(notice => notice.id === trialOnly));
  const settings = {
    adminEmails: [addresses.admin], teacherEmails: [addresses.teacher, addresses.admin],
    smtpHost: localhost, smtpPort: sink.port, smtpSecure: true, smtpUser, smtpPassword: smtpPass, smtpFrom
  };
  await api(app, '/api/admin/access/check-smtp', { cookie: previewAdmin.cookie, body: settings, status: 502 });
  assert.equal(sink.delivery.authentications + sink.delivery.rejectedAuthentications, 0);
  app = await environment.start();
  await api(app, '/api/admin/access/check-smtp', {
    cookie: previewAdmin.cookie, body: { ...settings, smtpPassword: 'incorrect-fixture-password' }, status: 502
  });
  assert.equal(sink.delivery.rejectedAuthentications, 1);
  const unsaved = (await api(app, '/api/admin/access/check-smtp', { cookie: previewAdmin.cookie, body: settings })).data;
  assert.equal(unsaved.ok, true);
  assert.equal(unsaved.savedConfig, false);
  assert.equal(sink.delivery.authentications, 1);
  assert.deepEqual(sink.delivery.messages, []);

  const access = (path = '', options = {}) => api(app, '/api/admin/access' + path, { cookie: previewAdmin.cookie, ...options });
  const draft = (await access('', { body: { ...settings, mode: 'test' } })).data;
  assert.equal(draft.smtpReadiness.connectionAt, null);
  const checked = (await access('/check-smtp', { body: {} })).data;
  assert.equal(checked.ok, true);
  assert.equal(checked.savedConfig, true);
  const checkedState = (await access()).data.smtpReadiness;
  assert.equal(checkedState.connectionAt, checked.checkedAt);
  assert.equal(checkedState.deliveryAt, null);
  await access('', { body: { mode: 'email' }, status: 409 });
  assert.equal((await access()).data.mode, 'test');

  function receivedCode(email, index) {
    assert.equal(sink.delivery.messages.length, index + 1);
    const mail = sink.delivery.messages[index];
    assert.equal(mail.from, smtpFrom);
    assert.equal(mail.recipient, email);
    assert.match(mail.tls, /^TLSv1\.[23]$/);
    return mailCode(mail);
  }

  await access('/mailbox', { body: { email: addresses.teacher }, status: 400 });
  assert.deepEqual(sink.delivery.messages, []);
  const testMail = await access('/mailbox', { body: { email: addresses.admin } });
  assert.deepEqual(Object.keys(testMail.data).sort(), ['ok', 'smtpReadiness']);
  assert.deepEqual(Object.keys(testMail.data.smtpReadiness).sort(), ['challenge', 'configured', 'connectionAt', 'deliveryAt', 'deliveryEmail']);
  const pending = testMail.data.smtpReadiness.challenge;
  assert.deepEqual(Object.keys(pending).sort(), ['email', 'expiresAt']);
  assert.equal(pending.email, addresses.admin);
  assert.ok(Date.parse(pending.expiresAt) > Date.now());
  assert.equal(testMail.data.smtpReadiness.deliveryAt, null);
  assert.equal(testMail.cookie, undefined);
  const receipt = receivedCode(addresses.admin, 0);
  await access('', { body: { mode: 'email' }, status: 409 });
  assert.deepEqual((await access()).data.smtpReadiness.challenge, pending);

  app = await environment.start();
  assert.deepEqual((await access()).data.smtpReadiness.challenge, pending);
  await access('/mailbox/confirm', {
    body: { email: addresses.admin, code: receipt === '000000' ? '111111' : '000000' }, status: 400
  });
  assert.equal((await access()).data.smtpReadiness.deliveryAt, null);
  const confirmation = { email: addresses.admin, code: receipt };
  const confirmed = await access('/mailbox/confirm', { body: confirmation });
  const delivery = confirmed.data.smtpReadiness;
  assert.equal(confirmed.data.ok, true);
  assert.equal(confirmed.cookie, undefined);
  assert.ok(Number.isFinite(Date.parse(delivery.deliveryAt)));
  assert.equal(delivery.deliveryEmail, addresses.admin);
  assert.equal(delivery.challenge, null);
  await access('/mailbox/confirm', { body: confirmation, status: 400 });

  await access('', { body: { mode: 'email', smtpFrom: 'changed-sender@example.invalid' }, status: 409 });
  await access('', { body: { mode: 'email', adminEmails: [addresses.teacher] }, status: 409 });
  app = await environment.start();
  const preserved = (await access()).data;
  assert.equal(preserved.mode, 'test');
  assert.equal(preserved.smtpFrom, smtpFrom);
  assert.deepEqual(preserved.adminEmails, [addresses.admin]);
  assert.deepEqual(preserved.smtpReadiness, delivery);

  const saved = (await access('', { body: { mode: 'email' } })).data;
  assert.equal(saved.smtpReadiness.deliveryAt, delivery.deliveryAt);
  assert.equal(saved.mode, 'email');
  assert.equal(saved.smtpPasswordSet, true);
  assert.ok(!JSON.stringify(saved).includes(smtpPass));
  const guest = (await api(app, '/api/bootstrap', { cookie: previewAdmin.cookie })).data;
  assert.equal(guest.user, null);
  assert.equal(guest.access.testAvailable, false);
  assert.equal(guest.catalog.notices.some(notice => notice.id === trialOnly), false);
  await access('', { status: 401 });
  await api(app, '/api/auth/test', { body: { role: 'admin' }, status: 403 });
  await api(app, '/api/auth/code', { body: { email: 'non-whu@example.invalid' }, status: 400 });

  async function login(role) {
    const email = addresses[role];
    const before = sink.delivery.messages.length;
    const requested = await api(app, '/api/auth/code', { body: { email } });
    assert.deepEqual(requested.data, { ok: true, expiresInSeconds: 600 });
    assert.equal(requested.cookie, undefined);
    const code = receivedCode(email, before);
    const details = { email, code, name: '校邮测试', studentId: 'SMTP-' + role + '-' + nonce, college: '测试学院', role: 'admin' };
    if (role === 'student') {
      await api(app, '/api/auth/verify', { body: { ...details, code: code === '000000' ? '111111' : '000000' }, status: 400 });
    }
    const accepted = await api(app, '/api/auth/verify', { body: details });
    assert.equal(accepted.data.user.email, email);
    assert.equal(accepted.data.user.role, role);
    assert.equal(accepted.data.user.isTest, false);
    assert.match(accepted.cookie, /^lab_session=[a-f0-9]{64}$/);
    await api(app, '/api/auth/verify', { body: details, status: 400 });
    return accepted;
  }

  const admin = await login('admin');
  const teacher = await login('teacher');
  const student = await login('student');
  assert.equal(sink.delivery.authentications, 6);
  await api(app, '/api/admin/access', { cookie: teacher.cookie, status: 403 });
  await api(app, '/api/admin/access', { cookie: student.cookie, status: 403 });
  await api(app, '/api/admin?section=reviews', { cookie: teacher.cookie });
  app = await environment.start();
  const persisted = (await api(app, '/api/admin/access', { cookie: admin.cookie })).data;
  assert.equal(persisted.mode, 'email');
  assert.equal(persisted.smtpHost, localhost);
  assert.equal(persisted.smtpPort, sink.port);
  assert.equal(persisted.smtpPasswordSet, true);
  assert.equal(persisted.smtpReadiness.deliveryAt, delivery.deliveryAt);
  assert.equal(persisted.smtpReadiness.deliveryEmail, addresses.admin);
  const editFormal = (suffix = '', options = {}) => api(app, '/api/admin/access' + suffix, { cookie: admin.cookie, ...options });
  const rotation = await environment.mail(Object.values(addresses));
  const smtpDraft = { smtpPort: rotation.port };
  await editFormal('', { body: smtpDraft, status: 409 });
  assert.equal((await editFormal()).data.smtpPort, sink.port);
  await editFormal('', { body: { adminEmails: [addresses.admin, addresses.backup] } });
  await editFormal('/mailbox', { body: { email: addresses.teacher, smtpDraft }, status: 400 });
  const sent = (await editFormal('/mailbox', { body: { email: addresses.backup, smtpDraft } })).data;
  assert.equal(sent.smtpReadiness.challenge.email, addresses.backup);
  assert.equal(sent.smtpReadiness.deliveryAt, null);
  const mail = rotation.delivery.messages[0];
  assert.equal(mail.recipient, addresses.backup);
  assert.equal(mail.from, smtpFrom);
  assert.match(mail.tls, /^TLSv1\.[23]$/);
  const draftCode = mailCode(mail);
  await editFormal('/mailbox/confirm', { body: { email: addresses.backup, code: draftCode }, status: 400 });
  await editFormal('/mailbox/confirm', { body: { email: addresses.backup, code: draftCode,
    smtpDraft: { ...smtpDraft, smtpFrom: 'altered-after-send@example.invalid' } }, status: 400 });
  const confirmedDraft = (await editFormal('/mailbox/confirm', { body: { email: addresses.backup, code: draftCode, smtpDraft } })).data.smtpReadiness;
  assert.equal(confirmedDraft.deliveryEmail, addresses.backup);
  assert.ok(confirmedDraft.deliveryAt);
  const stillActive = (await editFormal()).data;
  assert.equal(stillActive.smtpPort, sink.port);
  assert.deepEqual(stillActive.smtpReadiness, delivery);
  const oldLength = sink.delivery.messages.length;
  await api(app, '/api/auth/code', { body: { email: addresses.backup } });
  assert.equal(sink.delivery.messages.length, oldLength + 1);
  assert.equal(rotation.delivery.messages.length, 1);
  await editFormal('', { body: { ...smtpDraft, adminEmails: [addresses.admin] }, status: 409 });
  await editFormal('', { body: { ...smtpDraft, smtpFrom: 'altered-after-confirm@example.invalid' }, status: 409 });
  app = await environment.start();
  const rotated = (await editFormal('', { body: smtpDraft })).data;
  assert.equal(rotated.mode, 'email');
  assert.equal(rotated.reauthRequired, false);
  assert.equal(rotated.smtpPort, rotation.port);
  assert.deepEqual(rotated.smtpReadiness, confirmedDraft);
  assert.ok(!JSON.stringify(rotated).includes(smtpPass));
  await api(app, '/api/auth/code', { body: { email: addresses.later } });
  assert.equal(rotation.delivery.messages.length, 2);
  assert.equal(rotation.delivery.messages[1].recipient, addresses.later);
  assert.equal(sink.delivery.messages.length, oldLength + 1);
  const restored = (await api(app, '/api/bootstrap', { cookie: student.cookie })).data;
  assert.equal(restored.user.id, student.data.user.id);
  assert.equal(restored.catalog.notices.some(notice => notice.id === trialOnly), false);
});

test('SMTP STARTTLS authenticates and delivers only after the trusted upgrade', { timeout: 25_000 }, async t => {
  const environment = await testEnvironment(t);
  if (!environment) return;
  const email = 'smtp-starttls-' + randomBytes(6).toString('hex') + '@whu.edu.cn';
  const app = await environment.start();
  const plain = await environment.mail([email], 'plain');
  const upgraded = await environment.mail([email], 'starttls');
  const { cookie } = await api(app, '/api/auth/test', { body: { role: 'admin' } });
  const settings = { adminEmails: [email], smtpHost: localhost, smtpPort: plain.port, smtpSecure: false, smtpUser, smtpPassword: smtpPass, smtpFrom };

  await api(app, '/api/admin/access/check-smtp', { cookie, body: settings, status: 502 });
  assert.equal(plain.delivery.starttlsAttempts, 1);
  assert.equal(plain.delivery.clearAuthAttempts, 0);
  assert.deepEqual(plain.delivery.messages, []);

  await api(app, '/api/admin/access', { cookie, body: { ...settings, smtpPort: upgraded.port, mode: 'test' } });
  const checked = (await api(app, '/api/admin/access/check-smtp', { cookie, body: {} })).data;
  assert.equal(checked.savedConfig, true);
  assert.equal(upgraded.delivery.authentications, 1);
  assert.deepEqual(upgraded.delivery.messages, []);

  await api(app, '/api/admin/access/mailbox', { cookie, body: { email } });
  assert.equal(upgraded.delivery.starttlsAttempts, 2);
  assert.equal(upgraded.delivery.clearAuthAttempts, 0);
  assert.equal(upgraded.delivery.authentications, 2);
  assert.equal(upgraded.delivery.messages.length, 1);
  const [mail] = upgraded.delivery.messages;
  assert.equal(mail.from, smtpFrom);
  assert.equal(mail.recipient, email);
  assert.match(mail.tls, /^TLSv1\.[23]$/);
  const receipt = await api(app, '/api/admin/access/mailbox/confirm', { cookie, body: { email, code: mailCode(mail) } });
  assert.equal(receipt.data.smtpReadiness.deliveryEmail, email);
});

test('formal-only deployment still allows the first administrator login using its environment', { timeout: 25_000 }, async t => {
  const environment = await testEnvironment(t);
  if (!environment) return;
  const email = 'smtp-formal-' + randomBytes(6).toString('hex') + '@whu.edu.cn';
  const sink = await environment.mail([email]);
  const app = await environment.start(true, {
    APP_ORIGIN: 'https://formal-fixture.example.invalid',
    AUTH_MODE: 'email', ADMIN_EMAILS: email, SMTP_HOST: localhost, SMTP_PORT: String(sink.port),
    SMTP_USER: smtpUser, SMTP_PASS: smtpPass, SMTP_FROM: smtpFrom, SMTP_SECURE: 'true'
  });
  await api(app, '/api/auth/test', { body: { role: 'admin' }, status: 403 });
  await api(app, '/api/auth/code', { body: { email } });
  assert.equal(sink.delivery.messages.length, 1);
  const code = mailCode(sink.delivery.messages[0]);
  const { cookie, data: verified } = await api(app, '/api/auth/verify', { body: { email, code } });
  assert.equal(verified.user.role, 'admin');
  assert.equal(verified.user.isTest, false);
  const { data: settings } = await api(app, '/api/admin/access', { cookie, body: { mode: 'email' } });
  assert.equal(settings.mode, 'email');
  assert.equal(settings.reauthRequired, false);
  assert.equal(settings.smtpReadiness.deliveryAt, null);
  assert.equal(settings.testAllowed, false);
});
