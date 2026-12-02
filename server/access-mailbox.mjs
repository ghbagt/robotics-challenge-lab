import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { atomic } from './storage.mjs';
import { text } from './http.mjs';

const challengeMs = 10 * 60_000;
const resendMs = 60_000;
const draftProofMs = 30 * 60_000;
const hash = value => createHash('sha256').update(value).digest('hex');
const fingerprint = config => hash(JSON.stringify([config.smtpHost, config.smtpPort, config.smtpSecure,
  config.smtpUser, config.smtpPassword, config.smtpFrom]));
export const sameSmtp = (a, b) => fingerprint(a) === fingerprint(b);
const iso = time => new Date(time).toISOString();

export function initSmtpReadiness(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS access_smtp_checks (
      kind TEXT PRIMARY KEY CHECK(kind IN ('connection','delivery')),
      config_sha TEXT NOT NULL, verified_at TEXT NOT NULL, email TEXT
    );
    CREATE TABLE IF NOT EXISTS access_mailbox_codes (
      actor_id TEXT PRIMARY KEY, config_sha TEXT NOT NULL, email TEXT NOT NULL,
      salt TEXT NOT NULL, digest TEXT NOT NULL, expires_at INTEGER NOT NULL, failures INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS access_mailbox_rate (scope TEXT PRIMARY KEY, sent_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS access_smtp_draft_checks (
      actor_id TEXT PRIMARY KEY, config_sha TEXT NOT NULL, email TEXT NOT NULL, verified_at TEXT NOT NULL
    );
  `);
}

export const smtpConfigured = config => Boolean(config.smtpHost && config.smtpFrom && (!config.smtpUser || config.smtpPassword));

function draftReceipt(db, config, actorId) {
  const entry = db.prepare('SELECT email,verified_at FROM access_smtp_draft_checks WHERE actor_id=? AND config_sha=?')
    .get(actorId, fingerprint(config));
  return entry && config.adminEmails.includes(entry.email) && Date.parse(entry.verified_at) > Date.now() - draftProofMs ? entry : null;
}

export function smtpReadiness(db, config, actorId, { draft = false } = {}) {
  const sha = fingerprint(config);
  const getCheck = db.prepare('SELECT verified_at,email FROM access_smtp_checks WHERE kind=? AND config_sha=?');
  const delivery = draft ? draftReceipt(db, config, actorId) : getCheck.get('delivery', sha);
  const confirmed = delivery && config.adminEmails.includes(delivery.email) ? delivery : null;
  const awaiting = actorId && db.prepare(`SELECT email,expires_at FROM access_mailbox_codes
    WHERE actor_id=? AND config_sha=? AND expires_at>? AND failures<5`).get(actorId, sha, Date.now());
  return {
    configured: smtpConfigured(config), connectionAt: draft ? confirmed?.verified_at || null : getCheck.get('connection', sha)?.verified_at || null,
    deliveryAt: confirmed?.verified_at || null, deliveryEmail: confirmed?.email || null,
    challenge: awaiting && config.adminEmails.includes(awaiting.email) ? { email: awaiting.email, expiresAt: iso(awaiting.expires_at) } : null
  };
}

function saveCheck(db, kind, config, checkedAt, email = null) {
  db.prepare(`INSERT INTO access_smtp_checks VALUES(?,?,?,?) ON CONFLICT(kind) DO UPDATE SET
    config_sha=excluded.config_sha,verified_at=excluded.verified_at,email=excluded.email`)
    .run(kind, fingerprint(config), checkedAt, email);
}

export function activateSmtpDraft(db, config, actorId) {
  const proof = draftReceipt(db, config, actorId);
  if (!proof) return false;
  saveCheck(db, 'connection', config, proof.verified_at);
  saveCheck(db, 'delivery', config, proof.verified_at, proof.email);
  db.prepare('DELETE FROM access_smtp_draft_checks WHERE actor_id=?').run(actorId);
  return true;
}

export function recordSmtpCheck({ db, proposed, current, checkedAt }) {
  const matches = fingerprint(proposed) === fingerprint(current);
  if (matches) saveCheck(db, 'connection', current, checkedAt);
  return matches;
}

function throttleSend(db, actorId, email, now, fail) {
  const scopes = ['actor:' + actorId, 'email:' + email];
  const latest = db.prepare('SELECT sent_at FROM access_mailbox_rate WHERE scope=?');
  if (scopes.some(scope => now - (latest.get(scope)?.sent_at || 0) < resendMs)) fail(429, '请间隔 60 秒后再发送测试邮件');
  db.prepare('DELETE FROM access_mailbox_rate WHERE sent_at<=?').run(now - 86_400_000);
  const set = db.prepare(`INSERT INTO access_mailbox_rate VALUES(?,?) ON CONFLICT(scope) DO UPDATE SET sent_at=excluded.sent_at`);
  for (const scope of scopes) set.run(scope, now);
}

export async function sendMailboxCheck(ctx, config, actor, payload, makeTransport, readLiveConfig, { draft = false } = {}) {
  const { db: activeDb, accessDb = activeDb, fail, json } = ctx;
  if (!smtpConfigured(config)) fail(400, '请先保存 SMTP 主机、发信邮箱和所需的认证信息');
  const email = text(payload.email, 120, '管理员测试邮箱').toLowerCase();
  if (!config.adminEmails.includes(email)) fail(400, '请选择已保存的管理员武大邮箱');
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const salt = randomBytes(24).toString('hex');
  const digest = hash(salt + code);
  const sha = fingerprint(config);
  const now = Date.now();
  atomic(accessDb, () => {
    throttleSend(accessDb, actor.id, email, now, fail);
    accessDb.prepare('DELETE FROM access_mailbox_codes WHERE expires_at<=?').run(now);
    accessDb.prepare(`INSERT INTO access_mailbox_codes (actor_id,config_sha,email,salt,digest,expires_at)
      VALUES(?,?,?,?,?,?) ON CONFLICT(actor_id) DO UPDATE SET config_sha=excluded.config_sha,email=excluded.email,
      salt=excluded.salt,digest=excluded.digest,expires_at=excluded.expires_at,failures=0`)
      .run(actor.id, sha, email, salt, digest, now + challengeMs);
  });
  try {
    const sent = await makeTransport(config).sendMail({
      from: config.smtpFrom, to: email, subject: '武汉大学机器人通关实验室 · 发信测试',
      text: '平台发信测试回执码为 ' + code + '，10 分钟内有效。请回到管理后台的发信测试处输入。此邮件仅用于验证收件。'
    });
    if (!sent.accepted?.length) throw new Error('not accepted');
  } catch {
    accessDb.prepare('DELETE FROM access_mailbox_codes WHERE actor_id=? AND digest=?').run(actor.id, digest);
    fail(502, '测试邮件未获 SMTP 接收，请检查授权、发件地址和管理员邮箱');
  }
  const live = readLiveConfig();
  const readiness = smtpReadiness(accessDb, live, actor.id, { draft });
  const isCurrent = accessDb.prepare('SELECT 1 FROM access_mailbox_codes WHERE actor_id=? AND digest=?').get(actor.id, digest);
  if (fingerprint(live) !== sha || !isCurrent || !readiness.challenge || readiness.challenge.email !== email) {
    fail(409, '发信配置或测试任务已改变，请用当前配置重新检查');
  }
  json({ ok: true, smtpReadiness: readiness });
}

export function confirmMailboxCheck(ctx, config, actor, payload, { draft = false } = {}) {
  const { db: activeDb, accessDb = activeDb, fail, json } = ctx;
  const email = text(payload.email, 120, '管理员测试邮箱').toLowerCase();
  const code = text(payload.code, 6, '邮件回执码');
  if (!config.adminEmails.includes(email)) fail(400, '请选择已保存的管理员武大邮箱');
  if (!/^\d{6}$/.test(code)) fail(400, '请输入邮件中的 6 位回执码');
  const received = atomic(accessDb, () => {
    const row = accessDb.prepare('SELECT * FROM access_mailbox_codes WHERE actor_id=?').get(actor.id);
    const now = Date.now();
    if (!row || row.email !== email || row.config_sha !== fingerprint(config) || row.expires_at <= now || row.failures >= 5) return 'expired';
    if (!timingSafeEqual(Buffer.from(hash(row.salt + code), 'hex'), Buffer.from(row.digest, 'hex'))) {
      accessDb.prepare('UPDATE access_mailbox_codes SET failures=failures+1 WHERE actor_id=?').run(actor.id);
      return 'invalid';
    }
    accessDb.prepare('DELETE FROM access_mailbox_codes WHERE actor_id=?').run(actor.id);
    const at = iso(now);
    if (draft) {
      accessDb.prepare('DELETE FROM access_smtp_draft_checks WHERE verified_at<=?').run(iso(now - draftProofMs));
      accessDb.prepare(`INSERT INTO access_smtp_draft_checks VALUES(?,?,?,?) ON CONFLICT(actor_id) DO UPDATE SET
        config_sha=excluded.config_sha,email=excluded.email,verified_at=excluded.verified_at`).run(actor.id, fingerprint(config), email, at);
    } else {
      saveCheck(accessDb, 'delivery', config, at, email);
      saveCheck(accessDb, 'connection', config, at);
    }
    return 'confirmed';
  });
  if (received !== 'confirmed') fail(400, received === 'invalid' ? '邮件回执码不正确' : '测试任务已用、过期或配置已改变，请重新发送');
  json({ ok: true, smtpReadiness: smtpReadiness(accessDb, config, actor.id, { draft }) });
}
