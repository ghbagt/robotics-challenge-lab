import { randomUUID } from 'node:crypto';
import { checkPythonGrader } from './grade.mjs';

const processId = randomUUID();
let checking = false;

export function initGraderChecks(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS grader_self_checks (
    id INTEGER PRIMARY KEY, process_id TEXT NOT NULL, actor_id TEXT NOT NULL REFERENCES users(id),
    checked_at TEXT NOT NULL, result TEXT NOT NULL
  )`);
}

export function latestGraderCheck(db) {
  const row = db.prepare('SELECT process_id,checked_at,result FROM grader_self_checks ORDER BY id DESC LIMIT 1').get();
  return row ? { ...JSON.parse(row.result), checkedAt: row.checked_at, currentProcess: row.process_id === processId } : null;
}

export async function handleGraderSelfCheck(ctx) {
  if (ctx.path !== '/api/admin/grader/self-check' || ctx.method !== 'POST') return false;
  const operator = ctx.needAdmin();
  const payload = await ctx.body();
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || Object.keys(payload).length) {
    ctx.fail(400, '评测自检使用平台内置样例');
  }
  if (checking) ctx.fail(409, '已有评测自检正在运行');
  checking = true;
  try {
    const result = await checkPythonGrader();
    if (result.status === 'busy') ctx.fail(409, '评测正在处理学生提交，请稍后自检');
    const checkedAt = new Date().toISOString();
    ctx.db.prepare('INSERT INTO grader_self_checks(process_id,actor_id,checked_at,result) VALUES(?,?,?,?)')
      .run(processId, operator.id, checkedAt, JSON.stringify(result));
    ctx.json({ ...result, checkedAt, currentProcess: true });
    return true;
  } finally {
    checking = false;
  }
}
