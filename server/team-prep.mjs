import { randomUUID } from 'node:crypto';
import { text } from './http.mjs';
import { acceptsModel, requiredRouteLessons, routeForLesson, scopedHardwareModels } from './learning-paths.mjs';
import { meaningfulReviewNote } from './manual-reviews.mjs';
import { atomic } from './storage.mjs';
import { applyTeamTask, initTeamTasks, teamStageTasks, teamTaskBoard } from './team-tasks.mjs';

const stages = [
  { id: 'plan', title: '规则与任务分解', needsEvidence: false, prompt: '确定练习依据，把赛题拆成可单独验证的任务。',
    rubric: ['写明所依据的赛规版本或教学场景', '列出任务分工和当前能复现的测试条件', '为每项关键任务写清通过或停止判据'] },
  { id: 'baseline', title: '跑通最小方案', needsEvidence: true, prompt: '固定工程版本和一组输入，让队友能从干净环境独立复现。',
    rubric: ['入口、依赖、输入和预期输出可按记录复现', '轮到另一名队员时能按同一判据核对结果', '附件对应本赛道已经审核的关卡提交'] },
  { id: 'debug', title: '错误排查与复测', needsEvidence: true, prompt: '保留一次失败与修正后的对照，记录仍需解决的问题。',
    rubric: ['记录原始故障、触发条件和可读输出', '说明改变的变量及保持一致的对照条件', '复测结果能支持结论，未通过部分有补测要求'] },
  { id: 'rehearsal', title: '模拟赛与交接', needsEvidence: true, prompt: '按计划完整跑一次任务，记录计时、未通过项和队友接手所需材料。',
    rubric: ['记录了场地、机型或仿真环境与完整任务顺序', '记录了完成结果、计时、异常和停止或复位', '证据支持现场或仿真结论，队友能按版本复跑'] }
];
const stageIds = new Set(stages.map(stage => stage.id));
const taskActions = new Set(['task-create', 'task-edit', 'task-update']);
export const teamPendingVideoReviewSql = `EXISTS (
  SELECT 1 FROM team_prep_records r WHERE r.evidence_id=s.id AND r.status='pending'
)`;

