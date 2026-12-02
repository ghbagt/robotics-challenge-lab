import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream, lstatSync, renameSync, unlinkSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { HttpError, sendFile, text } from './http.mjs';
import { attachFieldBatchAttempt, fieldBatchLinks, fieldBatches, handleFieldBatches, initFieldBatches } from './field-batches.mjs';
import { createRetestComparator } from './field-comparison.mjs';
import {
  evidencePath, evidenceStatus, evidenceTypes, fileNamePattern, inspectTextEvidence, observeUploaded, openVerifiedEvidence,
  recheckLegacyDescriptor, resolvedEvidenceDescriptor, textLimit, verifyEvidence
} from './field-evidence.mjs';
import { atomic } from './storage.mjs';
import { acceptsModel, requiresFieldBooking, routeForLesson, scopedHardwareModels } from './learning-paths.mjs';

export { requiresFieldBooking };

const uid = /^[0-9a-f-]{36}$/;
const sha256 = /^[0-9a-f]{64}$/;
const states = {
  draft: '待补材料', pending: '待复核', approved: '实机已放行',
  rejected: '已退回', revoked: '已撤销'
};
const now = () => new Date().toISOString();
const all = (db, sql, ...values) => db.prepare(sql).all(...values);
const get = (db, sql, ...values) => db.prepare(sql).get(...values);
const run = (db, sql, ...values) => db.prepare(sql).run(...values);
const modelKey = (model) => typeof model === 'string' ? model.trim().toLowerCase().replace(/\s+/g, '') : '';
const modelsFor = (pkg) => Array.isArray(pkg.models) ? pkg.models : pkg.model ? [pkg.model] : [];
const matchesModel = (pkg, model) => modelsFor(pkg).some((candidate) => modelKey(candidate) === modelKey(model));

export function initField(db) {
  db.exec([
    "CREATE TABLE IF NOT EXISTS field_releases (id TEXT PRIMARY KEY,package_sha TEXT NOT NULL,lesson_id TEXT NOT NULL,asset_id TEXT NOT NULL,model TEXT NOT NULL,firmware TEXT NOT NULL,system_version TEXT NOT NULL,ros_version TEXT NOT NULL,station TEXT NOT NULL,conditions TEXT NOT NULL,criteria TEXT NOT NULL,occurred_on TEXT NOT NULL,created_by TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('draft','pending','approved','rejected','revoked')),reviewer_id TEXT REFERENCES users(id),reviewed_at TEXT,decision TEXT)",
    'CREATE INDEX IF NOT EXISTS field_exact_release ON field_releases(package_sha,lesson_id,status,asset_id)',
    'CREATE TABLE IF NOT EXISTS field_evidence (id TEXT PRIMARY KEY,release_id TEXT NOT NULL REFERENCES field_releases(id),file_key TEXT NOT NULL UNIQUE,file_name TEXT NOT NULL,mime TEXT NOT NULL,bytes INTEGER NOT NULL,digest TEXT NOT NULL,uploaded_at TEXT NOT NULL,uploaded_by TEXT NOT NULL REFERENCES users(id),descriptor TEXT)',
    'CREATE TABLE IF NOT EXISTS field_release_events (id TEXT PRIMARY KEY,release_id TEXT NOT NULL REFERENCES field_releases(id),actor_id TEXT NOT NULL REFERENCES users(id),status TEXT NOT NULL,note TEXT,created_at TEXT NOT NULL)',
    "CREATE TABLE IF NOT EXISTS field_evidence_restorations (id INTEGER PRIMARY KEY, evidence_id TEXT NOT NULL REFERENCES field_evidence(id), actor_id TEXT NOT NULL REFERENCES users(id), actor_name TEXT NOT NULL, previous_state TEXT NOT NULL CHECK(previous_state IN ('missing','mismatch')), created_at TEXT NOT NULL)",
    'CREATE INDEX IF NOT EXISTS field_evidence_restorations_file ON field_evidence_restorations(evidence_id,id DESC)',
    'CREATE TABLE IF NOT EXISTS field_submissions (submission_id TEXT PRIMARY KEY REFERENCES submissions(id),booking_id TEXT NOT NULL REFERENCES bookings(id),release_id TEXT NOT NULL REFERENCES field_releases(id),package_sha TEXT NOT NULL,asset_id TEXT NOT NULL,model TEXT NOT NULL,checked_in_at TEXT NOT NULL,checked_out_at TEXT NOT NULL,created_at TEXT NOT NULL)'
  ].join(';\n'));
  atomic(db, () => {
    const columns = all(db, 'PRAGMA table_info(field_evidence)');
    if (!columns.some(row => row.name === 'descriptor')) db.exec('ALTER TABLE field_evidence ADD COLUMN descriptor TEXT');
  });
  initFieldBatches(db);
}

