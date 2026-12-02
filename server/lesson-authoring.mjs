import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { assessmentRuleInputs, assessmentVersion, baseAssessmentVersion } from './grade.mjs';
import { devicePracticeTask, hasDevicePractice } from '../public/device-lesson-assessment.js';
import legacyAssessments from '../content/legacy-assessments.json' with { type: 'json' };
import { text } from './http.mjs';

const kinds = new Set(['read', 'auto', 'operation', 'video']);
const identifier = /^[a-z0-9][a-z0-9_-]{0,79}$/i;
export const protectedLessonImagePath = /^\/assets\/lessons\/[a-z0-9][a-z0-9._-]*\.(?:png|jpe?g|webp)$/i;
const fields = new Set([
  'kind', 'title', 'description', 'body', 'summary', 'deliverable', 'objectives', 'checklist', 'mistakes',
  'diagram', 'diagramTitle', 'diagramNodes', 'diagramCaption', 'steps', 'guideSteps', 'figures', 'sources', 'localMaterialIds',
  'rubric', 'manualPrompt', 'autoPrompt', 'prompt', 'choiceOptions', 'correctChoice', 'assessment', 'autoRulesJson'
]);
const iso = () => new Date().toISOString();
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const sha256 = value => createHash('sha256').update(value).digest('hex');
const revisionOf = lesson => lesson ? sha256(JSON.stringify(lesson)) : null;
const lines = value => String(value).split(/\r?\n/).map(line => line.trim()).filter(Boolean);

function portableJson(value, depth = 0) {
  if (depth > 20) return false;
  if (Array.isArray(value)) return value.every(item => portableJson(item, depth + 1));
  if (object(value)) return Object.values(value).every(item => portableJson(item, depth + 1));
  return typeof value !== 'number' || Number.isFinite(value);
}

