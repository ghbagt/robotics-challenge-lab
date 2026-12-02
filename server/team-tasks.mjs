import { randomUUID } from 'node:crypto';
import { chinaDay, chinaMidnight } from './booking-hours.mjs';
import { text } from './http.mjs';
import { meaningfulReviewNote } from './manual-reviews.mjs';

const taskStatuses = ['todo', 'doing', 'blocked', 'done', 'archived'];

export function initTeamTasks(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS team_prep_tasks (
      id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES community_teams(id),
      stage_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, criteria TEXT NOT NULL,
      assignee_id TEXT REFERENCES users(id), due_on TEXT, status TEXT NOT NULL CHECK(status IN ('todo','doing','blocked','done','archived')),
      note TEXT NOT NULL, record_id TEXT REFERENCES team_prep_records(id), revision INTEGER NOT NULL CHECK(revision>0),
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS team_prep_tasks_team ON team_prep_tasks(team_id,created_at,id);
    CREATE TABLE IF NOT EXISTS team_prep_task_events (
      task_id TEXT NOT NULL REFERENCES team_prep_tasks(id), revision INTEGER NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('created','edited','updated')),
      actor_id TEXT NOT NULL REFERENCES users(id), actor_name TEXT NOT NULL, created_at TEXT NOT NULL,
      snapshot TEXT NOT NULL, PRIMARY KEY(task_id,revision)
    );
  `);
}

const taskViewQuery = `SELECT t.*,a.name AS assignee_name,
  EXISTS(SELECT 1 FROM community_members m WHERE m.team_id=t.team_id AND m.user_id=t.assignee_id) AS assignee_active,
  r.id AS linked_id,r.title AS linked_title,r.status AS linked_status,r.stage_id AS linked_stage_id,r.reviewed_at AS linked_reviewed_at
  FROM team_prep_tasks t LEFT JOIN users a ON a.id=t.assignee_id
  LEFT JOIN team_prep_records r ON r.id=t.record_id AND r.team_id=t.team_id AND r.stage_id=t.stage_id`;
const rosterQuery = `SELECT u.id,u.name FROM community_members m JOIN users u ON u.id=m.user_id
  WHERE m.team_id=? ORDER BY m.joined_at,u.name,u.id`;

function teamCanWork(ctx, team) {
  return team.status !== 'disbanded' && ctx.catalog.tracks.some(track => track.id === team.track_id);
}

function taskSnapshot(row) {
  const record = row.linked_id ? {
    id: row.linked_id, title: row.linked_title, status: row.linked_status,
    stageId: row.linked_stage_id, reviewedAt: row.linked_reviewed_at
  } : null;
  return {
    id: row.id, teamId: row.team_id, stageId: row.stage_id, title: row.title, description: row.description,
    criteria: row.criteria, assigneeId: row.assignee_id, assigneeName: row.assignee_name,
    assigneeActive: Boolean(row.assignee_active), dueOn: row.due_on, status: row.status, note: row.note,
    recordId: record?.id ?? null, record, revision: row.revision, createdAt: row.created_at, updatedAt: row.updated_at
  };
}

function eventShape(row) {
  const snapshot = JSON.parse(row.snapshot);
  return { action: row.action, actorName: row.actor_name, createdAt: row.created_at, revision: row.revision,
    status: snapshot.status, note: snapshot.note, snapshot };
}

function taskShape(row, user, canWork, canManage, history) {
  const canUpdate = canWork && (canManage || (row.status !== 'archived' && row.assignee_active && row.assignee_id === user.id));
  return { ...taskSnapshot(row), canUpdate: Boolean(canUpdate), history };
}

export function teamTaskBoard(ctx, team, user) {
  const { db } = ctx;
  const roster = db.prepare(rosterQuery).all(team.id);
  const member = roster.some(item => item.id === user.id);
  if (!member && !['teacher','admin'].includes(user.role)) ctx.fail(403, '仅本队成员和教师可以查看分工');
  const canWork = user.role === 'student' && member && teamCanWork(ctx, team);
  const canManageTasks = canWork && team.owner_id === user.id;
  const history = new Map();
  const events = db.prepare(`SELECT e.* FROM team_prep_task_events e JOIN team_prep_tasks t ON e.task_id=t.id
    WHERE t.team_id=? ORDER BY revision DESC`).iterate(team.id);
  for (const row of events) {
    if (!history.has(row.task_id)) history.set(row.task_id, []);
    history.get(row.task_id).push(eventShape(row));
  }
  const tasks = db.prepare(taskViewQuery + " WHERE t.team_id=? ORDER BY t.status='archived',t.created_at,t.id").all(team.id)
    .map(row => taskShape(row, user, canWork, canManageTasks, history.get(row.id) || []));
  return { roster, tasks, canManageTasks };
}

export function teamStageTasks(db, teamId, stageId) {
  return db.prepare(taskViewQuery + " WHERE t.team_id=? AND t.stage_id=? AND t.status!='archived' ORDER BY t.created_at,t.id")
    .all(teamId, stageId).map(row => ({
      id: row.id, title: row.title, assigneeName: row.assignee_name, status: row.status, note: row.note,
      recordId: row.linked_id, revision: row.revision, dueOn: row.due_on, criteria: row.criteria
    }));
}

function verifyRevision(ctx, task, value) {
  if (!Number.isSafeInteger(value) || value < 1) ctx.fail(400, '缺少有效的任务版本');
  if (value !== task.revision) ctx.fail(409, '任务已经更新，请刷新后重试');
}

function optionalField(value, limit, title, fallback = null) {
  if (value === undefined) return fallback;
  if (value === null || value === '') return null;
  return text(value, limit, title);
}

function planFields(ctx, team, body, validStages, previous) {
  const stageId = text(body.stageId, 96, '备赛阶段');
  if (!validStages.has(stageId)) ctx.fail(400, '请选择本队的备赛阶段');
  if (previous?.record_id && previous.stage_id !== stageId) ctx.fail(409, '更改阶段前请先取消关联的演练记录');
  const title = text(body.title, 100, '任务标题');
  const description = text(body.description, 3000, '任务说明');
  const criteria = text(body.criteria, 2000, '完成判据');
  const assigneeId = optionalField(body.assigneeId, 96, '任务负责人', previous?.assignee_id);
  if (assigneeId && !ctx.db.prepare("SELECT 1 FROM community_members WHERE team_id=? AND user_id=?").get(team.id, assigneeId)) {
    ctx.fail(409, '请选择当前队伍的成员');
  }
  const dueOn = optionalField(body.dueOn, 10, '截止日期', previous?.due_on);
  if (dueOn) {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dueOn) && chinaMidnight(dueOn);
    if (!Number.isFinite(date) || chinaDay(date) !== dueOn) ctx.fail(400, '截止日期须为有效的北京时间日期');
  }
  return [stageId, title, description, criteria, assigneeId ?? null, dueOn ?? null];
}

function updateFields(ctx, team, task, body) {
  const { status } = body;
  if (!taskStatuses.includes(status)) ctx.fail(400, '请选择有效的任务状态');
  const note = body.note === undefined ? task.note : text(body.note, 2400, '进展说明', false);
  const recordId = optionalField(body.recordId, 96, '演练记录', task.record_id);
  if (recordId && !ctx.db.prepare('SELECT 1 FROM team_prep_records WHERE id=? AND team_id=? AND stage_id=?').get(recordId, team.id, task.stage_id)) {
    ctx.fail(409, '仅可关联本队同阶段的演练记录');
  }
  if (status === 'done' && !recordId && !meaningfulReviewNote(note)) ctx.fail(400, '标记完成时，请关联演练记录或写明可核对的完成结果');
  return [status, note, recordId ?? null];
}

export function applyTeamTask(ctx, team, user, body, stageIds) {
  const { db, fail } = ctx;
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, '备赛任务内容须为 JSON 对象');
  const { action } = body;
  if (!['task-create','task-edit','task-update'].includes(action)) fail(400, '未知的队伍任务操作');
  if (user.role !== 'student') fail(403, '教师和管理员可查看队伍任务');
  const stages = new Set(stageIds);
  const taskId = action === 'task-create' ? randomUUID() : text(body.taskId, 96, '任务编号');
  const saved = ctx.transaction(() => {
    const now = new Date().toISOString();
    const activeTeam = db.prepare(`
      SELECT *,EXISTS(SELECT 1 FROM community_members m WHERE m.team_id=community_teams.id AND m.user_id=?) AS member
      FROM community_teams WHERE id=?
    `).get(user.id, team.id);
    if (!activeTeam || !activeTeam.member || !teamCanWork(ctx, activeTeam)) fail(409, '队伍或成员状态已变化，请刷新后重试');
    const owner = activeTeam.owner_id === user.id;
    let event;
    if (action === 'task-create') {
      if (!owner) fail(403, '仅队长可创建备赛任务');
      db.prepare(`
        INSERT INTO team_prep_tasks (id,team_id,stage_id,title,description,criteria,assignee_id,due_on,status,note,revision,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,'todo','',1,?,?)
      `).run(taskId, activeTeam.id, ...planFields(ctx, activeTeam, body, stages), now, now);
      event = 'created';
    } else {
      const current = db.prepare('SELECT * FROM team_prep_tasks WHERE id=? AND team_id=?').get(taskId, activeTeam.id);
      if (!current) fail(404, '找不到本队此项备赛任务');
      verifyRevision(ctx, current, body.revision);
      if (action === 'task-edit') {
        if (!owner) fail(403, '仅队长可修改任务分工');
        db.prepare(`UPDATE team_prep_tasks SET stage_id=?,title=?,description=?,criteria=?,assignee_id=?,due_on=?,
          revision=revision+1,updated_at=? WHERE id=?`).run(...planFields(ctx, activeTeam, body, stages, current), now, taskId);
        event = 'edited';
      } else {
        if (!owner && (current.assignee_id !== user.id || current.status === 'archived' || body.status === 'archived')) {
          fail(403, '仅本队当前负责人或队长可更新任务，归档由队长处理');
        }
        db.prepare(`UPDATE team_prep_tasks SET status=?,note=?,record_id=?,revision=revision+1,updated_at=? WHERE id=?`)
          .run(...updateFields(ctx, activeTeam, current, body), now, taskId);
        event = 'updated';
      }
    }
    const row = db.prepare(taskViewQuery + ' WHERE t.id=? AND t.team_id=?').get(taskId, activeTeam.id);
    db.prepare(`INSERT INTO team_prep_task_events (task_id,revision,action,actor_id,actor_name,created_at,snapshot)
      SELECT ?,?,?,u.id,u.name,?,? FROM users u WHERE u.id=?`)
      .run(taskId, row.revision, event, now, JSON.stringify(taskSnapshot(row)), user.id);
    const history = db.prepare('SELECT * FROM team_prep_task_events WHERE task_id=? ORDER BY revision DESC').all(taskId).map(eventShape);
    return taskShape(row, user, true, owner, history);
  });
  ctx.json({ task: saved }, action === 'task-create' ? 201 : 200);
}