function evidenceRows(db, releaseId) {
  return all(db, 'SELECT * FROM field_evidence WHERE release_id=? ORDER BY uploaded_at,id', releaseId);
}
function evidenceSummary(rows, directory) {
  const files = rows.map(row => ({ ...row, integrity: evidenceStatus(row, directory) }));
  const manifest = files.find(item => item.descriptor);
  const descriptor = manifest ? resolvedEvidenceDescriptor(manifest, directory) : null;
  const originals = files.filter(item => !item.descriptor);
  const unmatched = (descriptor?.evidence || []).filter(expected => !originals.some(file =>
    file.file_name.toLowerCase() === expected.name.toLowerCase() && file.digest === expected.sha256 && file.integrity === 'verified'));
  const unlisted = descriptor ? originals.filter(file => !descriptor.evidence.some(expected =>
    file.file_name.toLowerCase() === expected.name.toLowerCase() && file.digest === expected.sha256)).map(file => file.file_name) : [];
  const ready = originals.length > 0 && files.every(item => item.integrity === 'verified') && unmatched.length === 0;
  let approvalIssue = null;
  if (!ready) approvalIssue = '原始材料未齐备，或文件名与 SHA-256 未通过核验。';
  else if (descriptor && descriptor.outcome !== 'passed') approvalIssue = '现场清单记录为未通过或中止，需安排复测。';
  else if (descriptor?.complete !== true) approvalIssue = '请补齐与本次登记匹配的实测清单，包括人员、环境、场地条件和验收判据。';
  else if (unlisted.length) approvalIssue = '清单须逐项列出本次提交的原始材料及 SHA-256。';
  return { files, descriptor, unmatched, unlisted, ready, canApprove: approvalIssue === null, approvalIssue };
}
async function checkEvidence(rows, directory, record) {
  for (const row of rows) {
    if (await verifyEvidence(row, directory) === 'verified' && row.descriptor) {
      await recheckLegacyDescriptor(row, directory, record);
    }
  }
  return evidenceSummary(rows, directory);
}
function releaseSummary(row) {
  return {
    id: row.id, packageSha256: row.package_sha, lessonId: row.lesson_id, assetId: row.asset_id, model: row.model,
    firmware: row.firmware, systemVersion: row.system_version, rosVersion: row.ros_version, station: row.station,
    occurredOn: row.occurred_on, status: row.status, statusLabel: states[row.status], reviewedAt: row.reviewed_at
  };
}

function approvedRecords(db, exactPackage, booking) {
  if (!exactPackage || exactPackage.mode !== 'hardware' || !sha256.test(exactPackage.sha256) || !exactPackage.lessonId) {
    return [];
  }
  const scoped = booking ? ' AND asset_id=?' : '';
  return all(db, "SELECT * FROM field_releases WHERE package_sha=? AND lesson_id=? AND status='approved'" + scoped + ' ORDER BY reviewed_at DESC,id',
    exactPackage.sha256, exactPackage.lessonId, ...(booking ? [booking.device_id] : [])).filter(row =>
    row.reviewer_id && Number.isFinite(Date.parse(row.reviewed_at)) && matchesModel(exactPackage, row.model) &&
    (!booking || releaseCoversBooking(row.asset_id, row.model, row.reviewed_at, booking)));
}

/** Only approved records with intact evidence for the exact ZIP and lesson count. */
export async function fieldReadiness(db, exactPackage, evidenceDir, booking) {
  const approved = approvedRecords(db, exactPackage, booking);
  if (!approved.length) return { approved: false, records: [] };
  for (const record of approved) await checkEvidence(evidenceRows(db, record.id), evidenceDir, record);
  const records = approvedRecords(db, exactPackage, booking).filter(record =>
    evidenceSummary(evidenceRows(db, record.id), evidenceDir).canApprove).map(releaseSummary);
  return { approved: records.length > 0, records };
}

function completedBookings(db, userId, bookingId) {
  const scoped = bookingId ? ' AND id=?' : '';
  return all(db, `SELECT id,device_id,checkin_at,checkout_at,checkin_model FROM bookings
    WHERE user_id=? AND status='completed' AND checkin_at IS NOT NULL AND checkout_at IS NOT NULL${scoped}
    ORDER BY checkout_at DESC,id`, userId, ...(bookingId ? [bookingId] : []))
    .filter((row) => Number.isFinite(Date.parse(row.checkin_at)) && Date.parse(row.checkout_at) >= Date.parse(row.checkin_at));
}

function releaseCoversBooking(assetId, model, reviewedAt, booking) {
  return assetId === booking.device_id && modelKey(model) === modelKey(booking.checkin_model) &&
    Date.parse(reviewedAt) <= Date.parse(booking.checkin_at);
}

export function fieldAttemptScope(ctx, user, lesson, reservationId, packageSha256) {
  if (!requiresFieldBooking(lesson)) return null;
  const bookingId = text(reservationId, 96, '实机预约记录');
  const hash = text(packageSha256, 64, '实机包 SHA-256').toLowerCase();
  if (!sha256.test(hash)) ctx.fail(400, '请选择已经放行的实机代码包');
  const [booking] = completedBookings(ctx.db, user.id, bookingId);
  if (!booking) ctx.fail(409, '请选择本人已完成签到与签退的实机预约');
  if (!modelKey(booking.checkin_model)) ctx.fail(409, '此预约缺少签到时的机型记录。请选择有签到机型记录的实训。');
  const pkg = ctx.fieldPackageForBooking ? ctx.fieldPackageForBooking(lesson.id, booking.checkin_at) : ctx.lookupPackage(hash, lesson.id);
  if (!pkg || pkg.mode !== 'hardware' || pkg.sha256 !== hash || !ctx.wasFieldPackagePublished(pkg, booking.checkin_at)) {
    ctx.fail(409, '该实机包与预约签到时的放行版本不匹配，或课程真机包已暂停开放。');
  }
  return { booking, pkg };
}