export function initTeamPrep(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS team_prep_records (
      id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES community_teams(id), stage_id TEXT NOT NULL,
      author_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, version TEXT NOT NULL,
      conditions TEXT NOT NULL, result TEXT NOT NULL, evidence_id TEXT REFERENCES submissions(id),
      evidence_snapshot TEXT, rubric TEXT NOT NULL, rules TEXT NOT NULL, created_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending','approved','returned')), reviewer_id TEXT REFERENCES users(id),
      reviewed_at TEXT, feedback TEXT, checks TEXT, task_snapshot TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS team_prep_pending ON team_prep_records(team_id,stage_id) WHERE status='pending';
    CREATE INDEX IF NOT EXISTS team_prep_pending_evidence ON team_prep_records(evidence_id) WHERE status='pending';
    CREATE INDEX IF NOT EXISTS team_prep_by_team ON team_prep_records(team_id,created_at DESC);
    CREATE INDEX IF NOT EXISTS team_prep_by_stage ON team_prep_records(team_id,stage_id);
  `);
  atomic(db, () => {
    if (!db.prepare('PRAGMA table_info(team_prep_records)').all().some(column => column.name === 'task_snapshot')) {
      db.exec('ALTER TABLE team_prep_records ADD COLUMN task_snapshot TEXT');
    }
  });
  initTeamTasks(db);
}

function contestRules(track) {
  const version = track?.rulesVersion || '';
  const scope = track?.ruleScope || null;
  if (track?.rulesStatus === 'confirmed' && version) {
    try {
      const source = new URL(track.rulesUrl);
      if (source.protocol === 'https:' && !source.username && !source.password) return { status: 'confirmed', version, url: source.href, scope };
    } catch { /* A malformed historical link remains available to the course editor. */ }
  }
  return { status: 'unverified', version, url: null, scope };
}

function teamQuery(db, user, reviewer, teamId) {
  return db.prepare(`SELECT t.id,t.title,t.track_id,t.status,t.owner_id,
    (SELECT COUNT(*) FROM community_members m WHERE m.team_id=t.id) AS memberCount,
    EXISTS(SELECT 1 FROM community_members m WHERE m.user_id=?1 AND m.team_id=t.id) AS member,
    (SELECT COUNT(*) FROM team_prep_records r WHERE r.team_id=t.id AND r.status='pending') AS pendingCount,
    (SELECT COUNT(*) FROM team_prep_records r WHERE r.team_id=t.id AND r.status='approved' AND NOT EXISTS(
      SELECT 1 FROM team_prep_records later WHERE later.team_id=r.team_id AND later.stage_id=r.stage_id AND later.rowid>r.rowid
    )) AS approvedCount
    FROM community_teams t WHERE (?2=1 OR member=1) AND (?3 IS NULL OR t.id=?3)
    ORDER BY pendingCount DESC,t.created_at DESC,t.id`).all(user.id, Number(reviewer), teamId || null);
}

function teamView(team, track) {
  return { id: team.id, title: team.title, trackId: team.track_id, trackTitle: track?.title || team.track_id,
    status: team.status, memberCount: team.memberCount, pendingCount: team.pendingCount, approvedCount: team.approvedCount,
    stageCount: stages.length, rules: contestRules(track) };
}

const evidenceQuery = `SELECT s.id,s.user_id,s.lesson_id,s.kind,s.status,s.grading_version,s.created_at,
  CASE WHEN s.deleted_at IS NULL THEN s.file_key ELSE NULL END AS media_file,(s.answer IS NOT NULL) AS hasAnswer,
  f.model,f.asset_id,f.booking_id,f.package_sha
  FROM submissions s LEFT JOIN field_submissions f ON f.submission_id=s.id`;

function availableProof(ctx, row) {
  if (row?.status !== 'passed') return false;
  return row.kind === 'video' ? ctx.videoAvailable(row.media_file) : ['auto', 'operation'].includes(row.kind) && Boolean(row.hasAnswer);
}

function proofAllowed(ctx, track, row) {
  if (!availableProof(ctx, row) || !routeForLesson(ctx.catalog, track.id, row.lesson_id)) return false;
  const scoped = scopedHardwareModels(track, row.lesson_id);
  if (scoped.length) return acceptsModel(scoped, row.model);
  return !row.model || !track.models?.length || acceptsModel(track.models, row.model);
}

function proofView(row, ctx, user) {
  return {
    id: row.id, lessonId: row.lesson_id, lessonTitle: ctx.catalog.lessons.find(item => item.id === row.lesson_id)?.title || row.lesson_id,
    kind: row.kind, gradingVersion: row.grading_version, model: row.model, assetId: row.asset_id,
    bookingId: row.booking_id, packageSha256: row.package_sha, createdAt: row.created_at,
    level: row.model && row.package_sha ? 'physical' : row.kind === 'video' ? 'video' : 'course',
    hasFile: ctx.videoAvailable(row.media_file), hasAnswer: Boolean(row.hasAnswer), own: row.user_id === user.id
  };
}

function proofOptions(ctx, track, user) {
  const lessons = [...new Set([...requiredRouteLessons(track), ...(track.lessons || [])])];
  if (!lessons.length) return [];
  const slots = lessons.map(() => '?').join(',');
  return ctx.db.prepare(evidenceQuery + ` WHERE s.user_id=? AND s.status='passed' AND s.kind!='read'
    AND s.lesson_id IN (${slots}) ORDER BY s.created_at DESC,s.rowid DESC`)
    .all(user.id, ...lessons).filter(row => proofAllowed(ctx, track, row)).slice(0, 60).map(row => proofView(row, ctx, user));
}

function proofById(db, id) {
  return db.prepare(evidenceQuery + ' WHERE s.id=?').get(id);
}

function historyFor(ctx, team, user) {
  const rows = ctx.db.prepare(`SELECT r.*,a.name AS author,u.name AS reviewer,
    CASE WHEN s.deleted_at IS NULL THEN s.file_key ELSE NULL END AS media_file,(s.answer IS NOT NULL) AS answer_present,s.user_id AS evidence_owner
    FROM team_prep_records r JOIN users a ON a.id=r.author_id LEFT JOIN users u ON u.id=r.reviewer_id
    LEFT JOIN submissions s ON r.evidence_id=s.id WHERE r.team_id=? ORDER BY r.rowid DESC`).all(team.id);
  return rows.map(row => ({
    id: row.id, stageId: row.stage_id, status: row.status, title: row.title, version: row.version, conditions: row.conditions,
    result: row.result, createdAt: row.created_at, author: row.author, reviewedAt: row.reviewed_at, reviewer: row.reviewer,
    feedback: row.feedback, checks: JSON.parse(row.checks || '[]'), rubric: JSON.parse(row.rubric), rules: JSON.parse(row.rules),
    taskSnapshot: JSON.parse(row.task_snapshot || '[]'),
    evidence: row.evidence_snapshot ? { ...JSON.parse(row.evidence_snapshot), hasFile: ctx.videoAvailable(row.media_file),
      hasAnswer: Boolean(row.answer_present), own: row.evidence_owner === user.id } : null
  }));
}

function exportRows(ctx, team, track, user) {
  const summary = teamView(team, track);
  const { tasks } = teamTaskBoard(ctx, team, user);
  const records = historyFor(ctx, team, user);
  const stageNames = new Map(stages.map(stage => [stage.id, stage.title]));
  const taskStatus = { todo: '待开始', doing: '进行中', blocked: '受阻', done: '已完成', archived: '已归档' };
  const reviewStatus = { pending: '等待审核', approved: '已通过', returned: '需补测' };
  return [
    ['队伍', summary.title], ['赛道', summary.trackTitle], ['当前阶段通过', summary.approvedCount], ['等待审核', summary.pendingCount],
    ['赛规版本', summary.rules.version], ['赛规链接', summary.rules.url], [],
    ['分工任务', '阶段', '负责人', '截止日期（北京时间）', '状态', '完成判据', '最新进展', '关联演练', '关联审核状态'],
    ...tasks.map(task => [task.title, stageNames.get(task.stageId), task.assigneeName, task.dueOn, taskStatus[task.status],
      task.criteria, task.note, task.record?.title, reviewStatus[task.record?.status]]), [],
    ['演练记录', '阶段', '工程或规则版本', '提交人', '提交时间（UTC）', '状态', '条件', '结果', '复核人', '复核意见', '凭证关卡', '凭证版本', '设备编号', '实机 ZIP SHA-256'],
    ...records.map(record => [record.title, stageNames.get(record.stageId), record.version, record.author, record.createdAt,
      reviewStatus[record.status], record.conditions, record.result, record.reviewer, record.feedback,
      record.evidence?.lessonTitle, record.evidence?.gradingVersion, record.evidence?.assetId, record.evidence?.packageSha256]), [],
    ['演练提交时的任务', '对应演练', '演练版本', '负责人', '截止日期（北京时间）', '当时状态', '当时判据', '当时进展'],
    ...records.flatMap(record => record.taskSnapshot.map(task => [task.title, record.title, record.version, task.assigneeName,
      task.dueOn, taskStatus[task.status], task.criteria, task.note]))
  ];
}

function writeTeamReport(ctx, team, track, user) {
  const quote = value => {
    const text = String(value ?? '');
    const cell = /^[\s\uFEFF]*[=+\-@]/u.test(text) ? "'" + text : text;
    return '"' + cell.replaceAll('"', '""') + '"';
  };
  const payload = '\uFEFF' + exportRows(ctx, team, track, user).map(row => row.map(quote).join(',')).join('\r\n') + '\r\n';
  ctx.res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8', 'Content-Length': Buffer.byteLength(payload), 'Cache-Control': 'private, no-store',
    'Content-Disposition': 'attachment; filename="team-prep-' + team.id + '.csv"'
  });
  ctx.res.end(ctx.method === 'HEAD' ? undefined : payload);
}

function submitRecord(ctx, team, track, user, body) {
  const stage = stages.find(item => item.id === body.stageId);
  if (!stage) ctx.fail(400, '请选择团队备赛阶段');
  if (!team.member) ctx.fail(403, '只有本队队员可以提交演练记录');
  if (!track || team.status === 'disbanded') ctx.fail(409, '此队伍或赛道已归档');
  const title = text(body.title, 100, '演练名称');
  const version = text(body.version, 160, '工程或资料版本');
  const conditions = text(body.conditions, 3000, '测试条件');
  const result = text(body.result, 4000, '任务结果与遗留问题');
  const evidenceId = text(body.evidenceId, 96, '课程验收凭证', stage.needsEvidence);
  const id = randomUUID();
  ctx.transaction(() => {
    const current = teamQuery(ctx.db, user, false, team.id)[0];
    if (!current || current.status === 'disbanded') ctx.fail(409, '队伍或成员状态已变化，请刷新后重试');
    if (ctx.db.prepare("SELECT 1 FROM team_prep_records WHERE team_id=? AND stage_id=? AND status='pending'").get(team.id, stage.id)) {
      ctx.fail(409, '该阶段已有提交等待教师审核');
    }
    const proof = evidenceId ? proofById(ctx.db, evidenceId) : null;
    if (evidenceId && (proof?.user_id !== user.id || !proofAllowed(ctx, track, proof))) {
      ctx.fail(409, '请选择本人在本赛道通过验收且原件仍可用的课程提交');
    }
    const snapshot = proof ? proofView(proof, ctx, user) : null;
    ctx.db.prepare(`INSERT INTO team_prep_records (id,team_id,stage_id,author_id,title,version,conditions,result,
      evidence_id,evidence_snapshot,rubric,rules,created_at,task_snapshot,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending')`)
      .run(id, team.id, stage.id, user.id, title, version, conditions, result, proof?.id || null,
        snapshot ? JSON.stringify(snapshot) : null, JSON.stringify(stage.rubric), JSON.stringify(contestRules(track)), new Date().toISOString(),
        JSON.stringify(teamStageTasks(ctx.db, team.id, stage.id)));
  });
  ctx.json({ id, status: 'pending', message: '已提交队伍演练记录' }, 201);
}