export function initLessonAuthoring(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS lesson_drafts (
    lesson_id TEXT PRIMARY KEY, revision TEXT NOT NULL, base_revision TEXT, payload TEXT NOT NULL,
    editor_id TEXT NOT NULL REFERENCES users(id), updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS lesson_publications (
    lesson_id TEXT NOT NULL, revision TEXT NOT NULL, assessment_version TEXT NOT NULL, snapshot TEXT NOT NULL,
    editor_id TEXT REFERENCES users(id), published_at TEXT NOT NULL,
    PRIMARY KEY (lesson_id, revision)
  );
  CREATE INDEX IF NOT EXISTS lesson_publications_assessment ON lesson_publications(lesson_id,assessment_version);`);
}

const readDraft = row => ({ id: row.lesson_id, revision: row.revision, baseRevision: row.base_revision,
  updatedAt: row.updated_at, editor: row.editor, payload: JSON.parse(row.payload) });

export async function authoringCatalog(ctx) {
  const selected = ctx.url.searchParams.get('lessonId');
  const drafts = ctx.db.prepare(`SELECT d.*,u.name AS editor FROM lesson_drafts d
    JOIN users u ON u.id=d.editor_id ORDER BY updated_at DESC`).all().map(readDraft);
  const history = selected ? ctx.db.prepare(`SELECT p.revision,p.assessment_version AS assessmentVersion,
    p.published_at AS publishedAt,u.name AS editor FROM lesson_publications p LEFT JOIN users u ON u.id=p.editor_id
    WHERE p.lesson_id=? ORDER BY p.rowid DESC LIMIT 30`).all(selected) : [];
  const current = ctx.catalog.lessons.find(lesson => lesson.id === selected);
  const draft = drafts.find(item => item.id === selected);
  const linkIds = [...new Set([...(current?.localMaterialIds || []), ...(draft?.payload.localMaterialIds || [])])];
  const localMaterialLinks = linkIds.length ? await ctx.lessonMaterialLinks(linkIds) : [];
  return { lessons: ctx.catalog.lessons.map(lesson => ({ ...lesson,
    authoringRevision: revisionOf(lesson), assessmentVersion: assessmentVersion(lesson) })),
  tracks: ctx.catalog.tracks, figureAssets: ctx.figureAssets || [], drafts, history, localMaterialLinks };
}

export function publicationSnapshot(ctx, lessonId, revision) {
  if (!identifier.test(lessonId) || !/^[a-f0-9]{64}$/.test(revision)) ctx.fail(404, '找不到该教案版本');
  const data = ctx.db.prepare(`SELECT snapshot,assessment_version AS assessmentVersion,published_at AS publishedAt
    FROM lesson_publications WHERE lesson_id=? AND revision=?`).get(lessonId, revision);
  if (!data) ctx.fail(404, '找不到该教案版本');
  return { ...data, snapshot: JSON.parse(data.snapshot), revision };
}

export function captureAssessmentRules(lesson) {
  return JSON.stringify({ version: assessmentVersion(lesson), assessment: lesson.assessment, prompt: lesson.prompt,
    ...(lesson.devicePracticeVersion && hasDevicePractice(lesson.id) ?
      {devicePractice:{version:lesson.devicePracticeVersion, task:devicePracticeTask(lesson.id)}} : {}),
    ...assessmentRuleInputs(lesson) });
}

export function storeAssessmentRules(db, snapshot) {
  const digest = sha256(snapshot);
  db.prepare('INSERT OR IGNORE INTO assessment_rule_snapshots (sha256,snapshot) VALUES(?,?)').run(digest, snapshot);
  return digest;
}

export function ruleSnapshotForAttempt(ctx, { lessonId, version, ruleSha, savedRules }) {
  if (!version) return null;
  if (ruleSha) {
    if (typeof savedRules !== 'string' || sha256(savedRules) !== ruleSha) return null;
    const snapshot = JSON.parse(savedRules);
    return snapshot.version === version ? { ...snapshot, origin: 'attempt', sha256: ruleSha } : null;
  }
  const archived = ctx.db.prepare(`SELECT snapshot FROM lesson_publications
    WHERE lesson_id=? AND assessment_version=? ORDER BY rowid DESC LIMIT 1`).get(lessonId, version);
  const lesson = archived ? JSON.parse(archived.snapshot) : ctx.findLiveLesson?.(lessonId);
  const originalTheoryVersion = (lesson?.devicePracticeVersion || lesson?.competitionPracticeVersion) && baseAssessmentVersion(lesson);
  if (!lesson || (!archived && assessmentVersion(lesson) !== version && originalTheoryVersion !== version)) {
    const versions = Object.hasOwn(legacyAssessments, lessonId) ? legacyAssessments[lessonId] : null;
    return versions && Object.hasOwn(versions, version) ? { ...versions[version], version, origin: 'archive' } : null;
  }
  return { version, origin: archived ? 'archive' : 'current', assessment: lesson.assessment, prompt: lesson.prompt,
    ...(lesson.assessment?.type === 'robot_route' ? { simulation: lesson.simulation } : {}) };
}

function normalSteps(value, fail, nodes = false) {
  const label = nodes ? '原理图节点' : '操作步骤';
  if (!Array.isArray(value) || value.length > 12 || value.some(row => !object(row))) fail(400, label + '最多 12 项');
  return value.map(row => ({ title: text(row.title, 100, label + '标题'),
    ...(nodes ? { detail: text(row.detail, 450, '节点说明') }
      : { action: text(row.action, 450, '操作说明'), expected: text(row.expected, 450, '预期结果') }) }));
}

function legacySteps(value, fail, nodes = false) {
  const keys = nodes ? ['title', 'detail'] : ['title', 'action', 'expected'];
  return normalSteps(lines(text(value, 8500, nodes ? '原理图节点' : '操作步骤', false)).map(line => {
    const parts = line.split(/[｜|]/);
    if (parts.length !== keys.length) fail(400, '请按提示用「｜」分隔每一列');
    return Object.fromEntries(keys.map((name, index) => [name, parts[index]]));
  }), fail, nodes);
}

function imageSource(ctx, value, required = false) {
  const src = text(value, 240, '配图文件', required);
  if (src && (!protectedLessonImagePath.test(src) || !ctx.figureAssets?.some(asset => asset.src === src))) {
    ctx.fail(400, '请选择课程图源列表中的已部署图片');
  }
  return src;
}

function normalDiagram(ctx, input, existing) {
  if (input === null) return null;
  if (!object(input)) ctx.fail(400, '请输入有效的原理图');
  if (!input.title && !input.caption && !input.alt && !input.src && Array.isArray(input.nodes) && !input.nodes.length) return null;
  const title = text(input.title, 100, '图题');
  const caption = text(input.caption, 450, '图说明', false);
  const nodes = normalSteps(input.nodes ?? [], ctx.fail, true);
  const src = Object.hasOwn(input, 'src') ? imageSource(ctx, input.src) : existing?.src || '';
  if (nodes.length > 0 && nodes.length < 2) ctx.fail(400, '原理图至少需要两个节点');
  if (!src && !nodes.length) ctx.fail(400, '请为原理图填写节点或选择图片');
  const layout = input.layout || existing?.layout || 'flow';
  if (!['flow', 'loop', 'branch', 'compare', 'decision'].includes(layout)) ctx.fail(400, '请选择有效的原理图布局');
  return { ...existing, title, caption, nodes, layout, src, alt: text(input.alt, 240, '图像说明', false) || title };
}

function curatedFigures(ctx, input) {
  if (!Array.isArray(input) || input.length > 12 || input.some(item => !object(item))) ctx.fail(400, '资料图最多 12 项');
  return input.map(item => {
    const title = text(item.title, 100, '配图标题', false);
    const caption = text(item.caption, 500, '图注', false);
    return { src: imageSource(ctx, item.src, true), alt: text(item.alt || title, 250, '配图说明'),
      ...(title ? { title } : {}), ...(caption ? { caption } : {}), source: text(item.source, 550, '资料图出处') };
  });
}

function curatedSources(ctx, input) {
  if (!Array.isArray(input) || input.length > 20 || input.some(item => !object(item))) ctx.fail(400, '资料链接最多 20 项');
  return input.map(item => {
    const entered = text(item.url, 750, '资料链接');
    let url;
    try { url = new URL(entered); } catch {}
    if (!url || url.protocol !== 'https:' || url.username || url.password) ctx.fail(400, '资料链接须使用不含账号密码的 HTTPS 地址');
    return { title: text(item.title, 170, '资料标题'), url: url.href };
  });
}

function validateOptions(ctx, choices, correct) {
  if (!Array.isArray(choices) || choices.length < 2 || choices.length > 8 || new Set(choices).size !== choices.length ||
      !choices.includes(correct)) ctx.fail(400, '请填写 2 至 8 个不同选项，正确答案须与其中一项一致');
  return choices;
}

function assessmentInput(ctx, proposed, prior) {
  if (!object(proposed) || (prior && proposed.type !== prior.type)) ctx.fail(400, '请保持本关已有自动评测方式');
  if (proposed.type === 'multi_choice') {
    if (!Array.isArray(proposed.questions) || !proposed.questions.length || proposed.questions.length > 16 ||
        proposed.questions.some(row => !object(row) || typeof row.id !== 'string' || !identifier.test(row.id)) ||
        new Set(proposed.questions.map(row => row.id)).size !== proposed.questions.length) {
      ctx.fail(400, '请填写 1 至 16 道题，题目编号必须有效且互不重复');
    }
    return { ...prior, type: 'multi_choice', questions: proposed.questions.map(row => ({ id: row.id,
      prompt: text(row.prompt, 900, '情境题题目'),
      options: validateOptions(ctx, Array.isArray(row.options) ? row.options.map(option => text(option, 500, '选项')) : [], row.correct),
      correct: row.correct, feedback: text(row.feedback, 800, '题目反馈', false) })) };
  }
  if (proposed.type === 'json') {
    const hasCases = Array.isArray(prior?.cases) || Object.hasOwn(proposed, 'cases');
    if (!hasCases && Object.hasOwn(proposed, 'expected')) return { ...prior, type: 'json', expected: proposed.expected };
    const cases = proposed.cases;
    if (!Array.isArray(cases) || !cases.length || cases.length > 32 ||
      cases.some(row => !object(row) || typeof row.id !== 'string' || !identifier.test(row.id) || !Object.hasOwn(row, 'input')) ||
      new Set(cases.map(row => row.id)).size !== cases.length || !object(proposed.expected) ||
      Object.keys(proposed.expected).length !== cases.length || cases.some(row => !Object.hasOwn(proposed.expected, row.id))) {
      ctx.fail(400, '每个 JSON 案例须有唯一编号、输入及对应的预期输出，最多 32 项');
    }
    return { ...prior, type: 'json', cases: cases.map(row => ({ id: row.id, title: text(row.title, 160, '案例名称'), input: row.input })),
      expected: proposed.expected };
  }
  ctx.fail(400, '此自动评测的运行规则从课程程序维护');
}

function buildChanges(ctx, payload, existing) {
  const changed = {};
  const set = (key, value) => { if (!isDeepStrictEqual(existing?.[key], value)) changed[key] = value; };
  const kind = payload.kind || existing?.kind;
  if (!kinds.has(kind)) ctx.fail(400, '请选择有效的验收方式');
  if (existing && existing.kind !== kind) ctx.fail(409, '已有课程的验收方式固定。请创建新关卡，以保留旧记录。');
  set('kind', kind);
  for (const [key, label, limit, required] of [
    ['title', '关卡名称', 100, true], ['description', '关卡摘要', 250, true],
    ['summary', '学习导入', 600, false], ['deliverable', '交付物', 1000, false]
  ]) {
    if (Object.hasOwn(payload, key) || (!existing && required)) {
      const value = text(payload[key], limit, label, required);
      if (value || existing?.[key] !== undefined) set(key, value);
    }
  }
  if (Object.hasOwn(payload, 'body') || !existing) {
    const raw = Array.isArray(payload.body) ? payload.body.join('\n\n') : payload.body;
    const body = text(raw, 6000, '学习与实操说明');
    if (body !== (Array.isArray(existing?.body) ? existing.body.join('\n\n').trim() : existing?.body)) set('body', body);
  }
  for (const [key, label] of [['objectives', '学习目标'], ['checklist', '实操自查'], ['mistakes', '排查要点']]) {
    if (!(key in payload)) continue;
    if (!Array.isArray(payload[key]) || payload[key].length > 16) ctx.fail(400, label + '最多 16 项');
    if (payload[key].length || existing?.[key]?.length) set(key, payload[key].map(item => text(item, 650, label)));
  }
  if ('steps' in payload || 'guideSteps' in payload) {
    const steps = 'steps' in payload ? normalSteps(payload.steps, ctx.fail) : legacySteps(payload.guideSteps, ctx.fail);
    if (steps.length || existing?.steps?.length) set('steps', steps);
  }
  if ('figures' in payload && (payload.figures?.length || existing?.figures?.length || !Array.isArray(payload.figures))) set('figures', curatedFigures(ctx, payload.figures));
  if ('sources' in payload && (payload.sources?.length || existing?.sources?.length || !Array.isArray(payload.sources))) set('sources', curatedSources(ctx, payload.sources));
  if ('localMaterialIds' in payload && (payload.localMaterialIds.length || existing?.localMaterialIds?.length)) {
    set('localMaterialIds', payload.localMaterialIds);
  }
  if ('diagram' in payload && (payload.diagram !== null || existing?.diagram)) set('diagram', normalDiagram(ctx, payload.diagram, existing?.diagram));
  else if (payload.diagramNodes) set('diagram', normalDiagram(ctx, { title: payload.diagramTitle, caption: payload.diagramCaption,
    nodes: legacySteps(payload.diagramNodes, ctx.fail, true) }, existing?.diagram));

  const manual = kind === 'video' || kind === 'operation';
  if (manual && 'rubric' in payload) {
    const points = Array.isArray(payload.rubric) ? payload.rubric : lines(text(payload.rubric, 3600, '验收标准', false));
    if (points.length > 12) ctx.fail(400, '验收标准最多 12 项');
    if (points.length || existing?.rubric?.length) set('rubric', points.map(item => text(item, 300, '验收标准')));
  }
  if (manual && 'manualPrompt' in payload) set('prompt', text(payload.manualPrompt, 900, '提交说明', false));
  if (kind === 'auto') {
    const prior = existing?.assessment;
    if (prior?.type === 'json' && typeof payload.autoRulesJson === 'string' && !('assessment' in payload)) {
      ctx.fail(400, '请先修正 JSON 验收用例');
    }
    if ('assessment' in payload) set('assessment', assessmentInput(ctx, payload.assessment, prior));
    else if (!prior || (prior.type === 'choice' && 'choiceOptions' in payload)) {
      const options = lines(text(payload.choiceOptions, 2800, '选项')).map(option => text(option, 500, '选项'));
      const correct = text(payload.correctChoice, 500, '正确答案');
      set('assessment', { ...prior, type: 'choice', options: validateOptions(ctx, options, correct), correct });
    }
    if ('autoPrompt' in payload || 'prompt' in payload || !prior) set('prompt', text(payload.autoPrompt ?? payload.prompt, 900, '题目'));
  }
  return changed;
}

function saveSnapshot(db, lesson, editor, at) {
  db.prepare(`INSERT OR IGNORE INTO lesson_publications
    (lesson_id,revision,assessment_version,snapshot,editor_id,published_at) VALUES (?,?,?,?,?,?)`)
    .run(lesson.id, revisionOf(lesson), assessmentVersion(lesson), JSON.stringify(lesson), editor, at);
}

export async function saveLessonAuthoring(ctx, input, operator) {
  const { db, fail } = ctx;
  const action = input.action;
  if (action !== undefined && !['draft', 'publish', 'discard'].includes(action)) fail(400, '请选择有效的教案操作');
  const id = input.id || (action === undefined ? randomUUID() : '');
  if (typeof id !== 'string' || !identifier.test(id)) fail(400, '关卡编号只能包含字母、数字、下划线和连字符');
  const payload = Object.fromEntries(Object.entries(input).filter(([key]) => fields.has(key)));
  if (!portableJson(payload)) fail(400, '课程数据有非有限数值或嵌套过深');
  const findLesson = ctx.findLiveLesson ?? (id => ctx.catalog.lessons.find(lesson => lesson.id === id));
  const newLinks = lesson => (payload.localMaterialIds || []).filter(id => !lesson?.localMaterialIds?.includes(id));
  let verifyLinks;
  if (action !== 'discard' && 'localMaterialIds' in payload) {
    const ids = payload.localMaterialIds;
    if (!Array.isArray(ids) || ids.length > 12 || ids.some(id => typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id)) ||
        new Set(ids).size !== ids.length) fail(400, '最多关联 12 项已发布的资料，每个资料编号须有效且不能重复');
    verifyLinks = await ctx.prepareLessonMaterialLinks(newLinks(findLesson(id)));
  }
  return ctx.transaction(() => {
    const existing = findLesson(id);
    const published = revisionOf(existing);
    const draft = db.prepare('SELECT * FROM lesson_drafts WHERE lesson_id=?').get(id);
    if (action !== undefined && (input.expectedDraftRevision ?? null) !== (draft?.revision ?? null)) {
      fail(409, '该教案草稿已由其他管理员更新，请重新打开');
    }
    if (action === 'discard') {
      db.prepare('DELETE FROM lesson_drafts WHERE lesson_id=?').run(id);
      return { id, revision: published, discarded: true };
    }
    if (action !== undefined && ((input.expectedRevision ?? null) !== published || (draft && draft.base_revision !== published))) {
      fail(409, '学生在用版本已更新，请重新核对并编辑当前教案');
    }
    verifyLinks?.(newLinks(existing));
    const at = iso();
    if (action === 'draft') {
      const revision = randomUUID();
      db.prepare(`INSERT INTO lesson_drafts VALUES(?,?,?,?,?,?) ON CONFLICT(lesson_id) DO UPDATE SET
        revision=excluded.revision,base_revision=excluded.base_revision,payload=excluded.payload,editor_id=excluded.editor_id,updated_at=excluded.updated_at`)
        .run(id, revision, published, JSON.stringify(payload), operator.id, at);
      return { id, revision, baseRevision: published, updatedAt: at, draft: true };
    }

    const changed = buildChanges(ctx, payload, existing);
    if (existing && Object.hasOwn(changed, 'rubric') && db.prepare(`SELECT 1 FROM submissions
      WHERE lesson_id=? AND status='pending' AND rubric_snapshot IS NULL LIMIT 1`).get(id)) {
      fail(409, '此关卡有缺少量表快照的旧待审提交，处理后可修改验收标准');
    }
    if (existing && existing.kind !== 'read' && ['assessment', 'rubric', 'prompt'].some(key => Object.hasOwn(changed, key))) {
      changed.assessmentRevision = 'author-' + randomUUID();
      if (existing.kind === 'operation') db.prepare('DELETE FROM challenges WHERE lesson_id=?').run(id);
    }
    const row = db.prepare("SELECT value FROM community_entry WHERE kind='lesson' AND id=?").get(id);
    if (!existing || Object.keys(changed).length) {
      if (existing) saveSnapshot(db, existing, null, at);
      const overlay = { ...(row ? JSON.parse(row.value) : {}), ...changed, id };
      db.prepare(`INSERT INTO community_entry VALUES('lesson',?,?) ON CONFLICT(kind,id) DO UPDATE SET value=excluded.value`)
        .run(id, JSON.stringify(overlay));
    }
    const publishedLesson = ctx.findLiveLesson?.(id) || { ...existing, ...changed, id };
    saveSnapshot(db, publishedLesson, operator.id, at);
    if (action === 'publish') db.prepare('DELETE FROM lesson_drafts WHERE lesson_id=?').run(id);
    return { ...publishedLesson, revision: revisionOf(publishedLesson), assessmentVersion: assessmentVersion(publishedLesson) };
  });
}
