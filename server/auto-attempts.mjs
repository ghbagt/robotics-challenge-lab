import { ruleSnapshotForAttempt } from './lesson-authoring.mjs';

const pageSize = 24;
const attemptFields = `s.id,s.lesson_id AS lessonId,u.name AS studentName,u.student_id AS studentId,
  s.status,s.feedback,s.created_at AS createdAt,s.grading_version AS gradingVersion,s.grade_execution AS execution,s.result_checks AS checks`;
const studentAttempts = "FROM submissions s JOIN users u ON u.id=s.user_id";
const automaticStudent = "s.kind='auto' AND u.role='student'";

function attemptSummary(item, titles) {
  return { ...item, lessonTitle: titles.get(item.lessonId) || item.lessonId,
    execution: JSON.parse(item.execution || 'null'), checks: JSON.parse(item.checks || '[]') };
}

export function readAutoAttempts(ctx, id) {
  const { db, catalog, fail, json, url } = ctx;
  const lessons = (catalog?.lessons || []).filter(lesson => lesson.kind === 'auto').map(({ id, title }) => ({ id, title }));
  const titles = new Map(lessons.map(({ id, title }) => [id, title]));
  if (id) {
    const original = db.prepare(`SELECT ${attemptFields},s.answer,s.rule_snapshot_sha AS ruleSha,r.snapshot AS savedRules
      ${studentAttempts}
      LEFT JOIN assessment_rule_snapshots r ON r.sha256=s.rule_snapshot_sha
      WHERE s.id=? AND ${automaticStudent}`).get(id);
    if (!original) return fail(404, '找不到该自动验收记录');
    const { answer, ruleSha, savedRules, ...item } = original;
    const ruleSnapshot = ruleSnapshotForAttempt(ctx, { lessonId: item.lessonId, version: item.gradingVersion, ruleSha, savedRules });
    return json({ item: attemptSummary(item, titles), answer, ruleSnapshot });
  }

  const lesson = url.searchParams.get('lessonId') || '';
  const status = url.searchParams.get('status') || '';
  const query = (url.searchParams.get('q') || '').trim();
  const requested = url.searchParams.get('page') || '1';
  if (lesson && !titles.has(lesson)) {
    const old = db.prepare("SELECT 1 FROM submissions WHERE kind='auto' AND lesson_id=? LIMIT 1").get(lesson);
    if (!old) return fail(400, '所选自动验收关卡不存在');
  }
  if (status && !['passed', 'rejected'].includes(status)) return fail(400, '请选择有效的验收结果');
  if (query.length > 80 || !/^[1-9]\d{0,8}$/.test(requested)) return fail(400, '搜索词或页码超出范围');

  const from = `${studentAttempts} WHERE ${automaticStudent}
    ${lesson ? 'AND s.lesson_id=?' : ''} ${status ? 'AND s.status=?' : ''}
    ${query ? 'AND (instr(lower(u.name), lower(?)) > 0 OR instr(lower(u.student_id), lower(?)) > 0)' : ''}`;
  const filters = [...(lesson ? [lesson] : []), ...(status ? [status] : []), ...(query ? [query, query] : [])];
  const { total } = db.prepare(`SELECT COUNT(*) AS total ${from}`).get(...filters);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Number(requested), pages);
  const items = db.prepare(`SELECT ${attemptFields}
    ${from} ORDER BY s.created_at DESC,s.rowid DESC LIMIT ? OFFSET ?`).all(...filters, pageSize, (page - 1) * pageSize);
  return json({ lessons, total, page, pages, items: items.map(item => attemptSummary(item, titles)) });
}