function reviewRecord(ctx, team, teacher, body) {
  const id = text(body.recordId, 96, '演练记录编号');
  const { status } = body;
  if (!['approved', 'returned'].includes(status)) ctx.fail(400, '请选择通过或退回');
  const feedback = text(body.feedback, 2400, status === 'returned' ? '补测要求' : '审核意见', status === 'returned');
  if (status === 'returned' && !meaningfulReviewNote(feedback)) ctx.fail(400, '请写明需补测的任务、条件或原件');
  ctx.transaction(() => {
    const row = ctx.db.prepare('SELECT * FROM team_prep_records WHERE id=? AND team_id=?').get(id, team.id);
    if (!row) ctx.fail(404, '找不到该队伍演练记录');
    if (row.status !== 'pending') ctx.fail(409, '此演练已审核，请刷新后查看');
    const rubric = JSON.parse(row.rubric);
    const checks = body.checks ?? [];
    if (!Array.isArray(checks) || checks.some(i => !Number.isInteger(i) || i < 0 || i >= rubric.length)) {
      ctx.fail(400, '审核选项与提交时的量表不一致');
    }
    const selected = [...new Set(checks)].sort((a, b) => a - b);
    if (status === 'approved' && selected.length !== rubric.length) ctx.fail(400, '请逐项确认本阶段的所有验收标准');
    if (status === 'approved' && row.evidence_id && !availableProof(ctx, proofById(ctx.db, row.evidence_id))) {
      ctx.fail(409, '课程凭证已退回或原件不可用，请退回并要求补交');
    }
    ctx.db.prepare('UPDATE team_prep_records SET status=?,reviewer_id=?,reviewed_at=?,feedback=?,checks=? WHERE id=?')
      .run(status, teacher.id, new Date().toISOString(), feedback, JSON.stringify(selected), id);
  });
  ctx.json({ id, status, message: status === 'approved' ? '演练已通过' : '已登记补测要求' });
}

