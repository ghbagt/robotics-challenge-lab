import { randomUUID } from 'node:crypto';
import { readAutoAttempts } from './auto-attempts.mjs';
import { chinaDay as beijingDay, chinaMidnight, dayMs } from './booking-hours.mjs';
import { fieldAttempts } from './field.mjs';
import { countForumExperiences, decideForumExperience, initForumExperiences, readForumExperiences } from './forum-experiences.mjs';
import { examAccountCounts } from './exams.mjs';
import { addNoticeVersion, initNoticeHistory, noticeRevisionPattern, readNoticeHistory } from './notice-history.mjs';
import { adminLabBookings } from './lab.mjs';
import { authoringCatalog, initLessonAuthoring, publicationSnapshot, saveLessonAuthoring } from './lesson-authoring.mjs';
import { initOperationStations, operationSubmissionSnapshots } from './operation-stations.mjs';
import { initRepairOperations, manageRepair, repairAdminRecords } from './repair-operations.mjs';
import { hardwareVideoLesson, readHardwareAttempts, requiredRouteLessons, requiresFieldBooking, routeHardwareProgress } from './learning-paths.mjs';
import { initTeamPrep, teamPendingVideoReviewSql } from './team-prep.mjs';
import { initReviewHistory, latestReviewId, meaningfulReviewNote, recordReviewDecision, reviewHistories, videoEvidenceAvailable } from './manual-reviews.mjs';
import { writeProgressReport } from './progress-report.mjs';
import { readTeachingProgress } from './teaching-progress.mjs';
import { readWalletReport } from './wallet-report.mjs';
import { initPlatformFeedback, openPlatformFeedback, readPlatformFeedback, replyToPlatformFeedback } from './platform-feedback.mjs';
import { circulatedCoins, exchangeCentsPerCoin, initLearningCoins, learningCoinExchangeQueue, registerCoinExchange, registrationCoins } from './learning-coins.mjs';

const defaults = {
  registration: registrationCoins,
  assisting: 5,
  maintenance: 5,
  cleaning: 3,
  mentoring: 5,
  buybackCents: exchangeCentsPerCoin,
  videoRetentionDays: null,
};
const rewards = { assisting: '助教助管', maintenance: '设备运维', cleaning: '实验室整理', mentoring: '培训与实训指导' };
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const iso = () => new Date().toISOString();
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const parse = value => JSON.parse(value);
const stringify = value => JSON.stringify(value);

export function initCommunity(db) {
  db.exec([
    'CREATE TABLE IF NOT EXISTS community_setting (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS community_entry (kind TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (kind, id))',
    'CREATE TABLE IF NOT EXISTS community_award_history (id TEXT PRIMARY KEY, award_id TEXT NOT NULL, actor_id TEXT NOT NULL REFERENCES users(id), action TEXT NOT NULL, snapshot TEXT NOT NULL, created_at TEXT NOT NULL)',
    'CREATE INDEX IF NOT EXISTS community_award_history_id ON community_award_history(award_id,created_at)',
    'CREATE TABLE IF NOT EXISTS community_teams (id TEXT PRIMARY KEY, track_id TEXT NOT NULL, owner_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, description TEXT NOT NULL, capacity INTEGER NOT NULL, status TEXT NOT NULL DEFAULT \'open\', created_at TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS community_members (team_id TEXT NOT NULL REFERENCES community_teams(id), user_id TEXT NOT NULL REFERENCES users(id), joined_at TEXT NOT NULL, PRIMARY KEY (team_id, user_id))',
    'CREATE INDEX IF NOT EXISTS community_members_user ON community_members(user_id,team_id)',
    'CREATE TABLE IF NOT EXISTS community_questions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), track_id TEXT, title TEXT NOT NULL, details TEXT NOT NULL, bounty INTEGER NOT NULL, share_email INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT \'open\', answer_id TEXT, effective INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS community_answers (id TEXT PRIMARY KEY, question_id TEXT NOT NULL REFERENCES community_questions(id), user_id TEXT NOT NULL REFERENCES users(id), details TEXT NOT NULL, share_email INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, free_admin_answer INTEGER NOT NULL DEFAULT 0 CHECK (free_admin_answer IN (0,1)))',
    'CREATE INDEX IF NOT EXISTS community_answers_question ON community_answers(question_id)',
    'CREATE TABLE IF NOT EXISTS community_review_operators (submission_id TEXT PRIMARY KEY REFERENCES submissions(id), user_id TEXT NOT NULL REFERENCES users(id), reviewed_at TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS community_ledger (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), delta INTEGER NOT NULL, label TEXT NOT NULL, reference TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL)',
    'CREATE INDEX IF NOT EXISTS community_ledger_user ON community_ledger(user_id)',
    'CREATE TABLE IF NOT EXISTS community_awards_requests (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), kind TEXT NOT NULL, details TEXT NOT NULL, amount INTEGER NOT NULL, cents_per_coin INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT \'pending\', decision TEXT, amount_paid_cents INTEGER, created_at TEXT NOT NULL, resolved_at TEXT, admin_id TEXT REFERENCES users(id))',
    'CREATE TABLE IF NOT EXISTS community_buyback_history (request_id TEXT NOT NULL REFERENCES community_awards_requests(id), actor_id TEXT NOT NULL REFERENCES users(id), from_state TEXT, to_state TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL)',
    'CREATE INDEX IF NOT EXISTS community_buyback_history_request ON community_buyback_history(request_id)',
    'CREATE TABLE IF NOT EXISTS community_feedback (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), category TEXT NOT NULL, details TEXT NOT NULL, state TEXT NOT NULL DEFAULT \'open\', response TEXT, created_at TEXT NOT NULL, resolved_at TEXT)',
    'CREATE TABLE IF NOT EXISTS community_schedules (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, track_id TEXT, duty TEXT NOT NULL, starts_at TEXT NOT NULL, ends_at TEXT NOT NULL, location TEXT NOT NULL, completed_at TEXT)',
  ].join(';\n'));
  initLearningCoins(db);
  initTeamPrep(db);
  initForumExperiences(db);
  initNoticeHistory(db);
  if (!db.prepare('PRAGMA table_info(community_questions)').all().some(column => column.name === 'assignee_email')) {
    db.exec('ALTER TABLE community_questions ADD COLUMN assignee_email TEXT');
  }
  atomic(db, () => {
    if (all(db, 'PRAGMA table_info(community_answers)').some(column => column.name === 'free_admin_answer')) return;
    db.exec('ALTER TABLE community_answers ADD COLUMN free_admin_answer INTEGER NOT NULL DEFAULT 0 CHECK (free_admin_answer IN (0,1))');
    db.exec("UPDATE community_answers SET free_admin_answer=1 WHERE user_id IN (SELECT id FROM users WHERE role='admin')");
  });
  if (!db.prepare('PRAGMA table_info(community_awards_requests)').all().some(column => column.name === 'funding_source')) {
    db.exec('ALTER TABLE community_awards_requests ADD COLUMN funding_source TEXT');
  }
  const requestColumns = new Set(all(db, 'PRAGMA table_info(community_awards_requests)').map(column => column.name));
  if (!requestColumns.has('processing_admin_id')) db.exec('ALTER TABLE community_awards_requests ADD COLUMN processing_admin_id TEXT REFERENCES users(id)');
  if (!requestColumns.has('processing_at')) db.exec('ALTER TABLE community_awards_requests ADD COLUMN processing_at TEXT');
  if (!requestColumns.has('offline_paid_on')) db.exec('ALTER TABLE community_awards_requests ADD COLUMN offline_paid_on TEXT');
  if (!requestColumns.has('offline_reference')) db.exec('ALTER TABLE community_awards_requests ADD COLUMN offline_reference TEXT');
  const scheduleColumns = new Set(all(db, 'PRAGMA table_info(community_schedules)').map(column => column.name));
  for (const [name, constraint] of Object.entries({
    mentor_id: 'TEXT', completed_by: 'TEXT REFERENCES users(id)', cancelled_at: 'TEXT',
    cancelled_by: 'TEXT REFERENCES users(id)', cancel_reason: 'TEXT', rewarded_by: 'TEXT REFERENCES users(id)',
  })) {
    if (!scheduleColumns.has(name)) db.exec('ALTER TABLE community_schedules ADD COLUMN ' + name + ' ' + constraint);
  }
  db.exec('CREATE INDEX IF NOT EXISTS community_schedules_active_email ON community_schedules(email,starts_at,ends_at) WHERE cancelled_at IS NULL');
  db.exec('CREATE INDEX IF NOT EXISTS community_schedules_active_mentor ON community_schedules(mentor_id,starts_at,ends_at) WHERE cancelled_at IS NULL');
  initReviewHistory(db);
  initLessonAuthoring(db);
  initOperationStations(db);
  initRepairOperations(db);
  initPlatformFeedback(db);
}

export function getCommunitySettings(db) {
  const prefs = { ...defaults };
  for (const row of all(db, 'SELECT key, value FROM community_setting')) {
    if (Object.hasOwn(defaults, row.key) && !['registration','buybackCents'].includes(row.key)) prefs[row.key] = parse(row.value);
  }
  return prefs;
}

const entries = (db, kind) => all(db, 'SELECT value FROM community_entry WHERE kind=? ORDER BY rowid', kind).map(row => parse(row.value));
function mergeById(base = [], custom) {
  const merged = new Map(base.map(item => [item.id, item]));
  for (const item of custom) merged.set(item.id, { ...merged.get(item.id), ...item });
  return [...merged.values()];
}

function competitionAwards(db, awards) {
  return mergeById(awards, entries(db, 'award')).sort((left, right) => Number(right.year) - Number(left.year));
}

function publicAwardAttribution(award) {
  const { photo, organizerScope, ...result } = award;
  if (award.organizerUrl && organizerScope) result.organizerScope = organizerScope;
  const scope = photo?.scope;
  const comparable = value => String(value || '').trim().replace(/\s+/g, ' ');
  if (scope && Number(award.year) === scope.year && comparable(award.competition) === comparable(scope.competition) &&
      comparable(award.team) === comparable(scope.team)) result.photo = photo;
  return result;
}

function noticePublicationTime(item) {
  for (const value of [item.publishedAt, item.date, item.createdAt]) {
    if (typeof value !== 'string') continue;
    const time = /^\d{4}-\d{2}-\d{2}$/.test(value) ? chinaMidnight(value) : Date.parse(value);
    if (Number.isFinite(time)) return time;
  }
  return Number.MIN_SAFE_INTEGER;
}

