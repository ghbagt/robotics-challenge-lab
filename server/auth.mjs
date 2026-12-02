import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';

import { createSmtpTransport, getAccessConfig, handleAccessSettings, publicAccess, schoolEmailPattern, schoolRole } from './access-config.mjs';
import { atomic } from './storage.mjs';
import { text } from './http.mjs';

const cookieName = 'lab_session';
const sessionMs = 14 * 24 * 60 * 60 * 1000;
const hash = (input) => createHash('sha256').update(input).digest('hex');
const secureCookie = process.env.APP_ORIGIN?.startsWith('https:');
const codeLimiter = new Map();
const testLimiter = new Map();
const testDomain = '@lab-preview.invalid';
const authPaths = new Set(['/api/auth/logout', '/api/auth/profile', '/api/auth/test', '/api/auth/code', '/api/auth/verify']);

function sessionToken(req) {
  return (req.headers.cookie || '').match(/(?:^|;\s*)lab_session=([0-9a-f]{64})(?:;|$)/)?.[1];
}
function setCookie(res, token, age) {
  const secure = secureCookie ? '; Secure' : '';
  res.setHeader('Set-Cookie', cookieName + '=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + age + secure);
}
export function fieldReviewAccounts(db, config, localRequest) {
  const verified = "SELECT id,name,email,role FROM users WHERE verified_at IS NOT NULL AND length(verified_at)>0";
  const ordered = ' ORDER BY name,id';
  if (publicAccess(config, localRequest).testAvailable) {
    return db.prepare(verified + " AND role IN ('teacher','admin') AND email LIKE ?" + ordered)
      .all('%' + testDomain).map(({ id, name, role }) => ({ id, name, role }));
  }
  const emails = [...new Set([...config.adminEmails, ...config.teacherEmails])];
  if (!emails.length) return [];
  return db.prepare(verified + ' AND email IN (' + emails.map(() => '?').join(',') + ')' + ordered)
    .all(...emails).map(({ id, name, email }) => ({ id, name, role: schoolRole(email, config) }));
}

function publicUser(row, config) {
  const isTest = row.email.endsWith(testDomain);
  return {
    id: row.id, email: isTest ? '' : row.email, name: row.name, studentId: row.student_id, college: row.college,
    role: isTest ? row.role : schoolRole(row.email, config),
    verifiedAt: row.verified_at, isTest
  };
}
export function currentUser(req, db, config, localRequest) {
  const token = sessionToken(req);
  if (!token) return null;
  const user = db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.digest=? AND s.expires_at>?').get(hash(token), Date.now());
  if (!user || (user.email.endsWith(testDomain) && !publicAccess(config, localRequest).testAvailable)) return null;
  return publicUser(user, config);
}

function storeSession(req, db, userId, now) {
  const token = randomBytes(32).toString('hex');
  const old = sessionToken(req);
  if (old) db.prepare('DELETE FROM sessions WHERE digest=?').run(hash(old));
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(token), userId, now + sessionMs);
  return token;
}

function claimAttempt(limiter, ip, now, limit) {
  for (const [key, record] of limiter) if (record.until < now) limiter.delete(key);
  const record = limiter.get(ip) || { until: now + 600_000, count: 0 };
  if (record.count >= limit || limiter.size > 30_000) return false;
  record.count += 1;
  limiter.set(ip, record);
  return true;
}

async function sendCode(config, localRequest, email, code) {
  if (config.devMail && localRequest) {
    console.log('[本机邮箱预览] ' + email + ' 验证码 ' + code);
    return;
  }
  if (!config.smtpHost || !config.smtpFrom) throw new Error('no smtp');
  const transport = createSmtpTransport(config);
  await transport.sendMail({
    from: config.smtpFrom, to: email, subject: '武汉大学机器人通关实验室 · 邮箱验证码',
    text: '你的登录或注册验证码为 ' + code + '，10 分钟内有效。请在平台网页输入。'
  });
}

function enterTest(ctx, config, role, now, grantRegistration) {
  const { req, res, db, fail, json, localRequest } = ctx;
  if (!publicAccess(config, localRequest).testAvailable) fail(403, '当前平台必须通过校邮验证');
  if (!['student', 'teacher', 'admin'].includes(role)) fail(400, '请选择测试学生、教师或管理员');
  const existing = currentUser(req, db, config, localRequest);
  if (existing?.isTest && existing.role === role) {
    json({ user: existing });
    return;
  }
  if (!claimAttempt(testLimiter, req.socket.remoteAddress || 'local', now, 40)) fail(429, '创建测试身份过于频繁，请稍后重试');

  const id = randomUUID();
  const identity = {
    id, name: { admin: '测试管理员', teacher: '测试教师', student: '测试学生' }[role], email: id + testDomain,
    college: '测试学院', student_id: 'TEST-' + id.slice(0, 18), role, verified_at: new Date(now).toISOString()
  };
  const token = atomic(db, () => {
    db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?)')
      .run(identity.id, identity.email, identity.name, identity.student_id, identity.college, identity.role, identity.verified_at, identity.verified_at);
    grantRegistration?.(db, identity.id);
    return storeSession(req, db, identity.id, now);
  });
  setCookie(res, token, sessionMs / 1000);
  json({ user: publicUser(identity, config) });
}