export async function handleTeamPrep(ctx) {
  const match = /^\/api\/team-prep(?:\/([a-z0-9-]{1,96})(?:\/(?:evidence\/([a-z0-9-]{1,96})|(export)))?)?$/i.exec(ctx.path);
  if (!match) return false;
  const user = ctx.needUser();
  const reviewer = ['teacher', 'admin'].includes(user.role);
  const [, selectedTeam, evidenceRecord, exportReport] = match;
  const findTrack = id => ctx.catalog.tracks.find(item => item.id === id);
  const teams = teamQuery(ctx.db, user, reviewer, selectedTeam);
  if (exportReport) {
    if (!['GET', 'HEAD'].includes(ctx.method)) ctx.fail(405, '请求方法无效');
    const team = teams[0];
    if (!team) ctx.fail(404, '找不到此队伍');
    writeTeamReport(ctx, team, findTrack(team.track_id), user);
  } else if (evidenceRecord && ctx.method === 'GET') {
    if (!teams.length) ctx.fail(404, '找不到此队伍');
    const original = ctx.db.prepare(`SELECT s.answer,s.grading_version AS gradingVersion FROM team_prep_records r
      JOIN submissions s ON s.id=r.evidence_id WHERE r.id=? AND r.team_id=? AND s.answer IS NOT NULL AND (?=1 OR s.user_id=?)`)
      .get(evidenceRecord, selectedTeam, Number(reviewer), user.id);
    if (!original) ctx.fail(404, '找不到此记录的提交内容');
    ctx.json(original);
  } else if (evidenceRecord) ctx.fail(405, '请求方法无效');
  else if (!selectedTeam && ctx.method === 'GET') ctx.json({ teams: teams.map(team => teamView(team, findTrack(team.track_id))), reviewer });
  else if (selectedTeam && ['GET', 'POST'].includes(ctx.method)) {
    const team = teams[0];
    if (!team) ctx.fail(404, '找不到此队伍');
    const track = findTrack(team.track_id);
    if (ctx.method === 'GET') {
      const canSubmit = Boolean(team.member && team.status !== 'disbanded' && track);
      const records = historyFor(ctx, team, user);
      const waiting = new Set(records.filter(item => item.status === 'pending').map(item => item.stageId));
      ctx.json({ team: teamView(team, track), reviewer, canSubmit,
        stages: stages.map(stage => ({ ...stage, canSubmit: canSubmit && !waiting.has(stage.id) })), records,
        ...teamTaskBoard(ctx, team, user),
        evidence: canSubmit ? proofOptions(ctx, track, user) : [] });
    } else {
      const body = await ctx.body();
      if (!body || typeof body !== 'object' || Array.isArray(body)) ctx.fail(400, '请提交有效的备赛操作');
      if (body.action === 'submit') submitRecord(ctx, team, track, user, body);
      else if (body.action === 'review') reviewRecord(ctx, team, ctx.needTeacher(), body);
      else if (taskActions.has(body.action)) applyTeamTask(ctx, team, user, body, stageIds);
      else ctx.fail(400, '未知的团队备赛操作');
    }
  } else ctx.fail(405, '请求方法无效');
  return true;
}
