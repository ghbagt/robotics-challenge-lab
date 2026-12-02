import { randomUUID } from 'node:crypto';
import { chinaDay, chinaMidnight } from './booking-hours.mjs';
import { text } from './http.mjs';
import { acceptsModel } from './learning-paths.mjs';

const endpoint = '/api/admin/field/batches';
const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const shaPattern = /^[0-9a-f]{64}$/;
const reviewedStates = new Set(['approved', 'rejected', 'revoked']);
const isReviewed = item => reviewedStates.has(item.release_status) && Boolean(item.release_reviewed_at && item.release_reviewer_id);

export function initFieldBatches(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS field_retest_batches (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, scheduled_on TEXT NOT NULL, station TEXT NOT NULL,
      assignee_id TEXT NOT NULL REFERENCES users(id), notes TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('planned','active','completed','cancelled')),
      revision INTEGER NOT NULL CHECK(revision>0), created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS field_retest_items (
      id TEXT PRIMARY KEY, batch_id TEXT NOT NULL REFERENCES field_retest_batches(id),
      position INTEGER NOT NULL, lesson_id TEXT NOT NULL, package_sha TEXT NOT NULL,
      asset_id TEXT NOT NULL, model TEXT NOT NULL, UNIQUE(batch_id,lesson_id,package_sha,asset_id)
    );
    CREATE TABLE IF NOT EXISTS field_retest_links (
      id INTEGER PRIMARY KEY, item_id TEXT NOT NULL REFERENCES field_retest_items(id),
      release_id TEXT NOT NULL UNIQUE REFERENCES field_releases(id)
    );
    CREATE INDEX IF NOT EXISTS field_retest_item_links ON field_retest_links(item_id,id DESC);
    CREATE TABLE IF NOT EXISTS field_retest_events (
      id INTEGER PRIMARY KEY, batch_id TEXT NOT NULL REFERENCES field_retest_batches(id),
      revision INTEGER NOT NULL, status TEXT NOT NULL, action TEXT NOT NULL, reason TEXT NOT NULL,
      actor_id TEXT NOT NULL REFERENCES users(id), actor_name TEXT NOT NULL, created_at TEXT NOT NULL,
      snapshot TEXT,
      UNIQUE(batch_id,revision)
    );
    CREATE TABLE IF NOT EXISTS field_retest_followups (
      batch_id TEXT PRIMARY KEY REFERENCES field_retest_batches(id),
      source_batch_id TEXT NOT NULL REFERENCES field_retest_batches(id),
      source_revision INTEGER NOT NULL CHECK(source_revision>0),
      CHECK(batch_id<>source_batch_id)
    );
    CREATE INDEX IF NOT EXISTS field_retest_followups_by_source ON field_retest_followups(source_batch_id,batch_id)
  `);
}

const one = (db, sql, ...args) => db.prepare(sql).get(...args);
const rows = (db, sql, ...args) => db.prepare(sql).all(...args);
const write = (db, sql, ...args) => db.prepare(sql).run(...args);
const timestamp = () => new Date().toISOString();

const batchQuery = `SELECT b.*,o.name AS owner_name,a.name AS assignee_name
  FROM field_retest_batches b JOIN users o ON o.id=b.created_by JOIN users a ON a.id=b.assignee_id`;
const itemQuery = `SELECT i.*, r.id AS release_id,r.status AS release_status,r.created_at AS release_created_at,
    r.reviewed_at AS release_reviewed_at,r.reviewer_id AS release_reviewer_id,reviewer.name AS release_reviewer_name,r.decision AS release_decision,
    (SELECT COUNT(*) FROM field_retest_links m WHERE m.item_id=i.id) AS attempt_count
  FROM field_retest_items i LEFT JOIN field_retest_links l ON l.id=(
    SELECT m.id FROM field_retest_links m WHERE m.item_id=i.id ORDER BY m.id DESC LIMIT 1
  )
  LEFT JOIN field_releases r ON r.id=l.release_id LEFT JOIN users reviewer ON reviewer.id=r.reviewer_id`;
const staffQuery = "SELECT id,name,role FROM users WHERE role IN ('teacher','admin') AND verified_at IS NOT NULL AND length(verified_at)>0";
const staffFor = ctx => ctx.readFieldReviewers?.() ?? rows(ctx.db, staffQuery + ' ORDER BY name,id');
const canManage = (operator, batch) => operator.role === 'admin' || [batch.created_by, batch.assignee_id].includes(operator.id);

function itemsFor(db, id) {
  return rows(db, itemQuery + ' WHERE i.batch_id=? ORDER BY i.position', id);
}

function itemShape(row) {
  return {
    id: row.id, lessonId: row.lesson_id, packageSha256: row.package_sha, assetId: row.asset_id, model: row.model,
    status: row.release_status || 'untested', attemptCount: row.attempt_count,
    latestAttempt: row.release_id ? { id: row.release_id, status: row.release_status, createdAt: row.release_created_at,
      reviewedAt: row.release_reviewed_at, decision: row.release_decision } : null
  };
}

function batchShape(db, operator, row) {
  const origin = one(db, `SELECT b.id,b.title,f.source_revision AS revision FROM field_retest_followups f
    JOIN field_retest_batches b ON b.id=f.source_batch_id WHERE f.batch_id=?`, row.id);
  const followups = rows(db, `SELECT b.id,b.title,b.scheduled_on AS scheduledOn,b.status FROM field_retest_followups f
    JOIN field_retest_batches b ON b.id=f.batch_id WHERE f.source_batch_id=? ORDER BY b.scheduled_on,b.created_at,b.id`, row.id);
  return {
    id: row.id, title: row.title, scheduledOn: row.scheduled_on, station: row.station, assigneeId: row.assignee_id,
    assigneeName: row.assignee_name, notes: row.notes, status: row.status, revision: row.revision,
    createdBy: row.created_by, createdByName: row.owner_name, createdAt: row.created_at, updatedAt: row.updated_at,
    canManage: canManage(operator, row), origin: origin ? { ...origin } : null, followups: followups.map(item => ({ ...item })),
    items: itemsFor(db, row.id).map(itemShape),
    events: rows(db, 'SELECT * FROM field_retest_events WHERE batch_id=? ORDER BY revision DESC', row.id).map(event => ({
      action: event.action, status: event.status, reason: event.reason, actorName: event.actor_name,
      createdAt: event.created_at, revision: event.revision, snapshot: event.snapshot ? JSON.parse(event.snapshot) : null
    }))
  };
}

export function fieldBatches(ctx, operator) {
  const { db } = ctx;
  return {
    batches: rows(db, batchQuery + ' ORDER BY scheduled_on DESC,b.created_at DESC,b.id').map(batch => batchShape(db, operator, batch)),
    assignees: staffFor(ctx)
  };
}

export function fieldBatchLinks(db) {
  return new Map(rows(db, `SELECT l.release_id,i.id AS item_id,b.id AS batch_id,b.title FROM field_retest_links l
    JOIN field_retest_items i ON i.id=l.item_id JOIN field_retest_batches b ON b.id=i.batch_id`).map(row =>
    [row.release_id, { batchId: row.batch_id, itemId: row.item_id, title: row.title }]));
}

function scopeOf(ctx, input, devices, requireAvailable = false) {
  const { lessonId, packageSha256, assetId } = input;
  const lesson = ctx.findLiveLesson ? ctx.findLiveLesson(lessonId) : ctx.catalog.lessons.find(item => item.id === lessonId);
  const pkg = lesson && ctx.lookupFieldCandidate(packageSha256, lessonId);
  if (!pkg || pkg.mode !== 'hardware' || pkg.sha256 !== packageSha256 || pkg.lessonId !== lessonId) {
    ctx.fail(409, '批次关卡与该实机 ZIP 版本不匹配或已不可用');
  }
  const device = devices.find(item => item.id === assetId);
  const models = Array.isArray(pkg.models) ? pkg.models : pkg.model ? [pkg.model] : [];
  if (!device || !['available', 'maintenance'].includes(device.status) || !device.model?.trim() || !acceptsModel(models, device.model)) {
    ctx.fail(409, '批次需要选用与本关卡和实机 ZIP 匹配的已登记设备');
  }
  if (requireAvailable && device.status !== 'available') ctx.fail(409, '批次设备当前不可用，恢复后可开始');
  if (input.model && !acceptsModel([input.model], device.model)) ctx.fail(409, '批次设备机型已变更，请重新核对批次');
  return { lessonId, packageSha256, assetId, model: device.model };
}

function availableAssignee(ctx, id) {
  const user = staffFor(ctx).find(item => item.id === id);
  if (!user) ctx.fail(409, '请选择仍具有审核权限的教师或管理员');
  return user;
}

function configuration(ctx, payload, operator, existing) {
  const title = text(payload.title, 120, '批次名称');
  const scheduledOn = text(payload.scheduledOn, 10, '计划日期');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(scheduledOn) && chinaMidnight(scheduledOn);
  if (!Number.isFinite(date) || chinaDay(date) !== scheduledOn) ctx.fail(400, '计划日期须为有效的北京时间日期');
  const station = text(payload.station, 200, '复测工位');
  const notes = text(payload.notes, 4000, '批次说明', false);
  const assigneeId = payload.assigneeId === undefined ? (existing?.assignee_id || operator.id)
    : text(payload.assigneeId, 100, '复测负责人');
  if (operator.role !== 'admin' && assigneeId !== (existing?.assignee_id || operator.id)) {
    ctx.fail(403, '仅管理员可为其他人员分配批次');
  }
  const assignee = availableAssignee(ctx, assigneeId);
  if (!Array.isArray(payload.items) || !payload.items.length || payload.items.length > 64) {
    ctx.fail(400, '每个批次须包含 1 至 64 项确切的复测任务');
  }
  const devices = ctx.readBookingDevices?.() ?? ctx.catalog.devices;
  const identities = new Set();
  const items = payload.items.map(input => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) ctx.fail(400, '复测任务格式无效');
    const lessonId = text(input.lessonId, 96, '关卡');
    const packageSha256 = text(input.packageSha256, 64, '实机 ZIP 摘要').toLowerCase();
    const assetId = text(input.assetId, 96, '设备编号');
    if (!shaPattern.test(packageSha256)) ctx.fail(400, '请填写完整的 SHA-256 实机 ZIP 摘要');
    const key = JSON.stringify([lessonId, packageSha256, assetId]);
    if (identities.has(key)) ctx.fail(400, '同一关卡、实机 ZIP 和设备不可重复加入批次');
    identities.add(key);
    return scopeOf(ctx, { lessonId, packageSha256, assetId }, devices);
  });
  return { title, scheduledOn, station, assigneeId, assigneeName: assignee.name, notes, items };
}

function event(db, batch, action, actor, reason = '', snapshot = null) {
  write(db, `INSERT INTO field_retest_events (batch_id,revision,status,action,reason,actor_id,actor_name,created_at,snapshot)
    VALUES(?,?,?,?,?,?,?,?,?)`, batch.id, batch.revision, batch.status, action, reason, actor.id, actor.name || '实训教师',
  batch.updated_at, snapshot === null ? null : JSON.stringify(snapshot));
}

function replaceItems(db, batchId, items) {
  write(db, 'DELETE FROM field_retest_items WHERE batch_id=?', batchId);
  const insert = db.prepare('INSERT INTO field_retest_items VALUES(?,?,?,?,?,?,?)');
  items.forEach((item, position) => insert.run(randomUUID(), batchId, position, item.lessonId, item.packageSha256, item.assetId, item.model));
}

function editableBatch(ctx, id, operator) {
  const batch = one(ctx.db, 'SELECT * FROM field_retest_batches WHERE id=?', id);
  if (!batch) ctx.fail(404, '找不到此实机复测批次');
  if (!canManage(operator, batch)) ctx.fail(403, '仅创建人、复测负责人或管理员可以处理此批次');
  return batch;
}

function requireRevision(ctx, batch, value) {
  if (!Number.isSafeInteger(value) || value < 1) ctx.fail(400, '缺少有效的复测批次版本');
  if (value !== batch.revision) ctx.fail(409, '复测批次已更新，请刷新后重试');
}

function completionItems(ctx, batchId) {
  const items = itemsFor(ctx.db, batchId);
  if (!items.length || items.some(item => !isReviewed(item))) {
    ctx.fail(409, '每项复测须有已通过、退回或撤销的最新审核记录，才能结批');
  }
  return items;
}

function reviewSignature(items) {
  return JSON.stringify(items.map(item => [item.id, item.release_id, item.release_status,
    item.release_reviewed_at, item.release_reviewer_id]));
}

async function prepareCompletion(ctx, id, payload, operator, evidence) {
  const batch = editableBatch(ctx, id, operator);
  requireRevision(ctx, batch, payload.revision);
  if (batch.status !== 'active') ctx.fail(409, '当前批次状态不允许此操作');
  const items = completionItems(ctx, id);
  for (const item of items) {
    if (item.release_status === 'approved') await evidence.refresh(item.release_id);
  }
  return { signature: reviewSignature(items), canApprove: evidence.canApprove };
}

function confirmCompletion(ctx, id, prepared) {
  const items = completionItems(ctx, id);
  if (reviewSignature(items) !== prepared.signature) ctx.fail(409, '复测审核状态已更新，请刷新后重新确认结批');
  const damaged = items.filter(item => item.release_status === 'approved' && !prepared.canApprove(item.release_id));
  if (damaged.length) {
    const labels = damaged.slice(0, 8).map(item => `${item.asset_id}（${item.lesson_id} · ${item.package_sha.slice(0, 12)}）`);
    const rest = damaged.length > labels.length ? `等 ${damaged.length} 项` : '';
    ctx.fail(409, `设备 ${labels.join('、')}${rest} 的已放行原件未通过摘要核验。请恢复符合登记摘要的原件，或撤销相应放行后再结批。`);
  }
  return items;
}

function currentAssignment(db, batch) {
  return { station: batch.station, assigneeId: batch.assignee_id,
    assigneeName: one(db, 'SELECT name FROM users WHERE id=?', batch.assignee_id).name };
}

function handoffSnapshot(ctx, batch, payload, operator) {
  const from = currentAssignment(ctx.db, batch);
  const station = payload.station === undefined ? from.station : text(payload.station, 200, '复测工位');
  const assigneeId = payload.assigneeId === undefined ? from.assigneeId : text(payload.assigneeId, 100, '复测负责人');
  if (assigneeId !== from.assigneeId && operator.role !== 'admin') ctx.fail(403, '仅管理员可变更复测负责人');
  if (station === from.station && assigneeId === from.assigneeId) ctx.fail(400, '请变更复测工位或负责人');
  const assignee = availableAssignee(ctx, assigneeId);
  return { kind: 'handoff', from, to: { station, assigneeId, assigneeName: assignee.name } };
}

function completionSnapshot(ctx, batch, items) {
  return { kind: 'completion', ...currentAssignment(ctx.db, batch), items: items.map(item => ({
    itemId: item.id, lessonId: item.lesson_id, packageSha256: item.package_sha, assetId: item.asset_id, model: item.model,
    releaseId: item.release_id, status: item.release_status, reviewedAt: item.release_reviewed_at,
    reviewerName: item.release_reviewer_name, decision: item.release_decision
  })) };
}

function followupOrigin(ctx, payload) {
  const { sourceBatchId, sourceRevision } = payload;
  if (sourceBatchId === undefined && sourceRevision === undefined) return null;
  if (typeof sourceBatchId !== 'string' || !idPattern.test(sourceBatchId)) ctx.fail(400, '请选择有效的上一批次');
  const row = one(ctx.db, 'SELECT id,title,status,revision FROM field_retest_batches WHERE id=?', sourceBatchId.toLowerCase());
  if (!row) ctx.fail(404, '找不到上一批复测');
  if (!['completed', 'cancelled'].includes(row.status)) ctx.fail(409, '可从已结束或已取消的批次安排后续复测');
  requireRevision(ctx, row, sourceRevision);
  return { id: row.id, title: row.title, revision: row.revision, items: itemsFor(ctx.db, row.id).map(item => ({
    lessonId: item.lesson_id, packageSha256: item.package_sha, assetId: item.asset_id, model: item.model,
    status: item.release_status || 'untested', releaseId: item.release_id
  })) };
}

function update(ctx, id, action, payload, operator, completion) {
  const { db } = ctx;
  const prior = id === null ? null : editableBatch(ctx, id, operator);
  if (prior) requireRevision(ctx, prior, payload.revision);
  if (action === 'create' || action === 'edit') {
    if (prior && prior.status !== 'planned') ctx.fail(409, '仅可编辑尚未开始的复测批次');
    if (prior && (payload.sourceBatchId !== undefined || payload.sourceRevision !== undefined)) {
      ctx.fail(409, '上一批次在创建接续批次时登记');
    }
    const origin = prior ? null : followupOrigin(ctx, payload);
    const configurationData = configuration(ctx, payload, operator, prior);
    const { title, scheduledOn, station, assigneeId, notes, items } = configurationData;
    const batchId = prior?.id || randomUUID();
    const at = timestamp();
    const revision = (prior?.revision || 0) + 1;
    if (prior) {
      write(db, `UPDATE field_retest_batches SET title=?,scheduled_on=?,station=?,assignee_id=?,notes=?,revision=?,updated_at=? WHERE id=?`,
        title, scheduledOn, station, assigneeId, notes, revision, at, batchId);
    } else {
      write(db, "INSERT INTO field_retest_batches VALUES(?,?,?,?,?,?,'planned',?,?,?,?)",
        batchId, title, scheduledOn, station, assigneeId, notes, revision, operator.id, at, at);
    }
    replaceItems(db, batchId, items);
    if (origin) write(db, 'INSERT INTO field_retest_followups VALUES(?,?,?)', batchId, origin.id, origin.revision);
    event(db, { id: batchId, status: 'planned', revision, updated_at: at }, prior ? 'edited' : 'created', operator, '',
      origin ? { ...configurationData, origin } : configurationData);
    return batchId;
  }
  const allowed = { start: ['planned'], complete: ['active'], handoff: ['active'], cancel: ['planned', 'active'] };
  if (!allowed[action].includes(prior.status)) ctx.fail(409, '当前批次状态不允许此操作');
  const reason = text(payload.reason, 2000, action === 'cancel' ? '取消原因' : action === 'handoff' ? '交接原因' : '批次处理说明',
    action === 'cancel' || action === 'handoff');
  let snapshot = null;
  let station = prior.station;
  let assigneeId = prior.assignee_id;
  if (action === 'start') {
    availableAssignee(ctx, prior.assignee_id);
    const devices = ctx.readBookingDevices?.() ?? ctx.catalog.devices;
    for (const item of itemsFor(db, id).map(itemShape)) scopeOf(ctx, item, devices, true);
  } else if (action === 'complete') {
    snapshot = completionSnapshot(ctx, prior, confirmCompletion(ctx, id, completion));
  } else if (action === 'handoff') {
    snapshot = handoffSnapshot(ctx, prior, payload, operator);
    ({ station, assigneeId } = snapshot.to);
  }
  const stage = { start: 'active', complete: 'completed', handoff: 'active', cancel: 'cancelled' }[action];
  const label = { start: 'started', complete: 'completed', handoff: 'handed_off', cancel: 'cancelled' }[action];
  const at = timestamp();
  const revision = prior.revision + 1;
  write(db, 'UPDATE field_retest_batches SET status=?,station=?,assignee_id=?,revision=?,updated_at=? WHERE id=?', stage, station, assigneeId, revision, at, id);
  event(db, { id, status: stage, revision, updated_at: at }, label, operator, reason, snapshot);
  return id;
}

export async function handleFieldBatches(ctx, operator, evidence) {
  const { path, method, db } = ctx;
  if (path !== endpoint && !path.startsWith(endpoint + '/')) return false;
  if (path === endpoint && method === 'GET') {
    ctx.json(fieldBatches(ctx, operator));
    return true;
  }
  if (method !== 'POST') ctx.fail(405, '请求方法无效');
  let id = null;
  let action = 'create';
  if (path !== endpoint) {
    const [target, name, extra] = path.slice(endpoint.length + 1).split('/');
    if (!idPattern.test(target) || !['edit', 'start', 'complete', 'handoff', 'cancel'].includes(name) || extra !== undefined) {
      ctx.fail(404, '找不到此实机批次操作');
    }
    id = target.toLowerCase();
    action = name;
  }
  const payload = await ctx.body();
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) ctx.fail(400, '复测批次内容须为 JSON 对象');
  const completion = action === 'complete' ? await prepareCompletion(ctx, id, payload, operator, evidence) : null;
  const saved = ctx.transaction(() => update(ctx, id, action, payload, operator, completion));
  ctx.json({ batch: batchShape(db, operator, one(db, batchQuery + ' WHERE b.id=?', saved)) }, id === null ? 201 : 200);
  return true;
}

export function attachFieldBatchAttempt(ctx, batchItemId, attempt, operator) {
  if (batchItemId == null || batchItemId === '') return;
  const { db } = ctx;
  if (typeof batchItemId !== 'string' || !idPattern.test(batchItemId)) ctx.fail(400, '批次任务编号无效');
  const row = one(db, itemQuery + ' WHERE i.id=?', batchItemId.toLowerCase());
  if (!row) ctx.fail(404, '找不到该批次任务');
  const batch = editableBatch(ctx, row.batch_id, operator);
  if (batch.status !== 'active') ctx.fail(409, '仅进行中的批次可以登记现场结果');
  const item = itemShape(row);
  if (item.lessonId !== attempt.lessonId || item.packageSha256 !== attempt.hash || item.assetId !== attempt.assetId ||
      !acceptsModel([item.model], attempt.model)) ctx.fail(409, '此记录与复测关卡、实机 ZIP、机型或设备不一致');
  scopeOf(ctx, item, ctx.readBookingDevices?.() ?? ctx.catalog.devices);
  if (item.latestAttempt && !isReviewed(row)) ctx.fail(409, '该批次任务已有一份待补充或待复核的实测记录');
  const release = one(db, 'SELECT * FROM field_releases WHERE id=?', attempt.id);
  if (!release || release.status !== 'draft' || release.created_by !== operator.id || release.lesson_id !== item.lessonId ||
      release.package_sha !== item.packageSha256 || release.asset_id !== item.assetId || !acceptsModel([item.model], release.model)) {
    ctx.fail(409, '找不到该批次新登记的实测原件记录');
  }
  write(db, 'INSERT INTO field_retest_links (item_id,release_id) VALUES(?,?)', row.id, attempt.id);
  const at = timestamp();
  const revision = batch.revision + 1;
  write(db, 'UPDATE field_retest_batches SET revision=?,updated_at=? WHERE id=?', revision, at, batch.id);
  event(db, { ...batch, revision, updated_at: at }, 'attempt_attached', operator, '', { itemId: row.id, releaseId: attempt.id });
}