export function validateFieldAttempt(ctx, user, lesson, reservationId, packageSha256, track) {
  const scope = fieldAttemptScope(ctx, user, lesson, reservationId, packageSha256);
  if (!scope) return null;
  const { booking, pkg } = scope;
  const releases = approvedRecords(ctx.db, pkg);
  if (releases.some(item => item.asset_id === booking.device_id) && !releases.some(item =>
    item.asset_id === booking.device_id && modelKey(item.model) === modelKey(booking.checkin_model))) {
    ctx.fail(409, '本次签到的机型和设备放行记录不一致。请选择本关已放行的机型和设备。');
  }
  const release = releases.find(item => releaseCoversBooking(item.asset_id, item.model, item.reviewed_at, booking) &&
    evidenceSummary(evidenceRows(ctx.db, item.id), ctx.fieldEvidenceDir).canApprove);
  if (!release) ctx.fail(409, '请选择该关卡和代码包已在该设备上放行后开始的实训预约');
  const models = scopedHardwareModels(track, lesson);
  if (models.length && !acceptsModel(models, release.model)) ctx.fail(409, '此实训预约的机型与所选学习路线不符');
  return {
    bookingId: booking.id, releaseId: release.id, packageSha256: pkg.sha256, assetId: release.asset_id, model: release.model,
    checkedInAt: booking.checkin_at, checkedOutAt: booking.checkout_at
  };
}

export function linkFieldSubmission(db, submissionId, snapshot) {
  if (!snapshot) return;
  run(db, 'INSERT INTO field_submissions (submission_id,booking_id,release_id,package_sha,asset_id,model,checked_in_at,checked_out_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
    submissionId, snapshot.bookingId, snapshot.releaseId, snapshot.packageSha256, snapshot.assetId,
    snapshot.model, snapshot.checkedInAt, snapshot.checkedOutAt, now());
}

export function fieldAttempts(db, submissionIds) {
  const query = db.prepare('SELECT booking_id AS bookingId,release_id AS releaseId,package_sha AS packageSha256,asset_id AS assetId,model,checked_in_at AS checkedInAt,checked_out_at AS checkedOutAt FROM field_submissions WHERE submission_id=?');
  return Object.fromEntries(submissionIds.map((id) => [id, query.get(id)]).filter(([, record]) => record));
}

function teacher(ctx) {
  return ctx.needTeacher ? ctx.needTeacher() : ctx.needAdmin();
}
function loadRelease(ctx, id) {
  const row = uid.test(id) && get(ctx.db, 'SELECT * FROM field_releases WHERE id=?', id);
  if (!row) ctx.fail(404, '找不到实机验证记录');
  return row;
}
function event(db, releaseId, operator, status, note = '') {
  run(db, 'INSERT INTO field_release_events VALUES(?,?,?,?,?,?)', randomUUID(), releaseId, operator.id, status, note, now());
}
function occurredOn(ctx, value) {
  const date = text(value, 10, '实测日期');
  const timestamp = Date.parse(date + 'T00:00:00.000Z');
  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(timestamp) ||
    new Date(timestamp).toISOString().slice(0, 10) !== date || date > today) ctx.fail(400, '实测日期必须是有效日期，不能晚于今天');
  return date;
}
function createRelease(ctx, input, operator) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) ctx.fail(400, '请提交有效的实测记录');
  const hash = text(input.packageSha256, 64, '实机包 SHA-256').toLowerCase();
  const lessonId = text(input.lessonId, 96, '关卡');
  const pkg = sha256.test(hash) && ctx.lookupFieldCandidate(hash, lessonId);
  if (!pkg || pkg.mode !== 'hardware') ctx.fail(409, '请为当前关卡选择该实机包的有效版本');
  const assetId = text(input.assetId, 96, '设备编号');
  const devices = ctx.readBookingDevices?.() ?? ctx.catalog.devices;
  const device = devices.find((item) => item.id === assetId);
  if (!device || device.status === 'pending') ctx.fail(400, '请先在设备台账登记实际设备');
  if (!matchesModel(pkg, device.model)) ctx.fail(400, '设备机型不适用于这个实机包');
  const row = {
    id: randomUUID(), hash, lessonId, assetId, model: device.model,
    firmware: text(input.firmware, 150, '固件版本'),
    systemVersion: text(input.systemVersion, 150, '系统版本'),
    rosVersion: text(input.rosVersion, 150, 'ROS 版本或未使用说明'),
    station: text(input.station, 200, '实测工位'),
    conditions: text(input.conditions, 5000, '实测条件'),
    criteria: text(input.criteria, 5000, '验收判据和实测结果'),
    occurredOn: occurredOn(ctx, input.occurredOn)
  };
  ctx.transaction(() => {
    run(ctx.db, "INSERT INTO field_releases (id,package_sha,lesson_id,asset_id,model,firmware,system_version,ros_version,station,conditions,criteria,occurred_on,created_by,created_at,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,'draft')",
      row.id, hash, lessonId, assetId, row.model, row.firmware, row.systemVersion, row.rosVersion, row.station,
      row.conditions, row.criteria, row.occurredOn, operator.id, now());
    attachFieldBatchAttempt(ctx, input.batchItemId, row, operator);
    event(ctx.db, row.id, operator, 'draft');
  });
  return row.id;
}
function remove(path) {
  try { unlinkSync(path); } catch (error) { if (error.code !== 'ENOENT') throw error; }
}
function countEvidence(db, id) {
  return get(db, 'SELECT COUNT(*) AS total FROM field_evidence WHERE release_id=?', id).total;
}