function orderedNotices(db, base = []) {
  const recorded = entries(db, 'notice');
  const existing = new Set(base.map(item => item.id));
  const insertionOrder = new Map(recorded.filter(item => !existing.has(item.id)).map((item, index) => [item.id, index + 1]));
  return mergeById(base, recorded).map(item => ({ item, time: noticePublicationTime(item) }))
    .sort((left, right) => right.time - left.time ||
      (insertionOrder.get(right.item.id) || 0) - (insertionOrder.get(left.item.id) || 0))
    .map(({ item }) => item);
}

export function mergeCatalog(db, catalog) {
  return {
    ...catalog,
    tracks: mergeById(catalog.tracks, entries(db, 'track')).filter(item => item.published !== false),
    lessons: mergeById(catalog.lessons, entries(db, 'lesson')),
    notices: orderedNotices(db, catalog.notices).filter(item => item.published !== false),
    awards: competitionAwards(db, catalog.awards).filter(item => item.published !== false).map(publicAwardAttribution),
    mentors: mergeById(catalog.mentors, entries(db, 'mentor')).filter(item => item.published !== false),
    devices: mergeById(catalog.devices, entries(db, 'device')),
  };
}

const balance = (db, id) => get(db, 'SELECT COALESCE(SUM(delta),0) AS balance FROM community_ledger WHERE user_id=?', id).balance;
function reservedBuyback(db, userId) {
  return get(db, "SELECT COALESCE(SUM(amount),0) AS amount FROM community_awards_requests WHERE user_id=? AND kind='redeem' AND state IN ('pending','processing')", userId).amount;
}
const availableBalance = (db, id) => Math.max(0, balance(db, id) - reservedBuyback(db, id));

function recordBuyback(db, requestId, actor, previous, next, note = null) {
  run(db, 'INSERT INTO community_buyback_history VALUES(?,?,?,?,?,?)', requestId, actor, previous, next, note, iso());
}

function ledger(db, userId, delta, label, reference) {
  return run(db, 'INSERT INTO community_ledger VALUES (?,?,?,?,?,?) ON CONFLICT(reference) DO NOTHING', randomUUID(), userId, delta, label, reference, iso());
}

export function grantRegistration(db, userId) {
  ledger(db, userId, registrationCoins, '注册赠送学习币', 'registration:' + userId);
}

function atomic(db, action) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = action();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function text(ctx, value, label, limit, required = true) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (result.length > limit || (required && !result)) ctx.fail(400, label + '应填写且最多 ' + limit + ' 个字符');
  return result;
}

function number(ctx, value, label, min, max) {
  const result = typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value)) ? Number(value) : NaN;
  if (!Number.isInteger(result) || result < min || result > max) ctx.fail(400, label + '须为 ' + min + ' 至 ' + max + ' 的整数');
  return result;
}

function identifier(ctx, value) {
  if (value === undefined || value === '') return randomUUID();
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(value)) ctx.fail(400, '编号仅可包含字母、数字、下划线和连字符');
  return value;
}

function track(catalog, id) {
  return catalog.tracks.find(item => item.id === id);
}

function requireTrack(ctx, id, optional = false) {
  if (optional && !id) return null;
  const result = track(ctx.catalog, id);
  if (!result) ctx.fail(400, '请选择已发布的赛道');
  return result;
}

function lookup(ctx, table, id) {
  const result = get(ctx.db, 'SELECT * FROM ' + table + ' WHERE id=?', id);
  if (!result) ctx.fail(404, '记录不存在');
  return result;
}

function saveEntry(db, kind, item) {
  run(db, 'INSERT INTO community_entry VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET value=excluded.value', kind, item.id, stringify(item));
}

const pointPolicy = db => ({ ...getCommunitySettings(db), rewardLabels: rewards });
const isVerified = user => Boolean(user?.verifiedAt || user?.verified_at || user?.role === 'admin');
const timestamp = (ctx, value, label) => {
  const date = new Date(typeof value === 'string' ? value : '');
  if (!Number.isFinite(date.getTime())) ctx.fail(400, '请选择' + label);
  return date.toISOString();
};

function communityState(ctx) {
  const { db, catalog, user } = ctx;
  const membersByTeam = groupRows(all(db, 'SELECT m.team_id,m.user_id,u.name FROM community_members m JOIN users u ON u.id=m.user_id ORDER BY m.joined_at'), 'team_id');
  const canSeeContact = isVerified(user);
  const activeContests = new Set(catalog.tracks.filter(item => item.teamEligible === true).map(item => item.id));
  const memberId = canSeeContact ? user.id : '';
  const teams = all(db, `SELECT t.*,u.name AS owner_name FROM community_teams t JOIN users u ON u.id=t.owner_id
    WHERE t.status='open' OR t.owner_id=? OR EXISTS(SELECT 1 FROM community_members m WHERE m.team_id=t.id AND m.user_id=?)
    ORDER BY t.created_at DESC`, memberId, memberId).flatMap(team => {
    const members = membersByTeam.get(team.id) || [];
    const ownerIsMe = team.owner_id === memberId;
    const joined = members.some(member => member.user_id === memberId);
    if (!activeContests.has(team.track_id) && !ownerIsMe && !joined) return [];
    return [{ id: team.id, trackId: team.track_id, title: team.title, description: team.description, capacity: team.capacity,
      status: team.status, owner: canSeeContact ? team.owner_name : '已核验参赛学生', ownerIsMe, joined,
      memberCount: members.length, members: canSeeContact ? members.map(member => member.name) : [] }];
  });
  return {
    teams,
    mentors: catalog.mentors.map(({ email, ...mentor }) => ({ ...mentor, ...(canSeeContact && email ? { email } : {}) })),
    schedules: all(db, 'SELECT id,name,track_id AS trackId,duty,starts_at AS startsAt,ends_at AS endsAt,location FROM community_schedules WHERE completed_at IS NULL AND cancelled_at IS NULL AND ends_at>? ORDER BY starts_at', iso()),
    questions: canSeeContact ? publicQuestions(ctx) : [],
    eligible: canSeeContact ? catalog.tracks.filter(item => activeContests.has(item.id) && ctx.trainingComplete(user.id, item.id)).map(item => item.id) : [],
    balance: canSeeContact ? availableBalance(db, user.id) : 0,
    feedback: canSeeContact ? readPlatformFeedback(db, user.id) : [],
    technicalContact: textForContact(ctx.settings.technicalContact),
  };
}

function textForContact(value) {
  return typeof value === 'string' && emailPattern.test(value) ? value : undefined;
}

function bountySettlement(question, accepted) {
  const amount = question.bounty;
  if (!amount) return { state: 'none', amount: 0 };
  if (question.held !== -amount) return { state: 'unverified', amount };
  if (question.status === 'open' && question.payee === null && question.refunded === null) return { state: 'held', amount };
  const freeAnswer = question.status === 'answered' && accepted?.free_admin_answer;
  if (question.payee === null && question.refunded === amount && question.refunder === question.user_id &&
      (question.status === 'closed' || freeAnswer)) {
    return { state: 'refunded', amount, reason: question.status === 'closed' ? 'closed' : 'free_admin', settledAt: question.refunded_at };
  }
  if (question.status === 'answered' && accepted && !accepted.free_admin_answer && question.refunded === null &&
      accepted.user_id === question.payee && question.paid === amount) {
    return { state: 'paid', amount, settledAt: question.paid_at };
  }
  return { state: 'unverified', amount };
}

function publicQuestions({ db, user }) {
  const questions = all(db, `SELECT q.*,u.name,held.delta AS held,paid.delta AS paid,paid.user_id AS payee,paid.created_at AS paid_at,
      refunded.delta AS refunded,refunded.user_id AS refunder,refunded.created_at AS refunded_at
    FROM community_questions q JOIN users u ON u.id=q.user_id
    LEFT JOIN community_ledger held ON held.reference='bounty-hold:' || q.id AND held.user_id=q.user_id
    LEFT JOIN community_ledger paid ON paid.reference='bounty-pay:' || q.id
    LEFT JOIN community_ledger refunded ON refunded.reference='bounty-refund:' || q.id
    ORDER BY q.created_at DESC`);
  const answers = groupRows(all(db, 'SELECT a.*,u.name,u.email FROM community_answers a JOIN users u ON u.id=a.user_id ORDER BY a.created_at'), 'question_id');
  const emails = new Map(all(db, 'SELECT id,email FROM users').map(item => [item.id, item.email]));
  return questions.map(question => {
    const rows = answers.get(question.id) || [];
    const accepted = rows.find(answer => answer.id === question.answer_id);
    return {
      id: question.id, trackId: question.track_id, title: question.title, details: question.details, author: question.name,
      ownerIsMe: question.user_id === user.id, restricted: Boolean(question.assignee_email),
      mayAnswer: question.user_id !== user.id && (!question.assignee_email || question.assignee_email === user.email || user.role === 'admin'),
      assigneeEmail: question.user_id === user.id ? question.assignee_email : undefined, bounty: question.bounty, status: question.status,
      settlement: bountySettlement(question, accepted),
      effective: Boolean(question.effective === 1 && question.status === 'answered' && accepted), createdAt: question.created_at,
      contact: accepted?.user_id === user.id && question.share_email ? emails.get(question.user_id) : undefined,
      answers: rows.map(answer => ({
        id: answer.id, details: answer.details, author: answer.name, staff: Boolean(answer.free_admin_answer),
        accepted: answer.id === question.answer_id, createdAt: answer.created_at,
        contact: answer.id === question.answer_id && question.user_id === user.id && answer.share_email ? answer.email : undefined,
      })),
    };
  });
}

