import { isIP } from 'node:net';
import nodemailer from 'nodemailer';
import { activateSmtpDraft, confirmMailboxCheck, initSmtpReadiness, recordSmtpCheck, sameSmtp,
  sendMailboxCheck, smtpConfigured, smtpReadiness } from './access-mailbox.mjs';
import { atomic } from './storage.mjs';
import { text } from './http.mjs';

export const schoolEmailPattern = /^[a-z0-9.!#$%&'*+/=?^_\u0060{|}~-]{1,64}@whu\.edu\.cn$/;
const senderPattern = /^[^<>()\s@,;\u0000-\u001f\u007f]+@[^<>()\s@,;\u0000-\u001f\u007f]+\.[^<>()\s@,;\u0000-\u001f\u007f]+$/;
const hostnamePattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const settingNames = ['mode', 'adminEmails', 'teacherEmails', 'smtpHost', 'smtpPort', 'smtpSecure', 'smtpUser', 'smtpPassword', 'smtpFrom'];

function emailList(values) {
  const entries = Array.isArray(values) ? values : typeof values === 'string' ? values.split(/[,;，；\s]+/) : [];
  return [...new Set(entries.map((address) => typeof address === 'string' ? address.trim().toLowerCase() : '').filter(Boolean))];
}

export function initAccess(db) {
  db.exec('CREATE TABLE IF NOT EXISTS access_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  initSmtpReadiness(db);
}

export function getAccessConfig(db, localTestAllowed) {
  const stored = Object.fromEntries(db.prepare('SELECT key,value FROM access_settings').all().map((entry) => [entry.key, JSON.parse(entry.value)]));
  const environmentMode = process.env.AUTH_MODE === 'email' ? 'email' : 'test';
  const mode = (stored.mode ?? environmentMode) === 'test' && localTestAllowed ? 'test' : 'email';
  const smtpSecure = stored.smtpSecure ?? (process.env.SMTP_SECURE !== 'false');
  const envPort = Number(process.env.SMTP_PORT);
  const defaultPort = smtpSecure ? 465 : 587;
  return {
    mode, localTestAllowed,
    adminEmails: emailList(stored.adminEmails ?? process.env.ADMIN_EMAILS).filter((email) => schoolEmailPattern.test(email)),
    teacherEmails: emailList(stored.teacherEmails ?? process.env.TEACHER_EMAILS).filter((email) => schoolEmailPattern.test(email)),
    smtpHost: stored.smtpHost ?? (process.env.SMTP_HOST || ''),
    smtpPort: stored.smtpPort ?? (Number.isInteger(envPort) && envPort > 0 && envPort < 65_536 ? envPort : defaultPort),
    smtpSecure,
    smtpUser: stored.smtpUser ?? (process.env.SMTP_USER || ''),
    smtpPassword: stored.smtpPassword ?? (process.env.SMTP_PASS || ''),
    smtpFrom: stored.smtpFrom ?? (process.env.SMTP_FROM || ''),
    devMail: !stored.mode && process.env.AUTH_MODE === 'email' && process.env.DEV_EMAIL === 'true' && localTestAllowed
  };
}

export function schoolRole(email, config) {
  const address = email.toLowerCase();
  return config.adminEmails.includes(address) ? 'admin' : config.teacherEmails.includes(address) ? 'teacher' : 'student';
}

export function reconcileSchoolRoles(db, config, previous) {
  if (config.mode !== 'email' && !previous) return;
  const addresses = new Set([...config.adminEmails, ...config.teacherEmails,
    ...(previous?.adminEmails || []), ...(previous?.teacherEmails || [])]);
  if (config.mode === 'email') {
    for (const { email } of db.prepare("SELECT email FROM users WHERE role IN ('teacher','admin')").all()) {
      const address = email.toLowerCase();
      if (schoolEmailPattern.test(address)) addresses.add(address);
    }
  }
  const update = db.prepare("UPDATE users SET role=? WHERE email=? AND role<>? AND verified_at IS NOT NULL AND verified_at<>''");
  for (const email of addresses) {
    const role = schoolRole(email, config);
    update.run(role, email, role);
  }
}

export function publicAccess(config, localRequest) {
  const testAvailable = config.mode === 'test' && config.localTestAllowed && localRequest;
  return { mode: testAvailable ? 'test' : 'email', testAvailable };
}
function accessSummary(db, config, localRequest, actorId) {
  const { mode } = publicAccess(config, localRequest);
  const { adminEmails, teacherEmails, smtpHost, smtpPort, smtpSecure, smtpUser, smtpFrom } = config;
  return {
    mode,
    testAllowed: Boolean(config.localTestAllowed && localRequest),
    adminEmails, teacherEmails, smtpHost, smtpPort, smtpSecure, smtpUser, smtpFrom,
    smtpPasswordSet: Boolean(config.smtpPassword), smtpReadiness: smtpReadiness(db, config, actorId)
  };
}

export function createSmtpTransport(config) {
  return nodemailer.createTransport({
    host: config.smtpHost, port: config.smtpPort, secure: config.smtpSecure, requireTLS: !config.smtpSecure,
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000,
    auth: config.smtpUser ? { user: config.smtpUser, pass: config.smtpPassword } : undefined
  });
}

function normalizeSmtp(payload, config, fail) {
  const smtpHost = text(payload.smtpHost ?? config.smtpHost, 253, 'SMTP 主机', false);
  if (smtpHost && !isIP(smtpHost) && !hostnamePattern.test(smtpHost)) fail(400, 'SMTP 主机应填写主机名或 IP 地址');
  const rawPort = payload.smtpPort ?? config.smtpPort;
  const smtpPort = typeof rawPort === 'number' || (typeof rawPort === 'string' && /^\d+$/.test(rawPort)) ? Number(rawPort) : NaN;
  if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65_535) fail(400, 'SMTP 端口应为 1 到 65535 的整数');
  const smtpSecure = payload.smtpSecure ?? config.smtpSecure;
  if (typeof smtpSecure !== 'boolean') fail(400, '请选择 SMTP 加密方式');
  const smtpUser = text(payload.smtpUser ?? config.smtpUser, 320, 'SMTP 账号', false);
  const smtpFrom = text(payload.smtpFrom ?? config.smtpFrom, 320, '发信邮箱', false);
  if (smtpFrom && !senderPattern.test(smtpFrom)) fail(400, '请填写有效的发信邮箱地址');
  if (payload.smtpPassword !== undefined &&
      (typeof payload.smtpPassword !== 'string' || payload.smtpPassword.length > 1024)) fail(400, 'SMTP 授权码格式无效');
  const smtpPassword = payload.smtpPasswordClear === true ? '' : payload.smtpPassword || config.smtpPassword;
  return { smtpHost, smtpPort, smtpSecure, smtpUser, smtpPassword, smtpFrom };
}

export async function handleAccessSettings(ctx, authenticate) {
  const { db, accessDb = db, path, method, localTestAllowed, localRequest, body, needAdmin, json, fail } = ctx;
  const checkingSmtp = path === '/api/admin/access/check-smtp';
  const testingMailbox = path === '/api/admin/access/mailbox';
  const confirmingMailbox = path === '/api/admin/access/mailbox/confirm';
  if (checkingSmtp || testingMailbox || confirmingMailbox) {
    if (method !== 'POST') return false;
  } else if (path !== '/api/admin/access' || !['GET', 'POST'].includes(method)) return false;
  const admin = needAdmin();
  if (method === 'GET') {
    json(accessSummary(accessDb, ctx.access, localRequest, admin.id));
    return true;
  }

  const payload = await body();
  const config = getAccessConfig(accessDb, localTestAllowed);
  const member = authenticate(config);
  if (member?.role !== 'admin') fail(403, '请重新使用管理员身份进入平台');
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) fail(400, '请提交有效的校邮设置');
  if (testingMailbox || confirmingMailbox) {
    const draft = payload.smtpDraft !== undefined;
    if (draft && (config.mode !== 'email' || !payload.smtpDraft || typeof payload.smtpDraft !== 'object' || Array.isArray(payload.smtpDraft))) {
      fail(400, '新发信配置的收件测试适用于正式模式');
    }
    const readConfig = settings => draft ? { ...settings, ...normalizeSmtp(payload.smtpDraft, settings, fail) } : settings;
    const proposed = readConfig(config);
    if (draft && sameSmtp(config, proposed)) fail(400, '请先填写新的 SMTP 参数');
    if (draft && !smtpConfigured(proposed)) fail(400, '请填写完整的新 SMTP 参数');
    if (testingMailbox) await sendMailboxCheck(ctx, proposed, member, payload, createSmtpTransport,
      () => readConfig(getAccessConfig(accessDb, localTestAllowed)), { draft });
    else confirmMailboxCheck(ctx, proposed, member, payload, { draft });
    return true;
  }
  const smtp = normalizeSmtp(payload, config, fail);
  if (checkingSmtp) {
    if (!smtpConfigured(smtp)) {
      fail(400, '请先填写 SMTP 主机、发信邮箱和所需的认证信息');
    }
    try {
      await createSmtpTransport(smtp).verify();
    } catch {
      fail(502, 'SMTP 连接或认证失败，请检查主机、端口、加密方式和授权码');
    }
    const checkedAt = new Date().toISOString();
    const current = getAccessConfig(accessDb, localTestAllowed);
    const savedConfig = recordSmtpCheck({ db: accessDb, proposed: smtp, current, checkedAt });
    json({ ok: true, checkedAt, savedConfig });
    return true;
  }
  const mode = payload.mode ?? config.mode;
  if (!['test', 'email'].includes(mode)) fail(400, '请选择有效的登录模式');
  if (mode === 'test' && (!localTestAllowed || !localRequest)) fail(403, '只有本机直接访问才能启用免邮箱测试');

  if (payload.adminEmails !== undefined &&
      !Array.isArray(payload.adminEmails) && typeof payload.adminEmails !== 'string') fail(400, '请填写武大管理员邮箱');
  if (Array.isArray(payload.adminEmails) && payload.adminEmails.some((entry) => typeof entry !== 'string')) {
    fail(400, '请填写武大管理员邮箱');
  }
  const adminEmails = emailList(payload.adminEmails ?? config.adminEmails);
  if (adminEmails.length > 50 || adminEmails.some((email) => !schoolEmailPattern.test(email))) {
    fail(400, '管理员邮箱须使用 whu.edu.cn，最多填写 50 个地址');
  }
  if (payload.teacherEmails !== undefined &&
      (Array.isArray(payload.teacherEmails) ? payload.teacherEmails.some(entry => typeof entry !== 'string') : typeof payload.teacherEmails !== 'string')) {
    fail(400, '请填写武大教师或助教邮箱');
  }
  const teacherEmails = emailList(payload.teacherEmails ?? config.teacherEmails);
  if (teacherEmails.length > 200 || teacherEmails.some(email => !schoolEmailPattern.test(email))) fail(400, '教师邮箱须使用 whu.edu.cn，最多 200 个地址');
  if (mode === 'email') {
    if (!adminEmails.length || !smtpConfigured(smtp)) {
      fail(400, '启用校邮登录须先配置管理员校邮、SMTP 主机与发信邮箱。填写 SMTP 账号时也须填写密码或授权码。');
    }
    if (!member.isTest && !adminEmails.includes(member.email.toLowerCase())) {
      fail(400, '请保留当前管理员的校邮。更换负责人时，由其他管理员登录后再移除旧地址。');
    }
  }

  const next = { mode, adminEmails, teacherEmails, ...smtp };
  const reauthRequired = mode !== config.mode || config.devMail;
  const changesSmtp = !sameSmtp(config, next);
  atomic(accessDb, () => {
    if (config.mode === 'test' && mode === 'email' && !smtpReadiness(accessDb, next).deliveryAt) {
      fail(409, '请先在本机测试模式保存发信配置，确认至少一个保留在管理员白名单中的武大邮箱已收到回执，再启用正式模式。');
    }
    if (config.mode === 'email' && mode === 'email' && changesSmtp && !activateSmtpDraft(accessDb, next, member.id)) {
      fail(409, '请先用新的 SMTP 参数向保留的管理员校邮发送测试邮件并确认回执，再保存正式配置。');
    }
    const save = accessDb.prepare('INSERT INTO access_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
    for (const key of settingNames) {
      if (key === 'smtpPassword' && !payload.smtpPassword && payload.smtpPasswordClear !== true) continue;
      save.run(key, JSON.stringify(next[key]));
    }
    reconcileSchoolRoles(accessDb, next, config);
    if (reauthRequired) {
      accessDb.exec('DELETE FROM sessions; DELETE FROM email_codes; DELETE FROM access_mailbox_codes; DELETE FROM access_smtp_draft_checks');
    } else if (changesSmtp) {
      accessDb.exec('DELETE FROM email_codes; DELETE FROM access_mailbox_codes');
    }
  });
  if (reauthRequired) {
    if (ctx.invalidateAccessSessions) ctx.invalidateAccessSessions();
    else if (db !== accessDb) db.exec('DELETE FROM sessions; DELETE FROM email_codes');
  }
  json({ ...accessSummary(accessDb, { ...next, localTestAllowed }, localRequest, member.id), reauthRequired });
  return true;
}