async function stageEvidence(req, path, limit) {
  const hash = createHash('sha256');
  let first = Buffer.alloc(0);
  let size = 0;
  const inspect = new Transform({
    transform(chunk, encoding, callback) {
      size += chunk.length;
      if (size > limit) return callback(new HttpError(413, '文件超过上传大小限制'));
      hash.update(chunk);
      if (first.length < 16) first = Buffer.concat([first, chunk.subarray(0, 16 - first.length)]);
      callback(null, chunk);
    }
  });
  const aborted = () => inspect.destroy(new HttpError(400, '上传连接已中断'));
  const errored = error => inspect.destroy(error);
  req.once('aborted', aborted);
  req.once('error', errored);
  try {
    await pipeline(req.pipe(inspect), createWriteStream(path, { flags: 'wx' }));
    return { digest: hash.digest('hex'), size, first };
  } finally {
    req.removeListener('aborted', aborted);
    req.removeListener('error', errored);
  }
}

async function uploadEvidence(ctx, record, operator) {
  const { req, db, url, fieldEvidenceDir, fail } = ctx;
  if (record.status !== 'draft') fail(409, '已提交复核的记录不可更换原始材料');
  if (countEvidence(db, record.id) >= 8) fail(409, '每条实机记录最多保留 8 份材料');
  const requestedName = url.searchParams.get('name') || '';
  if (!fileNamePattern.test(requestedName)) fail(400, '材料文件名无效');
  const extension = extname(requestedName).toLowerCase();
  const type = evidenceTypes[extension];
  if (!type) fail(415, '支持视频、图片、PDF 和 UTF-8 日志');
  const limit = type.text ? textLimit : (ctx.settings.maxVideoMB || 100) * 1024 * 1024;
  if (Number(req.headers['content-length']) > limit) fail(413, '文件超过上传大小限制');
  await mkdir(fieldEvidenceDir, { recursive: true });
  const id = randomUUID();
  const key = id + extension;
  const target = evidencePath(fieldEvidenceDir, key);
  const temporary = join(fieldEvidenceDir, id + '.uploading');
  let installed = false;
  let saved = false;
  try {
    const { digest, size, first } = await stageEvidence(req, temporary, limit);
    let descriptor;
    if (type.text) descriptor = await inspectTextEvidence(temporary, extension, record);
    else if (size < 16 || !type.matches(first)) fail(415, '材料内容与文件类型不匹配');
    ctx.transaction(() => {
      if (loadRelease(ctx, record.id).status !== 'draft') fail(409, '此记录已提交复核');
      if (countEvidence(db, record.id) >= 8) fail(409, '每条实机记录最多保留 8 份材料');
      if (descriptor && get(db, 'SELECT 1 FROM field_evidence WHERE release_id=? AND descriptor IS NOT NULL', record.id)) {
        fail(409, '每条实测记录仅使用一份记录清单');
      }
      if (evidenceRows(db, record.id).some(item => item.file_name.toLowerCase() === requestedName.toLowerCase())) {
        fail(409, '此记录已有同名材料，请为原件使用唯一名称');
      }
      renameSync(temporary, target);
      installed = true;
      run(db, `INSERT INTO field_evidence (id,release_id,file_key,file_name,mime,bytes,digest,uploaded_at,uploaded_by,descriptor)
        VALUES(?,?,?,?,?,?,?,?,?,?)`, id, record.id, key, requestedName, type.mime, size, digest, now(), operator.id,
        descriptor ? JSON.stringify(descriptor) : null);
    });
    saved = true;
    observeUploaded({ file_key: key, bytes: size, digest }, fieldEvidenceDir);
    ctx.json({ id, name: requestedName, sha256: digest, descriptor }, 201);
  } finally {
    if (!saved && installed) remove(target);
    remove(temporary);
  }
}

async function restoreEvidence(ctx, record, file, operator) {
  const { req, db, fieldEvidenceDir, fail, transaction } = ctx;
  if (record.status === 'draft') fail(409, '待补材料的记录可直接重新上传原件');
  const target = evidencePath(fieldEvidenceDir, file.file_key);
  if (!target || !Number.isSafeInteger(file.bytes) || file.bytes < 1) fail(409, '原件登记不完整，请安排复测');
  if (Number(req.headers['content-length']) > file.bytes) fail(413, '请选择与原件长度相同的文件');
  const prefix = join(fieldEvidenceDir, randomUUID());
  const temporary = prefix + '.restoring';
  const displaced = prefix + '.displaced';
  await mkdir(fieldEvidenceDir, { recursive: true });
  let moved = false;
  let installed = false;
  let committed = false;
  try {
    const { digest, size } = await stageEvidence(req, temporary, file.bytes);
    if (digest !== file.digest || size !== file.bytes) fail(409, '上传文件与登记的原件 SHA-256 或长度不一致');
    await verifyEvidence(file, fieldEvidenceDir);
    const restored = transaction(() => {
      const current = get(db, 'SELECT * FROM field_evidence WHERE id=? AND release_id=?', file.id, record.id);
      if (!current || current.file_key !== file.file_key || current.digest !== file.digest || current.bytes !== file.bytes) {
        fail(409, '原件登记已变化，请刷新后核对');
      }
      const previous = evidenceStatus(current, fieldEvidenceDir);
      if (previous === 'verified') return false;
      if (previous !== 'missing' && previous !== 'mismatch') fail(409, '原件正在变化或暂时不可读取，请核对后再试');
      try {
        if (!lstatSync(target).isFile()) fail(409, '原件位置异常，请由管理员核对存储');
        renameSync(target, displaced);
        moved = true;
      } catch (error) { if (error.code !== 'ENOENT') throw error; }
      renameSync(temporary, target);
      installed = true;
      run(db, 'INSERT INTO field_evidence_restorations (evidence_id,actor_id,actor_name,previous_state,created_at) VALUES(?,?,?,?,?)',
        file.id, operator.id, operator.name || '实训教师', previous, now());
      return true;
    });
    committed = true;
    if (moved) {
      try { remove(displaced); }
      catch (error) { console.error('Cannot remove displaced field evidence:', error.code); }
    }
    const integrity = await verifyEvidence(file, fieldEvidenceDir);
    ctx.json({ id: file.id, releaseId: record.id, integrity, restored });
  } catch (error) {
    if (!committed) {
      if (installed) remove(target);
      if (moved) renameSync(displaced, target);
    }
    throw error;
  } finally { remove(temporary); }
}