async function postCommunity(ctx, parts) {
  const { db } = ctx;
  const user = ctx.needUser();
  if (!isVerified(user)) ctx.fail(403, '请先核验教育邮箱');
  const payload = await ctx.body();
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) ctx.fail(400, '请提交有效的表单');
  const [area, id, action] = parts;
  if (area === 'teams') {
    if (!id) {
      const competition = requireTrack(ctx, payload.trackId);
      if (competition.teamEligible !== true || !ctx.trainingComplete(user.id, competition.id)) ctx.fail(403, '请先通过该赛道规定关卡');
      const name = text(ctx, payload.title, '队伍名称', 60);
      const details = text(ctx, payload.description, '招募说明', 1200);
      const capacity = number(ctx, payload.capacity, '队伍人数', 2, 12);
      const teamId = randomUUID();
      atomic(db, () => {
        ensureAvailableForTeam(ctx, competition.id, user.id);
        run(db, 'INSERT INTO community_teams VALUES (?,?,?,?,?,?,?,?)', teamId, competition.id, user.id, name, details, capacity, 'open', iso());
        run(db, 'INSERT INTO community_members VALUES (?,?,?)', teamId, user.id, iso());
      });
      return ctx.json({ id: teamId }, 201);
    }
    if (!['join', 'leave', 'close', 'reopen', 'disband'].includes(action)) return false;
    atomic(db, () => {
      const team = lookup(ctx, 'community_teams', id);
      if (action === 'join') {
        if (team.status !== 'open') ctx.fail(409, '该队伍已停止招募');
        if (get(db, 'SELECT 1 FROM community_members WHERE team_id=? AND user_id=?', team.id, user.id)) return;
        if (track(ctx.catalog, team.track_id)?.teamEligible !== true || !ctx.trainingComplete(user.id, team.track_id)) ctx.fail(403, '请先通过该赛道规定关卡');
        ensureAvailableForTeam(ctx, team.track_id, user.id);
        if (get(db, 'SELECT COUNT(*) AS count FROM community_members WHERE team_id=?', team.id).count >= team.capacity) ctx.fail(409, '队伍人数已满');
        run(db, 'INSERT INTO community_members VALUES (?,?,?)', team.id, user.id, iso());
        return;
      }
      if (action === 'leave') {
        if (team.status === 'disbanded') ctx.fail(409, '该队伍已解散');
        if (team.owner_id === user.id) ctx.fail(409, '队长可通过解散队伍结束参赛成员资格');
        run(db, 'DELETE FROM community_members WHERE team_id=? AND user_id=?', team.id, user.id);
        return;
      }
      if (team.owner_id !== user.id) ctx.fail(403, '仅队长可管理队伍状态');
      if (action === 'disband') {
        run(db, "UPDATE community_teams SET status='disbanded' WHERE id=?", team.id);
        return;
      }
      if (team.status === 'disbanded') ctx.fail(409, '该队伍已解散');
      if (action === 'reopen' && (track(ctx.catalog, team.track_id)?.teamEligible !== true || !ctx.trainingComplete(user.id, team.track_id))) {
        ctx.fail(403, '请通过当前赛道规定关卡后再开放招募');
      }
      run(db, 'UPDATE community_teams SET status=? WHERE id=?', action === 'close' ? 'closed' : 'open', team.id);
    });
    return ctx.json({ ok: true });
  }
  if (area === 'questions') {
    if (!id) {
      const title = text(ctx, payload.title, '问题标题', 120);
      const details = text(ctx, payload.details, '问题描述', 6000);
      const bounty = number(ctx, payload.bounty ?? 0, '悬赏币', 0, 10000);
      const competition = requireTrack(ctx, payload.trackId, true);
      const assignee = payload.assigneeEmail ? requireEmail(ctx, payload.assigneeEmail) : null;
      if (assignee && (!assignee.endsWith('@whu.edu.cn') || assignee === user.email)) ctx.fail(400, '请指定其他同学的武大邮箱');
      const questionId = randomUUID();
      atomic(db, () => {
        if (availableBalance(db, user.id) < bounty) ctx.fail(409, '通关币余额不足');
        run(db, 'INSERT INTO community_questions (id,user_id,track_id,title,details,bounty,share_email,created_at,assignee_email) VALUES (?,?,?,?,?,?,?,?,?)', questionId, user.id, competition?.id ?? null, title, details, bounty, Number(payload.shareEmail === true), iso(), assignee);
        if (bounty) ledger(db, user.id, -bounty, '论坛悬赏暂存', 'bounty-hold:' + questionId);
      });
      return ctx.json({ id: questionId }, 201);
    }
    const question = lookup(ctx, 'community_questions', id);
    if (question.status !== 'open') ctx.fail(409, '该问题已结束');
    if (action === 'answers') {
      if (question.assignee_email && question.assignee_email !== user.email && user.role !== 'admin') ctx.fail(403, '该问题仅向指定邮箱及管理员开放答复');
      if (question.user_id === user.id) ctx.fail(409, '可以关闭自己的问题，或采纳其他同学的回答');
      const answer = text(ctx, payload.details, '回答内容', 6000);
      atomic(db, () => {
        if (lookup(ctx, 'community_questions', question.id).status !== 'open') ctx.fail(409, '该问题已结束');
        run(db, 'INSERT INTO community_answers (id,question_id,user_id,details,share_email,created_at,free_admin_answer) VALUES (?,?,?,?,?,?,?)',
          randomUUID(), question.id, user.id, answer, Number(payload.shareEmail === true), iso(), Number(user.role === 'admin'));
      });
      return ctx.json({ ok: true }, 201);
    }
    if (question.user_id !== user.id) ctx.fail(403, '仅提问者可采纳或关闭');
    if (action === 'accept') {
      const answer = get(db, 'SELECT id,user_id,free_admin_answer FROM community_answers WHERE id=? AND question_id=?', String(payload.answerId ?? ''), id);
      if (!answer) ctx.fail(404, '回答不存在');
      atomic(db, () => {
        const change = run(db, "UPDATE community_questions SET status='answered',answer_id=? WHERE id=? AND status='open'", answer.id, question.id);
        if (!change.changes) ctx.fail(409, '该问题已结束');
        if (question.bounty && answer.free_admin_answer) ledger(db, user.id, question.bounty, '采纳管理员答疑，悬赏退回', 'bounty-refund:' + question.id);
        else if (question.bounty) ledger(db, answer.user_id, question.bounty, '论坛回答获采纳', 'bounty-pay:' + question.id);
      });
      return ctx.json({ ok: true });
    }
    if (action === 'close') {
      atomic(db, () => {
        const change = run(db, "UPDATE community_questions SET status='closed' WHERE id=? AND status='open'", question.id);
        if (!change.changes) ctx.fail(409, '该问题已结束');
        if (question.bounty) ledger(db, user.id, question.bounty, '关闭问题，悬赏退回', 'bounty-refund:' + question.id);
      });
      return ctx.json({ ok: true });
    }
  }
  if (area === 'feedback' && !id) {
    return ctx.json(openPlatformFeedback(db, user, payload), 201);
  }
  return false;
}

function ensureAvailableForTeam(ctx, trackId, userId) {
  if (get(ctx.db, "SELECT 1 FROM community_members m JOIN community_teams t ON t.id=m.team_id WHERE t.track_id=? AND t.status IN ('open','closed') AND m.user_id=?", trackId, userId)) ctx.fail(409, '同一赛道已有进行中的队伍');
}

async function walletRoutes(ctx, suffix) {
  const user = ctx.needUser();
  if (!isVerified(user)) ctx.fail(403, '请先核验教育邮箱');
  const { db } = ctx;
  if (ctx.method === 'GET' && !suffix) {
    const ledgerBalance = balance(db, user.id);
    const reserved = reservedBuyback(db, user.id);
    const heldBounty = get(db, `SELECT COALESCE(SUM(-l.delta),0) AS amount FROM community_questions q
      JOIN community_ledger l ON l.reference='bounty-hold:' || q.id AND l.user_id=q.user_id
      WHERE q.user_id=? AND q.status='open' AND l.delta<0 AND NOT EXISTS (
        SELECT 1 FROM community_ledger settled WHERE settled.reference IN ('bounty-pay:' || q.id,'bounty-refund:' || q.id)
      )`, user.id).amount;
    const history = all(db, `SELECT h.request_id,h.from_state,h.to_state,h.note,h.created_at,u.name AS actor
      FROM community_buyback_history h
      JOIN community_awards_requests r ON r.id=h.request_id
      JOIN users u ON u.id=h.actor_id
      WHERE r.user_id=? ORDER BY h.rowid`, user.id);
    const ledgerEntries = all(db, `SELECT id,delta,label,created_at AS createdAt,
      SUM(delta) OVER (ORDER BY rowid ROWS UNBOUNDED PRECEDING) AS balanceAfter,
      CASE WHEN reference LIKE 'registration:%' THEN 'registration'
        WHEN reference LIKE 'bounty-%' THEN 'forum'
        WHEN reference LIKE 'request:%' AND delta<0 THEN 'buyback'
        WHEN reference LIKE 'request:%' OR reference LIKE 'schedule:%' THEN 'reward'
        ELSE 'other' END AS kind
      FROM community_ledger WHERE user_id=? ORDER BY rowid DESC`, user.id);
    return ctx.json({
      policy: pointPolicy(db), balance: Math.max(0, ledgerBalance - reserved), ledgerBalance, reserved, heldBounty, ledger: ledgerEntries,
      redeemable: Math.min(Math.max(0, ledgerBalance - reserved), circulatedCoins(db,user.id)),
      requests: all(db, 'SELECT * FROM community_awards_requests WHERE user_id=? ORDER BY created_at DESC,rowid DESC', user.id)
        .map(({ offline_reference, ...request }) => request),
      requestsHistory: Object.fromEntries([...groupRows(history, 'request_id')]
        .map(([id, entries]) => [id, entries.map(({ request_id, ...entry }) => entry)])),
    });
  }
  const withdrawal = /^requests\/([a-f0-9-]{36})\/withdraw$/i.exec(suffix);
  if (ctx.method === 'POST' && withdrawal) {
    await ctx.body();
    atomic(db, () => {
      const request = get(db, 'SELECT id,kind,state FROM community_awards_requests WHERE id=? AND user_id=?', withdrawal[1], user.id);
      if (!request) ctx.fail(404, '申请不存在');
      if (request.state === 'processing') ctx.fail(409, '组织者已接单，请联系接单人员处理');
      if (request.state !== 'pending') ctx.fail(409, '仅可撤回待处理的申请');
      run(db, "UPDATE community_awards_requests SET state='withdrawn',resolved_at=? WHERE id=?", iso(), request.id);
      if (request.kind === 'redeem') recordBuyback(db, request.id, user.id, 'pending', 'withdrawn');
    });
    return ctx.json({ ok: true });
  }
  if (ctx.method === 'POST' && suffix === 'requests') {
    const payload = await ctx.body();
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) ctx.fail(400, '请提交有效的表单');
    const kind = typeof payload.kind === 'string' ? payload.kind : '';
    if (kind !== 'redeem' && !Object.hasOwn(rewards, kind)) ctx.fail(400, '请选择可申请的事项');
    const details = text(ctx, payload.details, kind === 'redeem' ? '回购备注' : '服务说明', 1500, kind !== 'redeem');
    const id = randomUUID();
    atomic(db, () => {
      const policy = getCommunitySettings(db);
      const rate = kind === 'redeem' ? exchangeCentsPerCoin : 0;
      const amount = kind === 'redeem' ? number(ctx, payload.amount, '回购数量', 1, 10000) : policy[kind];
      if (!amount) ctx.fail(409, '该项奖励尚未启用');
      if (kind === 'redeem') {
        if (amount > Math.min(availableBalance(db, user.id), circulatedCoins(db,user.id))) {
          ctx.fail(409, '可兑换的已流通学习币不足。');
        }
      }
      run(db, 'INSERT INTO community_awards_requests (id,user_id,kind,details,amount,cents_per_coin,created_at) VALUES (?,?,?,?,?,?,?)', id, user.id, kind, details, amount, rate, iso());
      if (kind === 'redeem') {
        registerCoinExchange(db,id);
        recordBuyback(db, id, user.id, null, 'pending');
      }
    });
    return ctx.json({ id }, 201);
  }
  return false;
}


