import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chinaDay, chinaMidnight } from './booking-hours.mjs';
import { fail } from './http.mjs';
import { fileIdentity } from './material-releases.mjs';

export const textLimit = 2 * 1024 * 1024;
const utf8 = new TextDecoder('utf-8', { fatal: true });
const hashPattern = /^[a-f0-9]{64}$/i;
const recordedTimePattern = /^(\d{4}-\d{2}-\d{2})(?:[Tt ]((?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?)([Zz]|[+-](?:[01]\d|2[0-3])(?::?[0-5]\d)?))?$/;
const operatorLimit = 120;
const descriptorOutcomes = new Set(['passed', 'failed', 'aborted']);
export const fileNamePattern = /^[^\\/\u0000-\u001f\u007f]{1,170}$/;
const textType = { mime: 'text/plain; charset=utf-8', text: true };
export const evidenceTypes = {
  '.mp4': { mime: 'video/mp4', matches: bytes => bytes.subarray(4, 8).toString() === 'ftyp' },
  '.mov': { mime: 'video/quicktime', matches: bytes => bytes.subarray(4, 8).toString() === 'ftyp' },
  '.webm': { mime: 'video/webm', matches: bytes => bytes.subarray(0, 4).toString('hex') === '1a45dfa3' },
  '.png': { mime: 'image/png', matches: bytes => bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' },
  '.jpg': { mime: 'image/jpeg', matches: bytes => bytes.subarray(0, 3).toString('hex') === 'ffd8ff' },
  '.jpeg': { mime: 'image/jpeg', matches: bytes => bytes.subarray(0, 3).toString('hex') === 'ffd8ff' },
  '.pdf': { mime: 'application/pdf', matches: bytes => bytes.subarray(0, 5).toString() === '%PDF-' },
  '.txt': textType, '.log': textType, '.csv': textType, '.yaml': textType, '.yml': textType,
  '.json': { ...textType, mime: 'application/json; charset=utf-8' },
  '.jsonl': textType
};
const caches = new Map();

export function evidencePath(directory, key) {
  const match = typeof key === 'string' && /^[0-9a-f-]{36}(\.[a-z0-9]+)$/.exec(key);
  return typeof directory === 'string' && match && Object.hasOwn(evidenceTypes, match[1]) ? join(directory, key) : null;
}

function evidenceFile(row, directory) {
  const path = evidencePath(directory, row.file_key);
  if (!path) return { state: 'missing' };
  try {
    const details = lstatSync(path, { bigint: true });
    if (!details.isFile()) return { state: 'missing' };
    if (details.size !== BigInt(row.bytes)) return { state: 'mismatch' };
    return { path, details, identity: fileIdentity(details) };
  } catch { return { state: 'missing' }; }
}

function remember(path, stamp, digest) {
  if (caches.size >= 2048) caches.delete(caches.keys().next().value);
  caches.set(path, { identity: stamp, digest });
}

export function observeUploaded(row, directory) {
  const file = evidenceFile(row, directory);
  if (!file.state) remember(file.path, file.identity, row.digest);
}

export function evidenceStatus(row, directory) {
  const file = evidenceFile(row, directory);
  if (file.state) return file.state;
  const entry = caches.get(file.path);
  if (entry?.identity !== file.identity || entry.digest === undefined) return 'unchecked';
  return entry.digest === row.digest ? 'verified' : 'mismatch';
}

async function calculateDigest(handle, identity) {
  if (fileIdentity(await handle.stat({ bigint: true })) !== identity) return null;
  const hash = createHash('sha256');
  for await (const chunk of handle.createReadStream({ start: 0, autoClose: false })) hash.update(chunk);
  return fileIdentity(await handle.stat({ bigint: true })) === identity ? hash.digest('hex') : null;
}

export async function verifyEvidence(row, directory) {
  const file = evidenceFile(row, directory);
  if (file.state) return file.state;
  const cached = caches.get(file.path);
  if (cached?.identity === file.identity && cached.promise) await cached.promise;
  else if (cached?.identity !== file.identity) {
    let handle;
    const promise = (async () => {
      try {
        handle = await open(file.path, 'r');
        const digest = await calculateDigest(handle, file.identity);
        if (digest && evidenceFile(row, directory).identity === file.identity) remember(file.path, file.identity, digest);
      } catch {
        // A concurrent replacement or an unreadable original cannot satisfy a review.
      } finally {
        await handle?.close();
        if (caches.get(file.path)?.promise === promise) caches.delete(file.path);
      }
    })();
    if (caches.size >= 2048) caches.delete(caches.keys().next().value);
    caches.set(file.path, { identity: file.identity, promise });
    await promise;
  }
  return evidenceStatus(row, directory);
}

export async function openVerifiedEvidence(row, directory) {
  const status = await verifyEvidence(row, directory);
  if (status === 'missing') fail(404, '找不到此实测材料');
  if (status !== 'verified') fail(409, '材料与上传时的 SHA-256 不一致，需要复核原件');
  const file = evidenceFile(row, directory);
  const known = verifiedCache(row, file);
  if (!known) fail(409, '材料发生变化，请刷新后重试');
  let handle;
  try {
    handle = await open(file.path, 'r');
    const details = await handle.stat({ bigint: true });
    if (fileIdentity(details) !== known.identity) fail(409, '材料发生变化，请刷新后重试');
    return { handle, details, path: file.path };
  } catch (error) {
    await handle?.close();
    if (error.status) throw error;
    fail(404, '找不到此实测材料');
  }
}

function recordedDay(value) {
  const match = recordedTimePattern.exec(value);
  if (!match) return null;
  const [, day, time, offset] = match;
  if (day.startsWith('0000-')) return null;
  const midnight = chinaMidnight(day);
  if (!Number.isFinite(midnight) || chinaDay(midnight) !== day) return null;
  if (!time) return day;
  const zone = offset.length === 3 ? offset + ':00' : offset;
  const instant = Date.parse(day + 'T' + time + zone);
  return Number.isFinite(instant) ? chinaDay(instant) : null;
}

function stationText(key, value) {
  return typeof value === 'string' && (key === 'conditions' || key === 'criteria') ? value.replace(/\r\n?/g, '\n') : value;
}

function originalsListed(descriptor) {
  return Array.isArray(descriptor.evidence) && descriptor.evidence.length >= 1 && descriptor.evidence.length <= 7 &&
    descriptor.evidence.every(item => item && typeof item.name === 'string' && fileNamePattern.test(item.name) &&
      typeof item.sha256 === 'string' && hashPattern.test(item.sha256));
}

function inspectTextBytes(bytes, extension, record) {
  let body;
  let parsed;
  try {
    body = utf8.decode(bytes);
    if (!body.trim() || body.includes('\u0000')) throw new Error('invalid text');
    if (extension === '.json') parsed = JSON.parse(body);
    if (extension === '.jsonl') for (const line of body.split('\n')) if (line.trim()) JSON.parse(line);
  } catch { fail(415, '日志须为非空 UTF-8 文本，JSON 和 JSONL 须符合对应格式'); }
  if (!parsed || typeof parsed !== 'object' || !Object.hasOwn(parsed, 'package_sha256') || !Object.hasOwn(parsed, 'evidence')) return null;
  if (typeof parsed.package_sha256 !== 'string' || !hashPattern.test(parsed.package_sha256) || parsed.package_sha256.toLowerCase() !== record.package_sha ||
    parsed.asset_id !== record.asset_id || typeof parsed.model !== 'string' ||
    parsed.model.trim().toLowerCase().replace(/\s+/g, '') !== record.model.trim().toLowerCase().replace(/\s+/g, '') ||
    (Object.hasOwn(parsed, 'lesson_id') && parsed.lesson_id !== record.lesson_id)) {
    fail(409, '记录清单中的包摘要、关卡、设备编号或机型与当前实测记录不一致');
  }
  const station = {
    firmware: record.firmware, os: record.system_version, ros: record.ros_version,
    station: record.station, conditions: record.conditions, criteria: record.criteria
  };
  for (const [key, value] of Object.entries(station)) {
    if (Object.hasOwn(parsed, key) && (typeof parsed[key] !== 'string' ||
        stationText(key, parsed[key].trim()) !== stationText(key, value))) {
      fail(409, '记录清单中的固件、系统、ROS、工位、实测条件或验收判据与登记不一致');
    }
  }
  const recordedAt = typeof parsed.recorded_at === 'string' ? parsed.recorded_at.trim() : null;
  if (Object.hasOwn(parsed, 'recorded_at') && (!recordedAt || recordedDay(recordedAt) !== record.occurred_on)) {
    fail(409, '记录清单中的实测日期须是有效的北京时间日期或带时区的时间，并与登记日期一致');
  }
  const operator = typeof parsed.operator === 'string' ? parsed.operator.trim() : null;
  if (Object.hasOwn(parsed, 'operator') && (!operator || operator.length > operatorLimit || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(operator))) {
    fail(415, '记录清单中的记录人须为非空的一行文字，最长 ' + operatorLimit + ' 字');
  }
  if (!descriptorOutcomes.has(parsed.outcome) || !originalsListed(parsed)) {
    fail(415, '记录清单须包含实测结果及 1–7 份原件的文件名和 SHA-256');
  }
  const evidence = parsed.evidence.map(item => ({ name: item.name, sha256: item.sha256.toLowerCase() }));
  if (new Set(evidence.map(item => item.name.toLowerCase())).size !== evidence.length) fail(415, '记录清单中的原件文件名须唯一');
  const complete = Boolean(operator && recordedAt && Object.keys(station).every(key => Object.hasOwn(parsed, key) && station[key]));
  const metadata = complete ? { operator, recordedAt, ...station } : undefined;
  return { outcome: parsed.outcome, evidence, complete, ...(metadata ? { metadata } : {}) };
}

export async function inspectTextEvidence(path, extension, record) {
  let bytes;
  try { bytes = await readFile(path); }
  catch { fail(415, '无法读取上传的文本材料'); }
  return inspectTextBytes(bytes, extension, record);
}

function savedDescriptor(row) {
  if (typeof row.descriptor !== 'string') return null;
  try {
    const saved = JSON.parse(row.descriptor);
    if (saved && descriptorOutcomes.has(saved.outcome) && originalsListed(saved)) return saved;
  } catch { /* An unreadable archived descriptor cannot support approval. */ }
  return null;
}

function verifiedCache(row, file) {
  if (file.state) return null;
  const known = caches.get(file.path);
  return known?.identity === file.identity && known.digest === row.digest ? known : null;
}

function sameOriginals(saved, derived) {
  return saved.outcome === derived.outcome && saved.evidence.length === derived.evidence.length &&
    saved.evidence.every(({ name, sha256 }, index) =>
      name === derived.evidence[index].name && sha256.toLowerCase() === derived.evidence[index].sha256);
}

async function readDescriptorBytes(handle, size) {
  const bytes = Buffer.alloc(size + 1);
  let length = 0;
  while (length < bytes.length) {
    const { bytesRead } = await handle.read(bytes, length, bytes.length - length, length);
    if (!bytesRead) break;
    length += bytesRead;
  }
  return length === size ? bytes.subarray(0, size) : null;
}

export async function recheckLegacyDescriptor(row, directory, record) {
  const saved = savedDescriptor(row);
  if (!saved || Object.hasOwn(saved, 'complete') || typeof row.file_key !== 'string' ||
      !row.file_key.endsWith('.json') || (row.release_id && record.id && row.release_id !== record.id)) return;
  const file = evidenceFile(row, directory);
  if (file.state || file.details.size > BigInt(textLimit)) return;
  const registration = createHash('sha256').update(JSON.stringify([
    record.id, record.package_sha, record.lesson_id, record.asset_id, record.model, record.firmware,
    record.system_version, record.ros_version, record.station, record.conditions, record.criteria, record.occurred_on
  ])).digest('hex');
  const previous = verifiedCache(row, file);
  if (previous?.legacy?.saved === row.descriptor && previous.legacy.registration === registration) return;
  if (previous?.legacy) delete previous.legacy;
  let opened;
  try {
    opened = await openVerifiedEvidence(row, directory);
    const size = Number(opened.details.size);
    if (size > textLimit) return;
    const bytes = await readDescriptorBytes(opened.handle, size);
    if (!bytes) return;
    const identity = fileIdentity(opened.details);
    if (fileIdentity(await opened.handle.stat({ bigint: true })) !== identity) return;
    const current = evidenceFile(row, directory);
    if (current.identity !== identity) return;
    const known = verifiedCache(row, current);
    if (!known) return;
    const digest = createHash('sha256').update(bytes).digest('hex');
    if (digest !== row.digest) {
      remember(current.path, identity, digest);
      return;
    }
    let descriptor = null;
    try {
      const checked = inspectTextBytes(bytes, '.json', record);
      if (checked?.complete && sameOriginals(saved, checked)) descriptor = checked;
    } catch { /* Old reports may contain information that conflicts with the registration. */ }
    known.legacy = { saved: row.descriptor, registration, descriptor };
  } catch { /* Missing, unreadable or changed originals keep only the saved incomplete report. */ }
  finally { await opened?.handle.close().catch(() => {}); }
}

export function resolvedEvidenceDescriptor(row, directory) {
  const saved = savedDescriptor(row);
  if (!saved) return null;
  const known = verifiedCache(row, evidenceFile(row, directory));
  if (known && saved.complete === true && saved.metadata) return saved;
  if (!Object.hasOwn(saved, 'complete') && known?.legacy?.saved === row.descriptor && known.legacy.descriptor) {
    return known.legacy.descriptor;
  }
  return { outcome: saved.outcome, evidence: saved.evidence, complete: false };
}
