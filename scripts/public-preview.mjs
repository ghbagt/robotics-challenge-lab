import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer, request } from 'node:http';
import { grantRegistration } from '../server/community.mjs';
import { atomic, openDatabase } from '../server/storage.mjs';

const publicUrl = new URL(process.env.ROBOTICS_PREVIEW_ORIGIN || '');
if (publicUrl.protocol !== 'https:' || publicUrl.href !== publicUrl.origin + '/') throw Error('Set ROBOTICS_PREVIEW_ORIGIN to the public HTTPS origin');
const origin = publicUrl.origin;
const host = '127.0.0.1';
const dataDir = '.runtime/public-preview-data';
const upstream = 3191;
const sessionSeconds = 24 * 60 * 60;
const digest = value => createHash('sha256').update(value).digest('hex');
const child = spawn(process.execPath, ['server/index.mjs'], {
  env: { ...process.env, HOST: host, PORT: String(upstream), APP_ORIGIN: origin, DATA_DIR: dataDir,
    AUTH_MODE: 'email', DEV_EMAIL: 'false', ADMIN_EMAILS: '', TEACHER_EMAILS: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', SMTP_FROM: '',
    MATERIAL_ACCESS_FILE: dataDir + '/material-access.json', DEVICES_FILE: dataDir + '/lab-devices.json', OPERATION_KEYS_FILE: '' },
  stdio: 'inherit'
});
child.on('exit', code => process.exit(code ?? 1));
process.on('SIGINT', () => child.kill());
process.on('SIGTERM', () => child.kill());
let ready = false;
for (let i = 0; i < 50; i += 1) {
  try { ready = (await fetch(`http://${host}:${upstream}/api/bootstrap`)).ok; } catch {}
  if (ready) break;
  await new Promise(resolve => setTimeout(resolve, 100));
}
if (!ready) { child.kill(); throw Error('Preview backend failed to start'); }
const db = openDatabase(dataDir);
const recentClaims = new Map();
let windowStart = Date.now();
let totalClaims = 0;
const findSession = db.prepare('SELECT 1 FROM sessions WHERE digest=? AND expires_at>?');
const deleteExpired = db.prepare('DELETE FROM sessions WHERE expires_at<=?');
function hasSession(req) {
  const token = (req.headers.cookie || '').match(/(?:^|;\s*)lab_session=([0-9a-f]{64})(?:;|$)/)?.[1];
  return token && findSession.get(digest(token), Date.now());
}
const launchScript = `const route = location.hash.startsWith('#/') ? location.hash : '#/training';
fetch('/preview', { method: 'POST' }).then(response => {
  if (response.ok) location.replace('/' + route);
  else document.querySelector('p').textContent = '体验暂不可用，请稍后刷新。';
}).catch(() => { document.querySelector('p').textContent = '暂时无法连接平台。'; });`;
const launchHtml = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>机器人通关实验室</title><body><main><h1>机器人通关实验室</h1><p>正在进入课程体验…</p></main><script src="/preview-entry.js" defer></script></body></html>`;
const previewHeaders = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'" };
const server = createServer(async (req, res) => {
  if (req.url === '/' && req.method === 'GET' && req.headers.accept?.includes('text/html') && !hasSession(req)) {
    res.writeHead(302, { ...previewHeaders, location: '/preview' }).end();
    return;
  }
  if (req.url === '/preview' && req.method === 'GET') {
    res.writeHead(200, { ...previewHeaders, 'Content-Type': 'text/html; charset=utf-8' }).end(launchHtml);
    return;
  }
  if (req.url === '/preview-entry.js' && req.method === 'GET') {
    res.writeHead(200, { ...previewHeaders, 'Content-Type': 'application/javascript; charset=utf-8' }).end(launchScript);
    return;
  }
  if (req.url === '/preview' && req.method === 'POST') {
    try {
      if (req.headers.origin !== origin || req.headers['sec-fetch-site'] === 'cross-site') {
        res.writeHead(403, previewHeaders).end();
        return;
      }
      if (hasSession(req)) { res.writeHead(204, previewHeaders).end(); return; }
      const time = Date.now();
      if (time - windowStart >= 60 * 60 * 1000) {
        recentClaims.clear();
        totalClaims = 0;
        windowStart = time;
      }
      const address = req.headers['cf-connecting-ip'] || req.socket.remoteAddress;
      const count = recentClaims.get(address) || 0;
      if (totalClaims >= 120 || count >= 12) { res.writeHead(429, previewHeaders).end(); return; }
      const id = randomUUID();
      const now = new Date(time).toISOString();
      const token = randomBytes(32).toString('hex');
      atomic(db, () => {
        deleteExpired.run(time);
        db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?)').run(id, `preview-${id}@example.invalid`, '课程体验学生', `DEMO-${id}`, '体验账号', 'student', now, now);
        grantRegistration(db, id);
        db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token), id, time + sessionSeconds * 1000);
      });
      totalClaims += 1;
      recentClaims.set(address, count + 1);
      res.writeHead(204, { ...previewHeaders, 'Set-Cookie': `lab_session=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${sessionSeconds}` }).end();
    } catch { if (!res.headersSent) res.writeHead(500, previewHeaders); res.end(); }
    return;
  }
  const next = request({ hostname: host, port: upstream, path: req.url, method: req.method, headers: req.headers }, response => {
    res.writeHead(response.statusCode, response.headers);
    response.pipe(res);
  });
  next.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  req.on('aborted', () => next.destroy());
  res.on('close', () => { if (!res.writableEnded) next.destroy(); });
  req.pipe(next);
});
server.listen(3190, host, () => {
  console.log('Preview proxy ready at ' + origin);
});