function groupRows(rows, property) {
  const groups = new Map();
  for (const row of rows) {
    const key = row[property];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
}

const average = (sum, count) => count ? Math.round(sum / count) : 0;
const dateRanges = [7, 14, 30];
const completedPractice = 'checkin_at IS NOT NULL AND checkout_at IS NOT NULL AND checkout_at>=checkin_at';

function practiceActivity(db) {
  const activity = new Map();
  const rows = db.prepare(`SELECT b.user_id,b.checkin_at,b.checkout_at,u.role FROM bookings b
    JOIN users u ON u.id=b.user_id WHERE ${completedPractice} ORDER BY b.user_id,b.checkin_at,b.checkout_at`).iterate();
  for (const row of rows) {
    const start = Date.parse(row.checkin_at);
    const end = Date.parse(row.checkout_at);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) continue;
    if (!activity.has(row.user_id)) activity.set(row.user_id, { role: row.role, count: 0, milliseconds: 0, intervals: [] });
    const entry = activity.get(row.user_id);
    const last = entry.intervals.at(-1);
    entry.count++;
    if (last && start <= last.end) {
      entry.milliseconds += Math.max(0, end - last.end);
      last.end = Math.max(last.end, end);
    } else {
      entry.intervals.push({ start, end });
      entry.milliseconds += end - start;
    }
  }
  return activity;
}

function routeAnalytics(db, { tracks, lessons }, students, progress, participating) {
  const lessonsById = new Map(lessons.map(lesson => [lesson.id, lesson]));
  const lessonUsage = new Map();
  const lessonsByRoute = new Map(tracks.map(track => [track.id, new Set([...requiredRouteLessons(track), ...(track.lessons || [])])]));
  for (const lessons of lessonsByRoute.values()) {
    for (const lessonId of lessons) lessonUsage.set(lessonId, (lessonUsage.get(lessonId) || 0) + 1);
  }
  const observed = groupRows(all(db, `SELECT user_id,track_id FROM learning_routes
    UNION SELECT m.user_id,t.track_id FROM community_members m JOIN community_teams t ON t.id=m.team_id
    UNION SELECT owner_id AS user_id,track_id FROM community_teams`), 'track_id');
  const hardware = groupRows(readHardwareAttempts(db), 'userId');
  const attributed = new Set();
  const rows = tracks.map(track => {
    const required = requiredRouteLessons(track);
    const exclusive = new Set([...lessonsByRoute.get(track.id)].filter(id => lessonUsage.get(id) === 1));
    const registered = new Set((observed.get(track.id) || []).map(row => row.user_id));
    const counts = [];
    for (const user of students) {
      const records = progress.get(user.id) || [];
      if (!registered.has(user.id) && !records.some(item => exclusive.has(item.lesson_id))) continue;
      attributed.add(user.id);
      const progressById = new Map(records.map(item => [item.lesson_id, item]));
      const scoped = routeHardwareProgress(track, lessonsById, hardware.get(user.id) || [], progressById);
      counts.push(required.filter(id => (scoped[id] ?? progressById.get(id))?.status === 'passed').length);
    }
    return {
      id: track.id, title: track.title, required: required.length, active: counts.length,
      complete: counts.filter(count => required.length > 0 && count === required.length).length,
      progress: average(counts.reduce((total, count) => total + count, 0) * 100, counts.length * required.length),
    };
  });
  return {
    tracks: rows.sort((left, right) => right.active - left.active || right.complete - left.complete),
    learnersWithoutRoute: [...participating].filter(id => !attributed.has(id)).length,
  };
}