function removeDraftEvidence(ctx, record, file, operator) {
  ctx.transaction(() => {
    if (loadRelease(ctx, record.id).status !== 'draft') ctx.fail(409, '实测材料已进入审核，无法移除');
    if (!run(ctx.db, 'DELETE FROM field_evidence WHERE release_id=? AND id=?', record.id, file.id).changes) {
      ctx.fail(404, '找不到此实测材料');
    }
    event(ctx.db, record.id, operator, 'draft', `移除待补材料 ${file.file_name} · SHA-256 ${file.digest}`);
  });
  try { remove(evidencePath(ctx.fieldEvidenceDir, file.file_key)); }
  catch (error) { console.error('Cannot remove detached field evidence file:', error.code); }
  ctx.json({ id: file.id, ok: true });
}

async function sendManifestTemplate(ctx, record) {
  if (record.status !== 'draft') ctx.fail(409, '清单模板适用于待补材料的实测记录');
  await checkEvidence(evidenceRows(ctx.db, record.id), ctx.fieldEvidenceDir, record);
  const row = loadRelease(ctx, record.id);
  if (row.status !== 'draft') ctx.fail(409, '实测记录已送审，请返回工作台查看状态');
  const originals = evidenceRows(ctx.db, row.id).filter(file => !file.descriptor);
  if (!originals.length || originals.length > 7 || originals.some(file => evidenceStatus(file, ctx.fieldEvidenceDir) !== 'verified')) {
    ctx.fail(409, '请先上传 1 至 7 份摘要核验相符的实测原件');
  }
  const author = get(ctx.db, 'SELECT name FROM users WHERE id=?', row.created_by);
  const template = {
    lesson_id: row.lesson_id, package_sha256: row.package_sha, asset_id: row.asset_id, model: row.model,
    firmware: row.firmware, os: row.system_version, ros: row.ros_version, station: row.station,
    recorded_at: row.occurred_on, operator: author?.name || '', conditions: row.conditions, criteria: row.criteria, outcome: '',
    evidence: originals.map(file => ({ name: file.file_name, sha256: file.digest }))
  };
  const output = JSON.stringify(template, null, 2) + '\n';
  ctx.res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(output),
    'Content-Disposition': 'attachment; filename="manifest-template.json"', 'Cache-Control': 'private, no-store'
  });
  ctx.res.end(ctx.method === 'HEAD' ? undefined : output);
}

async function reviewRelease(ctx, row, action, operator, data) {
  const db = ctx.db;
  if (['submit', 'approve'].includes(action)) await checkEvidence(evidenceRows(db, row.id), ctx.fieldEvidenceDir, row);
  ctx.transaction(() => {
    row = loadRelease(ctx, row.id);
    const from = { submit: 'draft', approve: 'pending', reject: 'pending', revoke: 'approved' }[action];
    if (row.status !== from) ctx.fail(409, '记录状态已变更，请刷新后重试');
    const stage = { submit: 'pending', approve: 'approved', reject: 'rejected', revoke: 'revoked' }[action];
    const decision = action === 'submit' ? '' : text(data.decision, 2000, '复核意见');
    if (action === 'submit' || action === 'approve') {
      const evidence = evidenceSummary(evidenceRows(db, row.id), ctx.fieldEvidenceDir);
      if (!evidence.ready) ctx.fail(409, '请保留完整的实测原件，并补齐清单引用的文件与摘要');
      if (action === 'approve' && !evidence.canApprove) ctx.fail(409, evidence.approvalIssue);
      const pkg = ctx.lookupFieldCandidate(row.package_sha, row.lesson_id);
      if (!pkg || !matchesModel(pkg, row.model)) ctx.fail(409, '此关卡缺少匹配该摘要和机型的实训包');
    }
    if (action === 'approve') {
      if (data.confirmed !== true) ctx.fail(400, '请确认已查看原始材料且按判据完成实机复核');
      if (get(db, "SELECT 1 FROM field_releases WHERE package_sha=? AND lesson_id=? AND asset_id=? AND status='approved'",
        row.package_sha, row.lesson_id, row.asset_id)) ctx.fail(409, '该设备和版本已有有效放行记录，请先撤销原放行再复核');
    }
    if (action === 'submit') run(db, 'UPDATE field_releases SET status=? WHERE id=?', stage, row.id);
    else run(db, 'UPDATE field_releases SET status=?,reviewer_id=?,reviewed_at=?,decision=? WHERE id=?',
      stage, operator.id, now(), decision, row.id);
    event(db, row.id, operator, stage, decision);
  });
  ctx.json({ id: row.id, ok: true });
}

