import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { text } from './http.mjs';
import { atomic } from './storage.mjs';

const lessons = ['ssh', 'vpn'];
const route = '/api/admin/operation-stations';
const states = "'active','inactive','replaced','expired','revoked'";
const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const get = (db, sql, ...values) => db.prepare(sql).get(...values);
const all = (db, sql, ...values) => db.prepare(sql).all(...values);
const run = (db, sql, ...values) => db.prepare(sql).run(...values);
const iso = stamp => new Date(stamp).toISOString();

export function initOperationStations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS operation_stations (
      id TEXT PRIMARY KEY, lesson_id TEXT NOT NULL CHECK(lesson_id IN ('ssh','vpn')),
      label TEXT NOT NULL, details TEXT NOT NULL, revision TEXT NOT NULL,
      active INTEGER NOT NULL CHECK(active IN (0,1)), receipt_required INTEGER NOT NULL CHECK(receipt_required IN (0,1)),
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS operation_station_policies (
      lesson_id TEXT PRIMARY KEY CHECK(lesson_id IN ('ssh','vpn')),
      required INTEGER NOT NULL CHECK(required IN (0,1)), updated_at TEXT NOT NULL, updated_by TEXT NOT NULL REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS operation_station_assignments (
      id TEXT PRIMARY KEY, station_id TEXT NOT NULL REFERENCES operation_stations(id),
      lesson_id TEXT NOT NULL CHECK(lesson_id IN ('ssh','vpn')), user_id TEXT NOT NULL REFERENCES users(id),
      account_alias TEXT, state TEXT NOT NULL CHECK(state IN (${states})),
      assigned_at TEXT NOT NULL, expires_at INTEGER NOT NULL,
      assigned_by TEXT NOT NULL REFERENCES users(id), ended_at TEXT, ended_by TEXT REFERENCES users(id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS operation_assignment_active ON operation_station_assignments(user_id,lesson_id) WHERE state='active';
    CREATE INDEX IF NOT EXISTS operation_assignment_history ON operation_station_assignments(user_id,lesson_id);
    CREATE TABLE IF NOT EXISTS operation_station_challenges (
      user_id TEXT NOT NULL, lesson_id TEXT NOT NULL, code TEXT NOT NULL,
      expires_at INTEGER NOT NULL, assignment_id TEXT NOT NULL REFERENCES operation_station_assignments(id),
      station_revision TEXT NOT NULL, snapshot TEXT NOT NULL, PRIMARY KEY(user_id,lesson_id),
      FOREIGN KEY(user_id,lesson_id) REFERENCES challenges(user_id,lesson_id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS operation_station_attempts (
      submission_id TEXT PRIMARY KEY REFERENCES submissions(id),
      assignment_id TEXT NOT NULL REFERENCES operation_station_assignments(id),
      station_id TEXT NOT NULL REFERENCES operation_stations(id), station_revision TEXT NOT NULL,
      lesson_id TEXT NOT NULL, expires_at TEXT NOT NULL, assigned_at TEXT NOT NULL, snapshot TEXT NOT NULL,
      receipt_verified INTEGER NOT NULL CHECK(receipt_verified IN (0,1)), receipt_evidence TEXT
    );
  `);
  atomic(db, () => {
    if (!all(db, 'PRAGMA table_info(operation_station_attempts)').some(row => row.name === 'receipt_evidence')) {
      db.exec('ALTER TABLE operation_station_attempts ADD COLUMN receipt_evidence TEXT');
    }
  });
}

function shapeStation(row) {
  return {
    id: row.id, lessonId: row.lesson_id, label: row.label, details: JSON.parse(row.details),
    active: Boolean(row.active), receiptRequired: Boolean(row.receipt_required), revision: row.revision,
    createdAt: row.created_at, updatedAt: row.updated_at
  };
}

const assignmentQuery = `
  SELECT a.*,u.name,u.student_id,s.label
  FROM operation_station_assignments a JOIN users u ON u.id=a.user_id
  JOIN operation_stations s ON s.id=a.station_id`;

function shapeAssignment(row, now) {
  const state = row.state === 'active' && row.expires_at <= now ? 'expired' : row.state;
  return {
    id: row.id, stationId: row.station_id, lessonId: row.lesson_id, userId: row.user_id,
    name: row.name, studentId: row.student_id, label: row.label, accountAlias: row.account_alias, state,
    assignedAt: row.assigned_at, expiresAt: iso(row.expires_at), endedAt: row.ended_at
  };
}

function policyFor(db, lessonId) {
  return { lessonId, required: Boolean(get(db, 'SELECT required FROM operation_station_policies WHERE lesson_id=?', lessonId)?.required) };
}

function inputKeys(ctx, input, keys) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !keys.includes(key))) {
    ctx.fail(400, '请仅填写表单列出的配置项。');
  }
}

function singleLine(ctx, value, maximum, name) {
  const result = text(value, maximum, name);
  if (/[\u0000-\u001f\u007f]/u.test(result)) ctx.fail(400, name + '须为单行文本。');
  return result;
}

function accountAlias(ctx, value) {
  const alias = singleLine(ctx, value, 64, '课程账号别名');
  if (!/^[a-z0-9_][a-z0-9_.-]*$/i.test(alias)) ctx.fail(400, '课程账号别名须由字母、数字、点、下划线或连字符组成。');
  return alias;
}

function approvedTarget(ctx, details, lessonId) {
  if (lessonId === 'ssh') {
    inputKeys(ctx, details, ['host', 'port', 'accountAlias', 'practicePath', 'hostFingerprint']);
    const host = singleLine(ctx, details.host, 253, '课程主机').toLowerCase();
    if (!isIP(host) && !host.split('.').every(label => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(label))) {
      ctx.fail(400, '课程主机须为单独的域名或 IP 地址。');
    }
    const suppliedPort = details.port ?? 22;
    const port = Number(suppliedPort);
    if (!['number', 'string'].includes(typeof suppliedPort) || !Number.isInteger(port) || port < 1 || port > 65535) {
      ctx.fail(400, 'SSH 端口须为 1 至 65535 的整数。');
    }
    const practicePath = singleLine(ctx, details.practicePath, 180, '练习文件相对路径');
    if (!practicePath.split('/').every(part => /^[a-z0-9][a-z0-9._-]*$/i.test(part))) {
      ctx.fail(400, '练习文件须使用个人目录内的普通相对路径。');
    }
    const hostFingerprint = singleLine(ctx, details.hostFingerprint, 50, '主机公钥指纹');
    if (!/^SHA256:[A-Za-z0-9+/]{43}$/.test(hostFingerprint)) ctx.fail(400, '请填写 OpenSSH 的 SHA256 主机公钥指纹。');
    return { host, port, accountAlias: accountAlias(ctx, details.accountAlias), practicePath, hostFingerprint };
  }
  inputKeys(ctx, details, ['profileName', 'targetUrl', 'expectedVisible']);
  const profileName = singleLine(ctx, details.profileName, 100, '课程网络配置名称');
  const input = singleLine(ctx, details.targetUrl, 512, '课程核验页');
  let target;
  try { target = new URL(input); } catch { ctx.fail(400, '请填写获授权的 HTTPS 核验页。'); }
  if (target.protocol !== 'https:' || target.username || target.password || /[?#\\]/u.test(input) || target.href.length > 512) {
    ctx.fail(400, '核验页须为 HTTPS 地址，省去账号、参数和链接片段。');
  }
  return { profileName, targetUrl: target.href, expectedVisible: singleLine(ctx, details.expectedVisible, 250, '页面公开提示') };
}

function saveStation(ctx, payload, operator) {
  inputKeys(ctx, payload, ['id', 'lessonId', 'label', 'active', 'receiptRequired', 'details']);
  const { db } = ctx;
  if (!lessons.includes(payload.lessonId)) ctx.fail(400, '请选择 SSH 或 VPN 关卡。');
  if (payload.id !== undefined && (typeof payload.id !== 'string' || !idPattern.test(payload.id))) ctx.fail(400, '工位编号无效。');
  if (['active', 'receiptRequired'].some(key => payload[key] !== undefined && typeof payload[key] !== 'boolean')) {
    ctx.fail(400, '请选择有效的启用及签名核验状态。');
  }
  const label = singleLine(ctx, payload.label, 100, '工位名称');
  const details = JSON.stringify(approvedTarget(ctx, payload.details, payload.lessonId));
  return atomic(db, () => {
    const prior = payload.id && get(db, 'SELECT * FROM operation_stations WHERE id=?', payload.id);
    if (payload.id && !prior) ctx.fail(404, '找不到课程工位。');
    if (prior && prior.lesson_id !== payload.lessonId) ctx.fail(409, '工位创建后按原关卡管理。');
    const active = Number(payload.active ?? (prior ? Boolean(prior.active) : true));
    const receipt = Number(payload.receiptRequired ?? Boolean(prior?.receipt_required));
    const id = prior?.id || randomUUID();
    const now = Date.now();
    if (prior && prior.label === label && prior.details === details && prior.active === active && prior.receipt_required === receipt) {
      return shapeStation(prior);
    }
    run(db, 'INSERT INTO operation_stations VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET label=excluded.label,details=excluded.details,revision=excluded.revision,active=excluded.active,receipt_required=excluded.receipt_required,updated_at=excluded.updated_at,updated_by=excluded.updated_by',
      id, payload.lessonId, label, details, randomUUID(), active, receipt, prior?.created_at || iso(now), iso(now), operator.id);
    if (!active) {
      run(db, "UPDATE operation_station_assignments SET state=CASE WHEN expires_at<=? THEN 'expired' ELSE 'inactive' END,ended_at=?,ended_by=? WHERE station_id=? AND state='active'",
        now, iso(now), operator.id, id);
    }
    return shapeStation(get(db, 'SELECT * FROM operation_stations WHERE id=?', id));
  });
}

function assignStation(ctx, payload, operator) {
  inputKeys(ctx, payload, ['stationId', 'userId', 'minutes', 'accountAlias']);
  const stationId = text(payload.stationId, 80, '课程工位');
  const userId = text(payload.userId, 80, '学生');
  const minutes = Number(payload.minutes ?? 60);
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 1440) ctx.fail(400, '分配时间须为 5 至 1440 分钟。');
  const { db } = ctx;
  return atomic(db, () => {
    const station = get(db, 'SELECT * FROM operation_stations WHERE id=?', stationId);
    if (!station?.active) ctx.fail(409, '请选择已启用的课程工位。');
    const student = get(db, "SELECT id FROM users WHERE id=? AND role='student' AND verified_at IS NOT NULL AND length(verified_at)>0", userId);
    if (!student) ctx.fail(404, '找不到该已核验学生。');
    let alias = null;
    if (payload.accountAlias !== undefined && payload.accountAlias !== '') {
      if (station.lesson_id !== 'ssh') ctx.fail(400, '账号别名仅可用于 SSH 工位。');
      alias = accountAlias(ctx, payload.accountAlias);
    }
    const now = Date.now();
    const id = randomUUID();
    run(db, "UPDATE operation_station_assignments SET state=CASE WHEN expires_at<=? THEN 'expired' ELSE 'replaced' END,ended_at=?,ended_by=? WHERE user_id=? AND lesson_id=? AND state='active'",
      now, iso(now), operator.id, userId, station.lesson_id);
    run(db, "INSERT INTO operation_station_assignments (id,station_id,lesson_id,user_id,account_alias,state,assigned_at,expires_at,assigned_by) VALUES(?,?,?,?,?,'active',?,?,?)",
      id, stationId, station.lesson_id, userId, alias, iso(now), now + minutes * 60_000, operator.id);
    return shapeAssignment(get(db, assignmentQuery + ' WHERE a.id=?', id), now);
  });
}

function revokeAssignment(ctx, id, operator) {
  const { db } = ctx;
  return atomic(db, () => {
    const prior = get(db, assignmentQuery + ' WHERE a.id=?', id);
    if (!prior) ctx.fail(404, '找不到该分配记录。');
    const now = Date.now();
    if (prior.state !== 'active' || prior.expires_at <= now) ctx.fail(409, '该分配已结束。');
    run(db, "UPDATE operation_station_assignments SET state='revoked',ended_at=?,ended_by=? WHERE id=?", iso(now), operator.id, id);
    return shapeAssignment(get(db, assignmentQuery + ' WHERE a.id=?', id), now);
  });
}

export async function handleOperationStations(ctx) {
  if (ctx.path !== route && !ctx.path.startsWith(route + '/')) return false;
  const operator = ctx.needAdmin();
  const { db, path, method } = ctx;
  if (path === route && method === 'GET') {
    const now = Date.now();
    ctx.json({
      stations: all(db, 'SELECT * FROM operation_stations ORDER BY lesson_id,label,id').map(row => ({
        ...shapeStation(row), signingConfigured: Boolean(ctx.operationReceiptKey?.(row.id))
      })),
      assignments: all(db, assignmentQuery + ' ORDER BY a.assigned_at DESC,a.rowid DESC').map(row => shapeAssignment(row, now)),
      students: all(db, "SELECT id,name,student_id AS studentId FROM users WHERE role='student' AND verified_at IS NOT NULL AND length(verified_at)>0 ORDER BY name,id"),
      policies: lessons.map(lessonId => policyFor(db, lessonId))
    });
    return true;
  }
  if (method !== 'POST') ctx.fail(405, '请求方法无效。');
  const payload = await ctx.body();
  if (path === route) ctx.json({ station: saveStation(ctx, payload, operator) }, payload?.id ? 200 : 201);
  else if (path === route + '/assignments') ctx.json({ assignment: assignStation(ctx, payload, operator) }, 201);
  else if (path === route + '/policies') {
    inputKeys(ctx, payload, ['lessonId', 'required']);
    if (!lessons.includes(payload.lessonId) || typeof payload.required !== 'boolean') ctx.fail(400, '请选择关卡和分配要求。');
    run(db, 'INSERT INTO operation_station_policies VALUES(?,?,?,?) ON CONFLICT(lesson_id) DO UPDATE SET required=excluded.required,updated_at=excluded.updated_at,updated_by=excluded.updated_by',
      payload.lessonId, Number(payload.required), iso(Date.now()), operator.id);
    ctx.json({ policy: policyFor(db, payload.lessonId) });
  } else {
    const [area, id, action, extra] = path.slice(route.length + 1).split('/');
    if (area !== 'assignments' || !idPattern.test(id || '') || action !== 'revoke' || extra !== undefined) ctx.fail(404, '找不到工位管理操作。');
    inputKeys(ctx, payload, []);
    ctx.json({ assignment: revokeAssignment(ctx, id, operator) });
  }
  return true;
}

function allocationFor(db, userId, lessonId) {
  const record = get(db, `SELECT a.id,a.station_id,a.account_alias,a.state,a.assigned_at,a.expires_at,s.label,s.details,s.revision,s.active,s.receipt_required
    FROM operation_station_assignments a JOIN operation_stations s ON s.id=a.station_id
    WHERE a.user_id=? AND a.lesson_id=? ORDER BY a.rowid DESC LIMIT 1`, userId, lessonId);
  if (!record) return { state: policyFor(db, lessonId).required ? 'assignment_required' : 'legacy', station: null, expiresAt: null };
  const state = shapeAssignment(record, Date.now()).state;
  if (state !== 'active' || !record.active) {
    return { state: 'assignment_required', station: null, expiresAt: null, inactiveReason: state === 'active' ? 'inactive' : state };
  }
  const details = JSON.parse(record.details);
  if (record.account_alias && lessonId === 'ssh') details.accountAlias = record.account_alias;
  delete details.expectedVisible;
  return {
    state: 'assigned', station: { lessonId, label: record.label, details, receiptRequired: Boolean(record.receipt_required) },
    expiresAt: iso(record.expires_at), record
  };
}

export function operationStationStatus(ctx, user, lessonId) {
  if (!lessons.includes(lessonId)) return null;
  const { state, station, expiresAt, inactiveReason, record } = allocationFor(ctx.db, user.id, lessonId);
  return { state, station, expiresAt, ...(inactiveReason ? { inactiveReason } : {}),
    ...(station?.receiptRequired ? { receiptReady: Boolean(ctx.operationReceiptKey?.(record.station_id)) } : {}) };
}

export function bindOperationChallenge(ctx, user, lessonId, code, expiresAtMs) {
  if (!lessons.includes(lessonId)) return null;
  const { db } = ctx;
  const { state, station, expiresAt, record } = allocationFor(db, user.id, lessonId);
  if (state === 'assignment_required') ctx.fail(409, '请联系课程管理员领取当前有效的练习工位分配。');
  if (!record) return { state, station, expiresAt, challengeExpiresAt: iso(expiresAtMs) };
  const expires = Math.min(expiresAtMs, record.expires_at);
  if (expires <= Date.now()) ctx.fail(409, '练习工位的分配已到期，请联系课程管理员。');
  const change = run(db, 'UPDATE challenges SET expires_at=? WHERE user_id=? AND lesson_id=? AND code=?', expires, user.id, lessonId, code);
  if (!change.changes) ctx.fail(409, '核验任务已变更，请重新领取。');
  const snapshot = { ...station, details: { ...JSON.parse(record.details), ...station.details }, assignedAt: record.assigned_at };
  run(db, 'INSERT OR REPLACE INTO operation_station_challenges VALUES(?,?,?,?,?,?,?)',
    user.id, lessonId, code, expires, record.id, record.revision, JSON.stringify(snapshot));
  return {
    state, station, expiresAt, challengeExpiresAt: iso(expires),
    proofContext: { stationId: record.station_id, stationRevision: record.revision, assignmentId: record.id, lessonId, userId: user.id, code, expiresAt: iso(expires) }
  };
}

export function prepareOperationSubmission(ctx, user, lessonId, challenge) {
  if (!lessons.includes(lessonId)) return null;
  const { db } = ctx;
  const binding = get(db, 'SELECT * FROM operation_station_challenges WHERE user_id=? AND lesson_id=?', user.id, lessonId);
  const { state, record } = allocationFor(db, user.id, lessonId);
  if (!binding && state === 'legacy') return null;
  if (!binding || state !== 'assigned' || binding.code !== challenge?.code || binding.expires_at !== challenge?.expires_at ||
      binding.expires_at <= Date.now() || binding.assignment_id !== record.id || binding.station_revision !== record.revision) {
    ctx.fail(409, '此工位分配或核验任务已变化，请重新领取。');
  }
  return {
    stationId: record.station_id, stationRevision: binding.station_revision, assignmentId: binding.assignment_id,
    lessonId, userId: user.id, code: binding.code, expiresAt: iso(binding.expires_at), station: JSON.parse(binding.snapshot)
  };
}

export function recordOperationSubmission(db, submissionId, snapshot) {
  if (!snapshot) return;
  const { station, receiptEvidence } = snapshot;
  const verified = snapshot.receiptVerified === true;
  const observedSha256 = receiptEvidence?.observedSha256;
  const issuedAt = receiptEvidence?.issuedAt;
  const hasEvidence = verified && typeof observedSha256 === 'string' && /^[a-f0-9]{64}$/i.test(observedSha256) &&
    (typeof issuedAt === 'number' || typeof issuedAt === 'string') && Number.isFinite(new Date(issuedAt).getTime());
  run(db, `INSERT INTO operation_station_attempts
    (submission_id,assignment_id,station_id,station_revision,lesson_id,expires_at,assigned_at,snapshot,receipt_verified,receipt_evidence)
    VALUES(?,?,?,?,?,?,?,?,?,?)`, submissionId,
    snapshot.assignmentId, snapshot.stationId, snapshot.stationRevision, snapshot.lessonId, snapshot.expiresAt,
    station.assignedAt, JSON.stringify(station), Number(verified),
    hasEvidence ? JSON.stringify({ observedSha256: observedSha256.toLowerCase(), issuedAt: iso(issuedAt) }) : null);
}

export function operationSubmissionSnapshots(db, ids, { privileged = false } = {}) {
  const query = db.prepare('SELECT * FROM operation_station_attempts WHERE submission_id=?');
  return Object.fromEntries(ids.flatMap(id => {
    const row = query.get(id);
    if (!row) return [];
    const station = JSON.parse(row.snapshot);
    const info = {
      lessonId: row.lesson_id, stationLabel: station.label, receiptRequired: station.receiptRequired,
      receiptVerified: Boolean(row.receipt_verified), expiresAt: row.expires_at, assignedAt: row.assigned_at
    };
    if (privileged) Object.assign(info, { stationId: row.station_id, stationRevision: row.station_revision,
      assignmentId: row.assignment_id, station, receiptEvidence: JSON.parse(row.receipt_evidence || 'null') });
    return [[id, info]];
  }));
}