export async function handleAuth(ctx, grantRegistration) {
  const { req, res, db, accessDb = db, path, method, body, fail, json, localRequest, localTestAllowed } = ctx;
  if (path === '/api/admin/access' || path.startsWith('/api/admin/access/')) {
    return handleAccessSettings(ctx, (config) => currentUser(req, db, config, localRequest));
  }
  if (method !== 'POST' || !authPaths.has(path)) return false;
  if (path === '/api/auth/logout') {
    const token = sessionToken(req);
    if (token) db.prepare('DELETE FROM sessions WHERE digest=?').run(hash(token));
    setCookie(res, '', 0);
    json({ ok: true });
    return true;
  }

  const payload = await body();
  const config = getAccessConfig(accessDb, localTestAllowed);
  if (ctx.access && publicAccess(ctx.access, localRequest).testAvailable !== publicAccess(config, localRequest).testAvailable) {
    fail(409, '平台登录模式已更新，请刷新后重试');
  }
  const now = Date.now();
  if (path === '/api/auth/profile') {
    const user = currentUser(req, db, config, localRequest);
    if (!user) fail(401, '请先进入平台');
    const name = text(payload.name, 40, '姓名');
    const college = text(payload.college, 80, '学院');
    db.prepare('UPDATE users SET name=?, college=? WHERE id=?').run(name, college, user.id);
    json({ ok: true });
    return true;
  }
  if (path === '/api/auth/test') {
    enterTest(ctx, config, payload.role, now, grantRegistration);
    return true;
  }
  if (publicAccess(config, localRequest).testAvailable) fail(403, '当前为本机测试模式，请选择测试身份进入');

  const email = text(payload.email, 100, '武大邮箱').toLowerCase();
  if (!schoolEmailPattern.test(email)) fail(400, '请使用 whu.edu.cn 武大学生邮箱');
  if (path === '/api/auth/code') {
    const previous = db.prepare('SELECT sent_at FROM email_codes WHERE email=?').get(email);
    if (previous && now - previous.sent_at < 60_000) fail(429, '请间隔 60 秒后重新发送');
    if (!claimAttempt(codeLimiter, req.socket.remoteAddress || 'local', now, 12)) fail(429, '发送次数过多，请稍后重试');
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const salt = randomBytes(24).toString('hex');
    const digest = hash(salt + code);
    db.prepare('DELETE FROM email_codes WHERE expires_at <= ?').run(now);
    db.prepare('INSERT OR REPLACE INTO email_codes (email,salt,digest,expires_at,sent_at) VALUES(?,?,?,?,?)')
      .run(email, salt, digest, now + 600_000, now);
    try { await sendCode(config, localRequest, email, code); } catch {
      db.prepare('DELETE FROM email_codes WHERE email=? AND digest=?').run(email, digest);
      fail(503, '校邮验证码暂时无法发送，请联系平台管理员');
    }
    if (!db.prepare('SELECT 1 FROM email_codes WHERE email=? AND digest=? AND expires_at>?').get(email, digest, Date.now())) {
      fail(409, '发信设置已更新，请重新获取验证码');
    }
    json({ ok: true, expiresInSeconds: 600 });
    return true;
  }

  const code = text(payload.code, 6, '验证码');
  const challenge = db.prepare('SELECT * FROM email_codes WHERE email=?').get(email);
  if (!challenge || challenge.expires_at <= now || challenge.attempts >= 5) fail(400, '验证码已失效，请重新获取');
  if (!/^\d{6}$/.test(code) || !timingSafeEqual(Buffer.from(hash(challenge.salt + code), 'hex'), Buffer.from(challenge.digest, 'hex'))) {
    db.prepare('UPDATE email_codes SET attempts=attempts+1 WHERE email=? AND digest=?').run(email, challenge.digest);
    fail(400, '验证码不正确');
  }
  let account = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!account) {
    const id = randomUUID();
    const role = schoolRole(email, config);
    const isStudent = role === 'student';
    const name = text(payload.name, 40, '姓名', isStudent) || (role === 'teacher' ? '平台教师' : '平台管理员');
    const studentId = text(payload.studentId, 32, '学号', isStudent) || role.toUpperCase() + '-' + id.slice(0, 19);
    const college = text(payload.college, 80, '学院', isStudent) || '动力与机械学院';
    if (!/^[a-z0-9-]{4,32}$/i.test(studentId)) fail(400, '学号格式不正确');
    if (db.prepare('SELECT 1 FROM users WHERE student_id=?').get(studentId)) fail(409, '学号已登记，请联系管理员');
    account = {
      id, email, name, student_id: studentId, college,
      role, verified_at: new Date(now).toISOString()
    };
  }

  const verified = atomic(db, () => {
    const consumed = db.prepare(`DELETE FROM email_codes WHERE email=? AND digest=? AND expires_at>? AND attempts<5`)
      .run(email, challenge.digest, Date.now());
    if (!consumed.changes) fail(400, '验证码已失效，请重新获取');
    const insert = db.prepare('INSERT OR IGNORE INTO users VALUES(?,?,?,?,?,?,?,?)')
      .run(account.id, account.email, account.name, account.student_id, account.college, account.role, account.verified_at, account.verified_at);
    const owner = db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if (!owner) fail(409, '学号已登记，请联系管理员');
    if (insert.changes) grantRegistration?.(db, owner.id);
    return { token: storeSession(req, db, owner.id, now), owner };
  });
  setCookie(res, verified.token, sessionMs / 1000);
  json({ user: publicUser(verified.owner, config) });
  return true;
}