function scopeKey(lessonId, packageSha256, model, assetId) {
  return JSON.stringify([lessonId, packageSha256, modelKey(model), assetId]);
}

function coverageState(record, evidence, approved) {
  if (approved) return { state: 'approved', reason: '实机复核通过，原始材料的摘要核验相符。' };
  if (!record) return { state: 'untested', reason: '此关卡、代码包版本和设备暂无实测记录。' };
  const damaged = evidence.files.some(file => ['missing', 'mismatch'].includes(file.integrity));
  if (record.status === 'approved' || (record.status === 'pending' && !evidence.ready) || (record.status === 'draft' && damaged)) {
    return { state: 'evidence_issue', reason: evidence.approvalIssue || '请核查本次实测清单及原始材料。' };
  }
  const reasons = {
    draft: evidence.ready ? '原件已齐备，待提交复核。' : '待补齐实测原件并提交复核。',
    pending: evidence.canApprove ? '实测材料已提交，等待教师复核。' : evidence.approvalIssue,
    rejected: '实机复核退回，需按复核意见安排复测。',
    revoked: '原放行记录已撤销，需按复核意见安排复测。'
  };
  return { state: record.status, reason: record.decision || reasons[record.status] };
}

function fieldCoverage(packages, devices, records, evidenceSummaries) {
  const compare = createRetestComparator(records, packages, evidenceSummaries);
  const latest = new Map();
  for (const row of records) {
    const key = scopeKey(row.lesson_id, row.package_sha, row.model, row.asset_id);
    if (!latest.has(key)) latest.set(key, row);
  }
  const devicesByModel = new Map();
  for (const device of devices) {
    const key = modelKey(device.model);
    const items = devicesByModel.get(key) || [];
    items.push(device);
    devicesByModel.set(key, items);
  }
  const coverage = new Map();
  for (const pkg of packages) {
    const { lessonId, sha256: packageSha256 } = pkg;
    const approved = new Map(pkg.readiness.records.map(record => [
      scopeKey(lessonId, packageSha256, record.model, record.assetId), record
    ]));
    for (const model of modelsFor(pkg)) {
      const matching = devicesByModel.get(modelKey(model)) || [null];
      for (const device of matching) {
        const assetId = device?.id || null;
        const key = scopeKey(lessonId, packageSha256, model, assetId);
        if (coverage.has(key)) continue;
        const base = { lessonId, packageSha256, model, assetId, assetLabel: assetId || '' };
        if (!device) {
          coverage.set(key, { ...base, station: '', state: 'missing_asset', recordId: null,
            reason: '设备台账暂无该机型的实物资产，登记后安排此版本复测。', comparison: compare(pkg, null, null) });
          continue;
        }
        const effective = approved.get(key);
        const record = latest.get(key);
        const assessment = coverageState(record, evidenceSummaries.get(record?.id), effective);
        const maintenance = device.status === 'maintenance';
        coverage.set(key, {
          ...base, station: effective?.station || record?.station || device.location || '',
          state: assessment.state, recordId: effective?.id || record?.id || null,
          reason: assessment.reason + (maintenance ? '设备当前维护中，恢复后再安排上机。' : ''),
          comparison: effective ? null : compare(pkg, device, record),
          ...(maintenance ? { assetStatus: 'maintenance' } : {})
        });
      }
    }
  }
  return [...coverage.values()];
}

