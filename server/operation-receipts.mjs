import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const encoded = /^[a-zA-Z0-9_-]+$/;
const fieldId = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/;
const sha = /^[a-f0-9]{64}$/i;
const maxRequest = 1200;
const maxReceipt = 2600;
const maxObservedBytes = 65_536;

export function parseOperationKeys(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('实训回执密钥文件需要按环境编号映射');
  const entries = Object.entries(value).map(([id, secret]) => {
    if (!fieldId.test(id) || typeof secret !== 'string' || !sha.test(secret)) throw new Error('实训回执密钥文件格式不正确');
    return [id, Buffer.from(secret, 'hex')];
  });
  return new Map(entries);
}

function normalizedTask(details) {
  if (!details || !['ssh', 'vpn'].includes(details.lessonId) || !/^[A-Z0-9]{8,32}$/.test(details.code || '') ||
      ![details.stationId, details.stationRevision, details.assignmentId, details.userId]
        .every(value => typeof value === 'string' && fieldId.test(value))) throw new Error('实训任务格式无效');
  const expiresAt = typeof details.expiresAt === 'string' ? Date.parse(details.expiresAt) : details.expiresAt;
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= 0) throw new Error('实训任务时限无效');
  const { stationId, stationRevision, assignmentId, userId, lessonId, code } = details;
  return { stationId, stationRevision, assignmentId, userId, lessonId, code, expiresAt };
}

function readEncoded(value, max) {
  if (typeof value !== 'string' || value.length > max || !encoded.test(value)) throw new Error('实训回执格式无效');
  const bytes = Buffer.from(value, 'base64url');
  if (bytes.toString('base64url') !== value) throw new Error('实训回执编码无效');
  return bytes;
}

export function encodeOperationTask(details) {
  return Buffer.from(JSON.stringify(normalizedTask(details))).toString('base64url');
}

function observationSha256(text) {
  if (typeof text !== 'string' || !text.trim() || Buffer.byteLength(text) > maxObservedBytes) throw new Error('实训观测内容无效');
  return createHash('sha256').update(text.replace(/\r\n/g, '\n').trim()).digest('hex');
}

export function signOperationReceipt(secret, request, observation, issuedAt = Date.now()) {
  const task = normalizedTask(JSON.parse(readEncoded(request, maxRequest).toString('utf8')));
  if (!Buffer.isBuffer(secret) || secret.length !== 32 || !Number.isSafeInteger(issuedAt) || issuedAt <= 0 || issuedAt > task.expiresAt) {
    throw new Error('实训任务已过期或签发环境配置无效');
  }
  const body = Buffer.from(JSON.stringify({ request: encodeOperationTask(task), issuedAt, observationSha256: observationSha256(observation) })).toString('base64url');
  const signature = createHmac('sha256', secret).update('v1.' + body).digest('base64url');
  return 'v1.' + body + '.' + signature;
}

export function checkOperationReceipt(secret, receipt, expected, now = Date.now()) {
  try {
    if (!Buffer.isBuffer(secret) || secret.length !== 32 || typeof receipt !== 'string' || receipt.length > maxReceipt) return null;
    const [version, body, signature, extra] = receipt.trim().split('.');
    if (version !== 'v1' || extra !== undefined) return null;
    const received = readEncoded(signature, 50);
    const calculated = createHmac('sha256', secret).update('v1.' + body).digest();
    if (received.length !== calculated.length || !timingSafeEqual(calculated, received)) return null;
    const claims = JSON.parse(readEncoded(body, maxReceipt).toString('utf8'));
    const task = normalizedTask(expected);
    if (claims.request !== encodeOperationTask(task) || !Number.isSafeInteger(claims.issuedAt) ||
      now > task.expiresAt || claims.issuedAt > Math.min(now + 15_000, task.expiresAt) || claims.issuedAt < now - 31 * 60_000 ||
      typeof claims.observationSha256 !== 'string' || !sha.test(claims.observationSha256)) return null;
    if (expected.lessonId === 'vpn' && expected.station?.details?.expectedVisible &&
      claims.observationSha256 !== observationSha256(expected.station.details.expectedVisible)) return null;
    return { observedSha256: claims.observationSha256, issuedAt: new Date(claims.issuedAt).toISOString() };
  } catch { return null; }
}