function analyticsFor(ctx, users, progress, stats, activity) {
  const { db, catalog } = ctx;
  const range = Number(ctx.url?.searchParams.get('days'));
  const days = dateRanges.includes(range) ? range : 14;
  const end = Date.now();
  const chart = Array.from({ length: days }, (_, i) => ({
    day: beijingDay(end - (days - i - 1) * dayMs),
    verified: 0, assessments: 0, practice: 0, studySeconds: 0, practiceSeconds: 0,
  }));
  const byDate = new Map(chart.map(row => [row.day, row]));
  const firstMidnight = chinaMidnight(chart[0].day);
  const windowEnd = firstMidnight + days * dayMs;
  const startAt = new Date(firstMidnight).toISOString();
  const endAt = new Date(windowEnd).toISOString();
  for (const row of all(db, "SELECT verified_at FROM users WHERE role='student' AND verified_at>=? AND verified_at<?", startAt, endAt)) {
    const point = byDate.get(beijingDay(Date.parse(row.verified_at)));
    if (point) point.verified++;
  }
  for (const row of all(db, "SELECT s.created_at FROM submissions s JOIN users u ON u.id=s.user_id WHERE u.role='student' AND s.created_at>=? AND s.created_at<?", startAt, endAt)) {
    const point = byDate.get(beijingDay(Date.parse(row.created_at)));
    if (point) point.assessments++;
  }
  const todayStudy = new Map();
  if (get(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='learning_daily'")) {
    for (const row of all(db, "SELECT l.day,SUM(l.seconds) AS seconds FROM learning_daily l JOIN users u ON u.id=l.user_id WHERE u.role='student' AND l.day BETWEEN ? AND ? GROUP BY l.day", chart[0].day, chart.at(-1).day)) {
      todayStudy.set(row.day, row.seconds);
    }
  }
  for (const row of chart) row.studySeconds = todayStudy.get(row.day) || 0;
  for (const row of all(db, 'SELECT b.checkout_at FROM bookings b JOIN users u ON u.id=b.user_id WHERE u.role=? AND ' + completedPractice + ' AND b.checkout_at>=? AND b.checkout_at<?', 'student', startAt, endAt)) {
    const end = Date.parse(row.checkout_at);
    const point = Number.isFinite(end) ? byDate.get(beijingDay(end)) : null;
    if (point) point.practice++;
  }
  const practiceByDay = Array(days).fill(0);
  for (const entry of activity.values()) {
    if (entry.role !== 'student') continue;
    for (const interval of entry.intervals) {
      const end = Math.min(windowEnd, interval.end);
      let start = Math.max(firstMidnight, interval.start);
      while (start < end) {
        const index = Math.floor((start - firstMidnight) / dayMs);
        const next = Math.min(end, firstMidnight + (index + 1) * dayMs);
        practiceByDay[index] += next - start;
        start = next;
      }
    }
  }
  chart.forEach((point, index) => { point.practiceSeconds = Math.round(practiceByDay[index] / 1000); });

  const students = users.filter(user => user.role === 'student' && user.verified_at);
  const participating = new Set(students.filter(user => progress.has(user.id)).map(user => user.id));
  const passedAny = new Set(students.filter(user => progress.get(user.id)?.some(item => item.status === 'passed')).map(user => user.id));
  const practiced = all(db, 'SELECT DISTINCT user_id FROM bookings WHERE ' + completedPractice).filter(row => passedAny.has(row.user_id));
  const routes = routeAnalytics(db, catalog, students, progress, participating);
  const pending = [
    { id: 'reviews', label: '等待人工验收', count: stats.pendingManual, destination: 'reviews', filter: 'pending' },
    { id: 'team-prep', label: '队伍演练待审核', count: get(db, "SELECT COUNT(*) AS count FROM team_prep_records WHERE status='pending'").count, href: '#/team-prep' },
    { id: 'repairs', label: '设备报修', count: get(db, "SELECT COUNT(*) AS count FROM repairs WHERE status!='resolved'").count, destination: 'practice', focus: 'repairs' },
    { id: 'requests', label: '奖励与回购申请', count: get(db, "SELECT COUNT(*) AS count FROM community_awards_requests WHERE state IN ('pending','processing')").count, destination: 'points', focus: 'requests' },
    { id: 'feedback', label: '待回复的平台反馈', count: get(db, "SELECT COUNT(*) AS count FROM community_feedback WHERE state='open'").count,
      href: '#/admin?tab=points&focus=feedback&feedbackState=open' },
  ];
  return {
    days, chart, generatedAt: iso(), pending, ...routes,
    funnel: [
      { label: '完成身份核验', value: students.length },
      { label: '开始学习', value: participating.size },
      { label: '通过至少一关', value: passedAny.size },
      { label: '完成线下实训', value: practiced.length },
    ],
  };
}

function adminState(ctx, pane = ctx.url?.searchParams.get('section') || 'all') {
  const { db, catalog } = ctx;
  const include = (...sections) => pane === 'all' || sections.includes(pane);
  const preferences = { ...pointPolicy(db), videoRetentionDays: getCommunitySettings(db).videoRetentionDays ?? ctx.settings.videoRetentionDays ?? 30 };
  const view = { preferences };
  if (include('publish', 'people', 'practice', 'community')) view.tracks = mergeById(catalog.tracks, entries(db, 'track'));
  if (include('overview', 'people')) {
    const learners = get(db, "SELECT COUNT(DISTINCT p.user_id) AS count,COALESCE(SUM(p.seconds),0) AS seconds FROM progress p JOIN users u ON u.id=p.user_id WHERE u.role='student' AND p.seconds>0");
    const activity = practiceActivity(db);
    const practice = [...activity.values()].filter(entry => entry.role === 'student').reduce((sum, entry) => ({
      count: sum.count + entry.count, milliseconds: sum.milliseconds + entry.milliseconds,
    }), { count: 0, milliseconds: 0 });
    const users = all(db, 'SELECT id,name,email,student_id,college,verified_at,role FROM users ORDER BY created_at DESC');
    const progress = groupRows(all(db, 'SELECT user_id,lesson_id,status,seconds,updated_at FROM progress ORDER BY updated_at DESC'), 'user_id');
    const balances = new Map(all(db, 'SELECT user_id,COALESCE(SUM(delta),0) AS amount FROM community_ledger GROUP BY user_id').map(row => [row.user_id, row.amount]));
    const members = groupRows(all(db, 'SELECT team_id,user_id FROM community_members'), 'team_id');
    const stats = {
      studentCount: users.filter(user => user.role === 'student' && user.verified_at).length,
      learners: learners.count, studySeconds: learners.seconds,
      sessions: practice.count, practiceSeconds: Math.round(practice.milliseconds / 1000),
      pendingReviews: get(db, "SELECT COUNT(*) AS count FROM submissions WHERE status='pending' AND kind='video'").count,
      pendingManual: get(db, "SELECT COUNT(*) AS count FROM submissions WHERE status='pending' AND kind IN ('video','operation')").count,
      effectiveQuestions: countForumExperiences(db),
    };
    if (include('overview')) Object.assign(view, {
      stats, analytics: analyticsFor(ctx, users, progress, stats, activity), readiness: ctx.readOperationsReadiness?.()
    });
    if (include('people')) {
      const proof = groupRows(readHardwareAttempts(db), 'userId');
      const exams = examAccountCounts(db);
      const lessonsById = new Map(catalog.lessons.map(lesson => [lesson.id, lesson]));
      view.users = users.map(user => {
        const lessons = progress.get(user.id) || [];
        const progressById = new Map(lessons.map(item => [item.lesson_id, item]));
        const routeLessonProofs = Object.fromEntries(view.tracks.flatMap(track => {
          const states = routeHardwareProgress(track, lessonsById, proof.get(user.id) || [], progressById);
          return Object.keys(states).length ? [[track.id, states]] : [];
        }));
        const routeProofs = Object.fromEntries(Object.entries(routeLessonProofs).flatMap(([trackId, states]) => {
          const generic = states[hardwareVideoLesson];
          return generic?.status ? [[trackId, generic]] : [];
        }));
        const practiceRecord = activity.get(user.id);
        const practice = { count: practiceRecord?.count ?? 0, seconds: Math.round((practiceRecord?.milliseconds ?? 0) / 1000) };
        return { ...user, progress: lessons, routeProofs, routeLessonProofs, practice,
          exams: exams.get(user.id) ?? { submitted: 0, released: 0 }, balance: balances.get(user.id) || 0 };
      });
      view.teams = all(db, 'SELECT * FROM community_teams ORDER BY created_at DESC').map(team => ({
        ...team, memberIds: (members.get(team.id) || []).map(member => member.user_id)
      }));
    }
  }
  if (include('reviews')) {
    const manualOnly = pane === 'reviews' ? " WHERE s.kind IN ('video','operation')" : '';
    view.reviews = all(db, `SELECT s.*,u.name,u.student_id,h.name AS reviewer_name,
      (s.kind='video' AND s.status!='pending' AND s.archived=0 AND s.deleted_at IS NULL AND s.file_key IS NOT NULL
        AND ${teamPendingVideoReviewSql}) AS held_for_team_review
      FROM submissions s JOIN users u ON u.id=s.user_id LEFT JOIN community_review_operators r ON r.submission_id=s.id
      LEFT JOIN users h ON h.id=r.user_id${manualOnly} ORDER BY s.status='pending' DESC,s.created_at DESC`)
      .map(({ file_key, held_for_team_review, ...review }) => ({ ...review,
        hasVideo: review.kind === 'video' && videoEvidenceAvailable(ctx, file_key, review.deleted_at), heldForTeamReview: Boolean(held_for_team_review) }));
    const field = fieldAttempts(db, view.reviews.map(review => review.id));
    const connection = operationSubmissionSnapshots(db, view.reviews.filter(review => review.kind === 'operation').map(review => review.id), { privileged: true });
    const history = reviewHistories(db);
    const fieldLessons = new Set(catalog.lessons.filter(requiresFieldBooking).map(lesson => lesson.id));
    view.reviews = view.reviews.map(review => ({
      ...review, field: field[review.id] || null, operation: connection[review.id] || null, reviewHistory: history.get(review.id) || [],
      ...(review.kind === 'video' ? { fieldRequired: fieldLessons.has(review.lesson_id) } : {}),
      ...(review.kind === 'video' && review.deleted_at ? { retentionOutcome: ctx.videoRetentionOutcome?.(review.id)?.outcome ?? null } : {})
    }));
  }
  if (include('publish')) view.lessons = catalog.lessons;
  else if (pane === 'people') view.lessons = catalog.lessons.map(({ id, title, kind, fieldAssessment }) => ({ id, title, kind, fieldAssessment }));
  else if (pane === 'reviews') view.lessons = catalog.lessons.map(({ id, title, rubric, deliverable }) => ({ id, title, rubric, deliverable }));
  if (include('publish')) {
    view.trackModels = knownTrackModels(catalog, view.tracks);
    view.notices = orderedNotices(db, catalog.notices);
    view.noticeHistory = readNoticeHistory(db);
    view.awards = competitionAwards(db, catalog.awards);
    const changes = all(db, `SELECT h.award_id,h.action,h.created_at,u.name AS actor
      FROM community_award_history h JOIN users u ON u.id=h.actor_id
      WHERE h.rowid IN (SELECT MAX(rowid) FROM community_award_history GROUP BY award_id)`);
    view.awardChanges = Object.fromEntries(changes.map(({ award_id, ...change }) => [award_id, change]));
  }
  if (include('practice')) {
    view.devices = catalog.devices || [];
    view.bookings = adminLabBookings(db);
    view.repairs = repairAdminRecords(db, all(db, 'SELECT r.*,u.name FROM repairs r JOIN users u ON u.id=r.user_id ORDER BY r.created_at DESC,r.id'));
    view.loans = all(db, `SELECT l.*,u.name,returner.name AS return_actor FROM loans l JOIN users u ON u.id=l.user_id
      LEFT JOIN users returner ON returner.id=l.returned_by ORDER BY l.borrowed_at DESC`);
  }
  if (include('community')) {
    view.mentors = mergeById(catalog.mentors, entries(db, 'mentor'));
    view.schedules = all(db, `SELECT s.*, finisher.name AS completed_name, canceller.name AS cancelled_name,
      candidate.name AS reward_candidate,ledger.delta AS reward,ledger.created_at AS rewarded_at,
      recipient.name AS reward_recipient,rewarder.name AS rewarded_name
      FROM community_schedules s
      LEFT JOIN users finisher ON finisher.id=s.completed_by
      LEFT JOIN users canceller ON canceller.id=s.cancelled_by
      LEFT JOIN community_ledger ledger ON ledger.reference='schedule:' || s.id
      LEFT JOIN users candidate ON candidate.email=s.email AND candidate.verified_at IS NOT NULL
      LEFT JOIN users recipient ON recipient.id=ledger.user_id
      LEFT JOIN users rewarder ON rewarder.id=COALESCE(s.rewarded_by,s.completed_by) AND ledger.id IS NOT NULL
      ORDER BY s.starts_at DESC`);
    view.questions = readForumExperiences(db);
  }
  if (include('points')) {
    view.requests = all(db, `SELECT r.*,u.name,u.email,processor.name AS processing_name
      FROM community_awards_requests r JOIN users u ON u.id=r.user_id LEFT JOIN users processor ON processor.id=r.processing_admin_id
      ORDER BY r.state='processing' DESC,r.state='pending' DESC,r.created_at DESC`);
    const transitions = all(db, `SELECT h.request_id,h.from_state,h.to_state,h.note,h.created_at,u.name AS actor
      FROM community_buyback_history h JOIN users u ON u.id=h.actor_id ORDER BY h.rowid DESC`);
    view.buybackHistory = Object.fromEntries(groupRows(transitions, 'request_id'));
    view.feedback = readPlatformFeedback(db);
  }
  return view;
}

function reviewSubmission(ctx, id, payload, reviewer) {
  const { db } = ctx;
  let restoreArchive;
  const undoArchive = () => {
    if (!restoreArchive) return;
    try { restoreArchive(); }
    catch (error) { console.error('Cannot restore video archive after review rollback:', error.code); }
    finally { restoreArchive = undefined; }
  };
  try {
    atomic(db, () => {
      const selected = lookup(ctx, 'submissions', id);
      if (!['operation', 'video'].includes(selected.kind) || selected.deleted_at) ctx.fail(409, '该提交的原始凭证已不可用，审核记录已固定');
      if (payload.expectedReviewId !== undefined && payload.expectedReviewId !== latestReviewId(db, id)) {
        ctx.fail(409, '该提交已有新的审核记录，请刷新后重新核对');
      }
      const status = payload.status ?? selected.status;
      const feedback = payload.feedback === undefined ? selected.feedback : text(ctx, payload.feedback, '审核意见', 2000, false);
      const archived = payload.archived === undefined ? Number(Boolean(selected.archived)) : Number(payload.archived === true);
      if (!['passed', 'rejected'].includes(status)) ctx.fail(400, '请选择通过或退回');
      if (status === 'rejected' && ((payload.feedback === undefined && selected.status !== 'rejected') || !meaningfulReviewNote(feedback))) {
        ctx.fail(400, '请写明需要重测的项目及判断标准');
      }
      if (archived && (status !== 'passed' || selected.kind !== 'video')) ctx.fail(409, '仅通过审核且文件仍可用的视频可以归档');
      const hasVideo = selected.kind === 'video' && videoEvidenceAvailable(ctx, selected.file_key, selected.deleted_at);
      const needsOriginal = selected.kind === 'video' && (selected.status !== 'pending' || status !== 'rejected');
      const failMissing = () => ctx.fail(409, selected.status === 'pending' ? '视频原件不可用，请退回并写明重传要求' : '视频原件不可用，既有审核记录保留');
      if (needsOriginal && !hasVideo) failMissing();
      const lesson = ctx.catalog.lessons.find((item) => item.id === selected.lesson_id);
      const criteria = selected.rubric_snapshot ? parse(selected.rubric_snapshot) : Array.isArray(lesson?.rubric) ? lesson.rubric : [];
      const supplied = payload.checks ?? parse(selected.rubric_checks || '[]');
      if (!Array.isArray(supplied) || supplied.some(index => !Number.isInteger(index) || index < 0 || index >= criteria.length)) {
        ctx.fail(400, '审核项与当前验收标准不一致');
      }
      const checks = [...new Set(supplied)].sort((left, right) => left - right);
      if (status === 'passed' && checks.length !== criteria.length) ctx.fail(400, '请逐项确认已满足全部验收标准');
      const updated = iso();
      run(db, 'UPDATE submissions SET status=?,feedback=?,reviewed_at=?,archived=?,rubric_checks=?,rubric_snapshot=? WHERE id=?',
        status, feedback, updated, archived, stringify(checks), stringify(criteria), id);
      run(db, 'INSERT INTO community_review_operators (submission_id,user_id,reviewed_at) VALUES (?,?,?) ON CONFLICT(submission_id) DO UPDATE SET user_id=excluded.user_id,reviewed_at=excluded.reviewed_at', id, reviewer.id, updated);
      recordReviewDecision(db, selected, reviewer, { status, feedback, archived, reviewedAt: updated, rubric: criteria, checks });
      const hasPassed = get(db, 'SELECT 1 FROM submissions WHERE user_id=? AND lesson_id=? AND status=\'passed\'', selected.user_id, selected.lesson_id);
      const progress = get(db, 'SELECT status FROM progress WHERE user_id=? AND lesson_id=?', selected.user_id, selected.lesson_id);
      const next = hasPassed || (progress?.status === 'passed' && selected.status !== 'passed') ? 'passed' : status;
      run(db, 'INSERT INTO progress (user_id,lesson_id,status,seconds,updated_at) VALUES (?,?,?,0,?) ON CONFLICT(user_id,lesson_id) DO UPDATE SET status=excluded.status,updated_at=excluded.updated_at', selected.user_id, selected.lesson_id, next, updated);
      let videoKey = selected.file_key;
      if (hasVideo && archived !== Number(Boolean(selected.archived))) {
        try { videoKey = ctx.changeVideoArchive(selected.file_key, Boolean(archived)); }
        catch (error) {
          if (needsOriginal && !videoEvidenceAvailable(ctx, selected.file_key, selected.deleted_at)) failMissing();
          throw error;
        }
        restoreArchive = () => ctx.changeVideoArchive(videoKey, Boolean(selected.archived));
        try { run(db, 'UPDATE submissions SET file_key=? WHERE id=?', videoKey, id); }
        catch (error) { undoArchive(); throw error; }
      }
      if (needsOriginal && !videoEvidenceAvailable(ctx, videoKey, selected.deleted_at)) failMissing();
    });
  } catch (error) {
    undoArchive();
    throw error;
  }
}

function declaredModels(track) {
  if (Array.isArray(track.models)) return track.models;
  return typeof track.model === 'string' ? track.model.split(/[\/／]/).map(model => model.trim()).filter(Boolean) : [];
}

function knownTrackModels(catalog, tracks = catalog.tracks) {
  return [...new Set([
    ...tracks.flatMap(declaredModels), ...(catalog.devices || []).map(device => device.model),
  ].filter(model => typeof model === 'string' && model.trim()).map(model => model.trim()))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

function orderedTrackChoices(ctx, value, valid, invalidMessage) {
  if (!Array.isArray(value) || !value.every(item => valid.has(item))) ctx.fail(400, invalidMessage);
  return [...new Set(value)];
}

function trackRules(ctx, payload, existing) {
  const rulesUrl = text(ctx, payload.rulesUrl ?? existing?.rulesUrl, '赛规来源链接', 600, false);
  const rulesVersion = text(ctx, payload.rulesVersion ?? existing?.rulesVersion, '赛规版本', 120, false);
  const ruleScope = payload.ruleScope ?? existing?.ruleScope ?? '';
  if (!['', 'historical', 'current'].includes(ruleScope)) ctx.fail(400, '请选择赛规适用范围');
  const sourceChanged = rulesUrl !== (existing?.rulesUrl || '') || rulesVersion !== (existing?.rulesVersion || '') ||
    ruleScope !== (existing?.ruleScope || '');
  const rulesStatus = payload.rulesStatus ?? (sourceChanged ? 'unverified' : existing?.rulesStatus || 'unverified');
  if (!['unverified', 'confirmed'].includes(rulesStatus)) ctx.fail(400, '请选择赛规核验状态');
  if (rulesUrl) {
    let parsed;
    try { parsed = new URL(rulesUrl); } catch {}
    if (!/^https:\/\//i.test(rulesUrl) || !parsed || parsed.username || parsed.password) ctx.fail(400, '赛规来源须为不带登录凭据的 HTTPS 链接');
  }
  if (rulesStatus === 'confirmed' && (!rulesUrl || !rulesVersion)) ctx.fail(400, '核验赛规前须填写来源链接和版本');
  return { rulesUrl, rulesVersion, rulesStatus, ruleScope };
}

function saveTrack(ctx, payload) {
  const id = identifier(ctx, payload.id);
  const savedTracks = entries(ctx.db, 'track');
  const existing = track(ctx.catalog, id) || savedTracks.find(item => item.id === id);
  const knownLessons = new Set(ctx.catalog.lessons.map(item => item.id));
  const lessonIds = orderedTrackChoices(ctx, payload.lessons ?? existing?.lessons, knownLessons, '请至少选择一项已有培训关卡');
  if (!lessonIds.length) ctx.fail(400, '请至少选择一项已有培训关卡');
  const requiredLessons = orderedTrackChoices(ctx, payload.requiredLessons ?? existing?.requiredLessons ?? lessonIds, new Set(lessonIds), '必过关卡须来自赛道主线');
  if (!requiredLessons.length) ctx.fail(400, '请从赛道主线指定至少一项必过关卡');
  const prerequisites = orderedTrackChoices(ctx, payload.prerequisites ?? existing?.prerequisites ?? [], knownLessons, '前置关卡须来自已有培训关卡');
  const priorModels = existing ? declaredModels(existing) : [];
  const models = orderedTrackChoices(ctx, payload.models ?? priorModels, new Set(knownTrackModels(ctx.catalog,
    mergeById(ctx.catalog.tracks, savedTracks))), '请选择已登记的机器人机型');
  const containsHardware = [...lessonIds, ...prerequisites].includes(hardwareVideoLesson);
  const legacyUnscoped = existing && !priorModels.length && [...(existing.lessons || []), ...(existing.prerequisites || [])].includes(hardwareVideoLesson);
  if (containsHardware && !models.length && !legacyUnscoped) ctx.fail(400, '加入通用实机验收关卡前，请指定至少一种机器人机型');
  const item = {
    ...existing, id,
    title: text(ctx, payload.title ?? existing?.title, '赛项或赛道名称', 100),
    category: text(ctx, payload.category ?? existing?.category, '赛道分类', 50),
    description: text(ctx, payload.description ?? existing?.description, '赛项介绍', 3000),
    hardware: text(ctx, payload.hardware ?? existing?.hardware, '硬件说明', 140),
    software: text(ctx, payload.software ?? existing?.software, '控制方式', 80, false),
    requirement: text(ctx, payload.requirement ?? existing?.requirement ?? existing?.requirements, '验收要求', 3000, !existing),
    lessons: lessonIds, requiredLessons, prerequisites, models, model: models.join(' / '),
    published: payload.published ?? (existing ? existing.published !== false : false),
    teamEligible: payload.teamEligible ?? (existing?.teamEligible === true),
    ...trackRules(ctx, payload, existing),
  };
  if (typeof item.published !== 'boolean' || typeof item.teamEligible !== 'boolean') ctx.fail(400, '请明确发布和组队状态');
  saveEntry(ctx.db, 'track', item);
  return item;
}

function saveDevice(ctx, payload) {
  const id = identifier(ctx, text(ctx, payload.id, '设备编号', 80));
  const status = payload.status;
  if (!['pending', 'available', 'maintenance'].includes(status)) ctx.fail(400, '请选择设备状态');
  const competition = payload.track ? requireTrack(ctx, payload.track) : null;
  const item = { id, status,
    model: text(ctx, payload.model, '机器人型号', 100),
    category: text(ctx, payload.category, '设备分类', 80),
    location: text(ctx, payload.location, '存放地点', 120, status === 'available'),
    hardware: text(ctx, payload.hardware, '硬件驱动方式', 120, false),
    software: text(ctx, payload.software, '软件控制方式', 120, false),
    track: competition?.id ?? '',
  };
  saveEntry(ctx.db, 'device', item);
  return item;
}

function setRepairDeviceStatus(ctx, id, status) {
  const devices = ctx.readBookingDevices?.() ?? ctx.catalog.devices;
  const device = devices.find(item => item.id === id);
  if (!device || device.status === 'pending') ctx.fail(409, '请先在设备台账中登记实际设备');
  if (status === 'available' && !device.location?.trim()) ctx.fail(409, '恢复可预约前须登记设备存放地点');
  const stored = get(ctx.db, "SELECT value FROM community_entry WHERE kind='device' AND id=?", id);
  saveEntry(ctx.db, 'device', { ...(stored ? parse(stored.value) : {}), id, status });
  return ctx.readBookingDevices?.().find(item => item.id === id)?.status ?? status;
}

function saveNotice(ctx, payload, operator) {
  if (typeof payload?.published !== 'boolean') ctx.fail(400, '请选择通知发布状态');
  const id = identifier(ctx, payload.id);
  const title = text(ctx, payload.title, '通知标题', 100);
  const summary = text(ctx, payload.summary, '通知内容', 3000);
  const { published, expectedRevision } = payload;
  if (expectedRevision != null && (typeof expectedRevision !== 'string' || !noticeRevisionPattern.test(expectedRevision))) {
    ctx.fail(400, '通知版本无效，请刷新后重试');
  }
  let item;
  atomic(ctx.db, () => {
    const stored = get(ctx.db, "SELECT value FROM community_entry WHERE kind='notice' AND id=?", id);
    const previous = stored ? parse(stored.value) : ctx.catalog.notices?.find(item => item.id === id);
    const revision = previous?.revision ?? null;
    const type = (payload.type ?? previous?.type) === 'contest' ? 'contest' : 'notice';
    const url = awardLink(ctx, text(ctx, payload.url ?? previous?.url, '原公告链接', 500, false), '原公告链接');
    const sourceName = text(ctx, payload.sourceName ?? previous?.sourceName, '发布单位', 120, false);
    const sourceVersion = text(ctx, payload.sourceVersion ?? previous?.sourceVersion, '原公告版本', 100, false);
    const sourceDate = text(ctx, payload.sourceDate ?? previous?.sourceDate, '原公告日期', 10, false);
    if (sourceDate) {
      const day = chinaMidnight(sourceDate);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(sourceDate) || !Number.isFinite(day) || beijingDay(day) !== sourceDate) ctx.fail(400, '原公告日期无效');
    }
    const visible = previous && previous.published !== false;
    const fields = { title, summary, type, url, published, sourceName, sourceVersion, sourceDate };
    const same = previous && Object.entries(fields).every(([key, value]) => {
      if (key === 'summary') return (previous.summary || previous.description || previous.body || '') === value;
      if (key === 'published') return visible === value;
      return (previous[key] || '') === value;
    });
    if ((expectedRevision !== undefined && expectedRevision !== revision) || (expectedRevision === undefined && revision && !same)) {
      ctx.fail(409, '通知已有新版本，请刷新后核对内容和来源');
    }
    if (same) {
      item = previous;
      return;
    }
    const now = iso();
    const publishNow = published && !visible;
    item = { ...previous, ...fields, id, body: summary, description: summary, updatedAt: now, revision: randomUUID(),
      ...(!previous ? { createdAt: now } : {}),
      ...(publishNow ? { publishedAt: now, date: beijingDay(Date.parse(now)), correctedAt: null } : {}),
      ...(published && visible ? { correctedAt: now } : {}) };
    if (previous && !revision) addNoticeVersion(ctx.db, previous, 'previous', null, now);
    saveEntry(ctx.db, 'notice', item);
    const action = publishNow ? 'publish' : published ? 'correct' : visible ? 'withdraw' : 'draft';
    addNoticeVersion(ctx.db, item, action, operator, now);
  });
  return item;
}

function awardLink(ctx, value, label) {
  const entered = text(ctx, value, label, 600, false);
  if (!entered) return '';
  let parsed;
  try { parsed = new URL(entered); } catch {}
  if (parsed?.protocol !== 'https:' || parsed.username || parsed.password) ctx.fail(400, label + '须使用 HTTPS 且不能包含账号密码');
  return parsed.href;
}

function saveCompetitionAward(ctx, payload, administrator) {
  const db = ctx.db;
  const id = identifier(ctx, payload.id);
  const published = payload.published === true;
  const source = text(ctx, payload.source, '来源说明', 600, false);
  const sourceUrl = awardLink(ctx, payload.sourceUrl, '佐证链接');
  const organizerUrl = payload.organizerUrl === undefined ? undefined : awardLink(ctx, payload.organizerUrl, '组委会链接');
  const organizerScope = payload.organizerScope === undefined ? undefined : text(ctx, payload.organizerScope, '组委会公示可核对范围', 300, false);
  const organizerScopeFor = payload.organizerScopeFor === undefined ? undefined : awardLink(ctx, payload.organizerScopeFor, '范围对应公示链接');
  const trackId = text(ctx, payload.track, '关联赛道', 80, false);
  if (trackId && !mergeById(ctx.catalog.tracks, entries(db, 'track')).some(item => item.id === trackId)) {
    ctx.fail(400, '请选择有效的关联赛道');
  }
  const currentYear = new Date(Date.now() + 8 * 3600_000).getUTCFullYear();
  const award = {
    id, title: text(ctx, payload.title, '成果标题', 120), year: number(ctx, payload.year, '获奖年份', 1900, currentYear),
    competition: text(ctx, payload.competition, '赛事名称', 150, published),
    level: text(ctx, payload.level, '奖项等级', 100, published),
    team: text(ctx, payload.team, '获奖队伍', 180, published),
    work: text(ctx, payload.work, '代表作品', 2000, published),
    track: trackId, source, sourceUrl, published,
    ...(organizerUrl === undefined ? {} : { organizerUrl }),
    ...(organizerScope === undefined ? {} : { organizerScope })
  };
  let item;
  atomic(db, () => {
    const previous = competitionAwards(db, ctx.catalog.awards).find(record => record.id === id);
    if (payload.id && !previous) ctx.fail(404, '竞赛成果不存在');
    item = { ...previous, ...award };
    const organizerChanged = previous && organizerUrl !== undefined && (previous.organizerUrl || '') !== organizerUrl;
    if (organizerScopeFor !== undefined && (!organizerScope || organizerScopeFor !== item.organizerUrl)) {
      ctx.fail(400, '请核对范围所对应的组委会公示链接');
    }
    if (organizerChanged && organizerScope === undefined) item.organizerScope = '';
    if (organizerChanged && organizerScope && organizerScope === previous.organizerScope && organizerScopeFor !== organizerUrl) {
      ctx.fail(409, '公示链接已更换，请针对新链接重新填写可核对范围');
    }
    if (!item.organizerUrl) {
      if (organizerScope) ctx.fail(400, '填写公示核对范围时须提供组委会公示链接');
      item.organizerScope = '';
    }
    if (published && !item.source && !item.sourceUrl && !item.organizerUrl) ctx.fail(400, '发布成果时须填写公开来源说明或佐证链接');
    const wasPublished = Boolean(previous && previous.published !== false);
    const action = published ? (wasPublished ? 'updated' : 'published') : (wasPublished ? 'unpublished' : 'draft');
    saveEntry(db, 'award', item);
    run(db, 'INSERT INTO community_award_history VALUES(?,?,?,?,?,?)', randomUUID(), id, administrator.id, action, stringify(item), iso());
  });
  return item;
}

function saveMentor(ctx, payload) {
  const id = identifier(ctx, payload.id);
  const name = text(ctx, payload.name, '姓名', 60);
  const email = requireEmail(ctx, payload.email);
  const competition = requireTrack(ctx, payload.trackId, true);
  const achievement = text(ctx, payload.achievement, '获奖与可咨询方向', 400);
  const item = { id, name, email, trackId: competition?.id ?? null, track: competition?.id ?? null, achievement, description: achievement, published: payload.published === true };
  saveEntry(ctx.db, 'mentor', item);
  return item;
}

function requireEmail(ctx, value) {
  const email = text(ctx, value, '联系邮箱', 254).toLowerCase();
  if (!emailPattern.test(email)) ctx.fail(400, '请填写有效的联系邮箱');
  return email;
}

function saveSchedule(ctx, payload) {
  const { db } = ctx;
  const id = identifier(ctx, payload.id);
  const duty = text(ctx, payload.duty, '安排事项', 120);
  const location = text(ctx, payload.location, '地点或方式', 120);
  const starts = timestamp(ctx, payload.startsAt, '开始时间');
  const ends = timestamp(ctx, payload.endsAt, '结束时间');
  if (ends <= starts) ctx.fail(400, '结束时间须晚于开始时间');
  atomic(db, () => {
    const previous = payload.id ? lookup(ctx, 'community_schedules', id) : null;
    if (previous?.completed_at || previous?.cancelled_at) ctx.fail(409, '已完成或已取消的排班不能修改');
    const selection = payload.mentorId === undefined ? previous?.mentor_id : payload.mentorId;
    const mentorId = selection === undefined || selection === null || selection === '' ? null : identifier(ctx, selection);
    let mentor = null;
    if (mentorId) {
      if (mentorId === previous?.mentor_id) mentor = previous;
      else mentor = mergeById(ctx.catalog.mentors, entries(db, 'mentor')).find(item => item.id === mentorId && item.published !== false);
      if (!mentor) ctx.fail(400, '请选择开放咨询的指导人员');
    }
    const name = text(ctx, mentor?.name ?? payload.name, '指导人员', 60);
    const email = requireEmail(ctx, mentor?.email ?? payload.email);
    const trackId = payload.trackId ?? (previous ? previous.track_id : mentor?.trackId ?? mentor?.track);
    const competition = trackId === previous?.track_id ? trackId : requireTrack(ctx, trackId, true)?.id;
    if (get(db, `SELECT 1 FROM community_schedules WHERE id!=? AND (email=? OR mentor_id=?)
      AND cancelled_at IS NULL AND starts_at<? AND ends_at>?`, id, email, mentorId, ends, starts)) {
      ctx.fail(409, '该人员已有冲突排班');
    }
    run(db, `INSERT INTO community_schedules (id,mentor_id,name,email,track_id,duty,starts_at,ends_at,location)
      VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET mentor_id=excluded.mentor_id,name=excluded.name,email=excluded.email,
      track_id=excluded.track_id,duty=excluded.duty,starts_at=excluded.starts_at,ends_at=excluded.ends_at,location=excluded.location`,
    id, mentorId, name, email, competition ?? null, duty, starts, ends, location);
  });
  return { id };
}

function cancelSchedule(ctx, id, payload, administrator) {
  const { db } = ctx;
  const reason = text(ctx, payload.reason, '取消原因', 500);
  atomic(db, () => {
    const schedule = lookup(ctx, 'community_schedules', id);
    if (schedule.cancelled_at) return;
    if (schedule.completed_at) ctx.fail(409, '已完成的排班不能取消');
    run(db, 'UPDATE community_schedules SET cancelled_at=?,cancelled_by=?,cancel_reason=? WHERE id=?', iso(), administrator.id, reason, schedule.id);
  });
}

function issueScheduleReward(ctx, schedule, administrator, expectedReward) {
  const { db } = ctx;
  const reference = 'schedule:' + schedule.id;
  const existing = get(db, 'SELECT delta FROM community_ledger WHERE reference=?', reference);
  if (existing) return { reward: existing.delta, rewardAdded: false };
  const recipient = get(db, 'SELECT id FROM users WHERE email=? AND verified_at IS NOT NULL', schedule.email);
  if (!recipient) ctx.fail(409, '发币需要指导人员完成平台邮箱核验');
  const amount = getCommunitySettings(db).mentoring;
  if (!amount) ctx.fail(409, '培训指导奖励尚未启用');
  if (expectedReward !== undefined && number(ctx, expectedReward, '预计奖励', 1, 10000) !== amount) {
    ctx.fail(409, '培训指导奖励金额已更新，请刷新后重新确认');
  }
  ledger(db, recipient.id, amount, rewards.mentoring, reference);
  run(db, 'UPDATE community_schedules SET rewarded_by=? WHERE id=?', administrator.id, schedule.id);
  return { reward: amount, rewardAdded: true };
}

function finishSchedule(ctx, id, payload, administrator) {
  const { db } = ctx;
  return atomic(db, () => {
    const schedule = lookup(ctx, 'community_schedules', id);
    if (schedule.completed_at) return { ok: true };
    if (schedule.cancelled_at) ctx.fail(409, '已取消的排班不能登记完成');
    if (schedule.ends_at > iso()) ctx.fail(409, '请在排班结束后记录完成');
    const result = payload.reward === true ? issueScheduleReward(ctx, schedule, administrator, payload.expectedReward) : {};
    run(db, 'UPDATE community_schedules SET completed_at=?,completed_by=? WHERE id=?', iso(), administrator.id, schedule.id);
    return { ok: true, ...result };
  });
}

function rewardCompletedSchedule(ctx, id, payload, administrator) {
  const { db } = ctx;
  return atomic(db, () => {
    const schedule = lookup(ctx, 'community_schedules', id);
    if (schedule.cancelled_at || !schedule.completed_at) ctx.fail(409, '仅已完成的培训可以发放指导奖励');
    return { ok: true, ...issueScheduleReward(ctx, schedule, administrator, payload.expectedReward) };
  });
}

function requireBuybackProcessor(ctx, request, admin) {
  if (request.state !== 'processing') ctx.fail(409, request.state === 'pending' ? '请先接单并核对回购金额' : '该申请已处理');
  if (request.processing_admin_id !== admin.id) ctx.fail(403, '仅接单人员可登记实付或释放申请');
}

function updateBuybackClaim(ctx, id, operation, payload, admin) {
  const { db } = ctx;
  atomic(db, () => {
    const request = lookup(ctx, 'community_awards_requests', id);
    if (request.kind !== 'redeem') ctx.fail(400, '请选择回购申请');
    if (request.user_id === admin.id) ctx.fail(403, '请由另一位教师处理自己的申请。');
    if (operation === 'claim') {
      if (request.state === 'processing' && request.processing_admin_id === admin.id) return;
      if (request.state !== 'pending') ctx.fail(409, '该申请已接单或已结束');
      const rate = request.cents_per_coin || getCommunitySettings(db).buybackCents;
      if (!rate) ctx.fail(409, '请先设定回购单价');
      if (balance(db, request.user_id) < request.amount) ctx.fail(409, '学生余额不足，暂无法接单');
      run(db, "UPDATE community_awards_requests SET state='processing',cents_per_coin=?,processing_admin_id=?,processing_at=? WHERE id=?",
        rate, admin.id, iso(), id);
      recordBuyback(db, id, admin.id, 'pending', 'processing');
      return;
    }
    requireBuybackProcessor(ctx, request, admin);
    if (payload.unpaid !== true) ctx.fail(400, '请先确认尚未线下付款');
    const reason = text(ctx, payload.reason, '释放原因', 1000);
    run(db, "UPDATE community_awards_requests SET state='pending',processing_admin_id=NULL,processing_at=NULL WHERE id=?", id);
    recordBuyback(db, id, admin.id, 'processing', 'pending', reason);
  });
}

function paidCents(ctx, value) {
  const amount = typeof value === 'string' && /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!amount) ctx.fail(400, '请输入实付金额，最多保留两位小数');
  return Number(amount[1]) * 100 + Number((amount[2] || '').padEnd(2, '0'));
}

function offlinePaymentDate(ctx, value) {
  if (value === undefined || value === null || value === '') return null;
  const date = text(ctx, value, '线下付款日期', 10);
  const timestamp = chinaMidnight(date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(timestamp) || beijingDay(timestamp) !== date || date > beijingDay()) {
    ctx.fail(400, '请选择有效的线下付款日期，日期须为今天或更早');
  }
  return date;
}

function decideRequest(ctx, id, payload, admin) {
  const { db } = ctx;
  if (!['approved', 'rejected'].includes(payload.state)) ctx.fail(400, '请选择通过或退回');
  const decision = text(ctx, payload.decision, '处理说明', 1000, payload.state === 'rejected');
  const approved = payload.state === 'approved';
  atomic(db, () => {
    const request = lookup(ctx, 'community_awards_requests', id);
    if (request.kind === 'redeem' && request.user_id === admin.id) ctx.fail(403, '请由另一位教师处理自己的申请。');
    const buybackApproval = approved && request.kind === 'redeem';
    if (buybackApproval) requireBuybackProcessor(ctx, request, admin);
    else if (request.state !== 'pending') ctx.fail(409, request.state === 'processing' ? '请由接单人员释放后再处理' : '该申请已处理');
    let amountPaid = null;
    let fundingSource = null;
    let offlinePaidOn = null;
    let offlineReference = null;
    if (buybackApproval) {
      if (payload.paidOffline !== true) ctx.fail(400, '确认线下结算后才可扣除通关币');
      if (balance(db, request.user_id) < request.amount) ctx.fail(409, '学生可用余额不足，暂无法确认回购');
      fundingSource = payload.fundingSource;
      if (!['学院学生助管费', '公牛基金赞助'].includes(fundingSource)) ctx.fail(400, '请选择实际回购的经费来源');
      amountPaid = paidCents(ctx, payload.paidAmount);
      if (amountPaid !== request.amount * request.cents_per_coin) ctx.fail(400, '登记实付金额须与锁定回购金额相同');
      offlinePaidOn = offlinePaymentDate(ctx, payload.offlinePaidOn);
      if (payload.offlineReference != null && typeof payload.offlineReference !== 'string') ctx.fail(400, '付款凭证编号应为文字');
      offlineReference = text(ctx, payload.offlineReference, '付款凭证编号', 120, false) || null;
      ledger(db, request.user_id, -request.amount, '组织者回购', 'request:' + id);
    } else if (approved) {
      ledger(db, request.user_id, request.amount, rewards[request.kind], 'request:' + id);
    }
    run(db, `UPDATE community_awards_requests SET state=?,decision=?,amount_paid_cents=?,funding_source=?,offline_paid_on=?,
      offline_reference=?,resolved_at=?,admin_id=? WHERE id=?`, payload.state, decision, amountPaid, fundingSource, offlinePaidOn,
      offlineReference, iso(), admin.id, id);
    if (request.kind === 'redeem') recordBuyback(db, id, admin.id, request.state, payload.state, decision);
  });
}

async function adminRoutes(ctx, parts) {
  const [area, id, operation, revision] = parts;
  if (ctx.method === 'GET' && area === 'auto-attempts' && parts.length <= 2) {
    ctx.needTeacher();
    return readAutoAttempts(ctx, id);
  }
  if (ctx.method === 'GET' && area === 'teaching-progress' && parts.length === 1) return readTeachingProgress(ctx);
  const reviewOnly = (ctx.method === 'GET' && !area && ctx.url.searchParams.get('section') === 'reviews') ||
    (['GET', 'HEAD'].includes(ctx.method) && area === 'video' && id && !operation) ||
    (ctx.method === 'POST' && area === 'reviews' && id && !operation);
  const admin = reviewOnly ? ctx.needTeacher() : ctx.needAdmin();
  const { db } = ctx;
  if (['GET', 'HEAD'].includes(ctx.method) && area === 'progress-report' && parts.length === 1) {
    return writeProgressReport(ctx, adminState(ctx, 'people'));
  }
  if (['GET', 'HEAD'].includes(ctx.method) && area === 'wallet' && id === 'report' && parts.length === 2) return readWalletReport(ctx);
  if (['GET', 'HEAD'].includes(ctx.method) && area === 'videos' && id === 'retention' && parts.length === 2) {
    return ctx.json(ctx.readVideoRetention(getCommunitySettings(db).videoRetentionDays ?? ctx.settings.videoRetentionDays));
  }
  if (ctx.method === 'GET' && !area && ctx.url.searchParams.get('section') === 'lessons') return ctx.json(await authoringCatalog(ctx));
  if (ctx.method === 'GET' && area === 'lessons' && id && operation === 'versions' && revision && parts.length === 4) {
    return ctx.json(publicationSnapshot(ctx, id, revision));
  }
  if (ctx.method === 'GET' && !area) return ctx.json(adminState(ctx));
  if (['GET', 'HEAD'].includes(ctx.method) && area === 'video' && id) {
    return ctx.downloadVideo(id, ctx.url.searchParams.get('play') === '1');
  }
  if (ctx.method !== 'POST') return false;
  const payload = await ctx.body();
  if (area === 'wallet' && (!payload || typeof payload !== 'object' || Array.isArray(payload))) ctx.fail(400, '请提交有效的回购处理表单');
  if (area === 'reviews' && id) reviewSubmission(ctx, id, payload, admin);
  else if (area === 'settings' && !id) {
    const updates = Object.entries(payload).filter(([key]) => Object.hasOwn(defaults, key) && !['registration','buybackCents'].includes(key)).map(([key, value]) => [
      key, number(ctx, value, key === 'videoRetentionDays' ? '视频保留天数' : '策略数值', key === 'videoRetentionDays' ? 1 : 0, key === 'videoRetentionDays' ? 3650 : 10000),
    ]);
    atomic(db, () => {
      for (const [key, value] of updates) run(db, 'INSERT INTO community_setting VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, stringify(value));
    });
  } else if (area === 'tracks' && !id) return ctx.json(saveTrack(ctx, payload), 201);
  else if (area === 'lessons' && !id) return ctx.json(await saveLessonAuthoring(ctx, payload, admin), 201);
  else if (area === 'devices' && !id) return ctx.json(saveDevice(ctx, payload), 201);
  else if (area === 'notices' && !id) return ctx.json(saveNotice(ctx, payload, admin), 201);
  else if (area === 'awards' && !id) return ctx.json(saveCompetitionAward(ctx, payload, admin), payload.id ? 200 : 201);
  else if (area === 'mentors' && !id) return ctx.json(saveMentor(ctx, payload), 201);
  else if (area === 'schedules' && !id) return ctx.json(saveSchedule(ctx, payload), payload.id ? 200 : 201);
  else if (area === 'schedules' && id && operation === 'complete') return ctx.json(finishSchedule(ctx, id, payload, admin));
  else if (area === 'schedules' && id && operation === 'reward') return ctx.json(rewardCompletedSchedule(ctx, id, payload, admin));
  else if (area === 'schedules' && id && operation === 'cancel') cancelSchedule(ctx, id, payload, admin);
  else if (area === 'wallet' && id && !operation) decideRequest(ctx, id, payload, admin);
  else if (area === 'wallet' && id && ['claim', 'release'].includes(operation)) updateBuybackClaim(ctx, id, operation, payload, admin);
  else if (area === 'feedback' && id && !operation) return ctx.json(replyToPlatformFeedback(ctx, id, payload, admin));
  else if (area === 'forum' && id && parts.length === 2) {
    return ctx.json(decideForumExperience(db, id, payload, admin, ctx.fail));
  } else if (area === 'repairs' && id && !operation) {
    manageRepair(ctx, id, payload, admin, (deviceId, status) => setRepairDeviceStatus(ctx, deviceId, status));
  } else if (area === 'videos' && id === 'purge') {
    const result = await ctx.cleanupVideos(getCommunitySettings(db).videoRetentionDays ?? ctx.settings.videoRetentionDays, admin);
    return ctx.json({ ok: true, result });
  } else return false;
  return ctx.json({ ok: true });
}

export async function handleCommunity(ctx) {
  const [, api, area, ...parts] = ctx.path.split('/');
  if (api !== 'api') return false;
  if (area === 'community') {
    if (ctx.method === 'GET' && !parts.length) {
      ctx.json(communityState(ctx));
      return true;
    }
    if (ctx.method === 'POST') return (await postCommunity(ctx, parts)) !== false;
  }
  if (area === 'wallet') return (await walletRoutes(ctx, parts.join('/'))) !== false;
  if (area === 'learning-coins' && parts[0] === 'review') {
    const teacher = ctx.needTeacher();
    const [,id,action] = parts;
    if (ctx.method === 'GET' && parts.length === 1) {
      ctx.json({ requests:learningCoinExchangeQueue(ctx.db) });
      return true;
    }
    if (ctx.method !== 'POST' || !id || parts.length > 3) return false;
    const payload = await ctx.body();
    const item = get(ctx.db, "SELECT kind,user_id FROM community_awards_requests WHERE id=? AND kind='redeem'",id);
    if (!item) ctx.fail(404,'兑换申请不存在');
    if (item.user_id === teacher.id) ctx.fail(403,'请由另一位教师处理自己的申请。');
    if (['claim','release'].includes(action)) updateBuybackClaim(ctx,id,action,payload,teacher);
    else if (!action) decideRequest(ctx,id,payload,teacher);
    else return false;
    ctx.json({ok:true});
    return true;
  }
  if (area === 'admin') return (await adminRoutes(ctx, parts)) !== false;
  return false;
}