async function adminField(ctx, operator) {
  const lessons = new Map(ctx.catalog.lessons.map(({ id, title }) => [id, title]));
  const candidates = ctx.fieldCandidates().filter(item => lessons.has(item.lessonId));
  const packages = new Map(candidates.map(item => [item.lessonId + ':' + item.sha256, item]));
  const records = all(ctx.db, 'SELECT f.*,a.name AS author,r.name AS reviewer FROM field_releases f JOIN users a ON a.id=f.created_by LEFT JOIN users r ON r.id=f.reviewer_id ORDER BY f.created_at DESC,f.rowid DESC');
  const updates = new Map();
  for (const row of all(ctx.db, 'SELECT e.*,u.name AS operator FROM field_release_events e JOIN users u ON u.id=e.actor_id ORDER BY e.created_at,e.rowid')) {
    const list = updates.get(row.release_id) || [];
    list.push({ status: row.status, statusLabel: states[row.status], operator: row.operator, note: row.note, createdAt: row.created_at });
    updates.set(row.release_id, list);
  }
  const restorations = new Map();
  for (const { evidence_id, ...entry } of all(ctx.db, `SELECT evidence_id,actor_name AS actorName,
    previous_state AS previousState,created_at AS createdAt FROM field_evidence_restorations ORDER BY id DESC`)) {
    const list = restorations.get(evidence_id) || [];
    list.push(entry);
    restorations.set(evidence_id, list);
  }
  const summaries = new Map();
  for (const row of records) {
    const rows = evidenceRows(ctx.db, row.id);
    const relevant = ['draft', 'pending', 'approved'].includes(row.status);
    summaries.set(row.id, relevant ? await checkEvidence(rows, ctx.fieldEvidenceDir, row) : evidenceSummary(rows, ctx.fieldEvidenceDir));
  }
  const packageRows = [];
  for (const item of candidates) packageRows.push({ ...item, lessonTitle: lessons.get(item.lessonId),
    readiness: await fieldReadiness(ctx.db, item, ctx.fieldEvidenceDir) });
  const devices = ctx.catalog.devices.filter(item => item.status !== 'pending');
  const batchLinks = fieldBatchLinks(ctx.db);
  return {
    ...fieldBatches(ctx, operator),
    currentOperator: { id: operator.id, name: operator.name, role: operator.role },
    devices: devices.map(({ id, model, location, status }) => ({ id, model, location, status })),
    packages: packageRows,
    coverage: fieldCoverage(packageRows, devices, records, summaries),
    records: records.map((row) => {
      const { files, descriptor, unmatched, unlisted, ready, canApprove, approvalIssue } = summaries.get(row.id);
      return {
        ...releaseSummary(row), lessonTitle: lessons.get(row.lesson_id), conditions: row.conditions, criteria: row.criteria,
        batch: batchLinks.get(row.id) || null,
        author: row.author, reviewer: row.reviewer, decision: row.decision, createdAt: row.created_at,
        packageVisibility: packages.get(row.lesson_id + ':' + row.package_sha)?.visibility || 'unavailable',
        evidenceOutcome: descriptor?.outcome, unmatchedEvidence: unmatched, unlistedEvidence: unlisted,
        evidenceManifestComplete: descriptor?.complete === true, evidenceManifest: descriptor?.metadata ?? null,
        evidenceReady: ready, evidenceCanApprove: canApprove, evidenceApprovalIssue: approvalIssue,
        evidence: files.map((item) => ({
          id: item.id, name: item.file_name, sha256: item.digest, bytes: item.bytes, uploadedAt: item.uploaded_at,
          integrity: item.integrity, restorations: restorations.get(item.id) || [], isDescriptor: Boolean(item.descriptor),
          isText: evidenceTypes[extname(item.file_key)]?.text === true,
          available: ['unchecked', 'verified'].includes(item.integrity), url: '/api/admin/field/' + row.id + '/evidence/' + item.id
        })),
        events: updates.get(row.id) || []
      };
    }),
    maxVideoMB: ctx.settings.maxVideoMB || 100, maxTextMB: textLimit / (1024 * 1024)
  };
}

async function studentPackageReadiness(ctx, pkg, models) {
  const compatibleModels = models.length ? modelsFor(pkg).filter(model => acceptsModel(models, model)) : modelsFor(pkg);
  const records = compatibleModels.length
    ? (await fieldReadiness(ctx.db, pkg, ctx.fieldEvidenceDir)).records.filter(record => acceptsModel(compatibleModels, record.model))
    : [];
  return { ...pkg, models: compatibleModels, approved: records.length > 0, records };
}

function fieldBookingOption(ctx, pkg, booking) {
  const release = pkg.records.find(item => releaseCoversBooking(item.assetId, item.model, item.reviewedAt, booking));
  if (!release || !ctx.wasFieldPackagePublished(pkg, booking.checkin_at)) return null;
  return {
    bookingId: booking.id, packageSha256: pkg.sha256, packageId: pkg.id, lessonId: pkg.lessonId,
    packageVersion: pkg.version, historical: Boolean(pkg.historical),
    releaseId: release.id, assetId: release.assetId, model: release.model, station: release.station,
    checkedInAt: booking.checkin_at, checkedOutAt: booking.checkout_at
  };
}

async function bookingFieldOptions(ctx) {
  const user = ctx.needUser();
  const ids = ctx.url.searchParams.getAll('bookingId');
  if (ids.length !== 1) ctx.fail(400, '请选择一笔实训预约');
  const bookingId = text(ids[0], 96, '实训预约');
  const [booking] = completedBookings(ctx.db, user.id, bookingId);
  if (!booking) ctx.fail(404, '找不到本人已完成签到签退的预约');
  if (!modelKey(booking.checkin_model)) {
    ctx.json({ options: [], missingModel: true });
    return;
  }

  const options = [];
  for (const lesson of ctx.catalog.lessons.filter(requiresFieldBooking)) {
    const pkg = ctx.fieldPackageForBooking(lesson.id, booking.checkin_at);
    if (!pkg || !matchesModel(pkg, booking.checkin_model)) continue;
    const tracks = ctx.catalog.tracks.filter(item => {
      if (!routeForLesson(ctx.catalog, item.id, lesson.id)) return false;
      const models = scopedHardwareModels(item, lesson);
      return !models.length || acceptsModel(models, booking.checkin_model);
    });
    if (!tracks.length) continue;
    const { records } = await fieldReadiness(ctx.db, pkg, ctx.fieldEvidenceDir, booking);
    const match = fieldBookingOption(ctx, { ...pkg, records }, booking);
    if (!match) continue;
    for (const track of tracks) {
      options.push({ ...match, trackId: track.id, trackTitle: track.title, lessonTitle: lesson.title });
    }
  }
  ctx.json({ options, missingModel: false });
}

async function studentField(ctx) {
  const user = ctx.needUser();
  const lessonId = text(ctx.url.searchParams.get('lessonId'), 96, '关卡', false);
  const lesson = lessonId && ctx.catalog.lessons.find(item => item.id === lessonId);
  if (lessonId && !lesson) ctx.fail(404, '找不到此关卡');
  const trackId = text(ctx.url.searchParams.get('trackId'), 96, '路线', false);
  if (trackId && (!lessonId || !routeForLesson(ctx.catalog, trackId, lessonId))) ctx.fail(404, '该关卡不属于所选路线');
  const route = trackId && routeForLesson(ctx.catalog, trackId, lessonId);
  const models = scopedHardwareModels(route, lesson);
  const reservations = completedBookings(ctx.db, user.id);
  const packages = ctx.fieldPackages().filter((item) => !lessonId || item.lessonId === lessonId);
  const available = [];
  for (const pkg of packages) {
    available.push(await studentPackageReadiness(ctx, pkg, models));
  }
  const eligibleBookings = available.flatMap(pkg => reservations.map(booking => fieldBookingOption(ctx, pkg, booking)).filter(Boolean));
  if (lesson && ctx.fieldPackageForBooking && requiresFieldBooking(lesson)) {
    const checked = new Map();
    for (const booking of reservations) {
      const historical = ctx.fieldPackageForBooking(lessonId, booking.checkin_at);
      if (!historical?.historical || !matchesModel(historical, booking.checkin_model) ||
          (models.length && !acceptsModel(models, booking.checkin_model))) continue;
      if (!checked.has(historical.sha256)) checked.set(historical.sha256, await studentPackageReadiness(ctx, historical, models));
      const option = fieldBookingOption(ctx, checked.get(historical.sha256), booking);
      if (option) eligibleBookings.push(option);
    }
  }
  ctx.json({ packages: available, eligibleBookings });
}

export async function handleField(ctx) {
  const { path, method, db } = ctx;
  if (path === '/api/field/booking-options' && method === 'GET') {
    await bookingFieldOptions(ctx);
    return true;
  }
  if (path === '/api/field' && method === 'GET') {
    await studentField(ctx);
    return true;
  }
  if (path !== '/api/admin/field' && !path.startsWith('/api/admin/field/')) return false;
  const operator = teacher(ctx);
  if (path === '/api/admin/field/batches' || path.startsWith('/api/admin/field/batches/')) {
    return await handleFieldBatches(ctx, operator, {
      refresh: id => checkEvidence(evidenceRows(db, id), ctx.fieldEvidenceDir, loadRelease(ctx, id)),
      canApprove: id => evidenceSummary(evidenceRows(db, id), ctx.fieldEvidenceDir).canApprove
    });
  }
  if (path === '/api/admin/field') {
    if (method === 'GET') ctx.json(await adminField(ctx, operator));
    else if (method === 'POST') ctx.json({ id: createRelease(ctx, await ctx.body(), operator) }, 201);
    else ctx.fail(405, '请求方法无效');
    return true;
  }
  const [, , , , id, action, fileId, extra, trailing] = path.split('/');
  const restoring = action === 'evidence' && fileId && extra === 'restore' && trailing === undefined && method === 'POST';
  if (extra && !restoring) ctx.fail(404, '找不到实机验证记录');
  const row = loadRelease(ctx, id);
  if (action === 'manifest-template' && !fileId && ['GET', 'HEAD'].includes(method)) {
    await sendManifestTemplate(ctx, row);
  } else if (action === 'evidence' && !fileId && method === 'POST') {
    await uploadEvidence(ctx, row, operator);
  } else if (action === 'evidence' && fileId && (restoring || ['GET', 'HEAD', 'DELETE'].includes(method))) {
    const file = uid.test(fileId) && get(db, 'SELECT * FROM field_evidence WHERE id=? AND release_id=?', fileId, row.id);
    if (!file) ctx.fail(404, '找不到此实测材料');
    if (restoring) await restoreEvidence(ctx, row, file, operator);
    else if (method === 'DELETE') removeDraftEvidence(ctx, row, file, operator);
    else {
      const asset = await openVerifiedEvidence(file, ctx.fieldEvidenceDir);
      try {
        if (method === 'GET' && ctx.url.searchParams.get('preview') === '1') {
          if (!evidenceTypes[extname(file.file_key)]?.text) ctx.fail(415, '此材料支持原件下载');
          const buffer = Buffer.alloc(Math.min(file.bytes, 64 * 1024));
          const { bytesRead } = await asset.handle.read(buffer, 0, buffer.length, 0);
          const content = new TextDecoder().decode(buffer.subarray(0, bytesRead), { stream: bytesRead < file.bytes });
          ctx.json({ name: file.file_name, sha256: file.digest, content, truncated: bytesRead < file.bytes });
        } else await sendFile(ctx.req, ctx.res, asset.path, {
          type: file.mime, name: file.file_name, inline: ctx.url.searchParams.get('view') === '1' && /^(video|image)\//.test(file.mime),
          range: true, handle: asset.handle, details: asset.details
        });
      } finally { await asset.handle.close(); }
    }
  } else if (method === 'POST' && !fileId && ['submit', 'approve', 'reject', 'revoke'].includes(action)) {
    await reviewRelease(ctx, row, action, operator, action === 'submit' ? {} : await ctx.body());
  } else {
    ctx.fail(404, '无效的实机记录操作');
  }
  return true;
}
